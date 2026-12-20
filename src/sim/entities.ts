import { unitDef, buildingDef } from './defs';
import { type BuildingType, type UnitType } from './config';
import { buildingCenter } from './geometry';
import { bodyFits, nearestOpenSpot, tileWalkable } from './map';
import type { Building, EntityId, GameState, PlayerId, Unit, Vec } from './types';

/** lastCombat of a unit that has never fought. */
export const NO_COMBAT = -1_000_000;

export function newId(state: GameState): EntityId {
  return state.nextId++;
}

export function getUnit(state: GameState, id: EntityId): Unit | undefined {
  const u = state.units.find((x) => x.id === id);
  return u && u.hp > 0 ? u : undefined;
}

export function getBuilding(state: GameState, id: EntityId): Building | undefined {
  const b = state.buildings.find((x) => x.id === id);
  return b && b.hp > 0 ? b : undefined;
}

export function getEntity(state: GameState, id: EntityId): Unit | Building | undefined {
  return getUnit(state, id) ?? getBuilding(state, id);
}

export function createUnit(state: GameState, owner: PlayerId, type: UnitType, x: number, y: number): Unit {
  // Faces the middle of the map to begin with (mirrored for the other side).
  let fx = state.map.width / 2 - x;
  let fy = state.map.height / 2 - y;
  const fl = Math.sqrt(fx * fx + fy * fy);
  if (fl > 1e-6) {
    fx /= fl;
    fy /= fl;
  } else {
    fx = owner === 0 ? 1 : -1;
    fy = 0;
  }
  const u: Unit = {
    id: newId(state),
    type,
    owner,
    x,
    y,
    hp: unitDef(state, type).hp,
    order: { type: 'idle' },
    targetId: null,
    cooldown: 0,
    path: null,
    pathIndex: 0,
    pathGoal: null,
    repathCooldown: 0,
    stuckTicks: 0,
    bestDist: Infinity,
    stance: 'defensive',
    detachment: null,
    radius: unitDef(state, type).radius,
    lastCombat: NO_COMBAT,
    buffs: [],
    dash: null,
    push: null,
    busyUntil: 0,
    fx,
    fy,
  };
  state.units.push(u);
  return u;
}

/** Footprint is on the map, on ground, and free of buildings. */
export function footprintFree(state: GameState, tx: number, ty: number, w: number, h: number): boolean {
  for (let y = ty; y < ty + h; y++) for (let x = tx; x < tx + w; x++) if (!tileWalkable(state, x, y)) return false;
  return true;
}

export function createBuilding(
  state: GameState,
  owner: PlayerId,
  type: BuildingType,
  tx: number,
  ty: number,
  complete: boolean,
): Building {
  const def = buildingDef(state, type);
  const b: Building = {
    id: newId(state),
    type,
    owner,
    tx,
    ty,
    w: def.w,
    h: def.h,
    hp: complete ? def.hp : Math.max(1, Math.round(def.hp * 0.1)),
    built: complete ? def.buildTime : 0,
    complete,
    queue: [],
    produceProgress: 0,
    rally: null,
    pointId: null,
    cooldown: 0,
    targetId: null,
  };
  for (let y = ty; y < ty + def.h; y++)
    for (let x = tx; x < tx + def.w; x++) state.occupancy[y * state.map.width + x] = b.id;
  state.buildings.push(b);
  // Push any unit whose body overlaps the footprint out of it (not only those
  // whose center is inside: a body straddling the edge would be stuck).
  for (const u of state.units) {
    if (u.hp <= 0) continue;
    const near = u.x > tx - 1 && u.x < tx + def.w + 1 && u.y > ty - 1 && u.y < ty + def.h + 1;
    if (near && !bodyFits(state, u.x, u.y, unitDef(state, u.type).radius)) {
      const p = nearestOpenSpot(state, u.x, u.y);
      if (p) {
        u.x = p.x;
        u.y = p.y;
      }
      u.path = null;
    }
  }
  return b;
}

export function removeBuildingFootprint(state: GameState, b: Building): void {
  for (let y = b.ty; y < b.ty + b.h; y++)
    for (let x = b.tx; x < b.tx + b.w; x++) {
      const i = y * state.map.width + x;
      if (state.occupancy[i] === b.id) state.occupancy[i] = 0;
    }
}

/** Spawn point next to a building, preferring the side facing `toward`. */
export function spawnPointFor(state: GameState, b: Building, toward: Vec | null): Vec {
  const c = buildingCenter(b);
  const dir = toward ?? { x: state.map.width / 2, y: state.map.height / 2 };
  const dx = dir.x - c.x;
  const dy = dir.y - c.y;
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  const reach = Math.max(b.w, b.h) / 2 + 1;
  // Spawn on a tile center so the new unit's body never overlaps a building edge,
  // and never in a pocket sealed off by buildings and rock.
  const p = nearestOpenSpot(state, c.x + (dx / len) * reach, c.y + (dy / len) * reach);
  return p ?? { x: c.x, y: b.ty + b.h + 0.5 };
}

export function populationOf(state: GameState, pid: PlayerId): { used: number; queued: number } {
  let used = 0;
  for (const u of state.units) if (u.owner === pid && u.hp > 0) used += unitDef(state, u.type).pop;
  let queued = 0;
  for (const b of state.buildings) if (b.owner === pid && b.hp > 0) for (const t of b.queue) queued += unitDef(state, t).pop;
  return { used, queued };
}
