import { BUILDINGS, CAPTURE, ECONOMY, UNITS, type BuildingType, type Stance, type UnitType } from './config';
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
    const o: ObsUnit = { id: u.id, type: u.type, owner: u.owner, x: u.x, y: u.y, hp: u.hp, maxHp: UNITS[u.type].hp };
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
    const def = BUILDINGS[b.type];
    const o: ObsBuilding = {
      id: b.id, type: b.type, owner: b.owner, tx: b.tx, ty: b.ty, w: b.w, h: b.h,
      maxHp: def.hp, visible: true, hp: b.hp, complete: b.complete,
      buildProgress: def.buildTime ? Math.min(1, b.built / def.buildTime) : 1,
    };
    if (b.pointId !== null) o.pointId = b.pointId;
    if (b.owner === pid) {
      o.queue = [...b.queue];
      const head = b.queue[0];
      o.produceProgress = head ? b.produceProgress / UNITS[head].buildTime : 0;
      o.rally = b.rally ? { ...b.rally } : null;
    }
    buildings.push(o);
    seen.add(b.id);
  }
  for (const m of state.memory[pid]!.values()) {
    if (seen.has(m.id)) continue;
    buildings.push({ ...m, maxHp: BUILDINGS[m.type].hp, visible: false });
  }
  buildings.sort((a, b) => a.id - b.id);

  const pop = populationOf(state, pid);
  return {
    tick: state.tick,
    playerId: pid,
    over: state.over,
    winner: state.winner,
    resources: player.resources,
    incomePerSec: incomePerSecond(state, pid),
    pop: { used: pop.used, queued: pop.queued, cap: ECONOMY.popCap },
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
      progress: p.progress / CAPTURE.max,
      fortified: p.owner !== null && zoneBuildings(state, p.id, p.owner).length > 0,
      paying: p.owner !== null && zoneBuildings(state, p.id, p.owner).some((b) => b.complete && BUILDINGS[b.type].collector),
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
  };
}
