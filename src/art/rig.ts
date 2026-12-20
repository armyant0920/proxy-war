// Art test: a character or building is DATA — bones, simple solid parts on those bones, a
// palette with team-colour slots, and keyframed animation clips (format: docs/art.md). This
// file turns that data into a three.js model; bake.ts turns models into sprites the 2D
// renderer draws. Nothing here touches the simulation.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export type Vec3 = [number, number, number];
export type Key = [number, number] | [number, number, string];

export interface PartDef {
  bone?: string;
  shape: 'box' | 'sphere' | 'cyl' | 'cone' | 'capsule' | 'torus' | 'lathe' | 'extrude' | 'rock' | 'gem';
  size?: number[];
  at?: Vec3;
  rot?: Vec3;
  scale?: Vec3;
  color?: string;
  /** Copy across x onto this bone (true: the same bone). */
  mirror?: string | boolean;
  glow?: boolean;
  seg?: number;
  cut?: number;
  round?: number;
  arc?: number;
  detail?: number;
  points?: [number, number][];
  depth?: number;
  bevel?: number;
}

export interface BoneDef {
  id: string;
  parent?: string;
  at?: Vec3;
  rot?: Vec3;
  /** Uniform size at rest (0 hides it until an animation grows it, e.g. a muzzle flash). */
  scale?: number;
}

export interface ClipDef {
  length: number;
  loop?: boolean;
  tracks: Record<string, Key[]>;
}

export interface ModelDef {
  name?: string;
  palette?: Record<string, string>;
  bones?: BoneDef[];
  parts: PartDef[];
  anims?: Record<string, ClipDef>;
  style?: { look?: string; outline?: number };
}

/** How the same model is drawn: smooth cartoon with ink lines, faceted low-poly, or pixel art. */
export type Look = 'toon' | 'lowpoly' | 'pixel';

const DEG = Math.PI / 180;

function shapeGeometry(p: PartDef, low: boolean): THREE.BufferGeometry {
  const s = p.size ?? [1, 1, 1];
  const n = (i: number, d: number) => s[i] ?? d;
  const seg = p.seg ?? (low ? { sphere: 7, cyl: 7, cone: 6, capsule: 6, torus: 10, lathe: 7 }[p.shape as string] : undefined);
  switch (p.shape) {
    case 'box':
      return new RoundedBoxGeometry(n(0, 1), n(1, 1), n(2, 1), 2, Math.min(p.round ?? 0.02, Math.min(n(0, 1), n(1, 1), n(2, 1)) / 2.01));
    case 'sphere': {
      const k = seg ?? 20;
      const g = new THREE.SphereGeometry(0.5, k, Math.max(3, Math.round(k * 0.7)), 0, Math.PI * 2, 0, (p.cut ?? 1) * Math.PI);
      g.scale(n(0, 1), n(1, 1), n(2, 1));
      return g;
    }
    case 'cyl':
      return new THREE.CylinderGeometry(n(0, 0.5), n(2, n(0, 0.5)), n(1, 1), seg ?? 16, 1, false);
    case 'cone':
      return new THREE.ConeGeometry(n(0, 0.5), n(1, 1), seg ?? 16);
    case 'capsule':
      return new THREE.CapsuleGeometry(n(0, 0.2), n(1, 0.5), 4, seg ?? 12);
    case 'torus':
      return new THREE.TorusGeometry(n(0, 0.5), n(1, 0.1), 8, seg ?? 20, (p.arc ?? 360) * DEG);
    case 'lathe':
      return new THREE.LatheGeometry((p.points ?? [[0, 0], [0.5, 0], [0, 1]]).map(([r, y]) => new THREE.Vector2(r, y)), seg ?? 16);
    case 'extrude': {
      const sh = new THREE.Shape((p.points ?? [[0, 0], [1, 0], [0, 1]]).map(([x, y]) => new THREE.Vector2(x, y)));
      const d = p.depth ?? 0.05;
      const b = p.bevel ?? 0;
      const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 1, curveSegments: 6 });
      g.translate(0, 0, -d / 2);
      return g;
    }
    case 'rock': {
      const g = new THREE.IcosahedronGeometry(0.5, p.detail ?? 0);
      g.scale(n(0, 1), n(1, 1), n(2, 1));
      return g;
    }
    case 'gem': {
      const g = new THREE.OctahedronGeometry(0.5, 0);
      g.scale(n(0, 1), n(1, 1), n(2, 1));
      return g;
    }
    default:
      throw new Error(`不認得的形狀「${String((p as PartDef).shape)}」`);
  }
}

function ramp(levels: number[]): THREE.DataTexture {
  const c = new Uint8Array(levels.flatMap((v) => [v, v, v, 255]));
  const t = new THREE.DataTexture(c, levels.length, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}
let ramps: { toon: THREE.DataTexture; low: THREE.DataTexture } | null = null;

function colourOf(def: ModelDef, slot: string, team: [string, string]): string {
  if (slot === 'team') return team[0];
  if (slot === 'teamDark') return team[1];
  const c = def.palette?.[slot] ?? slot;
  if (!/^#[0-9a-f]{6}$/i.test(c)) throw new Error(`顏色「${slot}」不在調色盤裡`);
  return c;
}

/** Build the model for one team colour: bones are groups, parts are meshes under their bone. */
export function build(def: ModelDef, team: [string, string], look: Look = 'toon'): THREE.Group {
  ramps ??= { toon: ramp([70, 160, 255]), low: ramp([95, 150, 205, 255]) };
  const low = look === 'lowpoly';
  const root = new THREE.Group();
  const bones: Record<string, THREE.Object3D> = { root };
  const rest = (g: THREE.Object3D) => (g.userData.rest = { pos: g.position.clone(), rot: g.rotation.clone(), scl: g.scale.clone() });
  for (const b of def.bones ?? []) {
    const g = new THREE.Group();
    g.name = b.id;
    g.position.set(...(b.at ?? [0, 0, 0]));
    if (b.rot) g.rotation.set(b.rot[0] * DEG, b.rot[1] * DEG, b.rot[2] * DEG);
    if (b.scale !== undefined) g.scale.setScalar(Math.max(1e-4, b.scale));
    rest(g);
    const parent = bones[b.parent ?? 'root'];
    if (!parent) throw new Error(`骨架「${b.id}」的上層「${b.parent}」要先定義`);
    parent.add(g);
    bones[b.id] = g;
  }
  rest(root);
  const outline = def.style?.outline ?? (low ? 0.012 : look === 'pixel' ? 0.03 : 0.025);
  const mats = new Map<string, THREE.Material>();
  const mat = (col: string, glow: boolean) => {
    const k = `${col}${glow}`;
    let m = mats.get(k);
    if (!m) {
      m = glow
        ? new THREE.MeshBasicMaterial({ color: col })
        : new THREE.MeshToonMaterial({ color: col, gradientMap: low ? ramps!.low : ramps!.toon });
      mats.set(k, m);
    }
    return m;
  };
  const ink = inkMaterial(outline);
  def.parts.forEach((p, index) => {
    const bone = bones[p.bone ?? 'root'];
    if (!bone) throw new Error(`零件掛在不存在的骨架「${p.bone}」上`);
    const geo = shapeGeometry(p, low);
    // Low-poly: one normal per face, so every facet reads as a flat plane (the ink line keeps
    // the smooth normals, or it would split at every edge).
    let face = geo;
    if (low) {
      face = geo.index ? geo.toNonIndexed() : geo.clone();
      face.computeVertexNormals();
    }
    const mesh = new THREE.Mesh(face, mat(colourOf(def, p.color ?? 'team', team), !!p.glow));
    mesh.userData.part = index;
    mesh.position.set(...(p.at ?? [0, 0, 0]));
    if (p.rot) mesh.rotation.set(p.rot[0] * DEG, p.rot[1] * DEG, p.rot[2] * DEG);
    if (p.scale) mesh.scale.set(...p.scale);
    if (p.mirror) {
      const m2 = mesh.clone();
      m2.position.x = -m2.position.x;
      m2.rotation.y = -m2.rotation.y;
      m2.rotation.z = -m2.rotation.z;
      const mb = bones[p.mirror === true ? (p.bone ?? 'root') : p.mirror];
      if (!mb) throw new Error(`鏡像到不存在的骨架「${String(p.mirror)}」`);
      mb.add(m2);
      if (outline && !p.glow) m2.add(new THREE.Mesh(geo, ink));
    }
    bone.add(mesh);
    if (outline && !p.glow) mesh.add(new THREE.Mesh(geo, ink));
  });
  root.userData.bones = bones;
  return root;
}

function inkMaterial(w: number): THREE.Material {
  // Inverted hull pushed out along the normals: an even ink line around every part.
  const m = new THREE.MeshBasicMaterial({ color: 0x14110e, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.ow = { value: w };
    sh.vertexShader = 'uniform float ow;\n' + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normalize(normal) * ow;');
  };
  return m;
}

/**
 * A model that never bends (an obstacle) as two meshes instead of two per part: one with each
 * part's colour in its corners, one for the ink line. Parts stay in their order, so `upTo(n)`
 * still shows only the first n (an obstacle losing pieces) by drawing less of each mesh.
 * The parts' own meshes are freed; the materials are shared with the rest of the model's look.
 */
export function mergeStatic(model: THREE.Group): { group: THREE.Group; parts: number; upTo: (n: number) => void } {
  model.updateMatrixWorld(true);
  const inv = model.matrixWorld.clone().invert();
  const parts: THREE.Mesh[] = [];
  model.traverse((o) => { if (typeof o.userData.part === 'number') parts.push(o as THREE.Mesh); });
  parts.sort((a, b) => (a.userData.part as number) - (b.userData.part as number));
  const pos: number[] = [], nor: number[] = [], col: number[] = [], ipos: number[] = [], inor: number[] = [];
  const ends: number[] = [], inkEnds: number[] = [];
  let toonMat: THREE.MeshToonMaterial | null = null, inkMat: THREE.Material | null = null;
  const take = (mesh: THREE.Mesh, P: number[], N: number[], C: number[] | null) => {
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    const c = C ? ((mesh.material as THREE.MeshToonMaterial).color ?? new THREE.Color(1, 1, 1)) : null;
    for (let i = 0; i < p.count; i++) {
      P.push(p.getX(i), p.getY(i), p.getZ(i));
      N.push(n.getX(i), n.getY(i), n.getZ(i));
      if (C && c) C.push(c.r, c.g, c.b);
    }
    g.dispose();
  };
  for (const m of parts) {
    toonMat ??= (m.material as THREE.MeshToonMaterial).isMeshToonMaterial ? (m.material as THREE.MeshToonMaterial) : null;
    take(m, pos, nor, col);
    ends.push(pos.length / 3);
    for (const ch of m.children) {
      const inkMesh = ch as THREE.Mesh;
      if (!inkMesh.isMesh) continue;
      inkMat ??= inkMesh.material as THREE.Material;
      take(inkMesh, ipos, inor, null);
    }
    inkEnds.push(ipos.length / 3);
  }
  const group = new THREE.Group();
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  body.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const bodyMesh = new THREE.Mesh(body, new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: toonMat?.gradientMap ?? null }));
  group.add(bodyMesh);
  let inkMesh: THREE.Mesh | null = null;
  if (inkMat && ipos.length) {
    const ink = new THREE.BufferGeometry();
    ink.setAttribute('position', new THREE.Float32BufferAttribute(ipos, 3));
    ink.setAttribute('normal', new THREE.Float32BufferAttribute(inor, 3));
    inkMesh = new THREE.Mesh(ink, inkMat);
    group.add(inkMesh);
  }
  // The originals' shapes are no longer drawn (their materials live on in the merged meshes).
  for (const m of parts) { m.geometry.dispose(); for (const ch of m.children) (ch as THREE.Mesh).geometry?.dispose(); }
  const upTo = (n: number) => {
    const k = Math.max(0, Math.min(parts.length, n));
    body.setDrawRange(0, k ? ends[k - 1]! : 0);
    inkMesh?.geometry.setDrawRange(0, k ? inkEnds[k - 1]! : 0);
  };
  return { group, parts: parts.length, upTo };
}

/**
 * Fewer meshes for a model that moves by its bones (a hero): the parts hanging on each bone are
 * joined into one mesh per kind (shaded, glowing, ink line), with each part's colour in its
 * corners. The bones still move them exactly as before; only parts that are changed one by one
 * (none are, for now) would need to stay apart. A hero went from ~170 meshes to ~60.
 */
export function mergeByBone(model: THREE.Group): void {
  const bones = model.userData.bones as Record<string, THREE.Object3D>;
  // One shaded and one glowing material for the whole model (each part's colour is in its mesh).
  let toon: THREE.MeshToonMaterial | null = null, glow: THREE.MeshBasicMaterial | null = null;
  for (const bone of Object.values(bones)) {
    const parts = bone.children.filter((o) => typeof o.userData.part === 'number') as THREE.Mesh[];
    if (parts.length < 2) continue;
    const groups = new Map<string, { mat: THREE.Material; meshes: THREE.Mesh[]; colour: boolean }>();
    const put = (key: string, mat: THREE.Material, m: THREE.Mesh, colour: boolean) => {
      let g = groups.get(key);
      if (!g) groups.set(key, (g = { mat, meshes: [], colour }));
      g.meshes.push(m);
    };
    for (const m of parts) {
      const mat = m.material as THREE.Material & { color?: THREE.Color; gradientMap?: THREE.Texture | null };
      put(mat.type, mat, m, true);
      for (const ch of m.children) if ((ch as THREE.Mesh).isMesh) put('ink', (ch as THREE.Mesh).material as THREE.Material, ch as THREE.Mesh, false);
    }
    bone.updateMatrixWorld(true);
    const inv = bone.matrixWorld.clone().invert();
    for (const [key, g] of groups) {
      const P: number[] = [], N: number[] = [], C: number[] = [];
      for (const m of g.meshes) {
        const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
        const p = geo.getAttribute('position'), n = geo.getAttribute('normal');
        const c = (m.material as THREE.MeshToonMaterial).color;
        for (let i = 0; i < p.count; i++) {
          P.push(p.getX(i), p.getY(i), p.getZ(i));
          N.push(n.getX(i), n.getY(i), n.getZ(i));
          if (g.colour && c) C.push(c.r, c.g, c.b);
        }
        geo.dispose();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      let mat = g.mat;
      if (g.colour) {
        geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
        const src = g.mat as THREE.MeshToonMaterial;
        mat = key === 'MeshToonMaterial'
          ? (toon ??= new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: src.gradientMap ?? null }))
          : (glow ??= new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }));
      }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.merged = true;
      bone.add(mesh);
    }
    for (const m of parts) {
      bone.remove(m);
      m.geometry.dispose();
      for (const ch of m.children) (ch as THREE.Mesh).geometry?.dispose();
    }
  }
}

/** Free a model's GPU memory. */
export function dispose(model: THREE.Object3D): void {
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
    }
  });
}

// ---------- animation ----------
const EASE: Record<string, (t: number) => number> = {
  linear: (t) => t,
  sine: (t) => 0.5 - Math.cos(t * Math.PI) / 2,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  back: (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
};
function sampleKeys(keys: Key[], t: number): number {
  const k0 = keys[0]!;
  if (t <= k0[0]) return k0[1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1, e] = keys[i]!;
    const [t0, v0] = keys[i - 1]!;
    if (t <= t1) return v0 + (v1 - v0) * (EASE[e ?? 'sine'] ?? EASE.sine!)((t - t0) / (t1 - t0 || 1));
  }
  return keys[keys.length - 1]![1];
}

/**
 * Pose the model at time t of a clip. Track names: "<bone>.rot.x" (degrees), "<bone>.pos.y", or
 * "<bone>.scale.all" (size; x, y, z for one axis).
 */
export function pose(model: THREE.Object3D, def: ModelDef, clip: string, t: number): void {
  const bones = model.userData.bones as Record<string, THREE.Object3D>;
  for (const b of Object.values(bones)) {
    const r = b.userData.rest as { pos: THREE.Vector3; rot: THREE.Euler; scl: THREE.Vector3 } | undefined;
    if (!r) continue;
    b.position.copy(r.pos);
    b.rotation.copy(r.rot);
    b.scale.copy(r.scl);
  }
  const c = def.anims?.[clip];
  if (!c) return;
  const tt = c.loop === false ? Math.min(t, c.length) : t % c.length;
  for (const [name, keys] of Object.entries(c.tracks)) {
    const [bone, kind, axis] = name.split('.') as [string, string, 'x' | 'y' | 'z' | 'all'];
    const b = bones[bone];
    if (!b || !keys.length) continue;
    const v = sampleKeys(keys, tt);
    if (kind === 'rot' && axis !== 'all') b.rotation[axis] += v * DEG;
    else if (kind === 'pos' && axis !== 'all') b.position[axis] += v;
    else if (kind === 'scale') {
      const k = Math.max(1e-4, v);
      if (axis === 'all') b.scale.setScalar(k);
      else b.scale[axis] = k;
    }
  }
}

/**
 * Layer one clip over what is already posed (the hero test area plays legs from the run
 * cycle and the upper body from a skill): bones the clip moves, and that `only` accepts,
 * are put back to rest first and then moved by the clip.
 */
export function layer(model: THREE.Object3D, def: ModelDef, clip: string, t: number, only: (bone: string) => boolean = () => true): void {
  const bones = model.userData.bones as Record<string, THREE.Object3D>;
  const c = def.anims?.[clip];
  if (!c) return;
  const tt = c.loop === false ? Math.min(t, c.length) : t % c.length;
  const touched = new Set<string>();
  for (const name of Object.keys(c.tracks)) {
    const bone = name.split('.')[0]!;
    if (!only(bone) || touched.has(bone)) continue;
    touched.add(bone);
    const b = bones[bone];
    const r = b?.userData.rest as { pos: THREE.Vector3; rot: THREE.Euler; scl: THREE.Vector3 } | undefined;
    if (!b || !r) continue;
    b.position.copy(r.pos);
    b.rotation.copy(r.rot);
    b.scale.copy(r.scl);
  }
  for (const [name, keys] of Object.entries(c.tracks)) {
    const [bone, kind, axis] = name.split('.') as [string, string, 'x' | 'y' | 'z' | 'all'];
    const b = bones[bone];
    if (!b || !keys.length || !touched.has(bone)) continue;
    const v = sampleKeys(keys, tt);
    if (kind === 'rot' && axis !== 'all') b.rotation[axis] += v * DEG;
    else if (kind === 'pos' && axis !== 'all') b.position[axis] += v;
    else if (kind === 'scale') {
      const k = Math.max(1e-4, v);
      if (axis === 'all') b.scale.setScalar(k);
      else b.scale[axis] = k;
    }
  }
}

/** Problems a person (or Claude) should fix, in plain words; empty when the model builds. */
export function check(def: ModelDef): string[] {
  const out: string[] = [];
  if (!def || !Array.isArray(def.parts)) return ['少了零件清單（parts）'];
  const ids = new Set(['root']);
  for (const b of def.bones ?? []) {
    if (b.parent && !ids.has(b.parent)) out.push(`骨架「${b.id}」的上層「${b.parent}」要先定義`);
    ids.add(b.id);
  }
  def.parts.forEach((p, i) => {
    if (p.bone && !ids.has(p.bone)) out.push(`第 ${i + 1} 個零件掛在不存在的骨架「${p.bone}」上`);
    const c = p.color ?? 'team';
    if (c !== 'team' && c !== 'teamDark' && !def.palette?.[c] && !/^#[0-9a-f]{6}$/i.test(c)) out.push(`第 ${i + 1} 個零件的顏色「${c}」不在調色盤裡`);
  });
  for (const [n, c] of Object.entries(def.anims ?? {})) {
    for (const t of Object.keys(c.tracks ?? {})) {
      const [bone, kind, axis] = t.split('.');
      const ok = (kind === 'rot' || kind === 'pos') ? ['x', 'y', 'z'].includes(axis ?? '') : kind === 'scale' && ['x', 'y', 'z', 'all'].includes(axis ?? '');
      if (!ids.has(bone ?? '') || !ok) out.push(`動作「${n}」的「${t}」寫法不對`);
    }
  }
  return out;
}

export { THREE };
