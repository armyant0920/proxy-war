import type { Content } from '../content/types';
import { unitDef, buildingDef, skillDef, heroDef, factionOf } from './defs';
import { type BuildingType, type HeroId, type SkillTarget, type Stance, type UnitType } from './config';
import { heroOf, heroSkills, magazine, maxHp, pendingTalents, shotsLeft, skillNumbers } from './heroes';
import { incomePerSecond, larvaPool, zoneBuildings } from './economy';
import { populationOf } from './entities';
import { buildingVisibleTo, pointVisibleTo, unitVisibleTo } from './fog';
import type { EntityId, GameState, MissionObjective, MissionPhase, Order, PlayerId, ShotEvent, Vec } from './types';
import { allied } from './teams';
import { objectiveActive } from './mission';
import { TICK_RATE } from './config';
import { laneShielded, laneSide } from './lanes';

export interface ObsUnit {
  id: EntityId;
  type: UnitType;
  owner: PlayerId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  /** Own units only. */
  order?: Order;
  targetId?: EntityId | null;
  stance?: Stance;
  detachment?: EntityId | null;
  /** Heroes: level (seen by anyone who sees the hero). */
  heroLevel?: number;
  /** Skill effects on it right now (skill ids, or "status:<id>" for statuses such as status:stun). */
  buffs?: string[];
  /** Being knocked back or dashing (moves on its own). */
  pushed?: boolean;
  /** The way it faces (unit vector). */
  fx: number;
  fy: number;
  /** Winding up a skill: ticks left. */
  casting?: number;
  /** A lurker still buried (seen because someone is close). */
  burrowed?: boolean;
  /** A squad hero down (v0.58.1): ticks until it dies unless got up, and 0..1 of a teammate getting it up. */
  downed?: { in: number; revive: number };
  /** In a dodge roll (v0.59). */
  rolling?: boolean;
  /** Your own hero: what its main weapon is locked on (v0.63), and whether you chose it. */
  lock?: { id: EntityId; own: boolean };
}

/** A destructible obstacle (always visible: it is part of the map). */
export interface ObsProp {
  id: EntityId;
  type: string;
  tx: number;
  ty: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
}

/** A skill shot in flight. */
export interface ObsMissile {
  id: EntityId;
  owner: PlayerId;
  skill: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/** Something about to happen: a grenade in the air, a blast about to go off, a skill wind-up. */
export interface ObsPending {
  id: EntityId;
  kind: 'lob' | 'area' | 'cast';
  owner: PlayerId;
  skill: string;
  /** Where it will happen (for a cast: the caster's spot when it started). */
  x: number;
  y: number;
  /** Aim (unit vector). */
  dx: number;
  dy: number;
  inTicks: number;
  totalTicks: number;
  /** A lob's start. */
  fromX?: number;
  fromY?: number;
  /** An area's shape (show it as a warning). */
  shape?: { shape: 'circle' | 'cone' | 'line'; radius: number; angle?: number; width?: number };
}

/** Your own hero (never the enemy's progress). */
export interface ObsHero {
  id: HeroId;
  level: number;
  xp: number;
  /** XP total for the next level; null at the top level. */
  nextXp: number | null;
  talents: string[];
  /** Talents on offer now: two at some levels (versus), three at each squad level in a mission with growth (v0.55). */
  talentChoice: string[] | null;
  /** The hero unit, or null while it is dead. */
  unitId: EntityId | null;
  /** Ticks until it comes back (while dead). */
  respawnIn: number | null;
  /** Ticks until its next dodge roll (v0.59; 0: ready). */
  rollIn: number;
  /** mag/ammo/reloadIn (v0.58): a skill with a magazine — its size, shots left, ticks until its reload is done (0: not reloading). */
  /** special (v0.58.2): a special weapon picked up (its slot is after the hero's own), and the shots it has left. */
  skills: { id: string; name: string; target: SkillTarget; range: number; unlocked: boolean; readyIn: number; mag?: number; ammo?: number; reloadIn?: number; special?: number }[];
}

/** A strike on its way down that you can see (yours always). */
export interface ObsStrike {
  x: number;
  y: number;
  radius: number;
  landsIn: number;
  owner: PlayerId;
  friendlyFire: boolean;
}

export interface ObsDetachment {
  id: EntityId;
  name: string;
  mission: string;
  share: number;
  unitIds: EntityId[];
}

export interface ObsBuilding {
  id: EntityId;
  type: BuildingType;
  owner: PlayerId;
  tx: number;
  ty: number;
  w: number;
  h: number;
  maxHp: number;
  /** False for an enemy building remembered under fog: only its last known shape is known. */
  visible: boolean;
  hp?: number;
  complete?: boolean;
  buildProgress?: number; // 0..1
  /** Own buildings only. */
  queue?: UnitType[];
  produceProgress?: number; // 0..1 for queue[0]
  /** A hatching building: 0..1 for each egg of `queue` (they all hatch at once). */
  eggs?: number[];
  rally?: Vec | null;
  /** The point whose zone it stands in. */
  pointId?: EntityId | null;
}

export interface ObsPoint {
  id: EntityId;
  x: number;
  y: number;
  owner: PlayerId | null;
  progressOwner: PlayerId | null;
  progress: number; // 0..1
  /** The owner has buildings in its zone, so it cannot be captured (public, like the owner). The buildings themselves are under fog. */
  fortified: boolean;
  /** It pays its owner: a finished collector stands in the zone. Public. */
  paying: boolean;
}

export interface Observation {
  /** The game's content (same for everyone, fixed for the game). Not sent each tick over the wire. */
  content: Content;
  tick: number;
  playerId: PlayerId;
  over: boolean;
  winner: PlayerId | null;
  resources: number;
  incomePerSec: number;
  pop: { used: number; queued: number; cap: number };
  /** Your faction, and every player's by seat (public, like the map). Keys of content.factions. */
  faction: string;
  factions: string[];
  /** Your larva pool, if your faction hatches (v0.60): how many, the most it holds now, seconds per new one now. */
  larvae?: { have: number; max: number; secondsEach: number };
  /** Static, public map info. Start positions are public, as in most 1v1 RTS maps. */
  map: { width: number; height: number; terrain: Uint8Array; starts: Vec[]; ground?: { names: string[]; tiles: Uint8Array } };
  /** Per tile: 0 unexplored, 1 explored, 2 visible. */
  vision: Uint8Array;
  units: ObsUnit[];
  buildings: ObsBuilding[];
  /** Capture point state is public (like strategic points on a minimap). */
  points: ObsPoint[];
  /** Your side's detachments (never the enemy's). */
  detachments: ObsDetachment[];
  mode: string;
  events: ShotEvent[];
  /** Heroes are on in this game. */
  heroesOn: boolean;
  /** Your hero, once picked. */
  hero: ObsHero | null;
  /** Heroes you can still pick from, and until which tick (then the first is given to you). Empty once picked. */
  heroPick: { options: HeroId[]; until: number } | null;
  strikes: ObsStrike[];
  props: ObsProp[];
  missiles: ObsMissile[];
  pending: ObsPending[];
  /** Players on your side, you included (head-to-head: just you). */
  allies: PlayerId[];
  /** A squad mission: what is to be done and how it goes (public to the squad). */
  mission?: ObsMission;
  /** A lane game (v0.63): the lanes, both sides, the buildings and the waves' clock. */
  lanes?: ObsLanes;
}

/** One building of a lane game: part of the map (where it stands is public), with whether it still stands. */
export interface ObsLaneStructure {
  id: EntityId;
  type: BuildingType;
  role: 'tower' | 'fort' | 'base';
  side: number;
  /** Its lane (-1: the base) and how far out it stands on it (0: the outermost). */
  lane: number;
  tier: number;
  x: number;
  y: number;
  standing: boolean;
  /** It cannot be hurt yet: one further out on its lane (for a base: every fort) still stands. */
  shielded: boolean;
}

export interface ObsLanes {
  name: string;
  /** Each side's heroes by place (v0.64): seat `i` of either side plays `roster[i]`. */
  roster: string[];
  /** Your side (0 or 1), and both sides: their heroes' seats, their troops' seat, where their heroes come back. */
  side: number;
  sides: { heroes: PlayerId[]; army: PlayerId; spawn: Vec }[];
  /** Each lane's waypoints from side 0's base to side 1's, and the lane that is its mirror image. */
  lanes: { name: string; path: Vec[]; mirror: number }[];
  structures: ObsLaneStructure[];
  /** Waves sent so far, and seconds until the next. */
  wave: number;
  nextWaveIn: number;
  /** Seats played by a person. */
  humans: PlayerId[];
  /** Your side's fallen heroes: seconds until each comes back. */
  returning: { player: PlayerId; inSeconds: number }[];
  /** Every hero's level by seat (seen on the scoreboard, as in such games). */
  levels: Record<number, number>;
  /** Per side: enemy troops, heroes and buildings brought down. */
  tally: { troops: number[]; heroes: number[]; structures: number[] };
  /** Once it is over: the side that won (null: both bases fell together). */
  winner?: number | null;
}

export interface ObsObjective {
  id: EntityId;
  /** See MissionObjective (switch, bomb, extract, hold, cargo, drop, sample, hunt). */
  kind: MissionObjective['kind'];
  /** The step it belongs to (see ObsMission.step). */
  step: number;
  x: number;
  y: number;
  radius: number;
  /** sample: taken by working it for a while (absent: by walking over it). */
  timed?: boolean;
  /** cargo: the hero carrying it (absent: on the ground). */
  carrier?: EntityId;
  /** 0..1 of the work done. */
  progress: number;
  /** The hero working it now (0: nobody). */
  by: EntityId;
  done: boolean;
  /** Can be worked now. */
  active: boolean;
  /** The worker was just hit: the work goes at half speed for a moment (v0.48). */
  slowed?: boolean;
  /** hold, survive: seconds still to go (v0.60). */
  left?: number;
}

export interface ObsMission {
  phase: MissionPhase;
  /** The step now (counted from 0), how many there are, and what the squad is told about it (may be empty). */
  step: { at: number; of: number; text: string };
  objectives: ObsObjective[];
  /** Seconds until the planted bomb goes off (null before planting). */
  bombIn: number | null;
  squad: PlayerId[];
  /** Fallen squad heroes: seconds until each comes back. */
  returning: { player: PlayerId; inSeconds: number }[];
  /** The hunter: how often it has fallen, and seconds until it comes (back) (null: on the field or none). */
  hunter?: { falls: number; comesIn: number | null };
  /** The mission's clock is running (false: the level waits for the leader's first order). */
  begun: boolean;
  /** Built nests: how many still stand, of how many (absent: the level has none). */
  nests?: { left: number; total: number };
  /** Cracks in the ground that let out a few wandering creatures now and then (part of the map: always shown). */
  crevices?: Vec[];
  /** Supplies on the ground (v0.55.1; what left them, a prop type: its `drop` says what they give), and the last taken. */
  pickups?: { id: EntityId; kind: string; x: number; y: number }[];
  taken?: { by: PlayerId; kind: string; tick: number };
  /** Squad growth in this mission (v0.55): level, XP, XP the level started at, XP the next level needs (null: the top). */
  growth?: { level: number; xp: number; from: number; next: number | null };
  /** Creatures each squad seat brought down, in `squad` order (v0.60). */
  kills: number[];
}

/**
 * Everything a player is allowed to know. The client renders only this;
 * later the server will send only this. Enemy units outside vision are absent.
 */
export function observe(state: GameState, pid: PlayerId): Observation {
  const player = state.players[pid]!;
  const units: ObsUnit[] = [];
  for (const u of state.units) {
    if (u.hp <= 0) continue;
    if (!unitVisibleTo(state, u, pid)) continue;
    const o: ObsUnit = { id: u.id, type: u.type, owner: u.owner, x: u.x, y: u.y, hp: u.hp, maxHp: maxHp(state, u), fx: u.fx, fy: u.fy };
    if (u.burrowed) o.burrowed = true;
    if ((u.rollUntil ?? 0) > state.tick) o.rolling = true;
    if (u.downed && state.mission?.downed) o.downed = { in: Math.max(0, u.downed.until - state.tick), revive: Math.min(1, u.downed.progress / Math.max(1, state.mission.downed.revive)) };
    if (unitDef(state, u.type).hero) o.heroLevel = heroOf(state, u)?.level ?? 1;
    if (u.buffs.length) o.buffs = u.buffs.map((b) => b.skill);
    if (u.push) o.pushed = true;
    if (u.busyUntil > state.tick) o.casting = u.busyUntil - state.tick;
    // A squad mission: teammates know what each other is doing (as over the radio).
    if (u.owner !== pid && state.mission && allied(state, u.owner, pid)) o.order = { ...u.order };
    if (u.owner === pid) {
      o.order = { ...u.order };
      o.targetId = u.targetId;
      if (u.lock) o.lock = { id: u.lock.id, own: u.lock.own };
      o.stance = u.stance;
      o.detachment = u.detachment;
    }
    units.push(o);
  }

  const buildings: ObsBuilding[] = [];
  const seen = new Set<EntityId>();
  for (const b of state.buildings) {
    if (b.hp <= 0) continue;
    if (!buildingVisibleTo(state, b, pid)) continue;
    const def = buildingDef(state, b.type);
    const o: ObsBuilding = {
      id: b.id, type: b.type, owner: b.owner, tx: b.tx, ty: b.ty, w: b.w, h: b.h,
      maxHp: def.hp, visible: true, hp: b.hp, complete: b.complete,
      buildProgress: def.buildTime ? Math.min(1, b.built / def.buildTime) : 1,
    };
    if (b.pointId !== null) o.pointId = b.pointId;
    if (b.owner === pid) {
      o.queue = [...b.queue];
      const head = b.queue[0];
      o.produceProgress = head ? b.produceProgress / unitDef(state, head).buildTime : 0;
      if (def.hatch) {
        o.eggs = b.queue.map((t, i) => Math.min(1, (b.eggs?.[i] ?? 0) / Math.max(1, unitDef(state, t).buildTime)));
        o.produceProgress = o.eggs.length ? Math.max(...o.eggs) : 0;
      }
      o.rally = b.rally ? { ...b.rally } : null;
    }
    buildings.push(o);
    seen.add(b.id);
  }
  for (const m of state.memory[pid]!.values()) {
    if (seen.has(m.id)) continue;
    buildings.push({ ...m, maxHp: buildingDef(state, m.type).hp, visible: false });
  }
  buildings.sort((a, b) => a.id - b.id);

  const pop = populationOf(state, pid);
  const pool = larvaPool(state, pid);
  return {
    content: state.content,
    tick: state.tick,
    playerId: pid,
    over: state.over,
    winner: state.winner,
    resources: player.resources,
    incomePerSec: incomePerSecond(state, pid),
    pop: { used: pop.used, queued: pop.queued, cap: state.content.economy.popCap },
    faction: player.faction,
    factions: state.players.map((p) => p.faction),
    ...(pool ? { larvae: { have: pool.have, max: pool.max, secondsEach: pool.ticksEach / TICK_RATE } } : {}),
    map: {
      width: state.map.width,
      height: state.map.height,
      terrain: state.map.terrain,
      starts: state.map.starts.map((p) => ({ ...p })),
      ...(state.map.ground ? { ground: state.map.ground } : {}),
    },
    vision: state.vision[pid]!.slice(),
    units,
    buildings,
    points: state.points.map((p) => ({
      id: p.id, x: p.x, y: p.y, owner: p.owner, progressOwner: p.progressOwner,
      progress: p.progress / state.content.capture.max,
      fortified: p.owner !== null && zoneBuildings(state, p.id, p.owner).length > 0,
      paying: p.owner !== null && zoneBuildings(state, p.id, p.owner).some((b) => b.complete && buildingDef(state, b.type).collector),
    })),
    detachments: state.detachments
      .filter((d) => d.owner === pid)
      .map((d) => ({
        id: d.id,
        name: d.name,
        mission: d.mission,
        share: d.share,
        unitIds: state.units.filter((u) => u.hp > 0 && u.detachment === d.id).map((u) => u.id),
      })),
    mode: state.mode,
    events: state.events.filter(
      (e) => pointVisibleTo(state, e.x1, e.y1, pid) || pointVisibleTo(state, e.x2, e.y2, pid),
    ),
    heroesOn: state.heroes,
    hero: observeHero(state, pid),
    heroPick: state.heroes && !player.hero ? { options: [...factionOf(state, pid).heroes], until: state.content.heroRules.autoPickAt } : null,
    strikes: state.strikes
      .filter((s) => s.owner === pid || pointVisibleTo(state, s.x, s.y, pid))
      .map((s) => ({ x: s.x, y: s.y, radius: s.radius, landsIn: s.at - state.tick, owner: s.owner, friendlyFire: s.friendlyFire })),
    props: state.props.map((p) => ({ id: p.id, type: p.type, tx: p.tx, ty: p.ty, w: p.w, h: p.h, hp: p.hp, maxHp: p.maxHp })),
    missiles: state.missiles
      .filter((m) => m.owner === pid || pointVisibleTo(state, m.x, m.y, pid))
      .map((m) => ({ id: m.id, owner: m.owner, skill: m.skill, x: m.x, y: m.y, dx: m.dx, dy: m.dy })),
    pending: state.pending
      .filter((p) => p.kind !== 'then' && (p.owner === pid || pointVisibleTo(state, p.x, p.y, pid) || (p.fromX !== undefined && pointVisibleTo(state, p.fromX, p.fromY!, pid))))
      .map((p) => ({
        id: p.id, kind: p.kind as 'lob' | 'area' | 'cast', owner: p.owner, skill: p.skill, x: p.x, y: p.y, dx: p.dx, dy: p.dy,
        inTicks: p.at - state.tick, totalTicks: p.at - p.born,
        ...(p.fromX !== undefined ? { fromX: p.fromX, fromY: p.fromY } : {}),
        ...(p.shape ? { shape: { ...p.shape } } : {}),
      })),
    allies: state.players.filter((p) => allied(state, p.id, pid)).map((p) => p.id),
    ...(state.mission ? { mission: observeMission(state) } : {}),
    ...(state.lanes ? { lanes: observeLanes(state, pid) } : {}),
  };
}

function observeLanes(state: GameState, pid: PlayerId): ObsLanes {
  const l = state.lanes!;
  const side = Math.max(0, laneSide(l, pid));
  const levels: Record<number, number> = {};
  for (const s of l.sides) for (const p of s.heroes) levels[p] = state.players[p]?.hero?.level ?? 1;
  return {
    name: l.name,
    side,
    sides: l.sides.map((s) => ({ heroes: [...s.heroes], army: s.army, spawn: { ...s.spawn } })),
    roster: [...l.roster],
    lanes: l.lanes.map((ln) => ({ name: ln.name, path: ln.path.map((p) => ({ ...p })), mirror: ln.mirror })),
    structures: l.structures.map((s) => {
      const b = state.buildings.find((x) => x.id === s.id && x.hp > 0);
      const def = b ? buildingDef(state, b.type) : undefined;
      const at = l.at[s.id]!;
      return { id: s.id, type: at.type, role: s.role, side: s.side, lane: s.lane, tier: s.tier, x: at.x, y: at.y, standing: !!b, shielded: !!b && !!def && laneShielded(state, b) };
    }),
    wave: l.wave,
    nextWaveIn: Math.max(0, (l.nextWave - state.tick) / TICK_RATE),
    humans: [...l.humans],
    returning: l.sides[side]!.heroes
      .map((p) => ({ p, h: state.players[p]?.hero }))
      .filter((x) => x.h && x.h.respawnAt !== null)
      .map((x) => ({ player: x.p, inSeconds: Math.max(0, (x.h!.respawnAt! - state.tick) / TICK_RATE) })),
    levels,
    tally: { troops: [...l.tally.troops], heroes: [...l.tally.heroes], structures: [...l.tally.structures] },
    ...(l.winner !== undefined ? { winner: l.winner } : {}),
  };
}

function observeMission(state: GameState): ObsMission {
  const m = state.mission!;
  return {
    phase: m.phase,
    step: { at: m.step, of: m.steps.length, text: m.steps[m.step]?.text ?? '' },
    objectives: m.objectives.map((o) => ({
      id: o.id, kind: o.kind, step: o.step, x: o.x, y: o.y, radius: o.radius,
      ...(o.carrier ? { carrier: o.carrier } : {}),
      ...(o.kind === 'sample' && o.hold > 0 ? { timed: true } : {}),
      progress: o.hold > 0 ? Math.min(1, o.progress / o.hold) : o.done ? 1 : 0,
      by: o.by, done: o.done, active: objectiveActive(m, o),
      ...(o.by && state.tick < o.slowUntil ? { slowed: true } : {}),
      ...((o.kind === 'hold' || o.kind === 'survive') && !o.done ? { left: Math.max(0, (o.hold - o.progress) / TICK_RATE) } : {}),
    })),
    bombIn: m.bombAt !== null ? Math.max(0, (m.bombAt - state.tick) / TICK_RATE) : null,
    squad: [...m.squad],
    returning: m.squad
      .map((pid) => ({ pid, h: state.players[pid]?.hero }))
      .filter((x) => x.h && x.h.respawnAt !== null)
      .map((x) => ({ player: x.pid, inSeconds: Math.max(0, (x.h!.respawnAt! - state.tick) / TICK_RATE) })),
    ...(m.boss ? { hunter: { falls: m.boss.falls, comesIn: m.boss.at !== null && m.begun ? Math.max(0, (m.boss.at - state.tick) / TICK_RATE) : null } } : {}),
    begun: m.begun,
    ...(m.crevices.length ? { crevices: m.crevices.map((c) => ({ x: c.x, y: c.y })) } : {}),
    ...(m.pickups?.length ? { pickups: m.pickups.map((k) => ({ ...k })) } : {}),
    ...(m.taken ? { taken: { ...m.taken } } : {}),
    ...(m.growth ? { growth: { level: m.growth.level, xp: m.growth.xp, from: m.growth.levels[m.growth.level - 1] ?? 0, next: m.growth.levels[m.growth.level] ?? null } } : {}),
    kills: [...m.tally.kills],
    ...(m.builtNests ? { nests: { left: state.props.filter((p) => p.hp > 0 && state.content.props[p.type]?.nest).length, total: m.builtNests } } : {}),
  };
}

function observeHero(state: GameState, pid: PlayerId): ObsHero | null {
  const h = state.players[pid]?.hero;
  if (!h) return null;
  const next = state.content.heroRules.levels[h.level];
  return {
    id: h.id,
    level: h.level,
    xp: h.xp,
    nextXp: next ?? null,
    talents: [...h.talents],
    talentChoice: pendingTalents(state, h),
    unitId: h.unitId,
    respawnIn: h.respawnAt !== null ? Math.max(0, h.respawnAt - state.tick) : null,
    rollIn: Math.max(0, (h.rollAt ?? 0) - state.tick),
    skills: heroSkills(state, h).map((id, slot) => {
      const def = skillDef(state, id);
      const n = skillNumbers(state, h, id);
      const { mag } = magazine(n as unknown as Record<string, number>);
      const reloadAt = h.reloadAt?.[slot] ?? 0;
      return {
        id, name: def.name, target: def.target, range: n.range,
        unlocked: h.level >= def.unlock || slot >= heroDef(state, h.id).skills.length, readyIn: Math.max(0, (h.readyAt[slot] ?? 0) - state.tick),
        ...(slot >= heroDef(state, h.id).skills.length && h.special ? { special: h.special.shots } : {}),
        ...(mag ? { mag, ammo: shotsLeft(state, h, slot), reloadIn: Math.max(0, reloadAt - state.tick) } : {}),
      };
    }),
  };
}
