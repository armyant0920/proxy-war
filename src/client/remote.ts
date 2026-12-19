import type { ReplayFile } from '../bots/replay';
import type { NoteEntry } from '../gateway/notes';
import type { ClientMessage, SeatConfig, SeatState, ServerMessage } from '../gateway/protocol';
import { fetchInfo, type ServerInfo } from './online';
import { b64ToBytes, obsFromWire, type WireMap } from '../gateway/wire';
import { wsConnector, type Channel, type Connector } from '../net/channel';
import type { Command, Observation } from '../sim/index';

export type { ServerInfo } from './online';

/** Is this page served by the proxy-war server? (Artifact / vite dev → no.) */
export async function detectServer(): Promise<ServerInfo | null> {
  if (!/^https?:$/.test(location.protocol)) return null;
  try {
    return await fetchInfo(location.origin, 1500);
  } catch {
    return null;
  }
}

/**
 * Online mode: the server owns the game. This link only sends commands and
 * keeps the latest observation the server pushed for our seat.
 */
export class RemoteLink {
  private ch: Channel;
  private nextId = 1;
  map: WireMap | null = null;
  private terrain: Uint8Array | undefined;
  seat = -1;
  seed = 0;
  seats: SeatState[] = [];
  /** When `seats` last arrived (idle clocks count on from there). */
  seatsAt = 0;
  debug = false;
  started = false;
  waitingFor: number[] = [];
  obs: Observation | null = null;
  prev: Observation | null = null;
  obsAt = 0;
  paused = false;
  speed = 1;
  reveal = false;
  over: { winner: number | null; tick: number } | null = null;
  connected = false;
  /** Decision-log entries the server sent for our side (every side when revealing in --debug). */
  notes: NoteEntry[] = [];
  /** We only watch (welcome said so). */
  spectator = false;
  welcomeSeen(): boolean {
    return this.seat >= 0;
  }

  constructor(
    target: string | Connector,
    private handlers: {
      onReject: (reason: string) => void;
      onReplay: (r: ReplayFile) => void;
      onError: (reason: string, detail?: string) => void;
      onWelcome: () => void;
      onClose: () => void;
    },
    /** Watch instead of play (local LLM matches with a bot on our side). */
    readonly role: 'human' | 'spectator' = 'human',
    /** The seat to take (or, watching, whose side to see); default the first free one. */
    readonly wantSeat?: number,
  ) {
    const connect = typeof target === 'string' ? wsConnector(target) : target;
    this.ch = connect({
      open: () => {
        this.connected = true;
        this.raw({ t: 'hello', role: this.role, ...(this.wantSeat !== undefined ? { seat: this.wantSeat } : {}) });
      },
      close: () => {
        this.connected = false;
        this.handlers.onClose();
      },
      error: () => {},
      message: (m) => this.receive(m),
    });
  }

  private raw(m: ClientMessage): void {
    if (this.connected) this.ch.send(m);
  }

  /** Leave the game (local LLM matches end this way). */
  close(): void {
    this.ch.close();
  }

  send(command: Command): void {
    this.raw({ t: 'cmd', id: this.nextId++, command });
  }

  control(action: Extract<ClientMessage, { t: 'control' }>['action'], value?: number): void {
    this.raw({ t: 'control', action, value });
  }

  private receive(m: ServerMessage): void {
    switch (m.t) {
      case 'welcome':
        this.seat = m.seat;
        this.seed = m.seed;
        this.map = m.map;
        this.terrain = b64ToBytes(m.map.terrain);
        this.seats = m.seats;
        this.debug = m.debug;
        this.spectator = !!m.spectator;
        this.started = m.started;
        this.over = null;
        this.obs = null;
        this.prev = null;
        this.notes = [];
        this.handlers.onWelcome();
        break;
      case 'lobby':
        this.waitingFor = m.waitingFor;
        break;
      case 'start':
        this.started = true;
        this.waitingFor = [];
        break;
      case 'obs':
        if (!this.map) break;
        this.prev = this.obs;
        this.obs = obsFromWire(m.obs, this.map, this.terrain);
        this.obsAt = performance.now();
        this.paused = m.paused;
        this.speed = m.speed;
        this.reveal = m.reveal;
        if (this.obs.over && !this.over) this.over = { winner: this.obs.winner, tick: this.obs.tick };
        break;
      case 'result':
        if (!m.ok) this.handlers.onReject(m.reason);
        break;
      case 'over':
        this.over = { winner: m.winner, tick: m.tick };
        break;
      case 'replay':
        this.handlers.onReplay(m.data);
        break;
      case 'error':
        this.handlers.onError(m.reason, m.detail);
        break;
      case 'notes':
        this.notes.push(...m.entries);
        break;
      case 'seats':
        this.seats = m.seats;
        this.seatsAt = performance.now();
        break;
      case 'tick':
        break;
    }
  }
}
