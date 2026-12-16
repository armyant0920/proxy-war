import { hashSource } from '../content/compile';
import type { GameMap, Vec } from '../sim/types';

/**
 * A map file (maps/*.json). Plain text on purpose: people edit it in the map
 * editor, AI edits the JSON directly and runs `npm run map:validate`.
 *  - terrain: one string per row, '.' ground, '#' rock (impassable)
 *  - starts: each player's HQ top-left tile
 *  - points: capture point centers, always on a tile center (n + 0.5)
 *  - symmetry 'point': the map must equal itself turned 180° around its center,
 *    which is what keeps both seats fair (rule 6 in CLAUDE.md)
 */
export interface MapSource {
  $schema?: string;
  format: 'proxy-war-map';
  version: 1;
  id: string;
  name: string;
  notes?: string;
  symmetry: 'point' | 'none';
  width: number;
  height: number;
  terrain: string[];
  starts: Vec[];
  points: Vec[];
}

export interface MapError {
  /** JSON path, e.g. "points[2]". */
  path: string;
  message: string;
  /** Where on the map, when it is about a place (tile coordinates). */
  at?: Vec;
}

export interface MapRules {
  /** HQ footprint (tiles). */
  hq: { w: number; h: number };
  /** Capture circle radius: no rock may be inside it. */
  captureRadius: number;
}
export const DEFAULT_MAP_RULES: MapRules = { hq: { w: 3, h: 3 }, captureRadius: 2.5 };

export const MAP_MIN = 15;
export const MAP_MAX = 255;
const MAX_REPORT = 24;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Every problem with the map, each with a JSON path and (where it applies) a map position. Empty = valid. */
export function validateMap(src: unknown, rules: MapRules = DEFAULT_MAP_RULES): MapError[] {
  const errors: MapError[] = [];
  const err = (path: string, message: string, at?: Vec) => {
    if (errors.length < MAX_REPORT) errors.push(at ? { path, message, at } : { path, message });
  };
  if (!isObj(src)) return [{ path: '', message: 'a map must be a JSON object' }];
  const m = src as Partial<MapSource> & Record<string, unknown>;
  if (m.format !== 'proxy-war-map') err('format', 'must be "proxy-war-map"');
  if (m.version !== 1) err('version', 'must be 1');
  if (typeof m.id !== 'string' || !/^[a-z][a-z0-9_-]*$/.test(m.id)) err('id', 'lowercase letters, digits, _ and - (starting with a letter)');
  if (typeof m.name !== 'string' || !m.name.trim()) err('name', 'must be a non-empty string');
  if (m.symmetry !== 'point' && m.symmetry !== 'none') err('symmetry', 'must be "point" or "none"');
  const W = m.width, H = m.height;
  if (!isInt(W) || W < MAP_MIN || W > MAP_MAX) err('width', `whole number ${MAP_MIN}–${MAP_MAX}`);
  if (!isInt(H) || H < MAP_MIN || H > MAP_MAX) err('height', `whole number ${MAP_MIN}–${MAP_MAX}`);
  if (errors.length) return errors;
  const w = W as number, h = H as number;
  if (!Array.isArray(m.terrain) || m.terrain.length !== h) return [...errors, { path: 'terrain', message: `must be ${h} rows` }];
  let rowsOk = true;
  m.terrain.forEach((row, y) => {
    if (typeof row !== 'string' || row.length !== w) { err(`terrain[${y}]`, `must be a string of ${w} characters`, { x: 0, y }); rowsOk = false; return; }
    const bad = row.search(/[^.#]/);
    if (bad >= 0) { err(`terrain[${y}]`, `only "." (ground) and "#" (rock), found "${row[bad]}" at column ${bad}`, { x: bad, y }); rowsOk = false; }
  });
  if (!rowsOk) return errors;
  const rows = m.terrain as string[];
  const rock = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || rows[y]![x] === '#';

  // HQs
  const { hq, captureRadius: R } = rules;
  const starts = Array.isArray(m.starts) ? m.starts : [];
  if (!Array.isArray(m.starts) || m.starts.length !== 2) err('starts', 'exactly 2 (one HQ per player)');
  starts.forEach((s, i) => {
    if (!isObj(s) || !isInt(s.x) || !isInt(s.y)) return err(`starts[${i}]`, 'HQ top-left tile: whole numbers {x, y}');
    if (s.x < 0 || s.y < 0 || s.x + hq.w > w || s.y + hq.h > h) return err(`starts[${i}]`, `HQ (${hq.w}×${hq.h}) does not fit on the map`, { x: s.x, y: s.y });
    for (let y = s.y; y < s.y + hq.h; y++) for (let x = s.x; x < s.x + hq.w; x++) if (rock(x, y)) return err(`starts[${i}]`, 'rock under the HQ', { x, y });
  });
  // Points
  const points = Array.isArray(m.points) ? m.points : [];
  if (!Array.isArray(m.points) || m.points.length < 1 || m.points.length > 32) err('points', '1–32 capture points');
  const onCenter = (v: number) => isNum(v) && Math.abs(v - Math.floor(v) - 0.5) < 1e-9;
  points.forEach((p, i) => {
    if (!isObj(p) || !onCenter(p.x as number) || !onCenter(p.y as number)) return err(`points[${i}]`, 'must sit on a tile center: x and y end in .5');
    const px = p.x as number, py = p.y as number;
    if (px < 0 || py < 0 || px > w || py > h) return err(`points[${i}]`, 'outside the map', { x: px, y: py });
    for (let y = Math.floor(py - R); y <= Math.ceil(py + R); y++)
      for (let x = Math.floor(px - R); x <= Math.ceil(px + R); x++) {
        if ((x + 0.5 - px) ** 2 + (y + 0.5 - py) ** 2 > R * R) continue;
        if (rock(x, y)) return err(`points[${i}]`, `rock or map edge inside the capture circle (radius ${R})`, { x: px, y: py });
        for (const s of starts) if (isObj(s) && isInt(s.x) && isInt(s.y) && x >= s.x && x < s.x + hq.w && y >= s.y && y < s.y + hq.h) return err(`points[${i}]`, 'capture circle overlaps an HQ', { x: px, y: py });
      }
  });
  if (errors.length) return errors;

  // Connectivity: from the ground around HQ 0, reach every point and the ground around HQ 1.
  const s0 = starts[0] as Vec, s1 = starts[1] as Vec;
  const around = (s: Vec) => {
    const out: number[] = [];
    for (let y = s.y - 1; y <= s.y + hq.h; y++) for (let x = s.x - 1; x <= s.x + hq.w; x++) {
      const inside = x >= s.x && x < s.x + hq.w && y >= s.y && y < s.y + hq.h;
      if (!inside && !rock(x, y)) out.push(y * w + x);
    }
    return out;
  };
  const seen = new Uint8Array(w * h);
  const queue = around(s0);
  if (!queue.length) err('starts[0]', 'HQ is walled in', s0);
  for (const i of queue) seen[i] = 1;
  const inHq = (x: number, y: number) => [s0, s1].some((s) => x >= s.x && x < s.x + hq.w && y >= s.y && y < s.y + hq.h);
  while (queue.length) {
    const i = queue.pop()!;
    const x = i % w, y = (i - x) / w;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
      if (rock(nx, ny) || inHq(nx, ny)) continue;
      const j = ny * w + nx;
      if (!seen[j]) { seen[j] = 1; queue.push(j); }
    }
  }
  if (!around(s1).some((i) => seen[i])) err('starts[1]', 'no ground path between the two HQs', s1);
  points.forEach((p, i) => {
    const x = Math.floor(p.x as number), y = Math.floor(p.y as number);
    if (!seen[y * w + x]) err(`points[${i}]`, 'cannot be reached from the HQs', { x: p.x as number, y: p.y as number });
  });

  // Point symmetry (fair seats)
  if (m.symmetry === 'point') {
    if (w % 2 === 0 || h % 2 === 0) err('symmetry', 'point symmetry needs odd width and height (the center must be a tile)');
    let shown = 0;
    for (let y = 0; y < h && shown < 6; y++) for (let x = 0; x < w && shown < 6; x++)
      if (rows[y]![x] !== rows[h - 1 - y]![w - 1 - x]) { err(`terrain[${y}]`, `not symmetric: (${x}, ${y}) differs from its mirror (${w - 1 - x}, ${h - 1 - y})`, { x, y }); shown++; }
    if (s0 && s1 && (s1.x !== w - s0.x - hq.w || s1.y !== h - s0.y - hq.h)) err('starts[1]', `must mirror starts[0]: expected {x: ${w - s0.x - hq.w}, y: ${h - s0.y - hq.h}}`, s1);
    points.forEach((p, i) => {
      const mx = w - (p.x as number), my = h - (p.y as number);
      if (!points.some((q) => Math.abs((q.x as number) - mx) < 1e-9 && Math.abs((q.y as number) - my) < 1e-9)) err(`points[${i}]`, `no mirror point at (${mx}, ${my})`, { x: p.x as number, y: p.y as number });
    });
  }
  return errors;
}

/** The engine's map from a (validated) file. */
export function mapFromSource(src: MapSource): GameMap {
  const terrain = new Uint8Array(src.width * src.height);
  src.terrain.forEach((row, y) => { for (let x = 0; x < src.width; x++) terrain[y * src.width + x] = row[x] === '#' ? 1 : 0; });
  return {
    width: src.width,
    height: src.height,
    terrain,
    starts: src.starts.map((s) => ({ x: s.x, y: s.y })),
    points: src.points.map((p) => ({ x: p.x, y: p.y })),
    file: { id: src.id, name: src.name, hash: hashSource(src), source: src },
  };
}

/** A map file from an engine map (e.g. a generated one, as a starting point for editing). */
export function mapToSource(map: GameMap, meta: { id: string; name: string; notes?: string; symmetry?: 'point' | 'none' }): MapSource {
  const terrain: string[] = [];
  for (let y = 0; y < map.height; y++) {
    let row = '';
    for (let x = 0; x < map.width; x++) row += map.terrain[y * map.width + x] ? '#' : '.';
    terrain.push(row);
  }
  return {
    $schema: './map.schema.json',
    format: 'proxy-war-map',
    version: 1,
    id: meta.id,
    name: meta.name,
    ...(meta.notes ? { notes: meta.notes } : {}),
    symmetry: meta.symmetry ?? 'point',
    width: map.width,
    height: map.height,
    terrain,
    starts: map.starts.map((s) => ({ x: s.x, y: s.y })),
    points: map.points.map((p) => ({ x: p.x, y: p.y })),
  };
}

export function hashMap(src: MapSource): string {
  return hashSource(src);
}

/** Map rules from a game's content (HQ size, capture radius). */
export function mapRulesFor(content: { buildings: Record<string, { w: number; h: number }>; hq: string; capture: { radius: number } }): MapRules {
  const hq = content.buildings[content.hq]!;
  return { hq: { w: hq.w, h: hq.h }, captureRadius: content.capture.radius };
}

/** Write terrain the way people read it: one row per line (JSON.stringify would do too, but long). */
export function formatMap(src: MapSource): string {
  const { terrain, starts, points, ...head } = src;
  const lines = JSON.stringify(head, null, 2).split('\n');
  lines.pop();
  const last = lines.length - 1;
  lines[last] = lines[last] + ',';
  lines.push(`  "terrain": [\n${terrain.map((r) => `    ${JSON.stringify(r)}`).join(',\n')}\n  ],`);
  lines.push(`  "starts": ${JSON.stringify(starts)},`);
  lines.push(`  "points": ${JSON.stringify(points)}`);
  lines.push('}');
  return lines.join('\n') + '\n';
}
