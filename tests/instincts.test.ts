import { describe, expect, it } from 'vitest';
import { applyCommand, createMission, step, CREATURE_SEAT, type GameState, type Unit } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';
import { createUnit } from '../src/sim/entities';

/** The first level, creatures removed, seat 0 played by a person. */
function quiet(): GameState {
  const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0]);
  s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
  return s;
}
const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const run = (s: GameState, ticks: number) => { for (let i = 0; i < ticks; i++) step(s); };
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('squad instincts', () => {
  it('teammates keep up with the person leading; the person\'s hero is left alone', () => {
    const s = quiet();
    const lead = hero(s, 0);
    applyCommand(s, 0, { type: 'steer', unitIds: [lead.id], dx: 1, dy: 0, autoFire: false });
    run(s, 20 * 4); // about 13 tiles east
    applyCommand(s, 0, { type: 'steer', unitIds: [lead.id], dx: 0, dy: 0, autoFire: false });
    run(s, 20 * 3);
    expect(lead.order.type).toBe('steer');
    for (const p of [1, 2, 3]) expect(dist(hero(s, p), lead)).toBeLessThan(4.5);
  });

  it('on watch, they look different ways from each other', () => {
    const s = quiet();
    run(s, 20 * 3);
    const f = [1, 2, 3].map((p) => hero(s, p));
    const lead = hero(s, 0);
    // Every pair (leader included) looks at least ~60° apart.
    const all = [lead, ...f];
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) expect(all[i]!.fx * all[j]!.fx + all[i]!.fy * all[j]!.fy).toBeLessThan(0.55);
  });

  it('use their weapons on what they can see', () => {
    const s = quiet();
    const mate = hero(s, 1);
    const ready0 = [...s.players[1]!.hero!.readyAt];
    const e = createUnit(s, CREATURE_SEAT, 'rifleman', mate.x + 5, mate.y);
    e.stance = 'hold';
    run(s, 10);
    expect(s.players[1]!.hero!.readyAt.some((t, i) => t > ready0[i]!)).toBe(true);
  });

  it('shoot first at what attacks a teammate working a mission spot', () => {
    const s = quiet();
    const sw = s.mission!.objectives.find((o) => o.kind === 'switch')!;
    const worker = hero(s, 0);
    worker.x = sw.x; worker.y = sw.y;
    worker.fx = -1; worker.fy = 0; // looking at where the attacker comes from
    applyCommand(s, 0, { type: 'interact', objectiveId: sw.id });
    const mate = hero(s, 2);
    mate.x = sw.x + 4; mate.y = sw.y + 1;
    // One enemy goes for the worker, a nearer one for nobody.
    const attacker = createUnit(s, CREATURE_SEAT, 'rifleman', sw.x - 4, sw.y + 1);
    attacker.stance = 'aggressive';
    attacker.hp = 5000; // tough, so the test sees the choice rather than a quick kill
    attacker.order = { type: 'attack', targetId: worker.id };
    attacker.targetId = worker.id;
    const idle = createUnit(s, CREATURE_SEAT, 'rifleman', mate.x + 2.5, mate.y);
    idle.stance = 'hold';
    idle.hp = 5000;
    idle.order = { type: 'idle' };
    const hp0 = attacker.hp;
    run(s, 15);
    // Only the rifle reaches it from there: the teammate chose it over the nearer one.
    expect(attacker.hp).toBeLessThan(hp0);
  });

  it('badly hurt with an enemy near: falls back behind the healthiest teammate', () => {
    const s = quiet();
    run(s, 20 * 3);
    const hurt = hero(s, 3);
    hurt.hp = 120;
    const e = createUnit(s, CREATURE_SEAT, 'rifleman', hurt.x + 2, hurt.y); // close enough to be seen all round
    e.stance = 'hold';
    e.hp = 5000;
    run(s, 6);
    expect(hurt.order.type).toBe('guard');
    const o = hurt.order as { x: number; y: number };
    expect(dist(o, e)).toBeGreaterThan(dist(hurt, e));
  });
});
