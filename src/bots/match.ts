import { createGame, hashState, observe, step, type GameState, type QueuedCommand } from '../sim/index';
import { DECISION_INTERVAL, type Controller } from './controller';

export interface MatchOptions {
  seed: number;
  maxTicks: number;
  interval?: number;
}

export interface MatchResult {
  winner: number | null;
  ticks: number;
  hash: string;
  /** Per player: commands sent and commands rejected. */
  sent: number[];
  rejected: number[];
  state: GameState;
}

/** Ask each controller (null = passive side) for commands on this tick. */
export function collectCommands(state: GameState, controllers: (Controller | null)[], interval = DECISION_INTERVAL): QueuedCommand[] {
  const out: QueuedCommand[] = [];
  if (state.tick % interval !== 0) return out;
  controllers.forEach((c, pid) => {
    if (!c || !state.players[pid]?.alive) return;
    for (const command of c.decide(observe(state, pid))) out.push({ player: pid, command });
  });
  return out;
}

/** Play a full headless match between controllers. */
export function runMatch(controllers: (Controller | null)[], opts: MatchOptions): MatchResult {
  const state = createGame({ seed: opts.seed });
  const sent = controllers.map(() => 0);
  const rejected = controllers.map(() => 0);
  while (!state.over && state.tick < opts.maxTicks) {
    const cmds = collectCommands(state, controllers, opts.interval);
    const results = step(state, cmds);
    results.forEach((r, i) => {
      const pid = cmds[i]!.player;
      sent[pid]!++;
      if (!r.ok) rejected[pid]!++;
    });
  }
  return { winner: state.winner, ticks: state.tick, hash: hashState(state), sent, rejected, state };
}
