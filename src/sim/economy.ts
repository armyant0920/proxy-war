import { unitDef, buildingDef, factionOf } from './defs';
import type { BuildingDef, UnitType } from '../content/types';
import { TICK_RATE } from './config';
import { createUnit, spawnPointFor } from './entities';
import { dist } from './geometry';
import { nearestFreeSpot, nearestWalkable } from './map';
import type { Building, EntityId, GameState, PlayerId, Unit } from './types';

export function updateConstruction(state: GameState): void {
  for (const b of state.buildings) {
    if (b.hp <= 0 || b.complete) continue;
    const def = buildingDef(state, b.type);
    b.built++;
    b.hp = Math.min(def.hp, b.hp + (def.hp * 0.9) / def.buildTime);
    if (b.built >= def.buildTime) b.complete = true;
  }
}

/** A hatching building of the player's that is up (the first by id): its numbers run the pool. */
function hatchOf(state: GameState, pid: PlayerId): NonNullable<BuildingDef['hatch']> | null {
  for (const b of state.buildings) {
    if (b.owner !== pid || b.hp <= 0 || !b.complete) continue;
    const h = buildingDef(state, b.type).hatch;
    if (h) return h;
  }
  return null;
}

/**
 * The larva pool (v0.60): how many a player has, the most it can hold now, and ticks per larva
 * at the rate it fills now (the hatching building and each paying point add one per `every`).
 * Null: this player does not hatch (the usual queues).
 */
export function larvaPool(state: GameState, pid: PlayerId): { have: number; max: number; ticksEach: number } | null {
  const p = state.players[pid];
  const h = p?.larvae !== undefined ? hatchOf(state, pid) : null;
  if (!p || !h) return null;
  const paying = payingPoints(state, pid);
  return { have: p.larvae!, max: h.max + (h.perPoint ?? 0) * paying, ticksEach: h.every / (1 + paying) };
}

/** Larvae a unit takes from the pool: its pop, at least one. */
export const larvaCost = (state: GameState, t: UnitType): number => Math.max(1, unitDef(state, t).pop);

export function updateLarvae(state: GameState): void {
  for (const p of state.players) {
    if (!p.alive || p.larvae === undefined) continue;
    const h = hatchOf(state, p.id);
    if (!h) continue;
    const paying = payingPoints(state, p.id);
    const max = h.max + (h.perPoint ?? 0) * paying;
    if (p.larvae >= max) { p.larvaProgress = 0; continue; }
    p.larvaProgress = (p.larvaProgress ?? 0) + 1 + paying;
    if (p.larvaProgress >= h.every) { p.larvaProgress -= h.every; p.larvae++; }
  }
}

/** A finished unit steps out of its building (toward the rally point, if one is set). */
function hatchOut(state: GameState, b: Building, t: UnitType): void {
  const spawn = spawnPointFor(state, b, b.rally);
  const u = createUnit(state, b.owner, t, spawn.x, spawn.y);
  if (b.rally) {
    const p = nearestWalkable(state, b.rally.x, b.rally.y);
    if (p) u.order = { type: 'move', x: p.x, y: p.y };
  }
}

/** Steps along the building's front for units that come out together: the spot itself, then one tile either way, two... */
const BROOD_STEPS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5];

/**
 * A hatched unit steps out beside the others, not on top of them: the first free tile along
 * the building's front. (Units on one spot are pushed apart by a rule that knows nothing of
 * sides; mirrored hives would then no longer be mirror images.) The row runs away from the
 * map's middle line for both sides alike, so the two are mirror images.
 */
function broodOut(state: GameState, b: Building, t: UnitType): void {
  const at = spawnPointFor(state, b, b.rally);
  const sign = b.ty + b.h / 2 < state.map.height / 2 || (b.ty + b.h / 2 === state.map.height / 2 && b.tx + b.w / 2 < state.map.width / 2) ? 1 : -1;
  let spot = at;
  for (const k of BROOD_STEPS) {
    const q = nearestFreeSpot(state, at.x, at.y + sign * k);
    if (!q || state.units.some((u) => u.hp > 0 && Math.abs(u.x - q.x) < 0.5 && Math.abs(u.y - q.y) < 0.5)) continue;
    spot = q;
    break;
  }
  const u = createUnit(state, b.owner, t, spot.x, spot.y);
  const r = b.rally ? nearestWalkable(state, b.rally.x, b.rally.y) : null;
  if (r) u.order = { type: 'move', x: r.x, y: r.y };
}

/** Eggs hatch side by side, each on its own clock (in queue order when several finish together). */
function updateEggs(state: GameState, b: Building): void {
  const eggs = b.eggs ?? (b.eggs = []);
  while (eggs.length < b.queue.length) eggs.push(0);
  for (let i = 0; i < b.queue.length; ) {
    eggs[i] = eggs[i]! + 1;
    if (eggs[i]! < unitDef(state, b.queue[i]!).buildTime) { i++; continue; }
    broodOut(state, b, b.queue[i]!);
    b.queue.splice(i, 1);
    eggs.splice(i, 1);
  }
}

export function updateProduction(state: GameState): void {
  for (const b of state.buildings) {
    if (b.hp <= 0 || !b.complete) continue;
    if (buildingDef(state, b.type).hatch) { updateEggs(state, b); continue; }
    const next = b.queue[0];
    if (!next) continue;
    b.produceProgress++;
    if (b.produceProgress < unitDef(state, next).buildTime) continue;
    hatchOut(state, b, next);
    b.queue.shift();
    b.produceProgress = 0;
  }
}

/** Living buildings a player has in a point's zone (in id order). */
export function zoneBuildings(state: GameState, pointId: EntityId, pid?: PlayerId): Building[] {
  return state.buildings.filter((b) => b.pointId === pointId && b.hp > 0 && (pid === undefined || b.owner === pid));
}

/** Points that pay: owned, with a finished collector of ours in the zone. */
export function payingPoints(state: GameState, pid: PlayerId): number {
  let n = 0;
  for (const p of state.points) {
    if (p.owner !== pid) continue;
    if (zoneBuildings(state, p.id, pid).some((b) => b.complete && buildingDef(state, b.type).collector)) n++;
  }
  return n;
}

/** What a side earns per second: its HQ's income plus each paying point's collector (the economy's numbers unless the building has its own). */
export function incomePerSecond(state: GameState, pid: PlayerId): number {
  const eco = state.content.economy;
  let sum = buildingDef(state, factionOf(state, pid).hq).income ?? eco.baseIncomePerSec;
  for (const p of state.points) {
    if (p.owner !== pid) continue;
    const c = zoneBuildings(state, p.id, pid).find((b) => b.complete && buildingDef(state, b.type).collector);
    if (c) sum += buildingDef(state, c.type).income ?? eco.pointIncomePerSec;
  }
  return sum;
}

export function updateIncome(state: GameState): void {
  if (state.tick % TICK_RATE !== 0) return;
  for (const p of state.players) if (p.alive) p.resources += incomePerSecond(state, p.id);
}

/**
 * Capturing is an explicit order. A point advances only when:
 * - units of exactly one player hold a capture order on it, are inside the
 *   circle, standing still and not fighting (rate = their number, capped), and
 * - no enemy unit of any kind is inside the circle (contested = frozen).
 * An enemy-held bar must first be drained to neutral. When the point is fully
 * owned, the capturers go idle (and stay to defend).
 */
export function updateCapture(state: GameState): void {
  for (const cp of state.points) {
    // While the owner has buildings in the zone the point cannot be taken: they
    // must all be destroyed first. Capture orders on it (given before the first
    // one went up) end: those units go idle and defend themselves.
    if (cp.owner !== null && zoneBuildings(state, cp.id, cp.owner).length) {
      for (const u of state.units)
        if (u.hp > 0 && u.order.type === 'capture' && u.order.pointId === cp.id) {
          u.order = { type: 'idle' };
          u.path = null;
        }
      continue;
    }
    const present = new Set<PlayerId>();
    const capturers = new Map<PlayerId, Unit[]>();
    for (const u of state.units) {
      if (u.hp <= 0) continue;
      if (dist(u.x, u.y, cp.x, cp.y) > state.content.capture.radius) continue;
      present.add(u.owner);
      if (u.order.type === 'capture' && u.order.pointId === cp.id && u.targetId === null && u.path === null) {
        const list = capturers.get(u.owner) ?? [];
        list.push(u);
        capturers.set(u.owner, list);
      }
    }
    if (capturers.size !== 1 || present.size !== 1) continue;
    const [pid, list] = [...capturers][0]!;
    const rate = Math.min(list.length, state.content.capture.maxRatePerTick);
    if (cp.progressOwner === null || cp.progressOwner === pid) {
      cp.progressOwner = pid;
      cp.progress = Math.min(state.content.capture.max, cp.progress + rate);
      if (cp.progress >= state.content.capture.max) cp.owner = pid;
    } else {
      cp.progress = Math.max(0, cp.progress - rate);
      if (cp.progress === 0) {
        cp.progressOwner = null;
        cp.owner = null;
      }
    }
    if (cp.owner === pid && cp.progress >= state.content.capture.max) {
      for (const u of list) {
        u.order = { type: 'idle' };
        u.path = null;
      }
    }
  }
}
