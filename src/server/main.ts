/**
 * Authoritative game server.
 *   npm run server -- [--port 8787] [--seed N] [--p0 human] [--p1 bot:balanced] [--tick-ms 50] [--debug]
 *                      [--window 5] [--window-timeout 60]   (decision windows: pause every 5 s of game time for agents)
 *                      [--content my-pack.json]             (content pack; validated first, see docs/content.md)
 *                      [--map maps/my-map.json]             (map file; validated first, see docs/maps.md)
 * Seat kinds: human | agent | bot:<style>   (styles: balanced, rush)
 * Serves the browser client from dist/ and the WebSocket protocol on /ws.
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { BUILD } from '../bots/replay';
import type { ClientMessage, SeatConfig, ServerMessage } from '../gateway/protocol';
import { Room } from './room';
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
  seats: SeatConfig[];
  seed?: number;
  tickMs?: number;
  debug?: boolean;
  autoStart?: boolean;
  staticDir?: string;
  window?: number;
  windowTimeoutMs?: number;
  content?: Content;
  map?: GameMap;
}

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };

export function startServer(opts: ServerOptions) {
  const room = new Room({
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
  const root = resolve(opts.staticDir ?? 'dist');
  const http = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (url.pathname === '/api/info') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ server: true, build: BUILD, seats: opts.seats, started: room.started, waitingFor: room.waitingFor(), debug: room.debug }));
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
  const wss = new WebSocketServer({ noServer: true });
  http.on('upgrade', (req, socket, head) => {
    if (new URL(req.url ?? '/', 'http://x').pathname !== '/ws') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws));
  });
  wss.on('connection', (ws: WebSocket) => {
    const conn = { send: (m: ServerMessage) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m)) };
    room.connect(conn);
    ws.on('message', (data) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(data));
      } catch {
        conn.send({ t: 'error', reason: 'BAD_MESSAGE' });
        return;
      }
      room.handle(conn, msg);
    });
    ws.on('close', () => room.disconnect(conn));
  });
  return new Promise<{ room: Room; port: number; close: () => Promise<void> }>((ok) => {
    http.listen(opts.port, () => {
      const addr = http.address();
      const port = typeof addr === 'object' && addr ? addr.port : opts.port;
      ok({
        room,
        port,
        close: () =>
          new Promise<void>((done) => {
            room.stop();
            for (const c of wss.clients) c.terminate();
            wss.close();
            http.close(() => done());
          }),
      });
    });
  });
}

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

if (process.argv[1] && /main\.ts$/.test(process.argv[1])) {
  const seats = [parseSeat(arg('p0', 'human')!), parseSeat(arg('p1', 'bot:balanced')!)];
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
  startServer(opts).then(({ port, room }) => {
    const desc = seats.map((s, i) => `P${i}=${s.kind === 'bot' ? `bot:${s.style}` : s.kind}`).join('  ');
    const mode = room.windowTicks ? `   decision windows every ${opts.window}s` : '';
    console.log(`proxy-war server ${BUILD} on http://localhost:${port}   ${desc}   seed ${room.state.seed}${mode}${opts.debug ? '   [debug]' : ''}`);
    if (opts.map?.file) console.log(`map: ${opts.map.file.name} (${opts.map.file.id}, ${opts.map.width}×${opts.map.height}, ${opts.map.file.hash})`);
    if (opts.content) console.log(`content: ${opts.content.name} (${opts.content.id} v${opts.content.version}, ${opts.content.hash})`);
    console.log(`agents connect to ws://localhost:${port}/ws`);
  });
}
