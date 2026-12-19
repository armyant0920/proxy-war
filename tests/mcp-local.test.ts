import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { findOrStartGame, type LocalGameOptions } from '../src/mcp/local';
import { serve, type Server } from '../src/server/main';

const servers: Server[] = [];
afterEach(async () => {
  for (const s of servers.splice(0)) await s.close();
});

const opts = (port: number, more: Partial<LocalGameOptions> = {}): LocalGameOptions => ({
  port,
  window: 15,
  open: false,
  clientHtml: '<html><canvas></canvas></html>',
  log: () => {},
  WebSocket,
  ...more,
});

async function freePort(): Promise<number> {
  const s = await serve({ port: 0, host: '127.0.0.1' });
  const p = s.port;
  await s.close();
  return p;
}

describe('MCP bridge local game (the Claude Desktop extension)', () => {
  it('with nothing running, starts a game server on this machine: player vs this agent, decision windows', async () => {
    const port = await freePort();
    const pages: [string, boolean][] = [];
    const r = await findOrStartGame(opts(port, { onPage: (u, s) => pages.push([u, s]) }));
    servers.push(r.server!);
    expect(r.url).toBe(`ws://127.0.0.1:${port}/ws`);
    expect(pages).toEqual([[`http://localhost:${port}`, true]]);
    const info = await (await fetch(`http://127.0.0.1:${port}/api/info`)).json();
    const main = info.rooms.find((x: { code: string }) => x.code === info.mainRoom);
    expect(main.seats.map((s: { kind: string }) => s.kind)).toEqual(['human', 'agent']);
    expect(main.window).toBe(15);
    expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toContain('<canvas');
  });

  it('with a host running, joins its newest room that waits for an AI agent', async () => {
    const host = await serve({ port: 0, host: '127.0.0.1' });
    servers.push(host);
    const make = async (seats: string[]) =>
      (await (await fetch(`http://127.0.0.1:${host.port}/api/rooms`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seats }) })).json()).code as string;
    await make(['human', 'bot:rush']);
    await make(['human', 'agent']);
    await new Promise((r) => setTimeout(r, 5));
    const newest = await make(['bot:balanced', 'agent']);
    const r = await findOrStartGame(opts(host.port));
    expect(r.server).toBeUndefined();
    expect(r.url).toBe(`ws://127.0.0.1:${host.port}/ws?room=${newest}`);
  });

  it('with a host running but no room waiting for an agent, plays its own game next to it (no dead end for the player)', async () => {
    const host = await serve({ port: 0, host: '127.0.0.1' });
    servers.push(host);
    const r = await findOrStartGame(opts(host.port));
    servers.push(r.server!);
    expect(r.server!.port).not.toBe(host.port);
    expect(r.url).toBe(`ws://127.0.0.1:${r.server!.port}/ws`);
  });
});

describe('local game: a busy port is not a dead end', () => {
  it('starts on the next free port when the usual one is taken by another program', async () => {
    const { createServer } = await import('node:http');
    const busy = createServer((_q, r) => r.end('not proxy-war'));
    await new Promise<void>((ok) => busy.listen(0, '127.0.0.1', () => ok()));
    const port = (busy.address() as { port: number }).port;
    const pages: string[] = [];
    const { findOrStartGame } = await import('../src/mcp/local');
    const r = await findOrStartGame({ port, window: 0, open: false, clientHtml: '<canvas></canvas>', log: () => undefined, onPage: (p) => pages.push(p), WebSocket: (await import('ws')).WebSocket });
    expect(r.server).toBeDefined();
    expect(r.server!.port).not.toBe(port);
    expect(pages[0]).toBe(`http://localhost:${r.server!.port}`);
    await r.server!.close();
    busy.close();
  });
});
