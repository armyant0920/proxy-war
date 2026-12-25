import {
  unitDef,
  buildingDef,
  TICK_RATE,
  VISIBLE,
  UNEXPLORED,
  type BuildingDef,
  type BuildingType,
  type Observation,
  type ObsUnit,
  type ShotEvent,
  type UnitDef,
} from '../sim/index';
import { Camera, playerColor, SELECT_COLOR } from './view';
import type { ArtSkin } from '../art/bake';
import { SkillFx } from './skill-fx';
import { paintFloor, SAND, withCreep } from './ground';
import type { GroundDef } from '../content/types';
import { BATTLEFIELD, dress, GROUND_LOOKS, mapSeed, type Dressing, type RockColours } from './battlefield';
import { footing, paintBattlefield, paintScenery, type SceneSprite } from './battlefield-paint';

// Vector view (v0.13). Everything is drawn from shapes; nothing here reads the
// game state, only observations. A unit's body is drawn exactly at its
// collision radius; barrels, rings and bars are drawn outside it, so what
// you see touching really is touching.

export interface Effect {
  kind: 'shot' | 'melee' | 'moveMark' | 'attackMark' | 'blast' | 'shock' | 'boom' | 'wreck' | 'debris' | 'smoke' | 'heal' | 'pulse' | 'label' | 'spark' | 'streak' | 'collapse';
  /** wreck / collapse (art test): the unit or building type, to find its model. */
  type?: string;
  /** label: the text (a skill's name). */
  text?: string;
  r?: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  owner: number;
  born: number;
  life: number;
  /** debris: velocity (tiles/s) and spin seed; wreck: body radius + look. */
  vx?: number;
  vy?: number;
  seed?: number;
  look?: Look;
  angle?: number;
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

/** How a unit looks, worked out from what it can do (not from its id), so new content draws sensibly. */
export interface Look {
  shape: 'circle' | 'chevron' | 'hex' | 'shield';
  gun: number; // barrel length beyond the body, tiles (0 = none)
  gunW: number;
  blade: boolean;
  hero: boolean;
  pack: boolean;
}
export function lookOf(def: UnitDef): Look {
  const melee = def.range <= 1;
  const heavy = def.pop >= 2;
  return {
    shape: def.hero ? (melee ? 'shield' : 'circle') : melee ? 'chevron' : heavy ? 'hex' : 'circle',
    gun: melee ? 0 : Math.min(0.75, 0.28 + def.range * 0.06),
    gunW: heavy ? 0.16 : 0.08,
    blade: melee,
    hero: !!def.hero,
    pack: heavy && !def.hero,
  };
}

const C = {
  bg: '#14120e', ground: '#cbbb91', ground2: '#c0ae84', ground3: '#d6c8a0', speck: '#b0a078', tuft: '#9a9a5e',
  rock: '#857b69', rockTop: '#a39985', rockDark: '#5f574b', ink: '#1c1a17', gold: '#ffc83d', heal: '#4fe08a',
  plinth: '#6f6656', slab: '#9a917e', fog: [18, 20, 28] as const,
};

/** A crack in the ground creatures crawl out of: a dark split with a faint purple glow inside. */
export function crevice(g: CanvasRenderingContext2D, x: number, y: number, S: number): void {
  g.save();
  const glow = g.createRadialGradient(x, y, 0, x, y, S * 1.1);
  glow.addColorStop(0, 'rgba(150,70,140,0.45)');
  glow.addColorStop(1, 'rgba(150,70,140,0)');
  g.fillStyle = glow;
  g.fillRect(x - S * 1.2, y - S * 1.2, S * 2.4, S * 2.4);
  // A jagged split (top edge, then back along the bottom edge), and a few hairline branches.
  const top = [[-0.8, 0.12], [-0.5, -0.06], [-0.3, 0.02], [-0.05, -0.16], [0.2, -0.08], [0.45, -0.22], [0.75, -0.1]];
  const bottom = [[0.75, -0.1], [0.42, -0.08], [0.22, 0.06], [-0.04, 0.0], [-0.28, 0.14], [-0.52, 0.06], [-0.8, 0.12]];
  g.beginPath();
  [...top, ...bottom].forEach(([px, py], i) => (i ? g.lineTo(x + px! * S, y + py! * S) : g.moveTo(x + px! * S, y + py! * S)));
  g.closePath();
  g.fillStyle = '#1b1016';
  g.fill();
  g.strokeStyle = '#1b1016';
  g.lineWidth = Math.max(1, S * 0.04);
  g.beginPath();
  g.moveTo(x - 0.3 * S, y + 0.08 * S); g.lineTo(x - 0.42 * S, y + 0.38 * S);
  g.moveTo(x + 0.2 * S, y - 0.08 * S); g.lineTo(x + 0.3 * S, y - 0.45 * S);
  g.moveTo(x + 0.55 * S, y - 0.15 * S); g.lineTo(x + 0.82 * S, y + 0.12 * S);
  g.stroke();
  g.strokeStyle = 'rgba(205,120,190,0.65)';
  g.lineWidth = Math.max(1, S * 0.035);
  g.beginPath(); g.moveTo(x - 0.5 * S, y + 0.03 * S); g.lineTo(x - 0.05 * S, y - 0.06 * S); g.lineTo(x + 0.45 * S, y - 0.14 * S); g.stroke();
  g.restore();
}

function shade(hex: string, k: number): string {
  // k < 0 darkens towards black, k > 0 lightens towards white
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (k < 0) { r *= 1 + k; g *= 1 + k; b *= 1 + k; } else { r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
const teamCache = new Map<string, { main: string; dark: string; light: string }>();
function team(pid: number | null) {
  // Keyed by colour: a squad mission colours seats differently from a match.
  const m = playerColor(pid);
  let t = teamCache.get(m);
  if (!t) { t = { main: m, dark: shade(m, -0.45), light: shade(m, 0.55) }; teamCache.set(m, t); }
  return t;
}

/** Small deterministic hash rng for decoration (same look every reload). */
function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poly(ctx: CanvasRenderingContext2D, pts: [number, number][]): void {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}
function bodyPath(ctx: CanvasRenderingContext2D, shape: Look['shape'], r: number): void {
  switch (shape) {
    case 'circle': ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); break;
    case 'chevron': poly(ctx, [[r, 0], [-r * 0.7, r * 0.72], [-r * 0.3, 0], [-r * 0.7, -r * 0.72]]); break;
    case 'hex': poly(ctx, [0, 1, 2, 3, 4, 5].map((i) => [Math.cos(i * 1.0472) * r, Math.sin(i * 1.0472) * r])); break;
    case 'shield': poly(ctx, [[r, 0], [r * 0.3, r * 0.95], [-r * 0.8, r * 0.6], [-r * 0.8, -r * 0.6], [r * 0.3, -r * 0.95]]); break;
  }
}

/** Whether a cached canvas came back empty: its first pixel is transparent. */
function blank(c: HTMLCanvasElement): boolean {
  try {
    return (c.getContext('2d')?.getImageData(0, 0, 1, 1).data[3] ?? 0) === 0;
  } catch {
    return true;
  }
}

/** Whether a 2D canvas lost its pixels (Chrome 99+ reports it; elsewhere false). */
function isLost(c: HTMLCanvasElement): boolean {
  const g = c.getContext('2d') as (CanvasRenderingContext2D & { isContextLost?: () => boolean }) | null;
  return !g || g.isContextLost?.() === true;
}

export class Renderer {
  readonly ctx: CanvasRenderingContext2D;
  private terrainCanvas: HTMLCanvasElement | null = null;
  private terrainRef: Uint8Array | null = null;
  private fogCanvas = document.createElement('canvas');
  effects: Effect[] = [];
  /** Facing per unit (radians), last shot/hit times (ms) — all derived on the client from observations. */
  private face = new Map<number, number>();
  private fired = new Map<number, { at: number; x: number; y: number }>();
  private hit = new Map<number, number>();
  private healedAt = new Map<number, number>();
  private decals: { x: number; y: number; r: number }[] = [];
  /** A blast mark on the ground. One that lands on an older one takes its place: shell after shell
   *  on the same spot (a lane's front) would otherwise pile up into a black hole under the fight. */
  private scorch(x: number, y: number, r: number): void {
    this.decals = this.decals.filter((d) => (d.x - x) * (d.x - x) + (d.y - y) * (d.y - y) > Math.max(d.r, r) * Math.max(d.r, r));
    this.decals.push({ x, y, r });
  }
  /** Average render time (ms), for the debug panel and the performance check. */
  frameMs = 0;
  /** Art test: units and buildings drawn from baked model sprites instead of shapes. */
  skin: ArtSkin | null = null;

  /**
   * How much of a model's height shows on screen (0 seen from straight above, 1 from the side).
   * The sprites' own slant when they have one (v0.61.2: models seen from a slant over ground drawn
   * from above), else the camera's.
   */
  private rise(): number {
    return Math.cos(Math.asin(Math.min(1, this.skin ? this.skin.tilt : this.camera.tilt))) || 0;
  }
  /** Effects skills: obstacles, shots, grenades, warnings, flashes, statuses. */
  readonly fx = new SkillFx();
  /**
   * The command modes' battlefield (v0.62.2): a map with no ground of its own is dressed from its
   * seed (grounds by region, scenery on the blocked tiles), and each faction's buildings stand on
   * their own ground. Off for the squad's renderer, whose levels say what lies where.
   */
  battlefield = false;
  private dressed: { terrain: Uint8Array; d: Dressing } | null = null;
  /** The scenery's pictures once prepared, and the theme whose colours they were made in. */
  private scene: { theme: string; sprite: SceneSprite } | null = null;
  private sceneVersion = 0;
  /** The version of the scenery standing on the ground picture now (-1: none). */
  private scenePainted = -1;

  /** How this map is dressed (null: not a battlefield, or the map brings its own ground). */
  dressingOf(obs: Observation): Dressing | null {
    if (!this.battlefield || obs.map.ground || obs.mission) return null;
    if (this.dressed?.terrain !== obs.map.terrain) this.dressed = { terrain: obs.map.terrain, d: dress(obs.map, obs.points, obs.content.capture.radius, mapSeed(obs.map)) };
    return this.dressed.d;
  }

  /** Hand over the scenery's pictures (the ground is painted again with them on it); null takes them away. */
  setScenery(scene: { theme: string; sprite: SceneSprite } | null): void {
    this.scene = scene;
    this.sceneVersion++;
  }

  /** The small map's colours for this battlefield: its usual ground and its rock (null: the plain sand and rock). */
  minimapLook(obs: Observation): { ground: string; rock: string } | null {
    const d = this.dressingOf(obs);
    const ground = d && (obs.content.grounds?.[d.theme.base] ?? GROUND_LOOKS[d.theme.base]);
    return d && ground ? { ground: ground.base, rock: d.theme.rock.rockDark } : null;
  }
  /** Units whose body something else draws (the hero test area's live 3D models): only their ground marks are drawn here. */
  bodies: ((u: ObsUnit) => boolean) | null = null;
  /** A unit drawn somewhere other than between the game's last two states (the player's own hero, drawn ahead: v0.63); null: as usual. */
  placeUnit: ((u: ObsUnit) => { x: number; y: number } | null) | null = null;
  /** Buildings whose body something else draws (a lane game's, as live 3D models): left out here altogether. */
  buildingBodies: ((type: string) => boolean) | null = null;
  /** How dark places seen before but not now are (0–255; the follow view makes them much darker). */
  fogExplored = 120;
  /** How dark places never seen are (0–255); a game whose whole map is known from the start makes them no darker than the rest out of sight. */
  fogUnseen = 240;
  /**
   * A unit that sees in a cone, drawn smoothly from where it stands this frame. The tile fog
   * only changes 20 times a second, a tile at a time; while walking that edge jumps. With this
   * set, the cone's outline comes from here (a little inside the tiles it really sees) and the
   * tile fog shows only inside it (rocks still hide what is behind them). Purely visual.
   */
  sightCone: { x: number; y: number; fx: number; fy: number; angle: number; range: number; near: number } | null = null;
  /** Turns the whole field before drawing (the hero test area's follow view rotates it with the hero). */
  viewXform: ((ctx: CanvasRenderingContext2D) => void) | null = null;
  /** Drawn over the ground and units, under effects and marks (the live 3D bodies). */
  midLayer: ((ctx: CanvasRenderingContext2D, r: RenderInput) => void) | null = null;

  constructor(readonly canvas: HTMLCanvasElement, readonly camera: Camera) {
    this.ctx = canvas.getContext('2d')!;
    // Browsers may drop a canvas's pixels while the tab is in the background (memory
    // pressure, GPU reset). The terrain is painted once and cached, so it would come
    // back blank (a dark map). The ground is painted opaque, so a transparent
    // pixel means the pixels are gone: repaint then (only then: a repaint costs a frame).
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.terrainCanvas && blank(this.terrainCanvas)) this.terrainCanvas = null;
    });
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

  /** Clear everything tied to the previous game (new game, replay start). */
  reset(): void {
    this.effects = [];
    this.face.clear(); this.fired.clear(); this.hit.clear(); this.healedAt.clear(); this.dashLabelAt.clear();
    this.decals = [];
    this.fx.reset();
  }

  /** Call once per new observation: shots, hits, deaths seen this tick. */
  addShots(events: ShotEvent[], obs: Observation, now: number, prev: Observation | null = null): void {
    for (const e of events) {
      if (this.fx.add(e, obs, now, this.effects.length)) {
        if (e.fx === 'area' && e.shape === 'circle') {
          for (let i = 0; i < 10; i++) this.debris(e.x1, e.y1, now, 2, i);
          this.scorch(e.x1, e.y1, (e.r ?? 1) * 0.8);
        }
        if (e.fx === 'cast') this.fired.set(e.shooterId, { at: now, x: e.x2, y: e.y2 });
        continue;
      }
      if (e.blast) {
        this.effects.push({ kind: 'blast', x1: e.x1, y1: e.y1, x2: e.x1, y2: e.y1, owner: 0, born: now, life: 700, r: e.blast });
        this.effects.push({ kind: 'shock', x1: e.x1, y1: e.y1, x2: e.x1, y2: e.y1, owner: 0, born: now, life: 450, r: e.blast * 1.8 });
        for (let i = 0; i < 14; i++) this.debris(e.x1, e.y1, now, 2.2, i);
        this.scorch(e.x1, e.y1, e.blast);
        continue;
      }
      const shooter = obs.units.find((u) => u.id === e.shooterId) ?? obs.buildings.find((b) => b.id === e.shooterId);
      this.effects.push({ kind: e.melee ? 'melee' : 'shot', x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, owner: shooter?.owner ?? 0, born: now, life: e.melee ? 240 : 130, angle: Math.atan2(e.y2 - e.y1, e.x2 - e.x1) });
      this.fired.set(e.shooterId, { at: now, x: e.x2, y: e.y2 });
      this.hit.set(e.targetId, now);
    }
    if (prev) {
      this.fx.diffProps(prev, obs, now);
      this.deaths(prev, obs, now);
      this.skillCues(prev, obs, now);
      // Healing is not an event; show it where a unit's hp went up.
      const before = new Map(prev.units.map((u) => [u.id, u.hp]));
      for (const u of obs.units) {
        const h0 = before.get(u.id);
        if (h0 === undefined || u.hp <= h0 || now - (this.healedAt.get(u.id) ?? -1e9) < 700) continue;
        this.healedAt.set(u.id, now);
        this.effects.push({ kind: 'heal', x1: u.x + ((u.id * 37) % 7 - 3) * 0.06, y1: u.y, x2: 0, y2: 0, owner: u.owner, born: now, life: 900 });
      }
    }
    if (this.decals.length > 60) this.decals.splice(0, this.decals.length - 60);
  }

  /**
   * Skills leave no events of their own; read them off the observation like healing:
   * a buff that appeared (an aura pulses out from the hero to its real radius, a self
   * buff shows on the unit, the skill's name floats up) and a hero suddenly moving far
   * faster than it can (a dash: a streak and the name).
   */
  private skillCues(prev: Observation, obs: Observation, now: number): void {
    const before = new Map(prev.units.map((u) => [u.id, u]));
    const skills = obs.content.skills;
    const pulsed = new Set<string>();
    for (const u of obs.units) {
      const had = new Set(before.get(u.id)?.buffs ?? []);
      for (const s of u.buffs ?? []) {
        if (had.has(s) || !Object.hasOwn(skills, s)) continue;
        const def = skills[s]!;
        this.effects.push({ kind: 'spark', x1: u.x, y1: u.y, x2: 0, y2: 0, owner: u.owner, born: now + ((u.id * 53) % 5) * 40, life: 800 });
        const key = `${u.owner}:${s}`;
        if (pulsed.has(key)) continue;
        pulsed.add(key);
        const radius = def.p.radius ?? 0;
        // The caster: the side's hero that has this skill (the unit itself for a self buff).
        const caster = radius > 0 ? obs.units.find((h) => h.owner === u.owner && obs.content.heroes[h.type]?.skills.includes(s)) ?? u : u;
        this.effects.push({ kind: 'pulse', x1: caster.x, y1: caster.y, x2: 0, y2: 0, owner: u.owner, born: now, life: 900, r: radius > 0 ? radius : 1.4 });
        this.effects.push({ kind: 'label', x1: caster.x, y1: caster.y, x2: 0, y2: 0, owner: u.owner, born: now, life: 1500, text: def.name });
      }
      // A dash: much faster than the unit's own speed this tick.
      const p = before.get(u.id);
      const heroSkills = obs.content.heroes[u.type]?.skills;
      if (p && heroSkills) {
        const step = Math.hypot(u.x - p.x, u.y - p.y);
        const normal = unitDef(obs, u.type).speed / TICK_RATE;
        if (step > normal * 2 && step < 3) {
          this.effects.push({ kind: 'streak', x1: p.x, y1: p.y, x2: u.x, y2: u.y, owner: u.owner, born: now, life: 420 });
          if (now - (this.dashLabelAt.get(u.id) ?? -1e9) > 1500) {
            this.dashLabelAt.set(u.id, now);
            const dash = heroSkills.find((k) => skills[k]?.kind === 'dash');
            if (dash) this.effects.push({ kind: 'label', x1: u.x, y1: u.y, x2: 0, y2: 0, owner: u.owner, born: now, life: 1300, text: skills[dash]!.name });
          }
        }
      }
    }
  }
  private dashLabelAt = new Map<number, number>();

  /** Queue on one of our buildings: how many, and the current unit's progress. */
  private drawQueue(b: Observation['buildings'][number]): void {
    const { ctx, camera: cam } = this;
    const z = cam.zoom;
    const s = cam.toScreen(b.tx + b.w, b.ty);
    const R = Math.max(8, z * 0.38);
    const x = s.x - R * 0.6, y = s.y + R * 0.6;
    ctx.save();
    ctx.fillStyle = 'rgba(15,18,12,0.85)';
    ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.gold; ctx.lineWidth = Math.max(2, R * 0.22);
    ctx.beginPath(); ctx.arc(x, y, R - ctx.lineWidth / 2, -Math.PI / 2, -Math.PI / 2 + (b.produceProgress ?? 0) * Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff6dc';
    ctx.font = `700 ${Math.round(R * 1.1)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(b.queue!.length), x, y + 1);
    ctx.restore();
  }

  private debris(x: number, y: number, now: number, power: number, i: number): void {
    const r = rng(Math.floor(now) * 31 + i * 7919 + Math.floor(x * 97 + y * 13));
    const a = r() * Math.PI * 2, v = (0.8 + r() * 1.6) * power;
    this.effects.push({ kind: 'debris', x1: x, y1: y, x2: x, y2: y, owner: 0, born: now, life: 700 + r() * 400, vx: Math.cos(a) * v, vy: Math.sin(a) * v, seed: r() });
  }

  /** Something that was visible last tick and is gone now while its spot is still in view has died. */
  private deaths(prev: Observation, obs: Observation, now: number): void {
    const w = obs.map.width;
    const inView = (x: number, y: number) => obs.vision[Math.floor(y) * w + Math.floor(x)] === VISIBLE;
    const live = new Set(obs.units.map((u) => u.id));
    for (const u of prev.units) {
      if (live.has(u.id) || !inView(u.x, u.y)) continue;
      const def = unitDef(obs, u.type);
      // With the art test's models the body plays its death and lies there a while before fading.
      this.effects.push({ kind: 'wreck', type: u.type, x1: u.x, y1: u.y, x2: u.x, y2: u.y, owner: u.owner, born: now, life: this.skin ? 3200 : 1600, r: def.radius, look: lookOf(def), angle: this.face.get(u.id) ?? 0 });
      for (let i = 0; i < 5; i++) this.debris(u.x, u.y, now, 0.9, i);
      this.face.delete(u.id); this.fired.delete(u.id); this.hit.delete(u.id);
    }
    const standing = new Set(obs.buildings.map((b) => b.id));
    for (const b of prev.buildings) {
      if (standing.has(b.id) || !b.visible) continue;
      const cx = b.tx + b.w / 2, cy = b.ty + b.h / 2;
      if (!inView(cx, cy)) continue;
      this.effects.push({ kind: 'boom', x1: cx, y1: cy, x2: cx, y2: cy, owner: b.owner, born: now, life: 1100, r: Math.max(b.w, b.h) * 0.8 });
      if (this.skin) this.effects.push({ kind: 'collapse', type: b.type, x1: cx, y1: cy, x2: b.w, y2: b.h, owner: b.owner, born: now, life: 1800 });
      for (let i = 0; i < 16; i++) this.debris(cx, cy, now, 2.6, i);
      for (let i = 0; i < 5; i++) this.effects.push({ kind: 'smoke', x1: cx + (i - 2) * 0.4, y1: cy + ((i * 7) % 3 - 1) * 0.4, x2: 0, y2: 0, owner: 0, born: now + i * 60, life: 2200, r: 0.5 + (i % 3) * 0.2 });
      this.scorch(cx, cy, Math.max(b.w, b.h) * 0.7);
    }
  }

  addMarker(kind: 'moveMark' | 'attackMark', x: number, y: number, now: number): void {
    this.effects.push({ kind, x1: x, y1: y, x2: x, y2: y, owner: 0, born: now, life: 450 });
  }

  // ---------- terrain ----------
  /** Rock in other colours than the usual (a lane game's: darker than its road, so the road reads); null: the usual. */
  rockLook: RockColours | null = null;
  /** The rocks (walls) and their shadows, on their own see-through layer: built once per map. */
  private rockLayer: HTMLCanvasElement | null = null;
  private rockRef: Uint8Array | null = null;
  private rockTheme = '';
  /** What the floor was last painted from (the grounds and the standing creep-makers). */
  private floorKey = '';

  /** The floor's grounds per tile, with a hive's creep while it stands (content `grounds`). */
  private floorOf(obs: Observation): { defs: GroundDef[]; tiles: Uint8Array; key: string } {
    const { width, height } = obs.map;
    const grounds = obs.content.grounds ?? {};
    const mg = obs.map.ground;
    const d = this.dressingOf(obs);
    const names = mg ? mg.names : ['$sand'];
    const base = mg ? mg.tiles : new Uint8Array(width * height);
    const creeps: { x: number; y: number; ground: string; radius: number; seed: number }[] = [];
    for (const p of obs.props) {
      const c = obs.content.props?.[p.type]?.creep;
      if (c && grounds[c.ground] && p.hp > 0) creeps.push({ x: p.tx + p.w / 2, y: p.ty + p.h / 2, ground: c.ground, radius: c.radius, seed: p.id * 131 + p.tx * 7 + p.ty });
    }
    const { tiles, names: all } = withCreep(base, names, width, height, creeps);
    const defs = all.map((n) => grounds[n] ?? SAND);
    return { defs, tiles, key: `${all.join(',')}|${creeps.map((c) => c.seed).join(',')}|${d?.theme.id ?? ''}` };
  }

  private ensureTerrain(obs: Observation): HTMLCanvasElement {
    const floor = this.floorOf(obs);
    const sameMap = this.terrainRef === obs.map.terrain;
    const S = 24;
    const d = this.dressingOf(obs);
    const scene = d && this.scene?.theme === d.theme.id ? this.scene : null;
    if (this.terrainCanvas && sameMap && this.floorKey === floor.key && !isLost(this.terrainCanvas)) {
      // The scenery's pictures came after the ground was painted: stand them on it (no need to paint it all again).
      if (d && scene && this.scenePainted !== this.sceneVersion) {
        paintScenery(this.terrainCanvas.getContext('2d')!, d.items, scene.sprite, S);
        this.scenePainted = this.sceneVersion;
        document.body.dataset.scenery = String(d.items.length);
      }
      return this.terrainCanvas;
    }
    const { width, height, terrain } = obs.map;
    const c = document.createElement('canvas');
    c.addEventListener('contextlost', () => { if (this.terrainCanvas === c) this.terrainCanvas = null; });
    c.width = width * S;
    c.height = height * S;
    const g = c.getContext('2d')!;
    const t0 = performance.now();
    const seed = mapSeed(obs.map);
    if (d) {
      const look = (id: string) => obs.content.grounds?.[id] ?? GROUND_LOOKS[id] ?? SAND;
      paintBattlefield(g, look(d.theme.base), d.layers, look, width, height, S, seed);
    } else paintFloor(g, floor.defs, floor.tiles, width, height, S, seed);
    const rockKey = `${d?.theme.id ?? ''}|${this.rockLook?.rock ?? ''}`;
    if (!this.rockLayer || this.rockRef !== obs.map.terrain || this.rockTheme !== rockKey || isLost(this.rockLayer)) {
      this.rockLayer = this.buildRocks(obs, S, seed, d);
      this.rockRef = obs.map.terrain;
      this.rockTheme = rockKey;
    }
    g.drawImage(this.rockLayer, 0, 0);
    if (d && scene) paintScenery(g, d.items, scene.sprite, S);
    this.scenePainted = scene ? this.sceneVersion : -1;
    // (How long the ground took to paint and how it is dressed, for problem reports.)
    document.body.dataset.groundMs = String(Math.round(performance.now() - t0));
    document.body.dataset.battlefield = d?.theme.id ?? '';
    document.body.dataset.scenery = String(d && scene ? d.items.length : 0);
    for (const cv of obs.mission?.crevices ?? []) crevice(g, cv.x * S, cv.y * S, S);
    this.terrainCanvas = c;
    this.terrainRef = obs.map.terrain;
    this.floorKey = floor.key;
    // Blast marks stay when only the floor changed (a hive broke); a new map starts clean.
    if (!sameMap) this.decals = [];
    return c;
  }

  /** Rocks: blur the rock tiles into a smooth field, threshold it, then shade (lit top rim, darker
   *  south face, cast shadow), so there are no tile corners or bumps; loose stones round them. */
  private buildRocks(obs: Observation, S: number, seed: number, dressing: Dressing | null): HTMLCanvasElement {
    const { width, height, terrain } = obs.map;
    const c = document.createElement('canvas');
    c.width = width * S;
    c.height = height * S;
    const g = c.getContext('2d')!;
    const r = rng(seed ^ 0x5bd1e995);
    const rock = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && terrain[y * width + x] === 1;
    const Q = 4, fw = width * Q, fh = height * Q;
    let field = new Float32Array(fw * fh);
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) field[y * fw + x] = rock(Math.floor(x / Q), Math.floor(y / Q)) ? 1 : 0;
    for (let pass = 0; pass < 3; pass++) {
      const n = new Float32Array(fw * fh);
      for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
        let sum = 0, cnt = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < fw && yy < fh) { sum += field[yy * fw + xx]!; cnt++; }
        }
        n[y * fw + x] = sum / cnt;
      }
      field = n;
    }
    const at = (px: number, py: number) => {
      const fx = (px / S) * Q - 0.5, fy = (py / S) * Q - 0.5;
      const x0 = Math.max(0, Math.min(fw - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(fh - 2, Math.floor(fy)));
      const ax = Math.max(0, Math.min(1, fx - x0)), ay = Math.max(0, Math.min(1, fy - y0));
      const i = y0 * fw + x0;
      return (field[i]! * (1 - ax) + field[i + 1]! * ax) * (1 - ay) + (field[i + fw]! * (1 - ax) + field[i + fw + 1]! * ax) * ay;
    };
    const img = g.createImageData(c.width, c.height);
    const d = img.data;
    const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const shades = (c: RockColours) => ({ body: hex(c.rock), top: hex(c.rockLight), dark: hex(c.rockDark) });
    const plain = this.rockLook ?? { rock: C.rock, rockLight: C.rockTop, rockDark: C.rockDark };
    const high = shades(dressing?.theme.rock ?? plain), low = dressing ? shades(dressing.theme.scrap) : high;
    // A dressed battlefield's small clusters are low rubble (wrecks and crates stand on it), not outcrops.
    const rubble = (px: number, py: number) => {
      if (!dressing) return false;
      const tx = Math.floor(px / S), ty = Math.floor(py / S);
      if (rock(tx, ty)) return dressing.scrap[ty * width + tx] === 1;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (rock(tx + dx, ty + dy)) return dressing.scrap[(ty + dy) * width + tx + dx] === 1;
      return false;
    };
    const TH = 0.45, rim = S * 0.22;
    for (let py = 0; py < c.height; py++) for (let px = 0; px < c.width; px++) {
      const v = at(px, py), k = (py * c.width + px) * 4;
      if (v >= TH) {
        const flat = rubble(px, py);
        const { body, top, dark } = flat ? low : high;
        let col = body;
        if (at(px, py + S * (flat ? 0.14 : 0.3)) < TH) col = dark; // south face
        else if (at(px, py - rim) < TH || at(px - rim, py) < TH) col = top; // lit rim
        const n = ((px * 73856093) ^ (py * 19349663)) & 15;
        const j = (n - 7) * 1.2;
        d[k] = col[0]! + j; d[k + 1] = col[1]! + j; d[k + 2] = col[2]! + j; d[k + 3] = 255;
      } else if (at(px - S * 0.3, py - S * 0.4) >= TH) {
        d[k + 3] = 60; // cast shadow (darkens whatever floor lies under it)
      }
    }
    g.putImageData(img, 0, 0);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (rock(x, y) || !(rock(x + 1, y) || rock(x - 1, y) || rock(x, y + 1) || rock(x, y - 1)) || r() > 0.25) continue;
      const sx = (x + 0.2 + r() * 0.6) * S, sy = (y + 0.2 + r() * 0.6) * S, rr = (0.1 + r() * 0.12) * S;
      g.fillStyle = dressing?.theme.rock.rockDark ?? plain.rockDark; g.beginPath(); g.arc(sx + 1, sy + 2, rr, 0, Math.PI * 2); g.fill();
      g.fillStyle = dressing?.theme.rock.rock ?? plain.rock; g.beginPath(); g.arc(sx, sy, rr, 0, Math.PI * 2); g.fill();
    }
    return c;
  }

  /** What the fog was last built from (a copy: each observation brings a new vision array). */
  private fogSeen: Uint8Array | null = null;
  private fogKey = { reveal: false, explored: -1, unseen: -1 };
  private fogBuf: { a: Float32Array; b: Float32Array; img: ImageData } | null = null;
  /** How many times the fog was rebuilt (the hero test area's frame meter shows it per second). */
  fogBuilds = 0;
  private updateFog(obs: Observation, revealAll: boolean): void {
    // Fog is drawn at 2 px per tile and softened, so its edge follows the
    // sight circles instead of a tile staircase. Purely visual: anything
    // outside vision is not in the observation in the first place.
    // Rebuilt only when what is seen changed (compared tile by tile: a 48×30 map is 1,440
    // bytes), into buffers made once (rebuilding into new ones made garbage to clear).
    const v = obs.vision, seen = this.fogSeen, k = this.fogKey;
    let same = !!seen && seen.length === v.length && k.reveal === revealAll && k.explored === this.fogExplored && k.unseen === this.fogUnseen;
    if (same) for (let i = 0; i < v.length; i++) if (seen![i] !== v[i]) { same = false; break; }
    if (same) return;
    if (!seen || seen.length !== v.length) this.fogSeen = new Uint8Array(v.length);
    this.fogSeen!.set(v);
    this.fogKey = { reveal: revealAll, explored: this.fogExplored, unseen: this.fogUnseen };
    this.fogBuilds++;
    const { width, height } = obs.map;
    const W2 = width * 2, H2 = height * 2;
    if (this.fogCanvas.width !== W2) this.fogCanvas.width = W2;
    if (this.fogCanvas.height !== H2) this.fogCanvas.height = H2;
    const g = this.fogCanvas.getContext('2d')!;
    if (!this.fogBuf || this.fogBuf.a.length !== W2 * H2) this.fogBuf = { a: new Float32Array(W2 * H2), b: new Float32Array(W2 * H2), img: g.createImageData(W2, H2) };
    const { a, b, img } = this.fogBuf;
    for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
      const t = v[(y >> 1) * width + (x >> 1)];
      a[y * W2 + x] = revealAll ? 0 : t === VISIBLE ? 0 : t === UNEXPLORED ? this.fogUnseen : this.fogExplored;
    }
    let out = a;
    if (!revealAll) {
      for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x++) {
        let sum = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < W2 && yy < H2) { sum += a[yy * W2 + xx]!; n++; }
        }
        b[y * W2 + x] = sum / n;
      }
      out = b;
    }
    const d = img.data;
    for (let i = 0; i < W2 * H2; i++) {
      d[i * 4] = C.fog[0]; d[i * 4 + 1] = C.fog[1]; d[i * 4 + 2] = C.fog[2];
      d[i * 4 + 3] = out[i]!;
    }
    g.putImageData(img, 0, 0);
  }

  /**
   * The outline of what a cone-sighted unit sees (the cone plus the circle round it), drawn
   * `INSET` tiles inside the tiles the game reveals so the tile fog never shows at its edge.
   * In the fog's drawing space (world tiles × z from the map's corner at ox, oy).
   */
  private conePath(c: NonNullable<Renderer['sightCone']>, ox: number, oy: number, z: number, INSET: number): Path2D | null {
    const l = Math.hypot(c.fx, c.fy);
    if (l < 1e-6) return null;
    const th = Math.atan2(c.fy, c.fx);
    const a = Math.min(Math.PI * 0.95, (c.angle / 2) * (Math.PI / 180));
    const R = c.range - INSET, n = c.near - INSET;
    if (R <= 0.5 || Math.sin(a) < 0.05) return null;
    const s = INSET / Math.sin(a); // the cone's tip, moved forward so its sides sit INSET inside
    const cx = ox + c.x * z, cy = oy + c.y * z;
    const P = (r: number, ang: number) => [cx + Math.cos(ang) * r * z, cy + Math.sin(ang) * r * z] as const;
    // Where a side (from the moved tip, at angle th ± a) reaches distance r from the unit.
    const along = (side: number, r: number) => {
      const t = -s * Math.cos(a) + Math.sqrt(Math.max(0, s * s * Math.cos(a) * Math.cos(a) - s * s + r * r));
      const ang = th + side * a;
      const px = s * Math.cos(th) + t * Math.cos(ang), py = s * Math.sin(th) + t * Math.sin(ang);
      return { x: cx + px * z, y: cy + py * z, ang: Math.atan2(py, px) };
    };
    const p = new Path2D();
    const e1 = along(-1, R), e2 = along(1, R);
    if (n > INSET + 0.05) {
      const q1 = along(-1, n), q2 = along(1, n);
      p.moveTo(q1.x, q1.y);
      p.lineTo(e1.x, e1.y);
      p.arc(cx, cy, R * z, e1.ang, e2.ang, false);
      p.lineTo(q2.x, q2.y);
      p.arc(cx, cy, n * z, q2.ang, q1.ang, false);
    } else {
      const [tx, ty] = P(s, th);
      p.moveTo(tx, ty);
      p.lineTo(e1.x, e1.y);
      p.arc(cx, cy, R * z, e1.ang, e2.ang, false);
    }
    p.closePath();
    return p;
  }

  /** Pixels per tile of the sight-cone picture (see coneMask). */
  static CONE_PX = 16;
  private coneCanvas = document.createElement('canvas');

  /**
   * The fog as seen by a cone-sighted unit, in a small picture of the map (CONE_PX per tile)
   * that is then stretched over the field once: the tile fog inside the cone, and outside it
   * three layers of dark, each a little further out, adding up to the fog's darkness (a soft
   * edge). Cutting these shapes on the whole screen each frame was slow on the graphics card.
   */
  private coneMask(c: NonNullable<Renderer['sightCone']>, obs: Observation): HTMLCanvasElement | null {
    const P = Renderer.CONE_PX;
    const W = obs.map.width * P, H = obs.map.height * P;
    const inner = this.conePath(c, 0, 0, P, 0.75);
    if (!inner) return null;
    const cv = this.coneCanvas;
    if (cv.width !== W) cv.width = W;
    if (cv.height !== H) cv.height = H;
    const g = cv.getContext('2d')!;
    g.clearRect(0, 0, W, H);
    g.imageSmoothingEnabled = true;
    g.save();
    g.clip(inner);
    g.drawImage(this.fogCanvas, 0, 0, W, H);
    g.restore();
    const a = 1 - Math.cbrt(1 - this.fogExplored / 255);
    g.fillStyle = `rgba(${C.fog[0]},${C.fog[1]},${C.fog[2]},${a})`;
    for (const inset of [0.75, 0.5, 0.25]) {
      const edge = inset === 0.75 ? inner : this.conePath(c, 0, 0, P, inset);
      if (!edge) continue;
      const out = new Path2D();
      out.rect(0, 0, W, H);
      out.addPath(edge);
      g.save();
      g.clip(out, 'evenodd');
      g.fillRect(0, 0, W, H);
      g.restore();
    }
    return cv;
  }

  /** Layers switched off from the hero test area's frame meter, to find what makes a frame slow. */
  off = { fog: false, fx: false };

  render(r: RenderInput): void {
    const t0 = performance.now();
    const { ctx, camera: cam } = this;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, cam.viewW, cam.viewH);
    if (this.viewXform) this.viewXform(ctx);
    const z = cam.zoom;
    const obs = r.obs;
    const now = r.now;

    // Art test, tilted camera: everything lying on the ground is drawn squashed (k = sin of
    // the camera's elevation); units and buildings stand up as sprites. k = 1 is the normal view.
    const k = cam.tilt;
    const ground = (fn: () => void) => {
      if (k === 1) return fn();
      ctx.save();
      ctx.scale(1, k);
      cam.tilt = 1;
      try { fn(); } finally { cam.tilt = k; ctx.restore(); }
    };
    const skin = this.skin;
    const terr = this.ensureTerrain(obs);
    ctx.imageSmoothingEnabled = true;
    const o = cam.toScreen(0, 0);
    ground(() => {
    ctx.drawImage(terr, o.x, o.y / k, obs.map.width * z, obs.map.height * z);
    if (this.battlefield) this.drawFootings(obs);

    // scorch marks
    for (const d of this.decals) {
      const s = cam.toScreen(d.x, d.y);
      const g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, d.r * z);
      g.addColorStop(0, 'rgba(35,28,20,0.6)'); g.addColorStop(0.7, 'rgba(35,28,20,0.3)'); g.addColorStop(1, 'rgba(35,28,20,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, d.r * z, 0, Math.PI * 2); ctx.fill();
    }

    this.drawPoints(r, now);
    if (!this.off.fx) this.fx.drawGround(ctx, cam, obs, now);

    if (r.ghost) {
      ctx.save();
      ctx.strokeStyle = 'rgba(40,120,30,0.6)';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.5;
      for (const a of r.ghost.anchors) {
        const s = cam.toScreen(a.x, a.y);
        ctx.beginPath(); ctx.arc(s.x, s.y, a.r * z, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }

    });

    // Units (interpolated), back to front.
    const prevPos = new Map<number, ObsUnit>();
    if (r.prev) for (const u of r.prev.units) prevPos.set(u.id, u);
    const placed = obs.units.map((u) => {
      const p = prevPos.get(u.id);
      const at = this.placeUnit?.(u);
      if (at) return { u, p, x: at.x, y: at.y };
      return { u, p, x: p ? p.x + (u.x - p.x) * r.alpha : u.x, y: p ? p.y + (u.y - p.y) * r.alpha : u.y };
    }).sort((a, b) => a.y - b.y || a.u.id - b.u.id);
    if (skin) {
      ground(() => {
        for (const b of obs.buildings) this.artBuildingGround(r, b);
        for (const it of placed) this.artUnitGround(r, it.u, it.x, it.y, now);
      });
      // Standing things, back to front: buildings by their front edge, units by their feet.
      const items: { y: number; id: number; draw: () => void }[] = [];
      for (const b of obs.buildings) items.push({ y: b.ty + b.h - 0.3, id: b.id, draw: () => this.artBuilding(r, b, now) });
      for (const it of placed) items.push({ y: it.y, id: it.u.id, draw: () => this.artUnit(r, it.u, it.p, it.x, it.y, now) });
      items.sort((a, b) => a.y - b.y || a.id - b.id);
      // The fallen lie under the living.
      for (const e of this.effects) if (e.kind === 'wreck' || e.kind === 'collapse') this.artDeath(e, now);
      for (const it of items) it.draw();
      for (const b of obs.buildings) if (b.queue?.length && b.complete !== false) this.drawQueue(b);
    } else {
      ground(() => {
        for (const b of obs.buildings) if (!this.buildingBodies?.(b.type)) this.drawBuilding(r, b, now);
        for (const b of obs.buildings) if (b.queue?.length && b.complete !== false) this.drawQueue(b);
        for (const it of placed) this.drawUnit(r, it.u, it.p, it.x, it.y, now);
      });
    }
    ground(() => {

    // Strikes on their way down.
    for (const st of obs.strikes ?? []) {
      const c = cam.toScreen(st.x, st.y);
      const total = 1.5 * TICK_RATE;
      const k = Math.max(0, Math.min(1, 1 - st.landsIn / total));
      ctx.save();
      ctx.strokeStyle = '#ff3b2f';
      ctx.lineWidth = Math.max(1.5, z * 0.08);
      ctx.setLineDash([z * 0.3, z * 0.2]);
      ctx.lineDashOffset = now / 30;
      ctx.beginPath(); ctx.arc(c.x, c.y, st.radius * z, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,59,47,0.18)';
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.arc(c.x, c.y, st.radius * z, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.closePath(); ctx.fill();
      const q = z * 0.45;
      ctx.beginPath(); ctx.moveTo(c.x - q, c.y); ctx.lineTo(c.x + q, c.y); ctx.moveTo(c.x, c.y - q); ctx.lineTo(c.x, c.y + q); ctx.stroke();
      ctx.restore();
    }

    if (this.midLayer) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.midLayer(ctx, r);
      ctx.restore();
    }
    if (!this.off.fx) {
      this.drawEffects(r, now);
      this.fx.drawOver(ctx, cam, obs, r.prev, r.alpha, now);
    }

    if (!this.off.fog) {
    this.updateFog(obs, r.debugRevealAll);
    ctx.imageSmoothingEnabled = true;
    const mask = !r.debugRevealAll && this.sightCone ? this.coneMask(this.sightCone, obs) : null;
    ctx.drawImage(mask ?? this.fogCanvas, o.x, o.y / k, obs.map.width * z, obs.map.height * z);
    }

    // Build ghost (over fog so it is always readable).
    if (r.ghost) {
      const def = buildingDef(obs, r.ghost.type);
      const s = cam.toScreen(r.ghost.tx, r.ghost.ty);
      ctx.fillStyle = r.ghost.ok ? 'rgba(141,255,122,0.28)' : 'rgba(255,90,78,0.32)';
      ctx.strokeStyle = r.ghost.ok ? SELECT_COLOR : '#ff5a4e';
      ctx.lineWidth = 2;
      ctx.fillRect(s.x, s.y, def.w * z, def.h * z);
      ctx.strokeRect(s.x, s.y, def.w * z, def.h * z);
    }

    });

    if (r.box) {
      const x = Math.min(r.box.x0, r.box.x1);
      const y = Math.min(r.box.y0, r.box.y1);
      ctx.strokeStyle = SELECT_COLOR;
      ctx.fillStyle = 'rgba(141,255,122,0.1)';
      ctx.lineWidth = 1;
      ctx.fillRect(x, y, Math.abs(r.box.x1 - r.box.x0), Math.abs(r.box.y1 - r.box.y0));
      ctx.strokeRect(x, y, Math.abs(r.box.x1 - r.box.x0), Math.abs(r.box.y1 - r.box.y0));
    }
    const ms = performance.now() - t0;
    this.frameMs = this.frameMs ? this.frameMs * 0.95 + ms * 0.05 : ms;
  }

  /** The ground each faction's buildings stand on (content/battlefield.json): a slab, or creep round them. */
  private drawFootings(obs: Observation): void {
    const { ctx, camera: cam } = this;
    for (const b of obs.buildings) {
      const look = BATTLEFIELD.factions[obs.factions[b.owner] ?? '']?.footing;
      const def = look && (obs.content.grounds?.[look.ground] ?? GROUND_LOOKS[look.ground]);
      if (!look || !def) continue;
      const main = !!buildingDef(obs, b.type).main;
      // (Most buildings are off the screen at any moment: those cost nothing.)
      const far = (main ? look.mainReach : look.reach) + 1;
      const a = cam.toScreen(b.tx - far, b.ty - far), z = cam.toScreen(b.tx + b.w + far, b.ty + b.h + far);
      if (z.x < 0 || z.y < 0 || a.x > cam.viewW || a.y > cam.viewH * 2) continue; // (twice the height: a slanted view shows more ground)
      const f = footing(def, look, b.w, b.h, main);
      const s = cam.toScreen(b.tx - f.pad, b.ty - f.pad);
      ctx.drawImage(f.cv, s.x, s.y, (b.w + f.pad * 2) * cam.zoom, (b.h + f.pad * 2) * cam.zoom);
    }
  }

  private drawPoints(r: RenderInput, now: number): void {
    const { ctx, camera: cam } = this;
    const z = cam.zoom, obs = r.obs;
    obs.points.forEach((p, i) => {
      const s = cam.toScreen(p.x, p.y);
      const col = playerColor(p.owner);
      ctx.save();
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = Math.max(1, z * 0.05);
      ctx.setLineDash([z * 0.4, z * 0.35]);
      ctx.lineDashOffset = -now / 60;
      ctx.beginPath(); ctx.arc(s.x, s.y, obs.content.zoneRadius * z, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(s.x, s.y, obs.content.capture.radius * z, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = Math.max(1.5, z * 0.1);
      ctx.beginPath(); ctx.arc(s.x, s.y, obs.content.capture.radius * z, 0, Math.PI * 2); ctx.stroke();
      const q = z * 0.42;
      poly(ctx, [[s.x, s.y - q], [s.x + q, s.y], [s.x, s.y + q], [s.x - q, s.y]]);
      ctx.fill();
      if (p.progress > 0 && p.progress < 1 && p.progressOwner !== null) {
        ctx.strokeStyle = playerColor(p.progressOwner);
        ctx.lineWidth = Math.max(3, z * 0.16);
        ctx.beginPath();
        ctx.arc(s.x, s.y, obs.content.capture.radius * z + Math.max(3, z * 0.16), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.progress);
        ctx.stroke();
      }
      // The point's letter, as the AIs and the player's orders call it (A, B, …).
      const fs = Math.max(12, Math.min(22, z * 0.9));
      ctx.globalAlpha = 0.95;
      ctx.font = `700 ${fs}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const ly = s.y - obs.content.capture.radius * z - fs * 0.75;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(15,18,12,0.85)';
      ctx.strokeText(String.fromCharCode(65 + i), s.x, ly);
      ctx.fillStyle = p.owner === null ? '#f4f1c9' : col;
      ctx.fillText(String.fromCharCode(65 + i), s.x, ly);
      ctx.restore();
    });
  }

  private drawBuilding(r: RenderInput, b: Observation['buildings'][number], now: number): void {
    const { ctx, camera: cam } = this;
    const z = cam.zoom, obs = r.obs;
    const def: BuildingDef = buildingDef(obs, b.type);
    const tc = team(b.owner);
    const s = cam.toScreen(b.tx, b.ty);
    const w = b.w * z, h = b.h * z, ins = z * 0.12;
    const cx = s.x + w / 2, cy = s.y + h / 2;
    const sel = r.selection.has(b.id);
    ctx.save();
    ctx.globalAlpha = !b.visible ? 0.5 : b.complete === false ? 0.6 : 1;
    ctx.fillStyle = 'rgba(40,30,15,0.3)';
    ctx.fillRect(s.x + ins + z * 0.3, s.y + ins + z * 0.35, w - ins * 2, h - ins * 2);
    ctx.fillStyle = C.plinth;
    ctx.fillRect(s.x + ins, s.y + ins + z * 0.18, w - ins * 2, h - ins * 2);
    ctx.fillStyle = C.slab;
    ctx.fillRect(s.x + ins, s.y + ins, w - ins * 2, h - ins * 2);
    const ix = s.x + ins * 2.2, iy = s.y + ins * 2.2, iw = w - ins * 4.4, ih = h - ins * 4.4;
    const roof = (fill: string) => {
      ctx.fillStyle = tc.dark; ctx.fillRect(ix, iy + z * 0.12, iw, ih);
      ctx.fillStyle = fill; ctx.fillRect(ix, iy, iw, ih);
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(ix, iy, iw, Math.max(1, z * 0.08));
    };
    if (b.complete === false) {
      // scaffolding: open frame and cross braces
      ctx.strokeStyle = tc.main; ctx.lineWidth = Math.max(1, z * 0.07);
      ctx.strokeRect(ix, iy, iw, ih);
      ctx.beginPath(); ctx.moveTo(ix, iy); ctx.lineTo(ix + iw, iy + ih); ctx.moveTo(ix + iw, iy); ctx.lineTo(ix, iy + ih); ctx.stroke();
    } else if (def.main) {
      roof(tc.main);
      ctx.fillStyle = tc.light; ctx.fillRect(ix + iw * 0.2, iy + ih * 0.2, iw * 0.6, ih * 0.6);
      ctx.fillStyle = tc.main;
      const rr = Math.min(iw, ih) * 0.22;
      poly(ctx, [0, 1, 2, 3, 4, 5].map((i) => [cx + Math.cos(i * 1.047 + 0.52) * rr, cy + Math.sin(i * 1.047 + 0.52) * rr]));
      ctx.fill();
      const tw = z * 0.7;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const tx = s.x + ins + dx * (w - ins * 2 - tw), ty = s.y + ins + dy * (h - ins * 2 - tw);
        ctx.fillStyle = tc.dark; ctx.fillRect(tx, ty + z * 0.1, tw, tw);
        ctx.fillStyle = tc.light; ctx.fillRect(tx, ty, tw, tw);
      }
    } else if (def.attack) {
      roof('#8d8576');
      const rr = Math.min(iw, ih) * 0.4;
      ctx.fillStyle = tc.dark; ctx.beginPath(); ctx.arc(cx, cy + z * 0.1, rr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = tc.main; ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.fill();
      const f = this.fired.get(b.id);
      const want = f && now - f.at < 3000 ? Math.atan2(f.y - (b.ty + b.h / 2), f.x - (b.tx + b.w / 2)) : (b.owner === 0 ? 0 : Math.PI) + Math.sin(now / 1500 + b.id) * 0.6;
      const a = this.turn(b.id, want, 0.25);
      const recoil = f && now - f.at < 120 ? -z * 0.15 : 0;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
      ctx.fillStyle = C.ink; ctx.fillRect(rr * 0.3 + recoil, -z * 0.13, rr * 1.35, z * 0.26);
      ctx.fillStyle = tc.light; ctx.fillRect(-rr * 0.45, -rr * 0.45, rr * 0.9, rr * 0.9);
      ctx.restore();
    } else if (def.heal) {
      roof('#eeeae0');
      const a = Math.min(iw, ih) * 0.6, th = a * 0.33;
      ctx.fillStyle = tc.main;
      ctx.fillRect(cx - a / 2, cy - th / 2, a, th);
      ctx.fillRect(cx - th / 2, cy - a / 2, th, a);
      const pulse = ((now / 1600 + b.id * 0.37) % 1);
      ctx.strokeStyle = C.heal; ctx.globalAlpha *= 0.5 * (1 - pulse); ctx.lineWidth = Math.max(1, z * 0.08);
      ctx.beginPath(); ctx.arc(cx, cy, z * (1 + pulse * 3), 0, Math.PI * 2); ctx.stroke();
    } else if (def.collector) {
      roof('#8d8576');
      const rr = Math.min(iw, ih) * 0.42;
      ctx.fillStyle = tc.dark; ctx.beginPath(); ctx.arc(cx, cy + z * 0.08, rr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = tc.main; ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = tc.light; ctx.lineWidth = Math.max(1.5, z * 0.12);
      const a0 = now / 330 + b.id;
      for (let i = 0; i < 3; i++) { const a = a0 + i * 2.094; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * rr * 0.8, cy + Math.sin(a) * rr * 0.8); ctx.stroke(); }
      ctx.fillStyle = C.gold; ctx.beginPath(); ctx.arc(cx, cy, rr * 0.28 * (1 + 0.15 * Math.sin(now / 160)), 0, Math.PI * 2); ctx.fill();
    } else if (def.produces.length) {
      roof(tc.main);
      ctx.strokeStyle = tc.dark; ctx.lineWidth = Math.max(1, z * 0.08);
      for (let i = 1; i < 6; i++) { const xx = ix + (iw * i) / 6; ctx.beginPath(); ctx.moveTo(xx, iy); ctx.lineTo(xx, iy + ih); ctx.stroke(); }
      ctx.fillStyle = C.ink; ctx.fillRect(cx - z * 0.35, iy + ih - z * 0.3, z * 0.7, z * 0.42);
    } else {
      roof(tc.main);
      ctx.fillStyle = tc.light;
      ctx.font = `bold ${Math.max(10, 0.8 * z)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(def.name.slice(0, 1), cx, cy + 1);
    }
    const hitAt = this.hit.get(b.id);
    if (hitAt !== undefined && now - hitAt < 70) { ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(s.x + ins, s.y + ins, w - ins * 2, h - ins * 2); }
    if (sel) { ctx.globalAlpha = 1; ctx.strokeStyle = SELECT_COLOR; ctx.lineWidth = 2; ctx.strokeRect(s.x + 1, s.y + 1, w - 2, h - 2); }
    ctx.restore();

    const reachR = def.attack?.range ?? def.heal?.radius;
    if (reachR !== undefined && sel && b.visible) {
      ctx.save();
      ctx.strokeStyle = def.attack ? 'rgba(200,60,40,0.7)' : 'rgba(30,140,70,0.7)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, (reachR + b.w / 2) * z, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if (b.visible && b.hp !== undefined) {
      if (b.hp < b.maxHp || sel) bar(ctx, s.x + 2, s.y - 7, w - 4, 4, b.hp / b.maxHp, tc.main);
      if (b.complete === false && b.buildProgress !== undefined) bar(ctx, s.x + 2, s.y + h + 2, w - 4, 4, b.buildProgress, '#e8e8e8');
      else if (b.queue && b.queue.length && b.produceProgress !== undefined) bar(ctx, s.x + 2, s.y + h + 2, w - 4, 4, b.produceProgress, C.gold);
    }
    if (sel && b.rally) {
      const rp = cam.toScreen(b.rally.x, b.rally.y);
      ctx.save();
      ctx.strokeStyle = 'rgba(40,120,30,0.8)';
      ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(rp.x, rp.y); ctx.stroke();
      ctx.restore();
      flag(ctx, rp.x, rp.y, SELECT_COLOR);
    }
  }

  // ---------- art test: baked sprites ----------

  /** What lies under a unit: shadow, selection ring, buff glows (drawn on the squashed ground). */
  private artUnitGround(r: RenderInput, u: ObsUnit, x: number, y: number, now: number): void {
    const { ctx, camera: cam } = this;
    const z = cam.zoom;
    const def = unitDef(r.obs, u.type);
    const s = cam.toScreen(x, y);
    const rad = def.radius * z;
    ctx.fillStyle = 'rgba(30,22,10,0.32)';
    ctx.beginPath(); ctx.ellipse(s.x + z * 0.06, s.y + z * 0.06, rad * 1.15, rad * 1.15, 0, 0, Math.PI * 2); ctx.fill();
    if (r.selection.has(u.id)) {
      ctx.strokeStyle = SELECT_COLOR; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, rad + 5, 0, Math.PI * 2); ctx.stroke();
    }
    if ((u.buffs ?? []).some((b) => Object.hasOwn(r.obs.content.skills, b))) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 110 + u.id);
      ctx.strokeStyle = C.gold; ctx.globalAlpha = 0.5 + 0.4 * pulse; ctx.lineWidth = Math.max(1.5, z * 0.09);
      ctx.beginPath(); ctx.arc(s.x, s.y, rad * 1.8, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (def.hero) {
      ctx.strokeStyle = C.gold; ctx.lineWidth = Math.max(1.5, z * 0.07);
      const a0 = now / 700;
      ctx.beginPath(); ctx.arc(s.x, s.y, rad * 1.5, a0, a0 + Math.PI * 1.5); ctx.stroke();
    }
  }

  private artUnit(r: RenderInput, u: ObsUnit, p: ObsUnit | undefined, x: number, y: number, now: number): void {
    const { ctx, camera: cam } = this;
    const skin = this.skin!;
    const z = cam.zoom;
    const def = unitDef(r.obs, u.type);
    const s = cam.toScreen(x, y);
    const moving = !!p && Math.hypot(u.x - p.x, u.y - p.y) > 1e-3;
    const f = this.fired.get(u.id);
    const aiming = f && now - f.at < 1200;
    const want = aiming ? Math.atan2(f!.y - u.y, f!.x - u.x) : moving ? Math.atan2(u.y - p!.y, u.x - p!.x) : (this.face.get(u.id) ?? (u.owner === 0 ? 0 : Math.PI));
    const face = this.turn(u.id, want, 0.3);
    const atk = skin.clipLength(u.type, 'attack', u.owner);
    const [clip, t] = f && now - f.at < atk * 1000 ? ['attack', (now - f.at) / 1000] : moving ? ['walk', now / 1000 + u.id * 0.37] : ['idle', now / 1000 + u.id * 0.53];
    const sp = skin.unit(u.type, u.owner, clip, t, face);
    if (!sp) return this.ground1(() => this.drawUnit(r, u, p, x, y, now));
    const hitAt = this.hit.get(u.id);
    this.blit(sp.s, s.x, s.y, z * sp.tiles, hitAt !== undefined && now - hitAt < 80);
    const top = s.y - (sp.height * this.rise() + def.radius * cam.tilt) * z;
    const rad = def.radius * z;
    if (u.hp < u.maxHp || r.selection.has(u.id)) bar(ctx, s.x - rad - 3, top - 8, rad * 2 + 6, 3, u.hp / u.maxHp, hpColor(u.hp / u.maxHp));
    if (u.heroLevel) {
      const bx = s.x + rad * 1.3, by = top - 4, br = Math.max(6, z * 0.26);
      ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = C.gold; ctx.font = `bold ${Math.round(br * 1.3)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(u.heroLevel), bx, by + 0.5);
    }
    const det = u.detachment ? r.detLabels.get(u.detachment) : undefined;
    if (det && z >= 12) {
      ctx.font = `bold ${Math.max(9, 0.42 * z)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.lineWidth = 3; ctx.strokeStyle = C.ink; ctx.strokeText(det, s.x, top - 10);
      ctx.fillStyle = '#f4f1c9'; ctx.fillText(det, s.x, top - 10);
    }
  }

  private artBuildingGround(r: RenderInput, b: Observation['buildings'][number]): void {
    const { ctx, camera: cam } = this;
    const z = cam.zoom;
    const s = cam.toScreen(b.tx, b.ty);
    ctx.fillStyle = 'rgba(30,22,10,0.28)';
    ctx.fillRect(s.x + z * 0.1, s.y + z * 0.15, b.w * z, b.h * z);
    const sel = r.selection.has(b.id);
    if (sel) { ctx.strokeStyle = SELECT_COLOR; ctx.lineWidth = 2; ctx.strokeRect(s.x - 2, s.y - 2, b.w * z + 4, b.h * z + 4); }
    const def: BuildingDef = buildingDef(r.obs, b.type);
    const reachR = def.attack?.range ?? def.heal?.radius;
    if (reachR !== undefined && sel && b.visible) {
      ctx.save();
      ctx.strokeStyle = def.attack ? 'rgba(200,60,40,0.7)' : 'rgba(30,140,70,0.7)';
      ctx.setLineDash([5, 5]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(s.x + (b.w * z) / 2, s.y + (b.h * z) / 2, (reachR + b.w / 2) * z, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if (sel && b.rally) {
      const rp = cam.toScreen(b.rally.x, b.rally.y);
      ctx.save();
      ctx.strokeStyle = 'rgba(40,120,30,0.8)'; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.moveTo(s.x + (b.w * z) / 2, s.y + (b.h * z) / 2); ctx.lineTo(rp.x, rp.y); ctx.stroke();
      ctx.restore();
      flag(ctx, rp.x, rp.y, SELECT_COLOR);
    }
  }

  private artBuilding(r: RenderInput, b: Observation['buildings'][number], now: number): void {
    const { ctx, camera: cam } = this;
    const skin = this.skin!;
    const z = cam.zoom;
    const f = this.fired.get(b.id);
    const atk = skin.clipLength(b.type, 'attack', b.owner);
    const [clip, t] = f && atk && now - f.at < atk * 1000 ? ['attack', (now - f.at) / 1000] : ['idle', now / 1000 + b.id * 0.41];
    const sp = skin.building(b.type, b.owner, clip, t);
    if (!sp) return this.ground1(() => this.drawBuilding(r, b, now));
    const c = cam.toScreen(b.tx + b.w / 2, b.ty + b.h / 2);
    const hitAt = this.hit.get(b.id);
    ctx.save();
    ctx.globalAlpha = !b.visible ? 0.55 : b.complete === false ? 0.35 + 0.6 * (b.buildProgress ?? 0) : 1;
    this.blit(sp.s, c.x, c.y, z * sp.tiles, hitAt !== undefined && now - hitAt < 70);
    ctx.restore();
    const s = cam.toScreen(b.tx, b.ty);
    const w = b.w * z;
    const top = c.y - (sp.height * this.rise() + (b.h / 2) * cam.tilt) * z;
    const sel = r.selection.has(b.id);
    if (b.visible && b.hp !== undefined) {
      if (b.hp < b.maxHp || sel) bar(ctx, s.x + 2, top - 8, w - 4, 4, b.hp / b.maxHp, team(b.owner).main);
      const bottom = c.y + (b.h / 2) * cam.tilt * z + 3;
      if (b.complete === false && b.buildProgress !== undefined) bar(ctx, s.x + 2, bottom, w - 4, 4, b.buildProgress, '#e8e8e8');
      else if (b.queue && b.queue.length && b.produceProgress !== undefined) bar(ctx, s.x + 2, bottom, w - 4, 4, b.produceProgress, C.gold);
    }
  }

  /**
   * A unit's death clip (it ends lying down, then fades), or a building sinking into the
   * ground behind its explosion.
   */
  private artDeath(e: Effect, now: number): void {
    const skin = this.skin!;
    const { ctx, camera: cam } = this;
    const age = now - e.born;
    if (age < 0 || age > e.life || !e.type) return;
    const fade = Math.min(1, Math.max(0, (e.life - age) / (e.life * 0.35)));
    const s = cam.toScreen(e.x1, e.y1);
    if (e.kind === 'wreck') {
      const sp = skin.unit(e.type, e.owner, 'death', age / 1000, e.angle ?? 0);
      if (!sp) return;
      ctx.save();
      ctx.globalAlpha = fade;
      this.blit(sp.s, s.x, s.y, cam.zoom * sp.tiles, false);
      ctx.restore();
      return;
    }
    const sp = skin.building(e.type, e.owner, 'idle', 0);
    if (!sp) return;
    const z = cam.zoom;
    const k = Math.min(1, age / (e.life * 0.75));
    const drop = k * k * sp.height * z * this.rise();
    const shake = (1 - k) * Math.sin(age / 18) * z * 0.05;
    // Clip at the footprint's front edge so it sinks into the ground instead of sliding down.
    const front = s.y + ((e.y2 ?? 2) / 2) * cam.tilt * z;
    ctx.save();
    ctx.beginPath();
    ctx.rect(s.x - 1e4, front - 2e4, 2e4, 2e4);
    ctx.clip();
    ctx.globalAlpha = Math.min(1, fade * 1.5) * 0.95;
    ctx.filter = 'brightness(0.55) saturate(0.6)';
    this.blit(sp.s, s.x + shake, s.y + drop, z * sp.tiles, false);
    ctx.filter = 'none';
    ctx.restore();
  }

  /** Draw a sprite with its ground point at (x, y); pxPerUnit is screen pixels per model unit. */
  private blit(sp: { img: HTMLCanvasElement; ax: number; ay: number; ppu: number }, x: number, y: number, pxPerUnit: number, flash: boolean): void {
    const ctx = this.ctx;
    const f = pxPerUnit / sp.ppu;
    ctx.imageSmoothingEnabled = this.skin?.look !== 'pixel';
    if (flash) ctx.filter = 'brightness(1.8)';
    ctx.drawImage(sp.img, x - sp.ax * f, y - sp.ay * f, sp.img.width * f, sp.img.height * f);
    if (flash) ctx.filter = 'none';
    ctx.imageSmoothingEnabled = true;
  }

  /** Run a shape-drawing fallback on the squashed ground (a type with no model yet). */
  private ground1(fn: () => void): void {
    const k = this.camera.tilt;
    if (k === 1) return fn();
    const ctx = this.ctx;
    ctx.save(); ctx.scale(1, k); this.camera.tilt = 1;
    try { fn(); } finally { this.camera.tilt = k; ctx.restore(); }
  }

  /** Smoothly turn the stored facing of `id` towards `want`. */
  private turn(id: number, want: number, rate: number): number {
    let a = this.face.get(id);
    if (a === undefined) a = want;
    let d = want - a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    a += d * rate;
    this.face.set(id, a);
    return a;
  }

  /**
   * Squad mission creatures: bugs, told apart by shape (until their models are made). A lurker
   * still buried shows as a mound of disturbed ground.
   */
  private drawCreature(u: ObsUnit, kind: string, s: { x: number; y: number }, rad: number, face: number, moving: boolean, now: number): void {
    const ctx = this.ctx;
    ctx.save();
    if (u.burrowed) {
      const wob = Math.sin(now / 300 + u.id) * 0.06;
      ctx.fillStyle = 'rgba(92,70,44,0.85)';
      ctx.beginPath(); ctx.ellipse(s.x, s.y, rad * (1.3 + wob), rad * (0.9 - wob), 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(40,28,16,0.9)'; ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = i * 1.6 + u.id;
        ctx.moveTo(s.x + Math.cos(a) * rad * 0.2, s.y + Math.sin(a) * rad * 0.15);
        ctx.lineTo(s.x + Math.cos(a) * rad * 1.1, s.y + Math.sin(a) * rad * 0.75);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }
    const big = kind === 'hunter' ? 1.7 : kind === 'brute' || kind === 'turret' ? (u.type === 'titan' ? 2.8 : 2) : 1;
    const R = rad * big;
    ctx.translate(s.x, s.y);
    ctx.fillStyle = 'rgba(30,15,10,0.3)';
    ctx.beginPath(); ctx.ellipse(R * 0.1, R * 0.15, R * 1.15, R * 0.85, 0, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(face);
    if (kind === 'turret') { this.drawMortar(R, now, u.id); ctx.restore(); return; }
    // Legs (scuttling while it moves).
    const step = moving ? Math.sin(now / 60 + u.id) * 0.35 : 0;
    ctx.strokeStyle = '#2a1410'; ctx.lineWidth = Math.max(1.2, R * 0.12); ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = -1; i <= 1; i++) for (const side of [-1, 1]) {
      const bx = i * R * 0.45, by = side * R * 0.35;
      const k = (i + side) % 2 === 0 ? step : -step;
      ctx.moveTo(bx, by); ctx.lineTo(bx + R * (0.25 + k), by + side * R * 0.75);
    }
    ctx.stroke();
    const LOOKS: Record<string, [string, string]> = {
      spitter: ['#7d8a2c', '#c9d65a'], lurker: ['#6b4a2e', '#a77a4c'], hunter: ['#3a1616', '#b0302a'], stinger: ['#3c3f66', '#9aa6ff'],
      bloater: ['#3e3530', '#ff9a3c'], webber: ['#8a7f96', '#d8d0e8'], brute: ['#1c1b22', '#e8e0cc'],
    };
    const [body, shellHi] = LOOKS[kind] ?? ['#8c2a20', '#d0503c'];
    ctx.fillStyle = body; ctx.strokeStyle = '#1a0c08'; ctx.lineWidth = Math.max(1, R * 0.08);
    if (kind === 'bloater') {
      // A round charred sac; the cracks in its belly glow and pulse (faster when close to bursting is shown by its warning circle).
      const pulse = 0.55 + 0.45 * Math.sin(now / 180 + u.id);
      ctx.beginPath(); ctx.arc(-R * 0.1, 0, R * 0.85, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = shellHi; ctx.globalAlpha = pulse; ctx.lineWidth = Math.max(1.2, R * 0.12);
      ctx.beginPath(); ctx.moveTo(-R * 0.6, -R * 0.2); ctx.lineTo(-R * 0.2, 0.05 * R); ctx.lineTo(R * 0.2, -R * 0.25);
      ctx.moveTo(-R * 0.45, R * 0.4); ctx.lineTo(-R * 0.05, R * 0.3); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = body; ctx.beginPath(); ctx.arc(R * 0.7, 0, R * 0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (kind === 'webber') {
      // A lean pale body; spindles on its back.
      ctx.beginPath(); ctx.ellipse(-R * 0.25, 0, R * 0.7, R * 0.45, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(R * 0.55, 0, R * 0.28, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = shellHi;
      for (const [dx, dy] of [[-0.5, -0.18], [-0.2, 0.2], [-0.05, -0.15]]) { ctx.beginPath(); ctx.ellipse(dx! * R, dy! * R, R * 0.16, R * 0.07, now / 200 + dx!, 0, Math.PI * 2); ctx.fill(); }
    } else if (kind === 'brute') {
      // A broad black shell; two ivory hammers held out in front.
      ctx.beginPath(); ctx.ellipse(-R * 0.15, 0, R * 0.75, R * 0.62, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = shellHi;
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.ellipse(R * 0.55, side * R * 0.5, R * 0.32, R * 0.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = body; ctx.beginPath(); ctx.arc(R * 0.5, 0, R * 0.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (kind === 'stinger') {
      // A narrow body with a long spine raised over its back, pointing forward (where it shoots).
      ctx.beginPath(); ctx.ellipse(-R * 0.15, 0, R * 0.75, R * 0.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(R * 0.6, 0, R * 0.28, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = shellHi;
      ctx.beginPath(); ctx.moveTo(-R * 0.9, -R * 0.08); ctx.lineTo(R * 1.25, 0); ctx.lineTo(-R * 0.9, R * 0.08); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = shellHi; ctx.lineWidth = Math.max(1, R * 0.06);
      ctx.beginPath(); for (let i = 0; i < 3; i++) { const x = -R * (0.55 - i * 0.3); ctx.moveTo(x, -R * 0.36); ctx.lineTo(x, R * 0.36); } ctx.stroke();
    } else if (kind === 'spitter') {
      // A swollen acid sac behind a small head.
      ctx.beginPath(); ctx.ellipse(-R * 0.25, 0, R * 0.75, R * 0.65, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = shellHi;
      for (const [dx, dy] of [[-0.4, -0.2], [-0.1, 0.25], [-0.55, 0.2]]) { ctx.beginPath(); ctx.arc(dx! * R, dy! * R, R * 0.13, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillStyle = body; ctx.beginPath(); ctx.arc(R * 0.6, 0, R * 0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {
      // Segmented body, longer for the lurker, spiked for the hunter.
      const len = kind === 'lurker' ? 1.25 : 1;
      ctx.beginPath(); ctx.ellipse(-R * 0.2 * len, 0, R * 0.7 * len, R * 0.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(R * 0.55, 0, R * 0.38, R * 0.34, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = shellHi; ctx.lineWidth = Math.max(1, R * 0.07);
      ctx.beginPath();
      for (let i = 0; i < 3; i++) { const x = -R * (0.6 - i * 0.35) * len; ctx.moveTo(x, -R * 0.42); ctx.quadraticCurveTo(x + R * 0.12, 0, x, R * 0.42); }
      ctx.stroke();
      if (kind === 'hunter') {
        ctx.fillStyle = shellHi;
        for (let i = 0; i < 4; i++) for (const side of [-1, 1]) {
          const x = -R * 0.7 + i * R * 0.4;
          ctx.beginPath(); ctx.moveTo(x - R * 0.1, side * R * 0.45); ctx.lineTo(x, side * R * 0.75); ctx.lineTo(x + R * 0.1, side * R * 0.45); ctx.fill();
        }
      }
    }
    // Mandibles.
    ctx.strokeStyle = '#1a0c08'; ctx.lineWidth = Math.max(1.2, R * 0.1);
    ctx.beginPath();
    ctx.moveTo(R * 0.85, -R * 0.15); ctx.quadraticCurveTo(R * 1.2, -R * 0.25, R * 1.15, 0);
    ctx.moveTo(R * 0.85, R * 0.15); ctx.quadraticCurveTo(R * 1.2, R * 0.25, R * 1.15, 0);
    ctx.stroke();
    ctx.restore();
  }

  /** The mortar: a low fortress shell pressed to the ground, a glowing purple barrel toward where it aims. */
  private drawMortar(R: number, now: number, id: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#5a3a22'; ctx.strokeStyle = '#1a0c08'; ctx.lineWidth = Math.max(1, R * 0.07);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ctx.lineTo(Math.cos(a) * R * 0.85, Math.sin(a) * R * 0.75); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#8a5a34';
    ctx.beginPath(); ctx.ellipse(-R * 0.15, 0, R * 0.5, R * 0.45, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const pulse = 0.6 + 0.4 * Math.sin(now / 260 + id);
    ctx.fillStyle = '#5a2a5e'; ctx.beginPath(); ctx.ellipse(R * 0.35, 0, R * 0.55, R * 0.22, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = pulse; ctx.fillStyle = '#d27ae0';
    ctx.beginPath(); ctx.arc(R * 0.85, 0, R * 0.14, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  private drawUnit(r: RenderInput, u: ObsUnit, p: ObsUnit | undefined, x: number, y: number, now: number): void {
    const { ctx, camera: cam } = this;
    const z = cam.zoom, obs = r.obs;
    const def = unitDef(obs, u.type);
    const look = lookOf(def);
    const tc = team(u.owner);
    const s = cam.toScreen(x, y);
    const rad = def.radius * z; // exactly the collision radius
    const moving = !!p && Math.hypot(u.x - p.x, u.y - p.y) > 1e-3;
    const f = this.fired.get(u.id);
    const aiming = f && now - f.at < 1200;
    const want = aiming ? Math.atan2(f!.y - u.y, f!.x - u.x) : moving ? Math.atan2(u.y - p!.y, u.x - p!.x) : (this.face.get(u.id) ?? (u.owner === 0 ? 0 : Math.PI));
    const face = this.turn(u.id, want, 0.3);
    const sel = r.selection.has(u.id);
    if (def.creature) return this.drawCreature(u, def.creature.look ?? def.creature.kind, s, rad, face, moving, now);

    ctx.save();
    // shadow
    ctx.fillStyle = 'rgba(40,30,15,0.3)';
    ctx.beginPath(); ctx.ellipse(s.x + z * 0.08, s.y + z * 0.12, rad * 1.05, rad * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    if (sel) {
      ctx.strokeStyle = SELECT_COLOR; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(s.x, s.y + rad * 0.15, rad + 4, (rad + 4) * 0.8, 0, 0, Math.PI * 2); ctx.stroke();
    }
    // Skill buffs only (statuses such as status:stun have their own marks, skill-fx.ts).
    const skillBuffs = (u.buffs ?? []).filter((b) => Object.hasOwn(r.obs.content.skills, b));
    if (skillBuffs.length) {
      // Damage taken down: a pale shield bubble. Anything else (hits harder, moves faster): a gold glow.
      const shield = skillBuffs.some((b) => (r.obs.content.skills[b]?.p.damageTakenMult ?? 1) < 1);
      const boost = skillBuffs.some((b) => (r.obs.content.skills[b]?.p.damageTakenMult ?? 1) >= 1);
      const pulse = 0.5 + 0.5 * Math.sin(now / 110 + u.id);
      if (boost) {
        const g = ctx.createRadialGradient(s.x, s.y, rad * 0.4, s.x, s.y, rad * 2.1);
        g.addColorStop(0, 'rgba(255,200,61,0.42)'); g.addColorStop(1, 'rgba(255,200,61,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(s.x, s.y, rad * 2.1, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = C.gold; ctx.globalAlpha = 0.6 + 0.35 * pulse; ctx.lineWidth = Math.max(1.5, z * 0.09);
        ctx.beginPath(); ctx.arc(s.x, s.y, rad * 1.75, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (shield) {
        ctx.fillStyle = 'rgba(160,215,255,0.22)'; ctx.strokeStyle = 'rgba(200,235,255,0.9)';
        ctx.lineWidth = Math.max(1.5, z * 0.08 + pulse);
        ctx.beginPath(); ctx.arc(s.x, s.y, rad * 1.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    if (look.hero) {
      ctx.strokeStyle = C.gold; ctx.lineWidth = Math.max(1.5, z * 0.07);
      const a0 = now / 700;
      ctx.beginPath(); ctx.arc(s.x, s.y, rad * 1.4, a0, a0 + Math.PI * 1.5); ctx.stroke();
    }
    if (this.bodies?.(u)) {
      ctx.restore();
      return;
    }
    const bob = moving ? Math.sin(now / 70 + u.id) * 0.05 : 0;
    ctx.translate(s.x, s.y - bob * z * 0.3);
    ctx.rotate(face);
    if (look.pack) { ctx.fillStyle = tc.dark; ctx.fillRect(-rad * 1.15, -rad * 0.55, rad * 0.5, rad * 1.1); }
    const recoil = f && now - f.at < 100 ? -rad * 0.25 : 0;
    if (look.gun) { ctx.fillStyle = C.ink; ctx.fillRect(rad * 0.3 + recoil, (-look.gunW * z) / 2, look.gun * z + rad * 0.5, look.gunW * z); }
    if (look.blade) {
      const k = f ? (now - f.at) / 240 : 1;
      const swing = k < 1 ? Math.sin(k * Math.PI) * 1.2 : 0;
      ctx.save(); ctx.rotate(-0.6 + swing);
      ctx.fillStyle = '#e9edf2';
      poly(ctx, [[rad * 0.6, rad * 0.55], [rad * 1.9, rad * 0.25], [rad * 0.6, rad * 0.85]]); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = tc.dark;
    ctx.save(); ctx.translate(0, z * 0.04); bodyPath(ctx, look.shape, rad); ctx.fill(); ctx.restore();
    const hitAt = this.hit.get(u.id);
    ctx.fillStyle = hitAt !== undefined && now - hitAt < 60 ? tc.light : tc.main;
    bodyPath(ctx, look.shape, rad); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = Math.max(1, z * 0.045);
    bodyPath(ctx, look.shape, rad); ctx.stroke();
    ctx.fillStyle = tc.light;
    ctx.beginPath(); ctx.arc(rad * 0.1, 0, rad * 0.42, 0, Math.PI * 2); ctx.fill();
    if (look.hero && look.shape === 'circle') {
      ctx.fillStyle = C.gold;
      poly(ctx, Array.from({ length: 10 }, (_, i) => { const rr = i % 2 ? rad * 0.2 : rad * 0.48; const a = i * 0.628 - Math.PI / 2 - face; return [rad * 0.1 + Math.cos(a) * rr, Math.sin(a) * rr] as [number, number]; }));
      ctx.fill();
    } else if (look.hero) { ctx.fillStyle = C.gold; ctx.fillRect(rad * 0.5, -rad * 0.6, rad * 0.2, rad * 1.2); }
    if (recoil && look.gun) {
      const m = rad + look.gun * z;
      ctx.fillStyle = '#fff2a8';
      poly(ctx, [[m, 0], [m + z * 0.3, -z * 0.11], [m + z * 0.45, 0], [m + z * 0.3, z * 0.11]]); ctx.fill();
    }
    ctx.restore();

    if (u.heroLevel) {
      const bx = s.x + rad * 1.1, by = s.y - rad * 1.1, br = Math.max(6, z * 0.26);
      ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = C.gold; ctx.font = `bold ${Math.round(br * 1.3)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(u.heroLevel), bx, by + 0.5);
    }
    if (u.hp < u.maxHp || sel) bar(ctx, s.x - rad - 3, s.y - rad - 8, rad * 2 + 6, 3, u.hp / u.maxHp, hpColor(u.hp / u.maxHp));
    const det = u.detachment ? r.detLabels.get(u.detachment) : undefined;
    if (det && z >= 12) {
      ctx.font = `bold ${Math.max(9, 0.42 * z)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.lineWidth = 3; ctx.strokeStyle = C.ink; ctx.strokeText(det, s.x, s.y - rad - 9);
      ctx.fillStyle = '#f4f1c9'; ctx.fillText(det, s.x, s.y - rad - 9);
    }
  }

  private drawEffects(r: RenderInput, now: number): void {
    const { ctx, camera: cam } = this;
    const z = cam.zoom;
    this.effects = this.effects.filter((e) => now - e.born < e.life);
    for (const e of this.effects) {
      const age = now - e.born;
      if (age < 0) continue;
      if (this.skin && (e.kind === 'wreck' || e.kind === 'collapse')) continue;
      const a = age / e.life, k = 1 - a;
      const p1 = cam.toScreen(e.x1, e.y1), p2 = cam.toScreen(e.x2, e.y2);
      ctx.save();
      switch (e.kind) {
        case 'shot': {
          const g = ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y);
          g.addColorStop(0, 'rgba(255,255,255,0)');
          g.addColorStop(1, '#fff4c2');
          ctx.strokeStyle = g; ctx.globalAlpha = k; ctx.lineWidth = Math.max(1, z * 0.07);
          ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
          break;
        }
        case 'melee':
          ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = k; ctx.lineWidth = Math.max(1.5, z * 0.1);
          ctx.beginPath(); ctx.arc(p2.x, p2.y, z * 0.5, (e.angle ?? 0) - 2.2 + a, (e.angle ?? 0) - 0.4 + a); ctx.stroke();
          break;
        case 'blast': case 'boom': {
          const R = (e.r ?? 1) * z * (0.35 + 0.65 * Math.sqrt(a));
          ctx.globalAlpha = k;
          ctx.fillStyle = '#5a4a3a'; ctx.beginPath(); ctx.arc(p1.x, p1.y, R, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ff8a2a'; ctx.beginPath(); ctx.arc(p1.x, p1.y, R * (0.85 - a * 0.5), 0, Math.PI * 2); ctx.fill();
          if (a < 0.5) { ctx.fillStyle = '#ffe9a0'; ctx.beginPath(); ctx.arc(p1.x, p1.y, R * (0.5 - a), 0, Math.PI * 2); ctx.fill(); }
          break;
        }
        case 'shock':
          ctx.strokeStyle = '#fff6dc'; ctx.globalAlpha = k * 0.8; ctx.lineWidth = z * 0.15 * k + 1;
          ctx.beginPath(); ctx.arc(p1.x, p1.y, (e.r ?? 1) * z * a, 0, Math.PI * 2); ctx.stroke();
          break;
        case 'wreck': {
          const look = e.look!, tc = team(e.owner), rad = (e.r ?? 0.3) * z, sq = Math.min(1, age / 350);
          ctx.translate(p1.x, p1.y); ctx.rotate((e.angle ?? 0) + sq * 1.1);
          ctx.globalAlpha = Math.min(1, k * 2) * (1 - sq * 0.4);
          ctx.scale(1 + sq * 0.25, 1 - sq * 0.45);
          ctx.fillStyle = sq < 1 ? tc.dark : '#4b4538';
          bodyPath(ctx, look.shape, rad); ctx.fill();
          break;
        }
        case 'debris': {
          const sec = age / 1000;
          const x = e.x1 + (e.vx ?? 0) * Math.min(sec, 0.5) * (1 - Math.min(sec, 0.5)), y = e.y1 + (e.vy ?? 0) * Math.min(sec, 0.5) * (1 - Math.min(sec, 0.5));
          const zz = Math.max(0, 3 * sec - 9 * sec * sec);
          const sp = cam.toScreen(x, y - zz * 0.4);
          ctx.globalAlpha = Math.min(1, k * 2.5);
          ctx.fillStyle = (e.seed ?? 0) < 0.5 ? '#3c352c' : '#7d705c';
          const q = Math.max(1.5, z * 0.11);
          ctx.fillRect(sp.x - q / 2, sp.y - q / 2, q, q);
          break;
        }
        case 'pulse': {
          const tc = team(e.owner), R = (e.r ?? 1) * z * Math.sqrt(a);
          ctx.globalAlpha = k * 0.9; ctx.strokeStyle = C.gold; ctx.lineWidth = Math.max(2, z * 0.16 * k + 1);
          ctx.beginPath(); ctx.arc(p1.x, p1.y, R, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = k * 0.18; ctx.fillStyle = tc.light;
          ctx.beginPath(); ctx.arc(p1.x, p1.y, R, 0, Math.PI * 2); ctx.fill();
          // Where the aura ends: a faint ring at the full radius for the whole pulse.
          ctx.globalAlpha = k * 0.5; ctx.setLineDash([z * 0.3, z * 0.25]); ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(p1.x, p1.y, (e.r ?? 1) * z, 0, Math.PI * 2); ctx.stroke();
          break;
        }
        case 'label': {
          const size = Math.max(13, Math.round(z * 0.55));
          ctx.globalAlpha = Math.min(1, k * 2.5);
          ctx.font = `700 ${size}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
          const yy = p1.y - z * (1.1 + a * 0.9);
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(20,18,14,0.85)'; ctx.strokeText(e.text ?? '', p1.x, yy);
          ctx.fillStyle = C.gold; ctx.fillText(e.text ?? '', p1.x, yy);
          break;
        }
        case 'spark': {
          const q = Math.max(3, z * 0.16), yy = p1.y - z * (0.7 + a * 0.9);
          ctx.globalAlpha = k; ctx.strokeStyle = C.gold; ctx.lineWidth = Math.max(2, z * 0.08);
          ctx.beginPath(); ctx.moveTo(p1.x - q, yy + q * 0.6); ctx.lineTo(p1.x, yy - q * 0.4); ctx.lineTo(p1.x + q, yy + q * 0.6); ctx.stroke();
          break;
        }
        case 'streak': {
          const g = ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y);
          g.addColorStop(0, 'rgba(255,200,61,0)'); g.addColorStop(1, `rgba(255,236,170,${0.9 * k})`);
          ctx.strokeStyle = g; ctx.lineWidth = Math.max(3, z * 0.35 * k); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
          break;
        }
        case 'heal': {
          const q = Math.max(2, z * 0.11), yy = p1.y - z * (0.5 + a * 0.7);
          ctx.globalAlpha = k; ctx.fillStyle = C.heal;
          ctx.fillRect(p1.x - q * 1.5, yy - q / 2, q * 3, q); ctx.fillRect(p1.x - q / 2, yy - q * 1.5, q, q * 3);
          break;
        }
        case 'smoke':
          ctx.globalAlpha = 0.35 * k; ctx.fillStyle = '#6b665c';
          ctx.beginPath(); ctx.arc(p1.x, p1.y - a * z * 0.9, (e.r ?? 0.6) * z * (0.6 + a), 0, Math.PI * 2); ctx.fill();
          break;
        default:
          ctx.strokeStyle = e.kind === 'moveMark' ? SELECT_COLOR : '#ff5a4e';
          ctx.globalAlpha = k; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(p1.x, p1.y, (0.2 + a * 0.6) * z, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
  }
}

function hpColor(f: number): string {
  return f > 0.5 ? '#5ee07a' : f > 0.25 ? '#ffc83d' : '#ff5a4a';
}

function bar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, f: number, col: string): void {
  ctx.fillStyle = 'rgba(20,18,15,0.75)';
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = col;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, f)), h);
}

function flag(ctx: CanvasRenderingContext2D, x: number, y: number, col: string): void {
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 14); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y - 14); ctx.lineTo(x + 9, y - 10); ctx.lineTo(x, y - 6); ctx.fill();
}

/** Minimap: terrain, fog, points, buildings, units and the camera frame. */
/** A minimap's ground and fog, kept until they change (they were redone every frame before). */
const minimapBase = new WeakMap<HTMLCanvasElement, { cv: HTMLCanvasElement; img: ImageData; px: Uint32Array; vision: Uint8Array; terrain: Uint8Array | number[]; reveal: boolean; look: string }>();

/** `look`: the battlefield's own ground and rock colours ("#rrggbb"), so the small map matches the field. */
export function renderMinimap(canvas: HTMLCanvasElement, obs: Observation, cam: Camera, revealAll: boolean, look: { ground: string; rock: string } | null = null): void {
  const g = canvas.getContext('2d')!;
  const { width, height, terrain } = obs.map;
  const sx = canvas.width / width;
  const sy = canvas.height / height;
  let base = minimapBase.get(canvas);
  const v = obs.vision;
  const lookKey = look ? look.ground + look.rock : '';
  let same = !!base && base.img.width === canvas.width && base.img.height === canvas.height && base.terrain === terrain && base.reveal === revealAll && base.vision.length === v.length && base.look === lookKey;
  if (same) for (let i = 0; i < v.length; i++) if (base!.vision[i] !== v[i]) { same = false; break; }
  if (!same) {
    if (!base || base.img.width !== canvas.width || base.img.height !== canvas.height || base.vision.length !== v.length) {
      const img = g.createImageData(canvas.width, canvas.height);
      const cv = document.createElement('canvas');
      cv.width = canvas.width; cv.height = canvas.height;
      base = { cv, img, px: new Uint32Array(img.data.buffer), vision: new Uint8Array(v.length), terrain, reveal: revealAll, look: lookKey };
      minimapBase.set(canvas, base);
    }
    base.vision.set(v); base.terrain = terrain; base.reveal = revealAll; base.look = lookKey;
    const rgb = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] as const;
    const floor = look ? rgb(look.ground) : ([203, 187, 145] as const), stone = look ? rgb(look.rock) : ([118, 109, 94] as const);
    const le = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
    const pack = (r: number, gg: number, b: number) => (le ? (255 << 24) | (b << 16) | (gg << 8) | r : (r << 24) | (gg << 16) | (b << 8) | 255) >>> 0;
    for (let py = 0; py < canvas.height; py++)
      for (let px = 0; px < canvas.width; px++) {
        const tx = Math.floor(px / sx);
        const ty = Math.floor(py / sy);
        const i = ty * width + tx;
        const t = revealAll ? VISIBLE : v[i];
        let [r, gg, b] = terrain[i] === 1 ? stone : floor;
        if (t === UNEXPLORED) { r = 18; gg = 20; b = 28; }
        else if (t !== VISIBLE) { r = Math.round(r * 0.5); gg = Math.round(gg * 0.5); b = Math.round(b * 0.55); }
        base.px[py * canvas.width + px] = pack(r, gg, b);
      }
    base.cv.getContext('2d')!.putImageData(base.img, 0, 0);
  }
  g.drawImage(base!.cv, 0, 0);
  g.font = '700 10px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  obs.points.forEach((p, i) => {
    g.fillStyle = playerColor(p.owner);
    g.fillRect(p.x * sx - 3, p.y * sy - 3, 6, 6);
    // The point's letter beside it: orders and the AI logs name points by letter.
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(0,0,0,0.8)';
    g.strokeText(String.fromCharCode(65 + i), p.x * sx + 9, p.y * sy - 1);
    g.fillStyle = p.owner === null ? '#f4f1c9' : playerColor(p.owner);
    g.fillText(String.fromCharCode(65 + i), p.x * sx + 9, p.y * sy - 1);
  });
  for (const b of obs.buildings) {
    g.fillStyle = team(b.owner).dark;
    g.globalAlpha = b.visible ? 1 : 0.5;
    g.fillRect(b.tx * sx, b.ty * sy, b.w * sx, b.h * sy);
    g.globalAlpha = 1;
  }
  for (const u of obs.units) {
    g.fillStyle = team(u.owner).dark;
    g.fillRect(u.x * sx - 1.5, u.y * sy - 1.5, 3, 3);
  }
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1;
  g.strokeRect(cam.x * sx, cam.y * sy, (cam.viewW / cam.zoom) * sx, cam.viewH * cam.perPxY * sy);
}
