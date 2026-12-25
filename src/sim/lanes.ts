// Lane games (v0.63, docs/hero-lanes.md): two sides, each a few heroes (one seat each) and an
// "army" seat that owns its troops and buildings. Troops come out of each base on a timer and walk
// the lanes, fighting what they meet; towers and a fort guard each lane, and whoever brings the
// other base down wins. Everything here is the same for both sides: the level is point-symmetric,
// things are made in mirrored pairs, and no rule looks at which side or seat is which.
import type { Content } from '../content/types';
import { TICK_RATE } from './config';
import { buildingDef, unitDef } from './defs';
import { createBuilding, createUnit, getUnit } from './entities';
import { updateFog } from './fog';
import { createGame } from './game';
import { buildingCenter, dist, distToRect } from './geometry';
import { applyDamage, gainXp, heroOf, maxHp } from './heroes';
import { bodyFits, nearestFreeSpot } from './map';
import { groundOf } from './mission';
import { allied, hostile } from './teams';
import type { Building, GameMap, GameState, LaneLevel, LaneStructure, Lanes, PlayerId, Unit, Vec } from './types';

/** Tiles: a troop this close to its waypoint heads for the next one. */
const REACHED = 1.6;
/** Tiles between two troops abreast in a row, and between one row and the next. */
const FILE = 1.15;
const ROW = 1.5;
/** Tiles: a troop's march is cut into hops this long at most. */
const HOP = 5;

interface Rect { ch: string; tx: number; ty: number; w: number; h: number }

const sec = (s: number): number => Math.round(s * TICK_RATE);

/** The same spot seen from the other side of a point-symmetric map. */
function mirror(map: { width: number; height: number }, p: Vec): Vec {
  return { x: map.width - p.x, y: map.height - p.y };
}

/** Distance from a point to a path of straight legs, and how far along the path the nearest point is. */
export function alongLane(path: Vec[], p: Vec): { off: number; at: number } {
  let best = Infinity, at = 0, run = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i]!, b = path[i + 1]!;
    const vx = b.x - a.x, vy = b.y - a.y;
    const len = Math.sqrt(vx * vx + vy * vy);
    const t = len > 1e-9 ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (len * len))) : 0;
    const d = dist(p.x, p.y, a.x + vx * t, a.y + vy * t);
    if (d < best - 1e-9) { best = d; at = run + len * t; }
    run += len;
  }
  return { off: best, at };
}

/** The point `at` tiles along a path (clamped to its ends). */
export function lanePoint(path: Vec[], at: number): Vec {
  let left = Math.max(0, at);
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i]!, b = path[i + 1]!;
    const len = dist(a.x, a.y, b.x, b.y);
    if (left <= len && len > 1e-9) return { x: a.x + ((b.x - a.x) * left) / len, y: a.y + ((b.y - a.y) * left) / len };
    left -= len;
  }
  const end = path[path.length - 1]!;
  return { x: end.x, y: end.y };
}

/** A path's length in tiles. */
export function laneLength(path: Vec[]): number {
  let run = 0;
  for (let i = 0; i + 1 < path.length; i++) run += dist(path[i]!.x, path[i]!.y, path[i + 1]!.x, path[i + 1]!.y);
  return run;
}

/** The side (0 or 1) a seat is on in a lane game; -1 for a seat that is in neither. */
export function laneSide(l: Lanes, pid: PlayerId): number {
  return l.sides.findIndex((s) => s.army === pid || s.heroes.includes(pid));
}

interface Parsed { map: GameMap; rects: Rect[]; starts: Vec[][] }

/** Read the layout: rock, each building's footprint, the heroes' starts; and check it is point-symmetric. */
function parse(level: LaneLevel, content: Content): Parsed {
  const height = level.layout.length;
  const width = Math.max(...level.layout.map((r) => r.length));
  const at = (x: number, y: number): string => level.layout[y]?.[x] ?? '#';
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (at(x, y) !== at(width - 1 - x, height - 1 - y)) throw new Error(`the layout is not point-symmetric at (${x}, ${y})`);
  const terrain = new Uint8Array(width * height);
  const rects: Rect[] = [];
  const starts: Vec[][] = [];
  const claimed = new Set<number>();
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const ch = at(x, y);
      if (ch === '#') { terrain[y * width + x] = 1; continue; }
      if (ch >= '1' && ch <= '9') { (starts[Number(ch) - 1] ??= []).push({ x: x + 0.5, y: y + 0.5 }); continue; }
      const st = level.structures[ch];
      if (!st) { if (ch !== '.') throw new Error(`unknown character '${ch}' in the layout at (${x}, ${y})`); continue; }
      if (claimed.has(y * width + x)) continue;
      const def = content.buildings[st.type];
      if (!def) throw new Error(`structures: '${ch}' is ${st.type}, which is not a building`);
      // The first tile met (in reading order) of a footprint is its top-left: the whole footprint must carry the character.
      for (let yy = y; yy < y + def.h; yy++)
        for (let xx = x; xx < x + def.w; xx++) {
          if (at(xx, yy) !== ch || claimed.has(yy * width + xx)) throw new Error(`'${ch}' at (${x}, ${y}) is not a whole ${def.w}×${def.h} footprint`);
          claimed.add(yy * width + xx);
        }
      rects.push({ ch, tx: x, ty: y, w: def.w, h: def.h });
    }
  for (let i = 0; i < level.heroes; i++) if (starts[i]?.length !== 2) throw new Error(`a lane level needs hero start ${i + 1} exactly twice (once for each side)`);
  return { map: { width, height, terrain, starts: [], points: [] }, rects, starts: starts.slice(0, level.heroes) };
}

/** A path with every leg cut into equal pieces no longer than `hop` tiles (the same line, more waypoints). */
function inHops(path: Vec[], hop: number): Vec[] {
  const out: Vec[] = [path[0]!];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i]!, b = path[i + 1]!;
    const n = Math.max(1, Math.ceil(dist(a.x, a.y, b.x, b.y) / hop));
    for (let k = 1; k <= n; k++) out.push(k === n ? { x: b.x, y: b.y } : { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
  }
  return out;
}

/** The lanes as points, checked: on open ground, and the set its own mirror image. Returns each lane's mirror partner. */
function laneSet(level: LaneLevel, map: GameMap): Lanes['lanes'] {
  if (!level.lanes.length) throw new Error('a lane level needs at least one lane');
  const lanes = level.lanes.map((l) => ({ name: l.name, path: l.path.map(([x, y]) => ({ x, y })), mirror: -1 }));
  for (const l of lanes) {
    if (l.path.length < 2) throw new Error(`lane ${l.name}: a path needs at least two points`);
    for (const p of l.path) {
      const tx = Math.floor(p.x), ty = Math.floor(p.y);
      if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height || map.terrain[ty * map.width + tx] !== 0) throw new Error(`lane ${l.name}: (${p.x}, ${p.y}) is not open ground`);
    }
  }
  const same = (a: Vec[], b: Vec[]): boolean => a.length === b.length && a.every((p, i) => Math.abs(p.x - b[i]!.x) < 1e-9 && Math.abs(p.y - b[i]!.y) < 1e-9);
  for (const l of lanes) {
    const back = l.path.map((p) => mirror(map, p)).reverse();
    l.mirror = lanes.findIndex((o) => same(o.path, back));
    if (l.mirror < 0) throw new Error(`lane ${l.name}: its mirror image is not one of the lanes (the lanes must be point-symmetric as a set)`);
  }
  // Marched in short hops (v0.64): each troop keeps its own place across the lane from one
  // waypoint to the next, and a row stays a row (over a long leg every troop's path ran along
  // the same tiles, and a wave arrived as a file). Equal pieces, so a mirrored leg is cut alike.
  for (const l of lanes) l.path = inHops(l.path, HOP);
  return lanes;
}

/**
 * Who plays what on each side, by place: the level's roster (every place without one: its
 * `hero`), with the hero asked for (`pick`, one of the roster) moved to the first place, which
 * is the seat a person plays. Both sides get the same heroes in the same places.
 */
export function laneRoster(level: LaneLevel, pick?: string): string[] {
  const out = Array.from({ length: level.heroes }, (_, i) => level.roster?.[i] ?? level.hero);
  const k = pick === undefined ? -1 : out.indexOf(pick);
  if (k > 0) { out[k] = out[0]!; out[0] = pick!; }
  return out;
}

/** A fresh lane game: the map, both sides' buildings, and every hero at its start (`pick`: the hero of the first place). */
export function createLanes(level: LaneLevel, content: Content, seed = 1, humans: PlayerId[] = [0], pick?: string): GameState {
  if (level.symmetry !== 'point') throw new Error('a lane level must say symmetry: "point"');
  if (!(level.heroes >= 1 && level.heroes <= 4)) throw new Error('heroes: 1 to 4 a side');
  const roster = laneRoster(level, pick);
  for (const id of roster) if (!content.heroes[id] || !content.units[id]?.hero) throw new Error(`unknown hero ${id}`);
  for (const t of [...level.waves.troops, ...(level.waves.siege ? [level.waves.siege] : [])]) if (!content.units[t.type]) throw new Error(`waves: unknown troop ${t.type}`);
  const parsed = parse(level, content);
  const { map, rects } = parsed;
  const lanes = laneSet(level, map);
  if (level.ground) map.ground = groundOf(level.ground, map.width, map.height);
  for (const g of map.ground?.names ?? []) if (!content.grounds?.[g]) throw new Error(`unknown ground ${g} (content grounds)`);
  const n = level.heroes;
  // Side 0 is the side the lanes start from: its base is the one nearest the first lane's first point.
  const bases = rects.filter((r) => level.structures[r.ch]!.role === 'base');
  if (bases.length !== 2) throw new Error('a lane level needs exactly two bases (one for each side)');
  const from = lanes[0]!.path[0]!;
  const dBase = (r: Rect, p: Vec): number => distToRect(p.x, p.y, r);
  if (Math.abs(dBase(bases[0]!, from) - dBase(bases[1]!, from)) < 1e-9) throw new Error('the first lane must start at one side\'s base');
  const base0 = dBase(bases[0]!, from) < dBase(bases[1]!, from) ? bases[0]! : bases[1]!;
  const base1 = base0 === bases[0] ? bases[1]! : bases[0]!;
  const sideOf = (p: Vec): number => {
    const a = dBase(base0, p), b = dBase(base1, p);
    if (Math.abs(a - b) < 1e-9) throw new Error(`(${p.x}, ${p.y}) is as near one base as the other: whose is it?`);
    return a < b ? 0 : 1;
  };
  const starts: Vec[][] = [[], []];
  for (const pair of parsed.starts) for (const p of pair) starts[sideOf(p)]!.push(p);
  if (starts[0]!.length !== n || starts[1]!.length !== n) throw new Error('each side needs every hero start once');
  // Seats: side 0's heroes, side 1's heroes, then each side's army.
  // (The army's seat is listed at its side's first hero start: it has no body of its own.)
  const spawn = [starts[0]![0]!, starts[1]![0]!];
  map.starts = [...starts[0]!, ...starts[1]!, spawn[0]!, spawn[1]!];
  const teams = [...starts[0]!.map(() => 0), ...starts[1]!.map(() => 1), 0, 1];
  const state = createGame({ seed, map, content: { ...content, startUnits: [] }, heroes: false, teams });
  state.content = content;
  // createGame puts an HQ on each start; a lane game has its own buildings.
  for (const b of state.buildings)
    for (let y = b.ty; y < b.ty + b.h; y++) for (let x = b.tx; x < b.tx + b.w; x++) if (state.occupancy[y * map.width + x] === b.id) state.occupancy[y * map.width + x] = 0;
  state.buildings = [];
  state.memory.forEach((m) => m.clear());
  state.vision.forEach((v) => v.fill(0));
  const sides: Lanes['sides'] = [
    { heroes: starts[0]!.map((_, i) => i), army: 2 * n, spawn: spawn[0]!, starts: starts[0]! },
    { heroes: starts[1]!.map((_, i) => n + i), army: 2 * n + 1, spawn: spawn[1]!, starts: starts[1]! },
  ];
  const l: Lanes = {
    name: level.name, hero: roster[0]!, roster, sides, lanes,
    structures: placeStructures(state, level, rects, sides, lanes, sideOf),
    at: {},
    waves: { every: sec(level.waves.every), troops: level.waves.troops.map((t) => ({ ...t })), siege: level.waves.siege ? { ...level.waves.siege } : null, siegeEvery: Math.max(1, level.waves.siegeEvery ?? 3), grow: level.waves.grow, leash: level.waves.leash },
    nextWave: sec(level.waves.first), wave: 0,
    rules: { skillGrowth: level.rules.skillGrowth, callForHelp: sec(level.rules.callForHelp) },
    humans: [...humans],
    tally: { troops: [0, 0], heroes: [0, 0], structures: [0, 0] },
    firstFall: [null, null],
  };
  for (const b of state.buildings) l.at[b.id] = { ...buildingCenter(b), type: b.type };
  state.lanes = l;
  // Heroes, one side then the other for each start (so neither side's ids all come first).
  for (let i = 0; i < n; i++)
    for (const side of sides) {
      const pid = side.heroes[i]!;
      const id = roster[i]!;
      state.players[pid]!.hero = { id, level: 1, xp: 0, talents: [], unitId: null, respawnAt: null, readyAt: content.heroes[id]!.skills.map(() => 0) };
      const u = createUnit(state, pid, id, side.starts[i]!.x, side.starts[i]!.y);
      state.players[pid]!.hero!.unitId = u.id;
      u.hp = maxHp(state, u);
    }
  updateFog(state);
  return state;
}

/** Build both sides' buildings (a side-0 one, then its mirror image) and say where each stands on its lane. */
function placeStructures(state: GameState, level: LaneLevel, rects: Rect[], sides: Lanes['sides'], lanes: Lanes['lanes'], sideOf: (p: Vec) => number): LaneStructure[] {
  const map = state.map;
  const mine = rects.filter((r) => sideOf(buildingCenter(r)) === 0);
  const out: (LaneStructure & { at: number })[] = [];
  for (const r of mine) {
    const st = level.structures[r.ch]!;
    const twin = rects.find((o) => o.ch === r.ch && o.tx === map.width - r.tx - r.w && o.ty === map.height - r.ty - r.h);
    if (!twin || twin === r) throw new Error(`'${r.ch}' at (${r.tx}, ${r.ty}) has no mirror image on the other side`);
    const c = buildingCenter(r);
    let lane = -1, at = 0;
    if (st.role !== 'base') {
      // The lane it guards: the one that passes nearest.
      let off = Infinity;
      lanes.forEach((ln, i) => { const a = alongLane(ln.path, c); if (a.off < off - 1e-9) { off = a.off; lane = i; at = a.at; } });
      if (off > level.waves.leash) throw new Error(`'${r.ch}' at (${r.tx}, ${r.ty}) stands further than the troops' leash from every lane`);
    } else {
      for (const ln of lanes) if (alongLane(ln.path, c).off > level.waves.leash) throw new Error(`lane ${ln.name} does not come within the troops' leash of the base`);
    }
    const a = createBuilding(state, sides[0].army, st.type, r.tx, r.ty, true);
    const b = createBuilding(state, sides[1].army, st.type, twin.tx, twin.ty, true);
    out.push({ id: a.id, side: 0, lane, tier: 0, role: st.role, at });
    // Its mirror image stands as far along the partner lane, counted from the other end.
    out.push({ id: b.id, side: 1, lane: lane < 0 ? -1 : lanes[lane]!.mirror, tier: 0, role: st.role, at });
  }
  // How far out each stands on its lane: the one furthest from its own base is tier 0.
  for (const s of out) s.tier = out.filter((o) => o.side === s.side && o.lane === s.lane && o.at > s.at + 1e-9).length;
  return out.map(({ at: _at, ...s }) => s).sort((a, b) => a.id - b.id);
}

// ---------- rules ----------

/**
 * A building that cannot be hurt yet: a tower or fort while one further out on its lane still
 * stands, and the base while every one of its side's forts stands (with no fort at all: its towers).
 */
export function laneShielded(state: GameState, b: Building): boolean {
  const l = state.lanes;
  const me = l?.structures.find((s) => s.id === b.id);
  if (!l || !me) return false;
  const stands = (s: LaneStructure): boolean => state.buildings.some((x) => x.id === s.id && x.hp > 0);
  const own = l.structures.filter((s) => s.side === me.side && s.id !== me.id);
  if (me.role !== 'base') return own.some((s) => s.lane === me.lane && s.tier < me.tier && stands(s));
  const guards = own.filter((s) => s.role === 'fort').length ? own.filter((s) => s.role === 'fort') : own;
  return guards.length > 0 && guards.every(stands);
}

/** Where a hero of this seat comes back: its own start by its base. */
export function laneSpawn(state: GameState, pid: PlayerId): Vec | null {
  const l = state.lanes!;
  const side = l.sides[laneSide(l, pid)];
  const at = side?.starts[side.heroes.indexOf(pid)] ?? side?.spawn;
  return at ? nearestFreeSpot(state, at.x, at.y) : null;
}

/** How much harder this unit's skills hit for its hero level (lane games: `rules.skillGrowth` a level). */
export function laneSkillPower(state: GameState, u: Unit | undefined): number {
  const l = state.lanes;
  const h = l && u ? heroOf(state, u) : null;
  return h && l ? 1 + l.rules.skillGrowth * (h.level - 1) : 1;
}

/** Each tick: waves come out, troops march. */
export function updateLanes(state: GameState): void {
  const l = state.lanes;
  if (!l || state.over) return;
  if (state.tick >= l.nextWave) sendWave(state, l);
  // (Every troop every tick: a turn taken by id would have one side's troops think a tick before their mirror images.)
  for (const u of state.units) if (u.lane !== undefined && u.hp > 0) march(state, l, u);
}

/** Unit vector along a lane at one of its waypoints (toward its far end), and the one across it (sqrt only). */
function laneAxes(path: Vec[], i: number): { ax: number; ay: number; nx: number; ny: number } {
  const a = path[Math.max(0, i - 1)]!, b = path[Math.min(path.length - 1, i + 1)]!;
  const dx = b.x - a.x, dy = b.y - a.y;
  const l = Math.sqrt(dx * dx + dy * dy) || 1;
  return { ax: dx / l, ay: dy / l, nx: -dy / l, ny: dx / l };
}

/**
 * One wave: the same troops for both sides down every lane, made in mirrored pairs and drawn up
 * in rows across the lane: the first kind in front (hand to hand), each further kind a row
 * behind, the siege troop between the first two rows. Each keeps its place across the lane as
 * it marches (`laneOff`), so a wave arrives as a line, not a file. Every `siegeEvery`-th wave
 * brings the siege troop; on a lane whose enemy fort has fallen, every wave does (a breach is
 * pressed until the game ends, so no game stands still for ever).
 */
function sendWave(state: GameState, l: Lanes): void {
  l.nextWave = state.tick + l.waves.every;
  l.wave++;
  const due = l.wave % l.waves.siegeEvery === 0;
  const breached = (side: number, lane: number): boolean => l.structures.some((x) => x.role === 'fort' && x.side !== side && x.lane === lane && !state.buildings.some((b) => b.id === x.id && b.hp > 0));
  const power = 1 + l.waves.grow * (l.wave - 1);
  // Where each troop of a wave stands: tiles back from the front row, and tiles across the lane.
  const places = (siege: boolean): { type: string; back: number; off: number }[] => {
    const out: { type: string; back: number; off: number }[] = [];
    l.waves.troops.forEach((t, row) => { for (let k = 0; k < t.count; k++) out.push({ type: t.type, back: row * ROW * (siege && row > 0 ? 1.5 : 1), off: (k - (t.count - 1) / 2) * FILE }); });
    const s = l.waves.siege;
    if (siege && s) for (let k = 0; k < s.count; k++) out.push({ type: s.type, back: ROW * 1.25, off: (k - (s.count - 1) / 2) * FILE * 1.6 });
    return out;
  };
  l.lanes.forEach((lane, i) => {
    // Side 0 walks lane i from its start; side 1 walks the lane that is its mirror image from the
    // other end. A pair stands at mirrored spots, so what is left of the lane for one is right for the other.
    const ours = places(due || breached(0, i)), theirs = places(due || breached(1, lane.mirror));
    const p0 = lane.path[0]!;
    const { ax, ay, nx, ny } = laneAxes(lane.path, 0);
    for (let k = 0; k < Math.max(ours.length, theirs.length); k++) {
      const pl = ours[k] ?? theirs[k]!;
      const at = { x: p0.x - ax * pl.back + nx * pl.off, y: p0.y - ay * pl.back + ny * pl.off };
      // (Its own spot when there is room: a tile's middle could be two troops' nearest, and those would be pushed apart by id.)
      const spot = bodyFits(state, at.x, at.y, 0.45) ? at : nearestFreeSpot(state, at.x, at.y) ?? p0;
      if (ours[k]) troop(state, l, 0, i, pl.type, spot, power, pl.off);
      if (theirs[k]) troop(state, l, 1, lane.mirror, pl.type, mirror(state.map, spot), power, -pl.off);
    }
  });
}

/** A lane's waypoint as one troop walks it: moved across the lane by the troop's own place in its row. */
function waypoint(path: Vec[], i: number, off: number): Vec {
  const { nx, ny } = laneAxes(path, i);
  return { x: path[i]!.x + nx * off, y: path[i]!.y + ny * off };
}

function troop(state: GameState, l: Lanes, side: number, lane: number, type: string, at: Vec, power: number, off: number): void {
  const u = createUnit(state, l.sides[side]!.army, type, at.x, at.y);
  u.stance = 'aggressive';
  u.power = power;
  u.hp = maxHp(state, u);
  u.lane = lane;
  u.laneOff = off;
  const path = l.lanes[lane]!.path;
  u.laneAt = side === 0 ? 1 : path.length - 2;
  const to = waypoint(path, u.laneAt, off);
  u.order = { type: 'attackMove', x: to.x, y: to.y };
}

/** A troop's march: on to the next waypoint once this one is reached; past the last, to the enemy's base. */
function march(state: GameState, l: Lanes, u: Unit): void {
  const side = laneSide(l, u.owner);
  const path = l.lanes[u.lane!]!.path;
  const dir = side === 0 ? 1 : -1;
  if (u.targetId !== null) return; // fighting: the march waits
  const at = u.laneAt ?? 0;
  const done = at < 0 || at >= path.length;
  const off = u.laneOff ?? 0;
  const goal = done ? enemyBase(state, l, side) : waypoint(path, at, off);
  if (!goal) return;
  if (!done && dist(u.x, u.y, goal.x, goal.y) <= REACHED) {
    u.laneAt = at + dir;
    const next = u.laneAt < 0 || u.laneAt >= path.length ? enemyBase(state, l, side) : waypoint(path, u.laneAt, off);
    if (next) setMarch(u, next);
    return;
  }
  if (u.order.type !== 'attackMove' || dist(u.order.x, u.order.y, goal.x, goal.y) > 0.5) setMarch(u, goal);
}

function setMarch(u: Unit, to: Vec): void {
  u.order = { type: 'attackMove', x: to.x, y: to.y };
  u.path = null;
  u.pathGoal = null;
}

/** The middle of the other side's base (the last thing troops walk at), while it stands. */
function enemyBase(state: GameState, l: Lanes, side: number): Vec | null {
  const s = l.structures.find((x) => x.role === 'base' && x.side !== side);
  const b = s ? state.buildings.find((x) => x.id === s.id && x.hp > 0) : undefined;
  return b ? buildingCenter(b) : null;
}

/**
 * Which targets a lane troop takes by itself: those near its lane (within the level's leash), so
 * a hero cannot walk a whole wave off across the map. (Every building stands within the leash
 * of the lanes it guards: createLanes checks.)
 */
export function laneLeash(state: GameState, u: Unit): ((p: Vec) => boolean) | undefined {
  const l = state.lanes;
  if (!l || u.lane === undefined) return undefined;
  const path = l.lanes[u.lane]!.path;
  const leash = l.waves.leash;
  return (p) => alongLane(path, p).off <= leash;
}

// ---------- buildings: towers, forts, the base ----------

/** Edge-to-edge distance from a building to a unit. */
function reach(b: Building, u: Unit): number {
  return distToRect(u.x, u.y, b) - u.radius;
}

/**
 * Lane buildings each tick. Those that shoot: an enemy hero that just hurt one of their own
 * heroes inside their reach comes first (calling for help works); else they keep their target
 * while it stays in reach; else the nearest enemy troop, and only with none an enemy hero.
 * The base also mends its own heroes standing by it, once they are out of the fight.
 */
export function updateLaneStructures(state: GameState): void {
  const l = state.lanes!;
  for (const b of state.buildings) {
    if (b.hp <= 0 || !b.complete) continue;
    const def = buildingDef(state, b.type);
    if (def.attack) shootFrom(state, l, b, def.attack);
    if (def.heal) {
      const amount = def.heal.perSecond / TICK_RATE;
      for (const u of state.units) {
        if (u.hp <= 0 || !allied(state, u.owner, b.owner) || !heroOf(state, u)) continue;
        if (state.tick - u.lastCombat < def.heal.calm || reach(b, u) > def.heal.radius) continue;
        u.hp = Math.min(maxHp(state, u), u.hp + amount);
      }
    }
  }
}

function shootFrom(state: GameState, l: Lanes, b: Building, atk: { damage: number; range: number; cooldown: number }): void {
  if (b.cooldown > 0) b.cooldown--;
  const inReach = (u: Unit): boolean => u.hp > 0 && !u.downed && reach(b, u) <= atk.range;
  // A call for help: the enemy hero that most recently hurt one of ours standing in reach.
  let called: Unit | undefined, calledAt = -1;
  for (const v of state.units) {
    if (!allied(state, v.owner, b.owner) || !heroOf(state, v) || !inReach(v)) continue;
    const hb = v.hurtBy;
    if (!hb || hb.id === undefined || state.tick - hb.tick > l.rules.callForHelp || hb.tick <= calledAt) continue;
    const a = getUnit(state, hb.id);
    if (a && hostile(state, a.owner, b.owner) && heroOf(state, a) && inReach(a)) { called = a; calledAt = hb.tick; }
  }
  let target = b.targetId !== null ? getUnit(state, b.targetId) : undefined;
  if (target && !inReach(target)) target = undefined;
  if (called && (!target || !heroOf(state, target))) target = called;
  if (!target) {
    // Nearest troop; with none, nearest hero. Ties: the one nearer the middle of the map (the same pick for both sides).
    let best: Unit | undefined, bestKey = Infinity;
    const mx = state.map.width / 2, my = state.map.height / 2;
    for (const u of state.units) {
      if (allied(state, u.owner, b.owner) || !inReach(u)) continue;
      const key = (heroOf(state, u) ? 1000 : 0) + reach(b, u) + dist(u.x, u.y, mx, my) * 1e-6;
      if (key < bestKey) { best = u; bestKey = key; }
    }
    target = best;
  }
  b.targetId = target ? target.id : null;
  if (!target || b.cooldown > 0) return;
  applyDamage(state, target, atk.damage * (unitDef(state, target.type).fromTowers ?? 1));
  b.cooldown = atk.cooldown;
  const c = buildingCenter(b);
  state.events.push({ shooterId: b.id, targetId: target.id, x1: c.x, y1: c.y, x2: target.x, y2: target.y, melee: false });
}

// ---------- experience, the tally, the end ----------

/**
 * Something fell (called before the dead are removed): every living enemy hero near it earns
 * its experience (a troop or building: its cost × the content's xpPerCost; a hero: more with its
 * level), and the other side's tally counts it.
 */
export function laneFell(state: GameState, dead: Unit | Building): void {
  const l = state.lanes;
  if (!l) return;
  const side = laneSide(l, dead.owner);
  if (side < 0) return;
  const r = state.content.heroRules;
  const deadHero = !('tx' in dead) ? heroOf(state, dead) : null;
  const xp = deadHero ? r.heroBase + r.heroPerLevel * deadHero.level : ('tx' in dead ? buildingDef(state, dead.type).cost : unitDef(state, dead.type).cost) * r.xpPerCost;
  const at = 'tx' in dead ? buildingCenter(dead) : dead;
  const by = 1 - side;
  if ('tx' in dead) { l.tally.structures[by]!++; l.firstFall[side] ??= state.tick; }
  else if (deadHero) l.tally.heroes[by]!++;
  else if (dead.lane !== undefined) l.tally.troops[by]!++;
  for (const pid of l.sides[by]!.heroes) {
    const h = state.players[pid]?.hero;
    const u = h && h.unitId !== null ? getUnit(state, h.unitId) : undefined;
    if (!h || !u || u.hp <= 0 || dist(u.x, u.y, at.x, at.y) > r.xpRadius) continue;
    gainXp(state, h, u, xp);
  }
}

/** After the dead are removed: a side whose base is gone has lost (both in one tick: nobody wins). */
export function laneOutcome(state: GameState): void {
  const l = state.lanes;
  if (!l || state.over) return;
  const stands = l.sides.map((_, side) => l.structures.some((s) => s.role === 'base' && s.side === side && state.buildings.some((b) => b.id === s.id && b.hp > 0)));
  if (stands[0] && stands[1]) return;
  state.over = true;
  l.winner = stands[0] ? 0 : stands[1] ? 1 : null;
  state.winner = l.winner === null ? null : l.sides[l.winner]!.heroes[0]!;
}
