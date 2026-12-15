import { unitDef, buildingDef } from './defs';
import { TICK_RATE } from './config';
import { createUnit, spawnPointFor } from './entities';
import { dist } from './geometry';
import { nearestWalkable } from './map';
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

export function updateProduction(state: GameState): void {
  for (const b of state.buildings) {
    if (b.hp <= 0 || !b.complete) continue;
    const next = b.queue[0];
    if (!next) continue;
    b.produceProgress++;
    if (b.produceProgress < unitDef(state, next).buildTime) continue;
    const spawn = spawnPointFor(state, b, b.rally);
    const u = createUnit(state, b.owner, next, spawn.x, spawn.y);
    if (b.rally) {
      const p = nearestWalkable(state, b.rally.x, b.rally.y);
      if (p) u.order = { type: 'move', x: p.x, y: p.y };
    }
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

export function incomePerSecond(state: GameState, pid: PlayerId): number {
  return state.content.economy.baseIncomePerSec + payingPoints(state, pid) * state.content.economy.pointIncomePerSec;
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
