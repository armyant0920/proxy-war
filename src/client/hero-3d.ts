// Live 3D bodies for the hero test area. RTS units are baked to small sprites; a hero that one
// person plays up close is drawn live instead: it turns smoothly toward where it aims, its legs
// run while its arms play a skill, it flinches when hit and sways when stunned. Obstacles stand
// up as 3D models too. Reads observations only (and events, for when to play a clip).
import { build, dispose, layer, mergeByBone, mergeStatic, pose, THREE, type ModelDef } from '../art/rig';
import { defaultModels } from '../art/bake';
import { heroModels } from '../art/heroes';
import type { Observation, ObsUnit, ShotEvent } from '../sim/index';
import { unitDef, VISIBLE } from '../sim/index';
import { Camera, playerColor } from './view';
import { CREATURE_SIZE, CreatureBatch } from './creature-3d';
import { glDraws, glProbe, Soft3D, type GlProbe } from '../art/soft-3d';
import { creatureModels } from '../art/heroes';
import { Tracers, type Muzzle } from './tracers-3d';

/** A creature drawn in a batch: what it looks like now (where it faces, what it is doing). */
/** How long a bug's flinch and blink last after a hit (ms). */
const FLINCH_MS = 140;

/** How big a kind is drawn against the room it takes (1: as its radius says). A lane's troops are drawn
 *  smaller than the room they keep, so a melee reads as soldiers and not as one heap, and a hero stands out. */
const BODY_SIZE: Record<string, number> = { lane_blade: 0.78, lane_gunner: 0.78, lane_siege: 0.9 };
interface Bug { look: string; scale: number; face: number; action: number | null; moving: number; x: number; y: number; dead: number | null; height: number }

/** Models for unit types: the hero test area's own (with the character editor's edits), then the 未來戰爭 set for RTS units. */
export function labModels(): Record<string, ModelDef> {
  const h = heroModels();
  const grim = defaultModels('grim').units;
  // Lane games (v0.63) borrow what there is until they have models of their own: the squad's
  // trooper for the hero, the 未來戰爭 soldiers for the troops (docs/hero-lanes.md lists what is wanted).
  return { ...grim, trooper: h.trooper!, trooper_follow: h.trooper!, dummy: h.dummy!, striker: h.trooper!, lane_blade: grim.assault!, lane_gunner: grim.rifleman!, lane_siege: grim.heavy! };
}

/** Models for the buildings of a lane game, borrowed from the 未來戰爭 set (a tower, a barracks for the fort, the HQ for the base). */
function laneBuildingModels(): Record<string, ModelDef> {
  const b = defaultModels('grim').buildings;
  return { lane_tower: b.tower!, lane_fort: b.barracks!, lane_base: b.hq! };
}

const PROP_MODELS: Record<string, ModelDef> = {
  rocks: {
    palette: { a: '#8d877b', b: '#6d685f', c: '#a39d90' },
    parts: [
      { shape: 'rock', size: [0.62, 0.5, 0.58], at: [-0.12, 0.22, -0.06], color: 'a', detail: 0 },
      { shape: 'rock', size: [0.5, 0.4, 0.46], at: [0.2, 0.18, 0.14], color: 'b', detail: 0 },
      { shape: 'rock', size: [0.36, 0.32, 0.34], at: [0.12, 0.42, -0.12], color: 'c', detail: 0 },
      { shape: 'rock', size: [0.3, 0.22, 0.28], at: [-0.28, 0.1, 0.26], color: 'b', detail: 0 },
    ],
  },
  cover: {
    palette: { bag: '#b39d6e', bag2: '#9c8a62', tie: '#5e5238' },
    parts: [
      ...[-0.75, -0.25, 0.25, 0.75].map((x) => ({ shape: 'capsule' as const, size: [0.17, 0.22], at: [x, 0.17, 0] as [number, number, number], rot: [0, 0, 90] as [number, number, number], color: 'bag' })),
      ...[-0.5, 0, 0.5].map((x) => ({ shape: 'capsule' as const, size: [0.16, 0.22], at: [x, 0.46, 0] as [number, number, number], rot: [0, 0, 90] as [number, number, number], color: 'bag2' })),
      ...[-0.25, 0.25].map((x) => ({ shape: 'capsule' as const, size: [0.15, 0.2], at: [x, 0.72, 0.02] as [number, number, number], rot: [0, 0, 90] as [number, number, number], color: 'bag' })),
    ],
  },
  hive: {
    // A mound of flesh with glowing openings and bone spikes (2×2 tiles).
    palette: { flesh: '#5a2a4a', flesh2: '#7a3a62', glow: '#c8ff5a', bone: '#d8cdb0' },
    parts: [
      { shape: 'rock', size: [1.75, 0.95, 1.65], at: [0, 0.42, 0], color: 'flesh', detail: 1 },
      { shape: 'rock', size: [1.15, 0.75, 1.05], at: [0.1, 0.95, -0.05], color: 'flesh2', detail: 1 },
      { shape: 'sphere', size: [0.2], at: [0.55, 0.7, 0.62], color: 'glow' },
      { shape: 'sphere', size: [0.17], at: [-0.6, 0.62, 0.5], color: 'glow' },
      { shape: 'sphere', size: [0.22], at: [0.05, 1.25, 0.35], color: 'glow' },
      { shape: 'cone', size: [0.1, 0.7], at: [-0.7, 1.05, -0.35], rot: [0, 0, 25], color: 'bone' },
      { shape: 'cone', size: [0.09, 0.6], at: [0.72, 0.95, -0.3], rot: [0, 0, -25], color: 'bone' },
      { shape: 'cone', size: [0.1, 0.8], at: [-0.1, 1.45, -0.4], rot: [-15, 0, 0], color: 'bone' },
    ],
  },
  gas: {
    palette: { red: '#b8382a', band: '#f2c230', cap: '#8f8a80' },
    parts: [
      { shape: 'cyl', size: [0.26, 0.62], at: [0, 0.31, 0], color: 'red' },
      { shape: 'cyl', size: [0.27, 0.1], at: [0, 0.42, 0], color: 'band' },
      { shape: 'cyl', size: [0.27, 0.1], at: [0, 0.2, 0], color: 'band' },
      { shape: 'cyl', size: [0.1, 0.12], at: [0, 0.67, 0], color: 'cap' },
    ],
  },
  crate: {
    palette: { wood: '#9a6a3a', dark: '#5a3a1e', metal: '#6b6f74' },
    parts: [
      { shape: 'box', size: [0.74, 0.7, 0.74], at: [0, 0.35, 0], color: 'wood', round: 0.03 },
      { shape: 'box', size: [0.78, 0.08, 0.78], at: [0, 0.68, 0], color: 'dark', round: 0.02 },
      { shape: 'box', size: [0.78, 0.08, 0.78], at: [0, 0.04, 0], color: 'dark', round: 0.02 },
      { shape: 'box', size: [0.08, 0.66, 0.08], at: [0.35, 0.35, 0.35], color: 'metal', mirror: true },
      { shape: 'box', size: [0.08, 0.66, 0.08], at: [0.35, 0.35, -0.35], color: 'metal', mirror: true },
    ],
  },
};

interface Body {
  /** 0..1: how far over it lies (down, waiting to be got up). */
  down?: number;
  /** When its dodge roll began (ms; v0.59), while it lasts. */
  rollT?: number;
  id: number;
  type: string;
  def: ModelDef;
  root: THREE.Group;
  model: THREE.Group;
  face: number;
  /** Skill or attack clip playing on the upper body, from `at` (ms). */
  action: { clip: string; at: number } | null;
  dead: number | null;
  /** When the player's press started its clip ahead of the game (ms), until the game's own cast arrives. */
  local?: number;
  seen: number;
  lastX: number;
  lastY: number;
  moving: number;
  height: number;
}

const DEG = Math.PI / 180;

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (s: number) => Math.round(((n >> s) & 255) * k).toString(16).padStart(2, '0');
  return `#${c(16)}${c(8)}${c(0)}`;
}

export class Hero3D {
  canvas = document.createElement('canvas');
  private gl: THREE.WebGLRenderer | null = null;
  private soft = new Soft3D();
  private sun = new THREE.Vector3(-4, 10, 6).normalize();
  /** The player asked for the plain way of drawing (something is wrong with the 3D one on this device). */
  plain = false;
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  private bodies = new Map<number, Body>();
  private props = new Map<number, THREE.Group>();
  /** Buildings standing as 3D bodies (lane games), by id, and their models by building type. */
  private built = new Map<number, THREE.Group>();
  private buildingModels = laneBuildingModels();
  private models: Record<string, ModelDef>;
  /** Where the player is aiming their own hero (ARPG): it faces this point. */
  aim: { id: number; x: number; y: number } | null = null;
  /**
   * The player's own hero drawn ahead of the game (v0.63, hero-ahead.ts): where to draw it this
   * frame, whether it is walking by the input, and when a roll it has just asked for began (ms).
   */
  own: { id: number; x: number; y: number; moving: boolean; rollAt?: number } | null = null;
  /** Elevation of the camera in degrees (90: straight down). */
  el = 55;
  failed = false;
  private lastNow = 0;
  private bugs: CreatureBatch;
  private creatureDefs: Record<string, ModelDef>;
  private bugState = new Map<number, Bug>();
  private tracers: Tracers;
  /** When each unit was last hit and the way the shot was flying (the 2D effects keep these): bugs flinch and blink. */
  hitAt: ReadonlyMap<number, number> = new Map();
  hitDir: ReadonlyMap<number, { dx: number; dy: number }> = new Map();
  /** Each player's body drawn here this frame (whose gun a bullet of theirs came from). */
  private byOwner = new Map<number, Body>();

  constructor(models = labModels()) {
    this.models = models;
    this.creatureDefs = creatureModels();
    this.bugs = new CreatureBatch(this.scene, this.creatureDefs);
    this.tracers = new Tracers(this.scene);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.95));
    const sun = new THREE.DirectionalLight(0xffffff, 2.1);
    sun.position.set(-4, 10, 6);
    this.scene.add(sun);
    try {
      // Shown as its own layer over the field (the browser blends it on the graphics card), so
      // nothing copies it each frame and its picture need not be kept after showing it.
      this.gl = this.makeRenderer(true);
    } catch {
      this.failed = true;
      this.probe = glProbe();
    }
  }

  private makeRenderer(antialias: boolean): THREE.WebGLRenderer {
    const gl = new THREE.WebGLRenderer({ canvas: this.canvas, antialias, alpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    gl.setClearColor(0x000000, 0);
    try {
      const c = gl.getContext();
      const ext = c.getExtension('WEBGL_debug_renderer_info');
      this.gpu = String(c.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : c.RENDERER));
    } catch { /* not told: fine */ }
    // A surface that is there but draws nothing counts as none (the bodies would be invisible).
    this.blank = !glDraws(gl);
    if (this.blank) { gl.dispose(); throw new Error('blank'); }
    // The browser can take the drawing surface away mid-game (the graphics driver restarted, too
    // many 3D pages open) and give it back later. While it is gone the bodies are drawn flat (as
    // when there is no 3D at all), not left invisible; when it is back, three.js sets itself up again.
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.losses++; });
    this.canvas.addEventListener('webglcontextrestored', () => { this.lost = false; });
    return gl;
  }

  /** The surface is gone for now (it may come back). */
  private lost = false;
  /** How many times it was taken away (for problem reports). */
  private losses = 0;

  /** The surface was there but drew nothing when tried. */
  private blank = false;
  /** What draws the surface (the last one given, even one that turned out blank). */
  private gpu: string | undefined;
  /** None given: what the browser said when asked (for problem reports). */
  private probe: GlProbe | null = null;

  /** Bodies are drawn here: by the graphics card, or (without it) painted the plain way. */
  readonly usable = true;

  /** The graphics card draws them now: there is a 3D surface, it works, and the browser has not taken it away. */
  get hardware(): boolean {
    return !this.plain && !this.failed && !this.lost && !!this.gl;
  }

  /**
   * This frame's picture, by whichever way works now: on the 3D surface (returned, shown as its
   * own layer), or painted the plain way straight onto the field's picture `into` (null returned).
   */
  private present(cam: Camera, dpr: number, into?: CanvasRenderingContext2D): HTMLCanvasElement | null {
    if (this.hardware) {
      const w = Math.round(cam.viewW * dpr), h = Math.round(cam.viewH * dpr);
      if (this.canvas.width !== w || this.canvas.height !== h) this.gl!.setSize(w, h, false);
      this.gl!.render(this.scene, this.cam);
      return this.canvas;
    }
    if (!into) return null;
    const { w, h } = Soft3D.size(cam.viewW, cam.viewH);
    this.soft.render(this.scene, this.cam, w, h, this.sun);
    this.soft.blit(into, into.canvas.width, into.canvas.height);
    return null;
  }

  /** No 3D surface: ask the browser again (it refuses while its graphics process is down, and gives one later). True: there is one now. */
  retry(): boolean {
    if (!this.failed) return this.hardware;
    const old = this.canvas;
    this.canvas = document.createElement('canvas');
    this.canvas.className = old.className;
    old.replaceWith(this.canvas);
    try {
      this.gl = this.makeRenderer(true);
      this.failed = false;
      this.lost = false;
    } catch {
      this.failed = true;
      this.probe = glProbe();
    }
    return this.hardware;
  }

  /** Something was painted the plain way in the last frame (it is the way in use, and it works). */
  get painted(): boolean {
    return !this.hardware && this.soft.tris > 0;
  }

  /** For problem reports: is there 3D, was it lost, and what draws it. */
  report(): { state: 'ok' | 'none' | 'lost'; losses: number; gpu?: string; blank?: boolean; plain?: boolean; softMs?: number; softTris?: number; probe?: GlProbe } {
    const gpu = this.gpu;
    const soft = this.hardware ? {} : { softMs: Math.round(this.soft.ms * 10) / 10, softTris: this.soft.tris };
    return { state: this.failed ? 'none' : this.lost ? 'lost' : 'ok', losses: this.losses, ...(gpu ? { gpu } : {}), ...(this.blank ? { blank: true } : {}), ...(this.plain ? { plain: true } : {}), ...soft, ...(this.failed && this.probe ? { probe: this.probe } : {}) };
  }

  /**
   * Smoothed edges on or off (the frame meter's switch). A drawing surface keeps the setting it
   * was made with, so this makes a new one in the old one's place.
   */
  setAntialias(on: boolean): void {
    if (!this.hardware) return;
    const old = this.canvas;
    this.gl!.dispose();
    this.canvas = document.createElement('canvas');
    this.canvas.className = old.className;
    old.replaceWith(this.canvas);
    try { this.gl = this.makeRenderer(on); } catch { this.gl = null; this.failed = true; }
  }

  /** How many batches the graphics card was given for the last frame (the frame meter). */
  calls(): number {
    return this.gl?.info.render.calls ?? 0;
  }

  /** This unit's body is drawn here (the 2D renderer then only draws its ground marks). */
  has(u: ObsUnit): boolean {
    return this.usable && (!!this.models[u.type] || (!u.burrowed && !!this.creatureDefs[u.type]));
  }

  /** Where a unit's body faces now (radians, as atan2(dx, dy) on the ground), if drawn here. */
  faceOf(id: number): number | null {
    return this.bodies.get(id)?.face ?? null;
  }

  /** Bullets are drawn here (the 2D layer leaves them out) while this layer draws. */
  get drawsShots(): boolean {
    return this.hardware && !this.canvas.hidden;
  }

  /** Does this unit's model show its own flash at the gun (the 2D flash at its feet is left out)? */
  hasMuzzle(id: number): boolean {
    const b = this.bodies.get(id);
    return !!b && !!(b.model.userData.bones as Record<string, THREE.Object3D>)?.muzzle;
  }

  /** The gun's mouth of this player's body: its height and how far right of the body's middle. */
  private muzzle(owner: number): Muzzle | null {
    const b = this.byOwner.get(owner);
    const bone = b ? (b.model.userData.bones as Record<string, THREE.Object3D>)?.muzzle : undefined;
    if (!b || !bone) return null;
    b.root.updateMatrixWorld(true);
    const w = bone.getWorldPosition(new THREE.Vector3());
    const rx = Math.cos(b.face), rz = -Math.sin(b.face);
    return { h: w.y, side: (w.x - b.root.position.x) * rx + (w.z - b.root.position.z) * rz, x: w.x, y: w.z };
  }

  /** This building's body is drawn here (the 2D renderer leaves it out). */
  hasBuilding(type: string): boolean {
    return !!this.buildingModels[type];
  }

  /** Height of a building's body in tiles (for the bar over it); a guess before it is first drawn. */
  buildingHeight(id: number): number {
    return (this.built.get(id)?.userData.height as number | undefined) ?? 2;
  }

  /** Height of an obstacle's model in tiles. */
  propHeight(type: string): number {
    return type === 'cover' ? 0.85 : type === 'crate' ? 0.75 : type === 'gas' ? 0.75 : type === 'hive' ? 1.6 : 0.6;
  }

  /** Height of a unit's body in tiles (for bars and marks over its head). */
  heightOf(u: ObsUnit): number {
    return this.bodies.get(u.id)?.height ?? this.bugState.get(u.id)?.height ?? 1.6;
  }

  /**
   * From a unit's feet to just above its head, in the ground layer's units (the 2D renderer
   * draws marks inside the ground squash of a tilted camera).
   */
  headLift(u: ObsUnit, z: number): number {
    return this.lift(this.heightOf(u), z) + 0.3 * z;
  }

  /** A height (tiles) as the 2D layer's offset up from the ground point under it. */
  lift(h: number, z: number): number {
    const e = this.el * DEG;
    return ((h * Math.cos(e)) / Math.max(0.2, Math.sin(e))) * z;
  }

  reset(): void {
    for (const b of this.bodies.values()) {
      this.scene.remove(b.root);
      dispose(b.root);
    }
    this.bodies.clear();
    for (const g of this.props.values()) {
      this.scene.remove(g);
      dispose(g);
    }
    this.props.clear();
    for (const g of this.built.values()) {
      this.scene.remove(g);
      dispose(g);
    }
    this.built.clear();
    this.bugState.clear();
  }

  /** Events of one tick: start clips (shots, skills, hits). */
  events(events: ShotEvent[], obs: Observation, now: number): void {
    for (const e of events) {
      const bug = this.bugState.get(e.shooterId);
      if (bug && bug.dead === null && (e.fx === 'cast' || (!e.fx && !e.blast))) {
        bug.action = now;
        bug.face = Math.atan2(e.x2 - e.x1, e.y2 - e.y1);
      }
      const b = this.bodies.get(e.shooterId);
      if (b && b.dead === null) {
        if (e.fx === 'cast' && b.local !== undefined && now - b.local < 220) {
          // Started at the press already (the player's own hero): not again.
          b.local = undefined;
        } else if (e.fx === 'cast') {
          // The skill's own clip: the one its content names (`anim`), else one named after it.
          const named = e.skill ? obs.content.skills[e.skill]?.anim ?? e.skill : '';
          const clip = named && b.def.anims?.[named] ? named : 'attack';
          b.action = { clip, at: now };
          b.face = Math.atan2(e.x2 - e.x1, e.y2 - e.y1);
        } else if (!e.fx && !e.blast && (!b.action || now - b.action.at > 350)) {
          b.action = { clip: b.def.anims?.rifle ? 'rifle' : 'attack', at: now };
          b.face = Math.atan2(e.x2 - e.x1, e.y2 - e.y1);
        }
      }
      if (e.fx === 'impact' && e.targetId) this.hit(e.targetId, now);
    }
  }

  /**
   * The player's own hero starts a skill's clip now, at the press (v0.63), without waiting for the
   * game step that casts it; the cast's own event, a moment later, does not start it again.
   */
  act(id: number, skill: string, obs: Observation, now: number, face: number): void {
    const b = this.bodies.get(id);
    if (!b || b.dead !== null) return;
    const named = obs.content.skills[skill]?.anim ?? skill;
    b.action = { clip: b.def.anims?.[named] ? named : 'attack', at: now };
    b.local = now;
    b.face = face;
  }

  /** The clip the body is playing on top of its walk (and when it began), for measuring how soon the screen answers. */
  actionOf(id: number): { clip: string; at: number } | null {
    return this.bodies.get(id)?.action ?? null;
  }

  private hit(id: number, now: number): void {
    const t = this.bodies.get(id);
    if (t && t.dead === null && t.def.anims?.hit && (!t.action || t.action.clip === 'hit' || now - t.action.at > 600)) t.action = { clip: 'hit', at: now };
  }

  /** Draw the bodies for this frame into the canvas (same size as the 2D canvas). */
  /**
   * `follow`: the follow view — the camera stands behind (hx, hy) looking the way (fx, fy), and
   * that ground point shows at screen pixel (sx, sy). Without it: north up, as the 2D camera.
   */
  render(obs: Observation, prev: Observation | null, alpha: number, cam: Camera, now: number, dpr: number, follow?: { hx: number; hy: number; fx: number; fy: number; sx: number; sy: number }, into?: CanvasRenderingContext2D): HTMLCanvasElement | null {
    // Turning goes by time, not frames: a phone drawing 30 frames a second turns as fast as a PC at 144.
    const dt = Math.min(0.1, Math.max(0, (now - (this.lastNow || now)) / 1000));
    this.lastNow = now;
    // Painted without the graphics card: new bodies are built with far fewer triangles (they are painted in flat facets anyway).
    this.bugs.coarse = !this.hardware;
    const sinE = Math.sin(this.el * DEG), cosE = Math.cos(this.el * DEG);
    const z = cam.zoom;
    // A ground point at the screen's centre, and the camera looking at it from the tilt.
    const tx = cam.x + cam.viewW / (2 * z);
    const tz = cam.y + cam.viewH / (2 * z * sinE);
    if (follow) {
      // Looking along (fx, fy) from behind and above; the hero's ground point at (sx, sy).
      const { hx, hy, fx, fy, sx, sy } = follow;
      this.cam.left = -sx / z;
      this.cam.right = (cam.viewW - sx) / z;
      this.cam.top = sy / z;
      this.cam.bottom = -(cam.viewH - sy) / z;
      this.cam.position.set(hx - fx * cosE * 100, sinE * 100, hy - fy * cosE * 100);
      this.cam.up.set(fx * sinE, cosE, fy * sinE);
      this.cam.lookAt(hx, 0, hy);
    } else {
      this.cam.left = -cam.viewW / (2 * z);
      this.cam.right = cam.viewW / (2 * z);
      this.cam.top = cam.viewH / (2 * z);
      this.cam.bottom = -cam.viewH / (2 * z);
      this.cam.position.set(tx, sinE * 100, tz + cosE * 100);
      this.cam.up.set(0, cosE, -sinE);
      this.cam.lookAt(tx, 0, tz);
    }
    this.cam.updateProjectionMatrix();

    // Obstacles.
    const liveProps = new Set<number>();
    for (const p of obs.props ?? []) {
      liveProps.add(p.id);
      let g = this.props.get(p.id);
      if (!g) {
        const def = PROP_MODELS[p.type];
        if (!def) continue;
        g = new THREE.Group();
        // Obstacles never bend: two meshes each instead of two per part (far fewer batches for
        // the graphics card each frame), pieces still falling off in the same order.
        const merged = mergeStatic(build(def, ['#888888', '#555555'], this.bugs.coarse ? 'lowpoly' : 'toon', this.bugs.coarse));
        g.add(merged.group);
        g.userData.merged = merged;
        g.position.set(p.tx + p.w / 2, 0, p.ty + p.h / 2);
        g.rotation.y = p.w >= p.h ? 0 : Math.PI / 2;
        if (p.type === 'rocks') g.rotation.y = ((p.tx * 7 + p.ty * 13) % 6) * 0.5;
        this.scene.add(g);
        this.props.set(p.id, g);
      }
      // Worn down: pieces fall off (the last parts of the model first), it sinks and leans;
      // a fresh hit jolts it.
      const k = p.maxHp > 0 ? Math.max(0, p.hp / p.maxHp) : 1;
      const merged = g.userData.merged as ReturnType<typeof mergeStatic>;
      const keep = Math.max(1, Math.ceil(merged.parts * (0.35 + 0.65 * k)));
      if (g.userData.keep !== keep) { merged.upTo(keep); g.userData.keep = keep; }
      const last = g.userData.hp as number | undefined;
      if (last !== undefined && p.hp < last) g.userData.hitAt = now;
      g.userData.hp = p.hp;
      const since = (now - ((g.userData.hitAt as number | undefined) ?? -1e9)) / 1000;
      const jolt = since < 0.25 ? Math.sin(since * 60) * (0.25 - since) * 0.5 : 0;
      g.scale.set(1 + jolt * 0.3, 0.75 + 0.25 * k - Math.abs(jolt) * 0.3, 1 + jolt * 0.3);
      g.rotation.z = (1 - k) * 0.18 + jolt * 0.3;
    }
    for (const [id, g] of this.props) if (!liveProps.has(id)) { this.scene.remove(g); dispose(g); this.props.delete(id); }

    this.buildings(obs, now);

    // Units.
    const before = new Map((prev?.units ?? []).map((u) => [u.id, u]));
    const live = new Set<number>();
    this.byOwner.clear();
    this.bugs.begin();
    for (const u of obs.units) {
      if (!this.models[u.type] && this.creatureDefs[u.type]) {
        if (!u.burrowed) { live.add(u.id); this.creature(obs, u, before.get(u.id), alpha, now, dt); }
        continue;
      }
      const def = this.models[u.type];
      if (!def) continue;
      live.add(u.id);
      let b = this.bodies.get(u.id);
      if (!b) {
        const model = build(def, [playerColor(u.owner), shade(playerColor(u.owner), 0.6)], this.bugs.coarse ? 'lowpoly' : 'toon', this.bugs.coarse);
        mergeByBone(model); // far fewer meshes for the graphics card; the bones move them as before
        const root = new THREE.Group();
        root.add(model);
        const r = unitDef(obs, u.type).radius;
        const s = r * 3 * (BODY_SIZE[u.type] ?? 1);
        model.scale.setScalar(s);
        const box = new THREE.Box3().setFromObject(model);
        b = { id: u.id, type: u.type, def, root, model, face: u.owner === 0 ? Math.PI / 2 : -Math.PI / 2, action: null, dead: null, seen: now, lastX: u.x, lastY: u.y, moving: 0, height: box.max.y };
        this.scene.add(root);
        this.bodies.set(u.id, b);
      }
      const p = before.get(u.id);
      // The player's own hero drawn ahead: where the screen has it, walking as soon as the stick says so.
      const own = this.own && this.own.id === u.id ? this.own : null;
      const x = own ? own.x : p ? p.x + (u.x - p.x) * alpha : u.x;
      const y = own ? own.y : p ? p.y + (u.y - p.y) * alpha : u.y;
      // Just hit: shoved a touch the way the shot flew, rocked back and swollen for a blink (as the bugs are),
      // so a hit shows on the body itself (v0.63: soldiers and heroes used to take hits without a sign).
      const since = now - (this.hitAt.get(u.id) ?? -1e9);
      const flinch = since >= 0 && since < FLINCH_MS ? 1 - since / FLINCH_MS : 0;
      const dir = flinch ? this.hitDir.get(u.id) : undefined;
      b.root.position.set(x + (dir?.dx ?? 0) * flinch * flinch * 0.16, 0, y + (dir?.dy ?? 0) * flinch * flinch * 0.16);
      b.root.scale.setScalar(1 + 0.07 * flinch);
      // Moving (smoothed, so a one-tick stop does not flicker to idle).
      const step = p ? Math.hypot(u.x - p.x, u.y - p.y) : 0;
      if (own) b.moving = b.moving * 0.45 + (own.moving ? 1 : 0) * 0.55;
      else b.moving = b.moving * 0.8 + (step > 0.005 && !u.pushed ? 1 : 0) * 0.2;
      // Facing: the aim for the player's hero, a fresh action's aim, else where it walks.
      let want = b.face;
      const aimed = !!this.aim && this.aim.id === u.id;
      if (u.rolling && p && step > 0.005) want = Math.atan2(u.x - p.x, u.y - p.y);
      // (Drawn ahead, the own hero looks where it is aimed even mid-shot: its shots go there anyway, and waiting out the clip made turning feel late.)
      else if (this.aim && this.aim.id === u.id && (own || !(b.action && now - b.action.at < 500 && b.action.clip !== 'hit'))) want = Math.atan2(this.aim.x - x, this.aim.y - y);
      else if (!(b.action && now - b.action.at < 700) && p && step > 0.005 && !u.pushed) want = Math.atan2(u.x - p.x, u.y - p.y);
      let d = want - b.face;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      // The player's own hero snaps round fast (about 0.1 s for a half turn); others turn smoothly.
      b.face += d * (1 - Math.exp(-dt * (aimed ? 28 : 14)));
      b.root.rotation.y = b.face;
      this.posed(b, u, now);
      // Down (waiting for a teammate): lying on its side, eased over.
      b.down = (b.down ?? 0) + ((u.downed ? 1 : 0) - (b.down ?? 0)) * Math.min(1, dt * 6);
      b.model.rotation.z = (b.down ?? 0) * 1.45;
      b.model.position.y = (b.down ?? 0) * 0.12;
      // A dodge roll: one quick dive over the way it rolls (about the hips, so it does not sink into the ground).
      b.rollT = own?.rollAt !== undefined && now - own.rollAt < 260 ? own.rollAt : u.rolling ? b.rollT ?? now : undefined;
      const rk = b.rollT !== undefined ? Math.min(1, (now - b.rollT) / 220) : 0;
      b.model.rotation.x = rk > 0 && rk < 1 ? rk * Math.PI * 2 : -0.22 * flinch * flinch;
      if (rk > 0 && rk < 1) b.model.position.y += Math.sin(rk * Math.PI) * 0.45;
      b.seen = now;
      this.byOwner.set(u.owner, b);
    }
    // Creatures gone: one that vanished where we can see it died (it slumps and sinks); others just go.
    for (const [id, g] of this.bugState) {
      if (live.has(id)) continue;
      if (g.dead === null) {
        const tx = Math.floor(g.x), ty = Math.floor(g.y);
        const seen = tx >= 0 && ty >= 0 && tx < obs.map.width && ty < obs.map.height && obs.vision[ty * obs.map.width + tx] === VISIBLE;
        if (!seen) { this.bugState.delete(id); continue; }
        g.dead = now;
      }
      const t = (now - g.dead) / 1000;
      if (t > 1.4) { this.bugState.delete(id); continue; }
      this.bugs.place(g.look, g.x, g.y, g.face, g.scale * (1 - Math.max(0, t - 0.8) * 0.6), 'idle', 0, Math.max(0, t - 0.5) * 0.5 * g.scale, Math.min(1, t * 4) * 0.5);
    }
    this.bugs.end();
    // The dead: play the death, lie there, sink away.
    for (const [id, b] of this.bodies) {
      if (live.has(id)) continue;
      if (b.dead === null) {
        // Gone from view, or gone for good: only a unit that vanished where we can see died.
        const tx = Math.floor(b.root.position.x), ty = Math.floor(b.root.position.z);
        const seen = tx >= 0 && ty >= 0 && tx < obs.map.width && ty < obs.map.height && obs.vision[ty * obs.map.width + tx] === VISIBLE;
        if (!seen) {
          this.scene.remove(b.root);
          dispose(b.root);
          this.bodies.delete(id);
          continue;
        }
        b.dead = now;
      }
      const t = (now - b.dead) / 1000;
      pose(b.model, b.def, b.def.anims?.death ? 'death' : 'idle', t);
      if (!b.def.anims?.death) b.model.rotation.x = Math.min(1, t * 2) * -1.4;
      if (t > 2.2) b.root.position.y = -(t - 2.2) * 0.8;
      if (t > 3.2) {
        this.scene.remove(b.root);
        dispose(b.root);
        this.bodies.delete(id);
      }
    }
    this.tracers.draw(obs, prev, alpha, (owner) => this.muzzle(owner));
    return this.present(cam, dpr, into);
  }

  /**
   * Buildings with a model here (lane games): standing bodies in their side's colours, sized to
   * their footprint; worn down as they lose hp (pieces fall off, as obstacles do), jolted by a hit.
   * One seen before and now out of sight stays where it was last seen.
   */
  private buildings(obs: Observation, now: number): void {
    const live = new Set<number>();
    for (const b of obs.buildings) {
      const def = this.buildingModels[b.type];
      if (!def) continue;
      live.add(b.id);
      let g = this.built.get(b.id);
      if (!g) {
        g = new THREE.Group();
        const merged = mergeStatic(build(def, [playerColor(b.owner), shade(playerColor(b.owner), 0.6)], this.bugs.coarse ? 'lowpoly' : 'toon', this.bugs.coarse));
        g.add(merged.group);
        g.userData.merged = merged;
        // As wide as its footprint, standing on its middle.
        const box = new THREE.Box3().setFromObject(merged.group);
        const s = Math.min(b.w / Math.max(0.1, box.max.x - box.min.x), b.h / Math.max(0.1, box.max.z - box.min.z)) * 0.96;
        g.userData.scale = s;
        g.userData.height = box.max.y * s;
        g.position.set(b.tx + b.w / 2, 0, b.ty + b.h / 2);
        this.scene.add(g);
        this.built.set(b.id, g);
      }
      const s = g.userData.scale as number;
      const k = b.hp !== undefined && b.maxHp > 0 ? Math.max(0, b.hp / b.maxHp) : 1;
      const merged = g.userData.merged as ReturnType<typeof mergeStatic>;
      const keep = Math.max(1, Math.ceil(merged.parts * (0.5 + 0.5 * k)));
      if (g.userData.keep !== keep) { merged.upTo(keep); g.userData.keep = keep; }
      const last = g.userData.hp as number | undefined;
      if (last !== undefined && b.hp !== undefined && b.hp < last) g.userData.hitAt = now;
      if (b.hp !== undefined) g.userData.hp = b.hp;
      const since = (now - ((g.userData.hitAt as number | undefined) ?? -1e9)) / 1000;
      const jolt = since < 0.2 ? Math.sin(since * 70) * (0.2 - since) * 0.25 : 0;
      g.scale.set(s * (1 + jolt * 0.2), s * (0.9 + 0.1 * k - Math.abs(jolt) * 0.2), s * (1 + jolt * 0.2));
    }
    for (const [id, g] of this.built) if (!live.has(id)) { this.scene.remove(g); dispose(g); this.built.delete(id); }
  }

  /** One creature into its kind's batch: smoothed facing, its clip and moment. */
  private creature(obs: Observation, u: ObsUnit, p: ObsUnit | undefined, alpha: number, now: number, dt: number): void {
    let g = this.bugState.get(u.id);
    if (!g) {
      const size = CREATURE_SIZE[u.type] ?? 1;
      const scale = unitDef(obs, u.type).radius * 2 * size;
      g = { look: u.type, scale, face: u.owner === 0 ? Math.PI / 2 : -Math.PI / 2, action: null, moving: 0, x: u.x, y: u.y, dead: null, height: this.bugs.height(u.type) * scale };
      this.bugState.set(u.id, g);
    }
    g.x = p ? p.x + (u.x - p.x) * alpha : u.x;
    g.y = p ? p.y + (u.y - p.y) * alpha : u.y;
    const step = p ? Math.hypot(u.x - p.x, u.y - p.y) : 0;
    g.moving = g.moving * 0.8 + (step > 0.005 && !u.pushed ? 1 : 0) * 0.2;
    const len = (this.creatureDefs[g.look]?.anims?.attack?.length ?? 0.6) * 1000;
    const acting = g.action !== null && now - g.action < Math.max(600, len);
    if (!acting && p && step > 0.005 && !u.pushed) {
      let d = Math.atan2(u.x - p.x, u.y - p.y) - g.face;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      g.face += d * (1 - Math.exp(-dt * 12));
    }
    const clip = acting ? 'attack' : g.moving > 0.5 ? 'walk' : 'idle';
    const t = clip === 'attack' ? (now - g.action!) / 1000 : now / 1000 + u.id * 0.37;
    // Just hit: knocked back a touch the way the shot flew, rocked back, a bright blink (big ones barely move).
    const since = now - (this.hitAt.get(u.id) ?? -1e9);
    const k = since >= 0 && since < FLINCH_MS ? 1 - since / FLINCH_MS : 0;
    const dir = this.hitDir.get(u.id);
    const shove = k * k * 0.14 / Math.max(1, g.scale);
    this.bugs.place(g.look, g.x + (dir?.dx ?? 0) * shove, g.y + (dir?.dy ?? 0) * shove, g.face, g.scale * (1 + 0.06 * k), clip, t, 0, -0.35 * k * k / Math.max(1, g.scale), k);
  }

  private posed(b: Body, u: ObsUnit, now: number): void {
    const def = b.def;
    const stunned = (u.buffs ?? []).includes('status:stun');
    const t = now / 1000;
    const base = stunned && def.anims?.stun ? 'stun' : b.moving > 0.5 && def.anims?.walk ? 'walk' : 'idle';
    pose(b.model, def, base, t + b.id * 0.37);
    if (stunned) return;
    const a = b.action;
    if (!a) return;
    const clip = def.anims?.[a.clip];
    const at = (now - a.at) / 1000;
    if (!clip || at > clip.length) {
      b.action = null;
      return;
    }
    // Standing: the whole body plays the skill. Running: the legs keep running.
    const legs = /^(leg|shin|foot|hip)/;
    layer(b.model, def, a.clip, at, base === 'walk' ? (bone) => !legs.test(bone) : () => true);
  }

  /** Pose the batches for these creature types now (a level's start), not when the first one shows up. */
  prewarm(types: string[]): void {
    for (const t of types) if (this.creatureDefs[t]) this.bugs.prepare(t);
  }

  dispose(): void {
    this.reset();
    this.bugs.dispose();
    this.tracers.dispose();
    this.gl?.dispose();
  }
}
