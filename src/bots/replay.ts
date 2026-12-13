import { applyCommand, createGame, hashState, step, type Command, type GameState, type QueuedCommand } from '../sim/index';

export const BUILD = '0.3.2';

/** One applied command: [tick it was applied at, player, command]. */
export type LoggedCommand = [number, number, Command];

/**
 * Everything needed to rebuild a game exactly: the seed and every command
 * applied (human and bots), in order. The simulation is deterministic, so
 * replaying them gives the same state — checked against `hash`.
 */
export interface ReplayFile {
  v: 1;
  game: 'proxy-war';
  build: string;
  seed: number;
  /** Tick the recording ends at. */
  tick: number;
  hash: string;
  commands: LoggedCommand[];
  /** Client context, to restore the same view. */
  pid?: number;
  opponent?: string | null;
  spectate?: boolean;
}

export function makeReplay(state: GameState, commands: LoggedCommand[], extra: Partial<ReplayFile> = {}): ReplayFile {
  return { v: 1, game: 'proxy-war', build: BUILD, seed: state.seed, tick: state.tick, hash: hashState(state), commands, ...extra };
}

export function parseReplay(text: string): ReplayFile {
  const r = JSON.parse(text) as ReplayFile;
  if (!r || r.v !== 1 || typeof r.seed !== 'number' || typeof r.tick !== 'number' || !Array.isArray(r.commands)) {
    throw new Error('不是有效的 proxy-war 重播檔');
  }
  return r;
}

/** Rebuild the game state at the end of a replay. */
export function runReplay(r: ReplayFile, until = r.tick): GameState {
  const state = createGame({ seed: r.seed });
  let i = 0;
  while (state.tick < until) {
    const batch: QueuedCommand[] = [];
    while (i < r.commands.length && r.commands[i]![0] <= state.tick) {
      const [, player, command] = r.commands[i++]!;
      batch.push({ player, command });
    }
    step(state, batch);
  }
  // Commands given while paused on the last tick (applied without a step).
  while (i < r.commands.length && r.commands[i]![0] <= state.tick) {
    const [, player, command] = r.commands[i++]!;
    applyCommand(state, player, command);
  }
  return state;
}
