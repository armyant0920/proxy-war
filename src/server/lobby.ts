/**
 * Lobby: one server, many rooms. Rooms are created over HTTP (POST /api/rooms)
 * from the browser or a script, joined over WebSocket (/ws?room=CODE), and
 * removed when nobody has been connected for a while. Everything a client sends
 * to create a room is validated here (seats, map, content) before a Room exists.
 */
import { STYLES } from '../bots/scripted';
import { compileContent, validateContent, type ContentSource } from '../content';
import type { SeatConfig } from '../gateway/protocol';
import { mapFromSource, mapRulesFor, validateMap, type MapSource } from '../maps/format';
import { DEFAULT_CONTENT, type Content, type GameMap } from '../sim/index';
import { Room } from './room';

/** What a client asks for. Seats: "human" | "agent" | "bot:<style>". */
export interface CreateRoomRequest {
  name?: string;
  seats: string[];
  /** Decision window in seconds of game time (0 = real time). */
  window?: number;
  seed?: number;
  map?: MapSource;
  content?: ContentSource;
  /** Each seat's faction (ids of the content's factions; default: its first for everyone). */
  factions?: string[];
}

export interface LobbyRoom {
  code: string;
  name: string;
  room: Room;
  created: number;
  /** Last time someone was connected (ms). */
  active: number;
  /** Never swept: the room from the server's command line, which agents reach without a code. */
  pinned?: boolean;
}

export class LobbyError extends Error {
  constructor(message: string, readonly details: string[] = []) {
    super(message);
  }
}

// No 0/O, 1/I/L: codes are read aloud and typed.
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export class Lobby {
  readonly rooms = new Map<string, LobbyRoom>();
  private sweeper: ReturnType<typeof setInterval>;

  constructor(
    private opts: { maxRooms?: number; tickMs?: number; idleMs?: number; overIdleMs?: number } = {},
  ) {
    this.sweeper = setInterval(() => this.sweep(), 30_000);
    (this.sweeper as { unref?: () => void }).unref?.();
  }

  get maxRooms(): number {
    return this.opts.maxRooms ?? 20;
  }

  /** Register a room made elsewhere (the one from the server's command line). */
  add(room: Room, name: string, code = this.newCode(), pinned = false): LobbyRoom {
    const r: LobbyRoom = { code, name, room, created: Date.now(), active: Date.now(), ...(pinned ? { pinned } : {}) };
    this.rooms.set(code, r);
    return r;
  }

  create(req: CreateRoomRequest): LobbyRoom {
    this.sweep();
    if (this.rooms.size >= this.maxRooms) throw new LobbyError(`this server already has ${this.maxRooms} rooms; try again later`);
    if (!req || typeof req !== 'object') throw new LobbyError('expected a JSON object');
    const name = typeof req.name === 'string' && req.name.trim() ? req.name.trim().slice(0, 40) : '';
    let content: Content | undefined;
    if (req.content !== undefined) {
      const errs = validateContent(req.content);
      if (errs.length) throw new LobbyError('invalid content pack', errs.slice(0, 20).map((e) => `${e.path}: ${e.message}`));
      content = compileContent(req.content);
      if (content.hash === DEFAULT_CONTENT.hash) content = undefined;
    }
    let map: GameMap | undefined;
    if (req.map !== undefined) {
      const errs = validateMap(req.map, mapRulesFor(content ?? DEFAULT_CONTENT));
      if (errs.length) throw new LobbyError('invalid map', errs.slice(0, 20).map((e) => `${e.path}: ${e.message}`));
      map = mapFromSource(req.map);
    }
    const seatCount = map ? map.starts.length : 2;
    if (!Array.isArray(req.seats) || req.seats.length !== seatCount) throw new LobbyError(`seats must list ${seatCount} entries`);
    const seats = req.seats.map((s) => parseSeatSpec(s));
    const window = req.window ?? 0;
    if (typeof window !== 'number' || !(window === 0 || (window >= 2 && window <= 60))) throw new LobbyError('window must be 0 (real time) or 2–60 seconds');
    const seed = req.seed === undefined ? undefined : Number(req.seed);
    if (seed !== undefined && !Number.isInteger(seed)) throw new LobbyError('seed must be an integer');
    // Not a --debug room: who may pause, speed up, restart or see the whole map is the room's
    // own rule (the player of a practice game; nobody else while someone plays). See Room.mayControl.
    const known = (content ?? DEFAULT_CONTENT).factions;
    if (req.factions !== undefined && (!Array.isArray(req.factions) || req.factions.length !== seatCount || req.factions.some((f) => typeof f !== 'string' || !Object.hasOwn(known, f))))
      throw new LobbyError(`factions must list ${seatCount} of: ${Object.keys(known).join(', ')}`);
    const room = new Room({ seats, seed, content, map, factions: req.factions, window: window || undefined, tickMs: this.opts.tickMs, practiceReveal: true });
    const code = this.newCode();
    return this.add(room, name || `房間 ${code}`, code);
  }

  get(code: string | null | undefined): LobbyRoom | undefined {
    return code ? this.rooms.get(code.toUpperCase()) : undefined;
  }

  touch(r: LobbyRoom): void {
    r.active = Date.now();
  }

  list() {
    return [...this.rooms.values()].map((r) => ({ code: r.code, name: r.name, created: r.created, ...r.room.summary() }));
  }

  /** Drop rooms nobody has been in for a while (sooner once the game is over). */
  sweep(now = Date.now()): void {
    for (const [code, r] of this.rooms) {
      if (r.pinned || r.room.clientCount > 0) {
        r.active = now;
        continue;
      }
      const idle = now - r.active;
      if (idle > (r.room.state.over ? (this.opts.overIdleMs ?? 2 * 60_000) : (this.opts.idleMs ?? 10 * 60_000))) {
        r.room.stop();
        this.rooms.delete(code);
      }
    }
  }

  close(): void {
    clearInterval(this.sweeper);
    for (const r of this.rooms.values()) r.room.stop();
    this.rooms.clear();
  }

  private newCode(): string {
    for (;;) {
      let c = '';
      for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!this.rooms.has(c)) return c;
    }
  }
}

export function parseSeatSpec(v: unknown): SeatConfig {
  if (v === 'human' || v === 'agent') return { kind: v };
  if (typeof v === 'string' && v.startsWith('bot')) {
    const style = v.split(':')[1] || 'balanced';
    if (!Object.hasOwn(STYLES, style)) throw new LobbyError(`unknown bot style "${style}" (${Object.keys(STYLES).join(', ')})`);
    return { kind: 'bot', style };
  }
  throw new LobbyError(`unknown seat "${String(v)}" (use human | agent | bot:<style>)`);
}
