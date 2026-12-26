// Two looks a skill can ask for in content (`look`): a beam (a heavy shot drawn as a laser along the whole line it
// flies, as wide as what it hits) and a flame (a cone that is a rolling jet of fire, not a flash of pellets).
// Drawn on the flat canvas, so they are there with or without a 3D surface.
import type { Observation } from '../sim/index';
import type { Camera } from './view';

const TAU = Math.PI * 2;

/** `#rrggbb` with an opacity. */
export function tint(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** How far a shot from (x, y) along (dx, dy) can fly before rock or a building, up to `max` tiles. */
export function reach(obs: Observation, x: number, y: number, dx: number, dy: number, max: number): number {
  const { width, height, terrain } = obs.map;
  for (let d = 0.5; d < max; d += 0.25) {
    const tx = Math.floor(x + dx * d), ty = Math.floor(y + dy * d);
    if (tx < 0 || ty < 0 || tx >= width || ty >= height || terrain[ty * width + tx] !== 0) return d;
    for (const b of obs.buildings) if (tx >= b.tx && tx < b.tx + b.w && ty >= b.ty && ty < b.ty + b.h) return d;
  }
  return max;
}

/** The width (tiles) a skill's first projectile hits with. */
export function shotWidth(obs: Observation, skill: string | undefined): number {
  const e = (skill ? obs.content?.skills[skill]?.effects ?? [] : []).find((x) => x.do === 'projectile');
  return e && e.do === 'projectile' && typeof e.width === 'number' ? e.width : 0;
}

/** A shot drawn as a beam: the skill says so (`look`), or its projectile is a wide one. */
export function beamShot(obs: Observation, skill: string | undefined): boolean {
  if (!skill) return false;
  return obs.content?.skills[skill]?.look === 'beam' || shotWidth(obs, skill) >= 0.3;
}

export const BEAM_COLOR = '#7fe9ff';
/** How long a beam stays (ms): full for a moment, then it thins and fades. */
export const BEAM_MS = 460;
/** How long one burst of a flame rolls on (ms); bursts overlap into a steady jet. */
export const FLAME_MS = 480;

export interface BeamLook {
  x: number; y: number; dx: number; dy: number; len: number; width: number; color?: string; seed: number;
  /** Pixels up from the ground it is drawn at (the height of the gun, where bodies stand in 3D). */
  lift?: number;
}

/** A beam `a` (0..1) of the way through its life. */
export function drawBeam(ctx: CanvasRenderingContext2D, cam: Camera, f: BeamLook, a: number, now: number): void {
  const z = cam.zoom, k = 1 - a;
  const p0 = cam.toScreen(f.x, f.y), p1 = cam.toScreen(f.x + f.dx * f.len, f.y + f.dy * f.len);
  p0.y -= f.lift ?? 0; p1.y -= f.lift ?? 0;
  const L = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
  const ux = (p1.x - p0.x) / L, uy = (p1.y - p0.y) / L;
  const col = f.color ?? BEAM_COLOR;
  // As wide as what it hits for the first quarter of its life, then thinning; a fast flicker all along.
  const w = Math.max(4, f.width * z) * (a < 0.25 ? 1 : 0.2 + 0.8 * (k / 0.75)) * (1 + 0.1 * Math.sin(now / 16 + f.seed));
  const line = (width: number, style: string): void => {
    ctx.strokeStyle = style; ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
  };
  ctx.save();
  ctx.lineCap = 'round';
  // (Its own colour laid over the ground, not added to it: on pale ground an added glow is just white.)
  line(w * 2.6, tint(col, 0.16 * k));
  line(w * 1.6, tint(col, 0.34 * k));
  line(w, tint(col, 0.9 * Math.min(1, k * 1.6)));
  line(Math.max(1.5, w * 0.38), `rgba(255,255,255,${Math.min(1, k * 1.5)})`);
  // Rings running out along it.
  ctx.strokeStyle = `rgba(255,255,255,${0.55 * k})`;
  ctx.lineWidth = Math.max(1, z * 0.04);
  for (let i = 0; i < 6; i++) {
    const t = (i / 6 + a * 0.7) % 1;
    const cx = p0.x + ux * L * t, cy = p0.y + uy * L * t, h = w * (0.9 + 0.5 * a);
    ctx.beginPath(); ctx.moveTo(cx - uy * h, cy + ux * h); ctx.lineTo(cx + uy * h, cy - ux * h); ctx.stroke();
  }
  // Where it leaves the gun and where it ends: a flare each.
  for (const [p, r] of [[p0, w * 1.5 * k], [p1, w * (0.9 + 1.8 * a)]] as const) {
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, Math.max(2, r));
    g.addColorStop(0, `rgba(255,255,255,${0.9 * k})`);
    g.addColorStop(0.5, tint(col, 0.6 * k));
    g.addColorStop(1, tint(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2, r), 0, TAU); ctx.fill();
  }
  ctx.restore();
}

/** 0..1 from a whole number, the same every time. */
function rnd(n: number): number {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
}

export interface FlameLook { x: number; y: number; dx: number; dy: number; r: number; angle?: number; seed: number }

/** One burst of a flame jet, `a` (0..1) of the way through its life: puffs rolling out through the cone, white-hot at the gun, orange, then red and smoke. */
export function drawFlame(ctx: CanvasRenderingContext2D, cam: Camera, f: FlameLook, a: number): void {
  const z = cam.zoom, k = 1 - a;
  const base = Math.atan2(f.dy, f.dx), half = ((f.angle ?? 40) * Math.PI) / 360;
  ctx.save();
  // Far, cooler puffs first, so the hot ones near the gun lie over them.
  for (let i = 11; i >= 0; i--) {
    const ang = base + (rnd(f.seed * 31 + i * 17) * 2 - 1) * half * 0.95;
    // Each puff a little ahead of or behind the others (the higher its number, the further), slowing as it goes.
    const t = Math.min(1, a * 1.15 + (i / 11) * 0.35 * (0.4 + 0.6 * rnd(f.seed * 13 + i * 29)));
    const d = f.r * (0.16 + 0.84 * (1 - (1 - t) * (1 - t)));
    const c = cam.toScreen(f.x + Math.cos(ang) * d, f.y + Math.sin(ang) * d);
    c.y -= z * 0.3 * (1 - t * 0.6); // from the gun's height down toward the ground
    const r = Math.max(2, z * (0.16 + 0.5 * t) * (0.75 + 0.5 * rnd(f.seed * 7 + i * 3)));
    const rgb = t < 0.2 ? '255,236,150' : t < 0.6 ? '255,138,28' : '214,52,14';
    const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
    g.addColorStop(0, `rgba(${rgb},${0.85 * k})`);
    g.addColorStop(0.55, `rgba(${rgb},${0.55 * k})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, TAU); ctx.fill();
  }
  // Smoke where it thins out.
  if (a > 0.45) {
    for (let i = 0; i < 4; i++) {
      const ang = base + (rnd(f.seed * 5 + i * 11) * 2 - 1) * half;
      const c = cam.toScreen(f.x + Math.cos(ang) * f.r * (0.75 + 0.3 * a), f.y + Math.sin(ang) * f.r * (0.75 + 0.3 * a));
      ctx.fillStyle = `rgba(60,52,46,${0.16 * k})`;
      ctx.beginPath(); ctx.arc(c.x, c.y - z * 0.5 * a, z * (0.3 + 0.3 * a), 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
}
