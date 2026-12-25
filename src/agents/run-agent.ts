/**
 * Plays a seat (or one detachment) with a scripted controller over any
 * channel: a WebSocket to a server, or an in-memory link to a Room in the
 * same page (a detachment the player delegated to a scripted sub-agent).
 * The same path an external AI agent uses: hello → (tick) → observe → commands.
 */
import { DECISION_INTERVAL, type Controller } from '../bots/controller';
import type { ClientMessage, ServerMessage } from '../gateway/protocol';
import { obsFromWire, b64ToBytes, type WireMap } from '../gateway/wire';
import type { Connector } from '../net/channel';

export interface AgentStats {
  seat: number;
  role: string;
  winner: number | null;
  sent: number;
  rejected: number;
  overBudget: number;
  observations: number;
}

export interface AgentRun {
  /** Resolves with stats when the game ends; rejects on a fatal error. */
  done: Promise<AgentStats>;
  stats: AgentStats;
  /** Leave the game (the detachment stays; its units keep their last orders). */
  stop(): void;
}

/**
 * Connect and play until the game ends. With `detachment` the agent joins as
 * a sub-agent of that detachment, retrying until it exists. With `part` it shares
 * `seat` (hero versus): the army beside a person, or the hero's pilot.
 */
export function runAgent(connect: Connector, controller: Controller, seat?: number, detachment?: number | string, part?: 'army' | 'hero'): AgentRun {
  const stats: AgentStats = { seat: -1, role: '', winner: null, sent: 0, rejected: 0, overBudget: 0, observations: 0 };
  let stopped = false;
  let close = () => {};
  const done = new Promise<AgentStats>((resolve, reject) => {
    let map: WireMap | null = null;
    let terrain: Uint8Array | undefined;
    let nextId = 1;
    let waiting = false;
    let windowOpen = false;
    let seated = false;
    let isOpen = false;
    const ch = connect({
      open: () => {
        isOpen = true;
        hello();
      },
      close: () => {
        isOpen = false;
        if (stopped) resolve(stats);
      },
      error: (e) => { if (!stopped) reject(e); },
      message: (m: ServerMessage) => {
        if (stopped) return;
        switch (m.t) {
          case 'welcome':
            seated = true;
            stats.seat = m.seat;
            stats.role = m.role;
            map = m.map;
            terrain = b64ToBytes(m.map.terrain);
            break;
          case 'window':
            windowOpen = true;
            waiting = true;
            send({ t: 'observe', id: nextId++ });
            break;
          case 'tick':
            if (seated && m.tick % DECISION_INTERVAL === 0 && !waiting) {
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
            const rep = controller.report?.(obs);
            if (rep) send({ t: 'report', text: rep });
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
              } else if (m.reason === 'ACTION_BUDGET') stats.overBudget++;
              else stats.rejected++;
            }
            break;
          case 'over':
            stats.winner = m.winner;
            stopped = true;
            ch.close();
            resolve(stats);
            break;
          case 'error':
            if (detachment !== undefined && (m.reason === 'NO_DETACHMENT' || m.reason === 'DETACHMENT_TAKEN')) {
              // The detachment does not exist yet (or the game restarted): try again shortly.
              seated = false;
              setTimeout(() => isOpen && !stopped && hello(), 100);
              break;
            }
            stopped = true;
            ch.close();
            reject(new Error(`${m.reason} ${m.detail ?? ''}`));
            break;
        }
      },
    });
    const send = (m: ClientMessage) => ch.send(m);
    const hello = () => send({ t: 'hello', role: 'agent', seat, name: controller.name, detachment, ...(part ? { part } : {}) });
    close = () => ch.close();
  });
  return {
    done,
    stats,
    stop() {
      if (stopped) return;
      stopped = true;
      close();
    },
  };
}
