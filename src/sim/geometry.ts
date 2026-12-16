import { BUILDINGS, UNITS } from './config';
import { bodyFits } from './map';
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
  const ur = UNITS[u.type].radius;
  if ('tx' in target) return distToRect(u.x, u.y, target) - ur;
  return dist(u.x, u.y, target.x, target.y) - ur - UNITS[target.type].radius;
}

/** Can a body of radius r travel in a straight line from a to b? */
export function lineWalkable(state: GameState, ax: number, ay: number, bx: number, by: number, r: number): boolean {
  const d = dist(ax, ay, bx, by);
  const steps = Math.max(1, Math.ceil(d / 0.25));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!bodyFits(state, ax + (bx - ax) * t, ay + (by - ay) * t, r)) return false;
  }
  return true;
}

export function buildingSight(b: Building): number {
  return BUILDINGS[b.type].sight;
}
