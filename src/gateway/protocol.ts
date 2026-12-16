import type { Command, RejectReason } from '../sim/index';
import type { ReplayFile } from '../bots/replay';
import type { BudgetStatus, GatewayReject, SeatKind } from './gateway';
import type { WireMap, WireObservation } from './wire';

/** Seat configuration on the server. Bots run inside the server as agents. */
export type SeatConfig = { kind: 'human' } | { kind: 'agent' } | { kind: 'bot'; style: string };

export type ClientMessage =
  | { t: 'hello'; role: 'human' | 'agent'; seat?: number; name?: string }
  | { t: 'cmd'; id: number; command: Command }
  | { t: 'observe'; id: number }
  /** Decision-window mode: this agent is done deciding for the current window. */
  | { t: 'ready' }
  | { t: 'control'; action: 'pause' | 'resume' | 'speed' | 'reveal' | 'restart' | 'export'; value?: number };

export type ServerMessage =
  | {
      t: 'welcome';
      seat: number;
      kind: SeatKind;
      build: string;
      seed: number;
      map: WireMap;
      seats: { kind: SeatConfig['kind']; style?: string; connected: boolean }[];
      budget: BudgetStatus;
      debug: boolean;
      started: boolean;
      /** Decision-window length in seconds of game time; 0 = real time. */
      window: number;
    }
  | { t: 'lobby'; waitingFor: number[] }
  | { t: 'start'; tick: number }
  /** Humans: pushed every tick. Agents: answer to `observe`. */
  | { t: 'obs'; id?: number; obs: WireObservation; paused: boolean; speed: number; reveal: boolean }
  /** Agents: game time advanced (decide whether to observe). */
  | { t: 'tick'; tick: number }
  /**
   * Decision-window mode: the game is paused for decisions. Observe, command,
   * then send `ready`. The game resumes when every agent is ready or after
   * `timeoutMs`, and runs until tick `nextAt`.
   */
  | { t: 'window'; tick: number; nextAt: number; timeoutMs: number }
  | { t: 'result'; id: number; ok: true }
  | { t: 'result'; id: number; ok: false; reason: RejectReason | GatewayReject | 'NOT_STARTED'; retryInTicks?: number }
  | { t: 'over'; winner: number | null; tick: number }
  | { t: 'replay'; data: ReplayFile }
  | { t: 'error'; reason: 'NO_SEAT' | 'BAD_MESSAGE' | 'NOT_ALLOWED'; detail?: string };
