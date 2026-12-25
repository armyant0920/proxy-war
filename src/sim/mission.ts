// Squad missions (M7): four heroes (seats 0-3, one team) against the creatures (seat 4, its
// own team, run by the game). The level is hand-made (levels/*.json) and runs its steps in
// order (v0.55): hold switches together to open doors, plant a bomb, hold a zone, carry cargo,
// bring down a target, collect samples, get out. Without steps: switches, the bomb, the way out.
// Heroes who fall come back after a while next to a teammate; all down at once loses.
import type { Content } from '../content/types';
import { TICK_RATE } from './config';
import { createUnit, getUnit } from './entities';
import { placeProp } from './effects';
import { squadXp } from './growth';
import { layPickups, updatePickups } from './pickups';
import { downedRule, updateDowned } from './downed';
import { createGame } from './game';
import { maxHp } from './heroes';
import { nearestFreeSpot } from './map';
import { updateFog } from './fog';
import { resetMotion } from './units';
import type { EntityId, GameMap, GameState, Level, LevelStep, Mission, MissionObjective, MissionPhase, PlayerId, Unit, Vec } from './types';

export const SQUAD_SEATS = [0, 1, 2, 3];
export const CREATURE_SEAT = 4;

interface Parsed {
  map: GameMap;
  starts: { x: number; y: number }[];
  /** Positions of every other mission mark, by its layout character (S, B, X, Z, K, Y, Q...). */
  marks: Record<string, Vec[]>;
  props: { type: string; tx: number; ty: number; group?: string }[];
  creatures: { type: string; x: number; y: number; ch: string }[];
  nests: { x: number; y: number }[];
  crevices: { x: number; y: number }[];
}

/** The steps a level runs (its own, or the classic: switches if any, the bomb, the way out). */
export function levelSteps(level: Level): LevelStep[] {
  if (level.steps?.length) return level.steps;
  const sw = level.layout.some((r) => r.includes('S'));
  return [...(sw ? [{ do: 'switches' as const }] : []), { do: 'bomb' as const }, { do: 'extract' as const }];
}

/** Supplies on the ground from the start: layout character → prop type (weapon crates on W unless the level says otherwise). */
const supplies = (level: Level): Record<string, string> => level.supplies ?? { W: 'arms' };

/** Layout characters that mark mission spots (not walls, props or creatures). */
const MARKS = new Set(['S', 'B', 'X', 'Z', 'K', 'Y', 'Q', 'W']);

function parse(level: Level): Parsed {
  const height = level.layout.length;
  const width = Math.max(...level.layout.map((r) => r.length));
  const terrain = new Uint8Array(width * height);
  const steps = levelSteps(level);
  const doorChars = new Set(['D', ...steps.filter((s) => s.do === 'switches' && s.opens).map((s) => s.opens!)]);
  const markChars = new Set([...MARKS, ...Object.keys(supplies(level)), ...steps.flatMap((s) => [s.at, s.to]).filter((c): c is string => !!c)]);
  const starts: { x: number; y: number }[] = [];
  const marks: Record<string, Vec[]> = {};
  const props: Parsed['props'] = [];
  const creatures: Parsed['creatures'] = [];
  const nests: { x: number; y: number }[] = [];
  const crevices: { x: number; y: number }[] = [];
  level.layout.forEach((row, y) => {
    for (let x = 0; x < width; x++) {
      const ch = row[x] ?? '#';
      const c = { x: x + 0.5, y: y + 0.5 };
      if (ch === '#') terrain[y * width + x] = 1;
      else if (ch >= '1' && ch <= '4') starts[Number(ch) - 1] = c;
      else if (doorChars.has(ch)) props.push({ type: 'door', tx: x, ty: y, group: ch });
      else if (level.creatures[ch]) creatures.push({ type: level.creatures[ch]!, ...c, ch });
      else if (markChars.has(ch)) (marks[ch] ??= []).push(c);
      else if (ch === 'r') props.push({ type: 'rocks', tx: x, ty: y });
      else if (ch === 'c' && row[x - 1] !== 'c') props.push({ type: 'cover', tx: x, ty: y });
      else if (ch === 'x') props.push({ type: 'crate', tx: x, ty: y });
      else if (ch === 'g') props.push({ type: 'gas', tx: x, ty: y });
      else if (ch === 'H') props.push({ type: 'hive', tx: x, ty: y });
      else if (ch === 'n') nests.push(c);
      else if (ch === 'v') crevices.push(c);
    }
  });
  if (starts.length !== 4 || starts.some((s) => !s)) throw new Error('a level needs hero starts 1, 2, 3 and 4');
  for (const st of steps) {
    const need = st.do === 'hunt' ? null : st.do === 'survive' ? (st.at ?? null) : (st.at ?? DEFAULT_AT[st.do]);
    if (need && !marks[need]?.length) throw new Error(`step ${st.do}: no '${need}' on the map`);
    if (st.do === 'carry' && !marks[st.to ?? 'Y']?.length) throw new Error(`step carry: no '${st.to ?? 'Y'}' (where it goes) on the map`);
    if (st.do === 'hunt' && !creatures.some((c) => c.ch === st.target)) throw new Error(`step hunt: no creature '${st.target ?? ''}' on the map`);
  }
  // The creatures' seat is listed at the bomb site or the way out (it has no base).
  const anchor = marks.B?.[0] ?? marks.X?.[0] ?? { x: width / 2, y: height / 2 };
  const map: GameMap = { width, height, terrain, starts: [...starts, anchor], points: [] };
  if (level.ground) map.ground = groundOf(level.ground, width, height);
  return { map, starts, marks, props, creatures, nests, crevices };
}

/** Where each kind of step is on the map unless the step says (layout character). */
const DEFAULT_AT: Record<LevelStep['do'], string> = { switches: 'S', bomb: 'B', hold: 'Z', carry: 'K', hunt: '', collect: 'Q', extract: 'X', survive: '' };

/** A level's floor looks as the map keeps them: the ground names, and an index per tile. */
export function groundOf(g: NonNullable<Level['ground']>, width: number, height: number): NonNullable<GameMap['ground']> {
  const names = [g.default, ...new Set(Object.values(g.key ?? {}))].filter((n, i, a) => a.indexOf(n) === i);
  const tiles = new Uint8Array(width * height);
  (g.layout ?? []).forEach((row, y) => {
    for (let x = 0; x < width && y < height; x++) {
      const id = g.key?.[row[x] ?? ''];
      if (id) tiles[y * width + x] = names.indexOf(id);
    }
  });
  return { names, tiles };
}

/** A fresh mission: the level, four heroes, the creatures placed. */
/** What a mission can start with beyond its level (v0.60): upgrades every hero carries in (a campaign's kit). */
export interface MissionStart {
  /** Talent ids, the same for all four heroes; ids the content does not have are left out. */
  talents?: string[];
}

export function createMission(level: Level, content: Content, seed = 1, humans: PlayerId[] = [0], start: MissionStart = {}): GameState {
  const parsed = parse(level);
  const { map, starts, props, creatures, nests, crevices } = parsed;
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
  const doorGroups: Record<string, EntityId[]> = {};
  for (const p of props) {
    if (!content.props[p.type]) continue;
    const placed = placeProp(state, p.type, p.tx, p.ty);
    if (placed && p.group) (doorGroups[p.group] ??= []).push(placed.id);
  }
  const steps = levelSteps(level);
  for (const st of steps) for (const k of st.waves?.kinds ?? []) if (!content.units[k]) throw new Error(`step ${st.do}: unknown creature ${k} in its waves`);
  for (const [mark, kind] of Object.entries(level.supplies ?? {})) {
    if (mark.length !== 1) throw new Error(`supplies: '${mark}' must be one character of the layout`);
    if (!content.props[kind]?.drop) throw new Error(`supplies: '${mark}' lays ${kind}, which is not a prop with a drop`);
  }
  const mission: Mission = {
    phase: PHASE[steps[0]!.do],
    steps: steps.map((st) => ({ do: st.do, text: st.text ?? '', ...(st.opens ? { opens: st.opens } : {}), ...(st.waves ? { waves: { ...st.waves, kinds: [...st.waves.kinds] } } : {}) })),
    step: 0,
    doorGroups,
    objectives: stepObjectives(state, level, steps, parsed),
    squad: [...SQUAD_SEATS],
    creatures: CREATURE_SEAT,
    hero: level.hero,
    respawn: Math.round(level.respawn * TICK_RATE),
    bombTimer: Math.round(level.bombTimer * TICK_RATE),
    bombAt: null,
    begun: !level.waitForOrders,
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
    ...(level.downed ? { downed: downedRule(level)! } : {}),
    ...(level.growth ? { growth: { xp: 0, level: 1, levels: [...level.growth.levels], pool: level.growth.pool.filter((t) => content.talents[t]), step: level.growth.step ?? 0 } } : {}),
    tally: { kills: SQUAD_SEATS.map(() => 0) },
    ...(level.leaderFirst ? { leaderFirst: true } : {}),
  };
  state.mission = mission;
  // Supplies the level lays out (weapon crates, first-aid kits): on the ground from the start.
  for (const [mark, kind] of Object.entries(supplies(level)).sort(([a], [b]) => (a < b ? -1 : 1))) layPickups(state, kind, parsed.marks[mark] ?? []);
  // Carried in (a campaign's kit): every seat the same, none favoured.
  const carried = (start.talents ?? []).filter((t) => typeof t === 'string' && !!content.talents[t]);
  SQUAD_SEATS.forEach((pid, i) => {
    const h = content.heroes[level.hero]!;
    // The level's kit (v0.60): talents everyone starts with here; then what was carried in.
    const kit = (level.growth?.kit ?? []).filter((t) => content.talents[t]);
    state.players[pid]!.hero = { id: level.hero, level: 1, xp: 0, talents: [...kit, ...carried.filter((t) => !kit.includes(t))], unitId: null, respawnAt: null, readyAt: h.skills.map(() => 0) };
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
    for (const o of mission.objectives) if (o.kind === 'hunt' && steps[o.step]!.target === c.ch) o.targets!.push(u.id);
  }
  updateFog(state);
  return state;
}

/** What each kind of step is called while it runs. */
const PHASE: Record<LevelStep['do'], MissionPhase> = { switches: 'door', bomb: 'bomb', extract: 'extract', hold: 'hold', carry: 'carry', hunt: 'hunt', collect: 'collect', survive: 'survive' };

/** The spots of every step, in order (a hunt's targets are filled in as its creatures are placed). */
function stepObjectives(state: GameState, level: Level, steps: LevelStep[], parsed: Parsed): MissionObjective[] {
  const out: MissionObjective[] = [];
  const add = (step: number, kind: MissionObjective['kind'], at: Vec, radius: number, hold: number, extra: Partial<MissionObjective> = {}): void => {
    out.push({ id: state.nextId++, kind, step, x: at.x, y: at.y, radius, hold, progress: 0, by: 0, byHp: 0, slowUntil: 0, done: false, ...extra });
  };
  const sec = (s: number): number => Math.round(s * TICK_RATE);
  steps.forEach((st, i) => {
    const spots = parsed.marks[st.at ?? DEFAULT_AT[st.do]] ?? [];
    if (st.do === 'switches') for (const p of spots) add(i, 'switch', p, st.radius ?? level.reach.switch, sec(level.switchHold));
    else if (st.do === 'bomb') add(i, 'bomb', spots[0]!, st.radius ?? level.reach.bomb, sec(level.bombHold));
    else if (st.do === 'extract') add(i, 'extract', spots[0]!, st.radius ?? level.reach.extract, 0);
    else if (st.do === 'hold') add(i, 'hold', spots[0]!, st.radius ?? 3, sec(st.seconds ?? 30));
    else if (st.do === 'survive') add(i, 'survive', spots[0] ?? middle(parsed.starts), st.radius ?? 3, sec(st.seconds ?? 30));
    else if (st.do === 'collect') for (const p of spots) add(i, 'sample', p, st.radius ?? level.reach.switch, sec(st.seconds ?? 0));
    else if (st.do === 'carry') {
      for (const p of spots) add(i, 'cargo', p, level.reach.bomb, 0, { carrier: 0 });
      add(i, 'drop', parsed.marks[st.to ?? 'Y']![0]!, st.radius ?? level.reach.extract, 0);
    } else {
      const first = parsed.creatures.find((c) => c.ch === st.target)!;
      add(i, 'hunt', first, 1, 0, { targets: [] });
    }
  });
  return out;
}

/** The middle of some spots (where the squad starts: a survive step's mark on the map). */
function middle(ps: Vec[]): Vec {
  let x = 0, y = 0;
  for (const p of ps) { x += p.x; y += p.y; }
  return { x: x / ps.length, y: y / ps.length };
}

/** Which objectives can be worked now: the current step's, until done. */
export function objectiveActive(m: Mission, o: MissionObjective): boolean {
  return !o.done && o.step === m.step && m.phase !== 'won' && m.phase !== 'lost';
}

/** Start the mission's clock (once): waves and the hunter count from now. */
export function beginMission(state: GameState): void {
  const m = state.mission;
  if (!m || m.begun) return;
  m.begun = true;
  m.nextWave += state.tick;
  m.nextCrevice += state.tick;
  if (m.boss?.at != null) m.boss.at += state.tick;
}

/** Spots a hero is sent to work (the rest are done by being there, or by fighting). */
const WORKED = new Set<MissionObjective['kind']>(['switch', 'bomb', 'cargo', 'sample']);

/**
 * The interact command: the player's hero heads for a mission spot to work it (a switch, the
 * bomb, a sample, cargo to pick up). Given for the cargo it is carrying: it puts it down.
 */
export function startInteract(state: GameState, pid: PlayerId, objectiveId: unknown): 'NO_MISSION' | 'NOT_NOW' | 'NO_HERO' | 'HERO_DEAD' | 'BAD_ARGS' | null {
  const m = state.mission;
  if (!m) return 'NO_MISSION';
  if (typeof objectiveId !== 'number') return 'BAD_ARGS';
  const o = m.objectives.find((x) => x.id === objectiveId);
  if (!o) return 'NO_MISSION';
  if (!objectiveActive(m, o) || !WORKED.has(o.kind)) return 'NOT_NOW';
  const h = state.players[pid]?.hero;
  if (!h) return 'NO_HERO';
  const u = h.unitId !== null ? getUnit(state, h.unitId) : undefined;
  if (!u || u.hp <= 0) return 'HERO_DEAD';
  if (o.kind === 'cargo' && o.carrier) {
    if (o.carrier !== u.id) return 'NOT_NOW';
    putDown(u, o);
    return null;
  }
  if (u.carrying) return 'NOT_NOW';
  u.order = { type: 'interact', objectiveId: o.id, x: o.x, y: o.y, reach: Math.max(0.3, o.radius - 0.4) };
  beginMission(state);
  u.targetId = null;
  resetMotion(u);
  return null;
}

function putDown(u: Unit, o: MissionObjective): void {
  o.carrier = 0;
  o.x = u.x;
  o.y = u.y;
  u.carrying = undefined;
}

function heroUnits(state: GameState): Unit[] {
  const m = state.mission!;
  const out: Unit[] = [];
  for (const pid of m.squad) {
    const id = state.players[pid]?.hero?.unitId;
    const u = id != null ? getUnit(state, id) : undefined;
    if (u && u.hp > 0 && !u.downed) out.push(u);
  }
  return out;
}

/** Who works the switches and the bomb: a hero with an interact order at the spot, its hp then. */
function assignWorkers(state: GameState, m: Mission, heroes: Unit[]): void {
  for (const o of m.objectives) {
    if (!objectiveActive(m, o) || !(o.kind === 'switch' || o.kind === 'bomb' || (o.kind === 'sample' && o.hold > 0))) { o.by = 0; continue; }
    let worker = o.by ? heroes.find((u) => u.id === o.by) : undefined;
    if (worker && !(worker.order.type === 'interact' && worker.order.objectiveId === o.id && near(worker, o))) worker = undefined;
    // Hit while working: it keeps at it, at half speed for a moment (v0.48; it used to stop).
    if (worker && worker.hp < o.byHp) o.slowUntil = state.tick + m.hurtSlow;
    if (!worker) worker = heroes.find((u) => u.order.type === 'interact' && u.order.objectiveId === o.id && near(u, o));
    o.by = worker ? worker.id : 0;
    o.byHp = worker ? worker.hp : 0;
  }
}

/** Each tick: work on the current step, move on when it is done, the bomb, winning and losing. */
export function updateMission(state: GameState): void {
  const m = state.mission;
  if (!m || m.phase === 'won' || m.phase === 'lost') return;
  const heroes = heroUnits(state);
  updateDowned(state);
  assignWorkers(state, m, heroes);
  updatePickups(state, heroes);
  const mine = m.objectives.filter((o) => o.step === m.step);
  const done = STEP[m.phase]?.(state, m, mine, heroes) ?? false;
  if (done) { nextStep(m, heroes); if (m.growth) squadXp(state, m.growth.step); }
  const won = (): boolean => (m.phase as MissionPhase) === 'won';
  if (!won() && m.bombAt !== null && state.tick >= m.bombAt) m.phase = 'lost';
  // Everyone down at once: lost.
  if (!won() && heroes.length === 0) m.phase = 'lost';
  if (won() || (m.phase as MissionPhase) === 'lost') {
    state.over = true;
    state.winner = won() ? m.squad[0]! : m.creatures;
  }
}

type StepRun = (state: GameState, m: Mission, mine: MissionObjective[], heroes: Unit[]) => boolean;

/** How each kind of step goes; true once it is done. */
const STEP: Partial<Record<MissionPhase, StepRun>> = {
  door(state, m, mine) {
    const sw = mine.filter((o) => o.kind === 'switch');
    // The switches only turn while every one of them is held at once; let one go and they reset.
    // Any switch slowed by a hit slows them all (they only turn together).
    if (sw.every((o) => o.by)) { const slow = sw.some((o) => state.tick < o.slowUntil); if (!slow || state.tick % 2 === 0) for (const o of sw) o.progress++; }
    else for (const o of sw) o.progress = 0;
    if (!sw.every((o) => o.progress >= o.hold)) return false;
    for (const o of sw) { o.done = true; o.by = 0; }
    openDoors(state, m.doorGroups[m.steps[m.step]!.opens ?? 'D'] ?? []);
    return true;
  },
  bomb(state, m, mine) {
    const b = mine.find((o) => o.kind === 'bomb')!;
    if (b.by && (state.tick >= b.slowUntil || state.tick % 2 === 0)) b.progress++;
    if (b.progress < b.hold) return false;
    b.done = true;
    b.by = 0;
    m.bombAt = state.tick + m.bombTimer;
    // Planting is loud: every nest knows where the squad was.
    m.lastSeen = { x: b.x, y: b.y, tick: state.tick };
    return true;
  },
  extract(_state, _m, mine, heroes) {
    const x = mine.find((o) => o.kind === 'extract')!;
    if (!(heroes.length > 0 && heroes.every((u) => near(u, x)))) return false;
    x.done = true;
    return true;
  },
  hold(state, m, mine, heroes) {
    const z = mine[0]!;
    const inside = heroes.some((u) => near(u, z));
    const foes = state.units.some((u) => u.owner === m.creatures && u.hp > 0 && !u.burrowed && near(u, z));
    // Held while a hero stands in it and no creature does; the creatures hear it (every second).
    if (inside && !foes) z.progress++;
    if (inside && state.tick % TICK_RATE === 0) m.lastSeen = { x: z.x, y: z.y, tick: state.tick };
    if (z.progress < z.hold) return false;
    z.done = true;
    return true;
  },
  collect(state, _m, mine, heroes) {
    for (const o of mine) {
      if (o.done) continue;
      // Picked up by walking over it, or (with `seconds`) worked like the bomb: slowed by hits.
      if (o.hold === 0) { if (heroes.some((u) => near(u, o))) o.done = true; continue; }
      if (o.by && (state.tick >= o.slowUntil || state.tick % 2 === 0)) o.progress++;
      if (o.progress >= o.hold) { o.done = true; o.by = 0; const w = heroes.find((u) => u.order.type === 'interact' && u.order.objectiveId === o.id); if (w) w.order = { type: 'idle' }; }
    }
    return mine.every((o) => o.done);
  },
  survive(_state, m, mine) {
    // Nothing to do but last: the clock runs once the mission has begun.
    const o = mine[0]!;
    if (m.begun) o.progress++;
    if (o.progress < o.hold) return false;
    o.done = true;
    return true;
  },
  carry: carryStep,
  hunt(state, _m, mine) {
    const o = mine[0]!;
    const alive = (o.targets ?? []).map((id) => getUnit(state, id)).filter((u): u is Unit => !!u && u.hp > 0);
    if (alive.length) { o.x = alive[0]!.x; o.y = alive[0]!.y; return false; }
    o.done = true;
    return true;
  },
};

/** Cargo: a hero at it with an interact order picks it up; it goes where the carrier goes, and is in at the drop. */
function carryStep(_state: GameState, _m: Mission, mine: MissionObjective[], heroes: Unit[]): boolean {
  const drop = mine.find((o) => o.kind === 'drop')!;
  for (const o of mine) {
    if (o.kind !== 'cargo' || o.done) continue;
    if (o.carrier) {
      const u = heroes.find((h) => h.id === o.carrier);
      // The carrier fell: it lies where it was dropped.
      if (!u) { o.carrier = 0; continue; }
      o.x = u.x;
      o.y = u.y;
      if (near(u, drop)) { o.done = true; o.carrier = 0; u.carrying = undefined; }
      continue;
    }
    const u = heroes.find((h) => !h.carrying && h.order.type === 'interact' && h.order.objectiveId === o.id && near(h, o));
    if (u) { o.carrier = u.id; u.carrying = o.id; u.order = { type: 'idle' }; u.targetId = null; }
  }
  if (!mine.every((o) => o.kind !== 'cargo' || o.done)) return false;
  drop.done = true;
  return true;
}

/** On to the next step (or won after the last); heroes busy at a spot are freed. */
function nextStep(m: Mission, heroes: Unit[]): void {
  for (const u of heroes) if (u.order.type === 'interact') u.order = { type: 'idle' };
  m.step++;
  const st = m.steps[m.step];
  m.phase = st ? PHASE[st.do] : 'won';
}

function near(u: Unit, o: MissionObjective): boolean {
  const dx = u.x - o.x, dy = u.y - o.y;
  return dx * dx + dy * dy <= o.radius * o.radius;
}

function openDoors(state: GameState, ids: EntityId[]): void {
  for (const p of state.props) if (ids.includes(p.id)) p.hp = 0;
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
