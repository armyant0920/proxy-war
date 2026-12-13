import type { Command, Observation } from '../sim/index';

/**
 * Anything that plays a side: scripted bots now, AI agents later. A
 * controller only ever sees its own Observation and only ever returns
 * Commands — the same boundary a human client or an MCP agent has.
 */
export interface Controller {
  readonly name: string;
  decide(obs: Observation): Command[];
}

/** How often (in ticks) controllers are asked for decisions in headless matches. */
export const DECISION_INTERVAL = 10;
