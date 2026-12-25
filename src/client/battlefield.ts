// How the command modes' battlefield is dressed (v0.62.2): which ground lies where, and what
// stands on the blocked tiles. Picture only. Everything is worked out from the map and a seed,
// the same way every time, and mirrored through the map's middle like the map itself, so
// neither side's half looks any different to play on. No drawing here (battlefield-paint.ts).
import config from '../../content/battlefield.json';
import type { GroundDef } from '../content/types';
import { SQUAD_CONTENT } from '../content/squad';

export interface RockColours { rock: string; rockLight: string; rockDark: string }

export interface BattlefieldTheme {
  id: string;
  name: string;
  /** Ground ids: most of the map, patches here and there, and the pad under a capture point. */
  base: string;
  accents: string[];
  point: string;
  /** Outcrops, the lower rubble that wrecks and crates stand on, and the boulders standing on the outcrops. */
  rock: RockColours;
  scrap: RockColours;
  stone: RockColours;
}

/** The ground a faction's buildings stand on: a paved slab, or creep spreading round them. */
export interface Footing { ground: string; edge: 'slab' | 'creep'; /** tiles beyond the building's sides */ reach: number; mainReach: number }

export interface BattlefieldConfig {
  themes: BattlefieldTheme[];
  /** About how many tiles across a patch of ground is. */
  patch: number;
  /** How much of the map each accent ground takes (0..0.4), and how strongly it shows over the base at its thickest (0..1). */
  accentShare: number;
  accentStrength: number;
  /** A point's pad, in capture radii. */
  pointPad: number;
  factions: Record<string, { footing?: Footing }>;
  scenery: {
    rock: { inner: string[]; innerChance: number; edge: string[]; edgeChance: number };
    scrap: { maxTiles: number; centre: string[]; around: string[]; aroundChance: number };
  };
}

export const BATTLEFIELD = config as unknown as BattlefieldConfig;
/** The ground looks the battlefield can use: the squad missions' recipes. */
export const GROUND_LOOKS: Record<string, GroundDef> = SQUAD_CONTENT.grounds ?? {};

export interface SceneryItem { kind: string; x: number; y: number; size: number; flip: boolean }

/** A ground lying over the base: how strongly it shows on each tile (0..255), fading out at its edges. */
export interface GroundLayer { ground: string; alpha: Uint8Array }

export interface Dressing {
  theme: BattlefieldTheme;
  /** Over the theme's base ground, in this order. */
  layers: GroundLayer[];
  /** Per tile: 1 where a blocked tile belongs to a small cluster (rubble with wrecks), else 0. */
  scrap: Uint8Array;
  items: SceneryItem[];
}

/** A number in 0..1 from two whole numbers: the same on every machine. */
function hash(a: number, b: number): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth lumps `cell` tiles across. */
function lumps(x: number, y: number, cell: number, seed: number): number {
  const gx = x / cell, gy = y / cell;
  const x0 = Math.floor(gx), y0 = Math.floor(gy);
  const fx = gx - x0, fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const v = (ix: number, iy: number) => hash(ix * 7919 + seed, iy * 104729 - seed);
  return (v(x0, y0) * (1 - sx) + v(x0 + 1, y0) * sx) * (1 - sy) + (v(x0, y0 + 1) * (1 - sx) + v(x0 + 1, y0 + 1) * sx) * sy;
}

/** A seed from the map itself (generated maps differ by seed; a hand-made map always looks the same). */
export function mapSeed(map: { width: number; height: number; terrain: ArrayLike<number> }): number {
  let seed = map.width * 131 + map.height;
  for (let i = 0; i < map.terrain.length; i += 7) seed = (seed * 31 + map.terrain[i]! + i) | 0;
  return seed;
}

type MapShape = { width: number; height: number; terrain: ArrayLike<number> };

/** The grounds lying over the theme's base: soft patches of its accents, and a pad under each point. */
function layers(map: MapShape, points: { x: number; y: number }[], padRadius: number, seed: number, theme: BattlefieldTheme, cfg: BattlefieldConfig): GroundLayer[] {
  const { width: W, height: H } = map;
  const N = W * H;
  const out: GroundLayer[] = [];
  const v = new Float32Array(N);
  const at = (x: number, y: number) => lumps(x, y, cfg.patch, seed) + 0.4 * lumps(x, y, cfg.patch / 3, seed + 17);
  // (Each tile's value is shared with its mirror tile: the two halves get the same patches.)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) v[y * W + x] = at(x, y) + at(W - 1 - x, H - 1 - y);
  const sorted = Float32Array.from(v).sort();
  const q = (f: number) => sorted[Math.max(0, Math.min(N - 1, Math.floor(N * f)))]!;
  const share = Math.max(0, Math.min(0.4, cfg.accentShare));
  const strength = 255 * Math.max(0, Math.min(1, cfg.accentStrength));
  // An accent begins where the value passes `from` and is at its thickest by `full`: no hard edge.
  const patch = (ground: string | undefined, from: number, full: number) => {
    if (!ground || !share || from === full) return;
    const alpha = new Uint8Array(N);
    for (let i = 0; i < N; i++) alpha[i] = Math.round(strength * Math.max(0, Math.min(1, (v[i]! - from) / (full - from))));
    out.push({ ground, alpha });
  };
  patch(theme.accents[0], q(1 - share), q(1 - share * 0.4));
  patch(theme.accents[1], q(share), q(share * 0.4));
  const pad = new Uint8Array(N);
  for (const p of points) {
    for (let y = Math.max(0, Math.floor(p.y - padRadius - 1)); y <= Math.min(H - 1, Math.ceil(p.y + padRadius + 1)); y++)
      for (let x = Math.max(0, Math.floor(p.x - padRadius - 1)); x <= Math.min(W - 1, Math.ceil(p.x + padRadius + 1)); x++) {
        const dx = x + 0.5 - p.x, dy = y + 0.5 - p.y;
        const k = Math.max(0, Math.min(1, padRadius + 0.5 - Math.sqrt(dx * dx + dy * dy)));
        pad[y * W + x] = Math.max(pad[y * W + x]!, Math.round(235 * k));
      }
  }
  if (points.length) out.push({ ground: theme.point, alpha: pad });
  return out;
}

/** What stands on the blocked tiles: boulders and spires on the big outcrops, wrecks and crates on the small ones. */
function scenery(map: MapShape, seed: number, cfg: BattlefieldConfig): { scrap: Uint8Array; items: SceneryItem[] } {
  const { width: W, height: H, terrain } = map;
  const N = W * H;
  const blocked = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H || terrain[y * W + x] === 1;
  const scrap = new Uint8Array(N);
  const items: SceneryItem[] = [];
  const seen = new Uint8Array(N);
  const S = cfg.scenery;
  // A tile and its mirror tile share one number, so both halves of the map are dressed alike.
  const twin = (i: number) => Math.min(i, N - 1 - i);
  const pick = (list: string[], r: number) => list[Math.min(list.length - 1, Math.floor(r * list.length))]!;
  const put = (kind: string | undefined, i: number, k: number) => {
    if (!kind) return;
    const t = twin(i), side = i === t ? 1 : -1;
    const x = i % W, y = (i - x) / W;
    items.push({ kind, x: x + 0.5 + side * (hash(t, seed + 5) - 0.5) * 0.3, y: y + 0.5 + side * (hash(t, seed + 6) - 0.5) * 0.3, size: k * (0.85 + 0.3 * hash(t, seed + 7)), flip: hash(t, seed + 8) > 0.5 });
  };
  for (let start = 0; start < N; start++) {
    if (terrain[start] !== 1 || seen[start]) continue;
    const cluster = [start];
    seen[start] = 1;
    for (let k = 0; k < cluster.length; k++) {
      const c = cluster[k]!, x = c % W, y = (c - x) / W;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const j = yy * W + xx;
        if (terrain[j] === 1 && !seen[j]) { seen[j] = 1; cluster.push(j); }
      }
    }
    if (cluster.length > S.scrap.maxTiles) {
      for (const i of cluster) {
        const x = i % W, y = (i - x) / W, r = hash(twin(i), seed + 1);
        const inner = blocked(x + 1, y) && blocked(x - 1, y) && blocked(x, y + 1) && blocked(x, y - 1);
        if (inner ? r < S.rock.innerChance : r < S.rock.edgeChance) put(pick(inner ? S.rock.inner : S.rock.edge, hash(twin(i), seed + 2)), i, 1);
      }
      continue;
    }
    // A small cluster: one big thing nearest its middle, smaller things on some of the rest.
    let cx = 0, cy = 0;
    for (const i of cluster) { cx += i % W; cy += Math.floor(i / W); scrap[i] = 1; }
    cx /= cluster.length; cy /= cluster.length;
    const far = (i: number) => { const dx = (i % W) - cx, dy = Math.floor(i / W) - cy; return dx * dx + dy * dy; };
    const centre = cluster.reduce((best, i) => (far(i) < far(best) - 1e-9 || (Math.abs(far(i) - far(best)) <= 1e-9 && twin(i) < twin(best)) ? i : best));
    const lead = cluster.reduce((m, i) => Math.min(m, twin(i)), N);
    put(pick(S.scrap.centre, hash(lead, seed + 3)), centre, 1);
    for (const i of cluster) if (i !== centre && hash(twin(i), seed + 1) < S.scrap.aroundChance) put(pick(S.scrap.around, hash(twin(i), seed + 2)), i, 0.85);
  }
  // Back to front, so nearer things overlap those behind them.
  items.sort((p, q) => p.y - q.y || p.x - q.x);
  return { scrap, items };
}

/**
 * Dress a map: `points` are its capture points and `padRadius` how far each one's pad reaches
 * (tiles); `seed` picks the theme and scatters everything.
 */
export function dress(map: MapShape, points: { x: number; y: number }[], padRadius: number, seed: number, cfg: BattlefieldConfig = BATTLEFIELD): Dressing {
  const theme = cfg.themes[Math.abs(seed) % cfg.themes.length]!;
  return { theme, layers: layers(map, points, padRadius * cfg.pointPad, seed, theme, cfg), ...scenery(map, seed, cfg) };
}

/** Problems in a battlefield config, in plain words (empty: fine). */
export function checkBattlefield(cfg: BattlefieldConfig, groundIds: string[], sceneryIds: string[]): string[] {
  const out: string[] = [];
  const ground = (id: string, where: string) => { if (!groundIds.includes(id)) out.push(`${where}：沒有「${id}」這種地表`); };
  const colour = (c: RockColours | undefined, where: string) => {
    for (const k of ['rock', 'rockLight', 'rockDark'] as const) if (!/^#[0-9a-f]{6}$/i.test(c?.[k] ?? '')) out.push(`${where}.${k}：要是 #rrggbb`);
  };
  if (!cfg.themes?.length) out.push('themes：至少要一種');
  for (const t of cfg.themes ?? []) {
    for (const g of [t.base, ...(t.accents ?? []), t.point]) ground(g, `themes.${t.id}`);
    if ((t.accents ?? []).length > 2) out.push(`themes.${t.id}.accents：最多兩種`);
    colour(t.rock, `themes.${t.id}.rock`);
    colour(t.scrap, `themes.${t.id}.scrap`);
    colour(t.stone, `themes.${t.id}.stone`);
  }
  for (const [id, f] of Object.entries(cfg.factions ?? {})) {
    if (!f.footing) continue;
    ground(f.footing.ground, `factions.${id}.footing`);
    if (f.footing.edge !== 'slab' && f.footing.edge !== 'creep') out.push(`factions.${id}.footing.edge：要是 slab 或 creep`);
    if (!(f.footing.reach >= 0 && f.footing.reach <= 4 && f.footing.mainReach >= 0 && f.footing.mainReach <= 4)) out.push(`factions.${id}.footing：reach 要在 0～4 格`);
  }
  for (const id of [...cfg.scenery.rock.inner, ...cfg.scenery.rock.edge, ...cfg.scenery.scrap.centre, ...cfg.scenery.scrap.around]) {
    if (!sceneryIds.includes(id)) out.push(`scenery：沒有「${id}」這個場景物件`);
  }
  return out;
}
