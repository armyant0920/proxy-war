import type { ObsBuilding, Observation, ObsUnit } from '../sim/index';
import {
  unitDef,
} from '../sim/index';

export const PLAYER_COLORS = ['#4da3ff', '#ff6b57', '#ffd34d', '#7cdb6b'];
export const PLAYER_NAMES = ['藍軍', '紅軍', '黃軍', '綠軍'];
export const NEUTRAL_COLOR = '#b9b9b9';
export const SELECT_COLOR = '#8dff7a';

/** Colours by seat for the screen showing now (a squad mission: four friends and the creatures). */
let palette: string[] = PLAYER_COLORS;
export function setPalette(colors: string[] | null): void {
  palette = colors ?? PLAYER_COLORS;
}
/** A squad mission's seats 0–3 (friends: blues and greens) and 4 (the creatures). */
export const SQUAD_COLORS = ['#4da3ff', '#45d1c4', '#8fd66b', '#b9a6ff', '#e0503a'];

export function playerColor(pid: number | null): string {
  return pid === null ? NEUTRAL_COLOR : palette[pid % palette.length]!;
}

/** Screen-space camera over world tiles. */
export class Camera {
  x = 0; // world coords at the screen's top-left
  y = 0;
  zoom = 26; // pixels per tile
  viewW = 800; // CSS pixels
  viewH = 600;
  /**
   * Ground squash for a tilted camera (art test): 1 = straight down as always; sin(elevation)
   * when tilted. Only the y axis of the ground changes, so picking on the ground stays exact.
   */
  tilt = 1;
  static readonly MIN_ZOOM = 8;
  static readonly MAX_ZOOM = 48;

  toScreen(wx: number, wy: number): { x: number; y: number } {
    return { x: (wx - this.x) * this.zoom, y: (wy - this.y) * this.zoom * this.tilt };
  }
  toWorld(sx: number, sy: number): { x: number; y: number } {
    return { x: sx / this.zoom + this.x, y: sy / (this.zoom * this.tilt) + this.y };
  }
  centerOn(wx: number, wy: number): void {
    this.x = wx - this.viewW / this.zoom / 2;
    this.y = wy - this.viewH / (this.zoom * this.tilt) / 2;
  }
  zoomAt(sx: number, sy: number, factor: number): void {
    const before = this.toWorld(sx, sy);
    this.zoom = Math.max(Camera.MIN_ZOOM, Math.min(Camera.MAX_ZOOM, this.zoom * factor));
    this.x = before.x - sx / this.zoom;
    this.y = before.y - sy / (this.zoom * this.tilt);
  }
  /** World units per screen pixel down the screen. */
  get perPxY(): number {
    return 1 / (this.zoom * this.tilt);
  }
  clamp(mapW: number, mapH: number): void {
    const margin = 4;
    const w = this.viewW / this.zoom;
    const h = this.viewH / (this.zoom * this.tilt);
    this.x = Math.max(-margin, Math.min(mapW + margin - w, this.x));
    this.y = Math.max(-margin, Math.min(mapH + margin - h, this.y));
    if (w > mapW + margin * 2) this.x = (mapW - w) / 2;
    if (h > mapH + margin * 2) this.y = (mapH - h) / 2;
  }
}

/** Find the visible entity under a world point (units first). */
export function pickEntity(
  obs: Observation,
  wx: number,
  wy: number,
): { unit?: ObsUnit; building?: ObsBuilding } {
  let best: ObsUnit | undefined;
  let bestD = Infinity;
  for (const u of obs.units) {
    const r = unitDef(obs, u.type).radius + 0.25;
    const d = Math.hypot(u.x - wx, u.y - wy);
    if (d <= r && d < bestD) {
      best = u;
      bestD = d;
    }
  }
  if (best) return { unit: best };
  for (const b of obs.buildings) {
    if (!b.visible) continue;
    if (wx >= b.tx && wx < b.tx + b.w && wy >= b.ty && wy < b.ty + b.h) return { building: b };
  }
  return {};
}
