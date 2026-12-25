// v0.61: big creatures are hard to stun or throw about (creature.sturdy); things picked up to
// use later (SkillDef.item: the stasis field) are kept, and slow the bugs they are thrown among.
import { describe, expect, it } from 'vitest';
import { applyCommand, createMission, step, CREATURE_SEAT, type GameState, type Unit } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT, squadLevel } from '../src/content/squad';
import { createUnit } from '../src/sim/entities';
import { runEffects } from '../src/sim/effects';
import { updatePickups } from '../src/sim/pickups';

const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const yard = () => {
  const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
  s.units = s.units.filter((u) => s.mission!.squad.includes(u.owner));
  s.mission!.waves = null; s.mission!.creviceWaves = null; s.mission!.boss = null;
  for (const p of [1, 2, 3]) { const m = hero(s, p); m.x = 40; m.y = 25; } // (the teammates out of the way: they would shoot the bugs)
  return { s, h: hero(s, 0) };
};
const hit = (s: GameState, h: Unit, t: Unit, effects: Parameters<typeof runEffects>[2]) =>
  runEffects(s, { owner: 0, casterId: h.id, skill: 'test', x: h.x, y: h.y, dx: 1, dy: 0, px: t.x, py: t.y, range: 5, target: t }, effects);
const stunTicks = (s: GameState, t: Unit) => { const b = t.buffs.find((x) => x.p.stun); return b ? b.until - s.tick : 0; };

describe('sturdy creatures', () => {
  it('a stun lasts far less on a brute than on a swarmer, and a short one does nothing to it', () => {
    const { s, h } = yard();
    const small = createUnit(s, CREATURE_SEAT, 'swarmer', h.x + 3, h.y);
    const big = createUnit(s, CREATURE_SEAT, 'brute', h.x + 3, h.y + 2);
    for (const t of [small, big]) hit(s, h, t, [{ do: 'status', id: 'stun', duration: 2 }]);
    expect(stunTicks(s, small)).toBe(40);
    expect(stunTicks(s, big)).toBe(12); // 2 s × (1 − 0.7)
    big.buffs = [];
    hit(s, h, big, [{ do: 'status', id: 'stun', duration: 0.35 }]); // the shotgun's daze
    expect(stunTicks(s, big)).toBe(0);
  });

  it('a shove that sends a swarmer flying barely moves a titan; a light one does not move it at all', () => {
    const { s, h } = yard();
    const small = createUnit(s, CREATURE_SEAT, 'swarmer', h.x + 3, h.y);
    const big = createUnit(s, CREATURE_SEAT, 'titan', h.x + 3, h.y + 3);
    for (const t of [small, big]) hit(s, h, t, [{ do: 'knockback', distance: 0.8, time: 0.1 }]);
    expect(small.push).toBeTruthy();
    expect(big.push ?? null).toBeNull(); // 0.8 × 0.1 = under a sixth of a tile
    hit(s, h, big, [{ do: 'knockback', distance: 3, time: 0.1 }]);
    const v = Math.hypot(big.push!.vx, big.push!.vy) * big.push!.left;
    expect(v).toBeCloseTo(0.3, 1);
  });
});

describe('something picked up to use later', () => {
  it('the one-round level lays stasis fields; holding one, a weapon crate is left on the ground', () => {
    const s = createMission(squadLevel('arcade')!.level, SQUAD_CONTENT, 3, [0]);
    const gear = s.mission!.pickups!.filter((k) => k.kind === 'gear');
    expect(gear.length).toBe(3);
    const h = hero(s, 0);
    h.x = gear[0]!.x; h.y = gear[0]!.y;
    updatePickups(s, [h]);
    expect(s.players[0]!.hero!.special).toEqual({ skill: 'stasis_field', shots: 2 });
    const arms = s.mission!.pickups!.find((k) => k.kind === 'arms')!;
    h.x = arms.x; h.y = arms.y;
    updatePickups(s, [h]);
    expect(s.players[0]!.hero!.special!.skill).toBe('stasis_field');
    expect(s.mission!.pickups!.some((k) => k.id === arms.id)).toBe(true);
  });

  it('thrown among bugs, it slows them for seconds (the field itself hurts nothing)', () => {
    const { s, h } = yard();
    s.players[0]!.hero!.special = { skill: 'stasis_field', shots: 2 };
    s.players[0]!.hero!.readyAt[4] = 0;
    const bug = createUnit(s, CREATURE_SEAT, 'swarmer', h.x + 6, h.y + 1);
    bug.hp = 1e5;
    const hp = bug.hp;
    expect(applyCommand(s, 0, { type: 'useSkill', slot: 4, x: h.x + 5, y: h.y })).toEqual({ ok: true });
    let slowed = 0;
    for (let i = 0; i < 200; i++) { step(s); if (bug.hp > 0 && bug.buffs.some((b) => b.skill === 'status:stasis')) slowed++; }
    expect(slowed).toBeGreaterThan(120); // about 8 s of the 10
    expect(hp - bug.hp).toBeLessThan(2000); // (only what the hero's own gun did meanwhile)
    expect(JSON.stringify(SQUAD_CONTENT.skills.stasis_field!.effects)).not.toContain('damage');
    expect(s.players[0]!.hero!.special).toEqual({ skill: 'stasis_field', shots: 1 });
  });
});
