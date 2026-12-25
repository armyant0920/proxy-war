// Lane games (v0.63, docs/hero-lanes.md): the level builds as two mirrored sides, troops walk
// their lanes and keep to them, towers pick their targets by rule, buildings fall in order,
// heroes come back at their base, experience comes from what falls near, and a base down ends it.
import { describe, expect, it } from 'vitest';
import { alongLane, applyCommand, createLanes, hashState, laneSide, observe, step, TICK_RATE, type GameState, type LaneLevel, type Unit } from '../src/sim/index';
import { createUnit } from '../src/sim/entities';
import { maxHp } from '../src/sim/heroes';
import { laneShielded } from '../src/sim/lanes';
import { LANES_CONTENT, LANE_LEVELS } from '../src/content/lanes';
import { LocalAgents } from '../src/bots/local';
import { wayAlong } from '../src/client/lanes-ui';
import { makeReplay, parseReplay, runReplay, type LoggedCommand } from '../src/bots/replay';

const LEVEL = LANE_LEVELS[0]!.level;
const C = LANES_CONTENT;
const game = (seed = 1, humans: number[] = [0]): GameState => createLanes(LEVEL, C, seed, humans);
const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const run = (s: GameState, ticks: number, until?: () => boolean): void => { for (let i = 0; i < ticks && !s.over; i++) { step(s); if (until?.()) return; } };
const building = (s: GameState, side: number, role: string, lane = -1) => {
  const st = s.lanes!.structures.find((x) => x.side === side && x.role === role && (lane < 0 || x.lane === lane))!;
  return s.buildings.find((b) => b.id === st.id)!;
};
/** Put a unit somewhere without the game's say (tests only). */
const put = (u: Unit, x: number, y: number): void => { u.x = x; u.y = y; u.path = null; u.pathGoal = null; };
/** Hold the waves back, so a test's own units are the only ones about. */
const noWaves = (s: GameState): void => { s.lanes!.nextWave = 1e9; };

describe('a lane level', () => {
  it('builds two mirrored sides: seats, teams, a tower then a fort on each lane, a base each', () => {
    const s = game();
    const l = s.lanes!;
    expect(l.sides[0].heroes).toEqual([0, 1, 2]);
    expect(l.sides[1].heroes).toEqual([3, 4, 5]);
    expect(s.players.map((p) => p.team)).toEqual([0, 0, 0, 1, 1, 1, 0, 1]);
    const W = s.map.width, H = s.map.height;
    for (const side of [0, 1]) {
      for (let lane = 0; lane < l.lanes.length; lane++) {
        const mine = l.structures.filter((x) => x.side === side && x.lane === lane).sort((a, b) => a.tier - b.tier);
        expect(mine.map((x) => x.role), `side ${side} lane ${lane}`).toEqual(['tower', 'fort']);
      }
      expect(l.structures.filter((x) => x.side === side && x.role === 'base')).toHaveLength(1);
    }
    // Every building and hero of side 0 has its mirror image on side 1.
    for (const b of s.buildings.filter((x) => laneSide(l, x.owner) === 0))
      expect(s.buildings.some((o) => laneSide(l, o.owner) === 1 && o.type === b.type && o.tx === W - b.tx - b.w && o.ty === H - b.ty - b.h), `building ${b.id}`).toBe(true);
    for (let k = 0; k < 3; k++) {
      const a = hero(s, k), b = hero(s, 3 + k);
      expect(a.x + b.x).toBeCloseTo(W, 9);
      expect(a.y + b.y).toBeCloseTo(H, 9);
    }
  });

  it('is refused when it is not point-symmetric, or a building has no whole footprint', () => {
    const bad: LaneLevel = JSON.parse(JSON.stringify(LEVEL));
    bad.layout[5] = bad.layout[5]!.slice(0, 6) + '#' + bad.layout[5]!.slice(7);
    expect(() => createLanes(bad, C)).toThrow(/point-symmetric/);
    const cut: LaneLevel = JSON.parse(JSON.stringify(LEVEL));
    const H = cut.layout.length, W = cut.layout[0]!.length;
    const y = cut.layout.findIndex((r) => r.includes('TT'));
    const x = cut.layout[y]!.indexOf('TT');
    const set = (yy: number, xx: number, ch: string) => { cut.layout[yy] = cut.layout[yy]!.slice(0, xx) + ch + cut.layout[yy]!.slice(xx + 1); };
    set(y, x, '.');
    set(H - 1 - y, W - 1 - x, '.');
    expect(() => createLanes(cut, C)).toThrow(/footprint/);
  });
});

describe('waves', () => {
  it('come out for both sides on every lane, and walk their lane toward the other base', () => {
    const s = game(1, []);
    const l = s.lanes!;
    run(s, l.nextWave + 2);
    const troops = s.units.filter((u) => u.lane !== undefined);
    for (const side of [0, 1]) for (let lane = 0; lane < l.lanes.length; lane++) expect(troops.filter((u) => laneSide(l, u.owner) === side && u.lane === lane).length, `side ${side} lane ${lane}`).toBeGreaterThanOrEqual(5);
    const before = new Map(troops.map((u) => [u.id, alongLane(l.lanes[u.lane!]!.path, u).at]));
    run(s, 8 * TICK_RATE);
    for (const u of troops) {
      const now = alongLane(l.lanes[u.lane!]!.path, u);
      const gone = (now.at - before.get(u.id)!) * (laneSide(l, u.owner) === 0 ? 1 : -1);
      expect(gone, `troop ${u.id}`).toBeGreaterThan(12);
      expect(now.off, `troop ${u.id} off its lane`).toBeLessThan(4);
    }
  });

  it('meet in the middle and fight; the next wave comes on the clock', () => {
    const s = game(1, []);
    const first = s.lanes!.nextWave;
    run(s, first + 30 * TICK_RATE);
    expect(s.lanes!.wave).toBe(2);
    expect(s.lanes!.tally.troops[0]! + s.lanes!.tally.troops[1]!).toBeGreaterThan(0);
  });

  it('a troop does not follow a hero far off its lane', () => {
    const s = game();
    noWaves(s);
    const l = s.lanes!;
    const path = l.lanes[0]!.path;
    // A side-1 troop on the north lane, and our hero standing well south of it in the middle pass (out of its own gun's reach too).
    const t = createUnit(s, l.sides[1].army, 'lane_blade', 36, 7.5);
    t.stance = 'aggressive';
    t.lane = 0;
    t.laneAt = 1;
    t.order = { type: 'attackMove', x: path[1]!.x, y: path[1]!.y };
    const h = hero(s, 0);
    put(h, 36, 7.5 + l.waves.leash + 3.5);
    run(s, 4 * TICK_RATE);
    expect(t.targetId).not.toBe(h.id);
    expect(alongLane(path, t).off).toBeLessThan(2);
    // Inside the leash it does go for the hero.
    const t2 = createUnit(s, l.sides[1].army, 'lane_blade', 40, 7.5);
    t2.stance = 'aggressive';
    t2.lane = 0;
    t2.laneAt = 1;
    put(h, 37, 9.5);
    run(s, TICK_RATE);
    expect(t2.targetId).toBe(h.id);
  });
});

describe('towers', () => {
  /** Our hero and some of our troops set down inside the enemy north tower's reach. */
  function atTower(troops: number) {
    const s = game();
    noWaves(s);
    const l = s.lanes!;
    const tower = building(s, 1, 'tower', 0);
    const h = hero(s, 0);
    put(h, tower.tx - 4, tower.ty - 1.5);
    const mine: Unit[] = [];
    for (let i = 0; i < troops; i++) { const t = createUnit(s, l.sides[0].army, 'lane_blade', tower.tx - 2, tower.ty - 3 + i); t.stance = 'hold'; mine.push(t); }
    return { s, tower, h, mine };
  }

  it('shoot the troops first while any is in reach', () => {
    const { s, tower, h, mine } = atTower(2);
    run(s, 3 * TICK_RATE);
    expect(mine.some((t) => t.hp < maxHp(s, t))).toBe(true);
    expect(h.hp).toBe(maxHp(s, h));
    expect(mine.map((t) => t.id)).toContain(tower.targetId);
  });

  it('a hero alone under a tower dies', () => {
    const { s, h } = atTower(0);
    const id = h.id;
    run(s, 12 * TICK_RATE, () => !s.units.some((u) => u.id === id));
    expect(s.units.some((u) => u.id === id)).toBe(false);
    expect(s.players[0]!.hero!.respawnAt).not.toBeNull();
  });

  it('turn on an enemy hero that hurts one of their own heroes in reach (a call for help)', () => {
    const { s, tower, h, mine } = atTower(2);
    const foe = hero(s, 3);
    put(foe, tower.tx - 1.5, tower.ty - 2);
    // (Their hero holds its fire, so ours is not drawn into shooting back by itself.)
    s.players[3]!.hero!.readyAt = s.players[3]!.hero!.readyAt.map(() => 1e9);
    run(s, 2 * TICK_RATE);
    expect(mine.map((t) => t.id)).toContain(tower.targetId);
    // Our hero shoots theirs: the tower lets the troops be and shoots our hero.
    applyCommand(s, 0, { type: 'useSkill', slot: 0, x: foe.x, y: foe.y });
    run(s, TICK_RATE, () => tower.targetId === h.id);
    expect(tower.targetId).toBe(h.id);
  });
});

describe('buildings fall in order', () => {
  it('a fort takes nothing while its lane\'s tower stands, the base nothing while every fort stands', () => {
    const s = game();
    noWaves(s);
    const tower = building(s, 1, 'tower', 0), fort = building(s, 1, 'fort', 0), base = building(s, 1, 'base');
    expect(laneShielded(s, tower)).toBe(false);
    expect(laneShielded(s, fort)).toBe(true);
    expect(laneShielded(s, base)).toBe(true);
    expect(observe(s, 0).lanes!.structures.find((x) => x.id === fort.id)!.shielded).toBe(true);
    tower.hp = 0;
    step(s);
    expect(s.lanes!.firstFall[1]).toBe(s.tick);
    expect(laneShielded(s, fort)).toBe(false);
    expect(laneShielded(s, base)).toBe(true);
    fort.hp = 0;
    step(s);
    expect(laneShielded(s, base)).toBe(false);
    const o = observe(s, 0).lanes!;
    expect(o.structures.find((x) => x.id === fort.id)!.standing).toBe(false);
    expect(o.tally.structures[0]).toBe(2);
  });

  it('with a fort down, that lane gets the siege troop with every wave', () => {
    const s = game(1, []);
    const l = s.lanes!;
    building(s, 1, 'tower', 0).hp = 0;
    building(s, 1, 'fort', 0).hp = 0;
    run(s, l.nextWave + 2);
    const siege = (side: number, lane: number) => s.units.filter((u) => u.type === l.waves.siege!.type && laneSide(l, u.owner) === side && u.lane === lane).length;
    expect(siege(0, 0)).toBe(1);
    expect(siege(0, 1)).toBe(0);
    expect(siege(1, 0)).toBe(0);
  });
});

describe('heroes', () => {
  it('a fallen hero comes back at its own start by its base, later the higher its level', () => {
    const s = game();
    noWaves(s);
    const start = { ...s.lanes!.sides[0].starts[0]! };
    const h = hero(s, 0);
    put(h, 30, 7.5);
    h.hp = 0;
    step(s);
    const wait1 = s.players[0]!.hero!.respawnAt! - s.tick;
    expect(wait1).toBe(C.heroRules.respawnBase + C.heroRules.respawnPerLevel);
    run(s, wait1 + 1);
    const back = hero(s, 0);
    expect(Math.hypot(back.x - start.x, back.y - start.y)).toBeLessThan(1.5);
    s.players[0]!.hero!.level = 5;
    back.hp = 0;
    step(s);
    expect(s.players[0]!.hero!.respawnAt! - s.tick).toBe(C.heroRules.respawnBase + C.heroRules.respawnPerLevel * 5);
  });

  it('earn experience from enemy troops, heroes and buildings that fall near them, and none from far away', () => {
    const s = game();
    noWaves(s);
    const l = s.lanes!;
    const h = hero(s, 0), mate = hero(s, 1);
    put(h, 30, 7.5);
    const near = createUnit(s, l.sides[1].army, 'lane_blade', 33, 7.5);
    const far = createUnit(s, l.sides[1].army, 'lane_blade', 60, 36.5);
    near.lane = far.lane = 0;
    near.hp = far.hp = 0;
    step(s);
    const each = C.units.lane_blade!.cost * C.heroRules.xpPerCost;
    expect(s.players[0]!.hero!.xp).toBe(each);
    expect(s.players[1]!.hero!.xp).toBe(0);
    expect(l.tally.troops[0]).toBe(2);
    // An enemy hero falling near: more, and more with its level; our own side's dead give nothing.
    const foe = hero(s, 3);
    put(foe, 31, 8);
    foe.hp = 0;
    put(mate, 31, 9);
    mate.hp = 0;
    step(s);
    expect(s.players[0]!.hero!.xp).toBe(each + C.heroRules.heroBase + C.heroRules.heroPerLevel);
    expect(l.tally.heroes).toEqual([1, 1]);
  });

  it('a level reached offers three talents; the third can be taken', () => {
    const s = game();
    noWaves(s);
    const H = s.players[0]!.hero!;
    H.xp = C.heroRules.levels[1]! - 1;
    const foe = createUnit(s, s.lanes!.sides[1].army, 'lane_blade', hero(s, 0).x + 2, hero(s, 0).y);
    foe.hp = 0;
    step(s);
    expect(H.level).toBe(2);
    const offer = observe(s, 0).hero!.talentChoice!;
    expect(offer).toHaveLength(3);
    expect(applyCommand(s, 0, { type: 'chooseTalent', option: 3 }).ok).toBe(false);
    expect(applyCommand(s, 0, { type: 'chooseTalent', option: 2 }).ok).toBe(true);
    expect(H.talents).toEqual([offer[2]]);
    expect(observe(s, 0).hero!.talentChoice).toBeNull();
  });

  it('skills hit harder with the hero\'s level', () => {
    const hit = (level: number): number => {
      const s = game();
      noWaves(s);
      s.players[0]!.hero!.level = level;
      const h = hero(s, 0);
      // In the middle pass, away from every building; the troop out of its own reach (it does
      // not shoot, so the hero does not shoot back by itself).
      put(h, 36, 18);
      applyCommand(s, 0, { type: 'steer', unitIds: [h.id], dx: 0, dy: 0, autoFire: false });
      const foe = createUnit(s, s.lanes!.sides[1].army, 'lane_siege', 36, 25.5);
      foe.stance = 'hold';
      applyCommand(s, 0, { type: 'useSkill', slot: 0, x: foe.x, y: foe.y });
      run(s, 10);
      return maxHp(s, foe) - foe.hp;
    };
    const one = hit(1);
    expect(one).toBeCloseTo(C.skills.assault_rifle!.p.damage!, 6);
    expect(hit(5)).toBeCloseTo(one * (1 + LEVEL.rules.skillGrowth * 4), 6);
  });

  it('the base mends its own heroes standing by it once they are out of the fight', () => {
    const s = game();
    noWaves(s);
    const h = hero(s, 0);
    h.hp = 100;
    run(s, 4 * TICK_RATE);
    expect(h.hp).toBeGreaterThan(100);
    const foe = hero(s, 3);
    foe.hp = 100;
    put(foe, h.x + 1, h.y);
    step(s);
    expect(foe.hp).toBeLessThanOrEqual(100);
  });
});

describe('the end', () => {
  it('a base down ends the game for the other side; both in one tick is nobody\'s', () => {
    const s = game();
    building(s, 1, 'base').hp = 0;
    step(s);
    expect(s.over).toBe(true);
    expect(s.lanes!.winner).toBe(0);
    expect(s.winner).toBe(0);
    expect(observe(s, 0).lanes!.winner).toBe(0);
    const t = game();
    building(t, 0, 'base').hp = 0;
    step(t);
    expect(t.lanes!.winner).toBe(1);
    expect(t.winner).toBe(3);
    const d = game();
    building(d, 0, 'base').hp = 0;
    building(d, 1, 'base').hp = 0;
    step(d);
    expect(d.over).toBe(true);
    expect(d.lanes!.winner).toBeNull();
    expect(d.winner).toBeNull();
  });
});

describe('determinism', () => {
  /** Six scripted heroes through the gateway, every command logged. */
  function play(seed: number, seconds: number) {
    const s = game(seed, []);
    const agents = new LocalAgents(s, ['lane', 'lane', 'lane', 'lane', 'lane', 'lane', null, null]);
    const log: LoggedCommand[] = [];
    for (let i = 0; i < seconds * TICK_RATE && !s.over; i++) {
      const all = agents.commands();
      for (const c of all) log.push([s.tick, c.player, c.command]);
      step(s, all);
    }
    return { s, log };
  }

  it('the same seed and commands give the same game; another seed a different one', () => {
    const a = play(7, 70), b = play(7, 70), c = play(8, 70);
    expect(hashState(a.s)).toBe(hashState(b.s));
    expect(hashState(a.s)).not.toBe(hashState(c.s));
  });

  it('a saved record (through JSON) rebuilds exactly the same game', () => {
    const { s, log } = play(3, 70);
    const r = parseReplay(JSON.stringify(makeReplay(s, log, { lanes: { level: LEVEL, humans: [] } })));
    const again = runReplay(r);
    expect(again.tick).toBe(s.tick);
    expect(hashState(again)).toBe(hashState(s));
  });
});

describe('the arrow to the next building shows the way to walk', () => {
  it('points along the lane from the base (not through the rock between the lanes), and at the building once it is near', () => {
    const path = LEVEL.lanes[0]!.path.map(([x, y]) => ({ x, y }));
    const base = { x: path[0]!.x - 3, y: path[0]!.y + 2 };
    const tower = { x: 40, y: path[1]!.y };
    const way = wayAlong(path, base, tower);
    // On the lane, a few tiles on; the straight line to the tower would head east into the rock.
    expect(alongLane(path, way).off).toBeLessThan(1e-6);
    expect(alongLane(path, way).at).toBeCloseTo(8, 6);
    expect(Math.abs(way.y - base.y)).toBeGreaterThan(Math.abs(way.x - base.x));
    const near = { x: 34, y: path[1]!.y };
    expect(wayAlong(path, near, tower)).toEqual(tower);
  });
});
