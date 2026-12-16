// M4f: a single-player game handed to an in-page Room, units delegated to a
// scripted or LLM sub-agent with a guideline, messages from the player, recall.
import { afterEach, describe, expect, it } from 'vitest';
import { runAgent } from '../src/agents/run-agent';
import { DetachmentBot } from '../src/bots/command';
import { LocalAgents } from '../src/bots/local';
import { runReplay, type LoggedCommand } from '../src/bots/replay';
import type { ClientMessage, ServerMessage } from '../src/gateway/protocol';
import { Commander } from '../src/llm/commander';
import { memoryConnector } from '../src/net/channel';
import { Room } from '../src/server/room';
import { createGame, step, type Command } from '../src/sim/index';
import { hashState } from '../src/sim/hash';

const rooms: Room[] = [];
afterEach(() => { for (const r of rooms.splice(0)) r.stop(); });

/** A human client over the in-memory link: sends commands, keeps the latest view. */
function human(room: Room) {
  const got: ServerMessage[] = [];
  let id = 1;
  const ch = memoryConnector(room)({ open: () => ch.send({ t: 'hello', role: 'human' }), close: () => {}, error: () => {}, message: (m) => got.push(m) });
  const send = (m: ClientMessage) => ch.send(m);
  return {
    got,
    cmd: (command: Command) => send({ t: 'cmd', id: id++, command }),
    close: () => ch.close(),
  };
}
const until = async (ok: () => boolean, ms = 10_000) => {
  const t0 = Date.now();
  while (!ok()) {
    if (Date.now() - t0 > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 5));
  }
};

/** A local game (human seat 0 doing nothing, bot seat 1) played for a while, as the browser does before any delegation. */
function localGame(seconds: number) {
  const state = createGame({ seed: 4 });
  const local = new LocalAgents(state, ['human', 'balanced']);
  const log: LoggedCommand[] = [];
  while (state.tick < seconds * 20) {
    const cmds = local.commands();
    for (const c of cmds) log.push([state.tick, c.player, c.command]);
    step(state, cmds);
  }
  return { state, log };
}

describe('delegation (M4f)', () => {
  it('an in-page room takes over a game in progress; its replay still rebuilds the whole game', async () => {
    const { state, log } = localGame(30);
    const room = new Room({ seats: [{ kind: 'human' }, { kind: 'bot', style: 'balanced' }], resume: { state, log }, tickMs: 0, debug: true });
    rooms.push(room);
    expect(room.state).toBe(state);
    const h = human(room);
    await until(() => room.state.tick >= 30 * 20 + 400);
    room.paused = true;
    h.close();
    const r = room.exportReplay(0);
    expect(r.tick).toBe(room.state.tick);
    expect(hashState(runReplay(r))).toBe(hashState(room.state));
  }, 30_000);

  it('a scripted sub-agent commands only the delegated units; recalling hands them back', async () => {
    const { state, log } = localGame(5);
    const room = new Room({ seats: [{ kind: 'human' }, { kind: 'bot', style: 'balanced' }], resume: { state, log }, tickMs: 2, debug: true });
    rooms.push(room);
    const h = human(room);
    await until(() => room.started);
    const mine = room.state.units.filter((u) => u.owner === 0 && u.hp > 0).sort((a, b) => a.id - b.id);
    const delegated = mine.slice(0, 2).map((u) => u.id);
    const kept = mine.slice(2).map((u) => u.id);
    h.cmd({ type: 'createDetachment', name: '北翼', unitIds: delegated, share: 100, mission: '佔領北邊的據點' });
    await until(() => room.state.detachments.length === 1);
    const det = room.state.detachments[0]!;
    const run = runAgent(memoryConnector(room), new DetachmentBot('north'), 0, det.id);
    await until(() => run.stats.sent >= 2);
    const unit = (id: number) => room.state.units.find((u) => u.id === id)!;
    await until(() => delegated.some((id) => unit(id).order.type !== 'idle')); // the agent took them somewhere
    expect(kept.every((id) => unit(id).order.type === 'idle')).toBe(true); // and left the rest alone
    expect(run.stats.rejected).toBe(0);
    // Recall: the agent leaves, the detachment is disbanded, the units are the player's again.
    run.stop();
    h.cmd({ type: 'disbandDetachment', detachmentId: det.id });
    await until(() => room.state.detachments.length === 0);
    expect(delegated.every((id) => unit(id).detachment === null || unit(id).detachment === undefined)).toBe(true);
  }, 30_000);

  it('an LLM sub-agent gets the guideline and the strategy, and a message from the player wakes it in real time', async () => {
    const bodies: { messages: { role: string; content: unknown }[] }[] = [];
    const orig = globalThis.fetch;
    globalThis.fetch = (async (_url: string, init: { body: string }) => {
      const body = JSON.parse(init.body);
      bodies.push(body);
      const n = bodies.length;
      const last = body.messages[body.messages.length - 1];
      const calls = last.role === 'tool'
        ? [{ id: `w${n}`, type: 'function', function: { name: 'wait_for_event', arguments: JSON.stringify({ max_seconds: 30 }) } }]
        : [
            { id: `c${n}`, type: 'function', function: { name: 'capture', arguments: JSON.stringify({ units: 'all', point: 'A' }) } },
            { id: `w${n}`, type: 'function', function: { name: 'wait_for_event', arguments: JSON.stringify({ max_seconds: 30 }) } },
          ];
      return new Response(JSON.stringify({ choices: [{ message: { content: '', tool_calls: calls } }] }));
    }) as typeof fetch;
    try {
      const { state, log } = localGame(5);
      const room = new Room({ seats: [{ kind: 'human' }, { kind: 'bot', style: 'balanced' }], resume: { state, log }, tickMs: 5, debug: true });
      rooms.push(room);
      const h = human(room);
      await until(() => room.started);
      const ids = room.state.units.filter((u) => u.owner === 0).map((u) => u.id).slice(0, 2);
      h.cmd({ type: 'createDetachment', name: '北翼', unitIds: ids, share: 100, mission: 'hold point A' });
      await until(() => room.state.detachments.length === 1);
      const det = room.state.detachments[0]!;
      const cmd = new Commander({ provider: 'openai', baseUrl: 'http://fake/v1', model: 'fake', apiKey: '' }, memoryConnector(room), 0, () => {}, { detachment: det.id, doctrine: 'Play safe, expand early.' });
      void cmd.run();
      await until(() => bodies.length >= 2);
      const system = String(bodies[0]!.messages[0]!.content);
      expect(system).toMatch(/real time/);
      expect(system).toMatch(/one detachment for a human player/);
      expect(system).toMatch(/Play safe, expand early\./);
      expect(String(bodies[0]!.messages[1]!.content)).toMatch(/Mission: hold point A/);
      // Its orders reached only its own units.
      await until(() => ids.some((id) => room.state.units.find((u) => u.id === id)!.order.type === 'capture'));
      expect(room.state.units.filter((u) => u.owner === 0 && !ids.includes(u.id)).every((u) => u.order.type !== 'capture')).toBe(true);
      // A message: wait_for_event (30 s of game time) returns early and the next turn carries it.
      const before = bodies.length;
      const tick0 = room.state.tick;
      cmd.tell('build more barracks');
      await until(() => bodies.slice(before).some((b) => JSON.stringify(b.messages).includes('build more barracks')));
      expect(room.state.tick - tick0).toBeLessThan(20 * 20);
      expect(cmd.log.some((e) => e.kind === 'human' && e.text.includes('build more barracks'))).toBe(true);
      cmd.stop();
      h.close();
    } finally {
      globalThis.fetch = orig;
    }
  }, 30_000);
});
