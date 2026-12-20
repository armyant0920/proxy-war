// Teams. In a head-to-head game every player is a team of one; in a squad mission the
// heroes' seats share a team (they never hurt each other and see what each other sees),
// and the creatures are another team.
import type { GameState, PlayerId } from './types';

export function teamOf(state: GameState, pid: PlayerId): number {
  return state.players[pid]?.team ?? pid;
}

/** On the same side (a player is its own ally). */
export function allied(state: GameState, a: PlayerId, b: PlayerId): boolean {
  return a === b || teamOf(state, a) === teamOf(state, b);
}

export function hostile(state: GameState, a: PlayerId, b: PlayerId): boolean {
  return !allied(state, a, b);
}
