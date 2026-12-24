// v0.60: the one-round game's building blocks — a `survive` step, a level's kit, the kill tally,
// "leader first" for game-run teammates, and the fixes to a step's bug waves.
import { describe, expect, it } from 'vitest';
import { applyCommand, createMission, observe, step, CREATURE_SEAT, type GameState, type Level, type Unit } from '../src/sim/index';
import { applyDamage, shotsLeft, unitStats } from '../src/sim/heroes';
import { hashState } from '../src/sim/hash';
import { leftToLeader } from '../src/sim/leader-first';
import { layPickups } from '../src/sim/pickups';
import { ARCADE_LEVELS, SQUAD_CONTENT } from '../src/content/squad';
import { createUnit } from '../src/sim/entities';
import { squadPlan } from '../src/bots/squad';
import { orderCommands } from '../src/bots/squad-orders';
import { pilotCommands } from '../src/bots/squad-pilot';

const ROWS = [
  '########################################',
  '#n....................................n#',
  '#......................................#',
  '#......................................#',
  '#..................12..................#',
  '#..................34..................#',
  '#......................................#',
  '#......................................#',
  '#n...................................Xn#',
  '########################################',
];
const BASE: Level = {
  name: 'survive test', hero: 'trooper_follow', creatures: {}, respawn: 5, switchHold: 2, bombHold: 2, bombTimer: 60,
  reach: { switch: 1.3, bomb: 1.6, extract: 3 },
  steps: [{ do: 'survive', seconds: 3, text: '撐住' }, { do: 'extract' }],
  layout: ROWS,
};
const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const run = (s: GameState, n: number) => { for (let i = 0; i < n; i++) step(s); };

describe('a survive step', () => {
  it('is done when its seconds are up; the observation says how long is left; nothing to stand on', () => {
    const s = createMission(BASE, SQUAD_CONTENT);
    expect(s.mission!.phase).toBe('survive');
    const o = () => observe(s, 0).mission!.objectives.find((x) => x.kind === 'survive')!;
    expect(o().left).toBe(3);
    hero(s, 0).x = 3; // wherever the heroes are
    run(s, 20);
    expect(o().left).toBeCloseTo(2, 5);
    expect(o().progress).toBeCloseTo(1 / 3, 5);
    run(s, 40);
    expect(s.mission!.phase).toBe('extract');
    expect(s.mission!.objectives.find((x) => x.kind === 'survive')!.done).toBe(true);
  });

  it("waits for the leader's first order when the level does", () => {
    const s = createMission({ ...BASE, waitForOrders: true }, SQUAD_CONTENT);
    run(s, 100);
    expect(s.mission!.phase).toBe('survive');
    applyCommand(s, 0, { type: 'startMission' });
    run(s, 61);
    expect(s.mission!.phase).toBe('extract');
  });

  it('with nobody leading the scripted squad stays together where it started; with a person, it follows', () => {
    const s = createMission(BASE, SQUAD_CONTENT, 1, []);
    const plan = squadPlan(observe(s, 1), []);
    expect([...plan.values()].every((j) => j.guard)).toBe(true);
    const led = squadPlan(observe(s, 1), [0]);
    expect([1, 2, 3].every((p) => led.get(p)?.follow)).toBe(true);
  });
});

describe("a step's waves", () => {
  const WAVES: Level = {
    ...BASE,
    steps: [
      { do: 'survive', seconds: 2, waves: { every: 0.5, size: 3, cap: 4, kinds: ['swarmling'] } },
      { do: 'survive', seconds: 30, waves: { every: 0.5, size: 3, cap: 4, kinds: ['swarmling'] } },
    ],
  };
  const dull = (s: GameState) => { for (const u of s.units) if (u.owner === CREATURE_SEAT) u.hp = 1e6; };

  it('charge the hero nearest where they come out, whichever seat that is (it was always the first seat)', () => {
    const s = createMission(WAVES, SQUAD_CONTENT);
    // Everyone faces west, in the west half; seat 3 alone stands far east, near the east spots.
    for (const p of [0, 1, 2, 3]) { const h = hero(s, p); h.fx = -1; h.fy = 0; h.x = 12 + p; h.y = 4.5; }
    const far = hero(s, 3);
    far.x = 26; far.y = 5.5;
    run(s, 11);
    const bugs = s.units.filter((u) => u.owner === CREATURE_SEAT);
    expect(bugs.length).toBe(3);
    expect(bugs[0]!.x).toBeGreaterThan(30); // out of an east spot (the west ones are in sight)
    const o = bugs[0]!.order as { type: string; x: number; y: number };
    expect(o.type).toBe('attackMove');
    expect(Math.hypot(o.x - far.x, o.y - far.y)).toBeLessThan(1);
  });

  it("the cap counts every step's bugs still out (they piled up step after step)", () => {
    const s = createMission(WAVES, SQUAD_CONTENT);
    for (const p of [0, 1, 2, 3]) { const h = hero(s, p); h.fx = 0; h.fy = -1; }
    for (let i = 0; i < 40; i++) { step(s); dull(s); for (const p of [0, 1, 2, 3]) hero(s, p).hp = 600; }
    expect(s.mission!.step).toBe(1);
    const first = s.units.filter((u) => u.owner === CREATURE_SEAT).length;
    expect(first).toBe(4);
    for (let i = 0; i < 60; i++) { step(s); dull(s); for (const p of [0, 1, 2, 3]) hero(s, p).hp = 600; }
    expect(s.units.filter((u) => u.owner === CREATURE_SEAT).length).toBe(4);
  });
});

describe("a level's kit", () => {
  it('every hero starts with its talents; without one, nothing changes', () => {
    const plain = createMission(BASE, SQUAD_CONTENT);
    const kit = createMission({ ...BASE, growth: { levels: [0, 100], pool: [], kit: ['kit_arcade', 'no_such_talent'] } }, SQUAD_CONTENT);
    for (const p of [0, 1, 2, 3]) expect(kit.players[p]!.hero!.talents).toEqual(['kit_arcade']);
    expect(plain.players[0]!.hero!.talents).toEqual([]);
    expect(unitStats(kit, hero(kit, 0)).speed).toBeGreaterThan(unitStats(plain, hero(plain, 0)).speed);
  });

  it('its roll fills the magazines (a switch a talent turns on); a plain roll does not', () => {
    for (const [level, full] of [[{ ...BASE, growth: { levels: [0, 100], pool: [], kit: ['kit_arcade'] } }, true], [BASE, false]] as [Level, boolean][]) {
      const s = createMission(level, SQUAD_CONTENT);
      const h = s.players[0]!.hero!;
      const mag = shotsLeft(s, h, 0);
      for (let i = 0; i < 5; i++) { applyCommand(s, 0, { type: 'useSkill', slot: 0, x: 30, y: 4.5 }); run(s, 4); }
      expect(shotsLeft(s, h, 0)).toBeLessThan(mag);
      expect(applyCommand(s, 0, { type: 'roll', dx: 1, dy: 0 })).toEqual({ ok: true });
      expect(shotsLeft(s, h, 0) === mag).toBe(full);
    }
  });
});

describe('the kill tally', () => {
  it('a bug that falls is a kill for the seat that hit it last; it is in the observation and the hash', () => {
    const s = createMission(BASE, SQUAD_CONTENT);
    const before = hashState(s);
    const a = createUnit(s, CREATURE_SEAT, 'swarmling', 30, 2);
    const b = createUnit(s, CREATURE_SEAT, 'swarmling', 31, 2);
    applyDamage(s, a, 10, hero(s, 1));
    applyDamage(s, a, 1e4, hero(s, 2));
    applyDamage(s, b, 1e4, hero(s, 0));
    step(s);
    expect(s.mission!.tally.kills).toEqual([1, 0, 1, 0]);
    expect(observe(s, 3).mission!.kills).toEqual([1, 0, 1, 0]);
    const t = createMission(BASE, SQUAD_CONTENT);
    step(t);
    expect(hashState(t)).not.toBe(before);
    t.mission!.tally.kills[0] = 5;
    const h1 = hashState(t);
    t.mission!.tally.kills[0] = 6;
    expect(hashState(t)).not.toBe(h1);
  });
});

describe('leader first', () => {
  const LEAD: Level = { ...BASE, leaderFirst: true, steps: [{ do: 'survive', seconds: 600 }] };
  const setup = (level: Level, humans: number[]) => {
    const s = createMission(level, SQUAD_CONTENT, 1, humans);
    const lead = hero(s, 0);
    lead.fx = 1; lead.fy = 0; // the leader looks east
    return s;
  };

  it('teammates leave far bugs to the leader, closer still in front; near anyone, they are everyone\'s', () => {
    const s = setup(LEAD, [0]);
    const mate = hero(s, 1);
    const at = (x: number, y: number) => createUnit(s, CREATURE_SEAT, 'swarmling', x, y);
    expect(leftToLeader(s, mate, at(29, 4.5))).toBe(true); // far in front
    expect(leftToLeader(s, mate, at(24.5, 4.5))).toBe(true); // 5 tiles in front: still the leader's
    expect(leftToLeader(s, mate, at(22.5, 4.5))).toBe(false); // on top of them
    expect(leftToLeader(s, mate, at(14.5, 4.5))).toBe(false); // 5 tiles behind: a teammate's
    expect(leftToLeader(s, mate, at(10, 4.5))).toBe(true); // far behind
    expect(leftToLeader(s, hero(s, 0), at(30, 5))).toBe(false); // the person shoots what they like
    // Bugs that fight from far off would never come close: never left.
    expect(leftToLeader(s, mate, createUnit(s, CREATURE_SEAT, 'spitter', 29, 4.5))).toBe(false);
  });

  it('off without the level saying so, with nobody leading, and while the leader is down or badly hurt', () => {
    const far = (s: GameState) => createUnit(s, CREATURE_SEAT, 'swarmling', 29, 4.5);
    const plain = setup({ ...LEAD, leaderFirst: undefined }, [0]);
    expect(leftToLeader(plain, hero(plain, 1), far(plain))).toBe(false);
    const bots = setup(LEAD, []);
    expect(leftToLeader(bots, hero(bots, 1), far(bots))).toBe(false);
    const s = setup(LEAD, [0]);
    const bug = far(s);
    expect(leftToLeader(s, hero(s, 1), bug)).toBe(true);
    hero(s, 0).hp = 100;
    expect(leftToLeader(s, hero(s, 1), bug)).toBe(false);
  });

  it('in play: a teammate holds its fire at a far bug in front of the leader, and shoots one that comes close', () => {
    for (const [leaderFirst, shot] of [[true, false], [undefined, true]] as [true | undefined, boolean][]) {
      const s = setup({ ...LEAD, leaderFirst }, [0]);
      const bug = createUnit(s, CREATURE_SEAT, 'swarmling', 28.5, 4.5);
      bug.hp = 1e5;
      bug.buffs.push({ skill: 'test:held', until: s.tick + 1000, p: { root: 1, stun: 1 } });
      for (const p of [1, 2, 3]) { const h = hero(s, p); h.fx = 1; h.fy = 0; }
      for (let i = 0; i < 30; i++) { hero(s, 0).fx = 1; hero(s, 0).fy = 0; step(s); }
      expect(bug.hp < 1e5).toBe(shot);
      if (leaderFirst) {
        bug.x = 22.5; // now it is on them
        run(s, 30);
        expect(bug.hp).toBeLessThan(1e5);
      }
    }
  });

  it('weapons on the ground are for the people: a teammate walks past, the leader takes it', () => {
    const s = setup(LEAD, [0]);
    const mate = hero(s, 1);
    mate.x = 30; mate.y = 2.5; // away from the others
    layPickups(s, 'arms', [{ x: mate.x, y: mate.y }]);
    run(s, 3);
    expect(s.mission!.pickups).toHaveLength(1);
    expect(s.players[1]!.hero!.special).toBeUndefined();
    hero(s, 0).x = mate.x; hero(s, 0).y = mate.y + 0.3;
    run(s, 2);
    expect(s.mission!.pickups ?? []).toHaveLength(0);
    expect(s.players[0]!.hero!.special).toBeDefined();
  });
});

describe('the one-round level', () => {
  it('builds, and a stand-in leader with three followers plays it to the end the same way twice', () => {
    const level = ARCADE_LEVELS[0]!.level;
    expect(level.arcade).toBe(true);
    const play = () => {
      const s = createMission(level, SQUAD_CONTENT, 3, [0]);
      for (let t = 0; t < 20 * 120 && !s.over; t++) {
        if (t % 2 === 0) for (const c of pilotCommands(observe(s, 0))) applyCommand(s, 0, c);
        if (t % 10 === 0) for (const seat of [1, 2, 3]) for (const c of orderCommands(observe(s, seat), seat, { kind: 'follow' }, [0])) applyCommand(s, seat, c);
        step(s);
      }
      return s;
    };
    const a = play(), b = play();
    expect(hashState(a)).toBe(hashState(b));
    // Two minutes in: past the first waves, levelled up several times, the leader has kills of its own.
    expect(a.mission!.step).toBeGreaterThanOrEqual(2);
    expect(a.mission!.growth!.level).toBeGreaterThanOrEqual(5);
    expect(a.mission!.tally.kills[0]).toBeGreaterThan(50);
    expect(a.players.slice(0, 4).every((p) => p.hero!.talents.includes('kit_arcade'))).toBe(true);
  }, 120_000);
});
