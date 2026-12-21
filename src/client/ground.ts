// Floors drawn from recipes (content `grounds`): a base colour, soft patches, an optional pattern
// and scattered marks. Each ground is painted over the whole map and kept only where it lies
// (a tile mask scaled up smoothly, so the edges between grounds are soft, not tile steps).
import type { GroundDef } from '../content/types';

/** The plain sand every map had before grounds existed (and still the default). */
export const SAND: GroundDef = {
  name: '沙地',
  base: '#cbbb91',
  patches: ['#c0ae84', '#d6c8a0'],
  marks: [
    { kind: 'speck', color: '#b0a078', density: 0.42, size: 0.12 },
    { kind: 'tuft', color: '#9a9a5e', density: 0.18, size: 0.12 },
  ],
};

type Rand = () => number;

/** A small seeded random (the picture is the same every time for the same map). */
export function seeded(seed: number): Rand {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/** Paint one ground's look over a whole canvas (width × height tiles, S pixels per tile). */
export function paintGroundLook(g: CanvasRenderingContext2D, def: GroundDef, width: number, height: number, S: number, r: Rand): void {
  const W = width * S, H = height * S;
  g.fillStyle = def.base;
  g.fillRect(0, 0, W, H);
  // Soft large patches.
  const patches = def.patches ?? [];
  if (patches.length) {
    g.globalAlpha = 0.35;
    for (let i = 0; i < (width * height) / 40; i++) {
      g.fillStyle = patches[Math.floor(r() * patches.length)]!;
      g.beginPath();
      g.ellipse(r() * W, r() * H, (1.5 + r() * 4) * S, (1 + r() * 3) * S, r() * 3, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  if (def.pattern) pattern(g, def.pattern, W, H, S, r);
  for (const m of def.marks ?? []) {
    const n = Math.round(width * height * m.density);
    const sz = (m.size ?? 0.12) * S;
    for (let i = 0; i < n; i++) mark(g, m.kind, m.color, r() * W, r() * H, sz, r);
  }
}

function pattern(g: CanvasRenderingContext2D, p: NonNullable<GroundDef['pattern']>, W: number, H: number, S: number, r: Rand): void {
  const step = (p.size ?? (p.kind === 'grate' ? 0.25 : p.kind === 'cells' ? 0.8 : 2)) * S;
  g.save();
  if (p.kind === 'plates' || p.kind === 'grate') {
    const lw = p.kind === 'grate' ? Math.max(1, step * 0.18) : Math.max(1, S * 0.05);
    g.globalAlpha = p.kind === 'grate' ? 0.55 : 0.8;
    g.fillStyle = p.color;
    for (let x = 0; x < W; x += step) g.fillRect(Math.round(x), 0, lw, H);
    for (let y = 0; y < H; y += step) g.fillRect(0, Math.round(y), W, lw);
    if (p.light) {
      g.fillStyle = p.light;
      g.globalAlpha = 0.45;
      for (let x = 0; x < W; x += step) g.fillRect(Math.round(x) + lw, 0, Math.max(1, lw * 0.6), H);
      for (let y = 0; y < H; y += step) g.fillRect(0, Math.round(y) + lw, W, Math.max(1, lw * 0.6));
      if (p.kind === 'plates') {
        // Rivets at the plate corners.
        g.globalAlpha = 0.8;
        const rr = Math.max(1, S * 0.05);
        for (let x = 0; x < W; x += step) for (let y = 0; y < H; y += step)
          for (const [dx, dy] of [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]] as const) {
            g.beginPath(); g.arc(x + dx * step, y + dy * step, rr, 0, Math.PI * 2); g.fill();
          }
      }
    }
  } else if (p.kind === 'cells') {
    // Organic cells: overlapping rounded outlines.
    g.strokeStyle = p.color;
    g.lineWidth = Math.max(1, S * 0.06);
    g.globalAlpha = 0.5;
    const n = Math.round((W * H) / (step * step));
    for (let i = 0; i < n; i++) {
      g.beginPath();
      g.ellipse(r() * W, r() * H, step * (0.4 + r() * 0.3), step * (0.35 + r() * 0.3), r() * 3, 0, Math.PI * 2);
      g.stroke();
    }
    if (p.light) {
      g.fillStyle = p.light;
      g.globalAlpha = 0.25;
      for (let i = 0; i < n / 2; i++) { g.beginPath(); g.arc(r() * W, r() * H, step * 0.15, 0, Math.PI * 2); g.fill(); }
    }
  } else if (p.kind === 'stripes') {
    g.strokeStyle = p.color;
    g.lineWidth = step * 0.5;
    g.globalAlpha = 0.6;
    for (let x = -H; x < W; x += step) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + H, 0); g.stroke(); }
  }
  g.restore();
}

function mark(g: CanvasRenderingContext2D, kind: string, color: string, x: number, y: number, s: number, r: Rand): void {
  g.fillStyle = color;
  g.strokeStyle = color;
  switch (kind) {
    case 'speck':
      g.fillRect(x, y, s, s * 0.6);
      break;
    case 'tuft':
      g.lineWidth = Math.max(1, s * 0.25);
      g.beginPath();
      for (let k = -1; k <= 1; k++) { g.moveTo(x, y); g.lineTo(x + k * s * 0.5, y - s * (0.8 + r() * 0.4)); }
      g.stroke();
      break;
    case 'pebble': {
      const rr = s * (0.5 + r() * 0.5);
      g.globalAlpha = 0.5; g.fillStyle = '#000'; g.beginPath(); g.arc(x + rr * 0.3, y + rr * 0.4, rr, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1; g.fillStyle = color; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
      break;
    }
    case 'crack': {
      g.lineWidth = Math.max(1, s * 0.12);
      g.beginPath(); g.moveTo(x, y);
      let px = x, py = y, a = r() * Math.PI * 2;
      for (let k = 0; k < 4; k++) { a += (r() - 0.5) * 1.4; px += Math.cos(a) * s; py += Math.sin(a) * s; g.lineTo(px, py); }
      g.stroke();
      break;
    }
    case 'stain':
      g.globalAlpha = 0.25;
      g.beginPath(); g.ellipse(x, y, s * (2 + r() * 2), s * (1.4 + r() * 1.5), r() * 3, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
      break;
    case 'rivet':
      g.beginPath(); g.arc(x, y, s * 0.5, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 0.5; g.fillStyle = '#fff'; g.beginPath(); g.arc(x - s * 0.15, y - s * 0.15, s * 0.2, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
      break;
    case 'bubble':
      g.lineWidth = Math.max(1, s * 0.15);
      g.beginPath(); g.arc(x, y, s * (0.6 + r() * 0.6), 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 0.6; g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x - s * 0.25, y - s * 0.25, s * 0.15, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
      break;
    case 'vein': {
      g.lineWidth = Math.max(1, s * 0.3);
      g.globalAlpha = 0.7;
      const a = r() * Math.PI * 2, l = s * (4 + r() * 6);
      g.beginPath(); g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a + 0.8) * l * 0.6, y + Math.sin(a + 0.8) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
      g.globalAlpha = 1;
      break;
    }
    case 'scratch': {
      g.lineWidth = Math.max(1, s * 0.08);
      g.globalAlpha = 0.6;
      const a = r() * Math.PI, l = s * (2 + r() * 4);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      g.globalAlpha = 1;
      break;
    }
  }
}

/**
 * The whole floor: `tiles` holds a ground index per tile (into `defs`). The first ground is
 * painted everywhere; every other one only where it lies, with soft edges.
 */
export function paintFloor(g: CanvasRenderingContext2D, defs: GroundDef[], tiles: Uint8Array, width: number, height: number, S: number, seed: number): void {
  const W = width * S, H = height * S;
  defs.forEach((def, gi) => {
    const r = seeded(seed * 7 + gi * 977 + 1);
    if (gi === 0) { paintGroundLook(g, def, width, height, S, r); return; }
    if (!tiles.some((t) => t === gi)) return;
    const layer = document.createElement('canvas');
    layer.width = W; layer.height = H;
    const lg = layer.getContext('2d')!;
    paintGroundLook(lg, def, width, height, S, r);
    // Where it lies: one pixel per tile, scaled up smoothly (soft edges), cut out of the layer.
    const mask = document.createElement('canvas');
    mask.width = width; mask.height = height;
    const mg = mask.getContext('2d')!;
    const img = mg.createImageData(width, height);
    for (let i = 0; i < tiles.length; i++) if (tiles[i] === gi) img.data[i * 4 + 3] = 255;
    mg.putImageData(img, 0, 0);
    lg.globalCompositeOperation = 'destination-in';
    lg.imageSmoothingEnabled = true;
    lg.drawImage(mask, 0, 0, W, H);
    g.drawImage(layer, 0, 0);
  });
}

/** Ground indices per tile with each standing creep-maker's ground spread round it (a hive's creep). */
export function withCreep(
  base: Uint8Array, names: string[], width: number, height: number,
  creeps: { x: number; y: number; ground: string; radius: number; seed: number }[],
): { tiles: Uint8Array; names: string[] } {
  const tiles = base.slice();
  const out = [...names];
  for (const c of creeps) {
    let gi = out.indexOf(c.ground);
    if (gi < 0) { out.push(c.ground); gi = out.length - 1; }
    const r = seeded(c.seed);
    const R = c.radius;
    for (let y = Math.floor(c.y - R - 1); y <= c.y + R + 1; y++) for (let x = Math.floor(c.x - R - 1); x <= c.x + R + 1; x++) {
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const dx = x + 0.5 - c.x, dy = y + 0.5 - c.y;
      // A ragged edge: each tile's reach varies a little.
      const reach = R * (0.8 + r() * 0.35);
      if (dx * dx + dy * dy <= reach * reach) tiles[y * width + x] = gi;
    }
  }
  return { tiles, names: out };
}
