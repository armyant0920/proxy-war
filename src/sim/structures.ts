import { unitDef, buildingDef } from './defs';
import { TICK_RATE } from './config';
import { getUnit } from './entities';
import { applyDamage, maxHp } from './heroes';
import { unitVisibleTo } from './fog';
import { buildingCenter, distToRect } from './geometry';
import type { Building, GameState, Unit } from './types';

/** Edge-to-edge distance from a building to a unit (same measure units use). */
function reach(b: Building, u: Unit): number {
  return distToRect(u.x, u.y, b) - u.radius;
}

/** Towers shoot, medic stations heal. Buildings in id order; only complete ones act. */
export function updateStructures(state: GameState): void {
  for (const b of state.buildings) {
    if (b.hp <= 0 || !b.complete) continue;
    const def = buildingDef(state, b.type);
    if (def.attack) tower(state, b, def.attack);
    if (def.heal) heal(state, b, def.heal);
  }
}

function tower(state: GameState, b: Building, atk: { damage: number; range: number; cooldown: number }): void {
  if (b.cooldown > 0) b.cooldown--;
  let target = b.targetId !== null ? getUnit(state, b.targetId) : undefined;
  if (target && (reach(b, target) > atk.range || !unitVisibleTo(state, target, b.owner))) target = undefined;
  if (!target) {
    // Nearest visible enemy unit in range; ties by id (units are kept sorted).
    let best: Unit | undefined;
    let bestD = Infinity;
    for (const u of state.units) {
      if (u.hp <= 0 || u.owner === b.owner) continue;
      const d = reach(b, u);
      if (d > atk.range || d >= bestD || !unitVisibleTo(state, u, b.owner)) continue;
      best = u;
      bestD = d;
    }
    target = best;
  }
  b.targetId = target ? target.id : null;
  if (!target || b.cooldown > 0) return;
  applyDamage(state, target, atk.damage * (unitDef(state, target.type).fromTowers ?? 1));
  b.cooldown = atk.cooldown;
  const c = buildingCenter(b);
  state.events.push({ shooterId: b.id, targetId: target.id, x1: c.x, y1: c.y, x2: target.x, y2: target.y, melee: false });
}

function heal(state: GameState, b: Building, h: { radius: number; perSecond: number; calm: number }): void {
  const amount = h.perSecond / TICK_RATE;
  for (const u of state.units) {
    if (u.hp <= 0 || u.owner !== b.owner) continue;
    const max = maxHp(state, u);
    if (u.hp >= max) continue;
    if (state.tick - u.lastCombat < h.calm) continue;
    if (reach(b, u) > h.radius) continue;
    u.hp = Math.min(max, u.hp + amount);
  }
}
