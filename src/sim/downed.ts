// Downed, not dead (v0.58.1): in a squad mission whose level sets `downed`, a hero brought to 0
// hp falls and lies there for `bleed` seconds. Nothing can hurt or target it, and it cannot act.
// A teammate standing next to it for `revive` seconds gets it back up (with some of its hp);
// left too long, it dies and comes back the usual way (later). All of the squad down at once: lost.
import { TICK_RATE } from './config';
import { getUnit } from './entities';
import { maxHp } from './heroes';
import type { GameState, Unit } from './types';

/** Tiles: how close a teammate stands to get a downed one up. */
export const REVIVE_REACH = 1.4;
/** Share of its hp a hero gets back up with. */
const BACK_UP = 0.35;

/** Heroes hit to 0 this tick go down instead (if the level says so); a downed one hit again stays down. */
export function fallDown(state: GameState): void {
  const m = state.mission;
  if (!m?.downed) return;
  for (const u of state.units) {
    if (u.hp > 0 || !m.squad.includes(u.owner) || u.downed || state.players[u.owner]?.hero?.unitId !== u.id) continue;
    u.hp = 1;
    u.downed = { until: state.tick + m.downed.bleed, progress: 0 };
    u.order = { type: 'idle' };
    u.targetId = null;
    u.path = null;
    u.pathGoal = null;
    u.carrying = undefined;
  }
}

/** Each tick: teammates next to a downed hero get it up; one left too long dies. */
export function updateDowned(state: GameState): void {
  const m = state.mission;
  if (!m?.downed) return;
  const up = m.squad.map((p) => state.players[p]?.hero?.unitId).map((id) => (id != null ? getUnit(state, id) : undefined)).filter((u): u is Unit => !!u && u.hp > 0 && !u.downed);
  for (const u of state.units) {
    if (!u.downed || u.hp <= 0) continue;
    u.order = { type: 'idle' };
    const helped = up.some((h) => (h.x - u.x) * (h.x - u.x) + (h.y - u.y) * (h.y - u.y) <= REVIVE_REACH * REVIVE_REACH);
    if (helped) u.downed.progress++;
    if (u.downed.progress >= m.downed.revive) {
      u.downed = undefined;
      u.hp = Math.max(1, maxHp(state, u) * BACK_UP);
    } else if (state.tick >= u.downed.until) {
      // Bled out: dies (still marked down, so it does not go down again).
      u.hp = 0;
    }
  }
}

/** The level's rule in ticks. */
export function downedRule(level: { downed?: { bleed: number; revive: number } }): { bleed: number; revive: number } | undefined {
  return level.downed ? { bleed: Math.round(level.downed.bleed * TICK_RATE), revive: Math.round(level.downed.revive * TICK_RATE) } : undefined;
}
