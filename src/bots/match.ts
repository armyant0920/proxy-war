import { createGame, hashState, observe, step, type GameState, type QueuedCommand } from '../sim/index';
import { Gateway } from '../gateway/gateway';
import { DECISION_INTERVAL, type Controller } from './controller';

export interface MatchOptions {
  seed: number;
  maxTicks: number;
  interval?: number;
  /** Route every observation and command through the Gateway with agent budgets. */
  budgets?: boolean;
}

export interface MatchResult {
  winner: number | null;
  ticks: number;
  hash: string;
  /** Per player: commands sent and commands rejected. */
  sent: number[];
  rejected: number[];
  /** Commands refused by the gateway budget (only with budgets). */
  overBudget: number[];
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
  const overBudget = controllers.map(() => 0);
  const gw = opts.budgets ? new Gateway(state, controllers.map(() => 'agent')) : null;
  const interval = opts.interval ?? DECISION_INTERVAL;
  while (!state.over && state.tick < opts.maxTicks) {
    let cmds;
    if (gw) {
      if (state.tick % interval === 0) {
        controllers.forEach((c, pid) => {
          if (!c || !state.players[pid]?.alive) return;
          const o = gw.observe(pid);
          if (!o.ok) return;
          for (const command of c.decide(o.obs)) if (!gw.submit(pid, command).ok) overBudget[pid]!++;
          const r = c.report?.(o.obs);
          if (r) gw.report(pid, r);
        });
      }
      cmds = gw.drain();
    } else {
      cmds = collectCommands(state, controllers, opts.interval);
    }
    const results = step(state, cmds);
    results.forEach((r, i) => {
      const pid = cmds[i]!.player;
      sent[pid]!++;
      if (!r.ok) rejected[pid]!++;
    });
  }
  return { winner: state.winner, ticks: state.tick, hash: hashState(state), sent, rejected, overBudget, state };
}
