import type { Command, RejectReason } from '../sim/index';
import type { ReplayFile } from '../bots/replay';
import type { BudgetStatus, ControllerRole, GatewayReject, SeatKind } from './gateway';
import type { WireMap, WireObservation } from './wire';
import type { NoteEntry } from './notes';

/** Seat configuration on the server. Bots run inside the server as agents. */
export type SeatConfig = { kind: 'human' } | { kind: 'agent' } | { kind: 'bot'; style: string };

export type ClientMessage =
  /**
   * role agent without `detachment` = the side's lead (agent seats only).
   * role agent with `detachment` (id, or name together with `seat`) = a
   * sub-agent bound to that detachment (any seat, within the mode's agent limit).
   * role spectator = watch from `seat`'s side (default 0); takes no seat, cannot
   * command; match controls (pause, speed, reveal) only on --debug servers.
   * role agent with `part` (and `seat`) = share that seat (hero versus): "army" on a person's
   * seat joins as the side's lead beside the person, commanding everything but the hero;
   * "hero" on an agent seat joins as the hero's pilot, commanding only the hero. Neither
   * takes the seat. ("army" on an agent seat is the seat's own lead, as without `part`.)
   */
  | { t: 'hello'; role: 'human' | 'agent' | 'spectator'; seat?: number; name?: string; detachment?: number | string; part?: 'army' | 'hero' }
  | { t: 'cmd'; id: number; command: Command }
  | { t: 'observe'; id: number }
  /** Decision-window mode: this agent is done deciding for the current window. */
  | { t: 'ready' }
  /** A summary for this side's decision log (free, rate-limited; never shown to the opponent). */
  | { t: 'report'; text: string }
  | { t: 'control'; action: 'pause' | 'resume' | 'speed' | 'reveal' | 'restart' | 'export'; value?: number };

/** What players see about each seat while the game runs (who is in it, whether its AI is still active). */
export interface SeatState {
  kind: SeatConfig['kind'];
  style?: string;
  connected: boolean;
  name?: string;
  /** Agents: milliseconds since their last message. */
  idleMs?: number;
  /** Decision-window mode: the game is paused waiting for this seat's AI. */
  deciding?: boolean;
}

export type ServerMessage =
  | {
      t: 'welcome';
      seat: number;
      kind: SeatKind;
      /** What this connection speaks for: the whole side (human/lead) or one detachment (sub). */
      role: ControllerRole;
      detachment: number | null;
      mode: string;
      build: string;
      seed: number;
      map: WireMap;
      seats: { kind: SeatConfig['kind']; style?: string; connected: boolean }[];
      budget: BudgetStatus;
      debug: boolean;
      started: boolean;
      /** Decision-window length in seconds of game time; 0 = real time. */
      window: number;
      /** This connection only watches (from `seat`'s side). */
      spectator?: boolean;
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
  /** Humans: new decision-log entries for their side (every side when revealing in --debug). */
  | { t: 'notes'; entries: NoteEntry[] }
  /** Humans and spectators: who is in each seat and whether its AI still answers (on changes and every second). */
  | { t: 'seats'; seats: SeatState[] }
  | { t: 'replay'; data: ReplayFile }
  | {
      t: 'error';
      reason: 'NO_SEAT' | 'BAD_MESSAGE' | 'NOT_ALLOWED' | 'NO_DETACHMENT' | 'DETACHMENT_TAKEN' | 'AGENT_LIMIT' | 'NO_ROOM' | 'RATE_LIMIT';
      detail?: string;
    };
