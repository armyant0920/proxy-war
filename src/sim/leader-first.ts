// Leader first (v0.60, Level.leaderFirst): with a person leading, the teammates the game runs
// leave the far bugs for the leader to shoot and deal with what gets close to anyone (closer
// still in front of the leader). Otherwise four guns clear everything before the person
// playing gets a shot. Off while the leader is down or badly hurt (then everyone helps).
import { unitDef } from './defs';
import { getUnit } from './entities';
import { maxHp } from './heroes';
import type { GameState, Unit } from './types';

/** In front: within about 50° of where the leader faces (cos). */
const FRONT_COS = 0.64;
/** Tiles: a bug this close to any hero is everyone's — in front of the leader, and anywhere else. */
const CLOSE_FRONT = 3.5;
const CLOSE = 6;
/** The leader below this share of hp: everyone shoots everything. */
const HURT = 0.4;

/** The leader whose front is being left alone right now (none: the rule is off). */
export function leaderAhead(state: GameState): Unit | null {
  const m = state.mission;
  if (!m?.leaderFirst || !m.humans.length) return null;
  const id = state.players[m.humans[0]!]?.hero?.unitId;
  const u = id != null ? getUnit(state, id) : undefined;
  if (!u || u.hp <= 0 || u.downed || u.hp < maxHp(state, u) * HURT) return null;
  return u;
}

/**
 * Is `e` one the game-run teammate `shooter` leaves to the leader? Far bugs are: teammates deal
 * with what gets close to anyone (closer still in front of the leader, whose shots those are).
 * Bugs that fight from a distance (`creature.keep`) are never left: they would never come close.
 */
export function leftToLeader(state: GameState, shooter: Unit, e: Unit): boolean {
  const m = state.mission;
  if (!m?.leaderFirst || m.humans.includes(shooter.owner) || !m.squad.includes(shooter.owner)) return false;
  const lead = leaderAhead(state);
  if (!lead || unitDef(state, e.type).creature?.keep !== undefined) return false;
  const dx = e.x - lead.x, dy = e.y - lead.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const front = d > 1e-6 && dx * lead.fx + dy * lead.fy >= FRONT_COS * d;
  const r = front ? CLOSE_FRONT : CLOSE;
  for (const pid of m.squad) {
    const hid = state.players[pid]?.hero?.unitId;
    const h = hid != null ? getUnit(state, hid) : undefined;
    if (!h || h.hp <= 0 || h.downed) continue;
    if ((h.x - e.x) * (h.x - e.x) + (h.y - e.y) * (h.y - e.y) <= r * r) return false;
  }
  return true;
}
