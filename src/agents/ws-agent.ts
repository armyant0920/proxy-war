/**
 * Plays a seat over the WebSocket protocol with a scripted bot — the same
 * path an external AI agent uses: hello → (tick) → observe → commands.
 *   npm run agent -- [--url ws://localhost:8787/ws] [--style balanced] [--seat 1]
 */
import WebSocket from 'ws';
import { DECISION_INTERVAL, type Controller } from '../bots/controller';
import { ScriptedBot, STYLES } from '../bots/scripted';
import type { ClientMessage, ServerMessage } from '../gateway/protocol';
import { obsFromWire, b64ToBytes, type WireMap } from '../gateway/wire';

export interface AgentStats {
  seat: number;
  winner: number | null;
  sent: number;
  rejected: number;
  overBudget: number;
  observations: number;
}

/** Connect, play until the game ends, resolve with stats. */
export function runWsAgent(url: string, controller: Controller, seat?: number): Promise<AgentStats> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const stats: AgentStats = { seat: -1, winner: null, sent: 0, rejected: 0, overBudget: 0, observations: 0 };
    let map: WireMap | null = null;
    let terrain: Uint8Array | undefined;
    let nextId = 1;
    let waiting = false;
    let windowOpen = false;
    const send = (m: ClientMessage) => ws.send(JSON.stringify(m));
    ws.on('open', () => send({ t: 'hello', role: 'agent', seat, name: controller.name }));
    ws.on('error', reject);
    ws.on('message', (data) => {
      const m = JSON.parse(String(data)) as ServerMessage;
      switch (m.t) {
        case 'welcome':
          stats.seat = m.seat;
          map = m.map;
          terrain = b64ToBytes(m.map.terrain);
          break;
        case 'window':
          windowOpen = true;
          waiting = true;
          send({ t: 'observe', id: nextId++ });
          break;
        case 'tick':
          if (m.tick % DECISION_INTERVAL === 0 && !waiting) {
            waiting = true;
            send({ t: 'observe', id: nextId++ });
          }
          break;
        case 'obs': {
          waiting = false;
          if (!map) break;
          stats.observations++;
          const obs = obsFromWire(m.obs, map, terrain);
          for (const command of controller.decide(obs)) {
            stats.sent++;
            send({ t: 'cmd', id: nextId++, command });
          }
          if (windowOpen) {
            windowOpen = false;
            send({ t: 'ready' });
          }
          break;
        }
        case 'result':
          if (!m.ok) {
            if (m.reason === 'OBSERVE_BUDGET') {
              waiting = false;
              if (windowOpen) {
                windowOpen = false;
                send({ t: 'ready' });
              }
            }
            else if (m.reason === 'ACTION_BUDGET') stats.overBudget++;
            else stats.rejected++;
          }
          break;
        case 'over':
          stats.winner = m.winner;
          ws.close();
          resolve(stats);
          break;
        case 'error':
          ws.close();
          reject(new Error(`${m.reason} ${m.detail ?? ''}`));
          break;
      }
    });
  });
}

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

if (process.argv[1] && /ws-agent\.ts$/.test(process.argv[1])) {
  const style = arg('style', 'balanced')!;
  const seat = arg('seat') ? Number(arg('seat')) : undefined;
  runWsAgent(arg('url', 'ws://localhost:8787/ws')!, new ScriptedBot(STYLES[style] ?? STYLES.balanced), seat).then((s) =>
    console.log(`seat ${s.seat} done: winner=${s.winner} sent=${s.sent} rejected=${s.rejected} overBudget=${s.overBudget} observations=${s.observations}`),
  );
}
