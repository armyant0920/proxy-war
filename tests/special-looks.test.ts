// v0.64.1: the railgun is a wide beam (what is drawn is what it hits), the flamethrower leaves what it touches burning.
import { describe, expect, it } from 'vitest';
import { createMission, step, CREATURE_SEAT, type GameState, type Unit } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';
import { createUnit } from '../src/sim/entities';
import { useSkill } from '../src/sim/heroes';

const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const run = (s: GameState, n: number) => { for (let i = 0; i < n; i++) step(s); };
const yard = () => {
  const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
  s.units = s.units.filter((u) => s.mission!.squad.includes(u.owner));
  s.mission!.waves = null; s.mission!.creviceWaves = null; s.mission!.boss = null;
  for (const p of [1, 2, 3]) { const h = hero(s, p); h.x = 40; h.y = 25; }
  return { s, h: hero(s, 0) };
};
/** Hands the hero a special weapon; returns the slot it is fired from. */
const arm = (s: GameState, skill: string): number => {
  const hs = s.players[0]!.hero!;
  hs.special = { skill, shots: 99 };
  return s.content.heroes[hs.id]!.skills.length;
};
const bug = (s: GameState, x: number, y: number): Unit => {
  const b = createUnit(s, CREATURE_SEAT, 'swarmer', x, y);
  b.hp = 1e5;
  b.buffs.push({ skill: 'test:held', until: s.tick + 1000, p: { root: 1 } });
  return b;
};

describe('special weapons that look and hit like what they are (v0.64.1)', () => {
  it('the railgun beam is wide: it hits a bug standing 0.7 tiles off its line (the old slug passed it)', () => {
    const { s, h } = yard();
    const slot = arm(s, 'railgun');
    const off = bug(s, h.x + 6, h.y + 0.7), far = bug(s, h.x + 4, h.y - 0.7);
    h.order = { type: 'steer', dx: 0, dy: 0, autoFire: false };
    useSkill(s, 0, slot, { x: h.x + 12, y: h.y });
    run(s, 10);
    expect(off.hp).toBeLessThan(1e5);
    expect(far.hp).toBeLessThan(1e5); // and goes on through
  });

  it('the flamethrower sets what it touches alight: it burns for 3 more seconds (24 a second) after the fire stops', () => {
    const { s, h } = yard();
    const slot = arm(s, 'flamer');
    const b = bug(s, h.x + 2, h.y);
    h.order = { type: 'steer', dx: 0, dy: 0, autoFire: false };
    useSkill(s, 0, slot, { x: b.x, y: b.y });
    run(s, 2);
    const after = b.hp;
    expect(after).toBeLessThan(1e5);
    expect(b.buffs.some((x) => x.skill === 'status:burning')).toBe(true);
    run(s, 100);
    // (Twelve every half second; the first bite can land with the burst itself.)
    expect(after - b.hp).toBeGreaterThanOrEqual(60);
    expect(after - b.hp).toBeLessThanOrEqual(72);
    expect(b.buffs.some((x) => x.skill === 'status:burning')).toBe(false);
  });

  it('content says how each is drawn', () => {
    expect(SQUAD_CONTENT.skills.railgun!.look).toBe('beam');
    expect(SQUAD_CONTENT.skills.flamer!.look).toBe('flame');
  });
});
