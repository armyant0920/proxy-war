// Squad growth inside one mission (v0.55): every bug that falls, every hive broken, every step
// done adds to one pool of squad XP. Each squad level, every hero is offered three upgrades
// (talents from the level's pool) and takes one; they last for this mission only. All heroes
// share the squad's level (and the hp and damage growth that comes with it).
import { getUnit } from './entities';
import { maxHp } from './heroes';
import { randomInt } from './rng';
import type { GameState, HeroState, PlayerId, Prop, Unit } from './types';

/** How many upgrades a hero is offered at once. */
export const OFFERS = 3;

/** XP for the squad when one of the creatures falls (its `creature.xp`; heroes near earn nothing else). */
export function creatureXp(state: GameState, u: Unit): void {
  const m = state.mission;
  if (!m?.growth || u.owner !== m.creatures) return;
  squadXp(state, state.content.units[u.type]?.creature?.xp ?? 0);
}

/** One of the creatures fell: a kill for the seat that hit it last (v0.60; the mission's tally). */
export function creditKill(state: GameState, u: Unit): void {
  const m = state.mission;
  if (!m || u.owner !== m.creatures || u.hurtBy?.by === undefined) return;
  const i = m.squad.indexOf(u.hurtBy.by);
  if (i >= 0) m.tally.kills[i] = (m.tally.kills[i] ?? 0) + 1;
}

/** XP for the squad when an obstacle worth some (a hive) breaks. */
export function propXp(state: GameState, p: Prop): void {
  if (state.mission?.growth) squadXp(state, state.content.props[p.type]?.xp ?? 0);
}

/** Add squad XP; each level reached lifts every hero and owes each one an upgrade. */
export function squadXp(state: GameState, xp: number): void {
  const g = state.mission?.growth;
  if (!g || xp <= 0) return;
  g.xp += xp;
  while (g.level < g.levels.length && g.xp >= g.levels[g.level]!) {
    g.level++;
    for (const pid of state.mission!.squad) {
      const h = state.players[pid]?.hero;
      if (!h) continue;
      const u = h.unitId !== null ? getUnit(state, h.unitId) : undefined;
      const before = u && u.hp > 0 ? maxHp(state, u) : 0;
      h.level = g.level;
      if (u && u.hp > 0) u.hp += maxHp(state, u) - before;
      owe(state, h);
    }
  }
}

/** One more upgrade for this hero to choose (offered now if none is waiting). */
export function owe(state: GameState, h: HeroState): void {
  h.owed = (h.owed ?? 0) + 1;
  if (!h.offers?.length) offer(state, h);
}

/** Three different upgrades from the pool, by the game's seeded dice (not one it has that adds nothing when taken again). */
function offer(state: GameState, h: HeroState): void {
  const pool = state.mission!.growth!.pool.filter((id) => !(state.content.talents[id]?.once && h.talents.includes(id)));
  const out: string[] = [];
  while (out.length < OFFERS && pool.length) out.push(pool.splice(randomInt(state, pool.length), 1)[0]!);
  h.offers = out;
}

/** Take offered upgrade `option`; the next owed one is offered right after. False if none is offered. */
export function chooseUpgrade(state: GameState, pid: PlayerId, option: number): boolean {
  const h = state.players[pid]?.hero;
  if (!h?.offers?.length || !Number.isInteger(option) || option < 0 || option >= h.offers.length) return false;
  const u = h.unitId !== null ? getUnit(state, h.unitId) : undefined;
  const before = u && u.hp > 0 ? maxHp(state, u) : 0;
  h.talents.push(h.offers[option]!);
  if (u && u.hp > 0) u.hp += Math.max(0, maxHp(state, u) - before);
  h.owed = Math.max(0, (h.owed ?? 1) - 1);
  h.offers = undefined;
  if (h.owed > 0) offer(state, h);
  return true;
}
