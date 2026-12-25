// A dodge roll (v0.59): a hero dives a few tiles the way it is walking (or facing) and nothing
// hurts it, knocks it about or stuns it on the way; it also tears free of whatever holds its feet. It goes through the command (`roll`), like
// everything else; the numbers are engine constants (below), the same for every hero.
import type { GameState, PlayerId, Unit } from './types';
import { getUnit } from './entities';
import { TICK_RATE } from './config';
import { interrupt, stunned } from './effects';
import { heroPerk, refillMagazines, type SkillError } from './heroes';

/** Tiles a roll covers, how fast (tiles/s), seconds before the next, and ticks of grace after it lands. */
export const ROLL = { distance: 3.2, speed: 16, cooldown: 2.2, grace: 2 };

/** Ticks a roll takes. */
export const ROLL_TICKS = Math.max(1, Math.round((ROLL.distance / ROLL.speed) * TICK_RATE));

/** Rolling now, or just landed: nothing hurts it. */
export function guarded(state: GameState, u: Unit): boolean {
  return (u.guardUntil ?? 0) > state.tick;
}

export function roll(state: GameState, pid: PlayerId, dx: number, dy: number): SkillError | null {
  const h = state.players[pid]?.hero;
  if (!h) return 'NO_HERO';
  if (state.content.heroRules.noRoll) return 'SKILL_LOCKED';
  const u = h.unitId !== null ? getUnit(state, h.unitId) : undefined;
  if (!u || u.hp <= 0 || u.downed) return 'HERO_DEAD';
  if (u.carrying) return 'CARRYING';
  if (stunned(u)) return 'STUNNED';
  if (u.push) return 'BUSY';
  if (state.tick < (h.rollAt ?? 0)) return 'ON_COOLDOWN';
  let l = Math.sqrt(dx * dx + dy * dy);
  if (!(l > 1e-6)) { dx = u.fx; dy = u.fy; l = Math.sqrt(dx * dx + dy * dy) || 1; }
  const vx = dx / l, vy = dy / l;
  // Winding something up: the roll calls it off.
  interrupt(state, u);
  // Held fast (a web): the roll tears free (v0.60.4; before, a hero in a web could do nothing
  // about it for as long as it lay there, which read as the controls failing). Stunned still cannot.
  u.buffs = u.buffs.filter((b) => !b.p.root);
  u.push = { vx: (vx * ROLL.speed) / TICK_RATE, vy: (vy * ROLL.speed) / TICK_RATE, left: ROLL_TICKS, then: null };
  u.guardUntil = state.tick + ROLL_TICKS + ROLL.grace;
  u.rollUntil = state.tick + ROLL_TICKS;
  u.path = null;
  u.pathGoal = null;
  u.busyUntil = Math.min(u.busyUntil, state.tick);
  h.rollAt = state.tick + Math.round(ROLL.cooldown * TICK_RATE);
  // A talent's switch (v0.60): rolling slaps fresh magazines in (empty, roll, fire again).
  if (heroPerk(state, h, 'rollReload') > 0) refillMagazines(h);
  return null;
}
