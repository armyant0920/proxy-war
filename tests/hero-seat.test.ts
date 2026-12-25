// Hero versus with an AI commander (v0.62): one seat shared by two controllers. A lead beside a
// person (the person drives the hero), or a lead beside a pilot; the hero is never the lead's.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runAgent } from '../src/agents/run-agent';
import { CommanderBot } from '../src/bots/commander';
import { HeroPilot } from '../src/bots/hero-pilot';
import { HERO_VERSUS_CONTENT } from '../src/content/hero-versus';
import { Gateway } from '../src/gateway/gateway';
import type { ClientMessage, ServerMessage } from '../src/gateway/protocol';
import { Commander } from '../src/llm/commander';
import { createMcpServer, GameLink } from '../src/mcp/bridge';
import { memoryConnector } from '../src/net/channel';
import { Room } from '../src/server/room';
import { applyCommand, createGame, MODES, step, TICK_RATE, type Command, type GameState } from '../src/sim/index';

const rooms: Room[] = [];
afterEach(() => {
  for (const r of rooms.splice(0)) r.stop();
  vi.unstubAllGlobals();
});
const until = async (ok: () => boolean, ms = 15_000) => {
  const t0 = Date.now();
  while (!ok()) {
    if (Date.now() - t0 > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 5));
  }
};
const game = () => createGame({ seed: 5, content: HERO_VERSUS_CONTENT });
const heroId = (s: GameState, pid: number) => s.players[pid]!.hero?.unitId ?? null;
const soldier = (s: GameState, pid: number) => s.units.find((u) => u.owner === pid && u.id !== heroId(s, pid))!.id;
const pick: Command = { type: 'pickHero', hero: 'commander' };

describe('a seat shared through the gateway', () => {
  it('a lead beside a person commands the base and the army, never the hero; the person is not limited', () => {
    const s = game();
    const gw = new Gateway(s, ['human', 'agent']);
    const r = gw.addPart(0, 'army');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(gw.controller(r.id)).toMatchObject({ pid: 0, role: 'lead' });
    // The hero's own commands are refused before they cost anything.
    const before = gw.budget(r.id).commands;
    expect(gw.submit(r.id, pick)).toEqual({ ok: false, reason: 'HERO_NOT_YOURS' });
    expect(gw.submit(r.id, { type: 'useSkill', slot: 0 })).toEqual({ ok: false, reason: 'HERO_NOT_YOURS' });
    expect(gw.budget(r.id).commands).toBe(before);
    expect(gw.submit(0, pick).ok).toBe(true); // the person picks
    step(s, gw.drain());
    const hero = heroId(s, 0)!;
    const man = soldier(s, 0);
    expect(gw.submit(r.id, { type: 'attackMove', unitIds: [man, hero], x: 20, y: 20 })).toEqual({ ok: false, reason: 'HERO_NOT_YOURS' });
    expect(gw.submit(r.id, { type: 'attackMove', unitIds: [man], x: 20, y: 20 }).ok).toBe(true);
    const hq = s.buildings.find((b) => b.owner === 0)!;
    expect(gw.submit(r.id, { type: 'produce', buildingId: hq.id, unitType: 'rifleman' }).ok).toBe(true);
    expect(gw.submit(0, { type: 'steer', unitIds: [hero], dx: 1, dy: 0 }).ok).toBe(true);
    const results = step(s, gw.drain());
    expect(results.every((x) => x.ok)).toBe(true);
    // What it is told: the hero is the person's.
    const o = gw.observe(r.id);
    expect(o.ok && o.obs.you).toEqual({ role: 'lead', detachment: null, heroBy: 'human' });
    // One such lead per side, and only on a person's seat.
    expect(gw.addPart(0, 'army')).toEqual({ ok: false, reason: 'PART_TAKEN' });
    expect(gw.addPart(1, 'army')).toEqual({ ok: false, reason: 'NOT_SEATED' });
    expect(gw.addPart(0, 'hero')).toEqual({ ok: false, reason: 'NOT_SEATED' });
  });

  it('a pilot commands only the hero; the seat\'s lead loses it while the pilot is there', () => {
    const s = game();
    const gw = new Gateway(s, ['agent', 'agent']);
    // A plain lead has its hero, as always.
    expect(gw.submit(0, pick).ok).toBe(true);
    const o0 = gw.observe(1);
    expect(o0.ok && o0.obs.you).toEqual({ role: 'lead', detachment: null });
    const p = gw.addPart(1, 'hero');
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(gw.controller(p.id)).toMatchObject({ pid: 1, role: 'pilot' });
    expect(gw.submit(1, pick)).toEqual({ ok: false, reason: 'HERO_NOT_YOURS' });
    expect(gw.submit(p.id, pick).ok).toBe(true);
    step(s, gw.drain());
    const hero = heroId(s, 1)!;
    const man = soldier(s, 1);
    const hq = s.buildings.find((b) => b.owner === 1)!;
    expect(gw.submit(p.id, { type: 'attackMove', unitIds: [hero], x: 20, y: 20 }).ok).toBe(true);
    expect(gw.submit(p.id, { type: 'steer', unitIds: [hero], dx: 1, dy: 0 }).ok).toBe(true);
    expect(gw.submit(p.id, { type: 'roll', dx: 1, dy: 0 }).ok).toBe(true);
    for (const c of [
      { type: 'attackMove', unitIds: [man], x: 20, y: 20 },
      { type: 'attackMove', unitIds: [hero, man], x: 20, y: 20 },
      { type: 'attackMove', unitIds: [], x: 20, y: 20 },
      { type: 'produce', buildingId: hq.id, unitType: 'rifleman' },
      { type: 'createDetachment', name: 'x', unitIds: [hero], share: 10 },
    ] as Command[])
      expect(gw.submit(p.id, c)).toEqual({ ok: false, reason: 'HERO_ONLY' });
    expect(gw.submit(1, { type: 'move', unitIds: [hero], x: 20, y: 20 })).toEqual({ ok: false, reason: 'HERO_NOT_YOURS' });
    expect(gw.submit(1, { type: 'move', unitIds: [man], x: 20, y: 20 }).ok).toBe(true);
    const o = gw.observe(1);
    expect(o.ok && o.obs.you.heroBy).toBe('pilot');
    expect(gw.addPart(1, 'hero')).toEqual({ ok: false, reason: 'PART_TAKEN' });
    // The pilot leaves: the lead has the whole side again.
    gw.remove(p.id);
    expect(gw.submit(1, { type: 'move', unitIds: [hero], x: 20, y: 20 }).ok).toBe(true);
    expect(gw.budget(1).sharePercent).toBe(100);
  });

  it('the pilot\'s orders come out of the lead\'s part of the side\'s budget: two agents, the same total', () => {
    const s = game();
    const gw = new Gateway(s, ['agent', 'agent']);
    const mode = MODES[s.mode]!;
    expect(gw.budget(1).commandsPerSecond).toBe(mode.sideCommands.perSecond);
    const p = gw.addPart(1, 'hero');
    if (!p.ok) throw new Error('no pilot');
    expect(gw.budget(p.id).sharePercent).toBe(mode.pilotShare);
    expect(gw.budget(1).sharePercent).toBe(100 - mode.pilotShare);
    expect(gw.budget(1).commandsPerSecond + gw.budget(p.id).commandsPerSecond).toBeCloseTo(mode.sideCommands.perSecond, 9);
    expect(gw.budget(1).commands + gw.budget(p.id).commands).toBeLessThanOrEqual(mode.sideCommands.capacity);
    // Detachments take from the lead first; when they leave less than the pilot's share, the pilot gets what is left.
    const man = soldier(s, 1);
    expect(applyCommand(s, 1, { type: 'createDetachment', name: 'north', unitIds: [man], share: 90 }).ok).toBe(true);
    expect(gw.budget(p.id).sharePercent).toBe(10);
    expect(gw.budget(1).sharePercent).toBe(0);
    // The other side, with one agent, has exactly the same total.
    expect(gw.budget(0).commandsPerSecond).toBe(mode.sideCommands.perSecond);
  });
});

/** A person on a human seat over the in-memory link. */
function human(room: Room) {
  const got: ServerMessage[] = [];
  let id = 1;
  const ch = memoryConnector(room)({ open: () => ch.send({ t: 'hello', role: 'human' }), close: () => {}, error: () => {}, message: (m) => got.push(m) });
  return { got, send: (m: ClientMessage) => ch.send(m), cmd: (command: Command) => ch.send({ t: 'cmd', id: id++, command }), close: () => ch.close() };
}

describe('a hero-versus room', () => {
  it('person + scripted commander against scripted commander + pilot: everyone plays their part through the gateway, and a restart keeps them', async () => {
    const room = new Room({ seats: [{ kind: 'human' }, { kind: 'agent' }], seed: 6, content: HERO_VERSUS_CONTENT, tickMs: 0, shareSeats: true });
    rooms.push(room);
    const conn = () => memoryConnector(room);
    const h = human(room);
    const runs = [
      runAgent(conn(), new CommanderBot(), 0, undefined, 'army'),
      runAgent(conn(), new CommanderBot(), 1),
      runAgent(conn(), new HeroPilot('follow'), 1, undefined, 'hero'),
    ];
    for (const r of runs) r.done.catch(() => undefined);
    await until(() => room.started && room.state.tick > 5);
    h.cmd(pick);
    await until(() => room.state.tick > 60 * TICK_RATE);
    room.paused = true;
    const check = () => {
      const s = room.state;
      const log = room.exportReplay().commands.filter(([t]) => t <= s.tick);
      const mine = log.filter(([, p]) => p === 0).map(([, , c]) => c);
      const theirs = log.filter(([, p]) => p === 1).map(([, , c]) => c);
      // Both heroes are out: ours picked by the person, theirs by the pilot.
      expect(heroId(s, 0)).not.toBeNull();
      expect(s.players[1]!.hero).not.toBeNull();
      expect(theirs.filter((c) => c.type === 'pickHero')).toHaveLength(1);
      // Both commanders worked (points, units), and no order of theirs had a hero in it besides the pilot's own.
      for (const cmds of [mine, theirs]) expect(cmds.some((c) => c.type === 'capture' || c.type === 'produce' || c.type === 'build')).toBe(true);
      expect(runs.every((r) => r.stats.rejected === 0)).toBe(true);
    };
    check();
    expect(runs.map((r) => r.stats.role)).toEqual(['lead', 'lead', 'pilot']);
    // The person restarts: the commander beside them and the pilot are still there in the new game.
    room.paused = false;
    h.send({ t: 'control', action: 'restart', value: 7 });
    await until(() => room.state.seed === 7 && room.state.tick > 5);
    h.cmd(pick);
    await until(() => room.state.tick > 40 * TICK_RATE);
    room.paused = true;
    check();
    for (const r of runs) r.stop();
    h.close();
  }, 60_000);

  it('refuses a part that does not fit the seat, in words', async () => {
    const room = new Room({ seats: [{ kind: 'human' }, { kind: 'agent' }, { kind: 'bot', style: 'balanced' }], seed: 6, tickMs: 0, shareSeats: true });
    rooms.push(room);
    const ask = async (m: ClientMessage) => {
      const got: ServerMessage[] = [];
      const ch = memoryConnector(room)({ open: () => ch.send(m), close: () => {}, error: () => {}, message: (x) => got.push(x) });
      await until(() => got.some((x) => x.t === 'welcome' || x.t === 'error'));
      return got.find((x) => x.t === 'welcome' || x.t === 'error')!;
    };
    expect(await ask({ t: 'hello', role: 'agent', seat: 0, part: 'hero' })).toMatchObject({ t: 'error', reason: 'NO_SEAT' });
    expect(await ask({ t: 'hello', role: 'agent', seat: 2, part: 'hero' })).toMatchObject({ t: 'error', reason: 'NO_SEAT' });
    expect(await ask({ t: 'hello', role: 'agent', part: 'hero' })).toMatchObject({ t: 'error', reason: 'NO_SEAT' });
    expect(await ask({ t: 'hello', role: 'agent', seat: '1' as unknown as number, part: 'hero' })).toMatchObject({ t: 'error', reason: 'NO_SEAT' });
    expect(await ask({ t: 'hello', role: 'agent', seat: 1, part: 'hero' })).toMatchObject({ t: 'welcome', role: 'pilot', seat: 1 });
    expect(await ask({ t: 'hello', role: 'agent', seat: 1, part: 'hero' })).toMatchObject({ t: 'error', reason: 'NO_SEAT', detail: expect.stringContaining('pilot') });
    expect(await ask({ t: 'hello', role: 'agent', seat: 0, part: 'army' })).toMatchObject({ t: 'welcome', role: 'lead', seat: 0, kind: 'human' });
    expect(await ask({ t: 'hello', role: 'agent', seat: 0, part: 'army' })).toMatchObject({ t: 'error', reason: 'NO_SEAT' });
    // Neither took the seat: the room still waits for its person and its agent.
    expect(room.waitingFor()).toEqual([0, 1]);
    // "army" on an agent seat is that seat's own lead.
    expect(await ask({ t: 'hello', role: 'agent', seat: 1, part: 'army' })).toMatchObject({ t: 'welcome', role: 'lead', seat: 1, kind: 'agent' });
    expect(room.waitingFor()).toEqual([0]);
  });

  it('an ordinary room shares no seat: nobody who can connect takes a part of somebody\'s side', async () => {
    const room = new Room({ seats: [{ kind: 'human' }, { kind: 'agent' }], seed: 6, tickMs: 0 });
    rooms.push(room);
    for (const m of [{ seat: 0, part: 'army' }, { seat: 1, part: 'hero' }] as const) {
      const got: ServerMessage[] = [];
      const ch = memoryConnector(room)({ open: () => ch.send({ t: 'hello', role: 'agent', ...m }), close: () => {}, error: () => {}, message: (x) => got.push(x) });
      await until(() => got.length > 0);
      expect(got[0]).toMatchObject({ t: 'error', reason: 'NOT_ALLOWED' });
    }
    expect(room.gateway.controller(2)).toBeUndefined();
  });
});

describe('the AI commander of a hero-versus side', () => {
  async function armyLink(room: Room, seat: number) {
    const link = new GameLink(memoryConnector(room), seat, 'test', undefined, 'army');
    const mcp = createMcpServer(link);
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '1' });
    await Promise.all([mcp.connect(a), client.connect(b)]);
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const r = await client.callTool({ name, arguments: args });
      return (r.content as { type: string; text: string }[]).map((c) => c.text).join('\n');
    };
    return { link, client, call };
  }

  it('has no hero tools; its situation says who drives the hero and leaves it out of "all"; an order naming it is refused', async () => {
    const room = new Room({ seats: [{ kind: 'human' }, { kind: 'agent' }], seed: 6, content: HERO_VERSUS_CONTENT, tickMs: 0, shareSeats: true });
    rooms.push(room);
    const h = human(room);
    const enemy = runAgent(memoryConnector(room), new CommanderBot(), 1);
    enemy.done.catch(() => undefined);
    const { link, client, call } = await armyLink(room, 0);
    const names = (await client.listTools()).tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['attack_move', 'capture', 'produce', 'build', 'set_rally', 'report', 'wait_for_event']));
    for (const n of ['pick_hero', 'use_skill', 'choose_talent']) expect(names).not.toContain(n);
    expect(client.getInstructions()).toMatch(/hero.*NOT yours/s);
    expect(await call('get_rules')).toMatch(/hero versus.*driven by someone else/s);
    await until(() => room.started);
    expect(await call('get_situation')).toMatch(/HERO — driven by your human player.*NOT yours to order: not picked yet/);
    h.cmd(pick);
    await until(() => heroId(room.state, 0) !== null);
    room.paused = true;
    const hero = heroId(room.state, 0)!;
    const text = await call('get_situation');
    expect(text).toMatch(/role: commander of your side's base and army — the hero is driven by your human player/);
    expect(text).toMatch(new RegExp(`HERO — driven by your human player[^\\n]*: commander#${hero} level 1, hp `));
    expect(text).not.toMatch(/skills: 1\./);
    const mine = /Your units \((\d+)\)/.exec(text)!;
    expect(Number(mine[1])).toBe(room.state.units.filter((u) => u.owner === 0).length - 1);
    expect(text).not.toMatch(new RegExp(`ids [^\\n]*\\b${hero}\\b`));
    // "all" is the army; the hero keeps the order its driver gave it.
    expect(await call('attack_move', { units: ['all'], x: 30, y: 30 })).toMatch(/^ok: \d+ units/);
    expect(room.state.units.find((u) => u.id === hero)!.order.type).not.toBe('attackMove');
    expect(room.state.units.filter((u) => u.owner === 0 && u.id !== hero).every((u) => u.order.type === 'attackMove')).toBe(true);
    expect(await call('attack_move', { units: [hero], x: 30, y: 30 })).toMatch(/refused: HERO_NOT_YOURS/);
    link.close();
    enemy.stop();
    h.close();
  }, 30_000);

  it('an LLM commands red\'s army while a pilot drives red\'s hero, both through the gateway', async () => {
    // Fake LLM: every turn, everything attack-moves to the middle; then it ends the turn.
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as { messages: { role: string }[]; tools: { function: { name: string } }[] };
      const last = body.messages[body.messages.length - 1]!;
      const calls = last.role === 'tool'
        ? [{ id: 'w', type: 'function', function: { name: 'wait_for_event', arguments: '{}' } }]
        : [{ id: 'a', type: 'function', function: { name: 'attack_move', arguments: JSON.stringify({ units: ['all'], x: 40, y: 30 }) } }];
      (globalThis as { __tools?: string[] }).__tools = body.tools.map((t) => t.function.name);
      return new Response(JSON.stringify({ choices: [{ message: { content: 'push', tool_calls: calls } }], usage: { prompt_tokens: 5, completion_tokens: 1 } }), { status: 200, headers: { 'content-type': 'application/json' } });
    }));
    const room = new Room({ seats: [{ kind: 'bot', style: 'balanced' }, { kind: 'agent' }], seed: 9, content: HERO_VERSUS_CONTENT, tickMs: 0, shareSeats: true });
    rooms.push(room);
    const pilot = runAgent(memoryConnector(room), new HeroPilot('follow'), 1, undefined, 'hero');
    pilot.done.catch(() => undefined);
    const cmd = new Commander({ provider: 'openai', baseUrl: 'http://fake/v1', model: 'fake', apiKey: '' }, memoryConnector(room), 1, () => {}, { army: 'pilot', every: 5 });
    void cmd.run();
    await until(() => cmd.turns >= 3 || cmd.status === 'error', 30_000);
    expect(cmd.status).not.toBe('error');
    room.paused = true;
    cmd.stop();
    pilot.stop();
    expect((globalThis as { __tools?: string[] }).__tools).not.toContain('use_skill');
    const s = room.state;
    const hero = s.players[1]!.hero;
    expect(hero).not.toBeNull();
    const red = room.exportReplay().commands.filter(([, p]) => p === 1).map(([, , c]) => c);
    const marches = red.filter((c) => c.type === 'attackMove' && c.x === 40 && c.y === 30) as Extract<Command, { type: 'attackMove' }>[];
    expect(marches.length).toBeGreaterThanOrEqual(2);
    // The LLM's "all" never had the hero in it; the hero's orders are the pilot's.
    const body = red.flatMap((c) => ('unitIds' in c && c.unitIds.length === 1 && (c.type === 'attackMove' || c.type === 'capture' || c.type === 'move') ? c.unitIds : []));
    const heroUnit = hero!.unitId ?? body[0];
    for (const m of marches) expect(m.unitIds).not.toContain(heroUnit);
    expect(red.some((c) => c.type === 'pickHero')).toBe(true);
    expect(pilot.stats.sent).toBeGreaterThan(1);
    expect(pilot.stats.rejected).toBe(0);
    expect(cmd.log.some((e) => e.kind === 'result')).toBe(false); // nothing of the LLM's was refused
  }, 60_000);
});
