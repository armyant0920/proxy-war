import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { Gateway } from '../src/gateway/gateway';
import { describeCommand } from '../src/gateway/notes';
import type { ServerMessage } from '../src/gateway/protocol';
import { MAX_MESSAGE, startServer } from '../src/server/main';
import { Room } from '../src/server/room';
import type { Command } from '../src/sim/index';
import { addUnit, testGame } from './helpers';

// Issue #59 (and the size part of #71): anything a client sends — wrong shapes, wrong types, huge
// messages — is refused with a reason; it must never throw out of the gateway or end the server.

const bad = (c: unknown) => c as Command;

describe('malformed commands (#59)', () => {
  it('the gateway refuses a missing or shapeless command instead of throwing (not charged)', () => {
    const s = testGame();
    const gw = new Gateway(s, ['agent', 'agent']);
    const before = gw.budget(0).commands;
    for (const c of [null, undefined, 5, 'move', [], {}, { type: 5 }])
      expect(gw.submit(0, bad(c))).toEqual({ ok: false, reason: 'BAD_ARGS' });
    expect(gw.budget(0).commands).toBe(before);
  });

  it('a note on a command with non-number fields is logged, not a crash', () => {
    const s = testGame();
    const gw = new Gateway(s, ['agent', 'agent']);
    const u = addUnit(s, 0, 'rifleman', 5, 5);
    expect(gw.submit(0, bad({ type: 'steer', unitIds: [u.id], dx: '1', dy: {}, note: 'go' })).ok).toBe(true);
    expect(gw.submit(0, bad({ type: 'useSkill', slot: 0, x: '5', note: 'aim' })).ok).toBe(true);
    // A value that cannot even be turned into text.
    expect(gw.submit(0, bad({ type: 'createDetachment', unitIds: [u.id], name: { toString: 'x' }, share: 10, note: 'split' })).ok).toBe(true);
    expect(gw.notesFor(0, 0).entries.map((e) => e.text)).toEqual(['go', 'aim', 'split']);
    expect(describeCommand(bad({ type: 'move', unitIds: 'all', x: null, y: '3' }))).toMatch(/移動/);
  });

  it('a room answers BAD_MESSAGE when handling a message fails, and keeps going', () => {
    const room = new Room({ seats: [{ kind: 'agent' }, { kind: 'agent' }], seed: 3, tickMs: 0 });
    const got: ServerMessage[] = [];
    const conn = { send: (m: ServerMessage) => void got.push(m) };
    room.connect(conn);
    const spy = vi.spyOn(room as unknown as { handleMessage: () => void }, 'handleMessage').mockImplementationOnce(() => {
      throw new Error('boom');
    });
    expect(() => room.handle(conn, { t: 'ready' })).not.toThrow();
    expect(got.at(-1)).toMatchObject({ t: 'error', reason: 'BAD_MESSAGE' });
    spy.mockRestore();
    room.handle(conn, { t: 'hello', role: 'agent', seat: '1' as unknown as number });
    expect(got.find((m) => m.t === 'welcome')).toMatchObject({ seat: 0 }); // a non-number seat is ignored, not used as an index
    room.stop();
  });
});

describe('the server survives bad messages (#59, #71)', () => {
  let close: (() => Promise<void>) | null = null;
  afterEach(async () => {
    await close?.();
    close = null;
  });

  async function connect(url: string) {
    const ws = new WebSocket(url);
    const inbox: ServerMessage[] = [];
    ws.on('message', (d) => inbox.push(JSON.parse(String(d)) as ServerMessage));
    ws.on('error', () => {});
    await new Promise<void>((ok) => ws.on('open', () => ok()));
    const until = async (pred: (m: ServerMessage) => boolean) => {
      for (let i = 0; i < 200; i++) {
        const hit = inbox.find(pred);
        if (hit) return hit;
        await new Promise((r) => setTimeout(r, 10));
      }
      throw new Error(`no matching message; got ${JSON.stringify(inbox.map((m) => m.t))}`);
    };
    return { ws, inbox, until };
  }

  it('malformed commands and oversized messages get an answer or a closed socket; other players play on', async () => {
    const srv = await startServer({ port: 0, seats: [{ kind: 'agent' }, { kind: 'agent' }], seed: 3, tickMs: 5, autoStart: true });
    close = srv.close;
    const url = `ws://localhost:${srv.port}/ws`;
    const a = await connect(url);
    a.ws.send(JSON.stringify({ t: 'hello', role: 'agent', seat: 0 }));
    await a.until((m) => m.t === 'welcome');
    await a.until((m) => m.t === 'start' || m.t === 'tick');
    const rawBad = [
      'null',
      '[]',
      '"x"',
      JSON.stringify({ t: 'cmd', id: 1, command: null }),
      JSON.stringify({ t: 'cmd', id: 2 }),
      JSON.stringify({ t: 'cmd', id: 3, command: { type: 'steer', unitIds: [], dx: '1', dy: 0, note: 'x' } }),
      JSON.stringify({ t: 'cmd', id: 4, command: { type: 'useSkill', slot: 0, x: '5', note: 'x' } }),
      JSON.stringify({ t: 'cmd', id: 5, command: { type: 'createDetachment', unitIds: [], name: { toString: 'x' }, share: 10, note: 'x' } }),
    ];
    for (const m of rawBad) a.ws.send(m);
    const r1 = await a.until((m) => m.t === 'result' && m.id === 1);
    expect(r1).toMatchObject({ ok: false, reason: 'BAD_ARGS' });
    await a.until((m) => m.t === 'result' && m.id === 5);

    // A message over the limit closes only that connection.
    const big = await connect(url);
    const closed = new Promise<number>((ok) => big.ws.on('close', (code) => ok(code)));
    big.ws.send('x'.repeat(MAX_MESSAGE + 1));
    expect(await closed).toBe(1009);

    // The server and the first agent still work.
    a.ws.send(JSON.stringify({ t: 'observe', id: 99 }));
    expect(await a.until((m) => m.t === 'obs' && m.id === 99)).toBeTruthy();
    a.ws.close();
  }, 20_000);
});
