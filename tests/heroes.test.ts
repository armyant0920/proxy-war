import { describe, expect, it } from 'vitest';
import { createGame, observe, step, unitStats, type GameState } from '../src/sim/index';
import { HERO_RULES, SKILLS, TALENTS, UNITS } from './defaults';
import { addUnit, cmd, run, testGame } from './helpers';
import { briefing, rulesText } from '../src/mcp/situation';

function withHero(id: 'commander' | 'vanguard', pid = 0): { s: GameState; hero: () => ReturnType<typeof addUnit> } {
  const s = testGame();
  expect(cmd(s, pid, { type: 'pickHero', hero: id })).toEqual({ ok: true });
  const h = s.players[pid]!.hero!;
  return { s, hero: () => s.units.find((u) => u.id === h.unitId)! };
}

describe('picking a hero', () => {
  it('spawns it at the HQ, once', () => {
    const { s, hero } = withHero('commander');
    expect(hero().type).toBe('commander');
    expect(hero().hp).toBe(UNITS.commander.hp);
    expect(cmd(s, 0, { type: 'pickHero', hero: 'vanguard' })).toEqual({ ok: false, reason: 'ALREADY_PICKED' });
    expect(cmd(s, 1, { type: 'pickHero', hero: 'nobody' as 'vanguard' })).toEqual({ ok: false, reason: 'BAD_HERO' });
    const o = observe(s, 0);
    expect(o.hero?.id).toBe('commander');
    expect(o.units.find((u) => u.id === hero().id)?.heroLevel).toBe(1);
    expect(observe(s, 1).hero).toBeNull(); // the enemy's progress is never shown
  });

  it('is given automatically to a player who has not picked in time', () => {
    const s = createGame({ seed: 3 });
    expect(observe(s, 0).heroPick?.options.length).toBeGreaterThan(1);
    cmd(s, 1, { type: 'pickHero', hero: 'vanguard' });
    while (s.tick < HERO_RULES.autoPickAt) step(s);
    expect(s.players[0]!.hero?.id).toBe('commander');
    expect(s.players[1]!.hero?.id).toBe('vanguard');
    expect(observe(s, 0).heroPick).toBeNull();
  });
});

describe('levels and talents', () => {
  it('gains XP from enemies dying nearby, levels up, and offers talents', () => {
    const { s, hero } = withHero('vanguard');
    const h = s.players[0]!.hero!;
    const before = hero().hp;
    for (let i = 0; i < 4; i++) {
      const e = addUnit(s, 1, 'heavy', hero().x + 3, hero().y);
      e.hp = 0;
      run(s, 1);
    }
    expect(h.xp).toBe(4 * UNITS.heavy.cost * HERO_RULES.xpPerCost); // 280
    expect(h.level).toBe(3);
    expect(hero().hp).toBeGreaterThan(before); // growth adds hp
    const far = addUnit(s, 1, 'heavy', hero().x + 30, hero().y);
    far.hp = 0;
    run(s, 1);
    expect(h.xp).toBe(280); // too far away: nothing
    expect(observe(s, 0).hero?.talentChoice).toEqual(['charge_fast', 'charge_hard']);
    expect(cmd(s, 0, { type: 'chooseTalent', option: 1 })).toEqual({ ok: true });
    expect(h.talents).toEqual(['charge_hard']);
    expect(cmd(s, 0, { type: 'chooseTalent', option: 0 })).toEqual({ ok: false, reason: 'NO_TALENT_PENDING' });
  });

  it('a hp talent raises max hp and current hp with it', () => {
    const { s, hero } = withHero('vanguard');
    const h = s.players[0]!.hero!;
    h.level = 6;
    h.talents = ['charge_fast', 'guard_long'];
    const max0 = observe(s, 0).units.find((u) => u.id === hero().id)!.maxHp;
    hero().hp = max0;
    cmd(s, 0, { type: 'chooseTalent', option: 0 }); // van_hp
    const max1 = observe(s, 0).units.find((u) => u.id === hero().id)!.maxHp;
    expect(max1).toBeCloseTo(max0 * 1.25, 5);
    expect(hero().hp).toBeCloseTo(max1, 5);
  });
});

describe('skills', () => {
  it('rally: nearby units of ours hit harder and move faster for a while; cooldown after', () => {
    const { s, hero } = withHero('commander');
    const near = addUnit(s, 0, 'rifleman', hero().x + 1, hero().y);
    const far = addUnit(s, 0, 'rifleman', hero().x + 15, hero().y);
    expect(cmd(s, 0, { type: 'useSkill', slot: 0 })).toEqual({ ok: true });
    expect(near.buffs.map((b) => b.skill)).toEqual(['rally']);
    expect(far.buffs).toEqual([]);
    expect(unitStats(s, near).damage).toBeCloseTo(UNITS.rifleman.damage * 1.3, 9);
    expect(unitStats(s, near).speed).toBeCloseTo(UNITS.rifleman.speed * 1.2, 9);
    expect(unitStats(s, hero()).damage).toBeCloseTo(UNITS.commander.damage * 1.3, 9);
    expect(cmd(s, 0, { type: 'useSkill', slot: 0 })).toEqual({ ok: false, reason: 'ON_COOLDOWN' });
    run(s, SKILLS.rally!.p.duration! + 1);
    expect(near.buffs).toEqual([]);
    expect(unitStats(s, near).damage).toBe(UNITS.rifleman.damage);
  });

  it('artillery: locked until level 3, lands after a delay, hits our own units too', () => {
    const { s, hero } = withHero('commander');
    const h = s.players[0]!.hero!;
    const at = { x: hero().x + 6, y: hero().y };
    expect(cmd(s, 0, { type: 'useSkill', slot: 1, ...at })).toEqual({ ok: false, reason: 'SKILL_LOCKED' });
    h.level = 3;
    expect(cmd(s, 0, { type: 'useSkill', slot: 1, x: hero().x + 20, y: hero().y })).toEqual({ ok: false, reason: 'OUT_OF_RANGE' });
    const friend = addUnit(s, 0, 'heavy', at.x, at.y);
    const foe = addUnit(s, 1, 'heavy', at.x + 1, at.y);
    friend.cooldown = foe.cooldown = 10_000; // keep them from shooting each other
    expect(cmd(s, 0, { type: 'useSkill', slot: 1, ...at })).toEqual({ ok: true });
    const o = observe(s, 1);
    expect(o.strikes.length).toBe(1); // the enemy sees it coming (its heavy is right there)
    run(s, SKILLS.artillery!.p.delay! - 2);
    expect(friend.hp).toBe(UNITS.heavy.hp);
    run(s, 3);
    expect(friend.hp).toBeLessThanOrEqual(UNITS.heavy.hp - SKILLS.artillery!.p.damage! + 1e-9);
    expect(foe.hp).toBeLessThan(UNITS.heavy.hp - SKILLS.artillery!.p.damage! + 1);
  });

  it('charge: dashes to an enemy and hits it on contact', () => {
    const { s, hero } = withHero('vanguard');
    const e = addUnit(s, 1, 'heavy', hero().x + 6, hero().y);
    e.stance = 'hold';
    run(s, 1);
    expect(cmd(s, 0, { type: 'useSkill', slot: 0, targetId: e.id })).toEqual({ ok: true });
    run(s, 10, () => hero().dash === null);
    expect(hero().dash).toBeNull();
    expect(e.hp).toBeLessThanOrEqual(UNITS.heavy.hp - SKILLS.charge!.p.damage!);
  });

  it('guard: halves damage taken; the thorns talent burns enemies nearby', () => {
    const { s, hero } = withHero('vanguard');
    const h = s.players[0]!.hero!;
    h.level = 4;
    h.talents = ['charge_fast', 'guard_thorns'];
    const e = addUnit(s, 1, 'rifleman', hero().x + 2, hero().y);
    e.stance = 'hold';
    hero().stance = 'hold';
    hero().hp = 1000;
    cmd(s, 0, { type: 'useSkill', slot: 1 });
    const before = e.hp;
    run(s, 20);
    // The rifleman hit once (10 → 5) and got burned 15/s for a second.
    expect(hero().hp).toBeGreaterThan(1000 - UNITS.rifleman.damage);
    expect(before - e.hp).toBeGreaterThanOrEqual(15 - 1e-6);
    expect(TALENTS.guard_thorns!.mods.length).toBe(2);
  });
});

describe('death and respawn', () => {
  it('comes back at the HQ after a timer, keeping level and talents', () => {
    const { s, hero } = withHero('commander');
    const h = s.players[0]!.hero!;
    h.level = 2;
    h.talents = ['rally_wide'];
    hero().hp = 0;
    run(s, 1);
    expect(h.unitId).toBeNull();
    const o = observe(s, 0);
    expect(o.hero?.respawnIn).toBe(HERO_RULES.respawnBase + 2 * HERO_RULES.respawnPerLevel - 0);
    expect(cmd(s, 0, { type: 'useSkill', slot: 0 })).toEqual({ ok: false, reason: 'HERO_DEAD' });
    run(s, HERO_RULES.respawnBase + 2 * HERO_RULES.respawnPerLevel + 1);
    expect(h.unitId).not.toBeNull();
    expect(h.level).toBe(2);
    expect(h.talents).toEqual(['rally_wide']);
    expect(hero().hp).toBeCloseTo(UNITS.commander.hp * (1 + HERO_RULES.growth), 5);
  });

  it('killing an enemy hero is worth XP by its level', () => {
    const { s, hero } = withHero('vanguard');
    cmd(s, 1, { type: 'pickHero', hero: 'commander' });
    const enemy = s.units.find((u) => u.id === s.players[1]!.hero!.unitId)!;
    s.players[1]!.hero!.level = 3;
    enemy.x = hero().x + 2;
    enemy.y = hero().y;
    enemy.hp = 0;
    run(s, 1);
    expect(s.players[0]!.hero!.xp).toBe(HERO_RULES.heroBase + 3 * HERO_RULES.heroPerLevel);
  });
});

describe('what agents read about heroes', () => {
  it('briefing shows the hero, skills and a waiting talent choice; rules list heroes', () => {
    const { s, hero } = withHero('commander');
    const h = s.players[0]!.hero!;
    h.level = 2;
    h.xp = 120;
    const text = briefing(observe(s, 0)).text;
    expect(text).toMatch(new RegExp(`HERO: commander#${hero().id} level 2, xp 120/250`));
    expect(text).toMatch(/1\. rally \(self\) READY \| 2\. artillery \(point, range 10\) locked until level 3/);
    expect(text).toMatch(/TALENT CHOICE waiting .*1\. rally_wide/);
    expect(rulesText()).toMatch(/HEROES:/);
    expect(rulesText()).toMatch(/vanguard: hp 650/);
  });
});
