// Big creatures with a hard front (v0.55.2): `creature.armor` makes hits from in front count for
// little and hits in the back for more; the creature turns toward its target only slowly, so a
// squad that splits up (one draws it, the others go round) does far better. A stun freezes its
// turning too. `creature.phases`: as its hp falls past each mark, it calls others of its kind.
import { TICK_RATE } from './config';
import { unitDef } from './defs';
import { createUnit } from './entities';
import { unitVisibleTo } from './fog';
import { nearestFreeSpot } from './map';
import type { Building, GameState, Unit, Vec } from './types';

/** A hit counts as from the front when it comes from within about 60° of where it faces; from behind, the same behind. */
const FRONT = 0.5;

/** Damage multiplier for a hit on `target` by `attacker` (1 for anything without armour). */
export function armourMult(state: GameState, target: Unit | Building, attacker?: Unit): number {
  if ('tx' in target || !attacker) return 1;
  const a = unitDef(state, target.type).creature?.armor;
  if (!a) return 1;
  const f = target.face ?? { x: target.fx || 1, y: target.fy || 0 };
  const dx = attacker.x - target.x, dy = attacker.y - target.y;
  const l = Math.sqrt(dx * dx + dy * dy);
  if (l < 1e-6) return 1;
  const dot = (f.x * dx + f.y * dy) / l;
  return dot >= FRONT ? a.front : dot <= -FRONT ? a.back : 1;
}

/** Is `at` in front of it (where its hard front faces)? */
export function inFront(u: Unit, at: Vec): boolean {
  const f = u.face ?? { x: u.fx || 1, y: u.fy || 0 };
  const dx = at.x - u.x, dy = at.y - u.y;
  const l = Math.sqrt(dx * dx + dy * dy);
  return l < 1e-6 || (f.x * dx + f.y * dy) / l >= FRONT;
}

/** Each tick, after moving: armoured creatures turn toward their target at their pace; phases. */
export function updateBosses(state: GameState): void {
  const m = state.mission;
  if (!m) return;
  for (const u of state.units) {
    if (u.hp <= 0 || u.owner !== m.creatures) continue;
    const c = unitDef(state, u.type).creature;
    if (c?.armor) turn(state, u, c.armor.turn);
    if (c?.phases?.length) phases(state, u);
  }
}

function turn(state: GameState, u: Unit, seconds: number): void {
  const f = (u.face ??= { x: u.fx || 1, y: u.fy || 0 });
  // Its target, or else the nearest hero it can see.
  let t = u.targetId !== null ? state.units.find((x) => x.id === u.targetId && x.hp > 0) : undefined;
  if (!t) {
    let best = Infinity;
    for (const x of state.units) {
      if (x.hp <= 0 || x.downed || !state.mission!.squad.includes(x.owner) || !unitVisibleTo(state, x, u.owner)) continue;
      const d = (x.x - u.x) * (x.x - u.x) + (x.y - u.y) * (x.y - u.y);
      if (d < best - 1e-9) { best = d; t = x; }
    }
  }
  const stunned = u.buffs.some((b) => b.p.stun);
  if (t && !stunned) {
    const l = Math.sqrt((t.x - u.x) * (t.x - u.x) + (t.y - u.y) * (t.y - u.y)) || 1;
    const dx = (t.x - u.x) / l, dy = (t.y - u.y) / l;
    // A steady pace: about half a circle (π) in `seconds`, by small turns toward the side it is on.
    const step = 3.2 / Math.max(1, seconds * TICK_RATE);
    const dot = f.x * dx + f.y * dy;
    if (dot >= 1 - (step * step) / 2) { f.x = dx; f.y = dy; }
    else {
      // Its left side (-y, x) or its right; dead behind it turns left.
      const side = f.x * dy - f.y * dx >= 0 ? 1 : -1;
      const nx = f.x - f.y * side * step, ny = f.y + f.x * side * step;
      const nl = Math.sqrt(nx * nx + ny * ny) || 1;
      f.x = nx / nl;
      f.y = ny / nl;
    }
  }
  // Drawn as it faces (moving does not swing it round).
  u.fx = f.x;
  u.fy = f.y;
}

function phases(state: GameState, u: Unit): void {
  const def = unitDef(state, u.type);
  const list = def.creature!.phases!;
  const done = u.phase ?? 0;
  if (done >= list.length) return;
  const p = list[done]!;
  if (u.hp > def.hp * (u.power ?? 1) * p.below) return;
  u.phase = done + 1;
  if (!p.summon || !state.content.units[p.summon.type]) return;
  for (let i = 0; i < p.summon.count; i++) {
    const at = nearestFreeSpot(state, u.x + RING[i % RING.length]!.x * 2, u.y + RING[i % RING.length]!.y * 2);
    if (!at) continue;
    const s = createUnit(state, u.owner, p.summon.type, at.x, at.y);
    s.stance = 'aggressive';
    s.mode = 'rush';
  }
  // Everyone knows where the fight is.
  state.mission!.lastSeen = { x: u.x, y: u.y, tick: state.tick };
}

const RING: Vec[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }, { x: 0.7, y: 0.7 }, { x: -0.7, y: -0.7 }, { x: 0.7, y: -0.7 }, { x: -0.7, y: 0.7 }];
