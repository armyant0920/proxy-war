// M7 stage 6 (first part): teammates carry out the captain's orders as given.
import { describe, expect, it } from 'vitest';
import { applyCommand, createMission, observe, step, type GameState, type Unit } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';
import { LocalAgents } from '../src/bots/local';
import { orderCommands, SquadBot, type SquadOrder } from '../src/bots/squad-orders';

const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** A squad game with the captain (seat 0) standing still and three teammates on orders. */
function game(): { s: GameState; bots: SquadBot[]; run: (ticks: number) => void } {
  const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 3, [0]);
  // No creatures: only the orders are being tested.
  for (const u of s.units) if (u.owner === 4) u.hp = 0;
  s.mission!.waves = null;
  s.mission!.boss = null;
  const agents = new LocalAgents(s, ['human', 'squad', 'squad', 'squad', null]);
  const bots = agents.agents.map((a) => a.bot as SquadBot);
  // Until told otherwise, each waits where it stands (as at the start of a game).
  bots.forEach((b, i) => { const h = hero(s, i + 1); b.order = { kind: 'hold', x: h.x, y: h.y }; });
  const run = (ticks: number) => { for (let i = 0; i < ticks; i++) step(s, agents.commands()); };
  return { s, bots, run };
}

describe('squad orders (M7 stage 6)', () => {
  it('waiting at the start: holding where they stand does not start the mission', () => {
    const { s, bots, run } = game();
    bots.forEach((b, i) => { const h = hero(s, i + 1); b.order = { kind: 'hold', x: h.x, y: h.y }; });
    const at = [1, 2, 3].map((p) => ({ ...hero(s, p) }));
    run(100);
    expect(s.mission!.begun).toBe(false);
    [1, 2, 3].forEach((p, i) => expect(dist(hero(s, p), at[i]!)).toBeLessThan(1));
  });

  it('hold a place: the teammate walks there and stays', () => {
    const { s, bots, run } = game();
    const spot = s.mission!.objectives.find((o) => o.kind === 'bomb')!;
    const to = { x: hero(s, 1).x + 6, y: hero(s, 1).y };
    bots[0]!.order = { kind: 'hold', ...to };
    run(160);
    expect(dist(hero(s, 1), to)).toBeLessThan(1.5);
    run(60);
    expect(dist(hero(s, 1), to)).toBeLessThan(1.5);
    expect(spot).toBeDefined();
  });

  it('do a switch: the teammate goes there and works it (and that starts the mission)', () => {
    const { s, bots, run } = game();
    const sw = s.mission!.objectives.find((o) => o.kind === 'switch')!;
    bots[1]!.order = { kind: 'work', objectiveId: sw.id };
    run(400);
    expect(dist(hero(s, 2), sw)).toBeLessThan(sw.radius + 0.5);
    expect(hero(s, 2).order.type).toBe('interact');
    expect(s.mission!.begun).toBe(true);
  });

  it('follow: the teammate keeps near the captain wherever the captain goes', () => {
    const { s, bots, run } = game();
    bots[2]!.order = { kind: 'follow' };
    const cap = hero(s, 0);
    run(10);
    cap.order = { type: 'move', x: cap.x + 5, y: cap.y } as Unit['order'];
    run(200);
    expect(dist(hero(s, 3), hero(s, 0))).toBeLessThan(4);
  });

  it('following is not standing by: the captain takes a switch, a follower goes and takes the other, the door opens', () => {
    const { s, bots, run } = game();
    const [a, b] = s.mission!.objectives.filter((o) => o.kind === 'switch');
    const cap = hero(s, 0);
    cap.x = a!.x; cap.y = a!.y;
    bots[0]!.order = { kind: 'follow' };
    bots[1]!.order = { kind: 'follow' };
    applyCommand(s, 0, { type: 'interact', objectiveId: a!.id });
    const went = new Set<number>();
    for (let i = 0; i < 20 * 40 && s.mission!.phase === 'door'; i++) {
      run(1);
      for (const p of [1, 2]) if (hero(s, p).order.type === 'interact') went.add(p);
    }
    expect(s.mission!.phase).not.toBe('door');
    // Only one of the two followers went; once the door is open it follows again.
    expect(went.size).toBe(1);
    run(20 * 5);
    expect(hero(s, [...went][0]!).order.type).not.toBe('interact');
  });

  it('the bomb before the doors are open: the teammate goes to the spot and waits there', () => {
    const { s } = game();
    const bomb = s.mission!.objectives.find((o) => o.kind === 'bomb')!;
    const order: SquadOrder = { kind: 'work', objectiveId: bomb.id };
    const cmds = orderCommands(observe(s, 1), 1, order, [0]);
    expect(cmds).toEqual([{ type: 'guard', unitIds: [hero(s, 1).id], x: bomb.x, y: bomb.y }]);
  });

  it('throw a grenade: walks into reach, throws once, then back to its post', () => {
    const { s, bots, run } = game();
    const h = hero(s, 1);
    const post = { x: h.x, y: h.y };
    const at = { x: h.x + 14, y: h.y };
    bots[0]!.action = { kind: 'throw', ...at };
    const used = () => s.players[1]!.hero!.readyAt[2]! > s.tick;
    let thrown = -1;
    for (let i = 0; i < 200 && thrown < 0; i++) { run(1); if (used()) thrown = s.tick; }
    expect(thrown).toBeGreaterThan(0);
    expect(bots[0]!.action).toBeNull();
    run(200);
    expect(dist(hero(s, 1), post)).toBeLessThan(1.5);
  });

  it('shoot a thing down (a hive): it walks into reach and fires until it breaks, then back to its post', () => {
    const { s, bots, run } = game();
    const hive = s.props.find((p) => s.content.props[p.type]?.nest)!;
    const c = { x: hive.tx + hive.w / 2, y: hive.ty + hive.h / 2 };
    bots[0]!.action = { kind: 'attack', ...c };
    let t = 0;
    for (; t < 20 * 30 && s.props.some((p) => p.id === hive.id); t++) run(1);
    expect(s.props.some((p) => p.id === hive.id)).toBe(false);
    expect(t).toBeLessThan(20 * 25);
    // A door that only the mission opens cannot be shot down.
    const door = s.props.find((p) => p.type === 'door')!;
    expect(applyCommand(s, 1, { type: 'breakProp', unitIds: [hero(s, 1).id], propId: door.id })).toMatchObject({ ok: false, reason: 'TARGET_INVALID' });
    run(10);
    expect(bots[0]!.action).toBeNull();
  });

  it('left to its own judgement, a teammate starts the mission and goes to work', () => {
    const { s, bots, run } = game();
    bots[0]!.order = { kind: 'free' };
    run(40);
    expect(s.mission!.begun).toBe(true);
  });
});

describe('upgrades under orders (v0.56.1)', () => {
  it('teammates following, holding or working still take their upgrades when the squad levels up; the captain is left to choose', async () => {
    const { s, bots, run } = game();
    const { squadXp } = await import('../src/sim/growth');
    bots[0]!.order = { kind: 'follow' };
    bots[1]!.order = { kind: 'hold', x: hero(s, 2).x, y: hero(s, 2).y };
    bots[2]!.order = { kind: 'work', objectiveId: s.mission!.objectives[0]!.id };
    squadXp(s, s.mission!.growth!.levels[2]!); // two levels at once
    run(40);
    const levels = s.mission!.growth!.level - 1;
    expect(levels).toBeGreaterThanOrEqual(2);
    for (const p of [1, 2, 3]) {
      expect(s.players[p]!.hero!.talents).toHaveLength(levels);
      expect(s.players[p]!.hero!.offers).toBeUndefined();
    }
    expect(s.players[0]!.hero!.talents).toHaveLength(0);
    expect(s.players[0]!.hero!.offers).toHaveLength(3);
    // As given straight to orderCommands (what the game page calls for each teammate).
    expect(orderCommands(observe(s, 0), 0, { kind: 'follow' }, [0]).some((c) => c.type === 'chooseTalent')).toBe(false);
  });
});
