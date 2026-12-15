// Pixel hero: a 2D skeleton drives shaded pixel parts. Every frame the parts
// are rasterised onto a 64×64 grid, shaded in 5-step colour ramps, then
// outlined (coloured outline, lighter on the lit side) and detailed with stamps.
const PXH = (() => {
  const N = 64, GROUND = 57;
  const RAMP = {
    coat0: ['#101c42', '#1c3c8c', '#2e62d4', '#5a92ff', '#b0d2ff'],
    coat1: ['#380d0a', '#7a1b13', '#c6331e', '#ff6848', '#ffb6a2'],
    capeIn0: ['#0b1229', '#142a63', '#1f4296', '#2e5fc4', '#5a8ae8'],
    capeIn1: ['#250806', '#561109', '#8f2213', '#bd3a22', '#e66a4a'],
    gold: ['#4e320a', '#8d5f12', '#d39d27', '#ffd35a', '#fff3b8'],
    skin: ['#4e281c', '#9a5239', '#d68a64', '#f4bd96', '#ffe2ca'],
    pants: ['#111319', '#1f222b', '#323744', '#4b5262', '#6d7586'],
    boot: ['#140d08', '#311e12', '#53331e', '#7a4f2f', '#a77a50'],
    metal: ['#121419', '#2c313a', '#515a68', '#8c96a8', '#dfe6f0'],
    glove: ['#4c505b', '#8f95a3', '#cfd4dd', '#eef1f5', '#ffffff'],
    hair: ['#150d09', '#33211a', '#563829', '#7a5239', '#9c7150'],
    dirt: ['#4a3b27', '#6e5a3c', '#8d7650', '#a99064', '#c4ab7c'],
  };
  const L = (() => { const v = [-0.55, -0.72, 0.62], l = Math.hypot(...v); return v.map((x) => x / l); })();
  const S = { team: 0, action: 'idle', bones: false, flip: false, t0: 0 };
  let buf = { mat: new Array(N * N), idx: new Int8Array(N * N), z: new Int16Array(N * N), grp: new Int16Array(N * N) };
  let fx = [];

  // ---------- shapes ----------
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const mul = (a, k) => [a[0] * k, a[1] * k];
  const dir = (a) => [Math.sin(a), Math.cos(a)]; // 0 = down, + = forward (towards +x)
  function capsule(a, b, r1, r2) {
    return {
      box: [Math.min(a[0], b[0]) - Math.max(r1, r2) - 1, Math.min(a[1], b[1]) - Math.max(r1, r2) - 1, Math.max(a[0], b[0]) + Math.max(r1, r2) + 1, Math.max(a[1], b[1]) + Math.max(r1, r2) + 1],
      hit(x, y) {
        const ab = sub(b, a), ap = [x - a[0], y - a[1]];
        const L2 = ab[0] * ab[0] + ab[1] * ab[1] || 1e-6;
        const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1]) / L2));
        const c = add(a, mul(ab, t)), r = r1 + (r2 - r1) * t;
        const dx = x - c[0], dy = y - c[1], d2 = dx * dx + dy * dy;
        if (d2 > r * r) return null;
        const nx = dx / r, ny = dy / r;
        return [nx, ny, Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny))];
      },
    };
  }
  function ellipse(c, rx, ry, rot = 0) {
    const R = Math.max(rx, ry) + 1, cs = Math.cos(rot), sn = Math.sin(rot);
    return {
      box: [c[0] - R, c[1] - R, c[0] + R, c[1] + R],
      hit(x, y) {
        const dx = x - c[0], dy = y - c[1];
        const u = (dx * cs + dy * sn) / rx, v = (-dx * sn + dy * cs) / ry;
        const d = u * u + v * v;
        if (d > 1) return null;
        const nx = u * cs - v * sn, ny = u * sn + v * cs;
        return [nx, ny, Math.sqrt(Math.max(0, 1 - d))];
      },
    };
  }
  function poly(pts, bevel = 2.5) {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return {
      box: [Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1],
      hit(x, y) {
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const [xi, yi] = pts[i], [xj, yj] = pts[j];
          if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
        }
        if (!inside) return null;
        let best = 1e9, en = [0, 0];
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
          const a = pts[j], b = pts[i], ab = sub(b, a), L2 = ab[0] * ab[0] + ab[1] * ab[1] || 1e-6;
          const t = Math.max(0, Math.min(1, ((x - a[0]) * ab[0] + (y - a[1]) * ab[1]) / L2));
          const c = add(a, mul(ab, t)), d = Math.hypot(x - c[0], y - c[1]);
          if (d < best) { best = d; const l = Math.hypot(ab[0], ab[1]) || 1; en = [ab[1] / l, -ab[0] / l]; }
        }
        // outward normal: make it point away from the polygon centre
        const cx = xs.reduce((s, v) => s + v, 0) / xs.length, cy = ys.reduce((s, v) => s + v, 0) / ys.length;
        if (en[0] * (x - cx) + en[1] * (y - cy) < 0) en = [-en[0], -en[1]];
        const k = Math.min(1, best / bevel);
        const n = [en[0] * (1 - k), en[1] * (1 - k), k + 0.25], l = Math.hypot(...n);
        return n.map((v) => v / l);
      },
    };
  }

  // ---------- pose ----------
  const ease = (x) => x * x * (3 - 2 * x);
  function pose(action, t) {
    const P = { bob: 0, lean: 0, head: 0, legs: [{ a: 0, k: 0 }, { a: 0, k: 0 }], arms: [{ a: 0.12, k: 0.25 }, { a: 0.1, k: 0.35 }], cape: [0, 0, 0], skirt: 0, recoil: 0, flash: 0, cast: 0 };
    if (action === 'idle') {
      const b = Math.sin(t * 2.2);
      P.bob = b * 0.5; P.lean = 0.03 + b * 0.015; P.head = Math.sin(t * 0.7) * 0.05;
      P.legs = [{ a: 0.06, k: 0.02 }, { a: -0.08, k: 0.03 }];
      P.arms = [{ a: 0.14 + b * 0.03, k: 0.3 }, { a: 0.08 - b * 0.02, k: 0.25 }];
      const w = Math.sin(t * 1.6);
      P.cape = [0.12 + w * 0.04, 0.18 + w * 0.07, 0.25 + w * 0.1];
      P.skirt = w * 0.03;
    } else if (action === 'walk') {
      const p = t * Math.PI * 2 * 1.3, s = Math.sin(p), c = Math.cos(p);
      P.bob = -Math.abs(c) * 1.4 + 0.7; P.lean = 0.12; P.head = -0.04;
      const leg = (ph) => ({ a: 0.5 * Math.sin(ph), k: Math.max(0, Math.sin(ph - 1.1)) * 0.9 });
      P.legs = [leg(p), leg(p + Math.PI)];
      P.arms = [{ a: -0.45 * s + 0.1, k: 0.35 + 0.15 * Math.max(0, s) }, { a: 0.45 * s + 0.05, k: 0.3 }];
      const f = Math.sin(p * 2 + 1);
      P.cape = [0.35 + f * 0.05, 0.55 + f * 0.1, 0.75 + f * 0.15];
      P.skirt = -0.12 * s;
    } else if (action === 'attack') {
      const cyc = (t % 1.2) / 1.2;
      const shot = cyc < 0.08;
      const rec = cyc < 0.35 ? Math.exp(-cyc * 14) : 0;
      P.bob = 0; P.lean = 0.02 - rec * 0.06; P.head = 0.08;
      P.legs = [{ a: 0.28, k: 0.12 }, { a: -0.22, k: 0.05 }];
      P.arms = [{ a: -0.25, k: 0.9 }, { a: Math.PI / 2 - 0.08 + rec * 0.45, k: -0.05 - rec * 0.2 }];
      P.recoil = rec; P.flash = shot ? 1 : 0;
      const w = Math.sin(t * 1.8);
      P.cape = [0.15 + w * 0.04 + rec * 0.1, 0.22 + w * 0.06 + rec * 0.15, 0.3 + w * 0.08 + rec * 0.2];
      if (shot && !S.lastShot) { fx.push({ k: 'smoke', t0: t }); fx.push({ k: 'casing', t0: t }); }
      S.lastShot = shot;
    } else if (action === 'cast') {
      const cyc = (t % 2.4) / 2.4;
      const up = cyc < 0.25 ? ease(cyc / 0.25) : cyc < 0.75 ? 1 : 1 - ease((cyc - 0.75) / 0.25);
      P.bob = -up * 0.8; P.lean = -0.08 * up + 0.03; P.head = -0.18 * up;
      P.legs = [{ a: 0.16, k: 0.05 }, { a: -0.18, k: 0.04 }];
      P.arms = [{ a: 0.1 - up * 0.2, k: 0.3 + up * 0.4 }, { a: 0.15 + up * (Math.PI - 1.15), k: 0.15 - up * 0.35 }];
      const w = Math.sin(t * 5);
      P.cape = [0.2 + up * 0.35 + w * 0.06, 0.3 + up * 0.6 + w * 0.12, 0.4 + up * 0.8 + w * 0.18];
      P.cast = up;
      if (cyc > 0.2 && cyc < 0.25 && !S.casting) fx.push({ k: 'ring', t0: t });
      S.casting = cyc > 0.2 && cyc < 0.8;
      if (up > 0.9 && Math.random() < 0.5) fx.push({ k: 'spark', t0: t, x: (Math.random() - 0.5) * 30, y: 0 });
    }
    return P;
  }

  // ---------- build the parts for a pose ----------
  function parts(P) {
    const coat = 'coat' + S.team, capeIn = 'capeIn' + S.team;
    const hip = [30, 39 + P.bob];
    const up = dir(Math.PI - P.lean);
    const neck = add(hip, mul(up, 13));
    const F = [-up[1], up[0]]; // perpendicular to the spine, pointing forward (+x)
    const sh = [add(neck, add(mul(F, -1.5), mul(up, -2.5))), add(neck, add(mul(F, 1.2), mul(up, -2.2)))]; // back, front shoulder
    const hips = [add(hip, mul(F, -1.6)), add(hip, mul(F, 1.4))];
    const out = [];
    const part = (shape, mat, z, o = {}) => out.push({ shape, mat, z, dim: o.dim || 0, grp: o.grp ?? z });
    const limb = (root, a1, k, l1, l2, r1, r2, r3) => {
      const j = add(root, mul(dir(a1), l1));
      const e = add(j, mul(dir(a1 + k), l2));
      return { j, e, a2: a1 + k };
    };
    // legs (0 = back, 1 = front)
    const legs = P.legs.map((L, i) => {
      const l = limb(hips[i], L.a, -L.k, 8, 8);
      return l;
    });
    // arms
    const arms = P.arms.map((A, i) => limb(sh[i], A.a, A.k, 6.5, 6.2));
    // cape chain from the back shoulder
    let cp = add(neck, add(mul(F, -2.6), mul(up, -1)));
    const chain = [cp];
    P.cape.forEach((a, i) => { cp = add(cp, mul(dir(-a - P.lean * 0.5), 7.5 - i * 0.3)); chain.push(cp); });
    const capePoly = [add(chain[0], mul(F, 2.2)), ...chain.slice(1).map((p, i) => add(p, mul(F, 1.5 + i * 0.6 + P.cape[i] * 3))), ...chain.slice().reverse().map((p, i) => add(p, mul(F, -1.6 - (chain.length - 1 - i) * 0.35)))];
    part(poly(capePoly, 2), capeIn, 1);
    // back leg, back arm
    const legParts = (lg, z, dim) => {
      part(capsule(hips[z === 10 ? 1 : 0], lg.j, 2.6, 2.3), 'pants', z, { dim });
      part(capsule(lg.j, lg.e, 2.3, 2.0), 'boot', z + 1, { dim });
      part(ellipse(add(lg.e, [1.6, 0.6]), 3.2, 1.9, 0), 'boot', z + 1, { dim, grp: z + 1 });
    };
    legParts(legs[0], 3, 1);
    part(capsule(sh[0], arms[0].j, 2.3, 2.0), coat, 6, { dim: 1 });
    part(capsule(arms[0].j, arms[0].e, 2.0, 1.8), coat, 6, { dim: 1 });
    part(ellipse(add(arms[0].e, mul(dir(arms[0].a2), 1.2)), 1.9, 1.9), 'glove', 7, { dim: 1 });
    legParts(legs[1], 10, 0);
    // coat with flared skirt
    const down = mul(up, -1);
    const sk = P.skirt;
    const coatPoly = [
      add(neck, mul(F, 3.6)), add(neck, add(mul(F, -3.4), mul(up, -0.5))),
      add(hip, add(mul(F, -4.4), mul(up, 0.5))),
      add(hip, add(mul(F, -5.8 + sk * 10), mul(down, 7.5))),
      add(hip, add(mul(F, -1), mul(down, 8.2))),
      add(hip, add(mul(F, 4.6 + sk * 10), mul(down, 7.2))),
      add(hip, add(mul(F, 4.2), mul(up, 1))),
    ];
    part(poly(coatPoly, 3), coat, 12);
    // lapel / chest front
    part(poly([add(neck, mul(F, 3.4)), add(neck, add(mul(F, 1.6), mul(up, -0.3))), add(hip, add(mul(F, 3.0), mul(up, 3))), add(hip, add(mul(F, 4.0), mul(up, 3)))], 1.5), capeIn, 13);
    // belt
    part(poly([add(hip, add(mul(F, -4.6), mul(up, 1.8))), add(hip, add(mul(F, 4.5), mul(up, 1.8))), add(hip, add(mul(F, 4.6), mul(up, 0))), add(hip, add(mul(F, -4.7), mul(up, 0)))], 1), 'boot', 14);
    // neck + head
    const headC = add(neck, add(mul(up, 5.6), mul(F, 0.6)));
    const hdir = Math.PI - P.lean + P.head;
    part(capsule(neck, add(neck, mul(up, 2)), 2.2, 2.2), 'skin', 15);
    part(ellipse(add(headC, mul(F, -2.2)), 4.4, 4.6, P.head), 'hair', 16);
    part(ellipse(headC, 5.0, 5.4, P.head), 'skin', 17);
    part(ellipse(add(headC, add(mul(F, -1.2), mul(up, 0.2))), 1.4, 1.9), 'skin', 18, { grp: 17 });
    // cap: crown, band, brim
    const hu = dir(hdir), HF = [-hu[1], hu[0]];
    part(ellipse(add(headC, add(mul(hu, 4.4), mul(HF, -0.8))), 6.4, 3.4, P.head - 0.12), coat, 19);
    part(poly([add(headC, add(mul(hu, 3.4), mul(HF, -5.4))), add(headC, add(mul(hu, 3.4), mul(HF, 4.6))), add(headC, add(mul(hu, 1.6), mul(HF, 4.8))), add(headC, add(mul(hu, 1.6), mul(HF, -5.2)))], 1), capeIn, 20);
    part(ellipse(add(headC, add(mul(hu, 1.5), mul(HF, 5.6))), 3.6, 1.1, P.head + 0.15), 'boot', 21);
    // front arm (+ pistol)
    const fa = arms[1];
    const pistolDir = dir(fa.a2);
    part(capsule(sh[1], fa.j, 2.5, 2.2), coat, 24);
    part(capsule(fa.j, fa.e, 2.2, 2.0), coat, 24, { grp: 24 });
    part(ellipse(add(fa.e, mul(pistolDir, 0.8)), 2.2, 1.8, fa.a2), 'gold', 25); // cuff
    const hand = add(fa.e, mul(pistolDir, 2.4));
    if (S.action === 'attack') {
      const gunEnd = add(hand, mul(pistolDir, 6.5));
      part(capsule(add(hand, mul(pistolDir, 0.5)), gunEnd, 1.2, 1.0), 'metal', 26);
      part(capsule(hand, add(hand, mul(dir(fa.a2 - 1.4), 3)), 1.1, 1.1), 'boot', 26, { grp: 26 });
      P.muzzle = add(gunEnd, mul(pistolDir, 1.5));
    }
    part(ellipse(hand, 2.1, 2.0), 'glove', 27);
    // epaulette on the front shoulder
    part(ellipse(add(sh[1], add(mul(up, 1.0), mul(F, -0.4))), 2.6, 1.4, -P.lean), 'gold', 28);
    // shadow ellipse, stamps
    return { out, hip, neck, up, F, headC, hu, HF, legs, arms, sh, chain };
  }

  // ---------- raster ----------
  function raster(P) {
    const R = parts(P);
    const { mat, idx, z, grp } = buf;
    mat.fill(null); idx.fill(0); z.fill(-1); grp.fill(-1);
    R.out.sort((a, b) => a.z - b.z);
    for (const p of R.out) {
      const [x0, y0, x1, y1] = p.shape.box.map((v, i) => (i < 2 ? Math.floor(v) : Math.ceil(v)));
      for (let y = Math.max(0, y0); y <= Math.min(N - 1, y1); y++)
        for (let x = Math.max(0, x0); x <= Math.min(N - 1, x1); x++) {
          const n = p.shape.hit(x + 0.5, y + 0.5);
          if (!n) continue;
          const d = n[0] * L[0] + n[1] * L[1] + n[2] * L[2];
          let k = d > 0.82 ? 4 : d > 0.45 ? 3 : d > 0.02 ? 2 : 1;
          k = Math.max(1, k - p.dim);
          const i = y * N + x;
          mat[i] = p.mat; idx[i] = k; z[i] = p.z; grp[i] = p.grp;
        }
    }
    return R;
  }

  const STAMP = (g, list, ox, oy, flip) => { for (const [x, y, c] of list) { g(ox + x, oy + y, c); } };

  function render(canvas, t, scale) {
    const P = pose(S.action, t);
    const R = raster(P);
    const img = new Uint8ClampedArray(N * N * 4);
    const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const put = (x, y, c, a = 255) => {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || y < 0 || x >= N || y >= N) return;
      const i = (y * N + x) * 4, rgb = typeof c === 'string' ? hex(c) : c;
      const k = a / 255;
      img[i] = img[i] * (1 - k) + rgb[0] * k; img[i + 1] = img[i + 1] * (1 - k) + rgb[1] * k; img[i + 2] = img[i + 2] * (1 - k) + rgb[2] * k; img[i + 3] = 255;
    };
    // ground strip
    const rnd = mulberry(3);
    for (let y = GROUND; y < N; y++) for (let x = 0; x < N; x++) {
      const v = rnd(), k = y === GROUND ? 3 : v < 0.12 ? 1 : v < 0.55 ? 2 : 3;
      put(x, y, RAMP.dirt[k]);
    }
    for (let i = 0; i < 9; i++) { const x = (rnd() * N) | 0; put(x, GROUND - 1, '#6f7a3c'); put(x + 1, GROUND - 2, '#8f9a4f'); }
    // shadow
    const sx = R.hip[0] + 1;
    for (let y = -2; y <= 2; y++) for (let x = -11; x <= 11; x++) if ((x * x) / 121 + (y * y) / 4.5 <= 1) put(sx + x, GROUND + 1 + y, RAMP.dirt[0], 120);
    // cast ring (behind)
    for (const f of fx) if (f.k === 'ring') {
      const a = (t - f.t0) / 1.2;
      if (a > 1) continue;
      const r = 6 + a * 24;
      for (let i = 0; i < 96; i++) { const an = (i / 96) * Math.PI * 2; if (Math.sin(an) > 0) continue; put(sx + Math.cos(an) * r, GROUND + 1 + Math.sin(an) * r * 0.3, RAMP.gold[3 + (i % 2)], 255 * (1 - a)); }
    }
    // body
    const { mat, idx, z, grp } = buf;
    for (let i = 0; i < N * N; i++) if (mat[i]) {
      const x = i % N, y = (i / N) | 0;
      // darken where a part in front borders this one
      let k = idx[i];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue;
        const j = yy * N + xx;
        if (mat[j] && z[j] > z[i] + 1 && grp[j] !== grp[i]) { k = Math.max(0, k - 2); break; }
      }
      put(x, y, RAMP[mat[i]][k]);
    }
    // coloured outline, one step lighter on the lit (upper-left) side
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      if (mat[i]) continue;
      let m = null, lit = false;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue;
        const j = yy * N + xx;
        if (mat[j]) { if (!m || z[j] > (m.z)) m = { mat: mat[j], z: z[j] }; if (dx > 0 || dy > 0) lit = true; }
      }
      if (m) put(x, y, RAMP[m.mat][lit ? 1 : 0]);
    }
    // detail stamps (face, buttons, badge, fringe)
    const hc = R.headC.map(Math.round);
    STAMP(put, [[2, -1, RAMP.hair[0]], [3, -1, RAMP.hair[0]], [2, 0, '#1b1626'], [3, 0, '#ffffff'], [2, 2, RAMP.hair[1]], [3, 2, RAMP.hair[1]], [4, 2, RAMP.hair[1]], [1, 3, RAMP.hair[2]], [4, 1, RAMP.skin[1]], [5, 1, RAMP.skin[2]], [3, 3, RAMP.skin[1]]], hc[0], hc[1]);
    const cb = add(R.headC, add(mul(R.hu, 2.5), mul(R.HF, 4)));
    STAMP(put, [[0, 0, RAMP.gold[4]], [1, 0, RAMP.gold[3]], [0, 1, RAMP.gold[2]], [1, 1, RAMP.gold[1]]], Math.round(cb[0]), Math.round(cb[1]));
    for (let k = 0; k < 4; k++) { const b = add(R.neck, add(mul(R.F, 2.6), mul(R.up, -2 - k * 2.6))); put(b[0], b[1], RAMP.gold[k % 2 ? 3 : 4]); }
    const ep = add(R.sh[1], add(mul(R.up, 0.3), mul(R.F, -2)));
    for (let k = 0; k < 5; k++) put(ep[0] + k, ep[1] + 1, RAMP.gold[k % 2 ? 2 : 1]);
    const bk = add(R.hip, add(mul(R.F, 3.4), mul(R.up, 0.9)));
    put(bk[0], bk[1], RAMP.gold[4]); put(bk[0] - 1, bk[1], RAMP.gold[2]);
    // attack: muzzle flash, smoke, casing
    if (P.flash && P.muzzle) {
      const m = P.muzzle.map(Math.round);
      for (const [dx, dy, c] of [[0, 0, '#ffffff'], [1, 0, '#fff3b8'], [2, 0, '#ffd35a'], [3, 0, '#ff9a2e'], [1, -1, '#ffd35a'], [1, 1, '#ffd35a'], [0, -1, '#fff3b8'], [0, 1, '#fff3b8'], [2, -2, '#ff9a2e'], [2, 2, '#ff9a2e']]) put(m[0] + dx, m[1] + dy, c);
    }
    for (const f of fx) {
      const a = t - f.t0;
      if (f.k === 'smoke' && a < 0.9 && R.arms && P.muzzle) {
        const m = P.muzzle;
        for (let k = 0; k < 4; k++) put(m[0] + 2 + a * 6 + k, m[1] - a * 8 - (k % 2), ['#d8d4cc', '#bdb8ae', '#9d988e'][Math.min(2, (a * 3.5) | 0)], 200 * (1 - a));
      }
      if (f.k === 'casing' && a < 0.7 && P.muzzle) {
        const m = P.muzzle;
        put(m[0] - 6 - a * 10, m[1] - 4 - (a * 16 - a * a * 40), RAMP.gold[3]);
      }
      if (f.k === 'spark') {
        const aa = a / 1.0;
        if (aa < 1) put(sx + f.x, GROUND - 2 - aa * 26, RAMP.gold[aa < 0.5 ? 4 : 3], 255 * (1 - aa));
      }
    }
    // cast: glow on the raised hand + ring front half
    if (P.cast > 0.5) {
      const h = add(R.arms[1].e, mul(dir(P.arms[1].a + P.arms[1].k), 2.6));
      for (const [dx, dy] of [[0, -3], [0, 3], [-3, 0], [3, 0], [-2, -2], [2, 2], [2, -2], [-2, 2]]) put(h[0] + dx, h[1] + dy, RAMP.gold[(Math.floor(t * 12) + dx) & 1 ? 4 : 3]);
    }
    for (const f of fx) if (f.k === 'ring') {
      const a = (t - f.t0) / 1.2;
      if (a > 1) continue;
      const r = 6 + a * 24;
      for (let i = 0; i < 96; i++) { const an = (i / 96) * Math.PI * 2; if (Math.sin(an) <= 0) continue; put(sx + Math.cos(an) * r, GROUND + 1 + Math.sin(an) * r * 0.3, RAMP.gold[3 + (i % 2)], 255 * (1 - a)); }
    }
    fx = fx.filter((f) => t - f.t0 < 1.3);
    // output
    const id = new ImageData(img, N, N);
    const tmp = render.tmp || (render.tmp = Object.assign(document.createElement('canvas'), { width: N, height: N }));
    tmp.getContext('2d').putImageData(id, 0, 0);
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.save();
    if (S.flip) { g.translate(canvas.width, 0); g.scale(-1, 1); }
    g.drawImage(tmp, 0, 0, N * scale, N * scale);
    if (S.bones && scale >= 4) {
      g.strokeStyle = '#7CFFB2'; g.fillStyle = '#7CFFB2'; g.lineWidth = 2;
      const seg = (a, b) => { g.beginPath(); g.moveTo(a[0] * scale, a[1] * scale); g.lineTo(b[0] * scale, b[1] * scale); g.stroke(); g.beginPath(); g.arc(b[0] * scale, b[1] * scale, 4, 0, 7); g.fill(); };
      seg(R.hip, R.neck); seg(R.neck, R.headC);
      R.legs.forEach((l, i) => { seg(R.hip, l.j); seg(l.j, l.e); });
      R.arms.forEach((a, i) => { seg(R.sh[i], a.j); seg(a.j, a.e); });
      for (let i = 1; i < R.chain.length; i++) seg(R.chain[i - 1], R.chain[i]);
    }
    g.restore();
  }
  return { S, render, RAMP, N };
})();
