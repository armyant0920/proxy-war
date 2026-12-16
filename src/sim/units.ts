import { unitDef } from './defs';
import { IDLE_ACQUIRE_EXTRA, IDLE_ACQUIRE_MIN, TICK_RATE } from './config';
import { getEntity } from './entities';
import { buildingVisibleTo, unitVisibleTo } from './fog';
import { canOccupy, nearestFreeSpot, pointWalkable } from './map';
import { dist, edgeDistance } from './geometry';
import { findPath } from './pathfinding';
import { applyDamage, dashStep, unitStats } from './heroes';
import type { Building, GameState, Unit, Vec } from './types';

const REPATH_COOLDOWN = 10;

export function resetMotion(u: Unit): void {
  u.path = null;
  u.pathIndex = 0;
  u.pathGoal = null;
  u.repathCooldown = 0;
  u.stuckTicks = 0;
  u.bestDist = Infinity;
}

function visibleTo(state: GameState, e: Unit | Building, pid: number): boolean {
  return 'tx' in e ? buildingVisibleTo(state, e, pid) : unitVisibleTo(state, e, pid);
}

/** How far a unit without an explicit attack order looks for enemies on its own (depends on stance). */
function idleAcquireRadius(state: GameState, u: Unit): number {
  const def = unitDef(state, u.type);
  if (u.stance === 'aggressive') return def.sight;
  if (u.stance === 'hold') return def.range;
  return Math.max(def.range + IDLE_ACQUIRE_EXTRA, IDLE_ACQUIRE_MIN);
}

/** How far it will chase such a target before giving up. */
function idleLeash(state: GameState, u: Unit): number {
  if (u.stance === 'aggressive') return Infinity; // until it loses sight
  if (u.stance === 'hold') return unitDef(state, u.type).range; // never chases
  return idleAcquireRadius(state, u) + 3;
}

/** Skirmishers (ranged only) step back while reloading when an enemy gets this close (fraction of range). */
const SKIRMISH_TOO_CLOSE = 0.5;

/** Nearest visible enemy within radius; units preferred over buildings, ties by id. */
function acquire(state: GameState, u: Unit, radius: number): Unit | Building | undefined {
  let best: Unit | Building | undefined;
  let bestKey = Infinity;
  for (const e of state.units) {
    if (e.hp <= 0 || e.owner === u.owner) continue;
    const d = edgeDistance(u, e);
    if (d > radius || !unitVisibleTo(state, e, u.owner)) continue;
    if (d < bestKey) {
      bestKey = d;
      best = e;
    }
  }
  if (best) return best;
  for (const b of state.buildings) {
    if (b.hp <= 0 || b.owner === u.owner) continue;
    const d = edgeDistance(u, b);
    if (d > radius || !buildingVisibleTo(state, b, u.owner)) continue;
    if (d < bestKey) {
      bestKey = d;
      best = b;
    }
  }
  return best;
}

function aimPoint(u: Unit, target: Unit | Building): Vec {
  if ('tx' in target) {
    return {
      x: Math.max(target.tx, Math.min(u.x, target.tx + target.w)),
      y: Math.max(target.ty, Math.min(u.y, target.ty + target.h)),
    };
  }
  return { x: target.x, y: target.y };
}

/** Advance one tick toward goal. Returns true when the goal is reached (or unreachable). */
function moveToward(state: GameState, u: Unit, goal: Vec): boolean {
  const def = unitDef(state, u.type);
  const step = unitStats(state, u).speed / TICK_RATE;
  const r = def.radius * 0.9;
  const needPath = !u.path || !u.pathGoal || dist(u.pathGoal.x, u.pathGoal.y, goal.x, goal.y) > 1;
  if (needPath && u.repathCooldown === 0) {
    u.path = findPath(state, u, goal, def.radius, u.owner === 1);
    u.pathIndex = 0;
    u.pathGoal = { x: goal.x, y: goal.y };
    u.repathCooldown = REPATH_COOLDOWN;
    u.stuckTicks = 0;
    u.bestDist = Infinity;
    if (!u.path) return true;
  }
  if (!u.path) return false;
  const wp = u.path[u.pathIndex];
  if (!wp) {
    u.path = null;
    u.pathGoal = null;
    return true;
  }
  const d = dist(u.x, u.y, wp.x, wp.y);
  let nx = d <= step ? wp.x : u.x + ((wp.x - u.x) / d) * step;
  let ny = d <= step ? wp.y : u.y + ((wp.y - u.y) / d) * step;
  let reached = d <= step;
  if (!canOccupy(state, u.x, u.y, nx, ny, r)) {
    // Slide along the obstacle on one axis if possible, and re-path soon.
    reached = false;
    if (canOccupy(state, u.x, u.y, nx, u.y, r)) ny = u.y;
    else if (canOccupy(state, u.x, u.y, u.x, ny, r)) nx = u.x;
    else {
      nx = u.x;
      ny = u.y;
    }
    // Re-path around it, keeping the progress counters so a goal the body
    // cannot reach still ends in "arrived" instead of trying forever.
    if (u.repathCooldown === 0) {
      const p = findPath(state, u, goal, def.radius, u.owner === 1);
      if (p) {
        u.path = p;
        u.pathIndex = 0;
      }
      u.repathCooldown = REPATH_COOLDOWN;
    }
  }
  u.x = nx;
  u.y = ny;
  if (reached) {
    u.pathIndex++;
    if (u.pathIndex >= u.path.length) {
      u.path = null;
      u.pathGoal = null;
      return true;
    }
    // Spend what is left of this tick's step on the next leg, so arriving at a
    // waypoint costs no time. Without this, floating-point rounding decided
    // whether a unit lost a whole tick at a corner, and mirrored units (same
    // move, different absolute coordinates) drifted apart.
    const left = step - d;
    const next = u.path[u.pathIndex]!;
    const dn = dist(u.x, u.y, next.x, next.y);
    if (left > 0 && dn > 0) {
      const k = Math.min(1, left / dn);
      const cx = u.x + (next.x - u.x) * k;
      const cy = u.y + (next.y - u.y) * k;
      if (canOccupy(state, u.x, u.y, cx, cy, r)) {
        u.x = cx;
        u.y = cy;
      }
    }
  }
  // Progress check against the end of the path: crowds and corners must not
  // leave a unit "moving" forever.
  const last = u.path[u.path.length - 1]!;
  const left = dist(u.x, u.y, last.x, last.y);
  if (left < u.bestDist - 0.05) {
    u.bestDist = left;
    u.stuckTicks = 0;
  } else {
    u.stuckTicks++;
  }
  if (u.stuckTicks > 20 && left < 2) {
    u.path = null;
    u.pathGoal = null;
    return true; // close enough: the spot is crowded
  }
  if (u.stuckTicks > 60) {
    u.pathGoal = null; // re-path from here
    u.stuckTicks = 0;
    u.bestDist = Infinity;
  }
  return false;
}

/**
 * Targeting, movement and attacks for every unit, in id order. Damage lands at
 * the end of the tick, so every unit that fires this tick fires, even one
 * killed by a unit processed before it: who gets the lower id (the first player
 * on ties) must not decide an even fight.
 */
export function updateUnits(state: GameState): void {
  const hits: { target: Unit | Building; damage: number; from: Unit }[] = [];
  for (const u of state.units) {
    if (u.hp <= 0) continue;
    const def = unitDef(state, u.type);
    const st = unitStats(state, u);
    // A charging hero (skill "dash") does nothing else until it connects.
    if (u.dash && dashStep(state, u, (x, y) => canOccupy(state, u.x, u.y, x, y, def.radius * 0.9))) continue;
    // Safety net: a unit whose center ended up on a blocked tile can never move; put it on the nearest free spot.
    if (!pointWalkable(state, u.x, u.y)) {
      const p = nearestFreeSpot(state, u.x, u.y);
      if (p) {
        u.x = p.x;
        u.y = p.y;
        u.path = null;
        u.pathGoal = null;
      }
    }
    if (u.cooldown > 0) u.cooldown--;
    if (u.repathCooldown > 0) u.repathCooldown--;

    let target = u.targetId !== null ? getEntity(state, u.targetId) : undefined;
    if (target && !visibleTo(state, target, u.owner)) target = undefined;
    const holding = u.order.type === 'idle' || u.order.type === 'capture';
    if (target && holding && edgeDistance(u, target) > idleLeash(state, u)) target = undefined;
    if (!target) {
      if (u.targetId !== null) resetMotion(u);
      u.targetId = null;
      if (u.order.type === 'attack') u.order = { type: 'idle' };
    }
    if (!target && (holding || u.order.type === 'attackMove')) {
      target = acquire(state, u, holding ? idleAcquireRadius(state, u) : def.sight);
      if (target) {
        u.targetId = target.id;
        resetMotion(u);
      }
    }

    if (target) {
      if (edgeDistance(u, target) <= st.range) {
        u.path = null;
        u.pathGoal = null;
        if (u.cooldown === 0) {
          hits.push({ target, damage: 'tx' in target ? st.damage * (def.vsBuildings ?? 1) : st.damage, from: u });
          u.cooldown = st.cooldown;
          u.lastCombat = state.tick;
          const aim = aimPoint(u, target);
          state.events.push({
            shooterId: u.id,
            targetId: target.id,
            x1: u.x,
            y1: u.y,
            x2: aim.x,
            y2: aim.y,
            melee: def.range < 1,
          });
        } else if (u.stance === 'skirmish' && st.range >= 2 && !('tx' in target)) {
          // Reloading and the enemy is too close: back off one step, keep shooting at range.
          const d = dist(u.x, u.y, target.x, target.y);
          if (d > 1e-6 && edgeDistance(u, target) < st.range * SKIRMISH_TOO_CLOSE) {
            const step = st.speed / TICK_RATE;
            const nx = u.x + ((u.x - target.x) / d) * step;
            const ny = u.y + ((u.y - target.y) / d) * step;
            if (canOccupy(state, u.x, u.y, nx, ny, def.radius * 0.9)) {
              u.x = nx;
              u.y = ny;
            }
          }
        }
      } else if (holding && u.stance === 'hold') {
        // Hold position: let it go rather than chase.
        u.targetId = null;
      } else {
        moveToward(state, u, aimPoint(u, target));
      }
      continue;
    }

    if (u.order.type === 'move' || u.order.type === 'attackMove') {
      if (moveToward(state, u, u.order)) {
        u.order = { type: 'idle' };
        resetMotion(u);
      }
    } else if (u.order.type === 'capture') {
      // Walk to the assigned spot, then stay anywhere well inside the circle:
      // units pushed around by their neighbours do not walk back to the exact
      // spot (that made pairs on one spot jitter forever). Capture progress is
      // handled in updateCapture.
      const cp = state.points.find((p) => p.id === (u.order as { pointId: number }).pointId);
      const settled = !u.path && cp !== undefined && dist(u.x, u.y, cp.x, cp.y) <= state.content.capture.radius - 0.5;
      if (!settled && (u.path || dist(u.x, u.y, u.order.x, u.order.y) > 0.3)) {
        if (moveToward(state, u, u.order)) resetMotion(u);
      }
    }
  }
  for (const h of hits) applyDamage(state, h.target, h.damage, h.from);
}

/** Push overlapping units apart a little each tick. */
export function separateUnits(state: GameState): void {
  const us = state.units.filter((u) => u.hp > 0);
  for (let i = 0; i < us.length; i++) {
    const a = us[i]!;
    const ra = unitDef(state, a.type).radius;
    for (let j = i + 1; j < us.length; j++) {
      const b = us[j]!;
      const r = ra + unitDef(state, b.type).radius;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (Math.abs(dx) >= r || Math.abs(dy) >= r) continue;
      let d = Math.sqrt(dx * dx + dy * dy);
      if (d >= r) continue;
      let nx: number;
      let ny: number;
      if (d < 1e-6) {
        nx = (a.id + b.id) % 2 === 0 ? 1 : -1;
        ny = 0;
        d = 0;
      } else {
        nx = dx / d;
        ny = dy / d;
      }
      const push = Math.min((r - d) / 2, 0.06);
      // Units that are busy attacking hold their ground; the other yields.
      const aHold = a.targetId !== null && a.path === null ? 0.25 : 1;
      const bHold = b.targetId !== null && b.path === null ? 0.25 : 1;
      const ax = a.x - nx * push * aHold;
      const ay = a.y - ny * push * aHold;
      const bx = b.x + nx * push * bHold;
      const by = b.y + ny * push * bHold;
      if (canOccupy(state, a.x, a.y, ax, ay, ra * 0.9)) {
        a.x = ax;
        a.y = ay;
      }
      if (canOccupy(state, b.x, b.y, bx, by, unitDef(state, b.type).radius * 0.9)) {
        b.x = bx;
        b.y = by;
      }
    }
  }
}
