import { DEFAULT_CONTENT, applyCommand, compileContent, validateContent, createGame, createLanes, createMission, hashState, step, type Command, type Content, type GameState, type LaneLevel, type Level, type MissionStart, type QueuedCommand } from '../sim/index';
import type { ContentSource } from '../content/types';
import { mapFromSource, mapRulesFor, validateMap, type MapSource } from '../maps/format';
import type { GameMap } from '../sim/types';
import type { NoteEntry } from '../gateway/notes';

export const BUILD = '0.63.0';
/**
 * Version of the simulation rules. Replays play back only on the same rules;
 * bump it whenever a change makes the same commands give a different game
 * (BUILD can move on for client, tools or maps without breaking replays).
 */
export const SIM_RULES = '0.17';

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
  /** Simulation rules version (see SIM_RULES); older files only have build. */
  rules?: string;
  seed: number;
  /** Hash of the content the game used; the content itself when it was not the default. */
  contentHash?: string;
  content?: ContentSource;
  /** A map loaded from a map file (generated maps are rebuilt from the seed). */
  mapHash?: string;
  map?: MapSource;
  /** Each seat's faction (v0.60), when not everyone played the content's first one. */
  factions?: string[];
  /** Tick the recording ends at. */
  tick: number;
  hash: string;
  commands: LoggedCommand[];
  /** Decision log (reasons and reports) recorded during the game, every side. */
  notes?: NoteEntry[];
  /**
   * A squad mission (hero test area): the level it was played on and the seats people played
   * (the others ran on instincts). Absent: an ordinary match.
   */
  mission?: { level: Level; humans: number[]; start?: MissionStart };
  /** A lane game (v0.63): the level it was played on, the seats people played, and (v0.64) the hero the first seat picked. Absent: not one. */
  lanes?: { level: LaneLevel; humans: number[]; pick?: string };
  /** Squad missions: what the captain said and what each teammate was told, by tick. */
  talk?: TalkEntry[];
  /** Client context, to restore the same view. */
  pid?: number;
  opponent?: string | null;
  spectate?: boolean;
}

/** One order the captain gave: the words, and how they were read (e.g. "獵鷹: work #27"). */
export interface TalkEntry {
  tick: number;
  words: string;
  orders: string[];
  /** Claude's answer could not be used: why. */
  error?: string;
}

export function makeReplay(state: GameState, commands: LoggedCommand[], extra: Partial<ReplayFile> = {}): ReplayFile {
  const custom = state.content.hash !== DEFAULT_CONTENT.hash;
  return {
    v: 1, game: 'proxy-war', build: BUILD, rules: SIM_RULES, seed: state.seed, contentHash: state.content.hash,
    ...(custom ? { content: state.content.source } : {}),
    ...(state.map.file ? { mapHash: state.map.file.hash, map: state.map.file.source as MapSource } : {}),
    ...(state.players.some((p) => p.faction !== state.content.factionIds[0]) ? { factions: state.players.map((p) => p.faction) } : {}),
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

/** The map a replay was recorded on: its stored map file, or undefined (generate from the seed). */
export function replayMap(r: Pick<ReplayFile, 'map' | 'mapHash'>, content: Content): GameMap | undefined {
  if (!r.map) return undefined;
  const errors = validateMap(r.map, mapRulesFor(content));
  if (errors.length) throw new Error(`重播檔的地圖無效：${errors[0]!.path} ${errors[0]!.message}`);
  const m = mapFromSource(r.map);
  if (r.mapHash && r.mapHash !== m.file!.hash) throw new Error('重播檔的地圖雜湊不符');
  return m;
}

/**
 * Replays play back only on the same simulation rules. Files from before
 * SIM_RULES existed carry only build; their major.minor was the rules version.
 */
export function replayCompatible(r: { build?: string; rules?: string }): boolean {
  const mm = (v: string) => v.split('.').slice(0, 2).join('.');
  const rules = typeof r.rules === 'string' ? r.rules : typeof r.build === 'string' ? mm(r.build) : null;
  return rules === SIM_RULES;
}

/** Marks the data block of an in-game problem report (回報問題), which carries the match as a replay. */
export const REPORT_MARK = 'proxy-war-report';

/** The replay inside a pasted problem report (null when the text is not one, or it has no replay). */
export function replayFromReport(text: string): unknown {
  const i = text.indexOf(`\`\`\`json ${REPORT_MARK}`);
  if (i < 0) return null;
  const start = text.indexOf('\n', i) + 1;
  const end = text.indexOf('\n```', start);
  try {
    return (JSON.parse(text.slice(start, end < 0 ? undefined : end)) as { replay?: unknown }).replay ?? null;
  } catch {
    return null;
  }
}

/** A replay file, or a problem report that carries one. */
export function parseReplay(text: string): ReplayFile {
  const inReport = text.includes(REPORT_MARK) ? replayFromReport(text) : null;
  const r = (inReport ?? JSON.parse(text)) as ReplayFile;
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
  const content = replayContent(r);
  const state = r.lanes ? createLanes(r.lanes.level, content, r.seed, r.lanes.humans, r.lanes.pick) : r.mission ? createMission(r.mission.level, content, r.seed, r.mission.humans, r.mission.start) : createGame({ seed: r.seed, content, map: replayMap(r, content), factions: r.factions });
  const cursor = new ReplayCursor(r);
  advanceReplay(state, cursor, until);
  if (state.tick >= r.tick) applyTrailing(state, cursor);
  return state;
}
