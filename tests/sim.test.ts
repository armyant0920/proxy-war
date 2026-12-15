import { describe, expect, it } from 'vitest';
import {
  BUILDINGS,
  CAPTURE,
  ECONOMY,
  UNITS,
  createGame,
  hashState,
  observe,
  step,
  type Command,
} from '../src/sim/index';
import { findPath } from '../src/sim/pathfinding';
import { lineWalkable } from '../src/sim/geometry';
import { generateMap } from '../src/sim/map';
import { addUnit, cmd, own, run, testGame } from './helpers';

describe('map', () => {
  it('generates the same map for the same seed and keeps it point-symmetric', () => {
    const a = generateMap(5);
    const b = generateMap(5);
    expect(Array.from(a.terrain)).toEqual(Array.from(b.terrain));
    const { width: w, height: h } = a;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) expect(a.terrain[y * w + x]).toBe(a.terrain[(h - 1 - y) * w + (w - 1 - x)]);
  });
});

describe('pathfinding', () => {
  it('routes around a wall through its gap', () => {
    const walls: [number, number][] = [];
    for (let y = 0; y < 20; y++) if (y !== 17) walls.push([15, y]);
    const s = testGame(walls);
    const path = findPath(s, { x: 10.5, y: 3.5 }, { x: 25.5, y: 3.5 }, 0.3);
    expect(path).not.toBeNull();
    let cur = { x: 10.5, y: 3.5 };
    for (const wp of path!) {
      expect(lineWalkable(s, cur.x, cur.y, wp.x, wp.y, 0.3)).toBe(true);
      cur = wp;
    }
    expect(path!.some((p) => p.y > 15)).toBe(true);
  });

  it('a moving unit actually reaches the far side of the wall', () => {
    const walls: [number, number][] = [];
    for (let y = 0; y < 20; y++) if (y !== 17) walls.push([15, y]);
    const s = testGame(walls);
    const u = addUnit(s, 0, 'rifleman', 10.5, 3.5);
    cmd(s, 0, { type: 'move', unitIds: [u.id], x: 25.5, y: 3.5 });
    run(s, 20 * 30, () => u.order.type === 'idle');
    expect(u.order.type).toBe('idle');
    expect(Math.abs(u.x - 25.5) + Math.abs(u.y - 3.5)).toBeLessThan(1);
  });
});

describe('capture points', () => {
  it('requires an explicit capture order: standing or passing by does nothing', () => {
    const s = testGame();
    const cp = s.points[0]!;
    addUnit(s, 0, 'rifleman', cp.x, cp.y);
    run(s, 50);
    expect(cp.progress).toBe(0);
    const walker = addUnit(s, 0, 'rifleman', cp.x - 6, cp.y);
    cmd(s, 0, { type: 'move', unitIds: [walker.id], x: cp.x + 6, y: cp.y });
    run(s, 20 * 6);
    expect(cp.progress).toBe(0);
  });

  it('captures with a capture order, units then go idle; an enemy drains it to neutral and takes it', () => {
    const s = testGame();
    const cp = s.points[0]!;
    const a = addUnit(s, 0, 'rifleman', cp.x - 4, cp.y);
    expect(cmd(s, 0, { type: 'capture', unitIds: [a.id], pointId: cp.id }).ok).toBe(true);
    run(s, CAPTURE.max + 60, () => cp.owner === 0);
    expect(cp.owner).toBe(0);
    run(s, 1);
    expect(a.order.type).toBe('idle');
    expect(cmd(s, 0, { type: 'capture', unitIds: [a.id], pointId: cp.id })).toEqual({ ok: false, reason: 'ALREADY_OWNED' });
    a.hp = 0;
    const b = addUnit(s, 1, 'assault', cp.x, cp.y);
    cmd(s, 1, { type: 'capture', unitIds: [b.id], pointId: cp.id });
    run(s, CAPTURE.max + 20, () => cp.owner === null);
    expect(cp.owner).toBeNull();
    run(s, CAPTURE.max + 20, () => cp.owner === 1);
    expect(cp.owner).toBe(1);
  });

  it('more capturers capture faster, up to the cap', () => {
    const s = testGame();
    const cp = s.points[0]!;
    const ids = [0, 1, 2, 3].map((i) => addUnit(s, 0, 'rifleman', cp.x - 0.5 + (i % 2), cp.y - 0.5 + Math.floor(i / 2)).id);
    cmd(s, 0, { type: 'capture', unitIds: ids, pointId: cp.id });
    run(s, 40);
    expect(cp.progress).toBeGreaterThan(40 * 2);
    expect(cp.progress).toBeLessThanOrEqual(41 * CAPTURE.maxRatePerTick); // command tick + 40
  });

  it('freezes while any enemy unit is inside the circle', () => {
    const s = testGame();
    const cp = s.points[0]!;
    const a = addUnit(s, 0, 'rifleman', cp.x - 1, cp.y);
    const e = addUnit(s, 1, 'rifleman', cp.x + 2, cp.y);
    s.units.forEach((u) => (u.cooldown = 1e9));
    a.hp = e.hp = 1e9;
    cmd(s, 0, { type: 'capture', unitIds: [a.id], pointId: cp.id });
    run(s, 60);
    expect(cp.progress).toBe(0);
  });

  it('capturers fight back instead of standing idle under attack', () => {
    const s = testGame();
    const cp = s.points[0]!;
    const a = addUnit(s, 0, 'rifleman', cp.x, cp.y);
    a.hp = 1e9;
    cmd(s, 0, { type: 'capture', unitIds: [a.id], pointId: cp.id });
    const e = addUnit(s, 1, 'rifleman', cp.x + 4.5, cp.y);
    run(s, 20 * 3);
    expect(e.hp).toBeLessThan(UNITS.rifleman.hp);
    expect(a.order.type).toBe('capture');
  });

  it('a merely captured point adds no income (it needs an outpost)', () => {
    const s = testGame();
    const before = s.players[0]!.resources;
    s.points[0]!.owner = 0;
    run(s, 20);
    expect(s.players[0]!.resources - before).toBe(ECONOMY.baseIncomePerSec);
  });
});

describe('combat', () => {
  it('a rifleman kills an enemy rifleman in range and the body is removed', () => {
    const s = testGame();
    const a = addUnit(s, 0, 'rifleman', 15, 5);
    const b = addUnit(s, 1, 'rifleman', 19, 5);
    a.hp = 1000;
    run(s, 20 * 20, () => !s.units.includes(b));
    expect(s.units.includes(b)).toBe(false);
    expect(s.units.includes(a)).toBe(true);
  });

  it('move orders ignore enemies, attack-move engages them', () => {
    const s = testGame();
    const a = addUnit(s, 0, 'rifleman', 10, 5);
    const e = addUnit(s, 1, 'rifleman', 20, 5);
    e.cooldown = 1e9;
    cmd(s, 0, { type: 'move', unitIds: [a.id], x: 30, y: 5 });
    run(s, 40);
    expect(e.hp).toBe(UNITS.rifleman.hp);
    cmd(s, 0, { type: 'attackMove', unitIds: [a.id], x: 10, y: 5 });
    run(s, 20 * 5);
    expect(e.hp).toBeLessThan(UNITS.rifleman.hp);
  });
});

describe('production', () => {
  it('queues, charges, and spawns a unit after its build time', () => {
    const s = testGame();
    const hq = s.buildings.find((b) => b.owner === 0)!;
    const before = s.players[0]!.resources;
    expect(cmd(s, 0, { type: 'produce', buildingId: hq.id, unitType: 'rifleman' }).ok).toBe(true);
    expect(s.players[0]!.resources).toBe(before - UNITS.rifleman.cost);
    run(s, UNITS.rifleman.buildTime + 1);
    expect(s.units.filter((u) => u.owner === 0 && u.type === 'rifleman')).toHaveLength(1);
  });

  it('rejects wrong unit types, full queues, no money and pop cap', () => {
    const s = testGame();
    const hq = s.buildings.find((b) => b.owner === 0)!;
    expect(cmd(s, 0, { type: 'produce', buildingId: hq.id, unitType: 'heavy' })).toEqual({ ok: false, reason: 'CANNOT_PRODUCE' });
    s.players[0]!.resources = 100000;
    for (let i = 0; i < ECONOMY.maxQueue; i++) cmd(s, 0, { type: 'produce', buildingId: hq.id, unitType: 'rifleman' });
    expect(cmd(s, 0, { type: 'produce', buildingId: hq.id, unitType: 'rifleman' })).toEqual({ ok: false, reason: 'QUEUE_FULL' });
    s.players[0]!.resources = 0;
    hq.queue = [];
    expect(cmd(s, 0, { type: 'produce', buildingId: hq.id, unitType: 'rifleman' })).toEqual({ ok: false, reason: 'NOT_ENOUGH_RESOURCES' });
    s.players[0]!.resources = 100000;
    for (let i = 0; i < ECONOMY.popCap; i++) addUnit(s, 0, 'rifleman', 5, 2 + (i % 5));
    expect(cmd(s, 0, { type: 'produce', buildingId: hq.id, unitType: 'rifleman' })).toEqual({ ok: false, reason: 'POP_CAP' });
  });

  it('cancel refunds the last queued unit', () => {
    const s = testGame();
    const hq = s.buildings.find((b) => b.owner === 0)!;
    const before = s.players[0]!.resources;
    cmd(s, 0, { type: 'produce', buildingId: hq.id, unitType: 'rifleman' });
    cmd(s, 0, { type: 'cancelProduce', buildingId: hq.id });
    expect(s.players[0]!.resources).toBe(before + ECONOMY.baseIncomePerSec * Math.floor(s.tick / 20));
    expect(hq.queue).toHaveLength(0);
  });
});

describe('building', () => {
  it('only allows placement near an own HQ or owned point, on explored free ground', () => {
    const s = testGame([[6, 3]]);
    s.players[0]!.resources = 10000;
    // Too far from the HQ (and unexplored).
    expect(cmd(s, 0, { type: 'build', buildingType: 'barracks', tx: 30, ty: 3 }).ok).toBe(false);
    // On a rock.
    expect(cmd(s, 0, { type: 'build', buildingType: 'barracks', tx: 5, ty: 2 })).toEqual({ ok: false, reason: 'BLOCKED' });
    // Overlapping the HQ.
    expect(cmd(s, 0, { type: 'build', buildingType: 'barracks', tx: 2, ty: 8 })).toEqual({ ok: false, reason: 'BLOCKED' });
    // Valid.
    expect(cmd(s, 0, { type: 'build', buildingType: 'barracks', tx: 6, ty: 12 }).ok).toBe(true);
  });

  it('allows placement near our outpost, not near a merely captured point', () => {
    const s = testGame();
    s.players[0]!.resources = 10000;
    const cp = s.points[0]!;
    addUnit(s, 0, 'rifleman', cp.x, cp.y + 3); // explores the area
    run(s, 1);
    expect(cmd(s, 0, { type: 'build', buildingType: 'barracks', tx: 22, ty: 12 })).toEqual({ ok: false, reason: 'OUT_OF_RANGE' });
    own(s, 0, cp);
    expect(cmd(s, 0, { type: 'build', buildingType: 'barracks', tx: 22, ty: 12 })).toEqual({ ok: false, reason: 'OUT_OF_RANGE' });
    expect(cmd(s, 0, { type: 'fortify', pointId: cp.id, outpostType: 'medic' }).ok).toBe(true);
    expect(cmd(s, 0, { type: 'build', buildingType: 'barracks', tx: 22, ty: 12 }).ok).toBe(true);
  });

  it('constructs over time and only then produces', () => {
    const s = testGame();
    s.players[0]!.resources = 10000;
    cmd(s, 0, { type: 'build', buildingType: 'barracks', tx: 6, ty: 12 });
    const bar = s.buildings.find((b) => b.type === 'barracks')!;
    expect(bar.complete).toBe(false);
    expect(cmd(s, 0, { type: 'produce', buildingId: bar.id, unitType: 'heavy' })).toEqual({ ok: false, reason: 'BUILDING_NOT_READY' });
    run(s, BUILDINGS.barracks.buildTime);
    expect(bar.complete).toBe(true);
    expect(bar.hp).toBeCloseTo(BUILDINGS.barracks.hp, 5);
    expect(cmd(s, 0, { type: 'produce', buildingId: bar.id, unitType: 'heavy' }).ok).toBe(true);
  });

  it('pushes units standing on the footprint out of it', () => {
    const s = testGame();
    s.players[0]!.resources = 10000;
    const u = addUnit(s, 0, 'rifleman', 7.5, 12.5);
    cmd(s, 0, { type: 'build', buildingType: 'barracks', tx: 6, ty: 12 });
    expect(u.x >= 6 && u.x < 9 && u.y >= 12 && u.y < 14).toBe(false);
  });
});

describe('fog of war', () => {
  it('hides enemy units outside vision and shows them inside', () => {
    const s = testGame();
    const e = addUnit(s, 1, 'rifleman', 20, 3);
    run(s, 1);
    expect(observe(s, 0).units.some((u) => u.id === e.id)).toBe(false);
    addUnit(s, 0, 'rifleman', 17, 3);
    run(s, 1);
    expect(observe(s, 0).units.some((u) => u.id === e.id)).toBe(true);
  });

  it('never exposes enemy orders, queues or resources', () => {
    const s = testGame();
    const e = addUnit(s, 1, 'rifleman', 15, 3);
    addUnit(s, 0, 'rifleman', 14, 3);
    run(s, 1);
    const seen = observe(s, 0).units.find((u) => u.id === e.id)!;
    expect(seen.order).toBeUndefined();
    const enemyHq = observe(s, 0).buildings.find((b) => b.owner === 1);
    expect(enemyHq).toBeUndefined();
  });

  it('remembers an enemy building after losing sight of it', () => {
    const s = testGame();
    const scout = addUnit(s, 0, 'rifleman', 30, 9);
    run(s, 1);
    const hq1 = s.buildings.find((b) => b.owner === 1)!;
    expect(observe(s, 0).buildings.find((b) => b.id === hq1.id)?.visible).toBe(true);
    scout.hp = 0;
    run(s, 2);
    const remembered = observe(s, 0).buildings.find((b) => b.id === hq1.id);
    expect(remembered?.visible).toBe(false);
    expect(remembered?.hp).toBeUndefined();
  });

  it('rejects attacking a target the player cannot see', () => {
    const s = testGame();
    const a = addUnit(s, 0, 'rifleman', 5, 3);
    const e = addUnit(s, 1, 'rifleman', 30, 3);
    expect(cmd(s, 0, { type: 'attack', unitIds: [a.id], targetId: e.id })).toEqual({ ok: false, reason: 'TARGET_INVALID' });
  });

  it('cannot command enemy units', () => {
    const s = testGame();
    const e = addUnit(s, 1, 'rifleman', 30, 3);
    expect(cmd(s, 0, { type: 'move', unitIds: [e.id], x: 1, y: 1 })).toEqual({ ok: false, reason: 'NO_UNITS' });
  });
});

describe('victory', () => {
  it('destroying the enemy HQ ends the game', () => {
    const s = testGame();
    const hq1 = s.buildings.find((b) => b.owner === 1)!;
    hq1.hp = 30;
    const a = addUnit(s, 0, 'rifleman', 33, 9.5);
    a.hp = 1000;
    run(s, 20 * 10, () => s.over);
    expect(s.over).toBe(true);
    expect(s.winner).toBe(0);
    expect(cmd(s, 0, { type: 'stop', unitIds: [a.id] })).toEqual({ ok: false, reason: 'GAME_OVER' });
  });
});

describe('determinism', () => {
  function scriptedRun(seed: number): string[] {
    const s = createGame({ seed });
    const hashes: string[] = [];
    const hq = (pid: number) => s.buildings.find((b) => b.owner === pid && b.type === 'hq')!;
    for (let t = 0; t < 20 * 90; t++) {
      const cmds: { player: number; command: Command }[] = [];
      for (const pid of [0, 1]) {
        if (t % 100 === 0) cmds.push({ player: pid, command: { type: 'produce', buildingId: hq(pid).id, unitType: t % 200 ? 'assault' : 'rifleman' } });
        if (t % 150 === 0) {
          const mine = s.units.filter((u) => u.owner === pid).map((u) => u.id);
          const enemy = hq(1 - pid);
          if (enemy) cmds.push({ player: pid, command: { type: 'attackMove', unitIds: mine, x: enemy.tx + 1, y: enemy.ty + 1 } });
        }
      }
      step(s, cmds);
      if (t % 100 === 0) hashes.push(hashState(s));
      if (s.over) break;
    }
    hashes.push(hashState(s));
    return hashes;
  }

  it('same seed and commands give the same state hash at every checkpoint', () => {
    expect(scriptedRun(11)).toEqual(scriptedRun(11));
  });

  it('different seeds give different games', () => {
    expect(scriptedRun(11).at(-1)).not.toEqual(scriptedRun(12).at(-1));
  });
});

describe('regressions', () => {
  it('a unit straddling a new building edge is pushed clear and can still move', () => {
    const s = testGame();
    s.players[0]!.resources = 10000;
    const u = addUnit(s, 0, 'heavy', 6.95, 12.5); // body overlaps tile x=7
    cmd(s, 0, { type: 'build', buildingType: 'barracks', tx: 7, ty: 12 });
    cmd(s, 0, { type: 'move', unitIds: [u.id], x: 5.5, y: 3.5 });
    run(s, 20 * 15, () => u.order.type === 'idle');
    expect(Math.abs(u.x - 5.5) + Math.abs(u.y - 3.5)).toBeLessThan(1);
  });

  it('units produced next to a crowded building all walk away (seed 384307412 stall)', () => {
    const s = testGame();
    s.players[0]!.resources = 10000;
    const hq = s.buildings.find((b) => b.owner === 0)!;
    // Barracks hugging the HQ, leaving a one-tile corridor, like the bots build.
    cmd(s, 0, { type: 'build', buildingType: 'barracks', tx: hq.tx + hq.w + 1, ty: hq.ty });
    for (let i = 0; i < 5; i++) cmd(s, 0, { type: 'produce', buildingId: hq.id, unitType: 'rifleman' });
    run(s, UNITS.rifleman.buildTime * 5 + 5);
    const ids = s.units.filter((u) => u.owner === 0).map((u) => u.id);
    expect(ids).toHaveLength(5);
    cmd(s, 0, { type: 'move', unitIds: ids, x: 20, y: 3 });
    run(s, 20 * 20);
    for (const u of s.units) expect(Math.abs(u.x - 20) + Math.abs(u.y - 3)).toBeLessThan(4);
  });
});

describe('movement robustness', () => {
  it.each([744993943, 384307412, 7, 11])('opening units all fit and can leave the HQ (seed %i)', (seed) => {
    const s = createGame({ seed });
    const pid0 = s.units.filter((u) => u.owner === 0);
    const start = pid0.map((u) => ({ x: u.x, y: u.y }));
    step(s, [{ player: 0, command: { type: 'move', unitIds: pid0.map((u) => u.id), x: s.map.width / 2, y: s.map.height / 2 } }]);
    for (let i = 0; i < 20 * 5; i++) step(s);
    pid0.forEach((u, i) => expect(Math.abs(u.x - start[i]!.x) + Math.abs(u.y - start[i]!.y)).toBeGreaterThan(3));
  });

  it('a unit does not clip a rock corner on a diagonal (seed 744993943 bottom-left stall)', () => {
    // Rock at (19,30); the unit stands just below-right of its corner and heads down-left.
    const s = testGame([[19, 10]]);
    const u = addUnit(s, 1, 'rifleman', 20.34, 11.16);
    cmd(s, 1, { type: 'move', unitIds: [u.id], x: 16.5, y: 13.5 });
    run(s, 20 * 5, () => u.order.type === 'idle');
    expect(u.order.type).toBe('idle');
    expect(Math.abs(u.x - 16.5) + Math.abs(u.y - 13.5)).toBeLessThan(1);
  });

  it('a move goal too tight for the body still ends (no endless "moving")', () => {
    const s = testGame([[11, 5]]);
    const u = addUnit(s, 0, 'heavy', 14.5, 5.5);
    cmd(s, 0, { type: 'move', unitIds: [u.id], x: 12.05, y: 5.5 });
    run(s, 20 * 6, () => u.order.type === 'idle');
    expect(u.order.type).toBe('idle');
  });
});

describe('path start', () => {
  it('a unit pushed off its tile center next to a diagonal squeeze still gets out', () => {
    // Rocks at (11,8) and (13,7): from tile (12,7) the way down passes their corners.
    const s = testGame([[11, 8], [13, 7], [11, 7]]);
    const u = addUnit(s, 0, 'rifleman', 12.19, 7.71);
    cmd(s, 0, { type: 'move', unitIds: [u.id], x: 16.5, y: 9.5 });
    run(s, 20 * 6, () => u.order.type === 'idle');
    expect(Math.abs(u.x - 16.5) + Math.abs(u.y - 9.5)).toBeLessThan(1);
  });
});

describe('spawning', () => {
  it('never puts a new unit in a pocket sealed off by a building and rock (stuck heavies, M4c)', () => {
    // Barracks at tiles x5..7, y8..9; rock seals tiles (8,8),(8,9) on the far side.
    const rock: [number, number][] = [[8, 7], [9, 8], [9, 9], [8, 10]];
    const s = testGame(rock);
    s.players[0]!.resources = 10000;
    for (let y = 6; y < 12; y++) for (let x = 4; x < 12; x++) s.vision[0]![y * s.map.width + x] = 2;
    expect(cmd(s, 0, { type: 'build', buildingType: 'barracks', tx: 5, ty: 8 }).ok).toBe(true);
    const b = s.buildings.find((x) => x.type === 'barracks')!;
    run(s, BUILDINGS.barracks.buildTime);
    cmd(s, 0, { type: 'setRally', buildingId: b.id, x: 20, y: 9 });
    cmd(s, 0, { type: 'produce', buildingId: b.id, unitType: 'heavy' });
    run(s, UNITS.heavy.buildTime + 1);
    const u = s.units.find((x) => x.owner === 0 && x.type === 'heavy')!;
    expect(u).toBeDefined();
    expect(Math.floor(u.x) === 8 && (Math.floor(u.y) === 8 || Math.floor(u.y) === 9)).toBe(false);
    run(s, 20 * 20, () => u.order.type === 'idle');
    expect(Math.abs(u.x - 20) + Math.abs(u.y - 9)).toBeLessThan(2);
  });
});
