import { describe, expect, it } from 'vitest';
import { BUILDINGS, ECONOMY, UNITS, observe, outpostFootprint } from '../src/sim/index';
import { generateMap, mirror } from '../src/sim/map';
import { addUnit, cmd, own, run, testGame } from './helpers';

function fortified(type: 'tower' | 'medic', pid = 0) {
  const s = testGame();
  s.players[pid]!.resources = 10000;
  const cp = s.points[0]!;
  own(s, pid, cp);
  expect(cmd(s, pid, { type: 'fortify', pointId: cp.id, outpostType: type })).toEqual({ ok: true });
  const b = s.buildings.find((x) => x.id === cp.outpostId)!;
  return { s, cp, b };
}

describe('outposts', () => {
  it('stand on the point center and pay only once complete', () => {
    const { s, cp, b } = fortified('tower');
    expect({ tx: b.tx, ty: b.ty }).toEqual(outpostFootprint(cp));
    expect(b.pointId).toBe(cp.id);
    const r0 = s.players[0]!.resources;
    run(s, 20);
    expect(s.players[0]!.resources - r0).toBe(ECONOMY.baseIncomePerSec); // still building
    run(s, BUILDINGS.tower.buildTime);
    expect(b.complete).toBe(true);
    const r1 = s.players[0]!.resources;
    run(s, 20);
    expect(s.players[0]!.resources - r1).toBe(ECONOMY.baseIncomePerSec + ECONOMY.pointIncomePerSec);
    const o = observe(s, 1).points[0]!;
    expect(o.fortified).toBe(true);
    expect(o.paying).toBe(true);
  });

  it('can only be raised on a point you fully own, once, with enough resources', () => {
    const s = testGame();
    const cp = s.points[0]!;
    expect(cmd(s, 0, { type: 'fortify', pointId: cp.id, outpostType: 'tower' })).toEqual({ ok: false, reason: 'NOT_YOUR_POINT' });
    own(s, 0, cp);
    s.players[0]!.resources = 10;
    expect(cmd(s, 0, { type: 'fortify', pointId: cp.id, outpostType: 'tower' })).toEqual({ ok: false, reason: 'NOT_ENOUGH_RESOURCES' });
    s.players[0]!.resources = 1000;
    expect(cmd(s, 0, { type: 'fortify', pointId: cp.id, outpostType: 'barracks' as 'tower' })).toEqual({ ok: false, reason: 'NOT_BUILDABLE' });
    expect(cmd(s, 0, { type: 'fortify', pointId: cp.id, outpostType: 'medic' }).ok).toBe(true);
    expect(cmd(s, 0, { type: 'fortify', pointId: cp.id, outpostType: 'tower' })).toEqual({ ok: false, reason: 'ALREADY_FORTIFIED' });
    expect(cmd(s, 0, { type: 'build', buildingType: 'tower', tx: 5, ty: 2 })).toEqual({ ok: false, reason: 'NOT_BUILDABLE' });
  });

  it('must be destroyed before the enemy can take the point; then the point is neutral', () => {
    const { s, cp, b } = fortified('medic');
    const e = addUnit(s, 1, 'rifleman', cp.x + 3, cp.y);
    expect(cmd(s, 1, { type: 'capture', unitIds: [e.id], pointId: cp.id })).toEqual({ ok: false, reason: 'FORTIFIED' });
    b.hp = 1;
    cmd(s, 1, { type: 'attack', unitIds: [e.id], targetId: b.id });
    run(s, 40, () => cp.outpostId === null);
    expect(cp.outpostId).toBeNull();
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
    const { s, b } = fortified('medic');
    run(s, BUILDINGS.medic.buildTime);
    const a = addUnit(s, 1, 'assault', b.tx + 2.4, b.ty + 1);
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

describe('medic station', () => {
  it('heals own units nearby that are out of combat, not those still fighting', () => {
    const { s, b } = fortified('medic');
    run(s, BUILDINGS.medic.buildTime);
    const calm = addUnit(s, 0, 'rifleman', b.tx - 1, b.ty + 1);
    calm.hp = 50;
    const far = addUnit(s, 0, 'rifleman', b.tx - 8, b.ty + 1);
    far.hp = 50;
    run(s, 20 * 2);
    expect(calm.hp).toBeCloseTo(50 + 2 * BUILDINGS.medic.heal!.perSecond, 5);
    expect(far.hp).toBe(50);
    // A unit hit a moment ago waits the calm time before healing starts.
    const hurt = addUnit(s, 0, 'rifleman', b.tx + 3, b.ty + 1);
    hurt.hp = 50;
    hurt.lastCombat = s.tick;
    run(s, BUILDINGS.medic.heal!.calmTicks - 2);
    expect(hurt.hp).toBe(50);
    run(s, 20);
    expect(hurt.hp).toBeGreaterThan(50);
  });
});

describe('map with outposts', () => {
  it('is 96x64 with 9 whole-number points, point-symmetric, each with room for an outpost', () => {
    const m = generateMap(11);
    expect([m.width, m.height]).toEqual([96, 64]);
    expect(m.points.length).toBe(9);
    for (const p of m.points) {
      expect(Number.isInteger(p.x) && Number.isInteger(p.y)).toBe(true);
      const q = mirror(m, p);
      expect(m.points.some((r) => r.x === q.x && r.y === q.y)).toBe(true);
      const { tx, ty } = outpostFootprint(p);
      for (let y = ty; y < ty + 2; y++) for (let x = tx; x < tx + 2; x++) expect(m.terrain[y * m.width + x]).toBe(0);
    }
  });
});

describe('capture orders on a point that gets an outpost', () => {
  it('end instead of hanging forever (stalled lead-bot match, M4c)', () => {
    const s = testGame();
    s.players[0]!.resources = 1000;
    const cp = s.points[0]!;
    // Units sent to capture while the point is still neutral...
    const late = addUnit(s, 0, 'rifleman', cp.x - 8, cp.y);
    const enemy = addUnit(s, 1, 'rifleman', cp.x + 12, cp.y);
    cmd(s, 0, { type: 'capture', unitIds: [late.id], pointId: cp.id });
    cmd(s, 1, { type: 'capture', unitIds: [enemy.id], pointId: cp.id });
    // ...and meanwhile the point is taken and fortified.
    own(s, 0, cp);
    cmd(s, 0, { type: 'fortify', pointId: cp.id, outpostType: 'medic' });
    run(s, 2);
    expect(late.order.type).toBe('idle');
    expect(enemy.order.type).toBe('idle');
  });
});
