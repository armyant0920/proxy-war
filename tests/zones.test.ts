import { describe, expect, it } from 'vitest';
import { compileContent, createGame, DEFAULT_SOURCE, observe, type GameState } from '../src/sim/index';
import { BUILDINGS, ECONOMY, UNITS, ZONE_RADIUS } from './defaults';
import { generateMap, mirror } from '../src/sim/map';
import { addUnit, cmd, own, run, testGame } from './helpers';

/** Let a player see the whole test map, so placement is not blocked by fog. */
function explore(s: GameState, pid: number): void {
  s.vision[pid]!.fill(2);
}

function build(s: GameState, pid: number, type: 'collector' | 'tower' | 'barracks', tx: number, ty: number) {
  return cmd(s, pid, { type: 'build', buildingType: type, tx, ty });
}

/** A point owned by `pid` with one building of `type` on its center. */
function fortified(type: 'tower' | 'barracks' | 'collector', pid = 0, s = testGame()) {
  s.players[pid]!.resources = 10000;
  explore(s, pid);
  const cp = s.points[0]!;
  own(s, pid, cp);
  expect(build(s, pid, type, Math.floor(cp.x) - 1, Math.floor(cp.y) - 1)).toEqual({ ok: true });
  const b = s.buildings[s.buildings.length - 1]!;
  return { s, cp, b };
}

describe('point zones', () => {
  it('pay only through a finished collector in the zone', () => {
    const { s, cp, b } = fortified('tower');
    expect(b.pointId).toBe(cp.id);
    const r0 = s.players[0]!.resources;
    run(s, BUILDINGS.tower.buildTime + 20);
    expect(s.players[0]!.resources - r0).toBe(ECONOMY.baseIncomePerSec * (BUILDINGS.tower.buildTime / 20 + 1)); // a tower pays nothing
    expect(build(s, 0, 'collector', Math.floor(cp.x) + 2, Math.floor(cp.y) + 2)).toEqual({ ok: true });
    run(s, BUILDINGS.collector.buildTime);
    const r1 = s.players[0]!.resources;
    run(s, 20);
    expect(s.players[0]!.resources - r1).toBe(ECONOMY.baseIncomePerSec + ECONOMY.pointIncomePerSec);
    const o = observe(s, 1).points[0]!;
    expect(o.fortified).toBe(true);
    expect(o.paying).toBe(true);
  });

  it('collectors: only in a zone you own, one per point; other buildings also by the HQ', () => {
    const s = testGame();
    s.players[0]!.resources = 10000;
    explore(s, 0);
    const cp = s.points[0]!;
    const tx = Math.floor(cp.x) + 1;
    const ty = Math.floor(cp.y) + 1;
    expect(build(s, 0, 'collector', tx, ty)).toEqual({ ok: false, reason: 'OUT_OF_RANGE' });
    own(s, 0, cp);
    expect(build(s, 0, 'collector', Math.floor(cp.x + ZONE_RADIUS) + 2, ty)).toEqual({ ok: false, reason: 'OUT_OF_RANGE' });
    expect(build(s, 0, 'collector', tx, ty)).toEqual({ ok: true });
    expect(build(s, 0, 'collector', tx - 4, ty)).toEqual({ ok: false, reason: 'COLLECTOR_EXISTS' });
    expect(build(s, 0, 'collector', 5, 2)).toEqual({ ok: false, reason: 'OUT_OF_RANGE' }); // by the HQ: no
    expect(build(s, 0, 'tower', 5, 2)).toEqual({ ok: true }); // by the HQ: fine
    expect(s.buildings[s.buildings.length - 1]!.pointId).toBeNull();
    expect(build(s, 0, 'barracks', tx - 5, ty - 4)).toEqual({ ok: true }); // in the zone
    expect(s.buildings[s.buildings.length - 1]!.pointId).toBe(cp.id);
  });

  it('cannot be captured while the owner has buildings there; the last one falling makes it neutral', () => {
    const { s, cp, b } = fortified('barracks');
    expect(build(s, 0, 'collector', Math.floor(cp.x) + 2, Math.floor(cp.y) + 2)).toEqual({ ok: true });
    const c = s.buildings[s.buildings.length - 1]!;
    const e = addUnit(s, 1, 'rifleman', cp.x + 3, cp.y - 2);
    expect(cmd(s, 1, { type: 'capture', unitIds: [e.id], pointId: cp.id })).toEqual({ ok: false, reason: 'FORTIFIED' });
    c.hp = 0;
    run(s, 1);
    expect(cp.owner).toBe(0); // the barracks still stands
    expect(observe(s, 1).points[0]!.paying).toBe(false);
    expect(cmd(s, 1, { type: 'capture', unitIds: [e.id], pointId: cp.id })).toEqual({ ok: false, reason: 'FORTIFIED' });
    b.hp = 0;
    run(s, 1);
    expect(cp.owner).toBeNull();
    expect(cp.progress).toBe(0);
    expect(observe(s, 0).points[0]!.fortified).toBe(false);
    expect(cmd(s, 1, { type: 'capture', unitIds: [e.id], pointId: cp.id }).ok).toBe(true);
  });
});

describe('tower', () => {
  it('shoots enemy units in range on its own', () => {
    const { s, b } = fortified('tower');
    run(s, BUILDINGS.tower.buildTime);
    const e = addUnit(s, 1, 'rifleman', b.tx + 2 + 4, b.ty + 1);
    e.stance = 'hold';
    run(s, 20 * 3);
    expect(e.hp).toBeLessThan(UNITS.rifleman.hp - 2 * BUILDINGS.tower.attack!.damage + 1);
  });

  it('has the heavy\'s range, but heavies take only part of its damage: three take it down without losses', () => {
    expect(BUILDINGS.tower.attack!.range).toBe(UNITS.heavy.range);
    const { s, b } = fortified('tower');
    run(s, BUILDINGS.tower.buildTime);
    const hs = [0, 1, 2].map((i) => addUnit(s, 1, 'heavy', b.tx + 2 + 7, b.ty + i));
    run(s, 1); // let them see the tower
    cmd(s, 1, { type: 'attack', unitIds: hs.map((h) => h.id), targetId: b.id });
    run(s, 20 * 60, () => b.hp <= 0);
    expect(b.hp).toBeLessThanOrEqual(0);
    expect(hs.every((h) => h.hp > 0)).toBe(true);
    // A tower hit on a heavy is reduced.
    const lost = hs.reduce((a, h) => a + UNITS.heavy.hp - h.hp, 0);
    expect(lost % (BUILDINGS.tower.attack!.damage * UNITS.heavy.fromTowers!)).toBeCloseTo(0, 5);
  });

  it('assaults hit buildings harder', () => {
    const { s, b } = fortified('barracks');
    run(s, BUILDINGS.barracks.buildTime);
    const a = addUnit(s, 1, 'assault', b.tx + b.w + 0.4, b.ty + 1);
    run(s, 1);
    const hp0 = b.hp;
    cmd(s, 1, { type: 'attack', unitIds: [a.id], targetId: b.id });
    run(s, 3);
    expect(hp0 - b.hp).toBe(UNITS.assault.damage * UNITS.assault.vsBuildings!);
  });

  it('a rifleman attacking it dies first', () => {
    const { s, b } = fortified('tower');
    run(s, BUILDINGS.tower.buildTime);
    const r = addUnit(s, 1, 'rifleman', b.tx + 2 + 6.3, b.ty + 1);
    run(s, 1);
    cmd(s, 1, { type: 'attack', unitIds: [r.id], targetId: b.id });
    run(s, 20 * 30, () => r.hp <= 0);
    expect(r.hp).toBeLessThanOrEqual(0);
    expect(b.hp).toBeGreaterThan(BUILDINGS.tower.hp * 0.9);
  });
});

describe('point healing', () => {
  const PH = () => DEFAULT_SOURCE.pointHeal!;
  it('heals own units in the zone of an owned point once out of combat; not outside, not the enemy', () => {
    const { s, cp } = fortified('tower');
    const calm = addUnit(s, 0, 'rifleman', cp.x - 3, cp.y + 1);
    calm.hp = 50;
    const far = addUnit(s, 0, 'rifleman', cp.x - ZONE_RADIUS - 2, cp.y);
    far.hp = 50;
    run(s, 20 * 2);
    expect(calm.hp).toBeCloseTo(50 + 2 * PH().perSecond, 5);
    expect(far.hp).toBe(50);
    // A unit hit a moment ago waits the calm time first.
    const hurt = addUnit(s, 0, 'rifleman', cp.x - 2, cp.y - 2);
    hurt.hp = 50;
    hurt.lastCombat = s.tick;
    run(s, PH().calm * 20 - 2);
    expect(hurt.hp).toBe(50);
    run(s, 20);
    expect(hurt.hp).toBeGreaterThan(50);
  });

  it('heals only the owner\'s units', () => {
    const { s, cp } = fortified('collector'); // owned, and nothing shoots the visitor
    const enemy = addUnit(s, 1, 'rifleman', cp.x + 2, cp.y);
    enemy.hp = 50;
    run(s, 20 * 5);
    expect(cp.owner).toBe(0);
    expect(enemy.hp).toBe(50);
  });

  it('a neutral point heals nobody, and content without pointHeal has none', () => {
    const s = testGame();
    const cp = s.points[0]!;
    const u = addUnit(s, 0, 'rifleman', cp.x, cp.y);
    u.hp = 50;
    run(s, 20 * 5);
    expect(u.hp).toBe(50);
    const src = JSON.parse(JSON.stringify(DEFAULT_SOURCE));
    delete src.pointHeal;
    const g = createGame({ seed: 4, content: compileContent(src), heroes: false });
    const p = g.points[0]!;
    own(g, 0, p);
    const v = addUnit(g, 0, 'rifleman', p.x, p.y);
    v.hp = 50;
    run(g, 20 * 5);
    expect(v.hp).toBe(50);
  });
});

describe('map', () => {
  it('is 95x63 (odd: the center is a tile) with 9 point-symmetric points on tile centers, each with open ground around it', () => {
    const m = generateMap(11);
    expect([m.width, m.height]).toEqual([95, 63]);
    expect(m.points.length).toBe(9);
    for (const p of m.points) {
      const q = mirror(m, p);
      expect(m.points.some((r) => r.x === q.x && r.y === q.y)).toBe(true);
      expect(p.x % 1).toBe(0.5);
      expect(p.y % 1).toBe(0.5);
      for (let y = Math.floor(p.y) - 2; y < Math.floor(p.y) + 2; y++)
        for (let x = Math.floor(p.x) - 2; x < Math.floor(p.x) + 2; x++) expect(m.terrain[y * m.width + x]).toBe(0);
    }
  });
});

describe('capture orders on a point that gets a building', () => {
  it('end instead of hanging forever (stalled lead-bot match, M4c)', () => {
    const s = testGame();
    s.players[0]!.resources = 1000;
    explore(s, 0);
    const cp = s.points[0]!;
    // Units sent to capture while the point is still neutral...
    const late = addUnit(s, 0, 'rifleman', cp.x - 8, cp.y);
    const enemy = addUnit(s, 1, 'rifleman', cp.x + 12, cp.y);
    cmd(s, 0, { type: 'capture', unitIds: [late.id], pointId: cp.id });
    cmd(s, 1, { type: 'capture', unitIds: [enemy.id], pointId: cp.id });
    // ...and meanwhile the point is taken and built on.
    own(s, 0, cp);
    expect(build(s, 0, 'collector', Math.floor(cp.x) + 1, Math.floor(cp.y) + 1).ok).toBe(true);
    run(s, 2);
    expect(late.order.type).toBe('idle');
    expect(enemy.order.type).toBe('idle');
  });
});
