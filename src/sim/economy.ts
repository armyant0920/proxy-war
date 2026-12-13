import { BUILDINGS, CAPTURE, ECONOMY, TICK_RATE, UNITS } from './config';
import { createUnit, spawnPointFor } from './entities';
import { dist } from './geometry';
import { nearestWalkable } from './map';
import type { GameState, PlayerId } from './types';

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

export function incomePerSecond(state: GameState, pid: PlayerId): number {
  const owned = state.points.filter((p) => p.owner === pid).length;
  return ECONOMY.baseIncomePerSec + owned * ECONOMY.pointIncomePerSec;
}

export function updateIncome(state: GameState): void {
  if (state.tick % TICK_RATE !== 0) return;
  for (const p of state.players) if (p.alive) p.resources += incomePerSecond(state, p.id);
}

/**
 * One player alone in range advances the bar (rate = units present, capped).
 * An enemy-held bar must first be drained to neutral. Contested = frozen.
 */
export function updateCapture(state: GameState): void {
  for (const cp of state.points) {
    const counts = new Map<PlayerId, number>();
    for (const u of state.units) {
      if (u.hp <= 0) continue;
      if (dist(u.x, u.y, cp.x, cp.y) <= CAPTURE.radius) counts.set(u.owner, (counts.get(u.owner) ?? 0) + 1);
    }
    if (counts.size !== 1) continue;
    const [pid, n] = [...counts][0]!;
    const rate = Math.min(n, CAPTURE.maxRatePerTick);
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
  }
}
