// Art test: turn models into sprites once (every direction × animation frame × team), so the
// battlefield keeps drawing plain images and stays as fast as before.
import { build, dispose, pose, THREE, type Look, type ModelDef } from './rig';
import { customSets } from './sets';
import m_rifleman from './models/mixed/rifleman.json';
import m_assault from './models/mixed/assault.json';
import m_heavy from './models/mixed/heavy.json';
import m_commander from './models/mixed/commander.json';
import m_vanguard from './models/mixed/vanguard.json';
import m_hq from './models/mixed/hq.json';
import m_barracks from './models/mixed/barracks.json';
import m_collector from './models/mixed/collector.json';
import m_tower from './models/mixed/tower.json';
import w_rifleman from './models/waste/rifleman.json';
import w_assault from './models/waste/assault.json';
import w_heavy from './models/waste/heavy.json';
import w_commander from './models/waste/commander.json';
import w_vanguard from './models/waste/vanguard.json';
import w_hq from './models/waste/hq.json';
import w_barracks from './models/waste/barracks.json';
import w_collector from './models/waste/collector.json';
import w_tower from './models/waste/tower.json';
import b_rifleman from './models/bugs/rifleman.json';
import b_assault from './models/bugs/assault.json';
import b_heavy from './models/bugs/heavy.json';
import b_commander from './models/bugs/commander.json';
import b_vanguard from './models/bugs/vanguard.json';
import b_hq from './models/bugs/hq.json';
import b_barracks from './models/bugs/barracks.json';
import b_collector from './models/bugs/collector.json';
import b_tower from './models/bugs/tower.json';
import g_rifleman from './models/grim/rifleman.json';
import g_assault from './models/grim/assault.json';
import g_heavy from './models/grim/heavy.json';
import g_commander from './models/grim/commander.json';
import g_vanguard from './models/grim/vanguard.json';
import g_hq from './models/grim/hq.json';
import g_barracks from './models/grim/barracks.json';
import g_collector from './models/grim/collector.json';
import { glDraws, Soft3D } from './soft-3d';
import g_tower from './models/grim/tower.json';

export type ModelSet = { units: Record<string, ModelDef>; buildings: Record<string, ModelDef> };
const set = (u: unknown[], b: unknown[]): ModelSet => ({
  units: Object.fromEntries(['rifleman', 'assault', 'heavy', 'commander', 'vanguard'].map((k, i) => [k, u[i] as ModelDef])),
  buildings: Object.fromEntries(['hq', 'barracks', 'collector', 'tower'].map((k, i) => [k, b[i] as ModelDef])),
});

/** Test model sets, keyed by the content's unit and building ids. The setting is not decided. */
export const MODEL_SETS: { id: string; name: string; models: ModelSet }[] = [
  { id: 'grim', name: '未來戰爭（統一風格）', models: set([g_rifleman, g_assault, g_heavy, g_commander, g_vanguard], [g_hq, g_barracks, g_collector, g_tower]) },
  { id: 'waste', name: '廢土拾荒（設定稿）', models: set([w_rifleman, w_assault, w_heavy, w_commander, w_vanguard], [w_hq, w_barracks, w_collector, w_tower]) },
  { id: 'bugs', name: '外星蟲族（設定稿）', models: set([b_rifleman, b_assault, b_heavy, b_commander, b_vanguard], [b_hq, b_barracks, b_collector, b_tower]) },
  { id: 'mixed', name: '混搭（第一版）', models: set([m_rifleman, m_assault, m_heavy, m_commander, m_vanguard], [m_hq, m_barracks, m_collector, m_tower]) },
];
/** A set's own models: a built-in set, or one the player made from a design brief (saved in this browser). */
export const defaultModels = (id: string): ModelSet =>
  (MODEL_SETS.find((s) => s.id === id) ?? customSets().find((s) => s.id === id) ?? MODEL_SETS[0]!).models as ModelSet;

export const LOOKS: { id: Look | 'classic'; name: string }[] = [
  { id: 'classic', name: '原本的圖形' },
  { id: 'toon', name: '卡通描邊' },
  { id: 'lowpoly', name: '低多邊形' },
  { id: 'pixel', name: '像素' },
];

/** A baked image and where the model's ground point sits in it. */
export interface Sprite {
  img: HTMLCanvasElement;
  ax: number;
  ay: number;
  /** Sprite pixels per model unit. */
  ppu: number;
}

interface Baked {
  /** [clip][frame][direction] */
  frames: Sprite[][][];
  clips: string[];
  counts: number[];
  lengths: number[];
  /** Map tiles per model unit. */
  tiles: number;
  /** Model height in tiles (for health bars). */
  height: number;
}

const DIRS = 8;
const UNIT_FRAMES: Record<string, number> = { idle: 4, walk: 6, attack: 6, death: 6 };
/** Units with no death clip of their own topple backwards over this long. */
const FALL = { length: 0.8, degrees: 82 };
const BUILDING_FRAMES: Record<string, number> = { idle: 4, attack: 4 };

let gl: THREE.WebGLRenderer | null = null;
let soft: Soft3D | null = null;
/** The browser gives no 3D surface (or one that draws nothing): sprites are painted without it. */
let noGl = false;
const SUN = new THREE.Vector3(-4, 10, 6).normalize();
/** One model's sprites taking longer than this on the 3D surface means the surface is a slow one. */
const SLOW_MS = 350;
let glBakes = 0;
let glFast = false;
/** Models baked on the 3D surface so far, to be done again if it turns out slow. */
const redo: (() => void)[] = [];

function renderer(): THREE.WebGLRenderer {
  if (!gl) {
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
    if (!glDraws(r)) { r.dispose(); throw new Error('blank'); }
    r.setPixelRatio(1);
    r.setClearColor(0x000000, 0);
    gl = r;
  }
  return gl;
}

/**
 * One picture of the scene, `px` a side: from the graphics card, or (v0.61.2, when the browser
 * gives none) painted triangle by triangle. Either way the caller copies it out at once.
 */
function shot(sc: THREE.Scene, cam: THREE.OrthographicCamera, px: number): HTMLCanvasElement {
  if (!noGl) {
    try {
      const r = renderer();
      if (r.domElement.width !== px || r.domElement.height !== px) r.setSize(px, px, false);
      r.render(sc, cam);
      return r.domElement;
    } catch {
      noGl = true;
    }
  }
  soft ??= new Soft3D();
  soft.render(sc, cam, px, px, SUN);
  return soft.canvas;
}

function scene(model: THREE.Object3D): THREE.Scene {
  const s = new THREE.Scene();
  s.add(new THREE.AmbientLight(0xffffff, 0.9));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-3, 6, 4); // from the top left, like the battlefield's own light
  s.add(sun);
  s.add(model);
  return s;
}

const shadeHex = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(Math.min(255, v * k)).toString(16).padStart(2, '0');
  return `#${c(n >> 16)}${c((n >> 8) & 255)}${c(n & 255)}`;
};

/**
 * All sprites for one look and one camera angle. `el` is the camera's elevation in degrees
 * (90: straight down, as the battlefield is drawn today; lower: tilted, ground squashed by sin(el)).
 */
/** Sprites already baked, by the model they were baked from (the very same object) and how. */
const BAKED = new WeakMap<ModelDef, Map<string, Baked>>();

export class ArtSkin {
  /** Keyed "<type>#<owner>": each side can use a different set. */
  private units = new Map<string, Baked>();
  private buildings = new Map<string, Baked>();
  readonly tilt: number;

  /**
   * `sides[i]` is the model set for player i (the last one repeats for any further players), so
   * the two armies can come from different sets: different races fighting each other.
   */
  constructor(
    readonly look: Look,
    readonly el: number,
    readonly teamColors: string[],
    readonly sides: ModelSet[] = [defaultModels('grim')],
    /** Sprite size against the art test's (1): smaller for everyday matches, which bake every seat's models and keep them. */
    readonly detail = 1,
  ) {
    this.tilt = Math.sin((el * Math.PI) / 180);
  }

  /** Bake everything, yielding to the page between models; onProgress gets 0..1. */
  async bake(radius: (type: string) => number, onProgress?: (k: number) => void): Promise<void> {
    const jobs: [string, number, ModelDef, boolean][] = [];
    for (let team = 0; team < this.teamColors.length; team++) {
      const set = this.sides[Math.min(team, this.sides.length - 1)]!;
      for (const [k, d] of Object.entries(set.units)) jobs.push([k, team, d, true]);
      for (const [k, d] of Object.entries(set.buildings)) jobs.push([k, team, d, false]);
    }
    let i = 0;
    for (const [type, team, def, unit] of jobs) {
      onProgress?.(i++ / jobs.length);
      // The same model in the same colours, look and size was baked before (an earlier match): kept, not done again.
      const key = `${this.look}|${this.el}|${this.teamColors[team]}|${this.detail}|${unit ? radius(type) : 'b'}`;
      let done = BAKED.get(def);
      if (!done) BAKED.set(def, (done = new Map()));
      const had = done.get(key);
      if (had) { (unit ? this.units : this.buildings).set(`${type}#${team}`, had); continue; }
      await new Promise((r) => setTimeout(r, 0));
      try {
        const one = () => (unit
          ? this.bakeOne(def, team, UNIT_FRAMES, DIRS, Math.round(96 * this.detail), (R) => (radius(type) * 4.5) / (2 * R))
          : this.bakeOne(def, team, BUILDING_FRAMES, 1, Math.round(320 * this.detail), () => 1));
        const put = (baked: Baked) => { (unit ? this.units : this.buildings).set(`${type}#${team}`, baked); done!.set(key, baked); };
        const onGl = !noGl;
        const t0 = performance.now();
        let baked = one();
        // A 3D surface that is there but slow (drawn by the processor, not a graphics card): the
        // plain painter is several times quicker at these small pictures, so it does the rest,
        // and the ones done so far again (a side's sprites all look alike). The first model is
        // not judged: it also pays for getting the surface ready.
        if (onGl && !noGl && !glFast && glBakes++ > 0 && performance.now() - t0 > SLOW_MS) {
          noGl = true;
          for (const again of redo.splice(0)) again();
          baked = one();
        } else if (onGl && !noGl && !glFast) {
          redo.push(() => put(one()));
          // Three models in good time: the surface is a quick one, nothing more to judge or keep.
          if (glBakes >= 3) { glFast = true; redo.length = 0; }
        }
        put(baked);
      } catch (e) {
        console.warn(`art test: ${type}`, e);
      }
    }
    onProgress?.(1);
  }

  private bakeOne(def: ModelDef, team: number, wanted: Record<string, number>, dirs: number, size: number, tilesFor: (footR: number) => number): Baked {
    const el = this.el;
    const sinE = Math.sin((el * Math.PI) / 180);
    const cosE = el >= 89.9 ? 0 : Math.cos((el * Math.PI) / 180);
    // Pixel art: render small, keep it small, draw it without smoothing.
    const px = this.look === 'pixel' ? Math.round(size / 3) : size;
    const clips = Object.keys(wanted).filter((c) => def.anims?.[c] || c === 'idle' || c === 'death');
    const main = this.teamColors[team]!;
    const model = build(def, [main, shadeHex(main, 0.6)], this.look);
    // yaw (facing) > fall (a generic death topples the model backwards) > the model itself
    const fall = new THREE.Group();
    fall.add(model);
    const yaw = new THREE.Group();
    yaw.add(fall);
    const sc = scene(yaw);
    const poseAt = (clip: string, t: number) => {
      fall.rotation.x = 0;
      if (clip === 'death' && !def.anims?.death) {
        pose(model, def, 'idle', 0);
        const k = Math.min(1, t / FALL.length);
        fall.rotation.x = (-FALL.degrees * Math.PI / 180) * k * k;
      } else pose(model, def, clip, t);
      yaw.updateMatrixWorld(true);
    };
    const lengthOf = (clip: string) => def.anims?.[clip]?.length ?? (clip === 'death' ? FALL.length : 1);
    const countOf = (clip: string) => (def.anims?.[clip] || clip === 'death' ? wanted[clip]! : 1);
    // Framing: the standing clips share the idle pose's frame; the death clip gets its own,
    // big enough for the body lying down, so the standing sprites keep their resolution.
    const radial = (b: THREE.Box3) => Math.max(Math.hypot(b.max.x, b.max.z), Math.hypot(b.min.x, b.min.z), Math.hypot(b.max.x, b.min.z), Math.hypot(b.min.x, b.max.z));
    const frameFor = (box: THREE.Box3) => {
      const R = radial(box) * 1.2;
      const Ht = Math.max(0.1, box.max.y) * 1.2;
      const H = Math.max(R, (Ht * cosE + 2 * R * sinE) / 2) * 1.04;
      const ty = cosE ? Ht / 2 : 0;
      const cam = new THREE.OrthographicCamera(-H, H, H, -H, 0.01, 100);
      cam.position.set(0, ty + 20 * sinE, 20 * (cosE || 0.0001));
      if (!cosE) cam.up.set(0, 0, -1);
      cam.lookAt(new THREE.Vector3(0, ty, 0));
      const ppu = px / (2 * H);
      return { cam, ppu, ax: px / 2, ay: px / 2 + ty * cosE * ppu };
    };
    poseAt('idle', 0);
    const idleBox = new THREE.Box3().setFromObject(model);
    const standing = frameFor(idleBox);
    const tiles = tilesFor(radial(idleBox));
    const height = idleBox.max.y * tiles;
    let dying = standing;
    if (clips.includes('death')) {
      const box = idleBox.clone();
      for (let i = 1; i <= 4; i++) { poseAt('death', (lengthOf('death') * i) / 4); box.union(new THREE.Box3().setFromObject(model)); }
      dying = frameFor(box);
    }
    const frames: Sprite[][][] = [];
    for (const clip of clips) {
      const n = countOf(clip);
      const len = lengthOf(clip);
      const fr = clip === 'death' ? dying : standing;
      const perFrame: Sprite[][] = [];
      for (let f = 0; f < n; f++) {
        // A one-shot clip ends on its last pose (the body stays down); loops spread over the cycle.
        poseAt(clip, clip === 'death' ? (len * f) / (n - 1) : (len * f) / n);
        const perDir: Sprite[] = [];
        for (let d = 0; d < dirs; d++) {
          // Facing angle a (world: x right, y down) needs yaw pi/2 - a; the model faces +z.
          yaw.rotation.y = dirs === 1 ? 0 : Math.PI / 2 - (d * 2 * Math.PI) / dirs;
          const c = document.createElement('canvas');
          c.width = c.height = px;
          c.getContext('2d')!.drawImage(shot(sc, fr.cam, px), 0, 0);
          perDir.push({ img: c, ax: fr.ax, ay: fr.ay, ppu: fr.ppu });
        }
        perFrame.push(perDir);
      }
      frames.push(perFrame);
    }
    sc.remove(yaw);
    dispose(model);
    return { frames, clips, counts: clips.map(countOf), lengths: clips.map(lengthOf), tiles, height };
  }

  /** The sprite for a unit: clip by name ("idle", "walk", "attack", "death"), t in seconds into it, facing in radians. */
  unit(type: string, owner: number, clip: string, t: number, angle: number): { s: Sprite; tiles: number; height: number } | null {
    return pick(this.units.get(`${type}#${owner}`), clip, t, angle, DIRS);
  }

  building(type: string, owner: number, clip: string, t: number): { s: Sprite; tiles: number; height: number } | null {
    return pick(this.buildings.get(`${type}#${owner}`), clip, t, 0, 1);
  }

  clipLength(type: string, clip: string, owner = 0): number {
    const b = this.units.get(`${type}#${owner}`) ?? this.buildings.get(`${type}#${owner}`);
    const i = b?.clips.indexOf(clip) ?? -1;
    return b && i >= 0 ? b.lengths[i]! : 0;
  }
}

function pick(b: Baked | undefined, clip: string, t: number, angle: number, dirs: number) {
  if (!b) return null;
  let ci = b.clips.indexOf(clip);
  if (ci < 0) ci = 0;
  const n = b.counts[ci]!;
  const len = b.lengths[ci]!;
  // Death plays once and stays on its last frame; everything else loops.
  const f = clip === 'death'
    ? Math.min(n - 1, Math.floor((Math.max(0, t) / len) * (n - 1) + 0.5))
    : Math.min(n - 1, Math.floor(((((t % len) + len) % len) / len) * n));
  let d = Math.round(angle / ((2 * Math.PI) / dirs)) % dirs;
  if (d < 0) d += dirs;
  const s = b.frames[ci]?.[f]?.[dirs === 1 ? 0 : d];
  return s ? { s, tiles: b.tiles, height: b.height } : null;
}
