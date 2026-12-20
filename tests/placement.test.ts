import { describe, expect, it } from 'vitest';
import { findSpot } from '../src/bots/placement';
import { LAB_CONTENT } from '../src/content/lab';
import { placeProp } from '../src/sim/effects';
import { createGame, observe, type GameMap } from '../src/sim/index';

// Where the scripted bots (and the MCP bridge) put a building (#73): a tie between equally good
// spots must not favour one seat, and obstacles are not free ground.

function openGame(W = 30, H = 30) {
  const map: GameMap = { width: W, height: H, terrain: new Uint8Array(W * H), starts: [{ x: 3, y: 3 }, { x: W - 3, y: H - 3 }], points: [] };
  const s = createGame({ seed: 1, map, content: { ...LAB_CONTENT, startUnits: [] }, heroes: false });
  s.units = [];
  s.buildings = [];
  s.occupancy.fill(0);
  s.vision.forEach((v) => v.fill(2));
  return s;
}

describe('building placement', () => {
  it('equally good spots: both seats pick mirror images of each other', () => {
    const s = openGame();
    const W = s.map.width;
    const H = s.map.height;
    // A 2x2 building aimed at a tile centre: four spots are exactly as close (a tie).
    for (const [type, ax, ay] of [['tower', 10.5, 9.5], ['barracks', 8.5, 12.5], ['collector', 14.5, 7.5]] as const) {
      const def = LAB_CONTENT.buildings[type]!;
      const a = findSpot(observe(s, 0), type, { x: ax, y: ay }, 6, { x: ax, y: ay })!;
      const b = findSpot(observe(s, 1), type, { x: W - ax, y: H - ay }, 6, { x: W - ax, y: H - ay })!;
      expect(a, type).not.toBeNull();
      expect(b, type).toEqual({ tx: W - a.tx - def.w, ty: H - a.ty - def.h });
    }
  });

  it('does not pick a spot covered by an obstacle', () => {
    const s = openGame();
    const free = findSpot(observe(s, 0), 'tower', { x: 10, y: 10 }, 6, { x: 10, y: 10 })!;
    expect(free).toEqual({ tx: 9, ty: 9 });
    expect(placeProp(s, 'crate', 10, 10)).not.toBeNull();
    const spot = findSpot(observe(s, 0), 'tower', { x: 10, y: 10 }, 6, { x: 10, y: 10 })!;
    const covers = (p: { tx: number; ty: number }) => p.tx <= 10 && p.tx + 2 > 10 && p.ty <= 10 && p.ty + 2 > 10;
    expect(covers(spot)).toBe(false);
  });
});
