// Squad missions (M7): four heroes (seats 0-3, one team) against the creatures (seat 4, its
// own team, run by the game). The level is hand-made (levels/*.json). The squad opens the
// doors by holding the switches together, plants the bomb, and gets out before it goes off.
// Heroes who fall come back after a while next to a teammate; all down at once loses.
import type { Content } from '../content/types';
import { TICK_RATE } from './config';
import { createUnit, getUnit } from './entities';
import { placeProp } from './effects';
import { createGame } from './game';
import { maxHp } from './heroes';
import { nearestFreeSpot } from './map';
import { updateFog } from './fog';
import { resetMotion } from './units';
import type { EntityId, GameMap, GameState, Level, Mission, MissionObjective, PlayerId, Unit } from './types';

export const SQUAD_SEATS = [0, 1, 2, 3];
export const CREATURE_SEAT = 4;

interface Parsed {
  map: GameMap;
  starts: { x: number; y: number }[];
  switches: { x: number; y: number }[];
  bomb: { x: number; y: number };
  exit: { x: number; y: number };
  props: { type: string; tx: number; ty: number }[];
  creatures: { type: string; x: number; y: number }[];
  nests: { x: number; y: number }[];
  crevices: { x: number; y: number }[];
}

function parse(level: Level): Parsed {
  const height = level.layout.length;
  const width = Math.max(...level.layout.map((r) => r.length));
  const terrain = new Uint8Array(width * height);
  const starts: { x: number; y: number }[] = [];
  const switches: { x: number; y: number }[] = [];
  const props: Parsed['props'] = [];
  const creatures: Parsed['creatures'] = [];
  const nests: { x: number; y: number }[] = [];
  const crevices: { x: number; y: number }[] = [];
  let bomb: { x: number; y: number } | null = null;
  let exit: { x: number; y: number } | null = null;
  level.layout.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      const ch = row[x] ?? '#';
      const c = { x: x + 0.5, y: y + 0.5 };
      if (ch === '#') terrain[y * width + x] = 1;
      else if (ch >= '1' && ch <= '4') starts[Number(ch) - 1] = c;
      else if (ch === 'S') switches.push(c);
      else if (ch === 'B') bomb = c;
      else if (ch === 'X') exit = c;
      else if (ch === 'D') props.push({ type: 'door', tx: x, ty: y });
      else if (ch === 'r') props.push({ type: 'rocks', tx: x, ty: y });
      else if (ch === 'c' && row[x - 1] !== 'c') props.push({ type: 'cover', tx: x, ty: y });
      else if (ch === 'x') props.push({ type: 'crate', tx: x, ty: y });
      else if (ch === 'g') props.push({ type: 'gas', tx: x, ty: y });
      else if (ch === 'H') props.push({ type: 'hive', tx: x, ty: y });
      else if (ch === 'n') nests.push(c);
      else if (ch === 'v') crevices.push(c);
      else if (level.creatures[ch]) creatures.push({ type: level.creatures[ch]!, ...c });
    }
  });
  if (starts.length !== 4 || starts.some((s) => !s)) throw new Error('a level needs hero starts 1, 2, 3 and 4');
  if (!bomb || !exit) throw new Error('a level needs a bomb site (B) and a way out (X)');
  // Seats 0-3 start at 1-4; the creatures' seat is listed at the bomb site (it has no base).
  const map: GameMap = { width, height, terrain, starts: [...starts, bomb], points: [] };
  if (level.ground) {
    const g = level.ground;
    const names = [g.default, ...new Set(Object.values(g.key ?? {}))].filter((n, i, a) => a.indexOf(n) === i);
    const tiles = new Uint8Array(width * height);
    (g.layout ?? []).forEach((row, y) => {
      for (let x = 0; x < width && y < height; x++) {
        const id = g.key?.[row[x] ?? ''];
        if (id) tiles[y * width + x] = names.indexOf(id);
      }
    });
    map.ground = { names, tiles };
  }
  return { map, starts, switches, bomb, exit, props, creatures, nests, crevices };
}

/** A fresh mission: the level, four heroes, the creatures placed. */
export function createMission(level: Level, content: Content, seed = 1, humans: PlayerId[] = [0]): GameState {
  const { map, starts, switches, bomb, exit, props, creatures, nests, crevices } = parse(level);
  if (!content.heroes[level.hero]) throw new Error(`unknown hero ${level.hero}`);
  for (const g of map.ground?.names ?? []) if (!content.grounds?.[g]) throw new Error(`unknown ground ${g} (content grounds)`);
  // createGame puts an HQ and start units on each start; a mission has neither.
  const state = createGame({ seed, map, content: { ...content, startUnits: [] }, heroes: false, teams: [0, 0, 0, 0, 1] });
  state.content = content;
  for (const b of state.buildings)
    for (let y = b.ty; y < b.ty + b.h; y++) for (let x = b.tx; x < b.tx + b.w; x++) if (state.occupancy[y * map.width + x] === b.id) state.occupancy[y * map.width + x] = 0;
  state.buildings = [];
  state.memory.forEach((m) => m.clear());
  state.vision.forEach((v) => v.fill(0));
  for (const p of props) if (content.props[p.type]) placeProp(state, p.type, p.tx, p.ty);
  const objective = (kind: MissionObjective['kind'], at: { x: number; y: number }, radius: number, hold: number): MissionObjective =>
    ({ id: state.nextId++, kind, x: at.x, y: at.y, radius, hold, progress: 0, by: 0, byHp: 0, slowUntil: 0, done: false });
  const mission: Mission = {
    phase: switches.length ? 'door' : 'bomb',
    objectives: [
      ...switches.map((s) => objective('switch', s, level.reach.switch, Math.round(level.switchHold * TICK_RATE))),
      objective('bomb', bomb, level.reach.bomb, Math.round(level.bombHold * TICK_RATE)),
      objective('extract', exit, level.reach.extract, 0),
    ],
    squad: [...SQUAD_SEATS],
    creatures: CREATURE_SEAT,
    hero: level.hero,
    respawn: Math.round(level.respawn * TICK_RATE),
    bombTimer: Math.round(level.bombTimer * TICK_RATE),
    bombAt: null,
    begun: !level.waitForOrders,
    doors: 'door',
    humans: [...humans],
    nests,
    builtNests: props.filter((p) => content.props[p.type]?.nest).length,
    waves: level.waves && (nests.length || props.some((p) => content.props[p.type]?.nest))
      ? { first: Math.round(level.waves.first * TICK_RATE), every: Math.round(level.waves.every * TICK_RATE), size: level.waves.size, cap: level.waves.cap, kinds: [...level.waves.kinds], extractEvery: Math.round((level.waves.extractEvery ?? level.waves.every) * TICK_RATE), perNest: level.waves.perNest ?? level.waves.cap, rallyAt: level.waves.rallyAt ?? level.waves.perNest ?? level.waves.cap }
      : null,
    nextWave: level.waves ? Math.round(level.waves.first * TICK_RATE) : 0,
    hurtSlow: Math.round((level.hurtSlow ?? 1.5) * TICK_RATE),
    lastSeen: null,
    packs: [],
    nextPack: 1,
    searched: -1,
    crevices,
    creviceWaves: level.crevices && crevices.length
      ? { every: Math.round(level.crevices.every * TICK_RATE), size: level.crevices.size, cap: level.crevices.cap, kinds: [...level.crevices.kinds] }
      : null,
    nextCrevice: level.crevices ? Math.round(level.crevices.first * TICK_RATE) : 0,
    boss: level.boss && nests.length ? { type: level.boss.type, back: Math.round(level.boss.back * TICK_RATE), grow: level.boss.grow, unitId: null, at: Math.round(level.boss.after * TICK_RATE), falls: 0 } : null,
  };
  state.mission = mission;
  SQUAD_SEATS.forEach((pid, i) => {
    const h = content.heroes[level.hero]!;
    state.players[pid]!.hero = { id: level.hero, level: 1, xp: 0, talents: [], unitId: null, respawnAt: null, readyAt: h.skills.map(() => 0) };
    const u = createUnit(state, pid, level.hero, starts[i]!.x, starts[i]!.y);
    state.players[pid]!.hero!.unitId = u.id;
    u.hp = maxHp(state, u);
  });
  for (const c of creatures) {
    if (!content.units[c.type]) throw new Error(`unknown creature ${c.type}`);
    const u = createUnit(state, CREATURE_SEAT, c.type, c.x, c.y);
    u.stance = 'aggressive';
    u.post = { x: c.x, y: c.y };
    if (content.units[c.type]!.creature?.kind === 'lurker') u.burrowed = true;
  }
  updateFog(state);
  return state;
}

/** Which objectives can be worked now. */
export function objectiveActive(m: Mission, o: MissionObjective): boolean {
  if (o.done) return false;
  if (o.kind === 'switch') return m.phase === 'door';
  if (o.kind === 'bomb') return m.phase === 'bomb';
  return m.phase === 'extract';
}

/** The interact command: the player's hero heads for a mission spot to work it. */
/** Start the mission's clock (once): waves and the hunter count from now. */
export function beginMission(state: GameState): void {
  const m = state.mission;
  if (!m || m.begun) return;
  m.begun = true;
  m.nextWave += state.tick;
  m.nextCrevice += state.tick;
  if (m.boss?.at != null) m.boss.at += state.tick;
}

export function startInteract(state: GameState, pid: PlayerId, objectiveId: unknown): 'NO_MISSION' | 'NOT_NOW' | 'NO_HERO' | 'HERO_DEAD' | 'BAD_ARGS' | null {
  const m = state.mission;
  if (!m) return 'NO_MISSION';
  if (typeof objectiveId !== 'number') return 'BAD_ARGS';
  const o = m.objectives.find((x) => x.id === objectiveId);
  if (!o) return 'NO_MISSION';
  if (!objectiveActive(m, o) || o.kind === 'extract') return 'NOT_NOW';
  const h = state.players[pid]?.hero;
  if (!h) return 'NO_HERO';
  const u = h.unitId !== null ? getUnit(state, h.unitId) : undefined;
  if (!u || u.hp <= 0) return 'HERO_DEAD';
  u.order = { type: 'interact', objectiveId: o.id, x: o.x, y: o.y, reach: Math.max(0.3, o.radius - 0.4) };
  beginMission(state);
  u.targetId = null;
  resetMotion(u);
  return null;
}

function heroUnits(state: GameState): Unit[] {
  const m = state.mission!;
  const out: Unit[] = [];
  for (const pid of m.squad) {
    const id = state.players[pid]?.hero?.unitId;
    const u = id != null ? getUnit(state, id) : undefined;
    if (u && u.hp > 0) out.push(u);
  }
  return out;
}

/** Each tick: work on the objectives, open the doors, the bomb, winning and losing. */
export function updateMission(state: GameState): void {
  const m = state.mission;
  if (!m || m.phase === 'won' || m.phase === 'lost') return;
  const heroes = heroUnits(state);
  // Who works what: a hero with an interact order standing at its spot, not hurt since last tick.
  for (const o of m.objectives) {
    if (!objectiveActive(m, o) || o.kind === 'extract') { o.by = 0; continue; }
    let worker = o.by ? heroes.find((u) => u.id === o.by) : undefined;
    if (worker && !(worker.order.type === 'interact' && worker.order.objectiveId === o.id && near(worker, o))) worker = undefined;
    // Hit while working: it keeps at it, at half speed for a moment (v0.48; it used to stop).
    if (worker && worker.hp < o.byHp) o.slowUntil = state.tick + m.hurtSlow;
    if (!worker) worker = heroes.find((u) => u.order.type === 'interact' && u.order.objectiveId === o.id && near(u, o));
    o.by = worker ? worker.id : 0;
    o.byHp = worker ? worker.hp : 0;
  }
  if (m.phase === 'door') {
    const sw = m.objectives.filter((o) => o.kind === 'switch');
    // The switches only turn while every one of them is held at once; let one go and they reset.
    // Any switch slowed by a hit slows them all (they only turn together).
    if (sw.every((o) => o.by)) { const slow = sw.some((o) => state.tick < o.slowUntil); if (!slow || state.tick % 2 === 0) for (const o of sw) o.progress++; }
    else for (const o of sw) o.progress = 0;
    if (sw.every((o) => o.progress >= o.hold)) {
      for (const o of sw) { o.done = true; o.by = 0; }
      openDoors(state, m.doors);
      for (const u of heroes) if (u.order.type === 'interact') u.order = { type: 'idle' };
      m.phase = 'bomb';
    }
  } else if (m.phase === 'bomb') {
    const b = m.objectives.find((o) => o.kind === 'bomb')!;
    if (b.by && (state.tick >= b.slowUntil || state.tick % 2 === 0)) b.progress++;
    if (b.progress >= b.hold) {
      b.done = true;
      b.by = 0;
      for (const u of heroes) if (u.order.type === 'interact') u.order = { type: 'idle' };
      m.bombAt = state.tick + m.bombTimer;
      m.phase = 'extract';
      // Planting is loud: every nest knows where the squad was.
      m.lastSeen = { x: b.x, y: b.y, tick: state.tick };
    }
  } else if (m.phase === 'extract') {
    const x = m.objectives.find((o) => o.kind === 'extract')!;
    if (heroes.length > 0 && heroes.every((u) => near(u, x))) {
      x.done = true;
      m.phase = 'won';
    } else if (m.bombAt !== null && state.tick >= m.bombAt) m.phase = 'lost';
  }
  // Everyone down at once: lost.
  if (m.phase !== 'won' && heroes.length === 0) m.phase = 'lost';
  if (m.phase === 'won' || m.phase === 'lost') {
    state.over = true;
    state.winner = m.phase === 'won' ? m.squad[0]! : m.creatures;
  }
}

function near(u: Unit, o: MissionObjective): boolean {
  const dx = u.x - o.x, dy = u.y - o.y;
  return dx * dx + dy * dy <= o.radius * o.radius;
}

function openDoors(state: GameState, type: string): void {
  for (const p of state.props) if (p.type === type) p.hp = 0;
}

/** Where a fallen hero comes back: next to the teammate nearest the job at hand. */
export function missionSpawn(state: GameState, pid: PlayerId): { x: number; y: number } | null {
  const m = state.mission!;
  const heroes = heroUnits(state).filter((u) => u.owner !== pid);
  const goal = m.objectives.find((o) => objectiveActive(m, o)) ?? m.objectives[m.objectives.length - 1]!;
  let best: Unit | undefined;
  let bestD = Infinity;
  for (const u of heroes) {
    const d = (u.x - goal.x) * (u.x - goal.x) + (u.y - goal.y) * (u.y - goal.y);
    if (d < bestD) { best = u; bestD = d; }
  }
  const at = best ?? state.map.starts[pid]!;
  return nearestFreeSpot(state, at.x, at.y);
}

export type { EntityId };
