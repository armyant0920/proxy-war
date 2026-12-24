// v0.58.1: squad heroes go down before they die; a teammate next to them gets them up.
import { describe, expect, it } from 'vitest';
import { applyCommand, createMission, observe, step, CREATURE_SEAT, type GameState, type Unit } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';
import { createUnit } from '../src/sim/entities';
import { applyDamage } from '../src/sim/heroes';
import { squadCommands } from '../src/bots/squad';
import { orderCommands } from '../src/bots/squad-orders';

const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const run = (s: GameState, n: number) => { for (let i = 0; i < n; i++) step(s); };
const quiet = () => {
  const s = createMission({ ...HIVE_LEVEL, downed: { bleed: 10, revive: 2 } }, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
  s.units = s.units.filter((u) => s.mission!.squad.includes(u.owner));
  s.mission!.waves = null;
  s.mission!.creviceWaves = null;
  s.mission!.boss = null;
  [1, 2, 3].forEach((p, i) => { const h = hero(s, p); h.x = 20 + i * 3; h.y = 20; });
  return s;
};

describe('downed, not dead', () => {
  it('a hero brought to 0 lies down: cannot act, cannot be hurt, is left alone by the bugs', () => {
    const s = quiet();
    const h = hero(s, 0);
    const bug = createUnit(s, CREATURE_SEAT, 'swarmer', h.x + 1, h.y);
    applyDamage(s, h, 1e5, bug);
    run(s, 1);
    expect(hero(s, 0)).toBe(h); // still there
    expect(h.downed).toBeDefined();
    expect(observe(s, 1).units.find((u) => u.id === h.id)!.downed).toEqual({ in: 200, revive: 0 });
    expect(applyCommand(s, 0, { type: 'useSkill', slot: 0, x: h.x + 3, y: h.y })).toEqual({ ok: false, reason: 'HERO_DEAD' });
    const hp = h.hp;
    applyDamage(s, h, 500, bug);
    expect(h.hp).toBe(hp);
    run(s, 20);
    expect(bug.targetId).not.toBe(h.id);
  });

  it('a hero down stays where it fell, even with its player steering it (v0.58.4: it walked about)', () => {
    const s = quiet();
    const h = hero(s, 0);
    h.hp = 0;
    run(s, 1);
    const at = { x: h.x, y: h.y };
    // A teammate walking right through where it lies does not shove it either.
    const m = hero(s, 1); m.x = h.x - 0.2; m.y = h.y;
    for (let i = 0; i < 35; i++) { applyCommand(s, 0, { type: 'steer', unitIds: [h.id], dx: 1, dy: 0.3 }); step(s); } // (not yet got up: that takes 40)
    expect(h.downed).toBeDefined();
    expect(h.x).toBeCloseTo(at.x, 5);
    expect(h.y).toBeCloseTo(at.y, 5);
  });

  it('a teammate standing next to it for the revive time gets it up with some hp; alone too long it dies', () => {
    const s = quiet();
    const h = hero(s, 0);
    h.hp = 0;
    run(s, 1);
    const m = hero(s, 1);
    m.x = h.x + 0.9; m.y = h.y;
    run(s, 39);
    expect(h.downed).toBeDefined();
    run(s, 2);
    expect(h.downed).toBeUndefined();
    expect(h.hp).toBeGreaterThan(1);
    // Down again with nobody near: it dies when the time runs out and comes back later.
    m.x = 25; m.y = 25;
    h.hp = 0;
    run(s, 1);
    run(s, 200);
    expect(s.units.find((u) => u.id === h.id)).toBeUndefined();
    expect(s.players[0]!.hero!.respawnAt).not.toBeNull();
  });

  it('all of the squad down at once: the mission is lost', () => {
    const s = quiet();
    for (const p of [0, 1, 2, 3]) hero(s, p).hp = 0;
    run(s, 2);
    expect(s.mission!.phase).toBe('lost');
  });

  it('the nearest teammate who is up goes to get a downed one up, whatever it was told; the captain is not sent', () => {
    const s = quiet();
    const h = hero(s, 3);
    h.hp = 0;
    run(s, 1);
    const near = [1, 2].sort((a, b) => Math.hypot(hero(s, a).x - h.x, hero(s, a).y - h.y) - Math.hypot(hero(s, b).x - h.x, hero(s, b).y - h.y))[0]!;
    const go = (cmds: ReturnType<typeof squadCommands>) => cmds.find((c) => c.type === 'move');
    expect(go(squadCommands(observe(s, near), near, [0]))).toMatchObject({ x: h.x, y: h.y });
    expect(go(orderCommands(observe(s, near), near, { kind: 'follow' }, [0]))).toMatchObject({ x: h.x, y: h.y });
    expect(go(squadCommands(observe(s, 0), 0, [0]))).toBeUndefined();
  });
});
