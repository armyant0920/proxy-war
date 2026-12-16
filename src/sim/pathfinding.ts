import { lineWalkable } from './geometry';
import { bodyFits, nearestTile, nearestWalkable, tileWalkable } from './map';
import type { GameState, Vec } from './types';

const SQRT2 = Math.SQRT2;
const DIRS: readonly [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
];
/** The same directions as seen from the other side of a point-symmetric map. */
const DIRS_MIRRORED: readonly [number, number, number][] = DIRS.map(([dx, dy, c]) => [-dx, -dy, c]);

type Node = { i: number; f: number; h: number; dev: number };

/**
 * Min-heap keyed by (f, h, dev, index). `dev` (distance from the straight
 * start-goal line) breaks the many exact ties of a grid in favour of the
 * straightest path. Unlike the tile index it does not depend on which way the
 * map is oriented, so two mirrored units get mirrored paths (fair sides).
 */
class Heap {
  private items: Node[] = [];
  /** Last resort tie-break by tile index; reversed for the mirrored side. */
  constructor(private readonly flip: boolean) {}
  get size(): number {
    return this.items.length;
  }
  private less(a: Node, b: Node): boolean {
    if (a.f !== b.f) return a.f < b.f;
    if (a.h !== b.h) return a.h < b.h;
    if (a.dev !== b.dev) return a.dev < b.dev;
    return this.flip ? a.i > b.i : a.i < b.i;
  }
  push(item: Node): void {
    const a = this.items;
    a.push(item);
    let k = a.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (!this.less(a[k]!, a[p]!)) break;
      [a[k], a[p]] = [a[p]!, a[k]!];
      k = p;
    }
  }
  pop(): Node {
    const a = this.items;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < a.length && this.less(a[l]!, a[m]!)) m = l;
        if (r < a.length && this.less(a[r]!, a[m]!)) m = r;
        if (m === k) break;
        [a[k], a[m]] = [a[m]!, a[k]!];
        k = m;
      }
    }
    return top;
  }
}

function octile(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return dx + dy + (SQRT2 - 2) * Math.min(dx, dy);
}

/**
 * A* over the tile grid, 8 directions without corner cutting. Returns a list
 * of waypoints (world coordinates) ending at the goal, smoothed by
 * line-of-sight, or null when unreachable. If the goal tile is blocked, the
 * nearest walkable tile is used instead.
 */
export function findPath(state: GameState, from: Vec, to: Vec, radius: number, mirrored = false): Vec[] | null {
  const { width, height } = state.map;
  let goal = nearestWalkable(state, to.x, to.y);
  if (!goal) return null;
  // A goal hugging an obstacle may be on a walkable tile yet too tight for the
  // body; use that tile's center instead, which always fits (radius < 0.5).
  if (!bodyFits(state, goal.x, goal.y, radius)) goal = { x: Math.floor(goal.x) + 0.5, y: Math.floor(goal.y) + 0.5 };
  if (lineWalkable(state, from.x, from.y, goal.x, goal.y, radius)) return [goal];

  // Start and goal tiles: the tile under the position, or for a position on a
  // tile edge the touching tile nearest the map center (mirror-consistent).
  const st = nearestTile(state, from.x, from.y, () => true)!;
  const gt = nearestTile(state, goal.x, goal.y, (x, y) => tileWalkable(state, x, y))!;
  const sx = st.tx;
  const sy = st.ty;
  const gx = gt.tx;
  const gy = gt.ty;
  const n = width * height;
  const g = new Float64Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const start = sy * width + sx;
  const goalI = gy * width + gx;
  g[start] = 0;
  // `mirrored` (the second player) resolves the remaining exact ties the way
  // the first player would on the rotated map, so both sides path alike.
  const open = new Heap(mirrored);
  const dirs = mirrored ? DIRS_MIRRORED : DIRS;
  // Twice the area of the triangle (start, goal, tile): proportional to its distance from the line.
  const dev = (x: number, y: number) => Math.abs((x - sx) * (gy - sy) - (y - sy) * (gx - sx));
  open.push({ i: start, f: octile(sx, sy, gx, gy), h: octile(sx, sy, gx, gy), dev: 0 });

  let found = false;
  while (open.size) {
    const { i } = open.pop();
    if (closed[i]) continue;
    closed[i] = 1;
    if (i === goalI) {
      found = true;
      break;
    }
    const x = i % width;
    const y = (i - x) / width;
    for (const [dx, dy, cost] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (!tileWalkable(state, nx, ny)) continue;
      if (dx !== 0 && dy !== 0 && (!tileWalkable(state, x + dx, y) || !tileWalkable(state, x, y + dy))) continue;
      const j = ny * width + nx;
      if (closed[j]) continue;
      const ng = g[i]! + cost;
      if (ng < g[j]!) {
        g[j] = ng;
        came[j] = i;
        const h = octile(nx, ny, gx, gy);
        open.push({ i: j, f: ng + h, h, dev: dev(nx, ny) });
      }
    }
  }
  if (!found) return null;

  const tiles: Vec[] = [];
  for (let i = goalI; i !== start && i !== -1; i = came[i]!) {
    const x = i % width;
    tiles.push({ x: x + 0.5, y: (i - x) / width + 0.5 });
  }
  tiles.reverse();
  if (tiles.length) tiles[tiles.length - 1] = goal;
  else tiles.push(goal);
  return smooth(state, from, tiles, radius);
}

/** Drop waypoints that can be skipped with a straight walkable line. */
function smooth(state: GameState, from: Vec, pts: Vec[], radius: number): Vec[] {
  const out: Vec[] = [];
  let cur = from;
  let i = 0;
  // A unit is rarely at its tile's center (crowds push it around). If it cannot
  // reach the first waypoint in a straight line, step to its own tile center
  // first: from there every A* step is clear.
  if (pts.length && !lineWalkable(state, from.x, from.y, pts[0]!.x, pts[0]!.y, radius)) {
    cur = { x: Math.floor(from.x) + 0.5, y: Math.floor(from.y) + 0.5 };
    out.push(cur);
  }
  while (i < pts.length) {
    let j = pts.length - 1;
    while (j > i && !lineWalkable(state, cur.x, cur.y, pts[j]!.x, pts[j]!.y, radius)) j--;
    out.push(pts[j]!);
    cur = pts[j]!;
    i = j + 1;
  }
  return out;
}
