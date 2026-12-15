import { BUILDINGS } from './config';
import { nextRandom, randomInt } from './rng';
import type { GameMap, GameState, Vec } from './types';

export const MAP_W = 96;
export const MAP_H = 64;

/** Mirror a point through the map center (point symmetry for 2 players). */
export function mirror(map: { width: number; height: number }, p: Vec): Vec {
  return { x: map.width - p.x, y: map.height - p.y };
}

/**
 * Generate a point-symmetric 2-player map from a seed. Same seed → same map.
 * Rocks are placed as random blobs on one half and mirrored. HQ areas and
 * capture points are kept clear, and the map is regenerated until every
 * point and both HQs are connected.
 */
export function generateMap(seed: number, width = MAP_W, height = MAP_H): GameMap {
  const hq = BUILDINGS.hq;
  const start0: Vec = { x: 4, y: Math.floor(height / 2) - 1 };
  const start1: Vec = { x: width - start0.x - hq.w, y: height - start0.y - hq.h };
  // Points sit on tile corners (whole numbers) so a 2x2 outpost can stand on
  // the center; positions scale with the map so tests can use smaller maps.
  const at = (fx: number, fy: number): Vec => ({ x: Math.round(width * fx), y: Math.round(height * fy) });
  const leftPoints: Vec[] = [at(0.19, 0.19), at(0.21, 0.81), at(0.36, 0.34), at(0.33, 0.66)];
  const points: Vec[] = [
    ...leftPoints,
    { x: Math.round(width / 2), y: Math.round(height / 2) },
    ...leftPoints.map((p) => mirror({ width, height }, p)),
  ];

  const clearZones: { x: number; y: number; r: number }[] = [
    { x: start0.x + hq.w / 2, y: start0.y + hq.h / 2, r: 6 },
    { x: start1.x + hq.w / 2, y: start1.y + hq.h / 2, r: 6 },
    ...points.map((p) => ({ x: p.x, y: p.y, r: 3.5 })),
  ];

  for (let attempt = 0; attempt < 50; attempt++) {
    const rng = { rngState: (seed * 7919 + attempt * 104729) | 0 };
    const terrain = new Uint8Array(width * height);
    const blobs = Math.round((16 * width * height) / (64 * 44));
    for (let b = 0; b < blobs; b++) {
      let cx = randomInt(rng, Math.ceil(width / 2));
      let cy = randomInt(rng, height);
      const len = 5 + randomInt(rng, 14);
      for (let i = 0; i < len; i++) {
        const r = nextRandom(rng) < 0.35 ? 1 : 0;
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            const x = cx + dx;
            const y = cy + dy;
            if (x < 0 || y < 0 || x >= width || y >= height) continue;
            terrain[y * width + x] = 1;
          }
        const dir = randomInt(rng, 4);
        if (dir === 0) cx++;
        else if (dir === 1) cx--;
        else if (dir === 2) cy++;
        else cy--;
      }
    }
    // Mirror the left half onto the right half (tile (x,y) ↔ (W-1-x, H-1-y)).
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        if (x < width / 2) continue;
        terrain[y * width + x] = terrain[(height - 1 - y) * width + (width - 1 - x)]!;
      }
    // Clear zones.
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        for (const z of clearZones) {
          const dx = px - z.x;
          const dy = py - z.y;
          if (dx * dx + dy * dy <= z.r * z.r) terrain[y * width + x] = 0;
        }
      }
    const map: GameMap = { width, height, terrain, starts: [start0, start1], points };
    if (isConnected(map)) return map;
  }
  // Fallback: open field.
  return { width, height, terrain: new Uint8Array(width * height), starts: [start0, start1], points };
}

function isConnected(map: GameMap): boolean {
  const { width, height, terrain } = map;
  const seen = new Uint8Array(width * height);
  const sx = map.starts[0]!.x + 1;
  const sy = map.starts[0]!.y + 4; // a tile just below HQ 0
  const queue: number[] = [sy * width + sx];
  seen[sy * width + sx] = 1;
  while (queue.length) {
    const i = queue.pop()!;
    const x = i % width;
    const y = (i - x) / width;
    const nbrs = [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ] as const;
    for (const [nx, ny] of nbrs) {
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const j = ny * width + nx;
      if (seen[j] || terrain[j]) continue;
      seen[j] = 1;
      queue.push(j);
    }
  }
  const targets: Vec[] = [
    ...map.points,
    { x: map.starts[1]!.x + 1.5, y: map.starts[1]!.y - 0.5 },
  ];
  return targets.every((p) => seen[Math.floor(p.y) * width + Math.floor(p.x)] === 1);
}

export function inBounds(map: GameMap, tx: number, ty: number): boolean {
  return tx >= 0 && ty >= 0 && tx < map.width && ty < map.height;
}

/** Tile is passable for units: ground and no building. */
export function tileWalkable(state: GameState, tx: number, ty: number): boolean {
  if (!inBounds(state.map, tx, ty)) return false;
  const i = ty * state.map.width + tx;
  return state.map.terrain[i] === 0 && state.occupancy[i] === 0;
}

export function pointWalkable(state: GameState, x: number, y: number): boolean {
  return tileWalkable(state, Math.floor(x), Math.floor(y));
}

/** A unit of the given radius standing at (x,y) does not overlap blocked tiles. */
export function bodyFits(state: GameState, x: number, y: number, r: number): boolean {
  return (
    pointWalkable(state, x - r, y - r) &&
    pointWalkable(state, x + r, y - r) &&
    pointWalkable(state, x - r, y + r) &&
    pointWalkable(state, x + r, y + r)
  );
}

/**
 * Movement rule: a body may move to (x1,y1) if it fits there, or — when it is
 * already overlapping something (e.g. a building was placed next to it) — if
 * the new center is on a walkable tile. The second case lets stuck units escape.
 */
export function canOccupy(state: GameState, x0: number, y0: number, x1: number, y1: number, r: number): boolean {
  if (bodyFits(state, x1, y1, r)) return true;
  return !bodyFits(state, x0, y0, r) && pointWalkable(state, x1, y1);
}

/** Center of the nearest tile where a body of radius r (< 0.5) fits. */
export function nearestFreeSpot(state: GameState, x: number, y: number): Vec | null {
  const p = nearestWalkable(state, x, y);
  if (!p) return null;
  return { x: Math.floor(p.x) + 0.5, y: Math.floor(p.y) + 0.5 };
}

/** Walkable tiles reachable from (tx,ty), counting up to `cap` (4-neighbour flood fill). */
function openArea(state: GameState, tx: number, ty: number, cap: number): number {
  const w = state.map.width;
  const seen = new Set<number>([ty * w + tx]);
  const stack = [ty * w + tx];
  while (stack.length && seen.size < cap) {
    const i = stack.pop()!;
    const x = i % w;
    const y = (i - x) / w;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
      const j = ny * w + nx;
      if (seen.has(j) || !tileWalkable(state, nx, ny)) continue;
      seen.add(j);
      stack.push(j);
    }
  }
  return seen.size;
}

/** Enough room that a spot is not a sealed pocket (e.g. between a new building and rock). */
export const OPEN_AREA = 16;

/**
 * Center of the nearest free tile that is not in a sealed pocket: units placed
 * there can walk away. Falls back to nearestFreeSpot when the whole map is cramped.
 */
export function nearestOpenSpot(state: GameState, x: number, y: number): Vec | null {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const maxR = Math.max(state.map.width, state.map.height);
  for (let r = 0; r < maxR; r++) {
    const ring: { tx: number; ty: number; d: number }[] = [];
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const tx = cx + dx;
        const ty = cy + dy;
        if (!tileWalkable(state, tx, ty)) continue;
        ring.push({ tx, ty, d: (tx + 0.5 - x) * (tx + 0.5 - x) + (ty + 0.5 - y) * (ty + 0.5 - y) });
      }
    ring.sort((a, b) => a.d - b.d || a.ty - b.ty || a.tx - b.tx);
    for (const c of ring) if (openArea(state, c.tx, c.ty, OPEN_AREA) >= OPEN_AREA) return { x: c.tx + 0.5, y: c.ty + 0.5 };
  }
  return nearestFreeSpot(state, x, y);
}

/** Nearest walkable tile center to (x,y), searching outward in rings. */
export function nearestWalkable(state: GameState, x: number, y: number): Vec | null {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  if (tileWalkable(state, cx, cy)) return { x, y };
  const maxR = Math.max(state.map.width, state.map.height);
  for (let r = 1; r < maxR; r++) {
    let best: Vec | null = null;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const tx = cx + dx;
        const ty = cy + dy;
        if (!tileWalkable(state, tx, ty)) continue;
        const px = tx + 0.5;
        const py = ty + 0.5;
        const d = (px - x) * (px - x) + (py - y) * (py - y);
        if (d < bestD) {
          bestD = d;
          best = { x: px, y: py };
        }
      }
    if (best) return best;
  }
  return null;
}
