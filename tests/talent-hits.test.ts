// v0.58.2: upgrades that change what a weapon does (TalentDef.hits), not just its numbers.
import { describe, expect, it } from 'vitest';
import { createMission, observe, step, CREATURE_SEAT, type GameState, type Unit } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';
import { createUnit } from '../src/sim/entities';
import { useSkill } from '../src/sim/heroes';
import { owe } from '../src/sim/growth';

const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const run = (s: GameState, n: number) => { for (let i = 0; i < n; i++) step(s); };
const yard = () => {
  const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
  s.units = s.units.filter((u) => s.mission!.squad.includes(u.owner));
  s.mission!.waves = null; s.mission!.creviceWaves = null; s.mission!.boss = null;
  for (const p of [1, 2, 3]) { const h = hero(s, p); h.x = 40; h.y = 25; }
  const h = hero(s, 0);
  return { s, h };
};
// A bug a few tiles straight east of the hero (on open ground), tough enough to watch.
const bugAt = (s: GameState, h: Unit, dx: number, type = 'swarmer') => { const b = createUnit(s, CREATURE_SEAT, type, h.x + dx, h.y); b.hp = 1e5; return b; };

describe('upgrades that change play', () => {
  it('marking rounds: a rifle hit leaves the bug exposed', () => {
    const { s, h } = yard();
    s.players[0]!.hero!.talents.push('up_mark');
    const b = bugAt(s, h, 4);
    useSkill(s, 0, 0, { x: b.x, y: b.y });
    run(s, 6);
    expect(b.buffs.some((x) => x.skill === 'status:exposed')).toBe(true);
  });

  it('piercing rounds go through the first bug to the one behind', () => {
    const { s, h } = yard();
    const a = bugAt(s, h, 3), b = bugAt(s, h, 5);
    useSkill(s, 0, 0, { x: b.x, y: b.y });
    run(s, 6);
    expect(b.hp).toBe(1e5); // without: the first one stops it
    s.players[0]!.hero!.talents.push('up_pierce');
    run(s, 10);
    useSkill(s, 0, 0, { x: b.x, y: b.y });
    run(s, 6);
    expect(a.hp).toBeLessThan(1e5);
    expect(b.hp).toBeLessThan(1e5);
  });

  it('incendiary rounds: the bug hit burns for 2 seconds wherever it goes (24 a second), credited to the shooter', () => {
    const { s, h } = yard();
    s.players[0]!.hero!.talents.push('up_burn');
    const b = bugAt(s, h, 4);
    useSkill(s, 0, 0, { x: b.x, y: b.y });
    run(s, 4);
    const afterShot = b.hp;
    expect(afterShot).toBeLessThan(1e5);
    expect(b.buffs.some((x) => x.skill === 'status:burning')).toBe(true);
    b.x += 3; // it runs off: the fire goes with it
    // (Shot, it comes for the hero now, and the hero would shoot it again: hold both.)
    b.buffs.push({ skill: 'test:held', until: s.tick + 100, p: { root: 1 } });
    h.order = { type: 'steer', dx: 0, dy: 0, autoFire: false };
    run(s, 40);
    expect(afterShot - b.hp).toBeCloseTo(48, 0);
    expect(b.hurtBy).toBeDefined();
    run(s, 20);
    expect(b.buffs.some((x) => x.skill === 'status:burning')).toBe(false);
  });

  it('stun grenades stun what they hit', () => {
    const { s, h } = yard();
    s.players[0]!.hero!.talents.push('up_nade_stun');
    const b = bugAt(s, h, 5, 'mortar'); // one that stays put while the fuse burns
    expect(useSkill(s, 0, 2, { x: b.x, y: b.y })).toBeNull();
    let stunned = false;
    for (let i = 0; i < 80 && !stunned; i++) { step(s); stunned = b.buffs.some((x) => x.skill === 'status:stun'); }
    expect(stunned).toBe(true);
  });
});

describe('special weapons (v0.58.2)', () => {
  it('a weapon crate gives whoever walks over it a special weapon in an extra slot, gone when its shots are', () => {
    const { s, h } = yard();
    s.mission!.pickups = [{ id: 9999, kind: 'arms', x: h.x + 0.5, y: h.y }];
    run(s, 1);
    const hs = s.players[0]!.hero!;
    expect(hs.special).toBeDefined();
    const slot = SQUAD_CONTENT.heroes.trooper_follow!.skills.length;
    const obsSkill = () => observe(s, 0).hero!.skills[slot];
    expect(obsSkill()).toMatchObject({ id: hs.special!.skill, special: hs.special!.shots });
    hs.special!.shots = 2;
    const b = bugAt(s, h, 3);
    for (let i = 0; i < 2; i++) {
      for (let k = 0; k < 30 && s.tick < (hs.readyAt[slot] ?? 0); k++) step(s);
      expect(useSkill(s, 0, slot, { x: b.x, y: b.y })).toBeNull();
    }
    expect(hs.special).toBeUndefined();
    expect(obsSkill()).toBeUndefined();
    expect(useSkill(s, 0, slot, { x: b.x, y: b.y })).toBe('BAD_ARGS');
  });

  it('a teammate with a special weapon uses it on what it reaches', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0]);
    s.units = s.units.filter((u) => s.mission!.squad.includes(u.owner));
    s.mission!.waves = null; s.mission!.creviceWaves = null; s.mission!.boss = null;
    const h1 = hero(s, 1);
    s.players[1]!.hero!.special = { skill: 'railgun', shots: 10 };
    const b = createUnit(s, CREATURE_SEAT, 'swarmer', h1.x + 6, h1.y);
    b.hp = 1e5;
    run(s, 40);
    expect(s.players[1]!.hero!.special?.shots ?? 0).toBeLessThan(10);
  });
});

describe('an upgrade that adds nothing when taken twice (v0.60.4, TalentDef.once)', () => {
  it('is not offered again to a hero that has it; ones whose numbers pile up still are', () => {
    const { s } = yard();
    const h = s.players[0]!.hero!;
    const pool = s.mission!.growth!.pool;
    expect(pool).toContain('up_burn');
    h.talents.push('up_burn', 'up_nade_stun', 'up_mark', 'up_rifle_dmg');
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      h.offers = undefined; h.owed = 0;
      owe(s, h);
      for (const id of h.offers ?? []) seen.add(id);
      expect(new Set(h.offers).size).toBe(h.offers!.length);
    }
    for (const id of ['up_burn', 'up_nade_stun', 'up_mark']) if (pool.includes(id)) expect(seen.has(id)).toBe(false);
    expect(seen.has('up_rifle_dmg')).toBe(true);
    // Someone without them is still offered them.
    const mate = s.players[1]!.hero!;
    const theirs = new Set<string>();
    for (let i = 0; i < 200; i++) { mate.offers = undefined; mate.owed = 0; owe(s, mate); for (const id of mate.offers ?? []) theirs.add(id); }
    expect(theirs.has('up_burn')).toBe(true);
  });
});
