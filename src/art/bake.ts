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
  /** [team][clip][frame][direction] */
  frames: Sprite[][][][];
  clips: string[];
  counts: number[];
  lengths: number[];
  /** Map tiles per model unit. */
  tiles: number;
  /** Model height in tiles (for health bars). */
  height: number;
}

const DIRS = 8;
const UNIT_FRAMES: Record<string, number> = { idle: 4, walk: 6, attack: 6 };
const BUILDING_FRAMES: Record<string, number> = { idle: 4, attack: 4 };

let gl: THREE.WebGLRenderer | null = null;
function renderer(): THREE.WebGLRenderer {
  if (!gl) {
    gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
    gl.setPixelRatio(1);
    gl.setClearColor(0x000000, 0);
  }
  return gl;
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
export class ArtSkin {
  private units = new Map<string, Baked>();
  private buildings = new Map<string, Baked>();
  readonly tilt: number;

  constructor(
    readonly look: Look,
    readonly el: number,
    readonly teamColors: string[],
    readonly models: ModelSet = defaultModels('grim'),
  ) {
    this.tilt = Math.sin((el * Math.PI) / 180);
  }

  /** Bake everything, yielding to the page between models; onProgress gets 0..1. */
  async bake(radius: (type: string) => number, onProgress?: (k: number) => void): Promise<void> {
    const jobs: [string, ModelDef, boolean][] = [
      ...Object.entries(this.models.units).map(([k, d]) => [k, d, true] as [string, ModelDef, boolean]),
      ...Object.entries(this.models.buildings).map(([k, d]) => [k, d, false] as [string, ModelDef, boolean]),
    ];
    let i = 0;
    for (const [type, def, unit] of jobs) {
      onProgress?.(i++ / jobs.length);
      await new Promise((r) => setTimeout(r, 0));
      try {
        if (unit) this.units.set(type, this.bakeOne(def, UNIT_FRAMES, DIRS, 96, (R) => (radius(type) * 4.5) / (2 * R)));
        else this.buildings.set(type, this.bakeOne(def, BUILDING_FRAMES, 1, 200, () => 1));
      } catch (e) {
        console.warn(`art test: ${type}`, e);
      }
    }
    onProgress?.(1);
  }

  private bakeOne(def: ModelDef, wanted: Record<string, number>, dirs: number, size: number, tilesFor: (footR: number) => number): Baked {
    const el = this.el;
    const sinE = Math.sin((el * Math.PI) / 180);
    const cosE = el >= 89.9 ? 0 : Math.cos((el * Math.PI) / 180);
    const r = renderer();
    // Pixel art: render small, keep it small, draw it without smoothing.
    const px = this.look === 'pixel' ? Math.round(size / 3) : size;
    r.setSize(px, px, false);
    const clips = Object.keys(wanted).filter((c) => def.anims?.[c] || c === 'idle');
    const frames: Sprite[][][][] = [];
    let tiles = 1;
    let height = 1;
    for (let team = 0; team < this.teamColors.length; team++) {
      const main = this.teamColors[team]!;
      const model = build(def, [main, shadeHex(main, 0.6)], this.look);
      pose(model, def, 'idle', 0);
      const box = new THREE.Box3().setFromObject(model);
      const footR = Math.max(Math.hypot(box.max.x, box.max.z), Math.hypot(box.min.x, box.min.z), Math.hypot(box.max.x, box.min.z), Math.hypot(box.min.x, box.max.z));
      const R = footR * 1.2;
      const Ht = Math.max(0.1, box.max.y) * 1.2;
      const H = Math.max(R, (Ht * cosE + 2 * R * sinE) / 2) * 1.04;
      const ty = cosE ? Ht / 2 : 0;
      const cam = new THREE.OrthographicCamera(-H, H, H, -H, 0.01, 100);
      const target = new THREE.Vector3(0, ty, 0);
      cam.position.set(0, ty + 20 * sinE, 20 * (cosE || 0.0001));
      if (!cosE) cam.up.set(0, 0, -1);
      cam.lookAt(target);
      const sc = scene(model);
      const ppu = px / (2 * H);
      const ax = px / 2;
      const ay = px / 2 + ty * cosE * ppu;
      tiles = tilesFor(footR);
      height = box.max.y * tiles;
      const perClip: Sprite[][][] = [];
      for (const clip of clips) {
        const n = def.anims?.[clip] ? wanted[clip]! : 1;
        const len = def.anims?.[clip]?.length ?? 1;
        const perFrame: Sprite[][] = [];
        for (let f = 0; f < n; f++) {
          pose(model, def, clip, (len * f) / n);
          const perDir: Sprite[] = [];
          for (let d = 0; d < dirs; d++) {
            // Facing angle a (world: x right, y down) needs yaw pi/2 - a; the model faces +z.
            model.rotation.y = dirs === 1 ? 0 : Math.PI / 2 - (d * 2 * Math.PI) / dirs;
            r.render(sc, cam);
            const c = document.createElement('canvas');
            c.width = c.height = px;
            c.getContext('2d')!.drawImage(r.domElement, 0, 0);
            perDir.push({ img: c, ax, ay, ppu });
          }
          perFrame.push(perDir);
        }
        perClip.push(perFrame);
      }
      frames.push(perClip);
      sc.remove(model);
      dispose(model);
    }
    return {
      frames,
      clips,
      counts: clips.map((c) => (def.anims?.[c] ? wanted[c]! : 1)),
      lengths: clips.map((c) => def.anims?.[c]?.length ?? 1),
      tiles,
      height,
    };
  }

  /** The sprite for a unit: clip by name ("idle", "walk", "attack"), t in seconds into it, facing in radians. */
  unit(type: string, owner: number, clip: string, t: number, angle: number): { s: Sprite; tiles: number; height: number } | null {
    return pick(this.units.get(type), owner, clip, t, angle, DIRS);
  }

  building(type: string, owner: number, clip: string, t: number): { s: Sprite; tiles: number; height: number } | null {
    return pick(this.buildings.get(type), owner, clip, t, 0, 1);
  }

  has(type: string): boolean {
    return this.units.has(type) || this.buildings.has(type);
  }

  clipLength(type: string, clip: string): number {
    const b = this.units.get(type) ?? this.buildings.get(type);
    const i = b?.clips.indexOf(clip) ?? -1;
    return b && i >= 0 ? b.lengths[i]! : 0;
  }
}

function pick(b: Baked | undefined, owner: number, clip: string, t: number, angle: number, dirs: number) {
  if (!b) return null;
  const team = b.frames[owner];
  if (!team) return null;
  let ci = b.clips.indexOf(clip);
  if (ci < 0) ci = 0;
  const n = b.counts[ci]!;
  const len = b.lengths[ci]!;
  const loopT = ((t % len) + len) % len;
  const f = Math.min(n - 1, Math.floor((loopT / len) * n));
  let d = Math.round(angle / ((2 * Math.PI) / dirs)) % dirs;
  if (d < 0) d += dirs;
  const s = team[ci]?.[f]?.[dirs === 1 ? 0 : d];
  return s ? { s, tiles: b.tiles, height: b.height } : null;
}
