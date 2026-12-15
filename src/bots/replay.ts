import { DEFAULT_CONTENT, applyCommand, compileContent, validateContent, createGame, hashState, step, type Command, type Content, type GameState, type QueuedCommand } from '../sim/index';
import type { ContentSource } from '../content/types';
import type { NoteEntry } from '../gateway/notes';

export const BUILD = '0.13.0';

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
  /** Hash of the content the game used; the content itself when it was not the default. */
  contentHash?: string;
  content?: ContentSource;
  /** Tick the recording ends at. */
  tick: number;
  hash: string;
  commands: LoggedCommand[];
  /** Decision log (reasons and reports) recorded during the game, every side. */
  notes?: NoteEntry[];
  /** Client context, to restore the same view. */
  pid?: number;
  opponent?: string | null;
  spectate?: boolean;
}

export function makeReplay(state: GameState, commands: LoggedCommand[], extra: Partial<ReplayFile> = {}): ReplayFile {
  const custom = state.content.hash !== DEFAULT_CONTENT.hash;
  return {
    v: 1, game: 'proxy-war', build: BUILD, seed: state.seed, contentHash: state.content.hash,
    ...(custom ? { content: state.content.source } : {}),
    tick: state.tick, hash: hashState(state), commands, ...extra,
  };
}

/** The content a replay was recorded with (default when none is stored). */
export function replayContent(r: Pick<ReplayFile, 'content' | 'contentHash'>): Content {
  if (!r.content) return DEFAULT_CONTENT;
  const errors = validateContent(r.content);
  if (errors.length) throw new Error(`重播檔的內容包無效：${errors[0]!.path} ${errors[0]!.message}`);
  const c = compileContent(r.content);
  if (r.contentHash && r.contentHash !== c.hash) throw new Error('重播檔的內容包雜湊不符');
  return c;
}

/**
 * Rules change between minor versions (e.g. 0.8 added outposts and a bigger
 * map), so a replay recorded on another major.minor will not play back the same.
 */
export function replayCompatible(r: { build?: string }): boolean {
  const mm = (v: string) => v.split('.').slice(0, 2).join('.');
  return typeof r.build === 'string' && mm(r.build) === mm(BUILD);
}

export function parseReplay(text: string): ReplayFile {
  const r = JSON.parse(text) as ReplayFile;
  if (!r || r.v !== 1 || typeof r.seed !== 'number' || typeof r.tick !== 'number' || !Array.isArray(r.commands)) {
    throw new Error('不是有效的 proxy-war 重播檔');
  }
  return r;
}

/** Walks a replay's commands in order, handing out each tick's batch. */
export class ReplayCursor {
  /** Number of commands handed out so far. */
  consumed = 0;
  constructor(readonly file: ReplayFile) {}
  /** Commands recorded for the step that starts at `tick` (and any earlier ones not yet taken). */
  take(tick: number): QueuedCommand[] {
    const out: QueuedCommand[] = [];
    const cmds = this.file.commands;
    while (this.consumed < cmds.length && cmds[this.consumed]![0] <= tick) {
      const [, player, command] = cmds[this.consumed++]!;
      out.push({ player, command });
    }
    return out;
  }
}

/** Advance `state` to `until` using the cursor (no trailing commands). */
export function advanceReplay(state: GameState, cursor: ReplayCursor, until: number): void {
  while (state.tick < until && !state.over) step(state, cursor.take(state.tick));
}

/**
 * Commands recorded at the very end, given while paused without a step after
 * them. Apply when playback reaches the recording's last tick.
 */
export function applyTrailing(state: GameState, cursor: ReplayCursor): void {
  for (const { player, command } of cursor.take(state.tick)) applyCommand(state, player, command);
}

/** Rebuild the game state at the end of a replay (or at an earlier tick). */
export function runReplay(r: ReplayFile, until = r.tick): GameState {
  const state = createGame({ seed: r.seed, content: replayContent(r) });
  const cursor = new ReplayCursor(r);
  advanceReplay(state, cursor, until);
  if (state.tick >= r.tick) applyTrailing(state, cursor);
  return state;
}
