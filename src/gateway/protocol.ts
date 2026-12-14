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
    }
  | { t: 'lobby'; waitingFor: number[] }
  | { t: 'start'; tick: number }
  /** Humans: pushed every tick. Agents: answer to `observe`. */
  | { t: 'obs'; id?: number; obs: WireObservation; paused: boolean; speed: number; reveal: boolean }
  /** Agents: game time advanced (decide whether to observe). */
  | { t: 'tick'; tick: number }
  | { t: 'result'; id: number; ok: true }
  | { t: 'result'; id: number; ok: false; reason: RejectReason | GatewayReject | 'NOT_STARTED'; retryInTicks?: number }
  | { t: 'over'; winner: number | null; tick: number }
  | { t: 'replay'; data: ReplayFile }
  | { t: 'error'; reason: 'NO_SEAT' | 'BAD_MESSAGE' | 'NOT_ALLOWED'; detail?: string };
