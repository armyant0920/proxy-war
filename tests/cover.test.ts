// v0.57: low cover is worth standing behind (you fire over it, shots and blasts from beyond stop
// at it), and bugs shot from out of their sight come for the shooter instead of standing there.
import { describe, expect, it } from 'vitest';
import { createMission, step, CREATURE_SEAT, type GameState, type Level, type Unit } from '../src/sim/index';
import { SQUAD_CONTENT } from '../src/content/squad';
import { createUnit } from '../src/sim/entities';
import { castEffects, resolveEffects } from '../src/sim/effects';
import { useSkill } from '../src/sim/heroes';

// An open yard with one low cover (c c) in the middle row.
const YARD: Level = {
  name: 'yard', hero: 'trooper_follow', creatures: {}, respawn: 5, switchHold: 2, bombHold: 2, bombTimer: 60,
  reach: { switch: 1.3, bomb: 1.6, extract: 3 },
  steps: [{ do: 'extract' }],
  layout: [
    '##############################',
    '#12..........................#',
    '#34..........................#',
    '#............................#',
    '#.........cc.................#',
    '#............................#',
    '#...........................X#',
    '##############################',
  ],
};

const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const run = (s: GameState, n: number) => { for (let i = 0; i < n; i++) step(s); };
const fresh = () => {
  const s = createMission(YARD, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
  s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
  for (const p of [1, 2, 3]) { const h = hero(s, p); h.x = 2; h.y = 1.5; }
  return s;
};
const cover = (s: GameState) => s.props.find((p) => p.type === 'cover')!;

describe('low cover', () => {
  it('a hero right behind it fires over it; the cover is not hit', () => {
    const s = fresh();
    const h = hero(s, 0);
    h.x = 10.5; h.y = 5.6; // just below the cover (tiles 10-11, row 4)
    const bug = createUnit(s, CREATURE_SEAT, 'swarmer', 10.5, 1.5);
    bug.hp = 1e5;
    const c = cover(s), before = c.hp;
    expect(useSkill(s, 0, 0, { x: 10.5, y: 1.5 })).toBeNull();
    run(s, 10);
    expect(bug.hp).toBeLessThan(1e5);
    expect(c.hp).toBe(before);
  });

  it('a shot from further off stops at it', () => {
    const s = fresh();
    const h = hero(s, 0);
    h.x = 10.5; h.y = 5.6; // the hero behind the cover
    const stinger = createUnit(s, CREATURE_SEAT, 'stinger', 10.5, 0.9 + 0.6);
    const before = h.hp;
    const sk = SQUAD_CONTENT.skills.spine!;
    castEffects(s, stinger, 'spine', resolveEffects(sk.effects!, sk.p as Record<string, number>), 0, sk.range!, h.x, h.y);
    run(s, 20);
    expect(h.hp).toBe(before);
    expect(cover(s).hp).toBeLessThan(SQUAD_CONTENT.props.cover!.hp);
  });

  it('a shotgun blast from right behind it reaches past it', () => {
    const s = fresh();
    const h = hero(s, 0);
    h.x = 10.5; h.y = 5.6;
    h.fx = 0; h.fy = -1;
    const bug = createUnit(s, CREATURE_SEAT, 'swarmer', 10.5, 2.8);
    bug.hp = 1e5;
    expect(useSkill(s, 0, 1, { x: 10.5, y: 2.8 })).toBeNull();
    run(s, 2);
    expect(bug.hp).toBeLessThan(1e5);
  });

  it('a blast on the far side does not reach a hero behind it', () => {
    const s = fresh();
    const h = hero(s, 0);
    h.x = 10.5; h.y = 5.6;
    // One shell (the mortar itself is taken away so it does not keep firing).
    const shell = (x: number, y: number) => {
      const mortar = createUnit(s, CREATURE_SEAT, 'mortar', 10.5, 1.5);
      const sk = SQUAD_CONTENT.skills.rot_shell!;
      castEffects(s, mortar, 'rot_shell', resolveEffects(sk.effects!, sk.p as Record<string, number>), 0, sk.range!, x, y);
      s.units = s.units.filter((u) => u.id !== mortar.id);
    };
    const before = h.hp;
    // Lands just over the cover from the hero: the hero is in its circle, the cover between.
    shell(10.5, 3.9);
    run(s, 60);
    expect(h.hp).toBe(before);
    // Out in the open it hurts.
    h.x = 14.5; h.y = 5.6;
    shell(14.5, 4.2);
    run(s, 60);
    expect(h.hp).toBeLessThan(before);
  });
});

describe('bugs shot from out of sight', () => {
  it('a swarmer shot from beyond its sight comes for the shooter, with its kind close by', () => {
    const s = fresh();
    const h = hero(s, 0);
    h.x = 2.5; h.y = 5.5;
    const a = createUnit(s, CREATURE_SEAT, 'swarmer', 14.5, 5.5);
    const b = createUnit(s, CREATURE_SEAT, 'swarmer', 15.5, 6.2);
    a.hp = b.hp = 1e5;
    expect(Math.hypot(a.x - h.x, a.y - h.y)).toBeGreaterThan(SQUAD_CONTENT.units.swarmer!.sight);
    useSkill(s, 0, 0, { x: a.x, y: a.y });
    run(s, 30);
    expect(a.hp).toBeLessThan(1e5);
    expect(a.x).toBeLessThan(13.5);
    expect(b.x).toBeLessThan(14.5);
  });

  it('a brute shot from outside its room comes out after the shooter (not standing there taking it)', () => {
    const s = fresh();
    const h = hero(s, 0);
    h.x = 4.5; h.y = 5.5;
    const brute = createUnit(s, CREATURE_SEAT, 'brute', 14.5, 6.2); // a clear line (the cover is not in the way)
    brute.post = { x: 14.5, y: 6.2 };
    const R = SQUAD_CONTENT.units.brute!.creature!.guard!;
    expect(Math.hypot(brute.x - h.x, brute.y - h.y)).toBeGreaterThan(R + 2);
    useSkill(s, 0, 0, { x: brute.x, y: brute.y });
    run(s, 40);
    expect(brute.hp).toBeLessThan(SQUAD_CONTENT.units.brute!.hp);
    expect(brute.x).toBeLessThan(13);
  });
});
