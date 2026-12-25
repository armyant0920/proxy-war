import { describe, expect, it } from 'vitest';
import { applyCommand, createMission, observe, step, CREATURE_SEAT, type GameState, type Level, type Unit } from '../src/sim/index';
import { applyDamage, unitStats } from '../src/sim/heroes';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';
import { createUnit } from '../src/sim/entities';
import { squadCommands } from '../src/bots/squad';

// A small open room with one of every step kind (v0.55): collect Q, carry K to Y, open door E with
// the switches, hold Z, bring down the brute T, get out at X.
const LEVEL: Level = {
  name: 'steps test',
  hero: 'trooper_follow',
  creatures: { T: 'swarmer' },
  respawn: 5,
  switchHold: 2,
  bombHold: 3,
  bombTimer: 60,
  reach: { switch: 1.3, bomb: 1.6, extract: 3 },
  steps: [
    { do: 'collect', text: '撿樣本' },
    { do: 'carry' },
    { do: 'switches', opens: 'E' },
    { do: 'hold', seconds: 4, radius: 2.5 },
    { do: 'hunt', target: 'T' },
    { do: 'extract' },
  ],
  layout: [
    '##########################',
    '#12......Q.......#.......#',
    '#34..............E...T...#',
    '#.....K......Y...#.......#',
    '#..Q.............#...X...#',
    '#.......S....S...#.......#',
    '#.........Z......#.......#',
    '##########################',
  ],
};

const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const obj = (s: GameState, kind: string) => s.mission!.objectives.filter((o) => o.kind === kind);
const put = (u: Unit, at: { x: number; y: number }) => { u.x = at.x; u.y = at.y; };
const run = (s: GameState, ticks: number) => { for (let i = 0; i < ticks; i++) step(s); };

describe('mission steps', () => {
  it('runs its steps in order; only the current one can be worked', () => {
    const s = createMission(LEVEL, SQUAD_CONTENT);
    const m = s.mission!;
    expect(m.phase).toBe('collect');
    expect(observe(s, 0).mission!.step).toEqual({ at: 0, of: 6, text: '撿樣本' });
    expect(applyCommand(s, 0, { type: 'interact', objectiveId: obj(s, 'cargo')[0]!.id })).toEqual({ ok: false, reason: 'NOT_NOW' });
    // Walking over a sample picks it up; both: on to the cargo.
    for (const q of obj(s, 'sample')) { put(hero(s, 0), q); run(s, 1); }
    expect(m.phase).toBe('carry');
  });

  it('cargo: picked up at it, no shooting while carried, dropped where the carrier falls, in at the drop', () => {
    const s = createMission({ ...LEVEL, steps: LEVEL.steps!.slice(1) }, SQUAD_CONTENT);
    s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
    const cargo = obj(s, 'cargo')[0]!, drop = obj(s, 'drop')[0]!;
    const h = hero(s, 1);
    put(h, cargo);
    expect(applyCommand(s, 1, { type: 'interact', objectiveId: cargo.id })).toEqual({ ok: true });
    run(s, 2);
    expect(cargo.carrier).toBe(h.id);
    expect(h.carrying).toBe(cargo.id);
    const bug = createUnit(s, CREATURE_SEAT, 'swarmer', h.x + 2, h.y);
    expect(applyCommand(s, 1, { type: 'useSkill', slot: 0, targetId: bug.id })).toEqual({ ok: false, reason: 'CARRYING' });
    s.units = s.units.filter((u) => u.id !== bug.id);
    // The carrier falls: the cargo lies there, anyone can pick it up again.
    put(h, { x: 9.5, y: 3.5 });
    run(s, 1);
    h.hp = 0;
    run(s, 2);
    expect(cargo.carrier).toBe(0);
    expect(cargo.x).toBeCloseTo(9.5);
    const h2 = hero(s, 2);
    put(h2, cargo);
    applyCommand(s, 2, { type: 'interact', objectiveId: cargo.id });
    run(s, 2);
    expect(cargo.carrier).toBe(h2.id);
    put(h2, drop);
    run(s, 2);
    expect(cargo.done).toBe(true);
    expect(h2.carrying).toBeUndefined();
    expect(s.mission!.phase).toBe('door');
  });

  it('switches open their own door group; a zone is held only with no bug in it', () => {
    const s = createMission({ ...LEVEL, steps: LEVEL.steps!.slice(2) }, SQUAD_CONTENT);
    s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
    const doors = s.props.filter((p) => p.type === 'door');
    expect(doors).toHaveLength(1);
    obj(s, 'switch').forEach((o, i) => { put(hero(s, i), o); applyCommand(s, i, { type: 'interact', objectiveId: o.id }); });
    run(s, obj(s, 'switch')[0]!.hold + 2);
    expect(doors[0]!.hp).toBe(0);
    expect(s.mission!.phase).toBe('hold');
    const z = obj(s, 'hold')[0]!;
    put(hero(s, 0), z);
    const bug = createUnit(s, CREATURE_SEAT, 'swarmer', z.x + 1, z.y);
    bug.hp = 1e6;
    bug.post = { x: bug.x, y: bug.y };
    const was = z.progress;
    run(s, 5);
    expect(z.progress).toBe(was);
    s.units = s.units.filter((u) => u.id !== bug.id);
    run(s, z.hold + 1);
    expect(z.done).toBe(true);
    expect(s.mission!.step).toBeGreaterThanOrEqual(2);
  });

  it('a hunt follows its target and is done when it falls; the last step done wins', () => {
    const s = createMission({ ...LEVEL, steps: LEVEL.steps!.slice(4) }, SQUAD_CONTENT);
    const t = obj(s, 'hunt')[0]!;
    const bug = s.units.find((u) => u.owner === CREATURE_SEAT)!;
    expect(t.targets).toEqual([bug.id]);
    bug.x += 1;
    run(s, 1);
    expect(t.x).toBeCloseTo(bug.x, 1);
    bug.hp = 0;
    run(s, 2);
    expect(s.mission!.phase).toBe('extract');
    for (const p of [0, 1, 2, 3]) put(hero(s, p), obj(s, 'extract')[0]!);
    run(s, 2);
    expect(s.mission!.phase).toBe('won');
  });

  it('the scripted squad finishes a level made of every kind of step', () => {
    const s = createMission(LEVEL, SQUAD_CONTENT, 3, []);
    for (let t = 0; t < 20 * 240 && !s.over; t++) {
      if (t % 10 === 0) for (const seat of [0, 1, 2, 3]) for (const c of squadCommands(observe(s, seat), seat)) applyCommand(s, seat, c);
      step(s);
    }
    expect(s.mission!.phase).toBe('won');
    expect(s.tick).toBeGreaterThan(20 * 10); // it took some doing
  });

  it('a level without steps runs the classic switches, bomb, way out', () => {
    const s = createMission({ ...LEVEL, steps: undefined, layout: LEVEL.layout.map((r) => r.replace('Z', 'B')) }, SQUAD_CONTENT);
    expect(s.mission!.steps.map((x) => x.do)).toEqual(['switches', 'bomb', 'extract']);
  });
});

describe('squad growth (v0.55)', () => {
  const GROWN: Level = { ...LEVEL, growth: { levels: [0, 20, 50], step: 10, pool: ['up_rifle_dmg', 'up_armor', 'up_light', 'up_suit'] } };

  it('bugs, hives and steps fill one squad pool; each level offers every hero three upgrades, for this mission only', () => {
    const s = createMission(GROWN, SQUAD_CONTENT);
    const m = s.mission!;
    expect(observe(s, 0).mission!.growth).toEqual({ level: 1, xp: 0, from: 0, next: 20 });
    // Two bugs fall far from every hero: the squad still gets their XP.
    for (let i = 0; i < 2; i++) { const b = createUnit(s, CREATURE_SEAT, 'swarmer', 24.5, 5.5); b.hp = 0; }
    run(s, 1);
    const xp = SQUAD_CONTENT.units.swarmer!.creature!.xp!;
    expect(m.growth!.xp).toBe(2 * xp);
    for (const q of obj(s, 'sample')) { put(hero(s, 0), q); run(s, 1); }
    expect(m.growth!.level).toBe(2); // two bugs + 10 for the step
    for (const pid of [0, 1, 2, 3]) {
      const h = s.players[pid]!.hero!;
      expect(h.level).toBe(2);
      expect(new Set(h.offers)).toHaveProperty('size', 3);
      expect(observe(s, pid).hero!.talentChoice).toEqual(h.offers);
    }
    const h0 = hero(s, 0);
    const pick = s.players[0]!.hero!.offers!.indexOf('up_armor');
    const before = h0.hp;
    if (pick >= 0) {
      expect(applyCommand(s, 0, { type: 'chooseTalent', option: pick })).toEqual({ ok: true });
      expect(h0.hp).toBe(before + 80);
    } else expect(applyCommand(s, 0, { type: 'chooseTalent', option: 2 })).toEqual({ ok: true });
    expect(s.players[0]!.hero!.offers).toBeUndefined();
    expect(applyCommand(s, 0, { type: 'chooseTalent', option: 0 })).toEqual({ ok: false, reason: 'NO_TALENT_PENDING' });
  });

  it('two levels at once: the second offer comes after the first is taken; scripted teammates pick by themselves', () => {
    const s = createMission(GROWN, SQUAD_CONTENT, 1, [0]);
    for (let i = 0; i < Math.ceil(56 / SQUAD_CONTENT.units.swarmer!.creature!.xp!); i++) { const b = createUnit(s, CREATURE_SEAT, 'swarmer', 24.5, 5.5); b.hp = 0; }
    run(s, 1);
    expect(s.mission!.growth!.level).toBe(3);
    expect(s.players[1]!.hero!.owed).toBe(2);
    for (let k = 0; k < 2; k++) for (const c of squadCommands(observe(s, 1), 1, [0])) expect(applyCommand(s, 1, c)).toEqual({ ok: true });
    expect(s.players[1]!.hero!.talents).toHaveLength(2);
    expect(s.players[1]!.hero!.offers).toBeUndefined();
    // The leader (a person) is left to choose.
    expect(squadCommands(observe(s, 0), 0, [0]).some((c) => c.type === 'chooseTalent')).toBe(false);
  });

  it('a hero with light armour walks faster, with the suit takes less damage', () => {
    const s = createMission(GROWN, SQUAD_CONTENT);
    const h = s.players[0]!.hero!;
    const u = hero(s, 0);
    h.talents.push('up_light', 'up_suit');
    const bug = createUnit(s, CREATURE_SEAT, 'swarmer', 20, 5);
    const hp = u.hp;
    applyDamage(s, u, 100, bug);
    expect(hp - u.hp).toBeCloseTo(85);
    expect(unitStats(s, u).speed).toBeCloseTo(SQUAD_CONTENT.units[u.type]!.speed * 1.12);
  });
});

describe('supplies from hives (v0.55.1)', () => {
  it('a broken hive leaves a supply crate; the first hero over it gets an extra upgrade and hp back', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0]);
    s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
    const hive = s.props.find((p) => s.content.props[p.type]?.nest)!;
    hive.hp = 0;
    run(s, 1);
    const crate = s.mission!.pickups![0]!;
    expect(observe(s, 0).mission!.pickups).toEqual([crate]);
    expect(s.mission!.growth!.xp).toBe(100);
    const u = hero(s, 2);
    u.hp = 50;
    const owed = s.players[2]!.hero!.owed ?? 0;
    put(u, crate);
    run(s, 1);
    expect(s.mission!.pickups).toHaveLength(0);
    expect(s.players[2]!.hero!.owed).toBe(owed + 1);
    expect(u.hp).toBeGreaterThan(50);
    expect(observe(s, 0).mission!.taken).toMatchObject({ by: 2, kind: hive.type });
  });

  it('a spare teammate near supplies goes for them', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, []);
    s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
    s.mission!.pickups = [{ id: 999, kind: 'hive', x: hero(s, 3).x + 3, y: hero(s, 3).y }];
    const goers = [0, 1, 2, 3].filter((seat) => squadCommands(observe(s, seat), seat).some((c) => c.type === 'move' && Math.abs(c.x - (hero(s, 3).x + 3)) < 0.01));
    expect(goers.length).toBe(1);
  });
});

describe('samples that take work (v0.56)', () => {
  it('with seconds, a sample is worked like the bomb (an interact, slowed by hits), not taken by walking over', () => {
    const lvl: Level = { ...LEVEL, steps: [{ do: 'collect', seconds: 2 }, { do: 'extract' }] };
    const s = createMission(lvl, SQUAD_CONTENT);
    s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
    const [a, b] = obj(s, 'sample');
    const h = hero(s, 1);
    put(h, a!);
    run(s, 3);
    expect(a!.done).toBe(false);
    expect(observe(s, 1).mission!.objectives.find((o) => o.id === a!.id)!.timed).toBe(true);
    applyCommand(s, 1, { type: 'interact', objectiveId: a!.id });
    run(s, 42);
    expect(a!.done).toBe(true);
    expect(h.order.type).not.toBe('interact'); // freed when it is taken
    put(h, b!);
    applyCommand(s, 1, { type: 'interact', objectiveId: b!.id });
    run(s, 42);
    expect(s.mission!.phase).toBe('extract');
  });
});

describe('step waves (v0.56.2)', () => {
  it('while a step with waves runs, packs come out of hidden spots out of sight and charge its spot; none near a hero; never more than the cap', () => {
    const lvl: Level = {
      ...LEVEL,
      steps: [{ do: 'hold', seconds: 60, radius: 2.5, waves: { every: 2, size: 3, cap: 5, kinds: ['swarmer'] } }, { do: 'extract' }],
      layout: LEVEL.layout.map((r, y) => (y === 6 ? r.slice(0, 23) + 'n' + r.slice(24) : y === 1 ? r.slice(0, 5) + 'n' + r.slice(6) : r)),
    };
    const s = createMission(lvl, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
    s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
    s.mission!.begun = true;
    const sent = () => s.units.filter((u) => u.stepWave === 0);
    run(s, 30);
    expect(sent()).toHaveLength(0); // the first comes `every` after the step starts
    run(s, 15);
    const first = sent();
    expect(first).toHaveLength(3);
    // From the far spot (the one by the start is next to the heroes), charging the zone.
    const z = obj(s, 'hold')[0]!;
    for (const u of first) { expect(u.x).toBeGreaterThan(15); expect(u.order).toMatchObject({ type: 'attackMove', x: z.x, y: z.y }); }
    run(s, 40);
    expect(sent().length).toBeLessThanOrEqual(5);
  });
});
