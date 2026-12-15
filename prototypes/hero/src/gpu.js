// 3D hero on WebGPU: smooth lathe/superellipsoid meshes, a hierarchical
// skeleton with eased poses and secondary motion (cape cloth, coat skirt,
// breathing), linear lighting with specular, rim light, soft shadows, tone mapping.
const H3D = (() => {
  const M = {
    id: () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
    mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; },
    T(x, y, z) { const m = M.id(); m[12] = x; m[13] = y; m[14] = z; return m; },
    S(x, y, z) { const m = M.id(); m[0] = x; m[5] = y ?? x; m[10] = z ?? x; return m; },
    Rx(a) { const m = M.id(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
    Ry(a) { const m = M.id(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
    Rz(a) { const m = M.id(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
    persp(fy, asp, n, f) { const m = new Float32Array(16), t = 1 / Math.tan(fy / 2); m[0] = t / asp; m[5] = t; m[10] = f / (n - f); m[11] = -1; m[14] = (f * n) / (n - f); return m; },
    ortho(l, r, b, t, n, f) { const m = M.id(); m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = 1 / (n - f); m[12] = (l + r) / (l - r); m[13] = (t + b) / (b - t); m[14] = n / (n - f); return m; },
    look(e, c, up) {
      const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], nrm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
      const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const z = nrm(sub(e, c)), x = nrm(cr(up, z)), y = cr(z, x);
      return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
    },
    pos(m) { return [m[12], m[13], m[14]]; },
  };
  const lin = (h) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2));

  // ---------- meshes ----------
  function lathe(prof, seg = 28) {
    // prof: [[r, y], ...] from bottom to top; normals from the profile tangent
    const v = [], idx = [];
    const n = prof.length;
    for (let i = 0; i < n; i++) {
      const a = prof[Math.max(0, i - 1)], b = prof[Math.min(n - 1, i + 1)];
      const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1;
      const nr = dy / l, ny = -dr / l;
      for (let s = 0; s <= seg; s++) {
        const ang = (s / seg) * Math.PI * 2, c = Math.cos(ang), sn = Math.sin(ang);
        v.push(prof[i][0] * c, prof[i][1], prof[i][0] * sn, nr * c, ny, nr * sn);
      }
    }
    for (let i = 0; i < n - 1; i++) for (let s = 0; s < seg; s++) { const a = i * (seg + 1) + s, b = a + seg + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    return { v, i: idx };
  }
  function superq(e1 = 0.3, e2 = 0.3, R = 24, C = 16) {
    const v = [], idx = [];
    const sp = (w, m) => Math.sign(w) * Math.pow(Math.abs(w), m);
    for (let y = 0; y <= C; y++) for (let x = 0; x <= R; x++) {
      const th = -Math.PI / 2 + (y / C) * Math.PI, ph = -Math.PI + (x / R) * Math.PI * 2;
      const px = sp(Math.cos(th), e1) * sp(Math.cos(ph), e2), py = sp(Math.sin(th), e1), pz = sp(Math.cos(th), e1) * sp(Math.sin(ph), e2);
      const nx = sp(Math.cos(th), 2 - e1) * sp(Math.cos(ph), 2 - e2), ny = sp(Math.sin(th), 2 - e1), nz = sp(Math.cos(th), 2 - e1) * sp(Math.sin(ph), 2 - e2);
      const l = Math.hypot(nx, ny, nz) || 1;
      v.push(px * 0.5, py * 0.5, pz * 0.5, nx / l, ny / l, nz / l);
    }
    for (let y = 0; y < C; y++) for (let x = 0; x < R; x++) { const a = y * (R + 1) + x, b = a + R + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    return { v, i: idx };
  }
  const arc = (r0, r1, y0, y1, k = 8) => Array.from({ length: k + 1 }, (_, i) => { const a = (i / k) * Math.PI / 2; return [r0 + (r1 - r0) * Math.sin(a), y0 + (y1 - y0) * (1 - Math.cos(a))]; });
  function meshes() {
    const o = {};
    o.sph = superq(1, 1, 32, 20);
    o.rbox = superq(0.25, 0.25, 24, 16);
    o.rcyl = superq(0.2, 1, 28, 16);
    // limb along -Y from 0 to -1, rounded ends, slight taper
    o.limb = lathe([[0, -1.04], [0.35, -1.02], [0.47, -0.97], [0.5, -0.9], [0.52, -0.5], [0.55, -0.12], [0.5, -0.02], [0.32, 0.04], [0, 0.06]]);
    o.torso = lathe([[0.155, -0.02], [0.16, 0.06], [0.175, 0.16], [0.2, 0.27], [0.215, 0.36], [0.2, 0.43], [0.15, 0.47], [0.08, 0.49], [0, 0.495]]);
    o.skirt = lathe([[0.25, -0.38], [0.245, -0.33], [0.22, -0.2], [0.19, -0.08], [0.165, 0.02]]);
    o.cap = lathe([[0, -0.005], [0.135, 0], [0.14, 0.035], [0.15, 0.06], [0.172, 0.095], [0.18, 0.115], [0.17, 0.13], [0.11, 0.138], [0, 0.14]]);
    o.pedestal = lathe([[0, -0.3], [1.15, -0.3], [1.18, -0.05], [1.12, 0], [1.08, 0.02], [0, 0.02]], 6);
    o.cyl = lathe([[0, -0.5], [0.5, -0.5], [0.5, 0.5], [0, 0.5]], 24);
    o.cone = lathe([[0, -0.5], [0.5, -0.5], [0, 0.5]], 20);
    const ring = (inner, seg) => { const v = [], idx = []; for (let s = 0; s <= seg; s++) { const a = (s / seg) * Math.PI * 2; v.push(Math.cos(a) * inner, 0, Math.sin(a) * inner, 0, 1, 0, Math.cos(a), 0, Math.sin(a), 0, 1, 0); } for (let s = 0; s < seg; s++) { const k = s * 2; idx.push(k, k + 1, k + 3, k, k + 3, k + 2); } return { v, i: idx }; };
    o.ring = ring(0.9, 96);
    o.disc = ring(0, 64);
    o.torus = (() => { const v = [], idx = [], R = 24, C = 10, r = 0.18; for (let i = 0; i <= R; i++) for (let j = 0; j <= C; j++) { const u = (i / R) * Math.PI * 2, w = (j / C) * Math.PI * 2; const cx = Math.cos(u), cz = Math.sin(u); v.push((0.5 + r * Math.cos(w)) * cx, r * Math.sin(w), (0.5 + r * Math.cos(w)) * cz, Math.cos(w) * cx, Math.sin(w), Math.cos(w) * cz); } for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) { const a = i * (C + 1) + j, b = a + C + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); } return { v, i: idx }; })();
    return o;
  }
  // cape grid (dynamic)
  const CW = 9, CH = 9;

  const SHADER = /* wgsl */ `
struct Uni { vp: mat4x4f, lvp: mat4x4f, cam: vec4f, key: vec4f, rim: vec4f, misc: vec4f };
@group(0) @binding(0) var<uniform> U: Uni;
@group(0) @binding(1) var shTex: texture_depth_2d;
@group(0) @binding(2) var shSmp: sampler_comparison;
struct VIn { @location(0) pos: vec3f, @location(1) nrm: vec3f,
  @location(2) m0: vec4f, @location(3) m1: vec4f, @location(4) m2: vec4f, @location(5) m3: vec4f,
  @location(6) col: vec4f, @location(7) par: vec4f };
struct VOut { @builtin(position) clip: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) col: vec4f, @location(3) par: vec4f };
@vertex fn vs(v: VIn) -> VOut {
  let m = mat4x4f(v.m0, v.m1, v.m2, v.m3);
  let w = m * vec4f(v.pos, 1.0);
  var o: VOut; o.clip = U.vp * w; o.w = w.xyz;
  // inverse-transpose for non-uniform scale (rotation/scale only)
  let m3 = mat3x3f(m[0].xyz, m[1].xyz, m[2].xyz);
  let s = vec3f(dot(m3[0], m3[0]), dot(m3[1], m3[1]), dot(m3[2], m3[2]));
  o.n = normalize(m3 * (v.nrm / s));
  o.col = v.col; o.par = v.par; return o;
}
@vertex fn vsSh(v: VIn) -> @builtin(position) vec4f { let m = mat4x4f(v.m0, v.m1, v.m2, v.m3); return U.lvp * m * vec4f(v.pos, 1.0); }
fn shadow(w: vec3f, n: vec3f) -> f32 {
  let p = U.lvp * vec4f(w + n * 0.01, 1.0);
  let uv = vec2f(p.x * 0.5 + 0.5, -p.y * 0.5 + 0.5);
  var s = 0.0; let tx = 1.0 / 2048.0;
  for (var y = -2; y <= 2; y++) { for (var x = -2; x <= 2; x++) { s += textureSampleCompareLevel(shTex, shSmp, uv + vec2f(f32(x), f32(y)) * tx * 1.2, p.z - 0.0008); } }
  return s / 25.0;
}
fn aces(x: vec3f) -> vec3f { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0)); }
@fragment fn fsLit(i: VOut, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  var n = normalize(i.n);
  var base = i.col.rgb;
  let v = normalize(U.cam.xyz - i.w);
  if (i.par.w < 0.99 && dot(n, v) < 0.0) { n = -n; base = base * i.par.w; }
  let L = normalize(U.key.xyz);
  let rough = i.par.y; let metal = i.par.z;
  let wrap = max((dot(n, L) + 0.25) / 1.25, 0.0);
  let sh = shadow(i.w, n);
  let h = normalize(L + v);
  let shin = mix(160.0, 8.0, rough);
  let spec = pow(max(dot(n, h), 0.0), shin) * (1.0 - rough) * mix(0.35, 1.6, metal);
  let F0 = mix(vec3f(0.04), base, metal);
  let fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  let sky = mix(vec3f(0.20, 0.17, 0.14), vec3f(0.42, 0.50, 0.66), n.y * 0.5 + 0.5);
  let diffC = base * (1.0 - metal * 0.7);
  var c = diffC * (sky * 0.55 + vec3f(1.0, 0.92, 0.80) * 2.2 * wrap * sh);
  c += (F0 + (1.0 - F0) * fres * 0.3) * vec3f(1.0, 0.95, 0.85) * spec * sh * 2.0;
  let rl = normalize(U.rim.xyz);
  c += vec3f(0.55, 0.7, 1.0) * pow(max(dot(n, rl), 0.0), 2.0) * fres * 1.4;
  c += base * i.par.x * 3.0;
  let d = length(i.w.xz);
  c *= mix(1.0, 0.25, smoothstep(2.6, 5.5, d));
  return vec4f(pow(aces(c * U.misc.x), vec3f(1.0 / 2.2)), 1.0);
}
@fragment fn fsGlow(i: VOut) -> @location(0) vec4f {
  return vec4f(pow(aces(i.col.rgb * (1.0 + i.par.x * 2.0)), vec3f(1.0 / 2.2)), i.col.a);
}`;

  const TEAM = [{ T: lin('#2f63d6'), t: lin('#173a86'), L: lin('#7aa8ff') }, { T: lin('#c8341f'), t: lin('#6e170f'), L: lin('#ff8a6a') }];
  const C = { skin: lin('#e9a77f'), hair: lin('#3a271c'), pants: lin('#2b2f39'), boot: lin('#3d281a'), gold: lin('#e0a93a'), glove: lin('#eceef2'), metal: lin('#3c424d'), wood: lin('#5c3b24'), stone: lin('#8a8478'), dark: lin('#141218'), white: lin('#ffffff'), eye: lin('#1a1410'), flash: lin('#ffe9a8'), smoke: lin('#b9b4aa') };

  let dev, ctx, fmt, mesh = {}, pipe = {}, ubuf, ibuf, icap = 4000, shTex, grp = {}, msaa, depth, key = '', capeVB, capeIB, capeN;
  const st = { team: 0, action: 'idle', yaw: 0.6, pitch: 0.18, dist: 4.2, auto: true, drag: null };
  let fx = [], lastShot = false, lastRing = false;

  async function init(canvas) {
    if (!navigator.gpu) throw new Error('navigator.gpu 不存在');
    const ad = await navigator.gpu.requestAdapter();
    if (!ad) throw new Error('找不到 GPU 介面卡');
    dev = await ad.requestDevice();
    dev.addEventListener('uncapturederror', (e) => console.error('webgpu:', e.error.message));
    ctx = canvas.getContext('webgpu'); fmt = navigator.gpu.getPreferredCanvasFormat();
    ctx.configure({ device: dev, format: fmt, alphaMode: 'opaque', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    for (const [k, d] of Object.entries(meshes())) {
      const vb = dev.createBuffer({ size: d.v.length * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      dev.queue.writeBuffer(vb, 0, new Float32Array(d.v));
      const ib = dev.createBuffer({ size: d.i.length * 4, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
      dev.queue.writeBuffer(ib, 0, new Uint32Array(d.i));
      mesh[k] = { vb, ib, n: d.i.length };
    }
    // cape: dynamic vertex buffer
    capeVB = dev.createBuffer({ size: CW * CH * 6 * 4, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    const ci = [];
    for (let y = 0; y < CH - 1; y++) for (let x = 0; x < CW - 1; x++) { const a = y * CW + x, b = a + CW; ci.push(a, b, a + 1, a + 1, b, b + 1); }
    capeIB = dev.createBuffer({ size: ci.length * 4, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    dev.queue.writeBuffer(capeIB, 0, new Uint32Array(ci));
    capeN = ci.length;
    mesh.cape = { vb: capeVB, ib: capeIB, n: capeN };

    const mod = dev.createShaderModule({ code: SHADER });
    const info = await mod.getCompilationInfo?.();
    if (info) for (const m of info.messages) if (m.type === 'error') throw new Error('WGSL: ' + m.message);
    const vbufs = [
      { arrayStride: 24, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }] },
      { arrayStride: 96, stepMode: 'instance', attributes: [0, 1, 2, 3, 4, 5].map((k) => ({ shaderLocation: 2 + k, offset: k * 16, format: 'float32x4' })) },
    ];
    pipe.lit = dev.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'vs', buffers: vbufs }, fragment: { module: mod, entryPoint: 'fsLit', targets: [{ format: fmt }] }, primitive: { cullMode: 'none' }, depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' }, multisample: { count: 4 } });
    pipe.glow = dev.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'vs', buffers: vbufs }, fragment: { module: mod, entryPoint: 'fsGlow', targets: [{ format: fmt, blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } } }] }, primitive: { cullMode: 'none' }, depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less' }, multisample: { count: 4 } });
    pipe.sh = dev.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'vsSh', buffers: vbufs }, primitive: { cullMode: 'none' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 1, depthBiasSlopeScale: 1.5 } });
    ubuf = dev.createBuffer({ size: 256, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    ibuf = dev.createBuffer({ size: icap * 96, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    shTex = dev.createTexture({ size: [2048, 2048], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    grp.lit = dev.createBindGroup({ layout: pipe.lit.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: shTex.createView() }, { binding: 2, resource: dev.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' }) }] });
    grp.glow = dev.createBindGroup({ layout: pipe.glow.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }] });
    grp.sh = dev.createBindGroup({ layout: pipe.sh.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }] });
    canvas.addEventListener('pointerdown', (e) => { st.drag = [e.clientX, e.clientY, st.yaw, st.pitch]; st.auto = false; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (!st.drag) return; st.yaw = st.drag[2] - (e.clientX - st.drag[0]) * 0.01; st.pitch = Math.max(-0.1, Math.min(1.2, st.drag[3] + (e.clientY - st.drag[1]) * 0.006)); });
    canvas.addEventListener('pointerup', () => { st.drag = null; });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); st.dist = Math.max(2.2, Math.min(8, st.dist * (1 + Math.sign(e.deltaY) * 0.1))); }, { passive: false });
    return { draw, capture, st };
  }

  // ---------- pose ----------
  const ease = (x) => x * x * (3 - 2 * x);
  const spring = { v: 0, x: 0 };
  function pose(t) {
    const P = { bob: 0, lean: 0, twist: 0, head: [0, 0], legs: [{ s: 0, k: 0.05, f: 0 }, { s: 0, k: 0.05, f: 0 }], arms: [{ s: 0.05, a: 0.12, e: 0.25, r: 0 }, { s: 0.05, a: 0.12, e: 0.25, r: 0 }], wind: 0.15, skirt: 0, recoil: 0, flash: 0, cast: 0, breathe: 0, gun: false };
    const b = Math.sin(t * 2.1);
    P.breathe = b;
    if (st.action === 'idle') {
      P.bob = b * 0.006; P.lean = 0.02; P.head = [Math.sin(t * 0.6) * 0.12, Math.sin(t * 0.9) * 0.03];
      P.legs = [{ s: 0.04, k: 0.06, f: 0, sp: 0.07 }, { s: -0.06, k: 0.04, f: 0, sp: 0.05 }];
      P.arms = [{ s: 0.04 + b * 0.02, a: 0.14, e: 0.3, r: 0 }, { s: 0.02 - b * 0.02, a: 0.12, e: 0.25, r: 0 }];
      P.wind = 0.12;
    } else if (st.action === 'walk') {
      const p = t * Math.PI * 2 * 0.95, s = Math.sin(p);
      P.bob = Math.abs(Math.cos(p)) * 0.035 - 0.02; P.lean = 0.08; P.twist = s * 0.08; P.head = [-s * 0.04, -0.03];
      const leg = (ph) => ({ s: 0.48 * Math.sin(ph), k: 0.05 + Math.max(0, Math.sin(ph - 1.3)) * 0.95, f: -0.2 * Math.cos(ph), sp: 0.04 });
      P.legs = [leg(p), leg(p + Math.PI)];
      P.arms = [{ s: -0.38 * s, a: 0.1, e: 0.3 + Math.max(0, -s) * 0.35, r: 0 }, { s: 0.38 * s, a: 0.1, e: 0.3 + Math.max(0, s) * 0.35, r: 0 }];
      P.wind = 0.55; P.skirt = -s * 0.08;
    } else if (st.action === 'attack') {
      const cyc = (t % 1.3) / 1.3, rec = cyc < 0.4 ? Math.exp(-cyc * 12) : 0;
      const shot = cyc < 0.05;
      P.lean = -0.02 - rec * 0.05; P.twist = -0.35; P.head = [0.32, 0.02];
      P.legs = [{ s: 0.3, k: 0.12, f: 0, sp: 0.12 }, { s: -0.25, k: 0.08, f: 0.1, sp: 0.1 }];
      // right arm (index 1) aims forward, left on the hip
      P.arms = [{ s: -0.1, a: 0.45, e: 1.3, r: 0.4 }, { s: 1.5 - rec * 0.5, a: -0.1 + 0.32, e: 0.05 + rec * 0.25, r: 0 }];
      P.recoil = rec; P.flash = shot ? 1 : 0; P.gun = true; P.wind = 0.18 + rec * 0.3;
      if (shot && !lastShot) { fx.push({ k: 'smoke', t0: t }); fx.push({ k: 'casing', t0: t }); }
      lastShot = shot;
    } else if (st.action === 'cast') {
      const cyc = (t % 2.6) / 2.6, up = cyc < 0.22 ? ease(cyc / 0.22) : cyc < 0.72 ? 1 : 1 - ease((cyc - 0.72) / 0.28);
      P.bob = up * 0.03; P.lean = -0.06 * up; P.head = [0.1 * up, -0.22 * up];
      P.legs = [{ s: 0.14, k: 0.06, f: 0, sp: 0.12 }, { s: -0.16, k: 0.05, f: 0, sp: 0.1 }];
      P.arms = [{ s: 0.1 - up * 0.2, a: 0.2 + up * 0.25, e: 0.35 + up * 0.5, r: 0 }, { s: up * 2.75, a: 0.18 - up * 0.08, e: 0.25 - up * 0.2, r: 0 }];
      P.cast = up; P.wind = 0.3 + up * 0.9;
      const ring = cyc > 0.2 && cyc < 0.3;
      if (ring && !lastRing) fx.push({ k: 'ring', t0: t });
      lastRing = ring;
      if (up > 0.95 && Math.random() < 0.35) fx.push({ k: 'spark', t0: t, a: Math.random() * 6.28, r: 0.4 + Math.random() * 0.9 });
    }
    // spring for cape lag
    spring.v += (P.wind - spring.x) * 0.08; spring.v *= 0.86; spring.x += spring.v;
    P.windS = spring.x;
    return P;
  }

  // ---------- assemble ----------
  let L;
  const put = (m, me, col, a = 1, par = [0, 0.6, 0, 1], glow = false) => (L[glow ? 'glow' : 'lit'][me] ||= []).push(m, col, a, par);
  const mat = (rough, metal = 0, emit = 0, inner = 1) => [emit, rough, metal, inner];
  function hero(t) {
    const P = pose(t);
    const tc = TEAM[st.team];
    const root = M.mul(M.T(0, 0.98 + P.bob, 0), M.Ry(P.twist * 0.5));
    const hipM = M.mul(root, M.Rx(-P.lean * 0.5));
    const chest = M.mul(hipM, M.mul(M.Ry(P.twist * 0.6), M.Rx(-P.lean)));
    const cloth = mat(0.85), leather = mat(0.45), goldM = mat(0.25, 1), skinM = mat(0.7), metalM = mat(0.3, 0.9);
    // legs (0 = left +x, 1 = right -x)
    P.legs.forEach((lg, i) => {
      const side = i ? -1 : 1;
      const thigh = M.mul(hipM, M.mul(M.T(0.095 * side, -0.02, 0), M.mul(M.Rx(-lg.s), M.Rz((lg.sp || 0.05) * side))));
      put(M.mul(thigh, M.S(0.16, 0.44, 0.17)), 'limb', C.pants, 1, cloth);
      const knee = M.mul(thigh, M.T(0, -0.44, 0));
      put(M.mul(knee, M.S(0.12)), 'sph', C.pants, 1, cloth);
      const shin = M.mul(knee, M.Rx(lg.k));
      put(M.mul(shin, M.S(0.145, 0.44, 0.15)), 'limb', C.boot, 1, leather);
      put(M.mul(shin, M.mul(M.T(0, -0.04, 0), M.S(0.165, 0.07, 0.17))), 'rcyl', C.boot, 1, mat(0.35));
      const ankle = M.mul(shin, M.mul(M.T(0, -0.44, 0), M.Rx(-lg.k + lg.s + (lg.f || 0))));
      put(M.mul(ankle, M.mul(M.T(0, -0.03, 0.05), M.S(0.13, 0.09, 0.26))), 'rbox', C.boot, 1, leather);
      put(M.mul(ankle, M.mul(M.T(0, -0.075, 0.04), M.S(0.135, 0.025, 0.27))), 'rbox', C.dark, 1, mat(0.9));
    });
    // skirt + torso
    put(M.mul(hipM, M.mul(M.Rx(P.skirt), M.S(1, 1, 0.82))), 'skirt', tc.T, 1, mat(0.8, 0, 0, 0.55));
    put(M.mul(chest, M.mul(M.T(0, 0.01 + P.breathe * 0.003, 0), M.S(1 + P.breathe * 0.01, 1, 0.78 + P.breathe * 0.01))), 'torso', tc.T, 1, cloth);
    // lapels, buttons, belt, buckle, holster
    put(M.mul(chest, M.mul(M.T(0, 0.3, 0.145), M.mul(M.Rx(0.12), M.S(0.12, 0.3, 0.03)))), 'rbox', tc.t, 1, cloth);
    for (let k = 0; k < 4; k++) for (const sx of [-0.045, 0.045]) put(M.mul(chest, M.mul(M.T(sx, 0.4 - k * 0.075, 0.163 - k * 0.006), M.S(0.022))), 'sph', C.gold, 1, goldM);
    put(M.mul(hipM, M.mul(M.T(0, 0.02, 0), M.S(0.335, 0.06, 0.27))), 'rcyl', C.boot, 1, leather);
    put(M.mul(hipM, M.mul(M.T(0, 0.02, 0.135), M.S(0.06, 0.05, 0.02))), 'rbox', C.gold, 1, goldM);
    if (!P.gun) put(M.mul(hipM, M.mul(M.T(-0.17, -0.06, 0.02), M.mul(M.Rz(0.1), M.S(0.06, 0.16, 0.1)))), 'rbox', C.boot, 1, leather);
    // collar, neck, head
    put(M.mul(chest, M.mul(M.T(0, 0.475, 0), M.S(0.2, 0.06, 0.17))), 'rcyl', tc.t, 1, cloth);
    put(M.mul(chest, M.mul(M.T(0, 0.52, 0), M.S(0.1, 0.1, 0.1))), 'cyl', C.skin, 1, skinM);
    const head = M.mul(chest, M.mul(M.T(0, 0.67, 0.01), M.mul(M.Ry(P.head[0]), M.Rx(P.head[1]))));
    put(M.mul(head, M.S(0.25, 0.27, 0.25)), 'sph', C.skin, 1, skinM);
    put(M.mul(head, M.mul(M.T(0, 0.02, -0.03), M.S(0.262, 0.25, 0.25))), 'sph', C.hair, 1, mat(0.7));
    for (const sx of [-1, 1]) {
      put(M.mul(head, M.mul(M.T(0.125 * sx, -0.005, 0), M.S(0.04, 0.065, 0.05))), 'sph', C.skin, 1, skinM);
      put(M.mul(head, M.mul(M.T(0.05 * sx, 0.015, 0.112), M.S(0.035, 0.042, 0.025))), 'sph', C.eye, 1, mat(0.1));
      put(M.mul(head, M.mul(M.T(0.045 * sx, 0.024, 0.122), M.S(0.012))), 'sph', C.white, 1, mat(0.1, 0, 0.6));
      put(M.mul(head, M.mul(M.T(0.052 * sx, 0.058, 0.112), M.mul(M.Rz(0.15 * sx), M.S(0.055, 0.014, 0.02)))), 'rbox', C.hair, 1, mat(0.8));
      put(M.mul(head, M.mul(M.T(0.036 * sx, -0.058, 0.118), M.mul(M.Rz(-0.35 * sx), M.S(0.058, 0.02, 0.025)))), 'rbox', C.hair, 1, mat(0.8));
    }
    put(M.mul(head, M.mul(M.T(0, -0.02, 0.128), M.S(0.035, 0.045, 0.035))), 'sph', C.skin, 1, skinM);
    // cap
    const capM = M.mul(head, M.mul(M.T(0, 0.07, -0.005), M.Rx(-0.08)));
    put(M.mul(capM, M.S(1, 1, 1)), 'cap', tc.T, 1, cloth);
    put(M.mul(capM, M.mul(M.T(0, 0.03, 0), M.S(0.29, 0.05, 0.29))), 'rcyl', C.dark, 1, leather);
    put(M.mul(capM, M.mul(M.T(0, 0.005, 0.15), M.mul(M.Rx(0.28), M.S(0.2, 0.018, 0.12)))), 'rbox', C.dark, 1, mat(0.25));
    put(M.mul(capM, M.mul(M.T(0, 0.075, 0.172), M.mul(M.Rx(-0.15), M.S(0.06, 0.06, 0.014)))), 'rbox', C.gold, 1, mat(0.2, 1, 0.15));
    // arms
    P.arms.forEach((A, i) => {
      const side = i ? -1 : 1;
      const sh = M.mul(chest, M.mul(M.T(0.205 * side, 0.4, -0.005), M.mul(M.Rx(-A.s), M.mul(M.Rz(A.a * side), M.Ry(A.r * side)))));
      put(M.mul(sh, M.S(0.13)), 'sph', tc.T, 1, cloth);
      put(M.mul(sh, M.S(0.125, 0.3, 0.13)), 'limb', tc.T, 1, cloth);
      // epaulette with fringe
      const ep = M.mul(chest, M.mul(M.T(0.2 * side, 0.465, 0), M.Rz(-0.25 * side)));
      put(M.mul(ep, M.S(0.15, 0.035, 0.14)), 'rcyl', C.gold, 1, goldM);
      for (let k = 0; k < 7; k++) { const a = (k / 6 - 0.5) * 2.4; put(M.mul(ep, M.mul(M.T(Math.sin(a) * 0.07 * side + 0.03 * side, -0.035, Math.cos(a) * 0.06), M.mul(M.Rz(0.3 * side), M.S(0.016, 0.06, 0.016)))), 'limb', C.gold, 1, goldM); }
      const el = M.mul(sh, M.T(0, -0.3, 0));
      put(M.mul(el, M.S(0.105)), 'sph', tc.T, 1, cloth);
      const fore = M.mul(el, M.Rx(-A.e));
      put(M.mul(fore, M.S(0.11, 0.26, 0.115)), 'limb', tc.T, 1, cloth);
      put(M.mul(fore, M.mul(M.T(0, -0.22, 0), M.S(0.13, 0.07, 0.13))), 'rcyl', C.gold, 1, goldM);
      const hand = M.mul(fore, M.T(0, -0.31, 0));
      const fist = P.cast > 0.5 && i === 1;
      put(M.mul(hand, M.S(0.1, 0.11, 0.09)), 'sph', C.glove, 1, mat(0.6, 0, fist ? 0.25 * P.cast : 0));
      if (P.gun && i === 1) {
        const g = M.mul(hand, M.mul(M.T(0, -0.02, 0), M.Rx(Math.PI)));
        put(M.mul(g, M.mul(M.T(0, 0.07, 0), M.S(0.045, 0.22, 0.07))), 'rbox', C.metal, 1, metalM);
        put(M.mul(g, M.mul(M.T(0, 0.17, 0.01), M.S(0.028, 0.12, 0.028))), 'cyl', C.metal, 1, metalM);
        put(M.mul(g, M.mul(M.T(0, 0.0, 0.07), M.mul(M.Rx(-0.35), M.S(0.04, 0.06, 0.12)))), 'rbox', C.wood, 1, mat(0.5));
        if (P.flash) {
          const mz = M.mul(g, M.T(0, 0.27, 0.01));
          put(M.mul(mz, M.S(0.14)), 'sph', C.flash, 0.95, mat(0, 0, 3), true);
          put(M.mul(mz, M.mul(M.T(0, 0.1, 0), M.S(0.11, 0.24, 0.11))), 'cone', C.flash, 0.8, mat(0, 0, 2), true);
        }
        P.muzzle = M.pos(M.mul(g, M.T(0, 0.3, 0.01)));
      }
      if (fist) P.fist = M.pos(hand);
    });
    // cape: a cloth sheet hanging from the shoulders, driven by wind + lag
    const capeRoot = M.mul(chest, M.T(0, 0.44, -0.13));
    const verts = new Float32Array(CW * CH * 6);
    const pts = [];
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      const u = x / (CW - 1) - 0.5, v = y / (CH - 1);
      const width = 0.36 + v * 0.16;
      const lift = P.windS * v * v * 0.55;
      const flutter = Math.sin(t * 5.5 - v * 4 + u * 3) * 0.035 * v * (0.3 + P.windS);
      const len = v * 0.88;
      const ang = 0.08 + lift;
      const px = u * width, py = -len * Math.cos(ang), pz = -len * Math.sin(ang) - Math.abs(u) * 0.05 * (1 - v) + flutter;
      pts.push([px, py + Math.abs(u) * 0.03 * (1 - v), pz]);
    }
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      const p = pts[y * CW + x];
      const xa = pts[y * CW + Math.min(CW - 1, x + 1)], xb = pts[y * CW + Math.max(0, x - 1)];
      const ya = pts[Math.min(CH - 1, y + 1) * CW + x], yb = pts[Math.max(0, y - 1) * CW + x];
      const du = [xa[0] - xb[0], xa[1] - xb[1], xa[2] - xb[2]], dv = [ya[0] - yb[0], ya[1] - yb[1], ya[2] - yb[2]];
      let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
      const l = Math.hypot(...n) || 1;
      n = n.map((k) => -k / l);
      verts.set([...p, ...n], (y * CW + x) * 6);
    }
    dev.queue.writeBuffer(capeVB, 0, verts);
    put(capeRoot, 'cape', tc.t, 1, mat(0.9, 0, 0, 0.55));
    return P;
  }

  function effects(t, P) {
    const tc = TEAM[st.team];
    put(M.mul(M.T(0, 0.025, 0), M.S(0.5, 1, 0.5)), 'disc', C.dark, 0.35, mat(0), true);
    put(M.mul(M.T(0, 0.03, 0), M.mul(M.Ry(t * 0.6), M.S(0.62, 1, 0.62))), 'ring', C.gold, 0.55, mat(0, 0, 0.4), true);
    for (const f of fx) {
      const a = t - f.t0;
      if (f.k === 'ring' && a < 1.4) { const k = a / 1.4, r = 0.4 + k * 2.4; put(M.mul(M.T(0, 0.04, 0), M.S(r, 1, r)), 'ring', C.gold, (1 - k) * 0.9, mat(0, 0, 1.5), true); put(M.mul(M.T(0, 0.9, 0), M.S(r * 1.9, 1.8 * (1 - k), r * 1.9)), 'cyl', C.gold, 0.03 * (1 - k), mat(0, 0, 1), true); }
      if (f.k === 'spark' && a < 1.2) { const k = a / 1.2; put(M.mul(M.T(Math.cos(f.a) * f.r, 0.1 + k * 1.8, Math.sin(f.a) * f.r), M.S(0.03 * (1 - k) + 0.01)), 'sph', C.gold, 1 - k, mat(0, 0, 3), true); }
      if (f.k === 'smoke' && a < 1.1 && P.muzzle) { const k = a / 1.1; for (let j = 0; j < 3; j++) put(M.mul(M.T(...P.muzzle.map((v, i) => v + [0.05 * j, 0.15 * k + 0.04 * j, 0.25 * k][i])), M.S(0.06 + k * 0.14)), 'sph', C.smoke, 0.35 * (1 - k), mat(0), true); }
      if (f.k === 'casing' && a < 0.8 && P.muzzle) { const p = [P.muzzle[0] + 0.3 * a, P.muzzle[1] + 1.2 * a - 4.5 * a * a, P.muzzle[2] - 0.5 * a]; if (p[1] > 0.02) put(M.mul(M.T(...p), M.mul(M.Rz(a * 20), M.S(0.015, 0.035, 0.015))), 'cyl', C.gold, 1, mat(0.2, 1, 0.2), true); }
    }
    if (P.fist) put(M.mul(M.T(...P.fist), M.S(0.22 + 0.04 * Math.sin(t * 20))), 'sph', C.gold, 0.5 * P.cast, mat(0, 0, 2.5), true);
    fx = fx.filter((f) => t - f.t0 < 1.5);
  }

  function draw(t, w, h) {
    if (!w || !h) return;
    if (key !== w + 'x' + h) {
      key = w + 'x' + h; msaa?.destroy(); depth?.destroy();
      msaa = dev.createTexture({ size: [w, h], format: fmt, sampleCount: 4, usage: GPUTextureUsage.RENDER_ATTACHMENT });
      depth = dev.createTexture({ size: [w, h], format: 'depth24plus', sampleCount: 4, usage: GPUTextureUsage.RENDER_ATTACHMENT });
    }
    if (st.auto) st.yaw += 0.003;
    L = { lit: {}, glow: {} };
    put(M.mul(M.T(0, -0.02, 0), M.S(1.2, 1, 1.2)), 'pedestal', C.stone, 1, mat(0.9));
    put(M.mul(M.T(0, -0.33, 0), M.S(14, 0.3, 14)), 'cyl', lin('#2a2620'), 1, mat(1));
    const P = hero(t);
    effects(t, P);
    const order = []; let total = 0;
    for (const pass of ['lit', 'glow']) for (const [me, arr] of Object.entries(L[pass])) { order.push([pass, me, total, arr.length / 4]); total += arr.length / 4; }
    if (total > icap) { icap = total * 2; ibuf.destroy(); ibuf = dev.createBuffer({ size: icap * 96, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); }
    const F = new Float32Array(total * 24); let o = 0;
    for (const [pass, me] of order) { const arr = L[pass][me]; for (let i = 0; i < arr.length; i += 4) { F.set(arr[i], o); F.set(arr[i + 1], o + 16); F[o + 19] = arr[i + 2]; F.set(arr[i + 3], o + 20); o += 24; } }
    dev.queue.writeBuffer(ibuf, 0, F);
    const tgt = [0, 1.0, 0];
    const eye = [Math.sin(st.yaw) * Math.cos(st.pitch) * st.dist, tgt[1] + Math.sin(st.pitch) * st.dist, Math.cos(st.yaw) * Math.cos(st.pitch) * st.dist];
    const vp = M.mul(M.persp(0.62, w / h, 0.1, 60), M.look(eye, tgt, [0, 1, 0]));
    const keyL = [0.55, 0.9, 0.62], kl = Math.hypot(...keyL);
    const lvp = M.mul(M.ortho(-2.2, 2.2, -2.2, 2.2, 0.5, 14), M.look(keyL.map((v, i) => v / kl * 6 + [0, 0.9, 0][i]), [0, 0.9, 0], [0, 1, 0]));
    const U = new Float32Array(64);
    U.set(vp, 0); U.set(lvp, 16); U.set([...eye, 0], 32); U.set([...keyL, 0], 36); U.set([-0.6, 0.35, -0.75, 0], 40); U.set([1.0, t, 0, 0], 44);
    dev.queue.writeBuffer(ubuf, 0, U);
    const enc = dev.createCommandEncoder();
    const list = (pass, which, filt) => { for (const [ps, me, first, n] of order) { if (ps !== which || (filt && !filt(me))) continue; const m = mesh[me]; pass.setVertexBuffer(0, m.vb); pass.setVertexBuffer(1, ibuf, first * 96); pass.setIndexBuffer(m.ib, 'uint32'); pass.drawIndexed(m.n, n); } };
    const sp = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: shTex.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    sp.setPipeline(pipe.sh); sp.setBindGroup(0, grp.sh); list(sp, 'lit', (m) => m !== 'cyl' || true); sp.end();
    const mp = enc.beginRenderPass({ colorAttachments: [{ view: msaa.createView(), resolveTarget: ctx.getCurrentTexture().createView(), clearValue: { r: 0.035, g: 0.04, b: 0.05, a: 1 }, loadOp: 'clear', storeOp: 'discard' }], depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' } });
    mp.setPipeline(pipe.lit); mp.setBindGroup(0, grp.lit); list(mp, 'lit');
    mp.setPipeline(pipe.glow); mp.setBindGroup(0, grp.glow); list(mp, 'glow');
    mp.end();
    dev.queue.submit([enc.finish()]);
  }

  async function capture(t, w, h) {
    draw(t, w, h);
    const tex = ctx.getCurrentTexture(), bpr = Math.ceil(w * 4 / 256) * 256;
    const buf = dev.createBuffer({ size: bpr * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = dev.createCommandEncoder();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [w, h]);
    dev.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(buf.getMappedRange()), c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), img = g.createImageData(w, h), bgra = fmt.startsWith('bgra');
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * bpr + x * 4, j = (y * w + x) * 4; img.data[j] = src[i + (bgra ? 2 : 0)]; img.data[j + 1] = src[i + 1]; img.data[j + 2] = src[i + (bgra ? 0 : 2)]; img.data[j + 3] = 255; }
    g.putImageData(img, 0, 0); buf.unmap();
    return c.toDataURL('image/png');
  }
  return { init, st };
})();
