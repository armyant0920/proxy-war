// M5d: one server, many rooms — created over HTTP (from programs and local-network pages: CORS),
// joined with /ws?room=CODE, validated before they exist, swept when empty.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { DEFAULT_SOURCE } from '../src/content';
import type { ClientMessage, ServerMessage } from '../src/gateway/protocol';
import { serve, type Server } from '../src/server/main';

const servers: Server[] = [];
afterEach(async () => { for (const s of servers.splice(0)) await s.close(); });

async function lobby(opts: { maxRooms?: number } = {}) {
  const s = await serve({ port: 0, tickMs: 5, ...opts });
  servers.push(s);
  const base = `http://localhost:${s.port}`;
  const post = (body: unknown) => fetch(`${base}/api/rooms`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { s, base, post };
}

/** A WebSocket client that keeps every message. */
function client(url: string, hello: ClientMessage) {
  const ws = new WebSocket(url);
  const got: ServerMessage[] = [];
  ws.on('message', (d) => got.push(JSON.parse(String(d))));
  ws.on('open', () => ws.send(JSON.stringify(hello)));
  return { ws, got, send: (m: ClientMessage) => ws.send(JSON.stringify(m)) };
}
const until = async (ok: () => boolean, ms = 5000) => {
  for (const t0 = Date.now(); !ok(); await new Promise((r) => setTimeout(r, 10))) if (Date.now() - t0 > ms) throw new Error('timed out');
};

describe('lobby (M5d)', () => {
  it('lists, creates and describes rooms; the API answers programs and local-network pages, not web sites', async () => {
    const { base, post } = await lobby();
    const info = await fetch(`${base}/api/info`);
    expect(info.headers.get('access-control-allow-origin')).toBe('*');
    // A page on this or another host on the network: answered, to that page.
    const lan = await fetch(`${base}/api/info`, { headers: { origin: 'http://192.168.1.9:8787' } });
    expect(lan.status).toBe(200);
    expect(lan.headers.get('access-control-allow-origin')).toBe('http://192.168.1.9:8787');
    // A web site the player happens to visit, or a page opened from disk: refused (issue #71).
    for (const origin of ['https://evil.example', 'null', 'http://localhost.evil.example']) {
      const r = await fetch(`${base}/api/rooms`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ seats: ['human', 'human'] }) });
      expect(r.status).toBe(403);
      expect(r.headers.get('access-control-allow-origin')).toBeNull();
    }
    expect(await info.json()).toMatchObject({ server: true, rooms: [], mainRoom: null });
    const pre = await fetch(`${base}/api/rooms`, { method: 'OPTIONS' });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-methods')).toMatch(/POST/);

    const r = await post({ name: '週五對戰', seats: ['human', 'human'] });
    expect(r.status).toBe(201);
    const room = await r.json();
    expect(room.code).toMatch(/^[A-Z2-9]{4}$/);
    expect(room).toMatchObject({ name: '週五對戰', started: false, debug: false, seats: [{ kind: 'human', taken: false }, { kind: 'human', taken: false }] });
    expect((await (await fetch(`${base}/api/info`)).json()).rooms).toHaveLength(1);
    expect(await (await fetch(`${base}/api/rooms/${room.code.toLowerCase()}`)).json()).toMatchObject({ code: room.code });
    expect((await fetch(`${base}/api/rooms/ZZZZ`)).status).toBe(404);
  });

  it('two players join a room by code; with two humans nobody may pause or restart', async () => {
    const { s, post } = await lobby();
    const { code } = await (await post({ seats: ['human', 'human'], seed: 9 })).json();
    const url = `ws://localhost:${s.port}/ws?room=${code}`;
    const a = client(url, { t: 'hello', role: 'human' });
    const b = client(url, { t: 'hello', role: 'human' });
    await until(() => a.got.some((m) => m.t === 'welcome') && b.got.some((m) => m.t === 'welcome'));
    expect(a.got.find((m) => m.t === 'welcome')).toMatchObject({ seat: 0 });
    expect(b.got.find((m) => m.t === 'welcome')).toMatchObject({ seat: 1 });
    const room = s.lobby.get(code)!.room;
    await until(() => room.started && room.state.tick > 10);
    a.send({ t: 'control', action: 'pause' });
    a.send({ t: 'control', action: 'restart' });
    await until(() => a.got.filter((m) => m.t === 'error' && m.reason === 'NOT_ALLOWED').length === 2);
    expect(room.paused).toBe(false);
    a.ws.close();
    b.ws.close();
  });

  it('practice rooms (one human) keep pause and speed; a custom map and content travel with the room', async () => {
    const { s, post } = await lobby();
    const map = JSON.parse(readFileSync('maps/twin-ridges.json', 'utf8'));
    const content = { ...structuredClone(DEFAULT_SOURCE), id: 'fast', name: '快節奏' };
    content.economy.startResources = 500;
    const res = await (await post({ seats: ['human', 'bot:rush'], map, content, window: 0 })).json();
    expect(res).toMatchObject({ debug: true, map: map.name, content: '快節奏', seats: [{ kind: 'human' }, { kind: 'bot', style: 'rush', taken: true }] });
    const room = s.lobby.get(res.code)!.room;
    expect(room.state.players[0]!.resources).toBe(500);
    const a = client(`ws://localhost:${s.port}/ws?room=${res.code}`, { t: 'hello', role: 'human' });
    await until(() => room.started);
    a.send({ t: 'control', action: 'pause' });
    await until(() => room.paused);
    a.ws.close();
  });

  it('a practice game: spectators may watch but not pause, restart or see everything; two-player games cannot be watched', async () => {
    const { s, post } = await lobby();
    const solo = await (await post({ seats: ['human', 'bot:rush'] })).json();
    const room = s.lobby.get(solo.code)!.room;
    const url = `ws://localhost:${s.port}/ws?room=${solo.code}`;
    const player = client(url, { t: 'hello', role: 'human' });
    await until(() => room.started && room.state.tick > 3);
    const watcher = client(url, { t: 'hello', role: 'spectator', seat: 0 });
    await until(() => watcher.got.some((m) => m.t === 'welcome'));
    expect(watcher.got.find((m) => m.t === 'welcome')).toMatchObject({ debug: false });
    for (const action of ['pause', 'restart', 'reveal'] as const) watcher.send({ t: 'control', action });
    await until(() => watcher.got.filter((m) => m.t === 'error' && m.reason === 'NOT_ALLOWED').length === 3);
    expect(room.paused).toBe(false);
    // The player of the practice game keeps them.
    expect(player.got.find((m) => m.t === 'welcome')).toMatchObject({ debug: true });
    player.send({ t: 'control', action: 'reveal' });
    await until(() => player.got.some((m) => m.t === 'obs' && m.reveal));
    player.ws.close(); watcher.ws.close();

    const duel = await (await post({ seats: ['human', 'human'] })).json();
    const peek = client(`ws://localhost:${s.port}/ws?room=${duel.code}`, { t: 'hello', role: 'spectator', seat: 1 });
    await until(() => peek.got.some((m) => m.t === 'error'));
    expect(peek.got.find((m) => m.t === 'error')).toMatchObject({ reason: 'NOT_ALLOWED' });
    expect(peek.got.some((m) => m.t === 'welcome' || m.t === 'obs')).toBe(false);
    peek.ws.close();
  });

  it('a web site cannot open a connection; a connection sending too many messages is slowed, then closed', async () => {
    const { s, post } = await lobby();
    const { code } = await (await post({ seats: ['human', 'bot:rush'] })).json();
    const url = `ws://localhost:${s.port}/ws?room=${code}`;
    const fromSite = new WebSocket(url, { headers: { origin: 'https://evil.example' } });
    const refused = await new Promise<number>((done) => { fromSite.on('unexpected-response', (_q, r) => done(r.statusCode ?? 0)); fromSite.on('open', () => done(101)); fromSite.on('error', () => done(-1)); });
    expect(refused).toBe(403);
    const fromHost = new WebSocket(url, { headers: { origin: `http://localhost:${s.port}` } });
    await new Promise((ok) => fromHost.on('open', ok));
    fromHost.close();

    const flood = client(url, { t: 'hello', role: 'human' });
    await until(() => flood.got.some((m) => m.t === 'welcome'));
    const closed = new Promise((ok) => flood.ws.on('close', ok));
    for (let i = 0; i < 6000; i++) flood.send({ t: 'report', text: 'x' } as ClientMessage);
    await until(() => flood.got.some((m) => m.t === 'error' && m.reason === 'RATE_LIMIT'));
    await closed;
  }, 20_000);

  it('refuses bad rooms before they exist, with reasons', async () => {
    const { post } = await lobby();
    const bad = async (body: unknown) => {
      const r = await post(body);
      expect(r.status).toBe(400);
      return (await r.json()) as { error: string; details: string[] };
    };
    expect((await bad({ seats: ['human'] })).error).toMatch(/2 entries/);
    expect((await bad({ seats: ['human', 'wizard'] })).error).toMatch(/unknown seat/);
    expect((await bad({ seats: ['human', 'bot:turtle'] })).error).toMatch(/unknown bot style/);
    expect((await bad({ seats: ['human', 'human'], window: 1 })).error).toMatch(/window/);
    const content = structuredClone(DEFAULT_SOURCE) as unknown as { units: Record<string, { hp: number }> };
    content.units.heavy!.hp = -5;
    const c = await bad({ seats: ['human', 'human'], content });
    expect(c.error).toMatch(/content/);
    expect(c.details.join()).toMatch(/units\.heavy\.hp/);
    const map = JSON.parse(readFileSync('maps/twin-ridges.json', 'utf8'));
    map.terrain[0] = map.terrain[0].replace('.', '#');
    expect((await bad({ seats: ['human', 'human'], map })).error).toMatch(/map/);
    const r = await fetch(`http://localhost:${(servers[0]!).port}/api/rooms`, { method: 'POST', body: '{not json' });
    expect(r.status).toBe(400);
  });

  it('an unknown room code (or none, on a lobby-only server) gets NO_ROOM', async () => {
    const { s } = await lobby();
    const a = client(`ws://localhost:${s.port}/ws?room=ZZZZ`, { t: 'hello', role: 'human' });
    const b = client(`ws://localhost:${s.port}/ws`, { t: 'hello', role: 'human' });
    await until(() => a.got.length > 0 && b.got.length > 0);
    expect(a.got[0]).toMatchObject({ t: 'error', reason: 'NO_ROOM' });
    expect(b.got[0]).toMatchObject({ t: 'error', reason: 'NO_ROOM' });
  });

  it('caps the number of rooms and sweeps rooms nobody is in', async () => {
    const { s, post } = await lobby({ maxRooms: 2 });
    await post({ seats: ['human', 'bot'] });
    await post({ seats: ['human', 'bot'] });
    const third = await post({ seats: ['human', 'bot'] });
    expect(third.status).toBe(400);
    expect((await third.json()).error).toMatch(/2 rooms/);
    s.lobby.sweep(Date.now() + 11 * 60_000);
    expect(s.lobby.rooms.size).toBe(0);
    expect((await post({ seats: ['human', 'bot'] })).status).toBe(201);
  });

  it('never sweeps the command-line room MAIN, even when nobody has been in it for a long time', async () => {
    // Regression: agents (e.g. Claude Desktop bridges) reconnect to MAIN after a restart; it must still be there.
    const s = await serve({ port: 0, tickMs: 5, seats: [{ kind: 'agent' }, { kind: 'agent' }] });
    servers.push(s);
    s.lobby.sweep(Date.now() + 60 * 60_000);
    expect(s.lobby.get('MAIN')).toBeDefined();
    const a = client(`ws://localhost:${s.port}/ws`, { t: 'hello', role: 'agent', seat: 0 });
    await until(() => a.got.some((m) => m.t === 'welcome' || m.t === 'error'));
    expect(a.got.some((m) => m.t === 'welcome')).toBe(true);
    a.ws.close();
  });

  it('a server started with seats still has its room at /ws (code MAIN) next to lobby rooms', async () => {
    const s = await serve({ port: 0, tickMs: 5, seats: [{ kind: 'human' }, { kind: 'bot', style: 'balanced' }] });
    servers.push(s);
    const info = await (await fetch(`http://localhost:${s.port}/api/info`)).json();
    expect(info).toMatchObject({ mainRoom: 'MAIN', seats: [{ kind: 'human' }, { kind: 'bot' }] });
    const a = client(`ws://localhost:${s.port}/ws`, { t: 'hello', role: 'human' });
    await until(() => a.got.some((m) => m.t === 'welcome'));
    expect(s.room!.started).toBe(true);
    a.ws.close();
  });
});
