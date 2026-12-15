// Direction B: pixel art. 16 px per tile. Sprites come from PIXDATA
// (palette + parts + animation tracks); terrain and buildings are drawn
// pixel by pixel from small rules so new tiles need no hand painting.
const PIX = (() => {
  const T = 16, BW = W * T, BH = H * T;
  const PAL = {
    g1: '#c8b07a', g2: '#bda370', g3: '#d4bd88', g4: '#a99161', tuft: '#8f9a4f', tuft2: '#6f7a3c', peb: '#9c8a6a',
    r1: '#8a8072', r2: '#a69c8c', r3: '#6a6156', r4: '#4c453d', rk: '#2c2722',
    k: '#1b1626', st1: '#8e8778', st2: '#b1aa98', st3: '#68625a', wood: '#7a5232', woodD: '#4e331f',
    gold: '#ffcf4a', goldD: '#c48a1c', heal: '#5ee08a', white: '#f4f0e6', fogA: '#12141c',
    boom: ['#ffffff', '#fff1a6', '#ffc43d', '#ff8a2a', '#c8502a', '#5a4a40'], smoke: '#6c665c', smoke2: '#8a8476',
  };
  let buf = null, bctx = null, ground = null, sprCache = new Map(), lastFogKey = '';

  const rect = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x | 0, y | 0, w | 0, h | 0); };
  const px = (g, x, y, c) => rect(g, x, y, 1, 1, c);
  function line(g, x0, y0, x1, y1, c, skip = 0) {
    x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, i = 0;
    g.fillStyle = c;
    for (;;) {
      if (!skip || i % skip === 0) g.fillRect(x0, y0, 1, 1);
      i++;
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  function circle(g, cx, cy, r, c, dash = 0) {
    cx |= 0; cy |= 0; r = Math.round(r);
    let x = r, y = 0, e = 1 - r, i = 0;
    g.fillStyle = c;
    while (x >= y) {
      if (!dash || ((i / dash) | 0) % 2 === 0)
        for (const [a, b] of [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]]) g.fillRect(cx + a, cy + b, 1, 1);
      y++; i++;
      if (e < 0) e += 2 * y + 1; else { x--; e += 2 * (y - x) + 1; }
    }
  }
  function disc(g, cx, cy, r, c, dither = false) {
    g.fillStyle = c;
    const rr = r * r;
    for (let y = -Math.ceil(r); y <= r; y++)
      for (let x = -Math.ceil(r); x <= r; x++)
        if (x * x + y * y <= rr && (!dither || ((x + y + (cx | 0) + (cy | 0)) & 1) === 0)) g.fillRect((cx | 0) + x, (cy | 0) + y, 1, 1);
  }

  // ---------- terrain ----------
  function buildGround() {
    const cv = document.createElement('canvas');
    cv.width = BW; cv.height = BH;
    const g = cv.getContext('2d');
    const rnd = mulberry(9);
    const isRock = (x, y) => x < 0 || y < 0 || x >= W || y >= H ? false : !!MAP.rock[y * W + x];
    rect(g, 0, 0, BW, BH, PAL.g1);
    // large soft patches, edges dithered so no tile grid shows
    for (let i = 0; i < 90; i++) {
      const cx = rnd() * BW, cy = rnd() * BH, r = 14 + rnd() * 40, col = rnd() < 0.55 ? PAL.g2 : PAL.g3;
      disc(g, cx, cy, r, col, false);
      disc(g, cx, cy, r + 3, col, true);
    }
    for (let i = 0; i < BW * BH / 7; i++) {
      const x = (rnd() * BW) | 0, y = (rnd() * BH) | 0;
      px(g, x, y, rnd() < 0.5 ? PAL.g2 : PAL.g3);
    }
    for (let i = 0; i < 520; i++) {
      const x = (rnd() * BW) | 0, y = (rnd() * BH) | 0;
      if (isRock((x / T) | 0, (y / T) | 0)) continue;
      const k = rnd();
      if (k < 0.45) { px(g, x, y, PAL.tuft); px(g, x - 1, y - 1, PAL.tuft); px(g, x + 1, y - 1, PAL.tuft2); px(g, x, y + 1, PAL.g4); }
      else if (k < 0.75) { px(g, x, y, PAL.peb); px(g, x + 1, y, PAL.g4); }
      else { px(g, x, y, PAL.g4); }
    }
    // rocks: body, lit top edge, cliff face on the south side, outline
    for (let ty = 0; ty < H; ty++)
      for (let tx = 0; tx < W; tx++) {
        if (!isRock(tx, ty)) continue;
        const x0 = tx * T, y0 = ty * T;
        rect(g, x0, y0, T, T, PAL.r1);
        for (let i = 0; i < 18; i++) px(g, x0 + ((rnd() * T) | 0), y0 + ((rnd() * T) | 0), rnd() < 0.5 ? PAL.r2 : PAL.r3);
        if (!isRock(tx, ty - 1)) { rect(g, x0, y0, T, 3, PAL.r2); rect(g, x0, y0, T, 1, PAL.rk); }
        if (!isRock(tx - 1, ty)) { rect(g, x0, y0, 2, T, PAL.r2); rect(g, x0, y0, 1, T, PAL.rk); }
        if (!isRock(tx + 1, ty)) { rect(g, x0 + T - 2, y0, 2, T, PAL.r3); rect(g, x0 + T - 1, y0, 1, T, PAL.rk); }
        if (!isRock(tx, ty + 1)) {
          rect(g, x0, y0 + T - 6, T, 6, PAL.r3);
          for (let x = 0; x < T; x += 3) rect(g, x0 + x, y0 + T - 5, 1, 4, PAL.r4);
          rect(g, x0, y0 + T - 1, T, 1, PAL.rk);
          // cast shadow onto the ground below
          for (let y = 0; y < 4; y++) for (let x = 0; x < T; x++) if (((x + y) & 1) === 0 || y < 2) px(g, x0 + x, y0 + T + y, '#00000033');
        }
        // round the outer corners
        const cut = (cx, cy, dx, dy) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4 - i; j++) px(g, cx + dx * i, cy + dy * j, i + j === 3 ? PAL.rk : PAL.g1); };
        const up = isRock(tx, ty - 1), dn = isRock(tx, ty + 1), lf = isRock(tx - 1, ty), rt = isRock(tx + 1, ty);
        if (!up && !lf) cut(x0, y0, 1, 1);
        if (!up && !rt) cut(x0 + T - 1, y0, -1, 1);
        if (!dn && !lf) cut(x0, y0 + T - 1, 1, -1);
        if (!dn && !rt) cut(x0 + T - 1, y0 + T - 1, -1, -1);
      }
    return cv;
  }

  // ---------- sprites ----------
  function spriteCanvas(type, anim, fi, team, white) {
    const key = `${type}|${anim}|${fi}|${team}|${white ? 1 : 0}|${PIXDATA.rev || 0}`;
    let c = sprCache.get(key);
    if (c) return c;
    const sp = PIXDATA.sprites[type];
    const a = sp.anims[anim] || sp.anims.idle;
    const fr = a.frames[Math.min(fi, a.frames.length - 1)];
    c = document.createElement('canvas');
    c.width = sp.size[0] + 12; c.height = sp.size[1] + 4;
    const g = c.getContext('2d');
    const pal = PIXDATA.palette, tm = PIXDATA.teams[team];
    for (const [pn, ox, oy] of fr) {
      const rows = PIXDATA.parts[pn];
      if (!rows) continue;
      rows.forEach((r, y) => {
        for (let x = 0; x < r.length; x++) {
          const ch = r[x];
          if (ch === '.') continue;
          let col = pal[ch];
          if (!col) continue;
          if (col[0] === '@') col = tm[col[1]];
          g.fillStyle = white ? '#ffffff' : col;
          g.fillRect(ox + x, oy + y + 2, 1, 1);
        }
      });
    }
    sprCache.set(key, c);
    return c;
  }
  function frameOf(u, t) {
    const sp = PIXDATA.sprites[u.type];
    let anim = u.state === 'dead' ? 'dead' : u.state === 'attack' && t - u.flash < 0.35 ? 'attack' : u.state === 'move' ? 'move' : 'idle';
    const a = sp.anims[anim] || sp.anims.idle;
    let fi;
    if (anim === 'dead') fi = Math.min(a.frames.length - 1, ((t - u.dead) * a.fps) | 0);
    else if (anim === 'attack') fi = Math.min(a.frames.length - 1, ((t - u.flash) * a.fps) | 0);
    else if (anim === 'move') fi = ((u.walk * 1.6) | 0) % a.frames.length;
    else fi = ((u.st * a.fps) | 0) % a.frames.length;
    return { anim, fi, sp };
  }

  // ---------- tiny pixel font for numbers ----------
  const DIG = { '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001', '5': '111100111001111', '6': '111100111101111', '7': '111001010010010', '8': '111101111101111', '9': '111101111001111', '+': '000010111010000' };
  function digits(g, s, x, y, c, shadow = PAL.k) {
    let cx = x;
    for (const ch of s) {
      const m = DIG[ch];
      if (!m) { cx += 4; continue; }
      for (let i = 0; i < 15; i++) if (m[i] === '1') { if (shadow) px(g, cx + (i % 3) + 1, y + ((i / 3) | 0) + 1, shadow); }
      for (let i = 0; i < 15; i++) if (m[i] === '1') px(g, cx + (i % 3), y + ((i / 3) | 0), c);
      cx += 4;
    }
  }

  // ---------- buildings ----------
  function teamCols(team) { return PIXDATA.teams[team]; }
  function box(g, x, y, w, h, top, side, outline = PAL.k) {
    rect(g, x, y, w, h, outline);
    rect(g, x + 1, y + 1, w - 2, h - 2, top);
    rect(g, x + 1, y + h - 5, w - 2, 4, side);
  }
  function drawBuilding(g, b, t, bars) {
    const x0 = b.tx * T, y0 = b.ty * T, w = b.w * T, h = b.h * T;
    const tc = teamCols(b.team);
    if (!alive(b)) {
      rect(g, x0 + 2, y0 + 4, w - 4, h - 6, PAL.st3);
      for (let i = 0; i < 30; i++) px(g, x0 + 3 + ((i * 37) % (w - 6)), y0 + 5 + ((i * 53) % (h - 8)), i % 2 ? PAL.st1 : PAL.k);
      return;
    }
    // shadow
    for (let y = 0; y < 4; y++) for (let x = 0; x < w - 2; x++) if (((x + y) & 1) === 0 || y < 2) px(g, x0 + 4 + x, y0 + h - 1 + y, '#00000040');
    for (let y = 0; y < h - 4; y++) for (let x = 0; x < 3; x++) if (((x + y) & 1) === 0) px(g, x0 + w + x, y0 + 6 + y, '#00000040');
    const flash = t - b.hit < 0.07;
    switch (b.type) {
      case 'hq': {
        box(g, x0 + 1, y0 + 6, w - 2, h - 6, PAL.st2, PAL.st3);
        for (let x = x0 + 3; x < x0 + w - 4; x += 5) rect(g, x, y0 + 4, 3, 3, PAL.st2), rect(g, x, y0 + 3, 3, 1, PAL.k);
        for (let y = y0 + 10; y < y0 + h - 6; y += 4) for (let x = x0 + 3 + ((y / 4) & 1) * 3; x < x0 + w - 4; x += 6) rect(g, x, y, 4, 1, PAL.st1);
        box(g, x0 + 11, y0 + 12, w - 22, h - 20, tc.T, tc.t);
        rect(g, x0 + 12, y0 + 13, w - 24, 2, tc.L);
        rect(g, x0 + w / 2 - 3, y0 + h - 10, 6, 6, PAL.k);
        rect(g, x0 + w / 2 - 2, y0 + h - 9, 4, 5, PAL.woodD);
        const fx = x0 + w / 2, fy = y0 - 6;
        rect(g, fx, fy, 1, 18, PAL.k);
        const wave = ((t * 4) | 0) % 2;
        rect(g, fx + 1, fy + wave, 8, 5, tc.T);
        rect(g, fx + 1, fy + wave, 8, 1, tc.L);
        rect(g, fx + 9, fy + 1 - wave, 2, 4, tc.t);
        break;
      }
      case 'barracks': {
        box(g, x0 + 1, y0 + 4, w - 2, h - 4, PAL.st1, PAL.st3);
        rect(g, x0 + 2, y0 + 2, w - 4, 12, PAL.k);
        rect(g, x0 + 3, y0 + 3, w - 6, 10, tc.T);
        for (let x = x0 + 5; x < x0 + w - 4; x += 5) rect(g, x, y0 + 3, 1, 10, tc.t);
        rect(g, x0 + 3, y0 + 3, w - 6, 1, tc.L);
        rect(g, x0 + w / 2 - 5, y0 + h - 12, 10, 10, PAL.k);
        rect(g, x0 + w / 2 - 4, y0 + h - 11, 8, 9, PAL.woodD);
        rect(g, x0 + w / 2 - 4, y0 + h - 11, 8, 1, PAL.wood);
        for (const wx of [x0 + 6, x0 + w - 12]) { rect(g, wx, y0 + 17, 6, 5, PAL.k); rect(g, wx + 1, y0 + 18, 4, 3, '#ffd77a'); }
        break;
      }
      case 'collector': {
        box(g, x0 + 2, y0 + 8, w - 4, h - 9, PAL.st1, PAL.st3);
        // ore pile
        for (let i = 0; i < 7; i++) rect(g, x0 + 5 + i * 2, y0 + h - 8 - (i % 3), 3, 3, i % 2 ? PAL.gold : PAL.goldD);
        // derrick
        line(g, x0 + 10, y0 + h - 6, x0 + w / 2, y0 + 2, PAL.k);
        line(g, x0 + w - 10, y0 + h - 6, x0 + w / 2, y0 + 2, PAL.k);
        line(g, x0 + 11, y0 + h - 6, x0 + w / 2 + 1, y0 + 2, PAL.wood);
        // wheel
        const cx = x0 + w / 2, cy = y0 + 9;
        circle(g, cx, cy, 5, PAL.k);
        circle(g, cx, cy, 4, tc.T);
        const a = t * 4 + b.st;
        for (let i = 0; i < 3; i++) line(g, cx, cy, cx + Math.round(Math.cos(a + i * 2.09) * 4), cy + Math.round(Math.sin(a + i * 2.09) * 4), tc.L);
        px(g, cx, cy, PAL.gold);
        rect(g, x0 + 3, y0 + h - 3, w - 6, 2, tc.t);
        break;
      }
      case 'tower': {
        box(g, x0 + 3, y0 + 10, w - 6, h - 10, PAL.st2, PAL.st3);
        for (let y = y0 + 14; y < y0 + h - 4; y += 4) for (let x = x0 + 5 + ((y / 4) & 1) * 2; x < x0 + w - 5; x += 5) rect(g, x, y, 3, 1, PAL.st1);
        const cx = x0 + w / 2, cy = y0 + 9;
        disc(g, cx, cy, 8, PAL.k);
        disc(g, cx, cy, 7, tc.t);
        disc(g, cx, cy - 1, 6, tc.T);
        rect(g, cx - 3, cy - 5, 4, 1, tc.L);
        const recoil = t - b.flash < 0.12 ? -2 : 0;
        const ex = cx + Math.round(Math.cos(b.turret) * (11 + recoil)), ey = cy + Math.round(Math.sin(b.turret) * (11 + recoil));
        line(g, cx + 1, cy + 1, ex + 1, ey + 1, PAL.k);
        line(g, cx, cy, ex, ey, PAL.k);
        line(g, cx, cy - 1, ex, ey - 1, '#3d424d');
        if (recoil) { disc(g, ex + Math.cos(b.turret) * 2, ey + Math.sin(b.turret) * 2, 2, '#c9f1ff'); }
        break;
      }
      case 'medic': {
        // tent
        rect(g, x0 + 3, y0 + 8, w - 6, h - 10, PAL.k);
        rect(g, x0 + 4, y0 + 9, w - 8, h - 12, PAL.white);
        rect(g, x0 + 4, y0 + h - 8, w - 8, 5, '#c9c4b8');
        for (let i = 0; i < 6; i++) rect(g, x0 + 4 + i, y0 + 9 - i, w - 8 - i * 2, 1, i ? PAL.white : PAL.k);
        rect(g, x0 + w / 2 - 5, y0 + 13, 10, 3, tc.T);
        rect(g, x0 + w / 2 - 1.5, y0 + 9.5, 3, 10, tc.T);
        rect(g, x0 + w / 2 - 3, y0 + h - 8, 6, 5, PAL.k);
        const p = ((t * 0.6 + b.st) % 1);
        circle(g, x0 + w / 2, y0 + h / 2, 10 + p * 50, PAL.heal, p > 0.5 ? 3 : 0);
        break;
      }
    }
    if (flash) { g.globalAlpha = 0.5; rect(g, x0 + 2, y0 + 4, w - 4, h - 5, '#ffffff'); g.globalAlpha = 1; }
    if (bars && b.hp < b.max) hpBar(g, x0 + w / 2, y0 - 2, w - 10, b.hp / b.max);
  }
  function hpBar(g, cx, y, w, f) {
    w = Math.round(w);
    const x = Math.round(cx - w / 2);
    rect(g, x - 1, y - 1, w + 2, 4, PAL.k);
    rect(g, x, y, Math.max(1, Math.round(w * f)), 2, f > 0.5 ? '#5ee07a' : f > 0.25 ? '#ffcf4a' : '#ff5a4a');
  }

  function drawUnit(g, S, u, t, bars) {
    const { anim, fi, sp } = frameOf(u, t);
    const x = Math.round(u.x * T), y = Math.round(u.y * T);
    const flip = Math.cos(u.face) < -0.05;
    const white = alive(u) && t - u.hit < 0.06;
    const c = spriteCanvas(u.type, anim, fi, u.team, white);
    if (alive(u)) {
      // shadow
      const r = sp.size[0] === 20 ? 6 : 5;
      for (let yy = -1; yy <= 1; yy++) for (let xx = -r; xx <= r; xx++) if (xx * xx / (r * r) + yy * yy / 2.5 <= 1) px(g, x + xx, y + yy + 1, '#00000055');
      if (u.buff > t && ((t * 8) | 0) % 2) for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283 + t * 2; px(g, x + Math.round(Math.cos(a) * (r + 3)), y + 1 + Math.round(Math.sin(a) * 3), PAL.gold); }
      if (STATS[u.type].hero) { const a = t * 3; px(g, x + Math.round(Math.cos(a) * (r + 1)), y + 1 + Math.round(Math.sin(a) * 2.5), PAL.gold); px(g, x + Math.round(Math.cos(a + 3.14) * (r + 1)), y + 1 + Math.round(Math.sin(a + 3.14) * 2.5), PAL.gold); }
    }
    const ax = sp.anchor[0], ay = sp.anchor[1] + 2;
    g.save();
    if (flip) { g.translate(x + 1, 0); g.scale(-1, 1); g.drawImage(c, -ax, y - ay); }
    else g.drawImage(c, x - ax, y - ay);
    g.restore();
    if (!alive(u)) return;
    const top = y - ay - 1;
    if (STATS[u.type].hero) { rect(g, x + 5, top - 3, 6, 7, PAL.k); digits(g, String(u.level), x + 7, top - 2, PAL.gold, null); }
    if (bars && u.hp < u.max) hpBar(g, x, top - 4, sp.size[0] === 20 ? 14 : 10, u.hp / u.max);
  }

  function drawFx(g, f, t) {
    const a = (t - f.t0) / f.life;
    if (a < 0) return;
    const X = (v) => Math.round(v * T);
    const tm = f.team !== undefined ? PIXDATA.teams[f.team] : null;
    switch (f.k) {
      case 'tracer': line(g, X(f.x0), X(f.y0) - 6, X(f.x1), X(f.y1) - 6, a < 0.5 ? (f.hero ? PAL.gold : '#fff6b0') : '#ffcf4a', a < 0.5 ? 0 : 2); break;
      case 'bolt': line(g, X(f.x0), X(f.y0), X(f.x1), X(f.y1) - 6, '#c9f1ff'); line(g, X(f.x0) + 1, X(f.y0), X(f.x1) + 1, X(f.y1) - 6, a < 0.5 ? '#ffffff' : '#7fd6ff', 2); break;
      case 'shell': {
        if (f.done) break;
        const k = Math.min(1, a);
        const x = f.x0 + (f.x1 - f.x0) * k, y = f.y0 + (f.y1 - f.y0) * k;
        px(g, X(x), X(y), '#00000055');
        const z = Math.round(Math.sin(k * Math.PI) * 18);
        rect(g, X(x) - 1, X(y) - 8 - z, 3, 3, PAL.k); px(g, X(x), X(y) - 7 - z, '#ffb347');
        break;
      }
      case 'boom': {
        const R = f.r * T * (0.35 + 0.65 * Math.sqrt(a));
        const step = Math.min(5, (a * 6) | 0);
        disc(g, X(f.x), X(f.y) - 4, R, PAL.boom[Math.min(5, step + 1)], step > 3);
        disc(g, X(f.x), X(f.y) - 4, R * 0.7, PAL.boom[step], false);
        if (step < 3) disc(g, X(f.x), X(f.y) - 4, R * 0.35, PAL.boom[0]);
        break;
      }
      case 'shock': circle(g, X(f.x), X(f.y), f.r * T * a, a < 0.5 ? '#fff6dc' : '#c8b07a', a < 0.5 ? 0 : 2); break;
      case 'warn': {
        const r = f.r * T;
        circle(g, X(f.x), X(f.y), r, ((t * 6) | 0) % 2 ? '#ff3b2f' : '#ffffff', 3);
        const k = Math.min(1, a);
        for (let i = 0; i < 48 * k; i++) { const an = -Math.PI / 2 + i / 48 * 6.283; line(g, X(f.x), X(f.y), X(f.x) + Math.cos(an) * (r - 2), X(f.y) + Math.sin(an) * (r - 2), '#ff3b2f', 4); }
        line(g, X(f.x) - 5, X(f.y), X(f.x) + 5, X(f.y), '#ffffff'); line(g, X(f.x), X(f.y) - 5, X(f.x), X(f.y) + 5, '#ffffff');
        break;
      }
      case 'rally': circle(g, X(f.x), X(f.y), f.r * T * Math.sqrt(a), PAL.gold, a > 0.6 ? 2 : 0); circle(g, X(f.x), X(f.y), f.r * T * Math.sqrt(a) - 2, PAL.goldD, 3); break;
      case 'heal': {
        const x = X(f.x), y = X(f.y) - 8 - Math.round(a * 10);
        rect(g, x - 1, y, 3, 1, PAL.heal); rect(g, x, y - 1, 1, 3, PAL.heal);
        break;
      }
      case 'slash': {
        for (let i = 0; i < 6; i++) { const an = f.a - 2 + a + i * 0.3; px(g, X(f.x) + Math.round(Math.cos(an) * 8), X(f.y) - 6 + Math.round(Math.sin(an) * 8), i < 3 ? '#ffffff' : '#c9d3df'); }
        break;
      }
      case 'trail': if (((t * 30) | 0) % 2) disc(g, X(f.x), X(f.y) - 6, 5 * (1 - a), tm.L, true); break;
      case 'impact': for (let i = 0; i < 8; i++) { const an = i * 0.785; px(g, X(f.x) + Math.round(Math.cos(an) * (6 + a * 10)), X(f.y) - 6 + Math.round(Math.sin(an) * (6 + a * 10)), tm.L); } break;
      case 'debris': px(g, X(f.x), X(f.y) - Math.round(f.z * 6), f.c < 0.5 ? PAL.k : '#7d705c'); break;
      case 'smoke': disc(g, X(f.x), X(f.y) - 6 - Math.round(a * 14), f.s * T * (0.5 + a * 0.6), a < 0.5 ? PAL.smoke : PAL.smoke2, true); break;
    }
  }

  function fog(g, S) {
    // Dithered fog: explored-but-unseen gets a checkerboard, never-seen is solid with a ragged edge.
    g.fillStyle = PAL.fogA;
    for (let ty = 0; ty < H; ty++)
      for (let tx = 0; tx < W; tx++) {
        const v = S.vis[ty * W + tx];
        if (v === 2) continue;
        const x0 = tx * T, y0 = ty * T;
        if (v === 0) { g.fillRect(x0, y0, T, T); continue; }
        for (let y = 0; y < T; y++) for (let x = (y & 1); x < T; x += 2) g.fillRect(x0 + x, y0 + y, 1, 1);
      }
  }

  function draw(canvas, S, r, opt, near) {
    if (!buf) {
      buf = document.createElement('canvas'); buf.width = BW; buf.height = BH;
      bctx = buf.getContext('2d');
      ground = buildGround();
    }
    const g = bctx, t = S.t;
    g.imageSmoothingEnabled = false;
    g.drawImage(ground, 0, 0);
    for (const d of S.decals) {
      if (d.k === 'scorch') { disc(g, d.x * T, d.y * T, d.r * T, '#3a2f24', true); disc(g, d.x * T, d.y * T, d.r * T * 0.6, '#2c241c', false); }
    }
    for (const p of MAP.points) {
      const col = p.owner < 0 ? '#8a8578' : PIXDATA.teams[p.owner].T;
      circle(g, p.x * T, p.y * T, 7 * T, col, 4);
      circle(g, p.x * T, p.y * T, 2.5 * T, PAL.k);
      circle(g, p.x * T, p.y * T, 2.5 * T - 1, col);
      for (let i = 0; i < 4; i++) rect(g, p.x * T - 3 + i, p.y * T - i, 7 - i * 2, 1, col), rect(g, p.x * T - 3 + i, p.y * T + i, 7 - i * 2, 1, col);
    }
    for (const b of S.buildings) if (b.team === 0 || S.vis[(b.y | 0) * W + (b.x | 0)]) drawBuilding(g, b, t, opt.bars);
    const us = [...S.units].sort((a, b) => (alive(a) - alive(b)) || a.y - b.y);
    for (const u of us) if (!opt.fog || seen(S, u) || (!alive(u) && S.vis[(u.y | 0) * W + (u.x | 0)])) drawUnit(g, S, u, t, opt.bars);
    for (const f of S.fx) drawFx(g, f, t);
    if (opt.fog) fog(g, S);
    for (const f of S.floaters) {
      const a = (t - f.t0) / f.life;
      const x = Math.round(f.x * T), y = Math.round(f.y * T - a * 10);
      if (/^[+0-9]+$/.test(f.text)) digits(g, f.text, x - 4, y, PAL.gold);
    }
    // blit with an integer scale
    const d = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.round(r.width * d), ch = Math.round(r.height * d);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const out = canvas.getContext('2d');
    out.imageSmoothingEnabled = false;
    out.fillStyle = '#0e1014'; out.fillRect(0, 0, cw, ch);
    let k, cx, cy;
    if (near) { k = Math.max(1, Math.round(cw / (27 * T))); cx = 22 * T; cy = 14 * T; }
    else { k = Math.min(cw / BW, ch / BH); cx = BW / 2; cy = BH / 2; }
    const vw = cw / k, vh = ch / k;
    let sx = Math.round(cx - vw / 2), sy = Math.round(cy - vh / 2);
    sx = Math.max(Math.min(sx, BW - vw), Math.min(0, (BW - vw) / 2));
    sy = Math.max(Math.min(sy, BH - vh), Math.min(0, (BH - vh) / 2));
    let shx = 0, shy = 0;
    if (S.shake && t - S.shake < 0.35) { shx = Math.round(Math.sin(t * 90) * 2); shy = Math.round(Math.cos(t * 70) * 2); }
    out.drawImage(buf, sx + shx, sy + shy, vw, vh, 0, 0, cw, ch);
    // skill names: text on top, in a pixel-styled font
    for (const f of S.floaters) {
      if (/^[+0-9]+$/.test(f.text)) continue;
      const a = (t - f.t0) / f.life;
      const x = (f.x * T - sx) * k, y = (f.y * T - a * 10 - sy) * k;
      out.font = `${Math.round(8 * k)}px "DotGothic16", "Noto Sans TC", monospace`;
      out.textAlign = 'center'; out.textBaseline = 'middle';
      out.fillStyle = PAL.k; out.fillText(f.text, x + k, y + k);
      out.fillStyle = f.c === 'red' ? '#ffb3a8' : '#bfe0ff'; out.fillText(f.text, x, y);
    }
    if (S.fade > 0) { out.fillStyle = `rgba(14,16,20,${S.fade})`; out.fillRect(0, 0, cw, ch); }
  }
  function invalidate() { sprCache.clear(); }
  return { draw, invalidate, spriteCanvas, PAL };
})();
