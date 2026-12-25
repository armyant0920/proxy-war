// The same 3D bodies drawn without the graphics card (v0.60.2): when the browser gives the page
// no 3D surface (or takes it away), the scene Hero3D keeps is painted here, triangle by triangle,
// into an ordinary picture. Coarser than the real thing (flat facets, no ink lines but a dark
// edge round each shape, a smaller picture stretched to fit), but the characters are characters,
// not discs. It reads the scene only; nothing here needs WebGL.
import { THREE } from './rig';

/** About how many pixels the picture has at most (it is stretched over the field). */
const BUDGET = 520_000;
const INK = 0xff16120e;
const TILE = 32;
/** Light in steps, as the cartoon shading does. */
const step = (d: number) => (d < 0.18 ? 0.56 : d < 0.55 ? 0.78 : 1);

/**
 * A corner colour as the picture shows it. Corner colours (a part's two-tone `shade`, a body's
 * parts joined into one mesh) are kept the way the graphics card wants them, in linear light;
 * painted as they are they came out far too dark (v0.62.2: every shaded part, every joined body).
 */
const SHOWN = Float32Array.from({ length: 1025 }, (_, i) => { const c = i / 1024; return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; });
const shown = (v: number) => SHOWN[Math.max(0, Math.min(1024, Math.round(v * 1024)))]!;

const MV = new THREE.Matrix4();
const WM = new THREE.Matrix4();
const IM = new THREE.Matrix4();
const C = new THREE.Color();
const V = new THREE.Vector3();

/** Is this mesh something to paint (a solid, front-facing body; not an ink shell or a glow)? */
function solid(m: THREE.Material): boolean {
  return m.visible && m.side !== THREE.BackSide && !m.transparent && m.blending === THREE.NormalBlending;
}

export class Soft3D {
  readonly canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d');
  private img: ImageData | null = null;
  private px = new Uint32Array(0);
  private zb = new Float32Array(0);
  private w = 0;
  private h = 0;
  /** Screen x, y and depth of the vertices of the mesh being drawn. */
  private v = new Float32Array(3 * 1024);
  /** Which squares of the picture (TILE pixels a side) have something in them. */
  private dirty = new Uint8Array(0);
  private tw = 0;
  private th = 0;
  /** Triangles painted in the last picture, and how long it took (for problem reports). */
  tris = 0;
  ms = 0;

  /** The picture's size for a field `viewW` × `viewH` CSS pixels. */
  static size(viewW: number, viewH: number): { w: number; h: number } {
    const k = Math.min(1, Math.sqrt(BUDGET / Math.max(1, viewW * viewH)));
    return { w: Math.max(1, Math.round(viewW * k)), h: Math.max(1, Math.round(viewH * k)) };
  }

  /** Paint the scene as `cam` sees it. `sun`: the way to the light (world). */
  render(scene: THREE.Scene, cam: THREE.OrthographicCamera, w: number, h: number, sun: THREE.Vector3): void {
    if (!this.ctx) return;
    const t0 = performance.now();
    if (w !== this.w || h !== this.h || !this.img) {
      this.w = w; this.h = h;
      this.canvas.width = w; this.canvas.height = h;
      this.img = this.ctx.createImageData(w, h);
      this.px = new Uint32Array(this.img.data.buffer);
      this.zb = new Float32Array(w * h);
      this.tw = Math.ceil(w / TILE); this.th = Math.ceil(h / TILE);
      this.dirty = new Uint8Array(this.tw * this.th);
    }
    this.dirty.fill(0);
    this.px.fill(0);
    this.zb.fill(Infinity);
    this.tris = 0;
    scene.updateMatrixWorld();
    cam.updateMatrixWorld();
    const view = cam.matrixWorldInverse;
    const light = V.copy(sun).transformDirection(view).clone();
    scene.traverseVisible((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshToonMaterial | undefined;
      if (!mat || !solid(mat)) return;
      const inst = o as THREE.InstancedMesh;
      if (!inst.isInstancedMesh) { this.mesh(mesh, mat, MV.multiplyMatrices(view, mesh.matrixWorld), cam, light, 1); return; }
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, IM);
        WM.multiplyMatrices(inst.matrixWorld, IM);
        let bright = 1;
        if (inst.instanceColor) { inst.getColorAt(i, C); bright = C.r; }
        this.mesh(mesh, mat, MV.multiplyMatrices(view, WM), cam, light, bright);
      }
    });
    this.edge();
    this.ctx.putImageData(this.img, 0, 0);
    this.last = performance.now() - t0;
    this.ms = this.ms * 0.9 + this.last * 0.1;
  }
  private last = 0;

  /** One mesh (or one of a batch) with its model-to-eye matrix. */
  private mesh(mesh: THREE.Mesh, mat: THREE.MeshToonMaterial, mv: THREE.Matrix4, cam: THREE.OrthographicCamera, light: THREE.Vector3, bright: number): void {
    const geo = mesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos) return;
    const e = mv.elements;
    const kx = this.w / (cam.right - cam.left), ky = this.h / (cam.top - cam.bottom);
    // Wholly off the picture: skip it.
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const bs = geo.boundingSphere!;
    const sc = Math.sqrt(Math.max(e[0]! * e[0]! + e[1]! * e[1]! + e[2]! * e[2]!, e[4]! * e[4]! + e[5]! * e[5]! + e[6]! * e[6]!, e[8]! * e[8]! + e[9]! * e[9]! + e[10]! * e[10]!));
    const cx = (e[0]! * bs.center.x + e[4]! * bs.center.y + e[8]! * bs.center.z + e[12]! - cam.left) * kx;
    const cy = (cam.top - (e[1]! * bs.center.x + e[5]! * bs.center.y + e[9]! * bs.center.z + e[13]!)) * ky;
    const rr = bs.radius * sc * Math.max(kx, ky) + 2;
    if (cx + rr < 0 || cy + rr < 0 || cx - rr > this.w || cy - rr > this.h) return;
    for (let ty = Math.max(0, Math.floor((cy - rr) / TILE)), ty1 = Math.min(this.th - 1, Math.floor((cy + rr) / TILE)); ty <= ty1; ty++) {
      this.dirty.fill(1, ty * this.tw + Math.max(0, Math.floor((cx - rr) / TILE)), ty * this.tw + Math.min(this.tw - 1, Math.floor((cx + rr) / TILE)) + 1);
    }
    const n = pos.count;
    if (this.v.length < n * 3) this.v = new Float32Array(n * 3 * 2);
    const v = this.v;
    // (Straight from the numbers when they are plain x, y, z in a row: by far the usual case.)
    const raw = pos.itemSize === 3 && !pos.normalized && !(pos as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute ? pos.array : null;
    for (let i = 0; i < n; i++) {
      const x = raw ? raw[i * 3]! : pos.getX(i), y = raw ? raw[i * 3 + 1]! : pos.getY(i), z = raw ? raw[i * 3 + 2]! : pos.getZ(i);
      v[i * 3] = (e[0]! * x + e[4]! * y + e[8]! * z + e[12]! - cam.left) * kx;
      v[i * 3 + 1] = (cam.top - (e[1]! * x + e[5]! * y + e[9]! * z + e[13]!)) * ky;
      v[i * 3 + 2] = -(e[2]! * x + e[6]! * y + e[10]! * z + e[14]!);
    }
    C.copy(mat.color).convertLinearToSRGB();
    const r0 = C.r * 255 * bright, g0 = C.g * 255 * bright, b0 = C.b * 255 * bright;
    const unlit = (mat as unknown as THREE.MeshBasicMaterial).isMeshBasicMaterial === true;
    const col = mat.vertexColors ? (geo.attributes.color as THREE.BufferAttribute | undefined) : undefined;
    const both = mat.side === THREE.DoubleSide;
    const mirrored = mv.determinant() < 0;
    const idx = geo.index ? geo.index.array : null;
    const count = idx ? idx.length : n;
    for (let t = 0; t + 2 < count; t += 3) {
      const a = idx ? idx[t]! : t, b = idx ? idx[t + 1]! : t + 1, c = idx ? idx[t + 2]! : t + 2;
      const ax = v[a * 3]!, ay = v[a * 3 + 1]!, az = v[a * 3 + 2]!;
      const bx = v[b * 3]!, by = v[b * 3 + 1]!, bz = v[b * 3 + 2]!;
      const qx = v[c * 3]!, qy = v[c * 3 + 1]!, qz = v[c * 3 + 2]!;
      // Which way it faces on the picture (y runs down, so a front face winds clockwise).
      let area = (bx - ax) * (qy - ay) - (qx - ax) * (by - ay);
      if (mirrored) area = -area;
      if (area >= 0 && !both) continue;
      if (area === 0) continue;
      let k = 1;
      if (!unlit) {
        // The face's normal in the eye's space (turned to face the eye), against the light.
        const ux = (bx - ax) / kx, uy = -(by - ay) / ky, uz = -(bz - az);
        const wx = (qx - ax) / kx, wy = -(qy - ay) / ky, wz = -(qz - az);
        let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        k = step((nx * light.x + ny * light.y + nz * light.z) / l);
      }
      let r = r0 * k, g = g0 * k, bl = b0 * k;
      if (col) {
        r *= shown((col.getX(a) + col.getX(b) + col.getX(c)) / 3);
        g *= shown((col.getY(a) + col.getY(b) + col.getY(c)) / 3);
        bl *= shown((col.getZ(a) + col.getZ(b) + col.getZ(c)) / 3);
      }
      const rgba = 0xff000000 | (Math.min(255, bl) << 16) | (Math.min(255, g) << 8) | Math.min(255, r);
      this.fill(ax, ay, az, bx, by, bz, qx, qy, qz, rgba >>> 0);
      this.tris++;
    }
  }

  /** One triangle into the picture, nearer things over farther ones. */
  private fill(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, rgba: number): void {
    const w = this.w, h = this.h;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    if (x0 > x1 || y0 > y1) return;
    const d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (d === 0) return;
    const inv = 1 / d;
    // Depth as a plane over the picture.
    const zx = ((bz - az) * (cy - ay) - (cz - az) * (by - ay)) * inv;
    const zy = ((cz - az) * (bx - ax) - (bz - az) * (cx - ax)) * inv;
    const px = this.px, zb = this.zb;
    // How much of the triangle's two far corners each pixel holds, stepped along the row.
    const s0 = (by - cy) * inv, s1 = (cy - ay) * inv;
    const fx0 = x0 + 0.5;
    for (let y = y0; y <= y1; y++) {
      const fy = y + 0.5;
      let w0 = ((bx - fx0) * (cy - fy) - (cx - fx0) * (by - fy)) * inv;
      let w1 = ((cx - fx0) * (ay - fy) - (ax - fx0) * (cy - fy)) * inv;
      let z = az + zx * (fx0 - ax) + zy * (fy - ay);
      for (let i = y * w + x0, end = y * w + x1; i <= end; i++, w0 += s0, w1 += s1, z += zx) {
        if (w0 < 0 || w1 < 0 || w0 + w1 > 1 || z >= zb[i]!) continue;
        zb[i] = z;
        px[i] = rgba;
      }
    }
  }

  /** A dark line round every shape (where the picture ends, or something much nearer begins). */
  private edge(): void {
    const w = this.w, h = this.h, px = this.px, zb = this.zb;
    const gap = 0.45;
    this.runs((x0, y0, x1, y1) => {
      for (let y = Math.max(1, y0); y < Math.min(h - 1, y1); y++) {
        for (let i = y * w + Math.max(1, x0), end = y * w + Math.min(w - 1, x1); i < end; i++) {
          const z = zb[i]!;
          if (z === Infinity) {
            if (zb[i - 1] !== Infinity || zb[i + 1] !== Infinity || zb[i - w] !== Infinity || zb[i + w] !== Infinity) px[i] = INK;
          } else if (zb[i - 1]! < z - gap || zb[i + 1]! < z - gap || zb[i - w]! < z - gap || zb[i + w]! < z - gap) px[i] = INK;
        }
      }
    });
  }

  /** Each row's stretches of squares with something in them, as pixel boxes. */
  private runs(each: (x0: number, y0: number, x1: number, y1: number) => void): void {
    for (let ty = 0; ty < this.th; ty++) {
      for (let tx = 0; tx < this.tw; tx++) {
        if (!this.dirty[ty * this.tw + tx]) continue;
        const from = tx;
        while (tx + 1 < this.tw && this.dirty[ty * this.tw + tx + 1]) tx++;
        each(from * TILE, ty * TILE, Math.min(this.w, (tx + 1) * TILE), Math.min(this.h, (ty + 1) * TILE));
      }
    }
  }

  /**
   * Copy the picture onto `g`, stretched over `dw` × `dh` pixels: only the parts with something
   * in them (most of a field is bare ground, and stretching a whole screen each frame is slow
   * where there is no graphics card).
   */
  blit(g: CanvasRenderingContext2D, dw: number, dh: number): void {
    if (!this.w || !this.h) return;
    const t0 = performance.now();
    const kx = dw / this.w, ky = dh / this.h;
    this.runs((x0, y0, x1, y1) => g.drawImage(this.canvas, x0, y0, x1 - x0, y1 - y0, x0 * kx, y0 * ky, (x1 - x0) * kx, (y1 - y0) * ky));
    // (Counted with the painting: `ms` is the whole cost of this way of drawing, smoothed.)
    this.ms += (performance.now() - t0) * 0.1;
  }
}

/**
 * Does this 3D surface really draw? One lit box and one batched box into a small off-screen
 * picture, read back. False only when it certainly drew nothing (a surface that is there but
 * blank: the bodies would be invisible, with nothing saying why); any doubt counts as drawing.
 */
export function glDraws(gl: THREE.WebGLRenderer): boolean {
  try {
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight(0xffffff, 1));
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshToonMaterial({ color: 0xffffff });
    const a = new THREE.Mesh(geo, mat);
    a.position.x = -0.5;
    const b = new THREE.InstancedMesh(geo, mat, 1);
    b.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0.5, 0, 0));
    scene.add(a, b);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    cam.position.z = 5;
    const target = new THREE.WebGLRenderTarget(8, 4);
    const out = new Uint8Array(8 * 4 * 4);
    gl.setRenderTarget(target);
    gl.render(scene, cam);
    gl.readRenderTargetPixels(target, 0, 0, 8, 4, out);
    gl.setRenderTarget(null);
    target.dispose(); geo.dispose(); mat.dispose();
    // Left half: the plain box; right half: the batched one. Each must have left something.
    let left = 0, right = 0;
    for (let i = 0; i < 32; i++) { const lit = out[i * 4]! + out[i * 4 + 1]! + out[i * 4 + 2]! > 0 ? 1 : 0; if (i % 8 < 4) left += lit; else right += lit; }
    return left > 0 && right > 0;
  } catch {
    return true;
  }
}

/** What the browser says when asked for a 3D surface, for problem reports (v0.60.3). */
export interface GlProbe { webgl2: boolean; webgl: boolean; why?: string; framed: boolean }

/**
 * Ask the browser for each kind of 3D surface on a spare canvas and keep its own words when it
 * refuses (the `webglcontextcreationerror` message: "disabled", "blocked for this page", which
 * graphics card it tried...). Only done when the game got none.
 */
export function glProbe(): GlProbe {
  let why = '';
  const ask = (kind: string): boolean => {
    const c = document.createElement('canvas');
    c.addEventListener('webglcontextcreationerror', (e) => { why ||= (e as WebGLContextEvent).statusMessage || ''; });
    try {
      const g = c.getContext(kind) as WebGLRenderingContext | null;
      g?.getExtension('WEBGL_lose_context')?.loseContext(); // (a spare one: given straight back)
      return !!g;
    } catch (e) {
      why ||= e instanceof Error ? e.message : String(e);
      return false;
    }
  };
  const webgl2 = ask('webgl2'), webgl = ask('webgl');
  let framed = true;
  try { framed = window.top !== window.self; } catch { /* cannot look: it is in someone else's frame */ }
  return { webgl2, webgl, ...(why ? { why: why.slice(0, 400) } : {}), framed };
}
