import type { Command, Observation } from '../sim/index';

/**
 * Anything that plays a side: scripted bots now, AI agents later. A
 * controller only ever sees its own Observation and only ever returns
 * Commands — the same boundary a human client or an MCP agent has.
 */
export interface Controller {
  readonly name: string;
  decide(obs: Observation): Command[];
  /** Optional periodic summary for the decision log (called after decide; return null for nothing). */
  report?(obs: Observation): string | null;
}

/** Scripted bots report about this often (game seconds). */
export const REPORT_EVERY_SECONDS = 30;

/** How often (in ticks) controllers are asked for decisions in headless matches. */
export const DECISION_INTERVAL = 10;
