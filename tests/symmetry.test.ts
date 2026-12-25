import { describe, expect, it } from 'vitest';
import { LocalAgents } from '../src/bots/local';
import { createGame, step } from '../src/sim/index';
import { UNITS } from './defaults';
import { generateMap } from '../src/sim/map';
import { addUnit, run, testGame } from './helpers';
import { LAB_CONTENT } from '../src/content/lab';
import { createUnit } from '../src/sim/entities';
import { updateFog, VISIBLE } from '../src/sim/fog';
import type { GameMap } from '../src/sim/index';
import { createLanes } from '../src/sim/index';
import { LANES_CONTENT, LANE_LEVELS } from '../src/content/lanes';

// Fairness between the two seats. The map is point-symmetric, so with the same
// bot on both sides the game should stay a mirror image of itself. Floating
// point rounding eventually breaks perfect symmetry, but nothing structural
// (tile choices, tie-breaks, formations, who shoots first) may favour a seat.

describe('seat fairness', () => {
  it('terrain is exactly point-symmetric, including the middle row and column', () => {
    for (const seed of [1, 2, 3, 11, 42]) {
      const m = generateMap(seed);
      for (let y = 0; y < m.height; y++)
        for (let x = 0; x < m.width; x++)
          expect(m.terrain[y * m.width + x]).toBe(m.terrain[(m.height - 1 - y) * m.width + (m.width - 1 - x)]);
    }
  });

  it('a mirror match (same bot both sides) stays mirrored through the opening', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = createGame({ seed });
      const local = new LocalAgents(s, ['balanced', 'balanced']);
      const W = s.map.width;
      const H = s.map.height;
      const key = (x: number, y: number) => Math.round(x * 1e3) * 1e6 + Math.round(y * 1e3);
      while (s.tick < 20 * 15) {
        step(s, local.commands());
        const a = s.units.filter((u) => u.owner === 0).sort((p, q) => key(p.x, p.y) - key(q.x, q.y));
        const b = s.units.filter((u) => u.owner === 1).sort((p, q) => key(W - p.x, H - p.y) - key(W - q.x, H - q.y));
        expect(b.length, `seed ${seed} tick ${s.tick}`).toBe(a.length);
        a.forEach((u, i) => {
          const v = b[i]!;
          expect(Math.abs(u.x - (W - v.x)) + Math.abs(u.y - (H - v.y)), `seed ${seed} tick ${s.tick} unit ${u.id}/${v.id}`).toBeLessThan(1e-6);
        });
        expect(s.players[0]!.resources).toBe(s.players[1]!.resources);
      }
    }
  });

  it('a swarm mirror match stays mirrored through the opening too (start units, larvae, hatching, nodes)', () => {
    for (const seed of [1, 2, 3]) {
      const s = createGame({ seed, factions: ['swarm', 'swarm'] });
      const local = new LocalAgents(s, ['balanced', 'balanced']);
      const W = s.map.width;
      const H = s.map.height;
      const key = (x: number, y: number) => Math.round(x * 1e3) * 1e6 + Math.round(y * 1e3);
      while (s.tick < 20 * 15) {
        step(s, local.commands());
        const a = s.units.filter((u) => u.owner === 0).sort((p, q) => key(p.x, p.y) - key(q.x, q.y));
        const b = s.units.filter((u) => u.owner === 1).sort((p, q) => key(W - p.x, H - p.y) - key(W - q.x, H - q.y));
        expect(b.length, `seed ${seed} tick ${s.tick}`).toBe(a.length);
        a.forEach((u, i) => {
          const v = b[i]!;
          expect(Math.abs(u.x - (W - v.x)) + Math.abs(u.y - (H - v.y)), `seed ${seed} tick ${s.tick} unit ${u.id}/${v.id}`).toBeLessThan(1e-6);
        });
        expect(s.players[0]!.resources).toBe(s.players[1]!.resources);
        expect(s.players[0]!.larvae).toBe(s.players[1]!.larvae);
      }
    }
  });

  it('a lane game with the same scripted heroes on both sides stays mirrored through the first waves, their clash and the first tower shots', () => {
    for (const seed of [1, 2, 3]) {
      const s = createLanes(LANE_LEVELS[0]!.level, LANES_CONTENT, seed, []);
      const local = new LocalAgents(s, ['lane', 'lane', 'lane', 'lane', 'lane', 'lane', null, null]);
      const W = s.map.width;
      const H = s.map.height;
      const side = (o: number) => s.players[o]!.team;
      const key = (x: number, y: number) => Math.round(x * 1e3) * 1e6 + Math.round(y * 1e3);
      // The layout itself: rock and buildings.
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) expect(s.map.terrain[y * W + x]).toBe(s.map.terrain[(H - 1 - y) * W + (W - 1 - x)]);
      let fought = false;
      while (s.tick < 20 * 75) {
        step(s, local.commands());
        const a = s.units.filter((u) => side(u.owner) === 0).sort((p, q) => key(p.x, p.y) - key(q.x, q.y));
        const b = s.units.filter((u) => side(u.owner) === 1).sort((p, q) => key(W - p.x, H - p.y) - key(W - q.x, H - q.y));
        expect(b.length, `seed ${seed} tick ${s.tick}`).toBe(a.length);
        a.forEach((u, i) => {
          const v = b[i]!;
          expect(Math.abs(u.x - (W - v.x)) + Math.abs(u.y - (H - v.y)) + Math.abs(u.hp - v.hp), `seed ${seed} tick ${s.tick} unit ${u.id}/${v.id}`).toBeLessThan(1e-6);
        });
        const hp = (sd: number) => s.buildings.filter((x) => side(x.owner) === sd).map((x) => x.hp).sort((p, q) => p - q);
        expect(hp(0), `seed ${seed} tick ${s.tick}`).toEqual(hp(1));
        expect(s.lanes!.sides[0].heroes.map((p) => s.players[p]!.hero!.xp)).toEqual(s.lanes!.sides[1].heroes.map((p) => s.players[p]!.hero!.xp));
        if (s.lanes!.tally.troops[0]! > 0) fought = true;
      }
      expect(fought, `seed ${seed}: the waves met`).toBe(true);
    }
  });

  it('an even duel is a trade: both shots land in the same tick, whoever has the lower id', () => {
    const s = testGame();
    const a = addUnit(s, 0, 'rifleman', 10, 10);
    const b = addUnit(s, 1, 'rifleman', 13, 10);
    a.hp = b.hp = UNITS.rifleman.damage;
    run(s, 20 * 3, () => a.hp <= 0 || b.hp <= 0);
    run(s, 1);
    expect(a.hp).toBeLessThanOrEqual(0);
    expect(b.hp).toBeLessThanOrEqual(0);
  });

  it('cone vision (follow view) is a mirror image for mirrored units behind mirrored rock (#63)', () => {
    const W = 30;
    const H = 30;
    let seed = 7;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    // Rock right next to the unit and the reported case: rocks at [12,13], [11,14], facing (√½, √½).
    const cases: { rocks: [number, number][]; x: number; y: number; fx: number; fy: number }[] = [
      { rocks: [[12, 13], [11, 14]], x: 10.5, y: 12.5, fx: Math.sqrt(0.5), fy: Math.sqrt(0.5) },
    ];
    for (let k = 0; k < 40; k++) {
      const rocks: [number, number][] = [];
      for (let i = 0; i < 25; i++) rocks.push([4 + Math.floor(rnd() * 22), 4 + Math.floor(rnd() * 22)]);
      const ax = rnd() * 2 - 1;
      const ay = rnd() * 2 - 1;
      const len = Math.sqrt(ax * ax + ay * ay) || 1;
      // Tile centres and half tiles: the lines cross tile corners exactly, where sampling used to differ.
      cases.push({ rocks, x: 6 + Math.floor(rnd() * 18) + (k % 2 ? 0.5 : 0), y: 6 + Math.floor(rnd() * 18) + 0.5, fx: ax / len, fy: ay / len });
    }
    for (const [ci, c] of cases.entries()) {
      const terrain = new Uint8Array(W * H);
      for (const [x, y] of c.rocks) {
        terrain[y * W + x] = 1;
        terrain[(H - 1 - y) * W + (W - 1 - x)] = 1;
      }
      const map: GameMap = { width: W, height: H, terrain, starts: [{ x: 2, y: 2 }, { x: W - 2, y: H - 2 }], points: [] };
      const s = createGame({ seed: 1, map, content: { ...LAB_CONTENT, startUnits: [] }, heroes: false });
      s.units = [];
      s.buildings = [];
      if (terrain[Math.floor(c.y) * W + Math.floor(c.x)]) continue;
      const a = createUnit(s, 0, 'trooper_follow', c.x, c.y);
      const b = createUnit(s, 1, 'trooper_follow', W - c.x, H - c.y);
      a.fx = c.fx;
      a.fy = c.fy;
      b.fx = -c.fx;
      b.fy = -c.fy;
      s.vision.forEach((v) => v.fill(0));
      updateFog(s);
      const diff: string[] = [];
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const p0 = s.vision[0]![y * W + x] === VISIBLE;
          const p1 = s.vision[1]![(H - 1 - y) * W + (W - 1 - x)] === VISIBLE;
          if (p0 !== p1) diff.push(`${x},${y}`);
        }
      expect(diff, `case ${ci}`).toEqual([]);
    }
  });
});
