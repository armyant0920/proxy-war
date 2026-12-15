// Direction C: real-time 3D on WebGPU. Every model is assembled in code from
// boxes, cylinders and spheres (a "part list"), drawn with one instanced
// pipeline; sun shadows via a shadow map; fog of war sampled in the shader.
const GPU3D = (() => {
  // ---------- math (column-major) ----------
  const M = {
    id: () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
    mul(a, b) {
      const o = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      return o;
    },
    T(x, y, z) { const m = M.id(); m[12] = x; m[13] = y; m[14] = z; return m; },
    S(x, y, z) { const m = M.id(); m[0] = x; m[5] = y; m[10] = z; return m; },
    Ry(a) { const m = M.id(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
    Rz(a) { const m = M.id(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
    Rx(a) { const m = M.id(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
    persp(fy, asp, n, f) { const m = new Float32Array(16), t = 1 / Math.tan(fy / 2); m[0] = t / asp; m[5] = t; m[10] = f / (n - f); m[11] = -1; m[14] = (f * n) / (n - f); return m; },
    ortho(l, r, b, t, n, f) { const m = M.id(); m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = 1 / (n - f); m[12] = (l + r) / (l - r); m[13] = (t + b) / (b - t); m[14] = n / (n - f); return m; },
    look(e, c, up) {
      const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      const nrm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
      const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const z = nrm(sub(e, c)), x = nrm(cr(up, z)), y = cr(z, x);
      return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
    },
    xf(m, x, y, z) { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, w]; },
  };

  // ---------- meshes: interleaved pos3 nrm3 col3 ----------
  function meshData() {
    const out = {};
    const make = () => ({ v: [], i: [] });
    const vert = (d, p, n, c = [1, 1, 1]) => { d.v.push(...p, ...n, ...c); return d.v.length / 9 - 1; };
    // cube
    {
      const d = make();
      const F = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [0, 0, -1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
      for (const [n, u, w] of F) {
        const b = d.v.length / 9;
        for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
          vert(d, [0, 1, 2].map((k) => n[k] * 0.5 + u[k] * a * 0.5 + w[k] * c * 0.5), n);
        d.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      // make winding consistent (counter-clockwise from outside)
      for (let k = 0; k < d.i.length; k += 3) {
        const [a, b, c] = [d.i[k], d.i[k + 1], d.i[k + 2]].map((x) => d.v.slice(x * 9, x * 9 + 6));
        const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        if (cr[0] * a[3] + cr[1] * a[4] + cr[2] * a[5] < 0) { const t = d.i[k + 1]; d.i[k + 1] = d.i[k + 2]; d.i[k + 2] = t; }
      }
      out.cube = d;
    }
    // cylinder (radius .5, y -.5..+.5); seg 4 = square pyramid-ish base for cones
    const cyl = (seg, top = 0.5, flat = false) => {
      const d = make();
      for (let s = 0; s < seg; s++) {
        const a0 = (s / seg) * Math.PI * 2, a1 = ((s + 1) / seg) * Math.PI * 2;
        const p = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
        const slope = (0.5 - top);
        const nA = (a) => { const v = [Math.cos(a), slope, Math.sin(a)]; const l = Math.hypot(...v); return v.map((x) => x / l); };
        const am = (a0 + a1) / 2;
        const b = d.v.length / 9;
        vert(d, p(a0, 0.5, -0.5), flat ? nA(am) : nA(a0)); vert(d, p(a1, 0.5, -0.5), flat ? nA(am) : nA(a1));
        vert(d, p(a1, top, 0.5), flat ? nA(am) : nA(a1)); vert(d, p(a0, top, 0.5), flat ? nA(am) : nA(a0));
        d.i.push(b, b + 2, b + 1, b, b + 3, b + 2);
        const c1 = vert(d, [0, 0.5, 0], [0, 1, 0]), c2 = vert(d, p(a0, top, 0.5), [0, 1, 0]), c3 = vert(d, p(a1, top, 0.5), [0, 1, 0]);
        if (top > 0) d.i.push(c1, c3, c2);
        const e1 = vert(d, [0, -0.5, 0], [0, -1, 0]), e2 = vert(d, p(a0, 0.5, -0.5), [0, -1, 0]), e3 = vert(d, p(a1, 0.5, -0.5), [0, -1, 0]);
        d.i.push(e1, e2, e3);
      }
      return d;
    };
    out.cyl = cyl(18);
    out.cone = cyl(18, 0, false);
    out.pyr = cyl(4, 0, true);
    out.hexa = cyl(6, 0.5, true);
    // sphere
    {
      const d = make(), R = 14, C = 10;
      for (let y = 0; y <= C; y++) for (let x = 0; x <= R; x++) {
        const th = (y / C) * Math.PI, ph = (x / R) * Math.PI * 2;
        const n = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
        vert(d, n.map((k) => k * 0.5), n);
      }
      for (let y = 0; y < C; y++) for (let x = 0; x < R; x++) {
        const a = y * (R + 1) + x, b = a + R + 1;
        d.i.push(a, a + 1, b, a + 1, b + 1, b);
      }
      out.sph = d;
    }
    // prism roof: triangle in XY, extruded along z
    {
      const d = make();
      const P = [[-0.5, -0.5], [0.5, -0.5], [0, 0.5]];
      const quad = (a, b, n) => { const k = d.v.length / 9; vert(d, [a[0], a[1], -0.5], n); vert(d, [b[0], b[1], -0.5], n); vert(d, [b[0], b[1], 0.5], n); vert(d, [a[0], a[1], 0.5], n); d.i.push(k, k + 2, k + 1, k, k + 3, k + 2); };
      quad(P[1], P[2], [0.894, 0.447, 0]); quad(P[2], P[0], [-0.894, 0.447, 0]); quad(P[0], P[1], [0, -1, 0]);
      for (const z of [-0.5, 0.5]) { const k = d.v.length / 9; for (const p of P) vert(d, [p[0], p[1], z], [0, 0, Math.sign(z)]); d.i.push(...(z > 0 ? [k, k + 1, k + 2] : [k, k + 2, k + 1])); }
      out.prism = d;
    }
    // flat ring and disc (y=0, facing up)
    const ring = (inner, seg) => {
      const d = make();
      for (let s = 0; s <= seg; s++) { const a = (s / seg) * Math.PI * 2; vert(d, [Math.cos(a) * inner, 0, Math.sin(a) * inner], [0, 1, 0]); vert(d, [Math.cos(a), 0, Math.sin(a)], [0, 1, 0]); }
      for (let s = 0; s < seg; s++) { const k = s * 2; d.i.push(k, k + 1, k + 3, k, k + 3, k + 2); }
      return d;
    };
    out.ring = ring(0.9, 72);
    out.ringThin = ring(0.97, 96);
    out.disc = ring(0, 40);
    // rocks: low-poly, flat shaded, with vertex colour
    for (let r = 0; r < 5; r++) {
      const rnd = mulberry(900 + r), d = make();
      const pts = [];
      const N = 26;
      for (let k = 0; k < N; k++) {
        const y = 1 - (k / (N - 1)) * 2, rad = Math.sqrt(1 - y * y), th = k * 2.39996;
        const j = 0.75 + rnd() * 0.4;
        pts.push([Math.cos(th) * rad * j * 0.5, Math.max(-0.25, y * 0.5 * j), Math.sin(th) * rad * j * 0.5]);
      }
      // convex-ish hull by triangulating against the centroid: fan on a sphere param
      const tris = [];
      for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) for (let c = b + 1; c < N; c++) {
        const A = pts[a], B = pts[b], C = pts[c];
        const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
        let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const l = Math.hypot(...n);
        if (l < 1e-6) continue;
        n = n.map((x) => x / l);
        const dd = n[0] * A[0] + n[1] * A[1] + n[2] * A[2];
        let pos = 0, neg = 0;
        for (const P of pts) { const s = n[0] * P[0] + n[1] * P[1] + n[2] * P[2] - dd; if (s > 1e-5) pos++; else if (s < -1e-5) neg++; }
        if (pos && neg) continue;
        tris.push(pos ? [a, c, b, n.map((x) => -x)] : [a, b, c, n]);
      }
      for (const [a, b, c, n] of tris) {
        const shade = 0.82 + rnd() * 0.22 - (n[1] < 0 ? 0.25 : 0);
        const col = [0.56 * shade, 0.52 * shade, 0.46 * shade];
        const k = d.v.length / 9;
        vert(d, pts[a], n, col); vert(d, pts[b], n, col); vert(d, pts[c], n, col);
        d.i.push(k, k + 1, k + 2);
      }
      out['rock' + r] = d;
    }
    // terrain: grid with colour variation
    {
      const d = make(), S2 = 2, rnd = mulberry(31);
      const gw = W * S2, gh = H * S2;
      const base = [0.80, 0.71, 0.53], dark = [0.72, 0.62, 0.44], light = [0.85, 0.77, 0.60];
      const val = new Float32Array((gw + 1) * (gh + 1));
      for (let k = 0; k < 70; k++) {
        const cx = rnd() * W, cy = rnd() * H, r = 1.5 + rnd() * 4, sgn = rnd() < 0.5 ? -1 : 1;
        for (let y = 0; y <= gh; y++) for (let x = 0; x <= gw; x++) { const dd = Math.hypot(x / S2 - cx, (y / S2 - cy) * 1.3); if (dd < r) val[y * (gw + 1) + x] += sgn * (1 - dd / r) * 0.8; }
      }
      for (let y = 0; y <= gh; y++) for (let x = 0; x <= gw; x++) {
        const v = Math.max(-1, Math.min(1, val[y * (gw + 1) + x] + (rnd() - 0.5) * 0.25));
        const c = v < 0 ? base.map((b, i) => b + (dark[i] - b) * -v) : base.map((b, i) => b + (light[i] - b) * v);
        vert(d, [x / S2, 0, y / S2], [0, 1, 0], c);
      }
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const a = y * (gw + 1) + x, b = a + gw + 1; d.i.push(a, b, a + 1, a + 1, b, b + 1); }
      out.terrain = d;
    }
    return out;
  }

  const SHADER = /* wgsl */ `
struct Uni { vp: mat4x4f, lvp: mat4x4f, sun: vec4f, fog: vec4f };
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var shadowTex: texture_depth_2d;
@group(0) @binding(2) var shadowSmp: sampler_comparison;
@group(0) @binding(3) var fogTex: texture_2d<f32>;
@group(0) @binding(4) var fogSmp: sampler;
struct VIn { @location(0) pos: vec3f, @location(1) nrm: vec3f, @location(2) col: vec3f,
  @location(3) m0: vec4f, @location(4) m1: vec4f, @location(5) m2: vec4f, @location(6) m3: vec4f,
  @location(7) icol: vec4f, @location(8) ipar: vec4f };
struct VOut { @builtin(position) clip: vec4f, @location(0) world: vec3f, @location(1) nrm: vec3f, @location(2) col: vec4f, @location(3) par: vec4f };
@vertex fn vs(v: VIn) -> VOut {
  let m = mat4x4f(v.m0, v.m1, v.m2, v.m3);
  let w = m * vec4f(v.pos, 1.0);
  var o: VOut;
  o.clip = U.vp * w; o.world = w.xyz;
  o.nrm = normalize((m * vec4f(v.nrm, 0.0)).xyz);
  o.col = vec4f(v.col * v.icol.rgb, v.icol.a); o.par = v.ipar;
  return o;
}
@vertex fn vsShadow(v: VIn) -> @builtin(position) vec4f {
  let m = mat4x4f(v.m0, v.m1, v.m2, v.m3);
  return U.lvp * m * vec4f(v.pos, 1.0);
}
fn fogAt(w: vec3f) -> f32 {
  let f = textureSampleLevel(fogTex, fogSmp, vec2f(w.x / U.fog.x, w.z / U.fog.y), 0.0).r;
  return select(1.0, f, U.fog.z > 0.5);
}
fn shadowAt(w: vec3f, n: vec3f) -> f32 {
  let lp = U.lvp * vec4f(w + n * 0.05, 1.0);
  let uv = vec2f(lp.x * 0.5 + 0.5, -lp.y * 0.5 + 0.5);
  let d = lp.z - 0.0015;
  var s = 0.0;
  let tx = 1.0 / 2048.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    s += textureSampleCompareLevel(shadowTex, shadowSmp, uv + vec2f(f32(x), f32(y)) * tx * 1.5, d);
  } }
  return s / 9.0;
}
@fragment fn fsLit(i: VOut) -> @location(0) vec4f {
  let n = normalize(i.nrm);
  let L = normalize(U.sun.xyz);
  let diff = max(dot(n, L), 0.0);
  let sh = shadowAt(i.world, n);
  let hemi = mix(vec3f(0.36, 0.30, 0.26), vec3f(0.60, 0.68, 0.82), n.y * 0.5 + 0.5);
  var c = i.col.rgb * (hemi * 0.62 + vec3f(1.0, 0.94, 0.82) * diff * mix(0.25, 1.0, sh) * 0.78);
  c = mix(c, i.col.rgb * 1.2, i.par.x);
  let f = fogAt(i.world);
  c = mix(vec3f(0.05, 0.06, 0.09), c, f);
  return vec4f(pow(c, vec3f(0.95)), 1.0);
}
@fragment fn fsGlow(i: VOut) -> @location(0) vec4f {
  let f = fogAt(i.world);
  return vec4f(i.col.rgb * mix(0.35, 1.0, f), i.col.a);
}`;

  const HEX = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const TEAMC = [{ T: HEX('#3a7cf2'), t: HEX('#1d4497'), L: HEX('#93c4ff') }, { T: HEX('#e8452f'), t: HEX('#8e2015'), L: HEX('#ffa08c') }];
  const COL = { skin: HEX('#f0c09a'), metal: HEX('#3b404a'), steel: HEX('#c9d2dc'), pants: HEX('#3a3f4a'), boot: HEX('#26211d'), leather: HEX('#7a5232'), gold: HEX('#ffcf4a'), white: HEX('#efebe2'), stone: HEX('#a39b8b'), stoneD: HEX('#7d7568'), dark: HEX('#2a2522'), win: HEX('#ffd77a'), heal: HEX('#5ee08a'), flash: HEX('#fff0a0') };

  // Part lists: [mesh, colour, at[x,y,z], size[x,y,z], opts]. Unit faces +x.
  const BODY = {
    rifleman: { s: 1, parts: [
      ['cube', 'pants', [0, 0.12, 0.07], [0.1, 0.24, 0.09], { leg: 1 }], ['cube', 'pants', [0, 0.12, -0.07], [0.1, 0.24, 0.09], { leg: -1 }],
      ['cube', 'T', [0, 0.38, 0], [0.2, 0.28, 0.26]], ['cube', 'leather', [0, 0.25, 0], [0.21, 0.04, 0.27]],
      ['cube', 'T', [0.1, 0.42, 0.12], [0.22, 0.07, 0.07]],
      ['sph', 'skin', [0.01, 0.6, 0], [0.17, 0.17, 0.17]], ['sph', 'T', [-0.01, 0.65, 0], [0.22, 0.14, 0.22]], ['cyl', 't', [0, 0.62, 0], [0.25, 0.025, 0.25]],
      ['cube', 'metal', [0.2, 0.42, 0.1], [0.42, 0.05, 0.05], { gun: 1 }], ['cube', 'leather', [0.0, 0.4, 0.1], [0.12, 0.07, 0.05], { gun: 1 }],
    ], muzzle: [0.45, 0.42, 0.1] },
    assault: { s: 1, parts: [
      ['cube', 'pants', [0, 0.12, 0.07], [0.1, 0.24, 0.09], { leg: 1 }], ['cube', 'pants', [0, 0.12, -0.07], [0.1, 0.24, 0.09], { leg: -1 }],
      ['cube', 'T', [0, 0.38, 0], [0.2, 0.28, 0.26]], ['cube', 'L', [0.02, 0.4, 0], [0.21, 0.18, 0.27]],
      ['sph', 'skin', [0.01, 0.6, 0], [0.17, 0.17, 0.17]], ['sph', 'T', [-0.01, 0.65, 0], [0.22, 0.14, 0.22]],
      ['cube', 'steel', [0.2, 0.44, 0.14], [0.26, 0.03, 0.04], { blade: 1 }], ['cube', 'leather', [0.07, 0.44, 0.14], [0.06, 0.05, 0.05], { blade: 1 }],
    ] },
    heavy: { s: 1.25, parts: [
      ['cube', 'pants', [0, 0.12, 0.09], [0.13, 0.24, 0.12], { leg: 1 }], ['cube', 'pants', [0, 0.12, -0.09], [0.13, 0.24, 0.12], { leg: -1 }],
      ['cube', 'T', [0, 0.4, 0], [0.26, 0.32, 0.34]], ['cube', 't', [-0.19, 0.44, 0], [0.14, 0.28, 0.26]],
      ['sph', 'L', [0, 0.54, 0.17], [0.14, 0.12, 0.14]], ['sph', 'L', [0, 0.54, -0.17], [0.14, 0.12, 0.14]],
      ['sph', 'skin', [0.02, 0.66, 0], [0.17, 0.17, 0.17]], ['sph', 'T', [0, 0.71, 0], [0.25, 0.17, 0.25]], ['cube', 'dark', [0.09, 0.66, 0], [0.04, 0.05, 0.16]],
      ['cyl', 'metal', [0.24, 0.43, 0.15], [0.12, 0.56, 0.12], { rz: Math.PI / 2, gun: 1 }], ['cyl', 'dark', [0.5, 0.43, 0.15], [0.15, 0.06, 0.15], { rz: Math.PI / 2, gun: 1 }],
    ], muzzle: [0.58, 0.43, 0.15] },
    commander: { s: 1.15, parts: [
      ['cube', 'pants', [0, 0.12, 0.07], [0.1, 0.24, 0.09], { leg: 1 }], ['cube', 'pants', [0, 0.12, -0.07], [0.1, 0.24, 0.09], { leg: -1 }],
      ['cube', 'T', [0, 0.38, 0], [0.22, 0.36, 0.28]], ['cube', 'gold', [0, 0.26, 0], [0.23, 0.035, 0.29]],
      ['cube', 't', [-0.14, 0.38, 0], [0.04, 0.42, 0.3], { cape: 1 }],
      ['cube', 'gold', [0, 0.55, 0.15], [0.1, 0.03, 0.06]], ['cube', 'gold', [0, 0.55, -0.15], [0.1, 0.03, 0.06]],
      ['sph', 'skin', [0.01, 0.63, 0], [0.17, 0.17, 0.17]], ['cyl', 't', [0, 0.72, 0], [0.22, 0.07, 0.22]], ['cube', 'dark', [0.1, 0.69, 0], [0.1, 0.015, 0.18]], ['sph', 'gold', [0.1, 0.73, 0], [0.04, 0.04, 0.04]],
      ['cube', 'metal', [0.18, 0.42, 0.13], [0.16, 0.05, 0.04], { gun: 1 }],
    ], muzzle: [0.28, 0.42, 0.13] },
    vanguard: { s: 1.3, parts: [
      ['cube', 'pants', [0, 0.12, 0.09], [0.13, 0.24, 0.12], { leg: 1 }], ['cube', 'pants', [0, 0.12, -0.09], [0.13, 0.24, 0.12], { leg: -1 }],
      ['cube', 'T', [0, 0.4, 0], [0.26, 0.32, 0.34]], ['sph', 'L', [0, 0.55, 0.18], [0.16, 0.13, 0.16]], ['sph', 'L', [0, 0.55, -0.18], [0.16, 0.13, 0.16]],
      ['sph', 'skin', [0.02, 0.66, 0], [0.16, 0.16, 0.16]], ['sph', 'T', [0, 0.7, 0], [0.24, 0.18, 0.24]], ['cube', 'dark', [0.1, 0.67, 0], [0.03, 0.035, 0.18]],
      ['cube', 'L', [0.18, 0.4, -0.18], [0.05, 0.4, 0.3]], ['cube', 'gold', [0.21, 0.42, -0.18], [0.02, 0.18, 0.06]],
      ['cube', 'steel', [0.26, 0.48, 0.2], [0.5, 0.04, 0.05], { blade: 1 }], ['cube', 'gold', [0.02, 0.48, 0.2], [0.04, 0.03, 0.12], { blade: 1 }],
    ] },
  };

  let dev, ctx, fmt, meshes = {}, pipes = {}, ubuf, inst, instCap = 6000, shadowTex, fogTex, groups = {}, msaa, depth, sizeKey = '', deco = [];
  const OPAQUE = ['terrain', 'rock0', 'rock1', 'rock2', 'rock3', 'rock4', 'cube', 'cyl', 'cone', 'pyr', 'hexa', 'sph', 'prism'];
  const GLOW = ['ring', 'ringThin', 'disc', 'sph', 'cube', 'cyl'];

  async function init(canvas) {
    if (!navigator.gpu) throw new Error('navigator.gpu 不存在');
    const ad = await navigator.gpu.requestAdapter();
    if (!ad) throw new Error('找不到 GPU 介面卡');
    dev = await ad.requestDevice();
    dev.addEventListener('uncapturederror', (e) => console.error('webgpu:', e.error.message));
    ctx = canvas.getContext('webgpu');
    fmt = navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({ device: dev, format: fmt, alphaMode: 'opaque', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const data = meshData();
    for (const [k, d] of Object.entries(data)) {
      const vb = dev.createBuffer({ size: d.v.length * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      dev.queue.writeBuffer(vb, 0, new Float32Array(d.v));
      const ib = dev.createBuffer({ size: Math.ceil(d.i.length * 4 / 4) * 4, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
      dev.queue.writeBuffer(ib, 0, new Uint32Array(d.i));
      meshes[k] = { vb, ib, n: d.i.length };
    }
    const mod = dev.createShaderModule({ code: SHADER });
    const info = await mod.getCompilationInfo?.();
    if (info) for (const m of info.messages) if (m.type === 'error') throw new Error('WGSL: ' + m.message);
    const vbufs = [
      { arrayStride: 36, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32x3' }] },
      { arrayStride: 96, stepMode: 'instance', attributes: [0, 1, 2, 3, 4, 5].map((k) => ({ shaderLocation: 3 + k, offset: k * 16, format: 'float32x4' })) },
    ];
    pipes.lit = dev.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'vs', buffers: vbufs }, fragment: { module: mod, entryPoint: 'fsLit', targets: [{ format: fmt }] }, primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' }, multisample: { count: 4 } });
    pipes.glow = dev.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'vs', buffers: vbufs }, fragment: { module: mod, entryPoint: 'fsGlow', targets: [{ format: fmt, blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } } }] }, primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less' }, multisample: { count: 4 } });
    pipes.shadow = dev.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'vsShadow', buffers: vbufs }, primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2 } });
    ubuf = dev.createBuffer({ size: 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    inst = dev.createBuffer({ size: instCap * 96, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    shadowTex = dev.createTexture({ size: [2048, 2048], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    fogTex = dev.createTexture({ size: [W, H], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    const cmp = dev.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
    const lin = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    groups.lit = dev.createBindGroup({ layout: pipes.lit.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: shadowTex.createView() }, { binding: 2, resource: cmp }, { binding: 3, resource: fogTex.createView() }, { binding: 4, resource: lin }] });
    groups.glow = dev.createBindGroup({ layout: pipes.glow.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }, { binding: 3, resource: fogTex.createView() }, { binding: 4, resource: lin }] });
    groups.shadow = dev.createBindGroup({ layout: pipes.shadow.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }] });
    // static decoration: tufts and pebbles
    const rnd = mulberry(41);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * W, z = rnd() * H;
      if (blocked(x, z)) continue;
      deco.push(rnd() < 0.6 ? ['cone', [0.46, 0.52, 0.27], x, 0.06, z, 0.09, 0.14, rnd()] : ['sph', [0.55, 0.5, 0.42], x, 0.02, z, 0.12, 0.07, rnd()]);
    }
    return { draw, capture };
  }

  // Test hook: read back the last frame (headless screenshots cannot see WebGPU canvases).
  async function capture(S, w, h, opt, near, ov) {
    draw(S, w, h, opt, near, ov);
    const tex = ctx.getCurrentTexture();
    const bpr = Math.ceil(w * 4 / 256) * 256;
    const buf = dev.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = dev.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [w, h]);
    dev.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buf.getMappedRange());
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), img = g.createImageData(w, h);
    const bgra = fmt.startsWith('bgra');
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * bpr + x * 4, j = (y * w + x) * 4;
      img.data[j] = src[i + (bgra ? 2 : 0)]; img.data[j + 1] = src[i + 1]; img.data[j + 2] = src[i + (bgra ? 0 : 2)]; img.data[j + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    g.drawImage(ov, 0, 0, w, h);
    buf.unmap();
    return c.toDataURL('image/png');
  }

  // ---------- per-frame instance building ----------
  let lists;
  function add(mesh, m, col, a = 1, emit = 0, glow = false) {
    (lists[glow ? 'glow' : 'lit'][mesh] ||= []).push(m, col, a, emit);
  }
  const C3 = (team, key) => (key === 'T' || key === 't' || key === 'L' ? TEAMC[team][key] : COL[key]);

  function unit(S, u, t) {
    const b = BODY[u.type];
    const dead = !alive(u);
    const da = dead ? Math.min(1, (t - u.dead) / 0.45) : 0;
    const moving = u.state === 'move';
    const bob = moving ? Math.abs(Math.sin(u.walk * 3)) * 0.05 : Math.sin(u.st * 2) * 0.008;
    const sink = dead ? Math.max(0, (t - u.dead - 2.5) * 0.08) : 0;
    let root = M.mul(M.T(u.x, bob - sink, u.y), M.Ry(-u.face));
    if (dead) root = M.mul(root, M.mul(M.T(0, 0.08 * da, 0), M.Rx(1.45 * da)));
    root = M.mul(root, M.S(b.s * 1.7, b.s * 1.7, b.s * 1.7));
    const hit = t - u.hit < 0.07;
    const darken = dead ? 0.45 : 1;
    const fireAge = t - u.flash;
    for (const [mesh, ck, at, sz, o = {}] of b.parts) {
      let m = M.T(...at);
      if (o.leg && moving) m = M.mul(M.T(at[0], 0.24, at[2]), M.mul(M.Rz(Math.sin(u.walk * 3) * 0.6 * o.leg), M.T(0, -0.12, 0)));
      if (o.gun && fireAge < 0.1) m = M.mul(M.T(-0.04, 0, 0), m);
      if (o.blade) { const sw = fireAge < 0.25 ? Math.sin((fireAge / 0.25) * Math.PI) * 1.6 : 0; m = M.mul(M.T(0, 0.44, 0), M.mul(M.Ry(sw - 0.3), M.mul(M.T(0, -0.44, 0), m))); }
      if (o.cape) m = M.mul(M.T(-0.14, 0.58, 0), M.mul(M.Rz(-0.15 - (moving ? 0.35 : 0.05 * Math.sin(t * 2))), M.T(0.0, -0.2, 0)));
      if (o.rz) m = M.mul(m, M.Rz(o.rz));
      m = M.mul(root, M.mul(m, M.S(...sz)));
      const c = hit ? [1, 1, 1] : C3(u.team, ck).map((v) => v * darken);
      add(mesh, m, c, 1, hit ? 0.8 : 0);
    }
    if (dead) return;
    if (b.muzzle && fireAge < 0.07) add('sph', M.mul(root, M.mul(M.T(...b.muzzle), M.S(0.16, 0.16, 0.16))), COL.flash, 0.9, 1, true);
    // team disc, hero ring, buff ring
    const r = STATS[u.type].r * 1.35;
    add('disc', M.mul(M.T(u.x, 0.012, u.y), M.S(r * 1.3, 1, r * 1.3)), TEAMC[u.team].T, 0.28, 1, true);
    if (STATS[u.type].hero) add('ring', M.mul(M.T(u.x, 0.02, u.y), M.mul(M.Ry(t), M.S(r * 1.7, 1, r * 1.7))), COL.gold, 0.85, 1, true);
    if (u.buff > t) add('ring', M.mul(M.T(u.x, 0.03, u.y), M.S(r * 2.1, 1, r * 2.1)), COL.gold, 0.4 + 0.3 * Math.sin(t * 10), 1, true);
  }

  function building(S, b, t) {
    const tc = TEAMC[b.team];
    const base = M.T(b.x, 0, b.y);
    const P = (mesh, col, at, sz, extra = null, emit = 0) => {
      let m = M.mul(base, M.T(...at));
      if (extra) m = M.mul(m, extra);
      add(mesh, M.mul(m, M.S(...sz)), col, 1, emit);
    };
    if (!alive(b)) {
      for (let i = 0; i < 7; i++) P('cube', COL.stoneD.map((v) => v * 0.6), [Math.sin(i * 2.3) * b.w * 0.3, 0.08, Math.cos(i * 1.7) * b.h * 0.3], [0.5, 0.18, 0.4], M.Ry(i));
      return;
    }
    const hit = t - b.hit < 0.07;
    switch (b.type) {
      case 'hq': {
        P('cube', COL.stoneD, [0, 0.1, 0], [2.9, 0.2, 2.9]);
        P('cube', COL.stone, [0, 0.5, 0], [2.5, 0.65, 2.5]);
        for (let i = -2; i <= 2; i++) for (const [sx, sz] of [[1, 0], [0, 1]]) {
          P('cube', COL.stone, [sx ? i * 0.5 : 1.2, 0.9, sz ? i * 0.5 : 1.2], [0.22, 0.18, 0.22]);
          P('cube', COL.stone, [sx ? i * 0.5 : -1.2, 0.9, sz ? i * 0.5 : -1.2], [0.22, 0.18, 0.22]);
        }
        P('cube', tc.T, [0, 1.15, 0], [1.3, 0.95, 1.3]);
        P('pyr', tc.t, [0, 1.9, 0], [1.35, 0.6, 1.35], M.Ry(Math.PI / 4));
        P('cube', COL.dark, [0, 0.45, 1.26], [0.5, 0.55, 0.05]);
        for (const [cx, cz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) {
          P('cyl', COL.stone, [cx, 0.65, cz], [0.6, 1.2, 0.6]);
          P('cone', tc.T, [cx, 1.45, cz], [0.72, 0.45, 0.72]);
        }
        P('cyl', COL.dark, [0, 2.55, 0], [0.04, 1.0, 0.04]);
        P('cube', tc.T, [0.28, 2.85, 0], [0.5, 0.3, 0.03], M.Ry(Math.sin(t * 3) * 0.25));
        break;
      }
      case 'barracks': {
        P('cube', COL.stoneD, [0, 0.08, 0], [2.9, 0.16, 1.9]);
        P('cube', COL.stone, [0, 0.45, 0], [2.6, 0.62, 1.6]);
        P('prism', tc.T, [0, 1.0, 0], [2.8, 0.5, 1.85], M.Ry(0));
        P('cube', tc.t, [0, 1.25, 0], [2.85, 0.04, 0.12]);
        P('cube', COL.dark, [0, 0.38, 0.81], [0.5, 0.5, 0.04]);
        for (const x of [-0.9, 0.9]) P('cube', COL.win, [x, 0.5, 0.81], [0.3, 0.2, 0.03], null, 0.9);
        break;
      }
      case 'collector': {
        P('cube', COL.stoneD, [0, 0.08, 0], [1.85, 0.16, 1.85]);
        for (let i = 0; i < 6; i++) P('sph', COL.gold, [-0.5 + (i % 3) * 0.22, 0.22, 0.45 + ((i / 3) | 0) * 0.2], [0.24, 0.2, 0.24], null, 0.25);
        for (const [lx, lz] of [[-0.55, -0.45], [0.55, -0.45], [0, 0.45]])
          P('cube', COL.leather, [lx * 0.5, 0.85, lz * 0.5 - 0.1], [0.07, 1.6, 0.07], M.mul(M.Rz(-lx * 0.6), M.Rx(lz * 0.6)));
        P('cube', tc.t, [0, 1.6, -0.1], [0.5, 0.25, 0.4]);
        P('cyl', tc.T, [0, 1.6, 0.18], [0.7, 0.06, 0.7], M.mul(M.Rx(Math.PI / 2), M.Ry(t * 3 + b.st)));
        P('cube', tc.L, [0, 1.6, 0.22], [0.62, 0.05, 0.05], M.Rz(t * 3 + b.st));
        P('cyl', COL.metal, [0, 0.55, -0.1], [0.12, 0.9, 0.12]);
        break;
      }
      case 'tower': {
        P('cyl', COL.stone, [0, 0.5, 0], [1.5, 1.0, 1.5]);
        P('cyl', tc.t, [0, 0.95, 0], [1.56, 0.12, 1.56]);
        const yaw = M.Ry(-b.turret);
        P('sph', tc.T, [0, 1.2, 0], [0.95, 0.7, 0.95], yaw);
        const rec = t - b.flash < 0.12 ? -0.12 : 0;
        add('cyl', M.mul(base, M.mul(M.T(0, 1.25, 0), M.mul(yaw, M.mul(M.T(0.62 + rec, 0, 0), M.mul(M.Rz(Math.PI / 2), M.S(0.16, 0.8, 0.16)))))), COL.metal, 1, 0);
        if (t - b.flash < 0.07) add('sph', M.mul(base, M.mul(M.T(0, 1.25, 0), M.mul(yaw, M.mul(M.T(1.1, 0, 0), M.S(0.3, 0.3, 0.3))))), [0.75, 0.95, 1], 0.9, 1, true);
        break;
      }
      case 'medic': {
        P('cube', COL.stoneD, [0, 0.06, 0], [1.8, 0.12, 1.6]);
        P('cube', COL.white, [0, 0.35, 0], [1.5, 0.5, 1.3]);
        P('prism', COL.white, [0, 0.82, 0], [1.6, 0.45, 1.4]);
        P('cube', tc.T, [0, 0.45, 0.66], [0.42, 0.12, 0.02]);
        P('cube', tc.T, [0, 0.45, 0.66], [0.12, 0.42, 0.02]);
        const p = (t * 0.6 + b.st) % 1;
        add('ringThin', M.mul(M.T(b.x, 0.03, b.y), M.S(1 + p * 3.5, 1, 1 + p * 3.5)), COL.heal, 0.6 * (1 - p), 1, true);
        break;
      }
    }
    if (hit) add('cube', M.mul(base, M.mul(M.T(0, 0.6, 0), M.S(b.w * 0.95, 1.2, b.h * 0.95))), [1, 1, 1], 0.25, 1, true);
  }

  function fx(S, f, t) {
    const a = (t - f.t0) / f.life;
    if (a < 0) return;
    const beam = (x0, y0, z0, x1, y1, z1, w, col, al) => {
      const dx = x1 - x0, dz = z1 - z0, dy = y1 - y0, L = Math.hypot(dx, dy, dz);
      const m = M.mul(M.T((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), M.mul(M.Ry(-Math.atan2(dz, dx)), M.mul(M.Rz(Math.atan2(dy, Math.hypot(dx, dz))), M.S(L, w, w))));
      add('cube', m, col, al, 1, true);
    };
    switch (f.k) {
      case 'tracer': beam(f.x0, 0.5, f.y0, f.x1, 0.45, f.y1, 0.035, f.hero ? COL.gold : [1, 0.95, 0.7], 1 - a); break;
      case 'bolt': beam(f.x0, 1.25, f.y0, f.x1, 0.45, f.y1, 0.09, [0.7, 0.92, 1], 1 - a); break;
      case 'shell': {
        if (f.done) break;
        const k = Math.min(1, a);
        const x = f.x0 + (f.x1 - f.x0) * k, z = f.y0 + (f.y1 - f.y0) * k, y = 0.55 + Math.sin(k * Math.PI) * 1.3;
        add('sph', M.mul(M.T(x, y, z), M.S(0.16, 0.16, 0.16)), COL.dark, 1, 0);
        add('sph', M.mul(M.T(x, y, z), M.S(0.26, 0.26, 0.26)), [1, 0.7, 0.3], 0.35, 1, true);
        break;
      }
      case 'boom': {
        const R = f.r * (0.35 + 0.65 * Math.sqrt(a));
        add('sph', M.mul(M.T(f.x, R * 0.35, f.y), M.S(R * 1.6, R * 1.1, R * 1.6)), [1, 0.55 + 0.4 * (1 - a), 0.2], (1 - a) * 0.85, 1, true);
        if (a < 0.4) add('sph', M.mul(M.T(f.x, R * 0.3, f.y), M.S(R * 0.9, R * 0.8, R * 0.9)), [1, 0.97, 0.75], 1 - a / 0.4, 1, true);
        break;
      }
      case 'shock': add('ring', M.mul(M.T(f.x, 0.05, f.y), M.S(f.r * a, 1, f.r * a)), [1, 0.95, 0.85], (1 - a) * 0.8, 1, true); break;
      case 'warn': {
        const k = Math.min(1, a);
        add('ring', M.mul(M.T(f.x, 0.04, f.y), M.S(f.r, 1, f.r)), [1, 0.25, 0.2], 0.85, 1, true);
        add('disc', M.mul(M.T(f.x, 0.03, f.y), M.S(f.r * k, 1, f.r * k)), [1, 0.25, 0.2], 0.25, 1, true);
        add('cyl', M.mul(M.T(f.x, 3, f.y), M.S(0.06, 6, 0.06)), [1, 0.3, 0.25], 0.5 * (0.5 + 0.5 * Math.sin(t * 20)), 1, true);
        break;
      }
      case 'rally': add('ring', M.mul(M.T(f.x, 0.06, f.y), M.S(f.r * Math.sqrt(a), 1, f.r * Math.sqrt(a))), COL.gold, 1 - a, 1, true);
        add('cyl', M.mul(M.T(f.x, 1.2, f.y), M.S(f.r * Math.sqrt(a) * 2, 2.4 * (1 - a), f.r * Math.sqrt(a) * 2)), COL.gold, 0.12 * (1 - a), 1, true); break;
      case 'heal': { const y = 0.7 + a * 0.6; add('cube', M.mul(M.T(f.x, y, f.y), M.S(0.16, 0.05, 0.05)), COL.heal, 1 - a, 1, true); add('cube', M.mul(M.T(f.x, y, f.y), M.S(0.05, 0.16, 0.05)), COL.heal, 1 - a, 1, true); break; }
      case 'slash': add('ring', M.mul(M.T(f.x, 0.45, f.y), M.mul(M.Ry(-f.a), M.mul(M.Rx(0.3), M.S(0.55, 1, 0.55)))), [1, 1, 1], (1 - a) * 0.7, 1, true); break;
      case 'trail': add('sph', M.mul(M.T(f.x, 0.4, f.y), M.S(0.5, 0.7, 0.5)), TEAMC[f.team].L, (1 - a) * 0.35, 1, true); break;
      case 'impact': add('ring', M.mul(M.T(f.x, 0.4, f.y), M.S(0.4 + a, 1, 0.4 + a)), TEAMC[f.team].L, 1 - a, 1, true); break;
      case 'debris': add('cube', M.mul(M.T(f.x, 0.05 + f.z * 0.5, f.y), M.mul(M.Ry(f.c * 9 + a * 8), M.mul(M.Rx(a * 10), M.S(0.09, 0.09, 0.09)))), f.c < 0.5 ? COL.dark : COL.stoneD, 1, 0); break;
      case 'smoke': add('sph', M.mul(M.T(f.x, 0.5 + a * 1.4, f.y), M.S(f.s * (0.8 + a * 1.2), f.s * (0.7 + a), f.s * (0.8 + a * 1.2))), [0.42, 0.4, 0.37], 0.45 * (1 - a), 0, true); break;
    }
  }

  function camFor(near, aspect) {
    const tgt = near ? [21.5, 0, 14.8] : [24, 0, 14.2];
    const dist = near ? 24 / Math.min(1, aspect / 1.6) : 50 / Math.min(1, aspect / 1.75);
    const pitch = near ? 0.95 : 1.05;
    const eye = [tgt[0], Math.sin(pitch) * dist, tgt[2] + Math.cos(pitch) * dist];
    return M.mul(M.persp(0.62, aspect, 0.5, 200), M.look(eye, tgt, [0, 1, 0]));
  }

  function draw(S, w, h, opt, near, ov) {
    if (!w || !h) return;
    const key = w + 'x' + h;
    if (key !== sizeKey) {
      sizeKey = key;
      msaa?.destroy(); depth?.destroy();
      msaa = dev.createTexture({ size: [w, h], format: fmt, sampleCount: 4, usage: GPUTextureUsage.RENDER_ATTACHMENT });
      depth = dev.createTexture({ size: [w, h], format: 'depth24plus', sampleCount: 4, usage: GPUTextureUsage.RENDER_ATTACHMENT });
    }
    const t = S.t;
    lists = { lit: {}, glow: {} };
    // static world
    add('terrain', M.id(), [1, 1, 1]);
    MAP.blobs.forEach(([cx, cy, r], i) => {
      const rnd = mulberry(500 + i);
      add('rock' + (i % 5), M.mul(M.T(cx, 0.02, cy), M.mul(M.Ry(rnd() * 6), M.S(r * 2.1, r * 0.62, r * 1.8))), [1, 1, 1]);
      for (let k = 0; k < 4; k++) {
        const a = rnd() * 6.28, d = r * (0.7 + rnd() * 0.5), s = 0.4 + rnd() * 0.8;
        add('rock' + ((i + k + 1) % 5), M.mul(M.T(cx + Math.cos(a) * d, 0.05, cy + Math.sin(a) * d * 0.9), M.mul(M.Ry(rnd() * 6), M.S(s, s * 0.55, s))), [0.95, 0.95, 0.95]);
      }
    });
    for (const [mesh, col, x, y, z, s1, s2, r] of deco) add(mesh, M.mul(M.T(x, y, z), M.mul(M.Ry(r * 6), M.S(s1, s2, s1))), col);
    for (const d of S.decals) if (d.k === 'scorch') add('disc', M.mul(M.T(d.x, 0.015, d.y), M.S(d.r, 1, d.r)), [0.12, 0.09, 0.07], 0.6, 1, true);
    for (const p of MAP.points) {
      const c = p.owner < 0 ? [0.6, 0.58, 0.52] : TEAMC[p.owner].T;
      add('ring', M.mul(M.T(p.x, 0.02, p.y), M.S(2.5, 1, 2.5)), c, 0.8, 1, true);
      add('ringThin', M.mul(M.T(p.x, 0.02, p.y), M.S(7, 1, 7)), c, 0.35, 1, true);
      add('disc', M.mul(M.T(p.x, 0.01, p.y), M.S(2.4, 1, 2.4)), c, 0.1, 1, true);
      add('hexa', M.mul(M.T(p.x, 0.08, p.y), M.S(0.7, 0.16, 0.7)), COL.stoneD);
      add('sph', M.mul(M.T(p.x, 0.55 + Math.sin(t * 2) * 0.06, p.y), M.mul(M.Ry(t), M.S(0.28, 0.5, 0.28))), c, 1, 0.6);
    }
    for (const b of S.buildings) if (b.team === 0 || S.vis[(b.y | 0) * W + (b.x | 0)]) building(S, b, t);
    for (const u of S.units) if (!opt.fog || seen(S, u) || (!alive(u) && S.vis[(u.y | 0) * W + (u.x | 0)])) unit(S, u, t);
    for (const f of S.fx) fx(S, f, t);

    // pack instances
    const order = [];
    let total = 0;
    for (const pass of ['lit', 'glow']) for (const [mesh, arr] of Object.entries(lists[pass])) { order.push([pass, mesh, total, arr.length / 4]); total += arr.length / 4; }
    if (total > instCap) { instCap = total * 2; inst.destroy(); inst = dev.createBuffer({ size: instCap * 96, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); }
    const F = new Float32Array(total * 24);
    let o = 0;
    for (const [pass, mesh] of order) {
      const arr = lists[pass][mesh];
      for (let i = 0; i < arr.length; i += 4) {
        F.set(arr[i], o); F.set(arr[i + 1], o + 16); F[o + 19] = arr[i + 2]; F[o + 20] = arr[i + 3];
        o += 24;
      }
    }
    dev.queue.writeBuffer(inst, 0, F);

    const vp = camFor(near, w / h);
    const sun = [-0.55, 1, -0.42];
    const sl = Math.hypot(...sun);
    const c0 = [24, 0, 14];
    const lv = M.look([c0[0] + sun[0] / sl * 40, sun[1] / sl * 40, c0[2] + sun[2] / sl * 40], c0, [0, 1, 0]);
    const lvp = M.mul(M.ortho(-30, 30, -24, 24, 1, 90), lv);
    const U = new Float32Array(64);
    U.set(vp, 0); U.set(lvp, 16); U.set([sun[0], sun[1], sun[2], 0], 32); U.set([W, H, opt.fog ? 1 : 0, t], 36);
    dev.queue.writeBuffer(ubuf, 0, U);
    // fog texture
    const fb = new Uint8Array(W * H * 4);
    let fv = Float32Array.from(S.vis, (v) => (v === 2 ? 255 : v === 1 ? 120 : 26));
    for (let pass = 0; pass < 2; pass++) {
      const nv = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let sum = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H) { sum += fv[yy * W + xx]; n++; } }
        nv[y * W + x] = sum / n;
      }
      fv = nv;
    }
    for (let i = 0; i < W * H; i++) { const k = Math.min(255, Math.max(S.vis[i] === 2 ? 200 : 0, fv[i])); fb[i * 4] = fb[i * 4 + 1] = fb[i * 4 + 2] = k; fb[i * 4 + 3] = 255; }
    dev.queue.writeTexture({ texture: fogTex }, fb, { bytesPerRow: W * 4 }, [W, H]);

    const enc = dev.createCommandEncoder();
    const drawList = (pass, which, filter) => {
      for (const [ps, mesh, first, n] of order) {
        if (ps !== which || (filter && !filter(mesh))) continue;
        const me = meshes[mesh];
        pass.setVertexBuffer(0, me.vb);
        pass.setVertexBuffer(1, inst, first * 96);
        pass.setIndexBuffer(me.ib, 'uint32');
        pass.drawIndexed(me.n, n);
      }
    };
    const sp = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: shadowTex.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    sp.setPipeline(pipes.shadow); sp.setBindGroup(0, groups.shadow);
    drawList(sp, 'lit', (m) => m !== 'terrain');
    sp.end();
    const mp = enc.beginRenderPass({
      colorAttachments: [{ view: msaa.createView(), resolveTarget: ctx.getCurrentTexture().createView(), clearValue: { r: 0.06, g: 0.065, b: 0.08, a: 1 }, loadOp: 'clear', storeOp: 'discard' }],
      depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    mp.setPipeline(pipes.lit); mp.setBindGroup(0, groups.lit);
    drawList(mp, 'lit');
    mp.setPipeline(pipes.glow); mp.setBindGroup(0, groups.glow);
    drawList(mp, 'glow');
    mp.end();
    dev.queue.submit([enc.finish()]);

    // 2D overlay: bars, hero level, floating text, loop fade
    const g = ov.getContext('2d');
    g.clearRect(0, 0, ov.width, ov.height);
    const sx = ov.width / w, sy = ov.height / h;
    const P2 = (x, y, z) => { const [nx, ny, ww] = M.xf(vp, x, y, z); return ww > 0 ? [(nx * 0.5 + 0.5) * w * sx, (0.5 - ny * 0.5) * h * sy] : null; };
    const k = Math.max(1, ov.width / 900);
    if (opt.bars) {
      const bar = (p, wd, f, team) => {
        if (!p) return;
        g.fillStyle = 'rgba(15,15,20,.8)'; g.fillRect(p[0] - wd / 2 - 1, p[1] - 1, wd + 2, 5 * k + 2);
        g.fillStyle = f > 0.5 ? '#5ee07a' : f > 0.25 ? '#ffcf4a' : '#ff5a4a'; g.fillRect(p[0] - wd / 2, p[1], wd * f, 5 * k);
      };
      for (const u of S.units) if (alive(u) && u.hp < u.max && (!opt.fog || seen(S, u))) bar(P2(u.x, 1.6 * BODY[u.type].s, u.y), 26 * k, u.hp / u.max);
      for (const b of S.buildings) if (alive(b) && b.hp < b.max && (b.team === 0 || S.vis[(b.y | 0) * W + (b.x | 0)])) bar(P2(b.x, 2.2, b.y), 50 * k, b.hp / b.max);
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const u of S.units) if (alive(u) && STATS[u.type].hero && (!opt.fog || seen(S, u))) {
      const p = P2(u.x, 1.9 * BODY[u.type].s, u.y);
      if (!p) continue;
      g.fillStyle = '#16141a'; g.beginPath(); g.arc(p[0], p[1], 9 * k, 0, 7); g.fill();
      g.fillStyle = '#ffcf4a'; g.font = `700 ${Math.round(11 * k)}px system-ui`; g.fillText(String(u.level), p[0], p[1] + 0.5);
    }
    for (const f of S.floaters) {
      const a = (t - f.t0) / f.life;
      const p = P2(f.x, 1.6 + a * 0.8, f.y + 1.2);
      if (!p) continue;
      g.globalAlpha = 1 - a * a;
      g.font = `700 ${Math.round(15 * k)}px "Noto Sans TC", system-ui`;
      g.lineWidth = 3 * k; g.strokeStyle = 'rgba(15,15,20,.85)'; g.strokeText(f.text, p[0], p[1]);
      g.fillStyle = f.c === 'gold' ? '#ffcf4a' : f.c === 'red' ? '#ffb3a8' : '#bfe0ff'; g.fillText(f.text, p[0], p[1]);
      g.globalAlpha = 1;
    }
    if (S.fade > 0) { g.fillStyle = `rgba(14,16,20,${S.fade})`; g.fillRect(0, 0, ov.width, ov.height); }
  }

  return { init };
})();
