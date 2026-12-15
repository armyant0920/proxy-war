import { BUILDINGS, UNITS } from './config';
import { buildingCenter } from './geometry';
import type { Building, GameState, PlayerId } from './types';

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

/** Recompute every player's vision and update their memory of enemy buildings. */
export function updateFog(state: GameState): void {
  const { width, height } = state.map;
  for (const p of state.players) {
    const vis = state.vision[p.id]!;
    for (let i = 0; i < vis.length; i++) if (vis[i] === VISIBLE) vis[i] = EXPLORED;
  }
  for (const u of state.units) {
    if (u.hp <= 0) continue;
    reveal(state.vision[u.owner]!, width, height, u.x, u.y, UNITS[u.type].sight);
  }
  for (const b of state.buildings) {
    if (b.hp <= 0) continue;
    const c = buildingCenter(b);
    reveal(state.vision[b.owner]!, width, height, c.x, c.y, BUILDINGS[b.type].sight + Math.max(b.w, b.h) / 2);
  }
  // Building memory: remember what is seen, forget what is seen to be gone.
  for (const p of state.players) {
    const mem = state.memory[p.id]!;
    for (const b of state.buildings) {
      if (b.owner === p.id || b.hp <= 0) continue;
      if (buildingVisibleTo(state, b, p.id)) {
        mem.set(b.id, { id: b.id, type: b.type, owner: b.owner, tx: b.tx, ty: b.ty, w: b.w, h: b.h });
      }
    }
    for (const [id, m] of mem) {
      const alive = state.buildings.some((b) => b.id === id && b.hp > 0);
      // A lost outpost is public anyway (its point turns neutral), so forget it at once.
      if (!alive && (BUILDINGS[m.type].outpost || rectVisible(state, p.id, m.tx, m.ty, m.w, m.h))) mem.delete(id);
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
  if (b.owner === pid) return true;
  return rectVisible(state, pid, b.tx, b.ty, b.w, b.h);
}

export function pointVisibleTo(state: GameState, x: number, y: number, pid: PlayerId): boolean {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  if (tx < 0 || ty < 0 || tx >= state.map.width || ty >= state.map.height) return false;
  return state.vision[pid]![ty * state.map.width + tx] === VISIBLE;
}

export function unitVisibleTo(state: GameState, u: { owner: PlayerId; x: number; y: number }, pid: PlayerId): boolean {
  return u.owner === pid || pointVisibleTo(state, u.x, u.y, pid);
}
