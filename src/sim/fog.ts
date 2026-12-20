import { unitDef, buildingDef } from './defs';

import { buildingCenter, cosDeg, segmentHitsBox } from './geometry';
import type { Building, GameState, PlayerId, Unit } from './types';
import { allied } from './teams';

export const UNEXPLORED = 0;
export const EXPLORED = 1;
export const VISIBLE = 2;

function reveal(vis: Uint8Array, width: number, height: number, cx: number, cy: number, r: number): void {
  const r2 = r * r;
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(width - 1, Math.floor(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(height - 1, Math.floor(cy + r));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r2) vis[y * width + x] = VISIBLE;
    }
}

/**
 * A unit that sees in a cone (content `cone`): tiles within `near` all round, and tiles in the
 * wedge ahead out to `range`; rock in between blocks the view (the rock tile itself is seen).
 */
function revealCone(state: GameState, vis: Uint8Array, u: Unit, cone: { angle: number; range: number; near: number }): void {
  const { width, height, terrain } = state.map;
  const r = Math.max(cone.range, cone.near);
  const cosHalf = cosDeg(cone.angle / 2);
  const x0 = Math.max(0, Math.floor(u.x - r));
  const x1 = Math.min(width - 1, Math.floor(u.x + r));
  const y0 = Math.max(0, Math.floor(u.y - r));
  const y1 = Math.min(height - 1, Math.floor(u.y + r));
  // Rock that could stand in the way: every rock tile in reach, except any the unit stands on
  // (edges included, so a unit on a tile line skips both sides, the same for either seat).
  const rocks: number[] = [];
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++)
      if (terrain[y * width + x] !== 0 && !(u.x >= x && u.x <= x + 1 && u.y >= y && u.y <= y + 1)) rocks.push(x, y);
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const cx = x + 0.5;
      const cy = y + 0.5;
      const dx = cx - u.x;
      const dy = cy - u.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const near = d <= cone.near;
      if (!near && (d > cone.range || dx * u.fx + dy * u.fy < d * cosHalf)) continue;
      // Line of sight: the exact line to the tile's centre against each rock tile (shrunk a hair,
      // so a line grazing a corner passes for both seats alike); the tile itself is seen.
      const minX = Math.min(u.x, cx);
      const maxX = Math.max(u.x, cx);
      const minY = Math.min(u.y, cy);
      const maxY = Math.max(u.y, cy);
      let clear = true;
      for (let i = 0; i < rocks.length && clear; i += 2) {
        const rx = rocks[i]!;
        const ry = rocks[i + 1]!;
        if ((rx === x && ry === y) || rx + 1 < minX || rx > maxX || ry + 1 < minY || ry > maxY) continue;
        if (segmentHitsBox(u.x, u.y, cx, cy, rx + EPS, ry + EPS, rx + 1 - EPS, ry + 1 - EPS)) clear = false;
      }
      if (clear) vis[y * width + x] = VISIBLE;
    }
}

const EPS = 1e-7;

/** Teammates see what each other sees (and have explored what each other explored). */
function shareTeamVision(state: GameState): void {
  const teams = new Map<number, number[]>();
  for (const p of state.players) teams.set(p.team, [...(teams.get(p.team) ?? []), p.id]);
  for (const ids of teams.values()) {
    if (ids.length < 2) continue;
    const all = ids.map((id) => state.vision[id]!);
    const first = all[0]!;
    for (let i = 0; i < first.length; i++) {
      let v = 0;
      for (const vis of all) if (vis[i]! > v) v = vis[i]!;
      for (const vis of all) vis[i] = v;
    }
  }
}

/** Recompute every player's vision and update their memory of enemy buildings. */
export function updateFog(state: GameState): void {
  const { width, height } = state.map;
  for (const p of state.players) {
    const vis = state.vision[p.id]!;
    for (let i = 0; i < vis.length; i++) if (vis[i] === VISIBLE) vis[i] = EXPLORED;
  }
  for (const u of state.units) {
    if (u.hp <= 0) continue;
    const cone = unitDef(state, u.type).cone;
    if (cone) revealCone(state, state.vision[u.owner]!, u, cone);
    else reveal(state.vision[u.owner]!, width, height, u.x, u.y, unitDef(state, u.type).sight);
  }
  for (const b of state.buildings) {
    if (b.hp <= 0) continue;
    const c = buildingCenter(b);
    reveal(state.vision[b.owner]!, width, height, c.x, c.y, buildingDef(state, b.type).sight + Math.max(b.w, b.h) / 2);
  }
  shareTeamVision(state);
  // Building memory: remember what is seen, forget what is seen to be gone.
  for (const p of state.players) {
    const mem = state.memory[p.id]!;
    for (const b of state.buildings) {
      if (allied(state, b.owner, p.id) || b.hp <= 0) continue;
      if (buildingVisibleTo(state, b, p.id)) {
        mem.set(b.id, { id: b.id, type: b.type, owner: b.owner, tx: b.tx, ty: b.ty, w: b.w, h: b.h });
      }
    }
    for (const [id, m] of mem) {
      const alive = state.buildings.some((b) => b.id === id && b.hp > 0);
      if (!alive && rectVisible(state, p.id, m.tx, m.ty, m.w, m.h)) mem.delete(id);
    }
  }
}

function rectVisible(state: GameState, pid: PlayerId, tx: number, ty: number, w: number, h: number): boolean {
  const vis = state.vision[pid]!;
  const width = state.map.width;
  for (let y = ty; y < ty + h; y++)
    for (let x = tx; x < tx + w; x++) if (vis[y * width + x] === VISIBLE) return true;
  return false;
}

export function buildingVisibleTo(state: GameState, b: Building, pid: PlayerId): boolean {
  if (allied(state, b.owner, pid)) return true;
  return rectVisible(state, pid, b.tx, b.ty, b.w, b.h);
}

export function pointVisibleTo(state: GameState, x: number, y: number, pid: PlayerId): boolean {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= state.map.width || ty >= state.map.height) return false;
  return state.vision[pid]![ty * state.map.width + tx] === VISIBLE;
}

export function unitVisibleTo(state: GameState, u: { owner: PlayerId; x: number; y: number; type?: string; burrowed?: boolean }, pid: PlayerId): boolean {
  if (allied(state, u.owner, pid)) return true;
  if (!pointVisibleTo(state, u.x, u.y, pid)) return false;
  if (!u.burrowed) return true;
  // Buried: only someone on that side standing close by notices it.
  const spot = (u.type ? state.content.units[u.type]?.creature?.spot : undefined) ?? 3;
  return state.units.some((a) => a.hp > 0 && allied(state, a.owner, pid) && (a.x - u.x) * (a.x - u.x) + (a.y - u.y) * (a.y - u.y) <= spot * spot);
}
