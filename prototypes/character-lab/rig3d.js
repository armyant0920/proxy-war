// Character lab: a character is DATA — bones, simple solid parts on those bones, a palette
// with team-colour slots, and keyframed animation clips. This file turns that data into a
// three.js model and renders inspection sheets (several angles, game size, both teams,
// animation frames) so whoever writes the data — a person or an AI — can SEE the result.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const TEAMS = { blue: ['#3d8bfd', '#1f4fa8'], red: ['#ff5a45', '#a8281c'] };
const DEG = Math.PI / 180;

// ---------- shapes ----------
function shapeGeometry(p, low) {
  const s = p.size ?? [1, 1, 1];
  // Low-poly style: fewer sides on every round shape, unless the part says otherwise.
  if (low && p.seg == null) p = { ...p, seg: { sphere: 7, cyl: 7, cone: 6, capsule: 6, torus: 10, lathe: 7 }[p.shape] };
  switch (p.shape) {
    case 'box':
      return new RoundedBoxGeometry(s[0], s[1], s[2], 2, Math.min(p.round ?? 0.02, Math.min(...s) / 2.01));
    case 'sphere': {
      const g = new THREE.SphereGeometry(0.5, p.seg ?? 20, Math.round((p.seg ?? 20) * 0.7), 0, Math.PI * 2, 0, (p.cut ?? 1) * Math.PI);
      g.scale(s[0], s[1], s[2]);
      return g;
    }
    case 'cyl': {
      // size: [radiusTop, height, radiusBottom]
      return new THREE.CylinderGeometry(s[0], s[2] ?? s[0], s[1], p.seg ?? 16, 1, false);
    }
    case 'cone':
      return new THREE.ConeGeometry(s[0], s[1], p.seg ?? 16);
    case 'capsule':
      return new THREE.CapsuleGeometry(s[0], s[1], 4, p.seg ?? 12);
    case 'torus':
      return new THREE.TorusGeometry(s[0], s[1], 8, p.seg ?? 20, (p.arc ?? 360) * DEG);
    case 'lathe': {
      // points: [[radius, y], ...] bottom to top
      const pts = p.points.map(([r, y]) => new THREE.Vector2(r, y));
      return new THREE.LatheGeometry(pts, p.seg ?? 16);
    }
    case 'extrude': {
      // points: 2D outline in the x/y plane; depth along z (centred)
      const sh = new THREE.Shape(p.points.map(([x, y]) => new THREE.Vector2(x, y)));
      const d = p.depth ?? 0.05;
      const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: (p.bevel ?? 0) > 0, bevelSize: p.bevel ?? 0, bevelThickness: p.bevel ?? 0, bevelSegments: 1, curveSegments: 6 });
      g.translate(0, 0, -d / 2);
      return g;
    }
    case 'rock': {
      // A faceted lump (stone, crystal cluster, bone plate); detail 0 = 20 faces, 1 = 80.
      const g = new THREE.IcosahedronGeometry(0.5, p.detail ?? 0);
      g.scale(s[0], s[1], s[2]);
      return g;
    }
    case 'gem': {
      const g = new THREE.OctahedronGeometry(0.5, 0);
      g.scale(s[0], s[1], s[2]);
      return g;
    }
    default:
      throw new Error(`unknown shape "${p.shape}" (box, sphere, cyl, cone, capsule, torus, lathe, extrude, rock, gem)`);
  }
}

// ---------- toon look ----------
const gradient = (() => {
  const c = new Uint8Array([70, 70, 70, 255, 160, 160, 160, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(c, 3, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();

const gradient4 = (() => {
  const c = new Uint8Array([90, 90, 90, 255, 150, 150, 150, 255, 205, 205, 205, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(c, 4, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
})();

function colourOf(def, slot, team) {
  if (slot === 'team') return TEAMS[team][0];
  if (slot === 'teamDark') return TEAMS[team][1];
  const c = def.palette?.[slot] ?? slot;
  if (!/^#[0-9a-f]{6}$/i.test(c)) throw new Error(`colour "${slot}" is not in the palette (or #rrggbb)`);
  return c;
}

/** Build the model: bones are groups, parts are meshes under their bone. */
export function build(def, team = 'blue', opts = {}) {
  const root = new THREE.Group();
  const bones = { root };
  for (const b of def.bones ?? []) {
    const g = new THREE.Group();
    g.name = b.id;
    g.position.set(...(b.at ?? [0, 0, 0]));
    if (b.rot) g.rotation.set(b.rot[0] * DEG, b.rot[1] * DEG, b.rot[2] * DEG);
    if (b.scale !== undefined) g.scale.setScalar(Math.max(1e-4, b.scale));
    g.userData.rest = { pos: g.position.clone(), rot: g.rotation.clone(), scl: g.scale.clone() };
    const parent = bones[b.parent ?? 'root'];
    if (!parent) throw new Error(`bone "${b.id}": parent "${b.parent}" is not defined before it`);
    parent.add(g);
    bones[b.id] = g;
  }
  root.userData.rest = { pos: root.position.clone(), rot: root.rotation.clone(), scl: root.scale.clone() };
  const low = def.style?.look === 'lowpoly';
  const outline = opts.outline ?? def.style?.outline ?? (low ? 0.012 : 0.025);
  for (const p of def.parts ?? []) {
    const bone = bones[p.bone ?? 'root'];
    if (!bone) throw new Error(`part on unknown bone "${p.bone}"`);
    const geo = shapeGeometry(p, low);
    const col = new THREE.Color(colourOf(def, p.color ?? 'team', team));
    const mat = p.glow
      ? new THREE.MeshBasicMaterial({ color: col })
      : low
        ? new THREE.MeshToonMaterial({ color: col, gradientMap: gradient4, flatShading: true })
        : new THREE.MeshToonMaterial({ color: col, gradientMap: gradient });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...(p.at ?? [0, 0, 0]));
    if (p.rot) mesh.rotation.set(p.rot[0] * DEG, p.rot[1] * DEG, p.rot[2] * DEG);
    if (p.scale) mesh.scale.set(...p.scale);
    if (p.mirror) {
      // A mirrored copy across x (left/right pairs: arms, legs, shoulder plates).
      const m2 = mesh.clone();
      m2.position.x = -m2.position.x;
      m2.rotation.y = -m2.rotation.y;
      m2.rotation.z = -m2.rotation.z;
      const mb = bones[p.mirror === true ? (p.bone ?? 'root') : p.mirror];
      mb.add(m2);
      if (outline) addOutline(m2, outline);
    }
    bone.add(mesh);
    if (outline && !p.glow) addOutline(mesh, outline);
  }
  root.userData.bones = bones;
  return root;
}

function addOutline(mesh, w) {
  // Inverted hull pushed out along the normals: an even ink line around every part.
  const m = new THREE.MeshBasicMaterial({ color: 0x14110e, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.ow = { value: w };
    sh.vertexShader = 'uniform float ow;\n' + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normalize(normal) * ow;');
  };
  const o = new THREE.Mesh(mesh.geometry, m);
  mesh.add(o);
}

// ---------- animation ----------
const EASE = {
  linear: (t) => t,
  sine: (t) => 0.5 - Math.cos(t * Math.PI) / 2,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  back: (t) => { const c = 1.7; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
};
function sample(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1, e] = keys[i];
    const [t0, v0] = keys[i - 1];
    if (t <= t1) return v0 + (v1 - v0) * (EASE[e ?? 'sine'] ?? EASE.sine)((t - t0) / (t1 - t0 || 1));
  }
  return keys[keys.length - 1][1];
}

/** Pose the model at time t of a clip. Track names: "<bone>.rot.x" (degrees) or "<bone>.pos.y" (units). */
export function pose(model, def, clip, t) {
  const bones = model.userData.bones;
  for (const b of Object.values(bones)) {
    const r = b.userData.rest;
    if (!r) continue;
    b.position.copy(r.pos);
    b.rotation.copy(r.rot);
    if (r.scl) b.scale.copy(r.scl);
  }
  const c = def.anims?.[clip];
  if (!c) return;
  const tt = c.loop === false ? Math.min(t, c.length) : t % c.length;
  for (const [name, keys] of Object.entries(c.tracks)) {
    const [bone, kind, axis] = name.split('.');
    const b = bones[bone];
    if (!b) throw new Error(`clip ${clip}: unknown bone "${bone}"`);
    const v = sample(keys, tt);
    if (kind === 'rot') b.rotation[axis] += v * DEG;
    else if (kind === 'pos') b.position[axis] += v;
    else if (kind === 'scale') { const k = Math.max(1e-4, v); if (axis === 'all') b.scale.setScalar(k); else b.scale[axis] = k; }
    else throw new Error(`clip ${clip}: track "${name}" must be <bone>.rot.<x|y|z> or <bone>.pos.<x|y|z>`);
  }
}

// ---------- rendering ----------
let renderer = null;
function getRenderer() {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
    renderer.setPixelRatio(1);
  }
  return renderer;
}

function scene(model) {
  const s = new THREE.Scene();
  s.add(new THREE.AmbientLight(0xffffff, 0.9));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-3, 6, 4); // top-left-front, like the game's light
  s.add(sun);
  s.add(model);
  return s;
}

/** Height of the character (for framing). */
function bounds(model) {
  const b = new THREE.Box3().setFromObject(model);
  return b;
}

/**
 * One view into a canvas. az: degrees around the character (0 = front), el: camera elevation
 * (0 = level, 90 = straight down). Orthographic, framed on the character.
 */
export function view(model, { az = 0, el = 10, size = 256, pad = 1.15, bg = null, frame = null, pixel = 0 }) {
  const r = getRenderer();
  const w = size, h = size;
  r.setSize(w, h, false);
  const box = frame ?? bounds(model);
  const c = box.getCenter(new THREE.Vector3());
  const ext = box.getSize(new THREE.Vector3());
  const half = (Math.max(ext.x, ext.y, ext.z) / 2) * pad;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, 100);
  const d = 10;
  cam.position.set(c.x + d * Math.sin(az * DEG) * Math.cos(el * DEG), c.y + d * Math.sin(el * DEG), c.z + d * Math.cos(az * DEG) * Math.cos(el * DEG));
  cam.up.set(0, 1, 0);
  if (el > 89) cam.up.set(0, 0, -1);
  cam.lookAt(c);
  const s = scene(model);
  r.setClearColor(bg ?? 0x000000, bg ? 1 : 0);
  if (pixel) {
    // Render small, then the sheet scales it up with nearest-neighbour: a pixel-art look from the same model.
    r.setSize(pixel, pixel, false);
  }
  r.render(s, cam);
  s.remove(model);
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const g = out.getContext('2d');
  g.imageSmoothingEnabled = !pixel;
  g.drawImage(r.domElement, 0, 0, pixel || w, pixel || h, 0, 0, w, h);
  return out;
}

/** The inspection sheet: what a reviewer needs to judge a character in one image. */
export function sheet(def, { title = def.name ?? '', ref = null } = {}) {
  const W = ref ? 1700 : 1280;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = 1160;
  const g = cv.getContext('2d');
  g.fillStyle = '#e9e6de';
  g.fillRect(0, 0, W, cv.height);
  g.fillStyle = '#222';
  g.font = '600 22px system-ui, sans-serif';
  g.fillText(title, 16, 30);
  g.font = '13px system-ui, sans-serif';
  const label = (t, x, y) => { g.fillStyle = '#555'; g.fillText(t, x, y); };

  const blue = build(def, 'blue');
  const red = build(def, 'red');
  pose(blue, def, 'idle', 0);
  pose(red, def, 'idle', 0);
  const frame = bounds(blue);
  // Row 1: turnaround
  const turn = [['正面', 0, 8], ['斜前 45°', 40, 12], ['側面', 90, 8], ['背面', 180, 8], ['遊戲視角 3/4 俯視', 35, 50]];
  turn.forEach(([n, az, el], i) => {
    g.drawImage(view(blue, { az, el, size: 240, frame }), 16 + i * 250, 44);
    label(n, 20 + i * 250, 300);
  });
  // Row 2: game size — straight down and 3/4, both teams, at real size and 2x pixel
  let x = 16;
  const y2 = 330;
  g.fillStyle = '#7a7f62';
  g.fillRect(x - 6, y2 - 6, 520, 150);
  for (const [m, tn] of [[blue, '藍'], [red, '紅']]) {
    for (const [az, el, n] of [[35, 50, '3/4'], [0, 89.9, '正上']]) {
      const c = view(m, { az, el, size: 48, frame });
      g.drawImage(c, x, y2);
      g.fillStyle = '#eee';
      g.fillText(`${tn}・${n}・實際 48px`, x, y2 + 64);
      x += 128;
    }
  }
  x = 560;
  for (const [m, tn] of [[blue, '藍'], [red, '紅']]) {
    const c = view(m, { az: 35, el: 50, size: 128, frame, pixel: 40 });
    g.drawImage(c, x, y2 - 4);
    label(`像素化 40px（${tn}）`, x, y2 + 138);
    x += 140;
  }
  // Row 3+: animation strips at game angle
  const clips = Object.keys(def.anims ?? {});
  let y = 500;
  for (const clip of clips.slice(0, 4)) {
    const c = def.anims[clip];
    const n = 8;
    label(`${clip}（${c.length}s）`, 16, y + 12);
    for (let i = 0; i < n; i++) {
      pose(blue, def, clip, (c.length * i) / n);
      g.drawImage(view(blue, { az: 35, el: 30, size: 120, frame: frame.clone().expandByScalar(0.15) }), 110 + i * 125, y - 10);
    }
    y += 125;
  }
  // Last row: the eight directions a top-down game needs, at the game's camera angle.
  pose(blue, def, 'idle', 0);
  label('八個方向（遊戲視角）', 16, 1010);
  for (let i = 0; i < 8; i++) g.drawImage(view(blue, { az: i * 45, el: 50, size: 120, frame: frame.clone().expandByScalar(0.15) }), 110 + i * 125, 1025);
  if (ref) {
    // The reference beside the result, for comparing silhouette, colours and features.
    const k = Math.min(400 / ref.width, 940 / ref.height);
    g.drawImage(ref, 1290, 44, ref.width * k, ref.height * k);
    label('參考圖', 1290, 40);
  }
  return cv;
}

/**
 * Bake sprites for the game: every direction x every frame x both teams into one atlas, drawn
 * later by the game's 2D renderer like any image. Returns the atlas and how long it took.
 */
export function bake(def, { dirs = 8, size = 64, frames = { idle: 4, walk: 8, attack: 8 } } = {}) {
  const t0 = performance.now();
  const clips = Object.entries(frames).filter(([c]) => def.anims?.[c]);
  const cols = dirs;
  const rows = clips.reduce((a, [, n]) => a + n, 0) * 2;
  const atlas = document.createElement('canvas');
  atlas.width = cols * size;
  atlas.height = rows * size;
  const g = atlas.getContext('2d');
  let row = 0;
  for (const team of ['blue', 'red']) {
    const m = build(def, team);
    pose(m, def, 'idle', 0);
    const frame = bounds(m).expandByScalar(0.15);
    for (const [clip, n] of clips) {
      for (let f = 0; f < n; f++) {
        pose(m, def, clip, (def.anims[clip].length * f) / n);
        for (let d = 0; d < dirs; d++) g.drawImage(view(m, { az: (d * 360) / dirs, el: 50, size, frame }), d * size, row * size);
        row++;
      }
    }
  }
  return { atlas, ms: performance.now() - t0, sprites: rows * cols };
}

export { THREE };
