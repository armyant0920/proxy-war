// v0.58: weapons with a magazine run dry and reload (by themselves when empty, or on command).
import { describe, expect, it } from 'vitest';
import { applyCommand, createMission, observe, step, type GameState, type Unit } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';

const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const fire = (s: GameState) => applyCommand(s, 0, { type: 'useSkill', slot: 0, x: hero(s, 0).x + 5, y: hero(s, 0).y });
const until = (s: GameState, f: () => boolean, max = 400) => { for (let i = 0; i < max && !f(); i++) step(s); };

describe('magazines', () => {
  it('the rifle fires 30, then reloads by itself for 1.3 s before it can fire again', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
    s.units = s.units.filter((u) => s.mission!.squad.includes(u.owner));
    const rifle = () => observe(s, 0).hero!.skills[0]!;
    expect(rifle()).toMatchObject({ mag: 30, ammo: 30, reloadIn: 0 });
    for (let i = 0; i < 30; i++) {
      until(s, () => rifle().readyIn === 0);
      expect(fire(s)).toEqual({ ok: true });
    }
    expect(rifle().ammo).toBe(0);
    const reload = Math.round(SQUAD_CONTENT.skills.assault_rifle!.p!.reload as number * 20); // 1.3 s (v0.60: it was 1.8)
    expect(reload).toBe(26);
    expect(rifle().reloadIn).toBe(reload);
    expect(fire(s)).toEqual({ ok: false, reason: 'ON_COOLDOWN' });
    for (let i = 0; i < reload - 1; i++) step(s);
    expect(fire(s)).toEqual({ ok: false, reason: 'ON_COOLDOWN' });
    step(s);
    expect(rifle().ammo).toBe(30);
    expect(fire(s)).toEqual({ ok: true });
  });

  it('the reload command refills a part-used magazine (not a full one); a hero back in has full ones', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
    s.units = s.units.filter((u) => s.mission!.squad.includes(u.owner));
    expect(applyCommand(s, 0, { type: 'reload', slot: 0 })).toEqual({ ok: false, reason: 'BUSY' });
    fire(s);
    expect(applyCommand(s, 0, { type: 'reload', slot: 0 })).toEqual({ ok: true });
    expect(applyCommand(s, 0, { type: 'reload', slot: 0 })).toEqual({ ok: false, reason: 'BUSY' });
    expect(applyCommand(s, 0, { type: 'reload', slot: 2 })).toEqual({ ok: false, reason: 'BAD_ARGS' }); // a grenade has no magazine
    until(s, () => observe(s, 0).hero!.skills[0]!.reloadIn === 0);
    expect(observe(s, 0).hero!.skills[0]!.ammo).toBe(30);
    fire(s);
    s.mission!.downed = undefined; // (straight to dead: no lying down first)
    hero(s, 0).hp = 0;
    until(s, () => s.players[0]!.hero!.respawnAt === null && s.players[0]!.hero!.unitId !== null && hero(s, 0)?.hp > 0, 2000);
    expect(observe(s, 0).hero!.skills[0]!.ammo).toBe(30);
  });

  it('the bigger-magazine upgrade adds rounds; the fast-reload one shortens it', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
    s.players[0]!.hero!.talents.push('up_mag', 'up_reload');
    expect(observe(s, 0).hero!.skills[0]).toMatchObject({ mag: 45, ammo: 45 });
    fire(s);
    applyCommand(s, 0, { type: 'reload', slot: 0 });
    expect(observe(s, 0).hero!.skills[0]!.reloadIn).toBe(Math.round(1.3 * 0.65 * 20));
  });
});
