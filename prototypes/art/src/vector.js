// Direction A: vector / geometric. Everything is drawn from shapes in code;
// a unit's look is a handful of numbers (shape, size, accent), no image files.
const VEC = (() => {
  const C = {
    ground: '#cdbd93', ground2: '#c2b186', ground3: '#d7c9a2', rock: '#857b69', rockTop: '#a39985', rockDark: '#5f574b',
    team: [{ main: '#2f7cf6', dark: '#174a9e', light: '#8cc0ff' }, { main: '#ef4836', dark: '#99231a', light: '#ffa294' }],
    neutral: '#8a8578', gold: '#ffc83d', heal: '#4fe08a', ink: '#1c1a17',
  };
  let cache = null;

  // Look data: what the code needs to draw each unit type.
  const LOOK = {
    rifleman: { shape: 'circle', size: 1, gun: 0.55, gunW: 0.09 },
    assault: { shape: 'chevron', size: 1.1, blade: true },
    heavy: { shape: 'hex', size: 1.25, gun: 0.75, gunW: 0.18, pack: true },
    commander: { shape: 'circle', size: 1.25, gun: 0.55, gunW: 0.1, hero: 'star' },
    vanguard: { shape: 'shield', size: 1.3, blade: true, hero: 'shield' },
  };

  function poly(ctx, pts) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }
  function rockShape(cx, cy, r, seed) {
    const rnd = mulberry(seed);
    const n = 9, pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.3;
      const rr = r * (0.78 + rnd() * 0.32);
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.86]);
    }
    return pts;
  }

  function staticLayer(cw, ch, view) {
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d');
    const { s, ox, oy } = view;
    const X = (x) => ox + x * s, Y = (y) => oy + y * s;
    g.fillStyle = C.ground;
    g.fillRect(0, 0, cw, ch);
    // Soft ground variation: large low-contrast patches.
    const rnd = mulberry(5);
    for (let i = 0; i < 70; i++) {
      const x = rnd() * W, y = rnd() * H, r = 1.5 + rnd() * 4;
      g.fillStyle = rnd() < 0.5 ? C.ground2 : C.ground3;
      g.globalAlpha = 0.35;
      g.beginPath();
      g.ellipse(X(x), Y(y), r * s, r * s * 0.7, rnd() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    // Tiny tufts and pebbles for scale.
    for (let i = 0; i < 260; i++) {
      const x = rnd() * W, y = rnd() * H;
      if (blocked(x, y)) continue;
      g.fillStyle = rnd() < 0.6 ? '#b3a37a' : '#a6a06b';
      g.fillRect(X(x), Y(y), Math.max(1, s * 0.12), Math.max(1, s * 0.06));
    }
    // Rocks: shadow, body, lit top, edge.
    MAP.blobs.forEach(([cx, cy, r], i) => {
      const body = rockShape(cx, cy, r, 100 + i);
      const sh = body.map(([x, y]) => [X(x + 0.35), Y(y + 0.45)]);
      g.fillStyle = 'rgba(40,30,15,0.28)';
      poly(g, sh); g.fill();
      g.fillStyle = C.rockDark;
      poly(g, body.map(([x, y]) => [X(x), Y(y + 0.25)])); g.fill();
      g.fillStyle = C.rock;
      poly(g, body.map(([x, y]) => [X(x), Y(y)])); g.fill();
      const top = rockShape(cx - r * 0.12, cy - r * 0.18, r * 0.62, 200 + i);
      g.fillStyle = C.rockTop;
      poly(g, top.map(([x, y]) => [X(x), Y(y)])); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.25)';
      g.lineWidth = Math.max(1, s * 0.05);
      poly(g, top.map(([x, y]) => [X(x), Y(y)])); g.stroke();
      // a couple of loose stones
      for (let k = 0; k < 3; k++) {
        const a = k * 2.1 + i, d = r + 0.6;
        const st = rockShape(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8, 0.28, 300 + i * 5 + k);
        g.fillStyle = C.rockDark; poly(g, st.map(([x, y]) => [X(x + 0.05), Y(y + 0.08)])); g.fill();
        g.fillStyle = C.rock; poly(g, st.map(([x, y]) => [X(x), Y(y)])); g.fill();
      }
    });
    return cv;
  }

  function hpBar(ctx, x, y, w, frac, team) {
    const h = Math.max(3, w * 0.12);
    ctx.fillStyle = 'rgba(20,18,15,0.75)';
    ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = frac > 0.5 ? '#5ee07a' : frac > 0.25 ? '#ffc83d' : '#ff5a4a';
    ctx.fillRect(x - w / 2, y, w * frac, h);
    if (team !== undefined) { ctx.fillStyle = C.team[team].main; ctx.fillRect(x - w / 2 - 1, y - 1, 2, h + 2); }
  }

  function drawPoint(ctx, p, X, Y, s, t) {
    const col = p.owner < 0 ? C.neutral : C.team[p.owner].main;
    ctx.save();
    ctx.setLineDash([s * 0.4, s * 0.35]);
    ctx.lineDashOffset = -t * s * 0.6;
    ctx.strokeStyle = col;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = Math.max(1, s * 0.06);
    ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 7 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 2.5 * s, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = Math.max(1.5, s * 0.12);
    ctx.strokeStyle = col;
    ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 2.5 * s, 0, Math.PI * 2); ctx.stroke();
    // flag-diamond in the centre
    const r = s * 0.45;
    ctx.fillStyle = col;
    poly(ctx, [[X(p.x), Y(p.y) - r], [X(p.x) + r, Y(p.y)], [X(p.x), Y(p.y) + r], [X(p.x) - r, Y(p.y)]]);
    ctx.fill();
    ctx.restore();
  }

  function drawBuilding(ctx, b, X, Y, s, t, bars) {
    const tc = C.team[b.team];
    const x0 = X(b.tx), y0 = Y(b.ty), w = b.w * s, h = b.h * s;
    const dead = !alive(b);
    const inset = s * 0.12;
    ctx.save();
    ctx.fillStyle = 'rgba(40,30,15,0.3)';
    ctx.fillRect(x0 + inset + s * 0.3, y0 + inset + s * 0.35, w - inset * 2, h - inset * 2);
    if (dead) {
      ctx.fillStyle = '#4a443b';
      ctx.fillRect(x0 + inset, y0 + inset, w - inset * 2, h - inset * 2);
      ctx.restore();
      return;
    }
    const hitT = t - b.hit;
    // plinth
    ctx.fillStyle = '#6f6656';
    ctx.fillRect(x0 + inset, y0 + inset + s * 0.18, w - inset * 2, h - inset * 2);
    ctx.fillStyle = '#9a917e';
    ctx.fillRect(x0 + inset, y0 + inset, w - inset * 2, h - inset * 2);
    const ix = x0 + inset * 2.2, iy = y0 + inset * 2.2, iw = w - inset * 4.4, ih = h - inset * 4.4;
    const cx = x0 + w / 2, cy = y0 + h / 2;
    const roof = (fill, xx = ix, yy = iy, ww = iw, hh = ih) => {
      ctx.fillStyle = tc.dark; ctx.fillRect(xx, yy + s * 0.12, ww, hh);
      ctx.fillStyle = fill; ctx.fillRect(xx, yy, ww, hh);
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(xx, yy, ww, Math.max(1, s * 0.08));
    };
    switch (b.type) {
      case 'hq': {
        roof(tc.main);
        ctx.fillStyle = tc.light; ctx.fillRect(ix + iw * 0.2, iy + ih * 0.2, iw * 0.6, ih * 0.6);
        ctx.fillStyle = tc.main;
        const r = Math.min(iw, ih) * 0.22;
        poly(ctx, Array.from({ length: 6 }, (_, i) => [cx + Math.cos(i * 1.047 + 0.52) * r, cy + Math.sin(i * 1.047 + 0.52) * r]));
        ctx.fill();
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const tx = x0 + inset + dx * (w - inset * 2 - s * 0.7), ty = y0 + inset + dy * (h - inset * 2 - s * 0.7);
          ctx.fillStyle = tc.dark; ctx.fillRect(tx, ty + s * 0.1, s * 0.7, s * 0.7);
          ctx.fillStyle = tc.light; ctx.fillRect(tx, ty, s * 0.7, s * 0.7);
        }
        break;
      }
      case 'barracks': {
        roof(tc.main);
        ctx.strokeStyle = tc.dark; ctx.lineWidth = Math.max(1, s * 0.08);
        for (let i = 1; i < 6; i++) { const xx = ix + (iw * i) / 6; ctx.beginPath(); ctx.moveTo(xx, iy); ctx.lineTo(xx, iy + ih); ctx.stroke(); }
        ctx.fillStyle = C.ink; ctx.fillRect(cx - s * 0.35, iy + ih - s * 0.3, s * 0.7, s * 0.3 + s * 0.12);
        break;
      }
      case 'collector': {
        roof('#8d8576');
        const r = Math.min(iw, ih) * 0.42;
        ctx.fillStyle = tc.dark; ctx.beginPath(); ctx.arc(cx, cy + s * 0.08, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = tc.main; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = tc.light; ctx.lineWidth = Math.max(1.5, s * 0.12);
        const a0 = t * 3 + b.st;
        for (let i = 0; i < 3; i++) { const a = a0 + i * 2.094; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8); ctx.stroke(); }
        ctx.fillStyle = C.gold; ctx.beginPath(); ctx.arc(cx, cy, r * 0.28 * (1 + 0.15 * Math.sin(t * 6)), 0, Math.PI * 2); ctx.fill();
        break;
      }
      case 'tower': {
        roof('#8d8576');
        const r = Math.min(iw, ih) * 0.4;
        ctx.fillStyle = tc.dark; ctx.beginPath(); ctx.arc(cx, cy + s * 0.1, r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = tc.main; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(b.turret);
        const recoil = t - b.flash < 0.12 ? -s * 0.15 : 0;
        ctx.fillStyle = C.ink; ctx.fillRect(r * 0.3 + recoil, -s * 0.13, r * 1.35, s * 0.26);
        ctx.fillStyle = tc.light; ctx.fillRect(-r * 0.45, -r * 0.45, r * 0.9, r * 0.9);
        ctx.restore();
        break;
      }
      case 'medic': {
        roof('#eeeae0');
        const a = Math.min(iw, ih) * 0.6, th = a * 0.33;
        ctx.fillStyle = tc.main;
        ctx.fillRect(cx - a / 2, cy - th / 2, a, th);
        ctx.fillRect(cx - th / 2, cy - a / 2, th, a);
        const pulse = (t * 0.6 + b.st) % 1;
        ctx.strokeStyle = C.heal; ctx.globalAlpha = 0.5 * (1 - pulse); ctx.lineWidth = Math.max(1, s * 0.08);
        ctx.beginPath(); ctx.arc(cx, cy, s * (1 + pulse * 3.5), 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
        break;
      }
    }
    if (hitT < 0.08) { ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(x0 + inset, y0 + inset, w - inset * 2, h - inset * 2); }
    if (bars && b.hp < b.max) hpBar(ctx, cx, y0 - s * 0.25, w * 0.7, b.hp / b.max, b.team);
    ctx.restore();
  }

  function unitBody(ctx, look, r, tc) {
    switch (look.shape) {
      case 'circle': ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); break;
      case 'chevron': poly(ctx, [[r * 1.15, 0], [-r * 0.8, r * 0.95], [-r * 0.35, 0], [-r * 0.8, -r * 0.95]]); break;
      case 'hex': poly(ctx, Array.from({ length: 6 }, (_, i) => [Math.cos(i * 1.047) * r, Math.sin(i * 1.047) * r])); break;
      case 'shield': poly(ctx, [[r * 1.05, 0], [r * 0.35, r * 0.95], [-r * 0.85, r * 0.75], [-r * 0.85, -r * 0.75], [r * 0.35, -r * 0.95]]); break;
    }
  }

  function drawUnit(ctx, u, X, Y, s, t, bars) {
    const look = LOOK[u.type];
    const tc = C.team[u.team];
    const r = STATS[u.type].r * s * 1.25 * (look.size >= 1.2 ? 1 : 1.1);
    const x = X(u.x), y = Y(u.y);
    if (!alive(u)) {
      const a = Math.min(1, (t - u.dead) / 0.6);
      ctx.save();
      ctx.translate(x, y); ctx.rotate(u.face + a * 1.2);
      ctx.globalAlpha = 1 - a * 0.55;
      ctx.scale(1 + a * 0.25, 1 - a * 0.45);
      ctx.fillStyle = a < 1 ? tc.dark : '#4b4538';
      unitBody(ctx, look, r, tc); ctx.fill();
      ctx.restore();
      return;
    }
    const moving = u.state === 'move';
    const bob = moving ? Math.sin(u.walk * 3) * 0.06 : Math.sin(u.st * 2) * 0.02;
    ctx.save();
    ctx.fillStyle = 'rgba(40,30,15,0.32)';
    ctx.beginPath(); ctx.ellipse(x + s * 0.12, y + s * 0.16, r * 1.05, r * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    if (u.buff > t) {
      ctx.strokeStyle = C.gold; ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t * 10);
      ctx.lineWidth = Math.max(1, s * 0.07);
      ctx.beginPath(); ctx.arc(x, y, r * 1.6, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (look.hero) {
      ctx.strokeStyle = C.gold; ctx.lineWidth = Math.max(1.5, s * 0.08);
      ctx.beginPath(); ctx.arc(x, y, r * 1.35, t * 1.5, t * 1.5 + Math.PI * 1.5); ctx.stroke();
    }
    ctx.translate(x, y - bob * s);
    ctx.rotate(u.face);
    const sc = 1 + bob;
    ctx.scale(sc, sc);
    if (look.pack) { ctx.fillStyle = tc.dark; ctx.fillRect(-r * 1.15, -r * 0.55, r * 0.6, r * 1.1); }
    const recoil = t - u.flash < 0.1 ? -r * 0.25 : 0;
    if (look.gun) {
      ctx.fillStyle = C.ink;
      ctx.fillRect(r * 0.3 + recoil, -look.gunW * s / 2, look.gun * s + r * 0.4, look.gunW * s);
    }
    if (look.blade) {
      const swing = t - u.flash < 0.25 ? Math.sin((t - u.flash) / 0.25 * Math.PI) * 1.2 : 0;
      ctx.save(); ctx.rotate(-0.6 + swing);
      ctx.fillStyle = '#e9edf2';
      poly(ctx, [[r * 0.6, r * 0.55], [r * 1.9, r * 0.25], [r * 0.6, r * 0.85]]); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = tc.dark;
    ctx.save(); ctx.translate(0, s * 0.05); unitBody(ctx, look, r, tc); ctx.fill(); ctx.restore();
    ctx.fillStyle = t - u.hit < 0.07 ? '#ffffff' : tc.main;
    unitBody(ctx, look, r, tc); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = Math.max(1, s * 0.05);
    unitBody(ctx, look, r, tc); ctx.stroke();
    // helmet / core
    ctx.fillStyle = tc.light;
    ctx.beginPath(); ctx.arc(r * 0.1, 0, r * 0.42, 0, Math.PI * 2); ctx.fill();
    if (look.hero === 'star') {
      ctx.fillStyle = C.gold;
      poly(ctx, Array.from({ length: 10 }, (_, i) => { const rr = i % 2 ? r * 0.2 : r * 0.5; const a = i * 0.628 - Math.PI / 2 - u.face; return [r * 0.1 + Math.cos(a) * rr, Math.sin(a) * rr]; }));
      ctx.fill();
    }
    if (look.hero === 'shield') { ctx.fillStyle = C.gold; ctx.fillRect(r * 0.55, -r * 0.7, r * 0.22, r * 1.4); }
    if (recoil) {
      ctx.fillStyle = '#fff2a8';
      poly(ctx, [[r + (look.gun || 0.5) * s, 0], [r + (look.gun || 0.5) * s + s * 0.35, -s * 0.12], [r + (look.gun || 0.5) * s + s * 0.5, 0], [r + (look.gun || 0.5) * s + s * 0.35, s * 0.12]]);
      ctx.fill();
    }
    ctx.restore();
    if (look.hero) {
      ctx.fillStyle = C.ink; ctx.beginPath(); ctx.arc(x + r * 1.05, y - r * 1.05, s * 0.28, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = C.gold; ctx.font = `700 ${Math.round(s * 0.36)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(u.level), x + r * 1.05, y - r * 1.05 + 0.5);
    }
    if (bars && u.hp < u.max) hpBar(ctx, x, y - r * 1.9, s * (look.hero ? 1.1 : 0.8), u.hp / u.max);
  }

  function drawFx(ctx, S, f, X, Y, s, t) {
    const a = (t - f.t0) / f.life;
    if (a < 0) return;
    const tc = f.team !== undefined ? C.team[f.team] : null;
    ctx.save();
    switch (f.k) {
      case 'tracer': case 'bolt': {
        const g = ctx.createLinearGradient(X(f.x0), Y(f.y0), X(f.x1), Y(f.y1));
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(1, f.k === 'bolt' ? '#a9e6ff' : f.hero ? '#ffe27a' : '#fff4c2');
        ctx.strokeStyle = g; ctx.globalAlpha = 1 - a;
        ctx.lineWidth = Math.max(1, s * (f.k === 'bolt' ? 0.16 : 0.07));
        ctx.beginPath(); ctx.moveTo(X(f.x0), Y(f.y0)); ctx.lineTo(X(f.x1), Y(f.y1)); ctx.stroke();
        break;
      }
      case 'shell': {
        if (f.done) break;
        const k = Math.min(1, a);
        const x = f.x0 + (f.x1 - f.x0) * k, y = f.y0 + (f.y1 - f.y0) * k - Math.sin(k * Math.PI) * 1.2;
        ctx.fillStyle = 'rgba(40,30,15,0.25)'; ctx.beginPath(); ctx.arc(X(f.x0 + (f.x1 - f.x0) * k), Y(f.y0 + (f.y1 - f.y0) * k), s * 0.12, 0, 7); ctx.fill();
        ctx.fillStyle = '#2b2a28'; ctx.beginPath(); ctx.arc(X(x), Y(y), s * 0.15, 0, 7); ctx.fill();
        ctx.fillStyle = '#ffb347'; ctx.beginPath(); ctx.arc(X(x) - s * 0.05, Y(y) - s * 0.05, s * 0.06, 0, 7); ctx.fill();
        break;
      }
      case 'boom': {
        const r = f.r * s * (0.35 + 0.65 * Math.sqrt(a));
        ctx.globalAlpha = 1 - a;
        ctx.fillStyle = '#5a4a3a'; ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), r, 0, 7); ctx.fill();
        ctx.fillStyle = '#ff8a2a'; ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), r * (0.85 - a * 0.5), 0, 7); ctx.fill();
        ctx.fillStyle = '#ffe9a0'; ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), r * Math.max(0, 0.5 - a), 0, 7); ctx.fill();
        break;
      }
      case 'shock': {
        ctx.strokeStyle = '#fff6dc'; ctx.globalAlpha = (1 - a) * 0.8; ctx.lineWidth = s * 0.15 * (1 - a) + 1;
        ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), f.r * s * a, 0, 7); ctx.stroke();
        break;
      }
      case 'warn': {
        const k = Math.min(1, a);
        ctx.strokeStyle = '#ff3b2f'; ctx.fillStyle = 'rgba(255,59,47,0.18)';
        ctx.lineWidth = Math.max(1.5, s * 0.1);
        ctx.setLineDash([s * 0.3, s * 0.2]); ctx.lineDashOffset = t * s;
        ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), f.r * s, 0, 7); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.moveTo(X(f.x), Y(f.y)); ctx.arc(X(f.x), Y(f.y), f.r * s, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); ctx.closePath(); ctx.fill();
        const c = s * 0.5;
        ctx.beginPath(); ctx.moveTo(X(f.x) - c, Y(f.y)); ctx.lineTo(X(f.x) + c, Y(f.y)); ctx.moveTo(X(f.x), Y(f.y) - c); ctx.lineTo(X(f.x), Y(f.y) + c); ctx.stroke();
        break;
      }
      case 'rally': {
        ctx.strokeStyle = C.gold; ctx.globalAlpha = 1 - a; ctx.lineWidth = s * 0.2 * (1 - a) + 1;
        ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), f.r * s * Math.sqrt(a), 0, 7); ctx.stroke();
        ctx.fillStyle = 'rgba(255,200,61,0.12)'; ctx.fill();
        break;
      }
      case 'heal': {
        ctx.globalAlpha = 1 - a; ctx.fillStyle = C.heal;
        const x = X(f.x), y = Y(f.y) - a * s * 0.9, k = s * 0.12;
        ctx.fillRect(x - k * 1.5, y - k / 2, k * 3, k); ctx.fillRect(x - k / 2, y - k * 1.5, k, k * 3);
        break;
      }
      case 'slash': {
        ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = 1 - a; ctx.lineWidth = s * 0.12;
        ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), s * 0.55, f.a - 2.2 + a, f.a - 0.4 + a); ctx.stroke();
        break;
      }
      case 'trail': {
        ctx.globalAlpha = (1 - a) * 0.5; ctx.fillStyle = tc.light;
        ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), s * 0.5 * (1 - a * 0.5), 0, 7); ctx.fill();
        break;
      }
      case 'impact': {
        ctx.strokeStyle = tc.light; ctx.globalAlpha = 1 - a; ctx.lineWidth = s * 0.15;
        for (let i = 0; i < 6; i++) { const an = i * 1.047; ctx.beginPath(); ctx.moveTo(X(f.x) + Math.cos(an) * s * 0.4, Y(f.y) + Math.sin(an) * s * 0.4); ctx.lineTo(X(f.x) + Math.cos(an) * s * (0.6 + a), Y(f.y) + Math.sin(an) * s * (0.6 + a)); ctx.stroke(); }
        break;
      }
      case 'debris': {
        ctx.globalAlpha = 1 - Math.max(0, a - 0.6) / 0.4;
        ctx.fillStyle = f.c < 0.5 ? '#3c352c' : '#7d705c';
        const k = s * 0.12;
        ctx.fillRect(X(f.x) - k / 2, Y(f.y) - f.z * s * 0.4 - k / 2, k, k);
        break;
      }
      case 'smoke': {
        ctx.globalAlpha = 0.35 * (1 - a); ctx.fillStyle = '#6b665c';
        ctx.beginPath(); ctx.arc(X(f.x), Y(f.y) - a * s * 0.8, s * f.s * (0.6 + a), 0, 7); ctx.fill();
        break;
      }
    }
    ctx.restore();
  }

  function fog(ctx, S, view, cw, ch) {
    if (!cache.fog) { cache.fog = document.createElement('canvas'); cache.fog.width = W; cache.fog.height = H; }
    const f = cache.fog, g = f.getContext('2d');
    const img = g.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const v = S.vis[i];
      img.data[i * 4] = 18; img.data[i * 4 + 1] = 20; img.data[i * 4 + 2] = 28;
      img.data[i * 4 + 3] = v === 2 ? 0 : v === 1 ? 110 : 235;
    }
    g.putImageData(img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(f, view.ox, view.oy, W * view.s, H * view.s);
    ctx.restore();
  }

  function draw(ctx, S, cw, ch, opt) {
    const view = opt.view;
    const key = `${cw}x${ch}x${view.s.toFixed(3)}x${view.ox.toFixed(1)}x${view.oy.toFixed(1)}`;
    if (!cache || cache.key !== key) cache = { key, layer: staticLayer(cw, ch, view) };
    const { s, ox, oy } = view;
    const X = (x) => ox + x * s, Y = (y) => oy + y * s;
    const t = S.t;
    ctx.save();
    if (S.shake && t - S.shake < 0.35) { const k = (1 - (t - S.shake) / 0.35) * s * 0.25; ctx.translate(Math.sin(t * 90) * k, Math.cos(t * 70) * k); }
    ctx.drawImage(cache.layer, 0, 0);
    for (const d of S.decals) {
      if (d.k === 'scorch') {
        const g = ctx.createRadialGradient(X(d.x), Y(d.y), 0, X(d.x), Y(d.y), d.r * s);
        g.addColorStop(0, 'rgba(35,28,20,0.7)'); g.addColorStop(0.7, 'rgba(35,28,20,0.35)'); g.addColorStop(1, 'rgba(35,28,20,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X(d.x), Y(d.y), d.r * s, 0, 7); ctx.fill();
      }
    }
    for (const p of MAP.points) drawPoint(ctx, p, X, Y, s, t);
    for (const b of S.buildings) if (b.team === 0 || S.vis[(b.y | 0) * W + (b.x | 0)]) drawBuilding(ctx, b, X, Y, s, t, opt.bars);
    const us = [...S.units].sort((a, b) => (alive(a) - alive(b)) || a.y - b.y);
    for (const u of us) if (!opt.fog || seen(S, u) || (!alive(u) && S.vis[(u.y | 0) * W + (u.x | 0)])) drawUnit(ctx, u, X, Y, s, t, opt.bars);
    for (const f of S.fx) if (!opt.fog || f.k === 'warn' || S.vis[(((f.y ?? f.y1) | 0) * W + ((f.x ?? f.x1) | 0))] === 2 || S.vis[(((f.y0 ?? f.y) | 0) * W + ((f.x0 ?? f.x) | 0))] === 2) drawFx(ctx, S, f, X, Y, s, t);
    if (opt.fog) fog(ctx, S, view, cw, ch);
    for (const f of S.floaters) {
      const a = (t - f.t0) / f.life;
      ctx.globalAlpha = 1 - a * a;
      ctx.font = `700 ${Math.max(12, Math.round(s * 0.5))}px "Noto Sans TC", system-ui`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const col = f.c === 'gold' ? C.gold : f.c === 'red' ? '#ffb3a8' : '#bfe0ff';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(20,18,15,0.8)';
      ctx.strokeText(f.text, X(f.x), Y(f.y) - a * s * 0.8);
      ctx.fillStyle = col; ctx.fillText(f.text, X(f.x), Y(f.y) - a * s * 0.8);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  return { draw, C, LOOK };
})();
