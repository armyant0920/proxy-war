import { describe, expect, it } from 'vitest';
import { createMission, observe, step, CREATURE_SEAT, type GameState, type Unit } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';
import { createUnit } from '../src/sim/entities';

/** The first level emptied of creatures, no waves or hunter unless a test turns them on. */
function empty(): GameState {
  const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0, 1, 2, 3]); // nobody on instincts: heroes stand still
  s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
  s.mission!.waves = null;
  s.mission!.boss = null;
  return s;
}
const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const run = (s: GameState, ticks: number) => { for (let i = 0; i < ticks; i++) step(s); };
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** Heroes out of the way (far corner), except seat 0 at `at`, facing `face`. */
function only(s: GameState, at: { x: number; y: number }, face = { x: 1, y: 0 }): Unit {
  for (const p of [1, 2, 3]) { const h = hero(s, p); h.x = 2.5 + p; h.y = 27.5; }
  const h = hero(s, 0);
  h.x = at.x; h.y = at.y; h.fx = face.x; h.fy = face.y;
  h.hp = 100000; // a test dummy that holds its fire
  h.order = { type: 'steer', dx: 0, dy: 0, ax: face.x, ay: face.y, autoFire: false };
  return h;
}
const creature = (s: GameState, type: string, x: number, y: number) => {
  const u = createUnit(s, CREATURE_SEAT, type, x, y);
  u.stance = 'aggressive';
  return u;
};

describe('creatures', () => {
  it('swarm: one alone falls back when it sees a hero; a pack charges together', () => {
    const s = empty();
    const h = only(s, { x: 16.5, y: 8.5 });
    const lone = creature(s, 'swarmer', 23.5, 8.5);
    const d0 = dist(lone, h);
    run(s, 40);
    expect(dist(lone, h)).toBeGreaterThan(d0); // backed off instead of running in alone
    const t = empty();
    const h2 = only(t, { x: 16.5, y: 8.5 });
    const pack = [0, 1, 2, 3].map((i) => creature(t, 'swarmer', 23.5 + (i % 2) * 0.8, 8.2 + Math.floor(i / 2) * 0.8));
    run(t, 40);
    expect(pack.every((u) => u.mode === 'rush')).toBe(true);
    expect(Math.min(...pack.filter((u) => u.hp > 0).map((u) => dist(u, h2)))).toBeLessThan(3);
  });

  it('spitter: keeps its distance and lobs acid that hurts and slows', () => {
    const s = empty();
    const h = only(s, { x: 16.5, y: 8.5 });
    h.hp = 600;
    const sp = creature(s, 'spitter', 19.5, 8.5);
    let spat = false;
    for (let i = 0; i < 100; i++) { step(s); if (s.events.some((e) => e.fx === 'cast' && e.skill === 'acid_spit')) spat = true; }
    expect(spat).toBe(true);
    expect(dist(sp, h)).toBeGreaterThan(5); // moved away from 3 tiles to about its distance
    expect(h.hp).toBeLessThan(600);
  });

  it('lurker: buried, unseen from afar and seen only up close; bursts out when someone comes near', () => {
    const s = empty();
    const lk = creature(s, 'burrower', 20.5, 8.5);
    lk.burrowed = true;
    const h = only(s, { x: 12.5, y: 8.5 }); // 8 tiles away, looking straight at it
    run(s, 2);
    expect(observe(s, 0).units.some((u) => u.id === lk.id)).toBe(false);
    h.x = 17.5; // 3 tiles: close enough to notice
    run(s, 2);
    const seen = observe(s, 0).units.find((u) => u.id === lk.id);
    expect(seen?.burrowed).toBe(true);
    const hp0 = h.hp;
    h.x = 18.7; // inside its trigger
    let burst = false;
    for (let i = 0; i < 6; i++) { step(s); if (s.events.some((e) => e.fx === 'cast' && e.skill === 'burrow_burst')) burst = true; }
    expect(burst).toBe(true);
    expect(lk.burrowed).toBe(false);
    expect(h.hp).toBeLessThan(hp0);
  });

  it('lurker: hurt while buried, it comes out', () => {
    const s = empty();
    only(s, { x: 4.5, y: 4.5 });
    const lk = creature(s, 'burrower', 20.5, 8.5);
    lk.burrowed = true;
    lk.hp -= 10;
    run(s, 1);
    expect(lk.burrowed).toBe(false);
  });

  it('waves come from a nest the squad cannot see, not next to anyone', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
    s.mission!.boss = null;
    const before = new Set(s.units.map((u) => u.id));
    run(s, s.mission!.waves!.first + 1);
    const fresh = s.units.filter((u) => !before.has(u.id) && u.owner === CREATURE_SEAT);
    expect(fresh.length).toBeGreaterThan(0);
    const heroes = [0, 1, 2, 3].map((p) => hero(s, p));
    for (const u of fresh) expect(Math.min(...heroes.map((h) => dist(h, u)))).toBeGreaterThan(9);
  });

  it('the hunter comes, and after it falls it comes back stronger', () => {
    const s = empty();
    s.mission!.boss = { type: 'hunter', back: 40, grow: 0.5, unitId: null, at: s.tick + 2, falls: 0 };
    only(s, { x: 4.5, y: 20.5 });
    run(s, 3);
    const b1 = s.units.find((u) => u.type === 'hunter')!;
    expect(b1).toBeDefined();
    const hp1 = b1.hp;
    b1.hp = 0;
    run(s, 2);
    expect(s.units.some((u) => u.type === 'hunter')).toBe(false);
    expect(s.mission!.boss!.falls).toBe(1);
    run(s, 41);
    const b2 = s.units.find((u) => u.type === 'hunter')!;
    expect(b2.hp).toBeCloseTo(hp1 * 1.5, 0);
    expect(observe(s, 0).mission).toBeDefined();
  });
});
