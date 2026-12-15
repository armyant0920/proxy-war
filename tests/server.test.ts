import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { runWsAgent } from '../src/agents/ws-agent';
import { ScriptedBot, STYLES } from '../src/bots/scripted';
import type { ClientMessage, ServerMessage } from '../src/gateway/protocol';
import { startServer } from '../src/server/main';
import { BUDGETS, applyCommand } from '../src/sim/index';
import { DetachmentBot, LeadBot } from '../src/bots/command';

let closeServer: (() => Promise<void>) | null = null;
afterEach(async () => {
  await closeServer?.();
  closeServer = null;
});

/** A raw protocol client that records every message. */
function client(url: string) {
  const ws = new WebSocket(url);
  const inbox: ServerMessage[] = [];
  const waiters: { pred: (m: ServerMessage) => boolean; ok: (m: ServerMessage) => void }[] = [];
  ws.on('message', (d) => {
    const m = JSON.parse(String(d)) as ServerMessage;
    inbox.push(m);
    for (const w of [...waiters]) if (w.pred(m)) {
      waiters.splice(waiters.indexOf(w), 1);
      w.ok(m);
    }
  });
  return {
    ws,
    inbox,
    open: () => new Promise<void>((ok) => ws.on('open', () => ok())),
    send: (m: ClientMessage) => ws.send(JSON.stringify(m)),
    next: (pred: (m: ServerMessage) => boolean) =>
      new Promise<ServerMessage>((ok) => {
        const hit = inbox.find(pred);
        if (hit) return ok(hit);
        waiters.push({ pred, ok });
      }),
  };
}

describe('authoritative server', () => {
  it('two scripted bots play a full match over the WebSocket protocol', async () => {
    const srv = await startServer({ port: 0, seats: [{ kind: 'agent' }, { kind: 'agent' }], seed: 3, tickMs: 0, staticDir: 'dist' });
    closeServer = srv.close;
    const url = `ws://localhost:${srv.port}/ws`;
    const [a, b] = await Promise.all([
      runWsAgent(url, new ScriptedBot(STYLES.balanced), 0),
      runWsAgent(url, new ScriptedBot(STYLES.rush), 1),
    ]);
    expect(a.winner).not.toBeNull();
    expect(a.winner).toBe(b.winner);
    expect(srv.room.state.over).toBe(true);
    for (const s of [a, b]) expect(s.rejected / Math.max(1, s.sent)).toBeLessThan(0.05);
  }, 60_000);

  it('an agent never receives enemy units outside its vision', async () => {
    const srv = await startServer({ port: 0, seats: [{ kind: 'agent' }, { kind: 'bot', style: 'balanced' }], seed: 7, tickMs: 5, autoStart: true });
    closeServer = srv.close;
    const c = client(`ws://localhost:${srv.port}/ws`);
    await c.open();
    c.send({ t: 'hello', role: 'agent' });
    await c.next((m) => m.t === 'welcome');
    for (let i = 0; i < 12; i++) {
      await new Promise((r) => setTimeout(r, 120));
      c.send({ t: 'observe', id: 100 + i });
      const m = await c.next((x) => (x.t === 'obs' && x.id === 100 + i) || (x.t === 'result' && x.id === 100 + i));
      if (m.t !== 'obs') continue;
      // Compare with the server's truth at (nearly) the same moment: every enemy
      // the agent got must have been on a visible tile; and the raw message must
      // not mention any hidden enemy unit id.
      const vision = Buffer.from(m.obs.vision, 'base64');
      const w = srv.room.state.map.width;
      for (const u of m.obs.units) if (u.owner !== 0) expect(vision[Math.floor(u.y) * w + Math.floor(u.x)]).toBe(2);
      expect(m.obs.units.every((u) => u.owner === 0 || u.order === undefined)).toBe(true);
    }
  }, 30_000);

  it('commands beyond the agent budget are refused', async () => {
    const srv = await startServer({ port: 0, seats: [{ kind: 'agent' }, { kind: 'bot', style: 'balanced' }], seed: 7, tickMs: 50, autoStart: true });
    closeServer = srv.close;
    const c = client(`ws://localhost:${srv.port}/ws`);
    await c.open();
    c.send({ t: 'hello', role: 'agent' });
    await c.next((m) => m.t === 'welcome');
    await c.next((m) => m.t === 'start');
    const n = BUDGETS.agent.commands.capacity + 10;
    for (let i = 1; i <= n; i++) c.send({ t: 'cmd', id: i, command: { type: 'stop', unitIds: [] } });
    const results = await Promise.all(Array.from({ length: n }, (_, i) => c.next((m) => m.t === 'result' && m.id === i + 1)));
    const over = results.filter((r) => r.t === 'result' && !r.ok && r.reason === 'ACTION_BUDGET');
    expect(over.length).toBeGreaterThanOrEqual(9);
  }, 30_000);

  it('humans get pushed views; reveal and match controls need permission', async () => {
    const srv = await startServer({ port: 0, seats: [{ kind: 'human' }, { kind: 'bot', style: 'balanced' }], seed: 7, tickMs: 20 });
    closeServer = srv.close;
    const c = client(`ws://localhost:${srv.port}/ws`);
    await c.open();
    c.send({ t: 'hello', role: 'human' });
    await c.next((m) => m.t === 'welcome');
    await c.next((m) => m.t === 'obs' && m.obs.tick > 3);
    c.send({ t: 'control', action: 'reveal' });
    const err = await c.next((m) => m.t === 'error');
    expect(err).toMatchObject({ t: 'error', reason: 'NOT_ALLOWED' });
    // A second human cannot take an occupied seat, and an agent cannot take a human seat.
    const d = client(`ws://localhost:${srv.port}/ws`);
    await d.open();
    d.send({ t: 'hello', role: 'agent' });
    expect(await d.next((m) => m.t === 'error')).toMatchObject({ reason: 'NO_SEAT' });
    d.ws.close();
  }, 30_000);

  it('decision windows: the game waits for every agent, then runs one window', async () => {
    const srv = await startServer({ port: 0, seats: [{ kind: 'agent' }, { kind: 'bot', style: 'balanced' }], seed: 7, tickMs: 0, window: 1, autoStart: true });
    closeServer = srv.close;
    const c = client(`ws://localhost:${srv.port}/ws`);
    await c.open();
    c.send({ t: 'hello', role: 'agent' });
    const w0 = await c.next((m) => m.t === 'window');
    expect(w0).toMatchObject({ t: 'window', tick: 0, nextAt: 20 });
    await new Promise((r) => setTimeout(r, 300));
    expect(srv.room.state.tick).toBe(0); // thinking costs no game time
    c.send({ t: 'ready' });
    const w1 = await c.next((m) => m.t === 'window' && m.tick > 0);
    expect(w1).toMatchObject({ tick: 20, nextAt: 40 });
    expect(srv.room.state.tick).toBe(20);
  }, 30_000);

  it('decision windows time out if an agent never answers', async () => {
    const srv = await startServer({
      port: 0, seats: [{ kind: 'agent' }, { kind: 'bot', style: 'balanced' }], seed: 7, tickMs: 0, window: 1, windowTimeoutMs: 150, autoStart: true,
    });
    closeServer = srv.close;
    const c = client(`ws://localhost:${srv.port}/ws`);
    await c.open();
    c.send({ t: 'hello', role: 'agent' });
    await c.next((m) => m.t === 'window' && m.tick >= 40);
    expect(srv.room.state.tick).toBeGreaterThanOrEqual(40);
  }, 30_000);

  it('two scripted agents finish a match in decision-window mode', async () => {
    const srv = await startServer({ port: 0, seats: [{ kind: 'agent' }, { kind: 'agent' }], seed: 3, tickMs: 0, window: 2 });
    closeServer = srv.close;
    const url = `ws://localhost:${srv.port}/ws`;
    const [a, b] = await Promise.all([
      runWsAgent(url, new ScriptedBot(STYLES.balanced), 0),
      runWsAgent(url, new ScriptedBot(STYLES.rush), 1),
    ]);
    expect(a.winner).not.toBeNull();
    expect(a.winner).toBe(b.winner);
  }, 90_000);

  it('a lead agent splits into two detachments; two sub-agents claim them and fight a full match', async () => {
    const srv = await startServer({ port: 0, seats: [{ kind: 'agent' }, { kind: 'bot', style: 'balanced' }], seed: 5, tickMs: 0 });
    closeServer = srv.close;
    const url = `ws://localhost:${srv.port}/ws`;
    const [lead, north, south] = await Promise.all([
      runWsAgent(url, new LeadBot(), 0),
      runWsAgent(url, new DetachmentBot('north'), 0, 'north'),
      runWsAgent(url, new DetachmentBot('south'), 0, 'south'),
    ]);
    expect(srv.room.state.over).toBe(true);
    expect([lead.role, north.role, south.role]).toEqual(['lead', 'sub', 'sub']);
    expect(north.winner).toBe(lead.winner);
    for (const sub of [north, south]) {
      expect(sub.sent).toBeGreaterThan(0); // they really commanded
      expect(sub.rejected / sub.sent).toBeLessThan(0.05); // and stayed inside their own detachment
    }
  }, 90_000);

  it('sub-agents need an existing detachment, and only one agent per detachment', async () => {
    const srv = await startServer({ port: 0, seats: [{ kind: 'human' }, { kind: 'bot', style: 'balanced' }], seed: 5, tickMs: 20, autoStart: true });
    closeServer = srv.close;
    const url = `ws://localhost:${srv.port}/ws`;
    const a = client(url);
    await a.open();
    a.send({ t: 'hello', role: 'agent', seat: 0, detachment: 'north' });
    expect(await a.next((m) => m.t === 'error')).toMatchObject({ reason: 'NO_DETACHMENT' });
    // The human side creates a detachment (later the browser will do this); an agent then joins it.
    applyCommand(srv.room.state, 0, { type: 'createDetachment', name: 'north', unitIds: srv.room.state.units.filter((u) => u.owner === 0).map((u) => u.id), share: 50 });
    a.send({ t: 'hello', role: 'agent', seat: 0, detachment: 'north' });
    const w = await a.next((m) => m.t === 'welcome');
    expect(w).toMatchObject({ role: 'sub', seat: 0, mode: 'standard' });
    const b = client(url);
    await b.open();
    b.send({ t: 'hello', role: 'agent', seat: 0, detachment: 'north' });
    expect(await b.next((m) => m.t === 'error')).toMatchObject({ reason: 'DETACHMENT_TAKEN' });
    // A sub-agent cannot use match controls.
    a.send({ t: 'control', action: 'pause' });
    expect(await a.next((m) => m.t === 'error' && m.reason === 'NOT_ALLOWED')).toBeTruthy();
    b.ws.close();
    a.ws.close();
  }, 30_000);

  it('a human receives only its own side\'s decision log, never the opponent\'s', async () => {
    const srv = await startServer({ port: 0, seats: [{ kind: 'human' }, { kind: 'bot', style: 'balanced' }], seed: 5, tickMs: 5, autoStart: true });
    closeServer = srv.close;
    const url = `ws://localhost:${srv.port}/ws`;
    const h = client(url);
    await h.open();
    h.send({ t: 'hello', role: 'human' });
    await h.next((m) => m.t === 'welcome');
    applyCommand(srv.room.state, 0, { type: 'createDetachment', name: 'north', unitIds: [], share: 50 });
    const a = client(url);
    await a.open();
    a.send({ t: 'hello', role: 'agent', seat: 0, detachment: 'north' });
    await a.next((m) => m.t === 'welcome');
    a.send({ t: 'report', text: 'holding north, waiting for reinforcements' });
    const got = await h.next((m) => m.t === 'notes' && m.entries.some((e) => e.kind === 'report' && e.pid === 0));
    expect(got).toMatchObject({ t: 'notes' });
    // The red bot logs a reason with nearly every order; let a few seconds pass.
    await new Promise((r) => setTimeout(r, 600));
    expect(srv.room.gateway.notesFor(1, 0).entries.length).toBeGreaterThan(0);
    const seen = h.inbox.flatMap((m) => (m.t === 'notes' ? m.entries : []));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((e) => e.pid === 0)).toBe(true);
    a.ws.close();
  }, 30_000);
});

