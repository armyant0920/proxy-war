import {
  unitDef,
  buildingDef,
  TICK_RATE,
  VISIBLE,
  UNEXPLORED,
  type BuildingType,
  type Observation,
  type ObsUnit,
  type ShotEvent,
} from '../sim/index';
import { Camera, playerColor, SELECT_COLOR } from './view';

export interface Effect {
  kind: 'shot' | 'melee' | 'moveMark' | 'attackMark' | 'blast';
  r?: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  owner: number;
  born: number;
  life: number;
}

export interface Ghost {
  type: BuildingType;
  tx: number;
  ty: number;
  ok: boolean;
  anchors: { x: number; y: number; r: number }[];
}

export interface RenderInput {
  obs: Observation;
  prev: Observation | null;
  alpha: number; // interpolation 0..1 between prev and obs
  selection: Set<number>;
  box: { x0: number; y0: number; x1: number; y1: number } | null; // screen px
  ghost: Ghost | null;
  now: number;
  debugRevealAll: boolean;
  /** Detachment id → short label drawn over its units (own side; every side in reveal-all). */
  detLabels: Map<number, string>;
}

/** One-character labels for the default buildings; other content uses the first character of the name. */
const BUILDING_GLYPH: Record<string, string> = { hq: '主', barracks: '兵', collector: '採', tower: '塔', medic: '醫' };

export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  private terrainCanvas: HTMLCanvasElement | null = null;
  private terrainRef: Uint8Array | null = null;
  private fogCanvas = document.createElement('canvas');
  effects: Effect[] = [];

  constructor(readonly canvas: HTMLCanvasElement, readonly camera: Camera) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(): void {
    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.camera.viewW = w;
    this.camera.viewH = h;
  }

  addShots(events: ShotEvent[], obs: Observation, now: number): void {
    for (const e of events) {
      if (e.blast) {
        this.effects.push({ kind: 'blast', x1: e.x1, y1: e.y1, x2: e.x1, y2: e.y1, owner: 0, born: now, life: 500, r: e.blast });
        continue;
      }
      const shooter = obs.units.find((u) => u.id === e.shooterId) ?? obs.buildings.find((b) => b.id === e.shooterId);
      this.effects.push({
        kind: e.melee ? 'melee' : 'shot',
        x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2,
        owner: shooter?.owner ?? 0,
        born: now,
        life: e.melee ? 220 : 140,
      });
    }
  }

  addMarker(kind: 'moveMark' | 'attackMark', x: number, y: number, now: number): void {
    this.effects.push({ kind, x1: x, y1: y, x2: x, y2: y, owner: 0, born: now, life: 450 });
  }

  private ensureTerrain(obs: Observation): HTMLCanvasElement {
    if (this.terrainCanvas && this.terrainRef === obs.map.terrain) return this.terrainCanvas;
    const S = 8;
    const c = document.createElement('canvas');
    c.width = obs.map.width * S;
    c.height = obs.map.height * S;
    const g = c.getContext('2d')!;
    const { width, height, terrain } = obs.map;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const rock = terrain[y * width + x] === 1;
        if (rock) {
          g.fillStyle = '#5d564f';
          g.fillRect(x * S, y * S, S, S);
          g.fillStyle = '#6e665d';
          g.fillRect(x * S, y * S, S, 2);
        } else {
          g.fillStyle = (x + y) % 2 === 0 ? '#2c3527' : '#2f3829';
          g.fillRect(x * S, y * S, S, S);
        }
      }
    this.terrainCanvas = c;
    this.terrainRef = obs.map.terrain;
    return c;
  }

  private updateFog(obs: Observation, revealAll: boolean): void {
    const { width, height } = obs.map;
    if (this.fogCanvas.width !== width) this.fogCanvas.width = width;
    if (this.fogCanvas.height !== height) this.fogCanvas.height = height;
    const g = this.fogCanvas.getContext('2d')!;
    const img = g.createImageData(width, height);
    for (let i = 0; i < width * height; i++) {
      const v = obs.vision[i];
      const a = revealAll ? 0 : v === VISIBLE ? 0 : v === UNEXPLORED ? 255 : 150;
      img.data[i * 4 + 3] = a;
    }
    g.putImageData(img, 0, 0);
  }

  render(r: RenderInput): void {
    const { ctx, camera: cam } = this;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#11140f';
    ctx.fillRect(0, 0, cam.viewW, cam.viewH);
    const z = cam.zoom;
    const obs = r.obs;

    // Terrain.
    const t = this.ensureTerrain(obs);
    ctx.imageSmoothingEnabled = false;
    const o = cam.toScreen(0, 0);
    ctx.drawImage(t, o.x, o.y, obs.map.width * z, obs.map.height * z);

    // Capture points.
    for (const p of obs.points) {
      const s = cam.toScreen(p.x, p.y);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = playerColor(p.owner);
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(s.x, s.y, obs.content.capture.radius * z, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = playerColor(p.owner);
      ctx.beginPath();
      ctx.arc(s.x, s.y, 0.45 * z, 0, Math.PI * 2);
      ctx.fill();
      if (p.progress > 0 && p.progress < 1 && p.progressOwner !== null) {
        ctx.strokeStyle = playerColor(p.progressOwner);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 0.75 * z, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.progress);
        ctx.stroke();
      }
      ctx.fillStyle = '#11140f';
      ctx.font = `bold ${Math.max(9, 0.5 * z)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('據', s.x, s.y + 0.5);
    }

    // Build ghost radius hints.
    if (r.ghost) {
      ctx.save();
      ctx.strokeStyle = 'rgba(141,255,122,0.35)';
      ctx.setLineDash([6, 6]);
      for (const a of r.ghost.anchors) {
        const s = cam.toScreen(a.x, a.y);
        ctx.beginPath();
        ctx.arc(s.x, s.y, a.r * z, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Buildings.
    for (const b of obs.buildings) {
      const s = cam.toScreen(b.tx, b.ty);
      const w = b.w * z;
      const h = b.h * z;
      const col = playerColor(b.owner);
      ctx.save();
      ctx.globalAlpha = b.visible ? (b.complete === false ? 0.55 : 1) : 0.45;
      ctx.fillStyle = '#1d2219';
      ctx.fillRect(s.x + 1, s.y + 1, w - 2, h - 2);
      ctx.strokeStyle = col;
      ctx.lineWidth = r.selection.has(b.id) ? 3 : 2;
      if (r.selection.has(b.id)) ctx.strokeStyle = SELECT_COLOR;
      ctx.strokeRect(s.x + 2, s.y + 2, w - 4, h - 4);
      ctx.fillStyle = col;
      ctx.font = `bold ${Math.max(10, 0.9 * z)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(BUILDING_GLYPH[b.type] ?? buildingDef(obs, b.type).name.slice(0, 1), s.x + w / 2, s.y + h / 2 + 1);
      ctx.restore();
      // Tower range / heal radius when selected (measured from the building's edge).
      const reachR = buildingDef(obs, b.type).attack?.range ?? buildingDef(obs, b.type).heal?.radius;
      if (reachR !== undefined && r.selection.has(b.id) && b.visible) {
        ctx.save();
        ctx.strokeStyle = buildingDef(obs, b.type).attack ? 'rgba(255,120,90,0.55)' : 'rgba(141,255,122,0.5)';
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(s.x + w / 2, s.y + h / 2, (reachR + b.w / 2) * z, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (b.visible && b.hp !== undefined) {
        bar(ctx, s.x + 2, s.y - 6, w - 4, 4, b.hp / b.maxHp, col);
        if (b.complete === false && b.buildProgress !== undefined) {
          bar(ctx, s.x + 2, s.y + h + 2, w - 4, 4, b.buildProgress, '#d8d8d8');
        } else if (b.queue && b.queue.length && b.produceProgress !== undefined) {
          bar(ctx, s.x + 2, s.y + h + 2, w - 4, 4, b.produceProgress, '#f0c040');
        }
      }
      if (r.selection.has(b.id) && b.rally) {
        const c = cam.toScreen(b.tx + b.w / 2, b.ty + b.h / 2);
        const rp = cam.toScreen(b.rally.x, b.rally.y);
        ctx.save();
        ctx.strokeStyle = 'rgba(141,255,122,0.7)';
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(rp.x, rp.y);
        ctx.stroke();
        ctx.restore();
        flag(ctx, rp.x, rp.y, SELECT_COLOR);
      }
    }

    // Units (interpolated).
    const prevPos = new Map<number, ObsUnit>();
    if (r.prev) for (const u of r.prev.units) prevPos.set(u.id, u);
    for (const u of obs.units) {
      const p = prevPos.get(u.id);
      const x = p ? p.x + (u.x - p.x) * r.alpha : u.x;
      const y = p ? p.y + (u.y - p.y) * r.alpha : u.y;
      const s = cam.toScreen(x, y);
      const def = unitDef(obs, u.type);
      const rad = def.radius * z;
      const col = playerColor(u.owner);
      if (r.selection.has(u.id)) {
        ctx.strokeStyle = SELECT_COLOR;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(s.x, s.y + rad * 0.3, rad + 4, (rad + 4) * 0.75, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = col;
      ctx.strokeStyle = '#0b0d0a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (u.type === 'rifleman') {
        ctx.arc(s.x, s.y, rad, 0, Math.PI * 2);
      } else if (u.type === 'assault') {
        const dx = p ? u.x - p.x : 0;
        const dy = p ? u.y - p.y : 0;
        const len = Math.hypot(dx, dy);
        const ang = len > 1e-4 ? Math.atan2(dy, dx) : u.owner === 0 ? 0 : Math.PI;
        for (let k = 0; k < 3; k++) {
          const a = ang + (k * Math.PI * 2) / 3;
          const rr = k === 0 ? rad * 1.35 : rad;
          const px = s.x + Math.cos(a) * rr;
          const py = s.y + Math.sin(a) * rr;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      } else if (def.hero) {
        // Heroes: a star, so they stand out from the squads.
        for (let k = 0; k < 10; k++) {
          const a = -Math.PI / 2 + (k * Math.PI) / 5;
          const rr = k % 2 === 0 ? rad * 1.5 : rad * 0.7;
          const px = s.x + Math.cos(a) * rr;
          const py = s.y + Math.sin(a) * rr;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      } else {
        ctx.rect(s.x - rad, s.y - rad, rad * 2, rad * 2);
      }
      ctx.fill();
      ctx.stroke();
      if (u.buffs?.length) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,214,90,0.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(s.x, s.y, rad * 1.7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (u.heroLevel && z >= 10) {
        ctx.font = `bold ${Math.max(9, 0.45 * z)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#0b0d0a';
        ctx.fillText(String(u.heroLevel), s.x, s.y + 1);
      }
      if (u.hp < u.maxHp || r.selection.has(u.id)) {
        bar(ctx, s.x - rad - 2, s.y - rad - 6, rad * 2 + 4, 3, u.hp / u.maxHp, col);
      }
      const det = u.detachment ? r.detLabels.get(u.detachment) : undefined;
      if (det && z >= 12) {
        ctx.font = `bold ${Math.max(9, 0.42 * z)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#0b0d0a';
        ctx.strokeText(det, s.x, s.y - rad - 7);
        ctx.fillStyle = '#f4f1c9';
        ctx.fillText(det, s.x, s.y - rad - 7);
      }
    }

    // Strikes on their way down: a warning circle that fills as it lands.
    for (const st of obs.strikes ?? []) {
      const c = cam.toScreen(st.x, st.y);
      const total = 1.5 * TICK_RATE;
      const k = Math.max(0, Math.min(1, 1 - st.landsIn / total));
      ctx.save();
      ctx.strokeStyle = '#ff5a4e';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, st.radius * z, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(255,90,78,${0.12 + 0.25 * k})`;
      ctx.beginPath();
      ctx.arc(c.x, c.y, st.radius * z * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Effects.
    this.effects = this.effects.filter((e) => r.now - e.born < e.life);
    for (const e of this.effects) {
      const k = 1 - (r.now - e.born) / e.life;
      const a = cam.toScreen(e.x1, e.y1);
      const b = cam.toScreen(e.x2, e.y2);
      ctx.save();
      ctx.globalAlpha = k;
      if (e.kind === 'shot') {
        ctx.strokeStyle = e.owner === 0 ? '#bfe0ff' : '#ffd2c8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      } else if (e.kind === 'blast') {
        ctx.fillStyle = '#ffb347';
        ctx.beginPath();
        ctx.arc(a.x, a.y, (e.r ?? 1) * z * (1.2 - 0.4 * k), 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === 'melee') {
        ctx.fillStyle = '#fff1a8';
        ctx.beginPath();
        ctx.arc(b.x, b.y, 0.25 * z * (1.5 - k), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = e.kind === 'moveMark' ? SELECT_COLOR : '#ff5a4e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(a.x, a.y, (0.2 + (1 - k) * 0.6) * z, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Fog.
    this.updateFog(obs, r.debugRevealAll);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.fogCanvas, o.x, o.y, obs.map.width * z, obs.map.height * z);

    // Build ghost (drawn over fog so it is always readable).
    if (r.ghost) {
      const def = buildingDef(obs, r.ghost.type);
      const s = cam.toScreen(r.ghost.tx, r.ghost.ty);
      ctx.fillStyle = r.ghost.ok ? 'rgba(141,255,122,0.25)' : 'rgba(255,90,78,0.3)';
      ctx.strokeStyle = r.ghost.ok ? SELECT_COLOR : '#ff5a4e';
      ctx.lineWidth = 2;
      ctx.fillRect(s.x, s.y, def.w * z, def.h * z);
      ctx.strokeRect(s.x, s.y, def.w * z, def.h * z);
    }

    // Selection box.
    if (r.box) {
      const x = Math.min(r.box.x0, r.box.x1);
      const y = Math.min(r.box.y0, r.box.y1);
      ctx.strokeStyle = SELECT_COLOR;
      ctx.fillStyle = 'rgba(141,255,122,0.08)';
      ctx.lineWidth = 1;
      ctx.fillRect(x, y, Math.abs(r.box.x1 - r.box.x0), Math.abs(r.box.y1 - r.box.y0));
      ctx.strokeRect(x, y, Math.abs(r.box.x1 - r.box.x0), Math.abs(r.box.y1 - r.box.y0));
    }
  }
}

function bar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, f: number, col: string): void {
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = col;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, f)), h);
}

function flag(ctx: CanvasRenderingContext2D, x: number, y: number, col: string): void {
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 14);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y - 14);
  ctx.lineTo(x + 9, y - 10);
  ctx.lineTo(x, y - 6);
  ctx.fill();
}

/** Minimap: terrain, fog, points, buildings, units and the camera frame. */
export function renderMinimap(
  canvas: HTMLCanvasElement,
  obs: Observation,
  cam: Camera,
  revealAll: boolean,
): void {
  const g = canvas.getContext('2d')!;
  const { width, height, terrain } = obs.map;
  const sx = canvas.width / width;
  const sy = canvas.height / height;
  const img = g.createImageData(canvas.width, canvas.height);
  for (let py = 0; py < canvas.height; py++)
    for (let px = 0; px < canvas.width; px++) {
      const tx = Math.floor(px / sx);
      const ty = Math.floor(py / sy);
      const i = ty * width + tx;
      const v = revealAll ? VISIBLE : obs.vision[i];
      let r = 44, gg = 53, b = 39;
      if (terrain[i] === 1) [r, gg, b] = [93, 86, 79];
      if (v === UNEXPLORED) [r, gg, b] = [8, 9, 7];
      else if (v !== VISIBLE) [r, gg, b] = [r * 0.5, gg * 0.5, b * 0.5];
      const k = (py * canvas.width + px) * 4;
      img.data[k] = r;
      img.data[k + 1] = gg;
      img.data[k + 2] = b;
      img.data[k + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  for (const p of obs.points) {
    g.fillStyle = playerColor(p.owner);
    g.fillRect(p.x * sx - 3, p.y * sy - 3, 6, 6);
  }
  for (const b of obs.buildings) {
    g.fillStyle = playerColor(b.owner);
    g.globalAlpha = b.visible ? 1 : 0.5;
    g.fillRect(b.tx * sx, b.ty * sy, b.w * sx, b.h * sy);
    g.globalAlpha = 1;
  }
  for (const u of obs.units) {
    g.fillStyle = playerColor(u.owner);
    g.fillRect(u.x * sx - 1, u.y * sy - 1, 2.5, 2.5);
  }
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1;
  g.strokeRect(cam.x * sx, cam.y * sy, (cam.viewW / cam.zoom) * sx, (cam.viewH / cam.zoom) * sy);
}
