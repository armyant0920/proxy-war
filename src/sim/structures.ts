import { unitDef, buildingDef } from './defs';
import { TICK_RATE } from './config';
import { getUnit } from './entities';
import { applyDamage, maxHp } from './heroes';
import { unitVisibleTo } from './fog';
import { buildingCenter, distToRect } from './geometry';
import type { Building, GameState, Unit } from './types';
import { allied } from './teams';
import { updateLaneStructures } from './lanes';

/** Edge-to-edge distance from a building to a unit (same measure units use). */
function reach(b: Building, u: Unit): number {
  return distToRect(u.x, u.y, b) - u.radius;
}

/** Towers shoot, healing buildings heal (content may define them). Buildings in id order; only complete ones act. */
export function updateStructures(state: GameState): void {
  // A lane game's towers pick their targets by its own rules, and its base mends heroes (lanes.ts).
  if (state.lanes) return updateLaneStructures(state);
  for (const b of state.buildings) {
    if (b.hp <= 0 || !b.complete) continue;
    const def = buildingDef(state, b.type);
    if (def.attack) tower(state, b, def.attack);
    if (def.heal) heal(state, b, def.heal);
  }
  pointHeal(state);
}

/**
 * Inside the zone of a point you own, your units slowly heal once they have
 * been out of combat for a while. Once per unit per tick, however many zones overlap.
 */
function pointHeal(state: GameState): void {
  const ph = state.content.pointHeal;
  if (!ph || ph.perSecond <= 0) return;
  const amount = ph.perSecond / TICK_RATE;
  const r2 = state.content.zoneRadius * state.content.zoneRadius;
  for (const u of state.units) {
    if (u.hp <= 0 || state.tick - u.lastCombat < ph.calm) continue;
    const max = maxHp(state, u);
    if (u.hp >= max) continue;
    const inZone = state.points.some((p) => p.owner === u.owner && (u.x - p.x) * (u.x - p.x) + (u.y - p.y) * (u.y - p.y) <= r2);
    if (inZone) u.hp = Math.min(max, u.hp + amount);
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
      if (u.hp <= 0 || allied(state, u.owner, b.owner)) continue;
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
