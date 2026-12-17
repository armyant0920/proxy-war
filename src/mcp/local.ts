/**
 * "Just play" mode for the MCP bridge (the Claude Desktop extension): no server
 * to start by hand. On the first tool call the bridge looks at localhost:<port>:
 *   - a proxy-war host is running there → join its newest room that is waiting
 *     for an AI agent (made in the browser: 線上對戰 → a side set to 「AI 代理」);
 *   - nothing there → start a game server inside the bridge (this machine only),
 *     with one room: the player (blue) vs this agent (red), and open it in the browser.
 */
import { wsConnector, type Channel, type Connector } from '../net/channel';
import type { ClientMessage } from '../gateway/protocol';
import { serve, type Server } from '../server/main';
import { openBrowser } from '../server/open-browser';

export interface LocalGameOptions {
  port: number;
  /** Decision windows: pause every N seconds of game time for the agent (0 = real time). */
  window: number;
  /** Open the game page in the browser when the bridge starts its own server. */
  open: boolean;
  /** The browser client (single-file build); without it the bridge cannot host and only joins a running host. */
  clientHtml?: string;
  log: (msg: string) => void;
  /** Called once the game is reachable, with the page the player should open. */
  onPage?: (url: string, started: boolean) => void;
  WebSocket: unknown;
}

interface RoomInfo {
  code: string;
  created: number;
  over: boolean;
  seats: { kind: string; taken: boolean }[];
}

/** Where to connect: the newest open agent seat on a running host, else a server of our own. */
export async function findOrStartGame(o: LocalGameOptions): Promise<{ url: string; server?: Server }> {
  const page = `http://localhost:${o.port}`;
  type Info = { server?: boolean; rooms?: RoomInfo[] };
  let info: Info | null = null;
  try {
    const res = await fetch(`http://127.0.0.1:${o.port}/api/info`, { signal: AbortSignal.timeout(2000) });
    info = (await res.json()) as Info;
  } catch {
    info = null;
  }
  if (info?.server) {
    const open = (info.rooms ?? []).filter((r) => !r.over && r.seats.some((s) => s.kind === 'agent' && !s.taken));
    open.sort((a, b) => b.created - a.created);
    const room = open[0];
    if (!room)
      throw new Error(
        `A proxy-war host is running at ${page} but none of its rooms is waiting for an AI agent. ` +
          'Ask the player to open that page, choose 線上對戰 (online), create a room with one side set to 「AI 代理」 (AI agent), then call this tool again.',
      );
    o.log(`joining room ${room.code} on the host at ${page}`);
    o.onPage?.(page, false);
    return { url: `ws://127.0.0.1:${o.port}/ws?room=${room.code}` };
  }
  if (!o.clientHtml) throw new Error(`no game server at ${page}. Start one with: npm run server -- --p0 human --p1 agent`);
  const server = await serve({
    port: o.port,
    host: '127.0.0.1',
    clientHtml: o.clientHtml,
    seats: [{ kind: 'human' }, { kind: 'agent' }],
    window: o.window > 0 ? o.window : undefined,
    // A desktop model may think for a while inside a window; the player waits with it.
    windowTimeoutMs: 180_000,
  });
  o.log(`started a game server at ${page} (player blue vs this agent red)`);
  if (o.open) openBrowser(page);
  o.onPage?.(page, true);
  return { url: `ws://127.0.0.1:${o.port}/ws`, server };
}

/** A connector that decides where to connect only when the bridge first connects (the first tool call). */
export function localGameConnector(o: LocalGameOptions): Connector {
  let target: Promise<{ url: string }> | null = null;
  const c: Connector = (ev) => {
    let inner: Channel | null = null;
    let closed = false;
    const queue: ClientMessage[] = [];
    target ??= findOrStartGame(o);
    target.then(
      ({ url }) => {
        if (closed) return;
        inner = wsConnector(url, o.WebSocket as never)(ev);
        for (const m of queue.splice(0)) inner.send(m);
      },
      (e: Error) => {
        (e as Error & { explained?: boolean }).explained = true;
        target = null; // try again on the next tool call (the player may have started a host meanwhile)
        ev.error(e);
      },
    );
    return {
      send: (m) => (inner ? inner.send(m) : queue.push(m)),
      close: () => {
        closed = true;
        inner?.close();
      },
    };
  };
  c.label = `localhost:${o.port}`;
  return c;
}
