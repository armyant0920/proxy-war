import type { Content } from '../content/types';
import { unitDef, buildingDef, skillDef, heroDef } from './defs';
import { type BuildingType, type HeroId, type SkillTarget, type Stance, type UnitType } from './config';
import { heroOf, maxHp, pendingTalents, skillNumbers } from './heroes';
import { incomePerSecond, zoneBuildings } from './economy';
import { populationOf } from './entities';
import { buildingVisibleTo, pointVisibleTo, unitVisibleTo } from './fog';
import type { EntityId, GameState, Order, PlayerId, ShotEvent, Vec } from './types';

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
  /** Skill effects on it right now (skill ids). */
  buffs?: string[];
}

/** Your own hero (never the enemy's progress). */
export interface ObsHero {
  id: HeroId;
  level: number;
  xp: number;
  /** XP total for the next level; null at the top level. */
  nextXp: number | null;
  talents: string[];
  /** Two talent ids to choose from, when a choice is waiting. */
  talentChoice: [string, string] | null;
  /** The hero unit, or null while it is dead. */
  unitId: EntityId | null;
  /** Ticks until it comes back (while dead). */
  respawnIn: number | null;
  skills: { id: string; name: string; target: SkillTarget; range: number; unlocked: boolean; readyIn: number }[];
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
  /** Static, public map info. Start positions are public, as in most 1v1 RTS maps. */
  map: { width: number; height: number; terrain: Uint8Array; starts: Vec[] };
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
    const o: ObsUnit = { id: u.id, type: u.type, owner: u.owner, x: u.x, y: u.y, hp: u.hp, maxHp: maxHp(state, u) };
    if (unitDef(state, u.type).hero) o.heroLevel = heroOf(state, u)?.level ?? 1;
    if (u.buffs.length) o.buffs = u.buffs.map((b) => b.skill);
    if (u.owner === pid) {
      o.order = { ...u.order };
      o.targetId = u.targetId;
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
  return {
    content: state.content,
    tick: state.tick,
    playerId: pid,
    over: state.over,
    winner: state.winner,
    resources: player.resources,
    incomePerSec: incomePerSecond(state, pid),
    pop: { used: pop.used, queued: pop.queued, cap: state.content.economy.popCap },
    map: {
      width: state.map.width,
      height: state.map.height,
      terrain: state.map.terrain,
      starts: state.map.starts.map((p) => ({ ...p })),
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
    heroPick: state.heroes && !player.hero ? { options: [...state.content.heroIds], until: state.content.heroRules.autoPickAt } : null,
    strikes: state.strikes
      .filter((s) => s.owner === pid || pointVisibleTo(state, s.x, s.y, pid))
      .map((s) => ({ x: s.x, y: s.y, radius: s.radius, landsIn: s.at - state.tick, owner: s.owner, friendlyFire: s.friendlyFire })),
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
    skills: heroDef(state, h.id).skills.map((id, slot) => {
      const def = skillDef(state, id);
      return {
        id, name: def.name, target: def.target, range: skillNumbers(state, h, id).range,
        unlocked: h.level >= def.unlock, readyIn: Math.max(0, h.readyAt[slot]! - state.tick),
      };
    }),
  };
}
