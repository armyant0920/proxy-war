import { BUILDINGS, CAPTURE, ECONOMY, TICK_RATE, UNITS } from './config';
import { createUnit, spawnPointFor } from './entities';
import { dist } from './geometry';
import { nearestWalkable } from './map';
import type { GameState, PlayerId, Unit } from './types';

export function updateConstruction(state: GameState): void {
  for (const b of state.buildings) {
    if (b.hp <= 0 || b.complete) continue;
    const def = BUILDINGS[b.type];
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
    if (b.produceProgress < UNITS[next].buildTime) continue;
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

/** Points that pay: owned and with a finished outpost of ours standing on them. */
export function payingPoints(state: GameState, pid: PlayerId): number {
  let n = 0;
  for (const p of state.points) {
    if (p.owner !== pid || p.outpostId === null) continue;
    const b = state.buildings.find((x) => x.id === p.outpostId);
    if (b && b.hp > 0 && b.complete && b.owner === pid) n++;
  }
  return n;
}

export function incomePerSecond(state: GameState, pid: PlayerId): number {
  return ECONOMY.baseIncomePerSec + payingPoints(state, pid) * ECONOMY.pointIncomePerSec;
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
    // A point with an outpost cannot be taken: the outpost must be destroyed first.
    // Capture orders on it (given before the outpost went up) end: those units
    // go idle where they are and defend themselves (enemies attack the outpost).
    if (cp.outpostId !== null) {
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
      if (dist(u.x, u.y, cp.x, cp.y) > CAPTURE.radius) continue;
      present.add(u.owner);
      if (u.order.type === 'capture' && u.order.pointId === cp.id && u.targetId === null && u.path === null) {
        const list = capturers.get(u.owner) ?? [];
        list.push(u);
        capturers.set(u.owner, list);
      }
    }
    if (capturers.size !== 1 || present.size !== 1) continue;
    const [pid, list] = [...capturers][0]!;
    const rate = Math.min(list.length, CAPTURE.maxRatePerTick);
    if (cp.progressOwner === null || cp.progressOwner === pid) {
      cp.progressOwner = pid;
      cp.progress = Math.min(CAPTURE.max, cp.progress + rate);
      if (cp.progress >= CAPTURE.max) cp.owner = pid;
    } else {
      cp.progress = Math.max(0, cp.progress - rate);
      if (cp.progress === 0) {
        cp.progressOwner = null;
        cp.owner = null;
      }
    }
    if (cp.owner === pid && cp.progress >= CAPTURE.max) {
      for (const u of list) {
        u.order = { type: 'idle' };
        u.path = null;
      }
    }
  }
}
