import { isMain, unitDef } from './defs';
import { IDLE_ACQUIRE_EXTRA, IDLE_ACQUIRE_MIN, TACTICS, TICK_RATE } from './config';
import { getEntity } from './entities';
import { buildingVisibleTo, unitVisibleTo } from './fog';
import { canOccupy, nearestFreeSpot, pointWalkable } from './map';
import { buildingCenter, dist, edgeDistance } from './geometry';
import { findPath } from './pathfinding';
import { applyDamage, dashStep, unitStats } from './heroes';
import { pushStep, rooted, stunned } from './effects';
import type { Building, GameState, Unit, Vec } from './types';
import { allied, mirrored } from './teams';
import { laneLeash } from './lanes';
import { leftToLeader } from './leader-first';

/** Tiles from a thing's edge a unit shooting it down stands at (breakProp). */
const BREAK_REACH = 5;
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

/** Share of its full hp a unit has left (0..1). */
function hpShare(state: GameState, e: Unit): number {
  return e.hp / unitStats(state, e).maxHp;
}

/** Where an entity is, for leash checks around a post. */
function posOf(e: Unit | Building): Vec {
  return 'tx' in e ? buildingCenter(e) : e;
}

/**
 * Pick a visible enemy within radius. Units before buildings. Among units it can
 * already shoot (within `range`) the weakest by share of hp goes first — focus
 * fire, built in for every side — then the nearest. Ties by id. `post`: only
 * enemies within that circle (a guard's area).
 */
function acquire(state: GameState, u: Unit, radius: number, range: number, post?: { x: number; y: number; r: number }, ahead?: (p: Vec) => boolean): Unit | Building | undefined {
  let best: Unit | undefined;
  let bestGroup = 2;
  let bestShare = Infinity;
  let bestD = Infinity;
  const inPost = (p: Vec) => (!post || dist(p.x, p.y, post.x, post.y) <= post.r) && (!ahead || ahead(p));
  for (const e of state.units) {
    if (e.hp <= 0 || e.burrowed || e.downed || allied(state, e.owner, u.owner)) continue; // (buried: bullets cannot reach it; down: left alone)
    const d = edgeDistance(u, e);
    if (d > radius || !inPost(e) || !unitVisibleTo(state, e, u.owner) || leftToLeader(state, u, e)) continue;
    const group = d <= range && TACTICS.focusFire ? 0 : 1;
    const share = group === 0 ? hpShare(state, e) : 0;
    if (group < bestGroup || (group === bestGroup && (share < bestShare - 1e-9 || (Math.abs(share - bestShare) <= 1e-9 && d < bestD)))) {
      best = e;
      bestGroup = group;
      bestShare = share;
      bestD = d;
    }
  }
  if (best) return best;
  let bestB: Building | undefined;
  for (const b of state.buildings) {
    if (b.hp <= 0 || allied(state, b.owner, u.owner)) continue;
    const d = edgeDistance(u, b);
    if (d > radius || !inPost(buildingCenter(b)) || !buildingVisibleTo(state, b, u.owner)) continue;
    if (d < bestD) {
      bestD = d;
      bestB = b;
    }
  }
  return bestB;
}

/** Where a wounded unit falls back to: the nearest point its side owns (they heal there), else its hq. */
function haven(state: GameState, u: Unit): { x: number; y: number; heals: boolean } | null {
  const heals = !!state.content.pointHeal && state.content.pointHeal.perSecond > 0;
  if (heals) {
    let best: { x: number; y: number } | null = null;
    let bestD = Infinity;
    for (const p of state.points) {
      if (p.owner !== u.owner) continue;
      const d = dist(u.x, u.y, p.x, p.y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best) return { x: best.x, y: best.y, heals: true };
  }
  const hq = state.buildings.find((b) => b.owner === u.owner && b.hp > 0 && isMain(state, b.type));
  if (!hq) return null;
  const c = buildingCenter(hq);
  return { x: c.x, y: c.y, heals: false };
}

/**
 * A hit that spills over (content `splash`): every other enemy unit within `radius` of the one
 * hit takes `damage` too (units in id order; landed with the tick's other hits).
 */
function splash(state: GameState, u: Unit, target: Unit, damage: number, radius: number, hits: { target: Unit | Building; damage: number; from: Unit }[]): void {
  for (const e of state.units) {
    if (e === target || e.hp <= 0 || e.burrowed || e.downed || allied(state, e.owner, u.owner)) continue;
    if (dist(e.x, e.y, target.x, target.y) > radius + e.radius) continue;
    hits.push({ target: e, damage, from: u });
  }
  state.events.push({ shooterId: u.id, targetId: 0, x1: target.x, y1: target.y, x2: target.x, y2: target.y, melee: false, blast: radius });
}

/** Wounded and fighting on its own (not on an explicit move or attack): fall back. */
function maybeRetreat(state: GameState, u: Unit, maxHp: number): void {
  if (TACTICS.retreatAt <= 0 || (u.stance !== 'defensive' && u.stance !== 'skirmish')) return;
  const t = u.order.type;
  if (t !== 'idle' && t !== 'attackMove' && t !== 'capture' && t !== 'guard') return;
  if (u.hp > maxHp * TACTICS.retreatAt || state.tick - u.lastCombat > 2 * TICK_RATE) return;
  const h = haven(state, u);
  if (!h || dist(u.x, u.y, h.x, h.y) <= TACTICS.retreatMinDistance) return;
  const resume = h.heals && t !== 'idle' ? { ...u.order } : null;
  u.order = { type: 'retreat', x: h.x, y: h.y, resume };
  u.targetId = null;
  resetMotion(u);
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
  if (rooted(u)) return false;
  const def = unitDef(state, u.type);
  const step = unitStats(state, u).speed / TICK_RATE;
  const r = def.radius * 0.9;
  const needPath = !u.path || !u.pathGoal || dist(u.pathGoal.x, u.pathGoal.y, goal.x, goal.y) > 1;
  if (needPath && u.repathCooldown === 0) {
    u.path = findPath(state, u, goal, def.radius, mirrored(state, u.owner));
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
      const p = findPath(state, u, goal, def.radius, mirrored(state, u.owner));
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
    // Knocked back, or dashing by its own skill: carried along, nothing else.
    if (u.push) {
      pushStep(state, u);
      continue;
    }
    // A buried lurker waits (creatures.ts decides when it comes out).
    if (u.burrowed) continue;
    // A squad hero down: lies where it fell, whatever it was told (steering included), and does not fight.
    if (u.downed) {
      u.targetId = null;
      if (u.cooldown > 0) u.cooldown--;
      continue;
    }
    // Stunned, or winding up a skill: stands still, cooldowns still run.
    if (stunned(u) || state.tick < u.busyUntil) {
      if (u.cooldown > 0) u.cooldown--;
      if (stunned(u)) u.dash = null;
      continue;
    }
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

    if (u.order.type === 'interact') {
      // Mission work: walk to the spot, then stand there working it (mission.ts); no shooting.
      const o = u.order;
      u.targetId = null;
      const dx = u.x - o.x, dy = u.y - o.y;
      if (dx * dx + dy * dy > o.reach * o.reach) {
        if (moveToward(state, u, { x: o.x, y: o.y })) resetMotion(u);
      } else if (u.path) resetMotion(u);
      continue;
    }

    if (u.order.type === 'steer') {
      // Direct control: walk the given way (sliding along walls) and shoot what is
      // already in range, never chasing.
      const o = u.order;
      if ((o.dx !== 0 || o.dy !== 0) && !rooted(u)) steerStep(state, u, o.dx, o.dy, (st.speed / TICK_RATE) * (o.pace ?? 1));
      // Faces where it aims, else where it walks.
      if (o.ax !== undefined && o.ay !== undefined) {
        u.fx = o.ax;
        u.fy = o.ay;
      } else if (o.dx !== 0 || o.dy !== 0) {
        u.fx = o.dx;
        u.fy = o.dy;
      }
      if (o.autoFire === false) {
        u.targetId = null;
        continue;
      }
      // While walking, only what is ahead (within 70° of the way it walks): a hero running
      // past an enemy does not keep twisting round to shoot it. Standing still: any direction.
      const walking = o.dx !== 0 || o.dy !== 0;
      const ahead = (p: Vec) => {
        if (!walking) return true;
        const vx = p.x - u.x, vy = p.y - u.y;
        const d = Math.sqrt(vx * vx + vy * vy);
        return d < 1e-6 || vx * o.dx + vy * o.dy >= d * STEER_FIRE_COS;
      };
      let t = u.targetId !== null ? getEntity(state, u.targetId) : undefined;
      if (t && (!visibleTo(state, t, u.owner) || edgeDistance(u, t) > st.range || !ahead(posOf(t)))) t = undefined;
      if (!t) t = acquire(state, u, st.range, st.range, undefined, ahead);
      u.targetId = t ? t.id : null;
      if (t && u.cooldown === 0) {
        hits.push({ target: t, damage: 'tx' in t ? st.damage * (def.vsBuildings ?? 1) : st.damage, from: u });
        u.cooldown = st.cooldown;
        u.lastCombat = state.tick;
        const aim = aimPoint(u, t);
        state.events.push({ shooterId: u.id, targetId: t.id, x1: u.x, y1: u.y, x2: aim.x, y2: aim.y, melee: def.range < 1 });
        if (o.ax === undefined) faceTo(u, aim.x, aim.y);
      }
      continue;
    }

    if (u.order.type === 'breakProp') {
      const o = u.order;
      const p = state.props.find((x) => x.id === o.propId && x.hp > 0);
      if (!p) {
        u.order = { type: 'idle' };
        resetMotion(u);
      } else {
        // Within reach of its edge: stand (the weapons fire, by instincts); else close in, to the
        // side of it facing this way (its own tiles are not walkable).
        const ex = Math.max(p.tx - u.x, 0, u.x - (p.tx + p.w)), ey = Math.max(p.ty - u.y, 0, u.y - (p.ty + p.h));
        u.targetId = null;
        if (ex * ex + ey * ey > BREAK_REACH * BREAK_REACH) {
          const dx = u.x - o.x, dy = u.y - o.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
          const off = Math.max(p.w, p.h) / 2 + 2;
          if (moveToward(state, u, { x: o.x + (dx / d) * off, y: o.y + (dy / d) * off })) resetMotion(u);
        }
        continue;
      }
    }
    if (u.order.type === 'dodge') {
      const o = u.order;
      if (state.tick >= o.until) {
        // The danger is over: back to what it was doing.
        u.order = o.resume ?? { type: 'idle' };
        u.targetId = null;
        resetMotion(u);
      } else {
        // Get to the safe spot and wait there (its weapons still fire: instincts).
        u.targetId = null;
        if (dist(u.x, u.y, o.x, o.y) > 0.3 && moveToward(state, u, o)) {
          o.x = u.x;
          o.y = u.y;
          resetMotion(u);
        }
        continue;
      }
    }
    maybeRetreat(state, u, st.maxHp);
    if (u.order.type === 'retreat') {
      const o = u.order;
      if (u.hp >= st.maxHp * TACTICS.resumeAt) {
        // Healed: back to what it was doing.
        u.order = o.resume ?? { type: 'idle' };
        u.targetId = null;
        resetMotion(u);
      } else if (dist(u.x, u.y, o.x, o.y) > 1.5) {
        // On the way: no fighting, just get there.
        u.targetId = null;
        if (moveToward(state, u, o)) {
          o.x = u.x;
          o.y = u.y;
          resetMotion(u);
        }
        continue;
      } else if (!o.resume && !haven(state, u)?.heals) {
        u.order = { type: 'idle' }; // nothing heals here: just stay, idle
      }
    }

    let target = u.targetId !== null ? getEntity(state, u.targetId) : undefined;
    if (target && (!visibleTo(state, target, u.owner) || ('burrowed' in target && target.burrowed))) target = undefined;
    if (target && !('tx' in target) && leftToLeader(state, u, target)) target = undefined;
    // A lane troop lets go of a unit that has drawn it too far from its lane.
    const leash = laneLeash(state, u);
    if (target && leash && !('tx' in target) && !leash(target)) target = undefined;
    const guard = u.order.type === 'guard' ? u.order : null;
    const holding = u.order.type === 'idle' || u.order.type === 'capture' || u.order.type === 'retreat' || guard !== null;
    if (target && guard) {
      const p = posOf(target);
      if (dist(p.x, p.y, guard.x, guard.y) > guard.radius + st.range) target = undefined;
    } else if (target && holding && edgeDistance(u, target) > idleLeash(state, u)) target = undefined;
    if (!target) {
      if (u.targetId !== null) resetMotion(u);
      u.targetId = null;
      if (u.order.type === 'attack') u.order = { type: 'idle' };
    }
    if (!target && (holding || u.order.type === 'attackMove')) {
      target = guard
        ? acquire(state, u, Math.max(idleAcquireRadius(state, u), guard.radius + st.range), st.range, { x: guard.x, y: guard.y, r: guard.radius + st.range })
        : acquire(state, u, holding ? idleAcquireRadius(state, u) : def.sight, st.range, undefined, leash);
      if (target) {
        u.targetId = target.id;
        resetMotion(u);
      }
    }

    if (target) {
      if (edgeDistance(u, target) <= st.range) {
        u.path = null;
        u.pathGoal = null;
        if (TACTICS.focusFire && u.cooldown === 0 && u.order.type !== 'attack') {
          // Focus fire: about to shoot, switch to a weaker unit in range (or from a building to a unit).
          const w = acquire(state, u, st.range, st.range, undefined, leash);
          if (w && w !== target && !('tx' in w) && ('tx' in target || hpShare(state, w) < hpShare(state, target) - 1e-9)) {
            target = w;
            u.targetId = w.id;
          }
        }
        // (A unit with no attack of its own, such as a lane hero whose weapons are all skills, only closes in.)
        if (u.cooldown === 0 && def.damage > 0) {
          hits.push({ target, damage: 'tx' in target ? st.damage * (def.vsBuildings ?? 1) : st.damage, from: u });
          if (def.splash && !('tx' in target)) splash(state, u, target, st.damage * def.splash.mult, def.splash.radius, hits);
          u.cooldown = st.cooldown;
          u.lastCombat = state.tick;
          const aim = aimPoint(u, target);
          faceTo(u, aim.x, aim.y);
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
    } else if (u.order.type === 'guard') {
      // Back to the post after a chase (or on the way there).
      if (dist(u.x, u.y, u.order.x, u.order.y) > 0.75 || u.path) {
        if (moveToward(state, u, u.order)) resetMotion(u);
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

/** Turn to face a point (nothing changes when it is right on top). */
export function faceTo(u: Unit, x: number, y: number): void {
  const vx = x - u.x;
  const vy = y - u.y;
  const l = Math.sqrt(vx * vx + vy * vy);
  if (l < 1e-6) return;
  u.fx = vx / l;
  u.fy = vy / l;
}

/** cos 70°: how far to the side a walking, steered unit still shoots. */
const STEER_FIRE_COS = 0.3420201433256687;

/** One step of direct movement: straight, or sliding along whatever blocks it. */
function steerStep(state: GameState, u: Unit, dx: number, dy: number, step: number): void {
  const r = unitDef(state, u.type).radius * 0.9;
  const nx = Math.max(0.01, Math.min(state.map.width - 0.01, u.x + dx * step));
  const ny = Math.max(0.01, Math.min(state.map.height - 0.01, u.y + dy * step));
  if (canOccupy(state, u.x, u.y, nx, ny, r)) {
    u.x = nx;
    u.y = ny;
  } else if (dx !== 0 && canOccupy(state, u.x, u.y, nx, u.y, r)) u.x = nx;
  else if (dy !== 0 && canOccupy(state, u.x, u.y, u.x, ny, r)) u.y = ny;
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
      // A hero down is not shoved about (the other one steps round it).
      // A hero under direct control (steered) is hardly shoved either: the player's stick decides where it goes (v0.59).
      const aHold = a.downed ? 0 : (a.targetId !== null && a.path === null) || a.order.type === 'steer' ? 0.25 : 1;
      const bHold = b.downed ? 0 : (b.targetId !== null && b.path === null) || b.order.type === 'steer' ? 0.25 : 1;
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
