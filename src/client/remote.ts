import type { ReplayFile } from '../bots/replay';
import type { NoteEntry } from '../gateway/notes';
import type { ClientMessage, SeatConfig, ServerMessage } from '../gateway/protocol';
import { b64ToBytes, obsFromWire, type WireMap } from '../gateway/wire';
import type { Command, Observation } from '../sim/index';

export interface ServerInfo {
  server: true;
  build: string;
  seats: SeatConfig[];
  debug: boolean;
}

/** Is this page served by the proxy-war server? (Artifact / vite dev → no.) */
export async function detectServer(): Promise<ServerInfo | null> {
  if (!/^https?:$/.test(location.protocol)) return null;
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 1500);
    const r = await fetch('/api/info', { signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const j = (await r.json()) as ServerInfo;
    return j && j.server ? j : null;
  } catch {
    return null;
  }
}

/**
 * Online mode: the server owns the game. This link only sends commands and
 * keeps the latest observation the server pushed for our seat.
 */
export class RemoteLink {
  private ws: WebSocket;
  private nextId = 1;
  map: WireMap | null = null;
  private terrain: Uint8Array | undefined;
  seat = -1;
  seed = 0;
  seats: { kind: string; style?: string; connected: boolean }[] = [];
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
  welcomeSeen(): boolean {
    return this.seat >= 0;
  }

  constructor(
    url: string,
    private handlers: {
      onReject: (reason: string) => void;
      onReplay: (r: ReplayFile) => void;
      onError: (reason: string, detail?: string) => void;
      onWelcome: () => void;
      onClose: () => void;
    },
  ) {
    this.ws = new WebSocket(url);
    this.ws.onopen = () => {
      this.connected = true;
      this.raw({ t: 'hello', role: 'human' });
    };
    this.ws.onclose = () => {
      this.connected = false;
      this.handlers.onClose();
    };
    this.ws.onmessage = (e) => this.receive(JSON.parse(String(e.data)) as ServerMessage);
  }

  private raw(m: ClientMessage): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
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
      case 'tick':
        break;
    }
  }
}
