import type { Content } from '../content/types';
import { unitDef, buildingDef } from './defs';

import { tileWalkable } from './map';
import type { Building, GameState, Unit, Vec } from './types';

export function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Distance from a point to a building's rectangle (0 if inside). */
export function distToRect(x: number, y: number, b: { tx: number; ty: number; w: number; h: number }): number {
  const cx = Math.max(b.tx, Math.min(x, b.tx + b.w));
  const cy = Math.max(b.ty, Math.min(y, b.ty + b.h));
  return dist(x, y, cx, cy);
}

export function buildingCenter(b: { tx: number; ty: number; w: number; h: number }): Vec {
  return { x: b.tx + b.w / 2, y: b.ty + b.h / 2 };
}

/** Edge-to-edge distance from a unit to a target unit or building. */
export function edgeDistance(u: Unit, target: Unit | Building): number {
  if ('tx' in target) return distToRect(u.x, u.y, target) - u.radius;
  return dist(u.x, u.y, target.x, target.y) - u.radius - target.radius;
}

/**
 * Can a square body of half-size r travel in a straight line from a to b
 * without touching a blocked tile? Exact swept test (segment vs each blocked
 * tile grown by r), consistent with bodyFits: touching counts as blocked.
 */
const EPS = 1e-7;

export function lineWalkable(state: GameState, ax: number, ay: number, bx: number, by: number, r: number): boolean {
  const x0 = Math.floor(Math.min(ax, bx) - r);
  const x1 = Math.floor(Math.max(ax, bx) + r);
  const y0 = Math.floor(Math.min(ay, by) - r);
  const y1 = Math.floor(Math.max(ay, by) + r);
  for (let ty = y0; ty <= y1; ty++)
    for (let tx = x0; tx <= x1; tx++) {
      if (tileWalkable(state, tx, ty)) continue;
      // Grazing a corner exactly does not count (EPS): otherwise float rounding
      // decides, and mirrored units (different absolute coordinates) disagree.
      if (segmentHitsBox(ax, ay, bx, by, tx - r + EPS, ty - r + EPS, tx + 1 + r - EPS, ty + 1 + r - EPS)) return false;
    }
  return true;
}

/** Slab test: does segment a→b intersect the closed box [minX,maxX]×[minY,maxY]? */
export function segmentHitsBox(
  ax: number, ay: number, bx: number, by: number,
  minX: number, minY: number, maxX: number, maxY: number,
): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  if (Math.abs(dx) < 1e-12) {
    if (ax < minX || ax > maxX) return false;
  } else {
    let ta = (minX - ax) / dx;
    let tb = (maxX - ax) / dx;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  if (Math.abs(dy) < 1e-12) {
    if (ay < minY || ay > maxY) return false;
  } else {
    let ta = (minY - ay) / dy;
    let tb = (maxY - ay) / dy;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return true;
}

export function buildingSight(state: { content: Content }, b: Building): number {
  return buildingDef(state, b.type).sight;
}

const PI = 3.141592653589793;

/** cos of an angle in degrees, from a polynomial (Math.cos is not the same on every machine). */
export function cosDeg(deg: number): number {
  let a = deg % 360;
  if (a < 0) a += 360;
  if (a > 180) a = 360 - a;
  let sign = 1;
  if (a > 90) {
    a = 180 - a;
    sign = -1;
  }
  const x = (a * PI) / 180;
  const x2 = x * x;
  // Taylor series to x^14: error below 1e-11 on [0, pi/2].
  let term = 1;
  let sum = 1;
  for (let k = 1; k <= 7; k++) {
    term = (-term * x2) / ((2 * k - 1) * (2 * k));
    sum += term;
  }
  return sign * sum;
}
