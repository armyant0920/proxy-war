/**
 * Plays a seat over the WebSocket protocol with a scripted bot — the same
 * path an external AI agent uses: hello → (tick) → observe → commands.
 *   npm run agent -- [--url ws://localhost:8787/ws] [--style balanced] [--seat 1]
 */
import WebSocket from 'ws';
import type { Controller } from '../bots/controller';
import { ScriptedBot, STYLES } from '../bots/scripted';
import { DetachmentBot, LeadBot } from '../bots/command';
import { wsConnector } from '../net/channel';
import { runAgent, type AgentStats } from './run-agent';

export type { AgentStats } from './run-agent';

/**
 * Connect, play until the game ends, resolve with stats. With `detachment`
 * the agent joins as a sub-agent of that detachment, retrying until the
 * side's lead has created it.
 */
export function runWsAgent(url: string, controller: Controller, seat?: number, detachment?: number | string): Promise<AgentStats> {
  return runAgent(wsConnector(url, WebSocket as never), controller, seat, detachment).done;
}

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

if (process.argv[1] && /ws-agent\.ts$/.test(process.argv[1])) {
  const style = arg('style', 'balanced')!;
  const seat = arg('seat') ? Number(arg('seat')) : undefined;
  const det = arg('detachment');
  // --style lead → scripted lead that splits into north/south detachments;
  // --detachment north|south → scripted sub-agent for that detachment.
  const controller: Controller = det
    ? new DetachmentBot(det.toLowerCase().includes('south') ? 'south' : 'north')
    : style === 'lead'
      ? new LeadBot()
      : new ScriptedBot(STYLES[style] ?? STYLES.balanced);
  runWsAgent(arg('url', 'ws://localhost:8787/ws')!, controller, seat, det).then((s) =>
    console.log(`seat ${s.seat} (${s.role}) done: winner=${s.winner} sent=${s.sent} rejected=${s.rejected} overBudget=${s.overBudget} observations=${s.observations}`),
  );
}
