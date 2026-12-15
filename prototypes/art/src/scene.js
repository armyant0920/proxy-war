// Shared scripted skirmish: every renderer draws this same state.
// World units are tiles. Blue (0) holds a captured point; red (1) attacks it.
const W = 48, H = 28, DT = 1 / 60, LOOP = 26;
const TEAM = ['blue', 'red'];
const STATS = {
  rifleman: { hp: 100, dmg: 10, range: 5, cd: 1, speed: 2.5, r: 0.3, sight: 7 },
  assault: { hp: 140, dmg: 18, range: 0.5, cd: 0.8, speed: 3.5, r: 0.32, sight: 6 },
  heavy: { hp: 280, dmg: 32, range: 6.5, cd: 2, speed: 1.8, r: 0.45, sight: 8 },
  commander: { hp: 450, dmg: 18, range: 6, cd: 1, speed: 2.6, r: 0.45, sight: 9, hero: true },
  vanguard: { hp: 650, dmg: 30, range: 0.6, cd: 0.9, speed: 3.2, r: 0.45, sight: 7, hero: true },
};
const BSTATS = {
  hq: { hp: 2500, w: 3, h: 3, sight: 9 },
  barracks: { hp: 900, w: 3, h: 2, sight: 6 },
  collector: { hp: 400, w: 2, h: 2, sight: 5 },
  tower: { hp: 1200, w: 2, h: 2, sight: 8, dmg: 20, range: 6.5, cd: 1 },
  medic: { hp: 900, w: 2, h: 2, sight: 5 },
};
const NAMES = { rifleman: '步槍兵', assault: '突擊兵', heavy: '重裝兵', commander: '指揮官', vanguard: '先鋒', hq: '主堡', barracks: '兵營', collector: '採集點', tower: '防禦塔', medic: '醫療站' };
const DMG_SCALE = 0.7;

function mulberry(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Static map: rocks (blocked tiles), decorative noise, points.
const MAP = (() => {
  const rnd = mulberry(77);
  const rock = new Uint8Array(W * H);
  const blobs = [[27, 10, 2.2], [25.5, 21.5, 2.4], [8, 5, 2], [34, 8.5, 1.8], [33.5, 21, 1.6], [12, 24.5, 1.6], [40, 2.5, 1.7], [21, 3, 1.4]];
  for (const [cx, cy, r] of blobs)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = Math.hypot(x + 0.5 - cx, (y + 0.5 - cy) * 1.15);
      if (d < r + (rnd() - 0.5) * 0.9) rock[y * W + x] = 1;
    }
  const noise = new Float32Array(W * H).map(() => rnd());
  const points = [
    { x: 17.5, y: 14.5, owner: 0 },
    { x: 31.5, y: 15.5, owner: -1 },
    { x: 41.5, y: 21.5, owner: 1 },
  ];
  return { rock, noise, points, blobs };
})();

function makeScene() {
  const rnd = mulberry(20261216);
  let id = 1;
  const units = [], buildings = [], fx = [], decals = [], floaters = [];
  const unit = (team, type, x, y, face) => {
    const s = STATS[type];
    const u = { id: id++, team, type, x, y, hx: x, hy: y, hp: s.hp, max: s.hp, face: face ?? (team ? Math.PI : 0), state: 'idle', st: rnd() * 3, cd: rnd() * s.cd, target: null, dead: 0, hit: -9, buff: 0, dash: null, level: s.hero ? 3 : 0, flash: 0, walk: rnd() * 6 };
    units.push(u);
    return u;
  };
  const building = (team, type, tx, ty) => {
    const s = BSTATS[type];
    const b = { id: id++, team, type, tx, ty, w: s.w, h: s.h, x: tx + s.w / 2, y: ty + s.h / 2, hp: s.hp, max: s.hp, turret: Math.PI, cd: 0, st: rnd() * 5, hit: -9, flash: 0 };
    buildings.push(b);
    return b;
  };
  building(0, 'hq', 0, 13);
  building(0, 'barracks', 5, 19);
  building(0, 'collector', 15, 10);
  building(0, 'tower', 19, 15);
  building(0, 'medic', 13, 16);
  building(1, 'barracks', 42, 5);
  building(1, 'collector', 40, 22);
  building(1, 'hq', 45, 12);

  unit(0, 'rifleman', 20.2, 12.4);
  unit(0, 'rifleman', 21.4, 14.2);
  unit(0, 'rifleman', 19.2, 18.2);
  unit(0, 'rifleman', 18.6, 10.8);
  unit(0, 'rifleman', 16.6, 16.8);
  unit(0, 'heavy', 17.4, 13.2);
  const cmd = unit(0, 'commander', 15.6, 14.6);
  const reds = [
    ['rifleman', 43.5, 12.6], ['rifleman', 44.2, 14], ['rifleman', 43.6, 15.6], ['rifleman', 44.8, 17],
    ['assault', 42.4, 13.4], ['assault', 42.2, 16.2], ['heavy', 45.6, 15.2], ['vanguard', 42.8, 14.8],
  ];
  const red = reds.map(([t, x, y]) => unit(1, t, x, y));
  const van = red[7];
  van.hp = van.max = 420; // scene tuning: the demo should end with the wave broken
  const S = { t: 0, rnd, units, buildings, fx, decals, floaters, cmd, van, events: {}, income: 0, fade: 1 };
  vision(S);
  return S;
}

const alive = (e) => e.hp > 0;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const edge = (a, b) => b.w ? Math.max(0, Math.hypot(Math.max(Math.abs(a.x - b.x) - b.w / 2, 0), Math.max(Math.abs(a.y - b.y) - b.h / 2, 0))) : dist(a, b) - STATS[b.type].r;
const blocked = (x, y) => x < 0 || y < 0 || x >= W || y >= H || MAP.rock[(y | 0) * W + (x | 0)];

function damage(S, target, amount, from) {
  if (!alive(target)) return;
  amount *= DMG_SCALE;
  if (from && from.buff > S.t) amount *= 1.3;
  target.hp -= amount;
  target.hit = S.t;
  if (target.hp <= 0) {
    target.hp = 0;
    target.dead = S.t;
    target.state = 'dead';
    if (target.w) {
      S.fx.push({ k: 'boom', x: target.x, y: target.y, r: 2.2, t0: S.t, life: 1.2 });
      for (let i = 0; i < 14; i++) S.fx.push(debris(S, target.x, target.y, 2.4));
    } else {
      for (let i = 0; i < 5; i++) S.fx.push(debris(S, target.x, target.y, 1));
      S.decals.push({ k: 'blood', x: target.x, y: target.y, team: target.team, r: 0.5 + S.rnd() * 0.2, a: S.rnd() * 6.28 });
    }
  }
}
function debris(S, x, y, power) {
  const a = S.rnd() * 6.28, v = (1 + S.rnd() * 2) * power;
  return { k: 'debris', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, z: 0, vz: 2 + S.rnd() * 3 * power, t0: S.t, life: 0.9 + S.rnd() * 0.5, c: S.rnd() };
}

function vision(S) {
  // Blue's view: 2 visible, 1 explored, 0 never seen.
  if (!S.vis) {
    S.vis = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < 30; x++) S.vis[y * W + x] = 1;
  }
  const v = S.vis;
  for (let i = 0; i < v.length; i++) if (v[i] === 2) v[i] = 1;
  const eyes = [...S.units.filter((u) => u.team === 0 && alive(u)).map((u) => [u.x, u.y, STATS[u.type].sight]), ...S.buildings.filter((b) => b.team === 0 && alive(b)).map((b) => [b.x, b.y, BSTATS[b.type].sight])];
  for (const [ex, ey, r] of eyes)
    for (let y = Math.max(0, ey - r | 0); y <= Math.min(H - 1, ey + r); y++)
      for (let x = Math.max(0, ex - r | 0); x <= Math.min(W - 1, ex + r); x++)
        if ((x + 0.5 - ex) ** 2 + (y + 0.5 - ey) ** 2 <= r * r) v[y * W + x] = 2;
}
const seen = (S, e) => e.team === 0 || S.vis[(e.y | 0) * W + (e.x | 0)] === 2;

function nearestEnemy(S, u, reach) {
  // Focus fire: the weakest enemy already in range, else the nearest one.
  const r = STATS[u.type].range;
  let weak = null;
  for (const e of S.units) if (e.team !== u.team && alive(e) && edge(u, e) <= r && (!weak || e.hp < weak.hp)) weak = e;
  if (weak) return weak;
  let best = null, bd = reach;
  for (const e of S.units) if (e.team !== u.team && alive(e)) { const d = edge(u, e); if (d < bd) { bd = d; best = e; } }
  for (const b of S.buildings) if (b.team !== u.team && alive(b)) { const d = edge(u, b) + 1.5; if (d < bd) { bd = d; best = b; } }
  return best;
}

function moveToward(S, u, tx, ty, speed) {
  const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
  if (d < 0.05) return false;
  let mx = dx / d, my = dy / d;
  // Steer around rocks: try rotating the heading.
  for (const a of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
    const c = Math.cos(a), s = Math.sin(a);
    const nx = mx * c - my * s, ny = mx * s + my * c;
    if (!blocked(u.x + nx * 0.7, u.y + ny * 0.7)) { mx = nx; my = ny; break; }
  }
  const step = Math.min(d, speed * DT);
  u.x += mx * step; u.y += my * step;
  u.face = turn(u.face, Math.atan2(my, mx), 10 * DT);
  u.walk += step * 2.2;
  return true;
}
function turn(a, b, max) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + Math.max(-max, Math.min(max, d));
}

function fire(S, u, tgt) {
  const s = STATS[u.type];
  u.flash = S.t;
  const mx = u.x + Math.cos(u.face) * (s.r + 0.25), my = u.y + Math.sin(u.face) * (s.r + 0.25);
  if (u.type === 'heavy') S.fx.push({ k: 'shell', x0: mx, y0: my, x1: tgt.x, y1: tgt.y, t0: S.t, life: 0.45, tgt, dmg: s.dmg, from: u, team: u.team });
  else if (u.type === 'assault' || u.type === 'vanguard') {
    S.fx.push({ k: 'slash', x: tgt.x, y: tgt.y, a: u.face, t0: S.t, life: 0.25, team: u.team });
    damage(S, tgt, s.dmg, u);
  } else {
    const jx = (S.rnd() - 0.5) * 0.4, jy = (S.rnd() - 0.5) * 0.4;
    S.fx.push({ k: 'tracer', x0: mx, y0: my, x1: tgt.x + jx, y1: tgt.y + jy, t0: S.t, life: 0.12, team: u.team, hero: !!s.hero });
    damage(S, tgt, s.dmg, u);
  }
}

function stepUnit(S, u) {
  const s = STATS[u.type];
  if (!alive(u)) return;
  u.st += DT;
  if (u.dash) {
    const tg = u.dash;
    if (!alive(tg)) { u.dash = null; return; }
    S.fx.push({ k: 'trail', x: u.x, y: u.y, t0: S.t, life: 0.35, team: u.team });
    if (edge(u, tg) < s.r + 0.25) {
      damage(S, tg, 60 / DMG_SCALE * 0.8, u);
      S.fx.push({ k: 'impact', x: tg.x, y: tg.y, t0: S.t, life: 0.5, team: u.team });
      tg.x += Math.cos(u.face) * 0.6; tg.y += Math.sin(u.face) * 0.6;
      u.dash = null;
    } else moveToward(S, u, tg.x, tg.y, s.speed * 4);
    u.state = 'move';
    return;
  }
  u.cd -= DT;
  const sight = s.sight;
  const tgt = nearestEnemy(S, u, sight);
  if (tgt) {
    const d = edge(u, tgt);
    const reach = tgt.w ? s.range + 0.2 : s.range;
    const leash = u.team === 0 ? Math.hypot(u.x - u.hx, u.y - u.hy) > 5 : false;
    if (d > reach && !leash) {
      moveToward(S, u, tgt.x, tgt.y, s.speed);
      u.state = 'move';
    } else if (d <= reach) {
      u.face = turn(u.face, Math.atan2(tgt.y - u.y, tgt.x - u.x), 12 * DT);
      u.state = 'attack';
      if (u.cd <= 0) { u.cd = s.cd; fire(S, u, tgt); }
    } else u.state = 'idle';
  } else if (u.team === 1) {
    const p = u.x > 24 ? { x: 22, y: 14.5 + (u.id % 3 - 1) * 1.6 } : { x: 18, y: 14.5 };
    u.state = moveToward(S, u, p.x, p.y, Math.min(s.speed, 2.2)) ? 'move' : 'idle';
  } else {
    u.state = moveToward(S, u, u.hx, u.hy, s.speed) ? 'move' : 'idle';
  }
}

function separate(S) {
  const L = S.units.filter(alive);
  for (let i = 0; i < L.length; i++)
    for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j];
      const min = STATS[a.type].r + STATS[b.type].r + 0.08;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d > 0 && d < min) {
        const push = (min - d) / 2;
        a.x -= dx / d * push; a.y -= dy / d * push;
        b.x += dx / d * push; b.y += dy / d * push;
      }
    }
}

function stepBuilding(S, b) {
  if (!alive(b)) return;
  b.st += DT;
  if (b.type === 'tower') {
    b.cd -= DT;
    const s = BSTATS.tower;
    let best = null;
    for (const u of S.units) if (u.team !== b.team && alive(u) && dist(b, u) - 0.5 < s.range && (!best || u.hp < best.hp)) best = u;
    if (best) {
      b.turret = turn(b.turret, Math.atan2(best.y - b.y, best.x - b.x), 6 * DT);
      if (b.cd <= 0) {
        b.cd = s.cd;
        b.flash = S.t;
        S.fx.push({ k: 'bolt', x0: b.x + Math.cos(b.turret) * 0.9, y0: b.y - 0.5 + Math.sin(b.turret) * 0.9, x1: best.x, y1: best.y, t0: S.t, life: 0.16, team: b.team });
        damage(S, best, best.type === 'heavy' ? s.dmg * 0.4 : s.dmg, null);
      }
    } else b.turret = turn(b.turret, Math.PI + Math.sin(S.t * 0.6) * 0.8, 1.5 * DT);
  }
  if (b.type === 'medic') {
    for (const u of S.units) if (u.team === b.team && alive(u) && u.hp < u.max && dist(u, b) < 4.5 && S.t - u.hit > 3) {
      u.hp = Math.min(u.max, u.hp + 8 * DT);
      if (S.rnd() < 0.08) S.fx.push({ k: 'heal', x: u.x + (S.rnd() - 0.5) * 0.5, y: u.y + (S.rnd() - 0.5) * 0.3, t0: S.t, life: 0.9 });
    }
  }
  if (b.type === 'collector' && b.team === 0) {
    if ((b.st % 2.5) < DT) S.floaters.push({ text: '+4', x: b.x, y: b.y - 1.2, t0: S.t, life: 1.4, c: 'gold' });
  }
}

function scripted(S) {
  const E = S.events;
  const cmd = S.cmd, van = S.van;
  if (!E.rally && S.t > 5.5 && alive(cmd)) {
    E.rally = true;
    S.fx.push({ k: 'rally', x: cmd.x, y: cmd.y, r: 6, t0: S.t, life: 1.1 });
    for (const u of S.units) if (u.team === 0 && alive(u) && dist(u, cmd) < 6) u.buff = S.t + 6;
    S.floaters.push({ text: '集結號令', x: cmd.x, y: cmd.y - 1.3, t0: S.t, life: 1.6, c: 'blue' });
  }
  if (!E.warn && S.t > 8.4) {
    const reds = S.units.filter((u) => u.team === 1 && alive(u));
    if (reds.length) {
      let cx = 0, cy = 0;
      for (const u of reds) { cx += u.x; cy += u.y; }
      cx /= reds.length; cy /= reds.length;
      E.warn = { x: cx, y: cy };
      S.fx.push({ k: 'warn', x: cx, y: cy, r: 2.5, t0: S.t, life: 1.5 });
      if (alive(cmd)) S.floaters.push({ text: '砲擊', x: cmd.x, y: cmd.y - 1.3, t0: S.t, life: 1.4, c: 'blue' });
    }
  }
  if (E.warn && !E.boom && S.t > 9.9) {
    E.boom = true;
    const { x, y } = E.warn;
    S.fx.push({ k: 'boom', x, y, r: 2.5, t0: S.t, life: 1.4, big: true });
    S.fx.push({ k: 'shock', x, y, r: 4.5, t0: S.t, life: 0.7 });
    for (let i = 0; i < 26; i++) S.fx.push(debris(S, x, y, 2));
    for (let i = 0; i < 8; i++) S.fx.push({ k: 'smoke', x: x + (S.rnd() - 0.5) * 2.5, y: y + (S.rnd() - 0.5) * 2.5, t0: S.t + S.rnd() * 0.3, life: 2.5 + S.rnd(), s: 0.6 + S.rnd() * 0.6 });
    S.decals.push({ k: 'scorch', x, y, r: 2.4, a: 0 });
    for (const u of S.units) if (alive(u) && dist(u, { x, y }) < 2.5 + STATS[u.type].r) damage(S, u, 120 / DMG_SCALE, null);
    S.shake = S.t;
  }
  if (!E.dash && S.t > 7.2 && alive(van)) {
    const targets = S.units.filter((u) => u.team === 0 && alive(u) && dist(u, van) < 7 && dist(u, van) > 2.5);
    if (targets.length) {
      E.dash = true;
      van.dash = targets.find((u) => u.type === 'heavy') ?? targets[0];
      S.floaters.push({ text: '衝鋒', x: van.x, y: van.y - 1.3, t0: S.t, life: 1.2, c: 'red' });
    }
  }
}

function stepScene(S) {
  S.t += DT;
  scripted(S);
  for (const u of S.units) stepUnit(S, u);
  separate(S);
  for (const b of S.buildings) stepBuilding(S, b);
  for (const f of S.fx) {
    if (f.k === 'shell' && !f.done && S.t - f.t0 >= f.life) {
      f.done = true;
      S.fx.push({ k: 'boom', x: f.x1, y: f.y1, r: 0.7, t0: S.t, life: 0.5 });
      if (alive(f.tgt)) damage(S, f.tgt, f.dmg, f.from);
    }
    if (f.k === 'debris') {
      const a = S.t - f.t0;
      f.x += f.vx * DT; f.y += f.vy * DT;
      f.z = Math.max(0, f.vz * a - 9 * a * a);
      if (f.z === 0 && a > 0.1) { f.vx *= 0.8; f.vy *= 0.8; }
    }
  }
  S.fx = S.fx.filter((f) => S.t - f.t0 < f.life || (f.k === 'smoke' && S.t < f.t0));
  S.floaters = S.floaters.filter((f) => S.t - f.t0 < f.life);
  vision(S);
  S.fade = S.t > LOOP - 1 ? (S.t - (LOOP - 1)) : S.t < 0.6 ? 1 - S.t / 0.6 : 0;
}

/** Shared camera: world → canvas pixels, fitting the whole map. */
function camera(cw, ch, pad = 0) {
  const s = Math.min((cw - pad * 2) / W, (ch - pad * 2) / H);
  return { s, ox: (cw - W * s) / 2, oy: (ch - H * s) / 2 };
}
