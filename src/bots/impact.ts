/**
 * Headless bot matches for balance reading: the CLI survey (scripts/balance.ts)
 * and the content editor's "impact test" (in a Web Worker) both use this.
 * Bots go through the same gateway budgets as everywhere else. A reference for
 * tuning, not a verdict: the scripted bots are simple, and only know the
 * default content's unit and building ids.
 */
import type { Content } from '../content/types';
import { TICK_RATE, buildingDef, createGame, step, unitDef, type GameMap } from '../sim/index';
import { LocalAgents, type LocalSide } from './local';

export type Matchup = [LocalSide, LocalSide];
/** Both seat orders, so a seat bias shows up instead of hiding in the average. */
export const MATCHUPS: Matchup[] = [['balanced', 'balanced'], ['rush', 'rush'], ['balanced', 'rush'], ['rush', 'balanced']];
export const LIMIT_TICKS = TICK_RATE * 60 * 20;

export interface GameRow {
  a: LocalSide;
  b: LocalSide;
  seed: number;
  ticks: number;
  /** null = no result within the time limit (or an error). */
  winner: number | null;
  spend: { units: number; buildings: number }[];
  made: Record<string, number>[];
  /** Set when the game could not be played (e.g. a bot needs an id the content removed). */
  error?: string;
  /** Each seat's faction, when the match named them (v0.60). */
  factions?: string[];
}

/** Play one bot match to the end or the time limit. Never throws. */
export function playGame(a: LocalSide, b: LocalSide, seed: number, content?: Content, map?: GameMap, limit = LIMIT_TICKS, factions?: string[]): GameRow {
  const spend = [{ units: 0, buildings: 0 }, { units: 0, buildings: 0 }];
  const made: Record<string, number>[] = [{}, {}];
  let s;
  try {
    s = createGame({ seed, content, map, factions });
    const local = new LocalAgents(s, [a, b]);
    const seen = new Set<number>([...s.units.map((u) => u.id), ...s.buildings.map((x) => x.id)]);
    while (!s.over && s.tick < limit) {
      step(s, local.commands());
      for (const u of s.units)
        if (!seen.has(u.id)) {
          seen.add(u.id);
          spend[u.owner]!.units += unitDef(s, u.type).cost;
          made[u.owner]![u.type] = (made[u.owner]![u.type] ?? 0) + 1;
        }
      for (const x of s.buildings)
        if (!seen.has(x.id)) {
          seen.add(x.id);
          spend[x.owner]!.buildings += buildingDef(s, x.type).cost;
          made[x.owner]![x.type] = (made[x.owner]![x.type] ?? 0) + 1;
        }
    }
    return { a, b, seed, ticks: s.tick, winner: s.over ? s.winner : null, spend, made, ...(factions ? { factions } : {}) };
  } catch (e) {
    return { a, b, seed, ticks: s?.tick ?? 0, winner: null, spend, made, error: (e as Error).message };
  }
}

export interface MatchupSummary {
  a: LocalSide;
  b: LocalSide;
  games: number;
  /** Wins by seat 0 (blue) and seat 1 (red); none = no result in time; failed = could not be played. */
  w0: number;
  w1: number;
  none: number;
  failed: number;
  /** Median length of decided games, minutes (NaN if none). */
  medianMin: number;
  /** Share of all spending that went to buildings, 0..1. */
  buildingShare: number;
  /** Average made per side per game, by unit/building type. */
  made: Record<string, number>;
  errors: string[];
}

const median = (xs: number[]) => {
  const s = [...xs].sort((p, q) => p - q);
  return s.length ? s[Math.floor(s.length / 2)]! : NaN;
};

export function summarize(rows: GameRow[], matchups: Matchup[] = MATCHUPS): MatchupSummary[] {
  return matchups.map(([a, b]) => {
    const rs = rows.filter((r) => r.a === a && r.b === b);
    const done = rs.filter((r) => r.winner !== null);
    let u = 0;
    let bl = 0;
    const made: Record<string, number> = {};
    for (const r of rs)
      for (const p of [0, 1]) {
        u += r.spend[p]!.units;
        bl += r.spend[p]!.buildings;
        for (const [k, v] of Object.entries(r.made[p]!)) made[k] = (made[k] ?? 0) + v;
      }
    for (const k of Object.keys(made)) made[k] = made[k]! / Math.max(1, rs.length * 2);
    return {
      a, b, games: rs.length,
      w0: done.filter((r) => r.winner === 0).length,
      w1: done.filter((r) => r.winner === 1).length,
      none: rs.filter((r) => r.winner === null && !r.error).length,
      failed: rs.filter((r) => r.error).length,
      medianMin: median(done.map((r) => r.ticks / TICK_RATE / 60)),
      buildingShare: bl / Math.max(1, u + bl),
      made,
      errors: [...new Set(rs.filter((r) => r.error).map((r) => r.error!))],
    };
  });
}
