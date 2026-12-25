// Creatures in 3D, drawn in batches: every bug of a kind in the same pose is one draw for the
// graphics card, however many there are. Each kind's clips (idle, walk, attack) are posed ahead
// of time into a few still frames (each a single mesh plus its ink line), and each bug just
// picks the frame for its moment. 30 bugs cost about as much to draw as 3 (docs/art.md).
import { build, mergeStatic, pose, THREE, type ModelDef } from '../art/rig';

/** How much bigger than its body the look is drawn (the big ones stand out; the body stays the same). */
export const CREATURE_SIZE: Record<string, number> = { hunter: 1.7, brute: 2, mortar: 2, titan: 2.8, swarmling: 0.9 };

/** Still frames per clip. */
const FRAMES: Record<string, number> = { idle: 4, walk: 6, attack: 5 };
const CLIPS = ['idle', 'walk', 'attack'] as const;
type Clip = (typeof CLIPS)[number];

interface Frame { body: THREE.InstancedMesh; ink: THREE.InstancedMesh | null; n: number }

/** One kind: its frames, made the first time one is seen. */
interface Kind { def: ModelDef; frames: Record<Clip, Frame[]>; height: number }

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const C = new THREE.Color();

export class CreatureBatch {
  /** New batches are built with far fewer triangles (for painting without the graphics card). */
  coarse = false;
  private kinds = new Map<string, Kind>();
  private cap = 24;

  /**
   * `models`: by unit type (creatureModels(): the shipped ones with the editor's edits).
   * `team`: the two colours a model's "team" and "teamDark" are drawn in (a lane game's troops, one batch a side).
   */
  constructor(private scene: THREE.Scene, private models: Record<string, ModelDef>, private team: [string, string] = ['#888888', '#555555']) {}

  has(look: string): boolean {
    return !!this.models[look];
  }

  /** Make a look's frames now. */
  prepare(look: string): void {
    this.kind(look);
  }

  /** Height of the look in model units (before the creature's scale). */
  height(look: string): number {
    return this.kind(look)?.height ?? 0.6;
  }

  private kind(look: string): Kind | null {
    let k = this.kinds.get(look);
    if (k) return k;
    const def = this.models[look];
    if (!def) return null;
    const frames = {} as Record<Clip, Frame[]>;
    let height = 0.6;
    for (const clip of CLIPS) {
      const n = def.anims?.[clip] ? FRAMES[clip]! : 1;
      frames[clip] = [];
      for (let i = 0; i < n; i++) {
        const model = build(def, this.team, this.coarse ? 'lowpoly' : 'toon', this.coarse);
        const len = def.anims?.[clip]?.length ?? 1;
        pose(model, def, def.anims?.[clip] ? clip : 'idle', (i / n) * len);
        const merged = mergeStatic(model);
        if (clip === 'idle' && i === 0) height = new THREE.Box3().setFromObject(merged.group).max.y;
        const [bodyMesh, inkMesh] = merged.group.children as THREE.Mesh[];
        const body = new THREE.InstancedMesh(bodyMesh!.geometry, bodyMesh!.material, this.cap);
        const ink = inkMesh ? new THREE.InstancedMesh(inkMesh.geometry, inkMesh.material, this.cap) : null;
        for (const m of [body, ink]) if (m) { m.count = 0; m.frustumCulled = false; this.scene.add(m); }
        frames[clip].push({ body, ink, n: 0 });
      }
    }
    k = { def, frames, height };
    this.kinds.set(look, k);
    return k;
  }

  /** Start a frame of drawing: nothing placed yet. */
  begin(): void {
    for (const k of this.kinds.values()) for (const c of CLIPS) for (const f of k.frames[c]) f.n = 0;
  }

  /**
   * Place one creature: where, facing (radians, as atan2(dx, dy) on the ground), scale, its clip
   * and how far into it (seconds), and how far it has sunk (dying).
   */
  place(look: string, x: number, y: number, face: number, scale: number, clip: Clip, t: number, sink = 0, tilt = 0, flash = 0): void {
    const k = this.kind(look);
    if (!k) return;
    const list = k.frames[clip];
    const anim = k.def.anims?.[clip];
    const len = anim?.length ?? 1;
    const tt = anim?.loop === false ? Math.min(t, len * 0.999) : ((t % len) + len) % len;
    const f = list[Math.min(list.length - 1, Math.floor((tt / len) * list.length))]!;
    if (f.n >= this.capOf(f)) this.grow(f);
    Q.setFromAxisAngle(UP, face);
    if (tilt) Q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt));
    M.compose(P.set(x, -sink, y), Q, S.setScalar(scale));
    f.body.setMatrixAt(f.n, M);
    f.ink?.setMatrixAt(f.n, M);
    // Just hit: it blinks bright for a moment (colours above 1 brighten the model's own).
    f.body.setColorAt(f.n, C.setScalar(1 + 1.6 * flash));
    f.n++;
  }

  private capOf(f: Frame): number {
    return f.body.instanceMatrix.count;
  }

  /** More room in a frame's batch (a big wave). */
  private grow(f: Frame): void {
    const size = this.capOf(f) * 2;
    for (const key of ['body', 'ink'] as const) {
      const old = f[key];
      if (!old) continue;
      const m = new THREE.InstancedMesh(old.geometry, old.material, size);
      m.frustumCulled = false;
      for (let i = 0; i < f.n; i++) { old.getMatrixAt(i, M); m.setMatrixAt(i, M); if (old.instanceColor) { old.getColorAt(i, C); m.setColorAt(i, C); } }
      this.scene.remove(old);
      old.dispose();
      this.scene.add(m);
      f[key] = m;
    }
  }

  /** Done placing: hand the batches to the graphics card. */
  end(): void {
    for (const k of this.kinds.values()) for (const c of CLIPS) for (const f of k.frames[c]) {
      for (const m of [f.body, f.ink]) {
        if (!m) continue;
        m.count = f.n;
        if (f.n) m.instanceMatrix.needsUpdate = true;
        if (f.n && m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    for (const k of this.kinds.values()) for (const c of CLIPS) for (const f of k.frames[c]) {
      for (const m of [f.body, f.ink]) if (m) { this.scene.remove(m); m.geometry.dispose(); m.dispose(); }
    }
    this.kinds.clear();
  }
}
