/**
 * Authoritative game server.
 *   npm run server -- [--port 8787] [--seed N] [--p0 human] [--p1 bot:balanced] [--tick-ms 50] [--debug]
 *                      [--window 5] [--window-timeout 60]   (decision windows: pause every 5 s of game time for agents)
 *                      [--content my-pack.json]             (content pack; validated first, see docs/content.md)
 *                      [--map maps/my-map.json]             (map file; validated first, see docs/maps.md)
 * Seat kinds: human | agent | bot:<style>   (styles: balanced, rush)
 *                      [--lobby]                            (no command-line room: rooms are made from the browser)
 * Serves the browser client from dist/, the lobby API on /api, and the WebSocket protocol on /ws?room=CODE
 * (/ws without a room goes to the command-line room, code MAIN).
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { BUILD } from '../bots/replay';
import type { ClientMessage, SeatConfig, ServerMessage } from '../gateway/protocol';
import { Room } from './room';
import { Lobby, LobbyError, type CreateRoomRequest, type LobbyRoom } from './lobby';
import { STYLES } from '../bots/scripted';
import { lanAddresses } from './addresses';
import { loadContentFile } from '../content/load';
import { DEFAULT_CONTENT, type Content, type GameMap } from '../sim/index';
import { loadMapFile } from '../maps/load';

export function parseSeat(v: string): SeatConfig {
  if (v === 'human' || v === 'agent') return { kind: v };
  if (v.startsWith('bot')) return { kind: 'bot', style: v.split(':')[1] || 'balanced' };
  throw new Error(`unknown seat kind: ${v} (use human | agent | bot:<style>)`);
}

export interface ServerOptions {
  port: number;
  /** Seats of the room made from the command line (code MAIN). Without seats the server is a lobby only. */
  seats?: SeatConfig[];
  seed?: number;
  tickMs?: number;
  debug?: boolean;
  autoStart?: boolean;
  staticDir?: string;
  /** The browser client as one HTML string (the packaged host serves it instead of a directory). */
  clientHtml?: string;
  window?: number;
  windowTimeoutMs?: number;
  content?: Content;
  map?: GameMap;
  /** Listen address (default all interfaces). */
  host?: string;
  maxRooms?: number;
  /** Who runs this server, for the page's wording: the Claude desktop extension, the host program or the command line. */
  kind?: 'extension' | 'host' | 'cli';
}

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
/** The room made from the command line; also where /ws without ?room= goes (older clients, scripts). */
export const MAIN_ROOM = 'MAIN';
const MAX_BODY = 2 * 1024 * 1024;
/**
 * Largest WebSocket message a client may send. Client messages are small (a command with a few
 * hundred unit ids is a few KB; a report is at most 1000 characters): a bigger one closes that
 * connection (code 1009), never the server.
 */
export const MAX_MESSAGE = 256 * 1024;

export interface Server {
  lobby: Lobby;
  /** The command-line room, if the server was started with seats. */
  room: Room | undefined;
  port: number;
  close: () => Promise<void>;
}

/** A server with a command-line room (the classic `npm run server`): `room` is always there. */
export async function startServer(opts: ServerOptions & { seats: SeatConfig[] }): Promise<Server & { room: Room }> {
  const s = await serve(opts);
  return s as Server & { room: Room };
}

/** Lobby server: rooms are created from the browser (or POST /api/rooms); optionally one from the command line. */
export function serve(opts: ServerOptions): Promise<Server> {
  const lobby = new Lobby({ maxRooms: opts.maxRooms, tickMs: opts.tickMs });
  let main: Room | undefined;
  if (opts.seats) {
    main = new Room({
      seats: opts.seats,
      seed: opts.seed,
      tickMs: opts.tickMs,
      debug: opts.debug,
      autoStart: opts.autoStart,
      window: opts.window,
      windowTimeoutMs: opts.windowTimeoutMs,
      content: opts.content,
      map: opts.map,
    });
    lobby.add(main, '主房間', MAIN_ROOM, true);
  }
  const root = resolve(opts.staticDir ?? 'dist');
  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...CORS });
    res.end(JSON.stringify(body));
  };
  const http = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      // The single-file client may be opened from disk or another address: the API answers any origin.
      if (req.method === 'OPTIONS') {
        res.writeHead(204, CORS);
        res.end();
        return;
      }
      if (url.pathname === '/api/info' && req.method === 'GET') {
        const m = main ? main.summary() : null;
        return json(res, 200, {
          server: true,
          build: BUILD,
          rooms: lobby.list(),
          maxRooms: lobby.maxRooms,
          mainRoom: main ? MAIN_ROOM : null,
          kind: opts.kind ?? 'cli',
          styles: Object.keys(STYLES),
          // Where friends on the same network can reach this server (for invitations).
          addresses: lanAddresses().map((a) => `${a}:${port}`),
          // Older clients read these (the command-line room).
          ...(main && m ? { seats: opts.seats, started: m.started, waitingFor: main.waitingFor(), debug: main.debug } : {}),
        });
      }
      if (url.pathname === '/api/rooms' && req.method === 'POST') {
        let body = '';
        let size = 0;
        req.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BODY) {
            json(res, 413, { error: 'request too large' });
            req.destroy();
            return;
          }
          body += chunk;
        });
        req.on('end', () => {
          if (res.writableEnded) return;
          try {
            const r = lobby.create(JSON.parse(body || '{}') as CreateRoomRequest);
            json(res, 201, { code: r.code, name: r.name, ...r.room.summary() });
          } catch (e) {
            if (e instanceof LobbyError) json(res, 400, { error: e.message, details: e.details });
            else if (e instanceof SyntaxError) json(res, 400, { error: 'not valid JSON' });
            else json(res, 500, { error: (e as Error).message });
          }
        });
        return;
      }
      const m = /^\/api\/rooms\/([A-Za-z0-9]+)$/.exec(url.pathname);
      if (m && req.method === 'GET') {
        const r = lobby.get(m[1]);
        return r ? json(res, 200, { code: r.code, name: r.name, ...r.room.summary() }) : json(res, 404, { error: 'no such room' });
      }
      return json(res, 404, { error: 'not found' });
    }
    if (opts.clientHtml && (url.pathname === '/' || url.pathname === '/index.html')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(opts.clientHtml);
      return;
    }
    const file = normalize(join(root, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end('not found (did you run npm run build?)');
      return;
    }
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE });
  http.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname !== '/ws') return socket.destroy();
    const code = url.searchParams.get('room');
    const target = code ? lobby.get(code) : main ? lobby.get(MAIN_ROOM) : undefined;
    wss.handleUpgrade(req, socket, head, (ws) => {
      if (!target) {
        ws.send(JSON.stringify({ t: 'error', reason: 'NO_ROOM', detail: code ? `no room ${code} on this server` : 'this server has no default room; pass ?room=CODE' } satisfies ServerMessage));
        ws.close();
        return;
      }
      connectRoom(ws, target);
    });
  });
  const connectRoom = (ws: WebSocket, target: LobbyRoom) => {
    const room = target.room;
    const conn = { send: (m: ServerMessage) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m)) };
    room.connect(conn);
    lobby.touch(target);
    // A socket error (a message over MAX_MESSAGE, a broken frame) closes this connection; without a
    // listener Node would treat it as an uncaught error and end the whole server.
    ws.on('error', () => ws.terminate());
    ws.on('message', (data) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(data));
      } catch {
        conn.send({ t: 'error', reason: 'BAD_MESSAGE' });
        return;
      }
      // room.handle answers bad messages itself; this is the last guard so one message can never end the server.
      try {
        room.handle(conn, msg);
      } catch {
        conn.send({ t: 'error', reason: 'BAD_MESSAGE' });
      }
    });
    ws.on('close', () => {
      room.disconnect(conn);
      lobby.touch(target);
    });
  };
  let port = opts.port;
  return new Promise<Server>((ok, no) => {
    // Port taken (or not allowed): fail the call instead of crashing the process.
    http.once('error', (e) => {
      lobby.close();
      no(e);
    });
    http.listen(opts.port, opts.host, () => {
      const addr = http.address();
      port = typeof addr === 'object' && addr ? addr.port : opts.port;
      ok({
        lobby,
        room: main,
        port,
        close: () =>
          new Promise<void>((done) => {
            lobby.close();
            for (const c of wss.clients) c.terminate();
            wss.close();
            http.close(() => done());
          }),
      });
    });
  });
}

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type' };

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

if (process.argv[1] && /main\.ts$/.test(process.argv[1])) {
  const lobbyOnly = process.argv.includes('--lobby');
  const seats = lobbyOnly ? undefined : [parseSeat(arg('p0', 'human')!), parseSeat(arg('p1', 'bot:balanced')!)];
  const seed = arg('seed') ? Number(arg('seed')) : undefined;
  const opts: ServerOptions = {
    port: Number(arg('port', '8787')),
    seats,
    seed,
    tickMs: arg('tick-ms') ? Number(arg('tick-ms')) : undefined,
    debug: process.argv.includes('--debug'),
    window: arg('window') ? Number(arg('window')) : undefined,
    windowTimeoutMs: arg('window-timeout') ? Number(arg('window-timeout')) * 1000 : undefined,
    content: arg('content') ? loadContentFile(arg('content')!) : undefined,
  };
  if (arg('map')) opts.map = loadMapFile(arg('map')!, opts.content ?? DEFAULT_CONTENT);
  serve(opts).then(({ port, room }) => {
    console.log(`proxy-war server ${BUILD} on http://localhost:${port}`);
    for (const a of lanAddresses()) console.log(`  friends on your network: http://${a}:${port}  (or type ${a}:${port} in the main menu's 「線上對戰」)`);
    if (room && seats) {
      const desc = seats.map((s, i) => `P${i}=${s.kind === 'bot' ? `bot:${s.style}` : s.kind}`).join('  ');
      const mode = room.windowTicks ? `   decision windows every ${opts.window}s` : '';
      console.log(`room ${MAIN_ROOM}: ${desc}   seed ${room.state.seed}${mode}${opts.debug ? '   [debug]' : ''}`);
      if (opts.map?.file) console.log(`map: ${opts.map.file.name} (${opts.map.file.id}, ${opts.map.width}×${opts.map.height}, ${opts.map.file.hash})`);
      if (opts.content) console.log(`content: ${opts.content.name} (${opts.content.id} v${opts.content.version}, ${opts.content.hash})`);
      console.log(`agents connect to ws://localhost:${port}/ws   (other rooms: ws://localhost:${port}/ws?room=CODE)`);
    } else console.log('lobby only: create rooms from the browser');
  });
}
