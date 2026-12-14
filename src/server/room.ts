import { makeReplay, BUILD, type LoggedCommand } from '../bots/replay';
import type { Controller } from '../bots/controller';
import { DECISION_INTERVAL } from '../bots/controller';
import { ScriptedBot, STYLES } from '../bots/scripted';
import { debugRevealObservation } from '../gateway/debug';
import { Gateway, type SeatKind } from '../gateway/gateway';
import type { ClientMessage, SeatConfig, ServerMessage } from '../gateway/protocol';
import { mapToWire, obsToWire } from '../gateway/wire';
import { applyCommand, createGame, observe, step, TICK_RATE, type GameState } from '../sim/index';

/** A connected client, as the room sees it. Real sockets and test fakes both fit. */
export interface Conn {
  send(msg: ServerMessage): void;
}

export interface RoomOptions {
  seats: SeatConfig[];
  seed?: number;
  /** Wall milliseconds per tick at 1× speed; 0 = run as fast as possible. */
  tickMs?: number;
  /** Allow the "reveal all" debug view. */
  debug?: boolean;
  /** Start without waiting for every seat (tests, agent-only runs). */
  autoStart?: boolean;
  /**
   * Decision-window mode: every `window` seconds of game time the game pauses
   * until every agent seat sends `ready` (or `windowTimeoutMs` passes).
   * Thinking time then does not cost game time. 0/undefined = real time.
   */
  window?: number;
  windowTimeoutMs?: number;
}

interface Client {
  seat: number;
  role: 'human' | 'agent';
  reveal: boolean;
}

const gatewayKind = (s: SeatConfig): SeatKind => (s.kind === 'human' ? 'human' : 'agent');

/**
 * One match on the server. The simulation runs only here; clients get
 * observations (fog-filtered) and send commands through the Gateway.
 */
export class Room {
  state!: GameState;
  gateway!: Gateway;
  readonly seats: SeatConfig[];
  private clients = new Map<Conn, Client>();
  private bots: (Controller | null)[] = [];
  private log: LoggedCommand[] = [];
  /** Who asked for each queued command, in the gateway's queue order. */
  private pendingMeta: ({ conn: Conn; id: number } | null)[] = [];
  started = false;
  paused = false;
  speed = 1;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  readonly tickMs: number;
  readonly debug: boolean;
  private autoStart: boolean;
  readonly windowTicks: number;
  readonly windowTimeoutMs: number;
  /** Agent seats we are waiting on in the current decision window (null = no window open). */
  awaiting: Set<number> | null = null;
  private nextWindowAt = 0;
  private windowTimer: ReturnType<typeof setTimeout> | null = null;
  /** Called after every tick (tests). */
  onTick?: (room: Room) => void;

  constructor(opts: RoomOptions) {
    this.seats = opts.seats;
    this.tickMs = opts.tickMs ?? 1000 / TICK_RATE;
    this.debug = !!opts.debug;
    this.autoStart = !!opts.autoStart;
    this.windowTicks = Math.round((opts.window ?? 0) * TICK_RATE);
    this.windowTimeoutMs = opts.windowTimeoutMs ?? 60_000;
    this.newGame(opts.seed ?? ((Math.random() * 1e9) | 0));
  }

  private newGame(seed: number): void {
    this.state = createGame({ seed });
    this.gateway = new Gateway(this.state, this.seats.map(gatewayKind));
    this.bots = this.seats.map((s) => (s.kind === 'bot' ? new ScriptedBot(STYLES[s.style] ?? STYLES.balanced) : null));
    this.log = [];
    this.pendingMeta = [];
    this.paused = false;
    this.closeWindow();
    this.nextWindowAt = 0;
  }

  // ---- connections ----

  connect(conn: Conn): void {
    this.clients.set(conn, { seat: -1, role: 'human', reveal: false });
  }

  disconnect(conn: Conn): void {
    const c = this.clients.get(conn);
    this.clients.delete(conn);
    if (c && this.awaiting) {
      this.awaiting.delete(c.seat);
      if (this.awaiting.size === 0) this.closeWindow();
    }
  }

  private seatTaken(seat: number): boolean {
    for (const c of this.clients.values()) if (c.seat === seat) return true;
    return false;
  }

  /** Seats that need a remote player and do not have one. */
  waitingFor(): number[] {
    return this.seats.map((s, i) => (s.kind !== 'bot' && !this.seatTaken(i) ? i : -1)).filter((i) => i >= 0);
  }

  private welcome(conn: Conn, c: Client): void {
    conn.send({
      t: 'welcome',
      seat: c.seat,
      kind: gatewayKind(this.seats[c.seat]!),
      build: BUILD,
      seed: this.state.seed,
      map: mapToWire(this.state.map),
      seats: this.seats.map((s, i) => ({ kind: s.kind, style: s.kind === 'bot' ? s.style : undefined, connected: s.kind === 'bot' || this.seatTaken(i) })),
      budget: this.gateway.budget(c.seat),
      debug: this.debug,
      started: this.started,
      window: this.windowTicks / TICK_RATE,
    });
    if (c.role === 'human') this.pushObservation(conn, c);
  }

  handle(conn: Conn, msg: ClientMessage): void {
    const c = this.clients.get(conn);
    if (!c) return;
    if (!msg || typeof msg !== 'object' || typeof (msg as { t?: unknown }).t !== 'string') {
      conn.send({ t: 'error', reason: 'BAD_MESSAGE' });
      return;
    }
    switch (msg.t) {
      case 'hello': {
        const want = msg.role === 'agent' ? 'agent' : 'human';
        const fits = (i: number) => this.seats[i]?.kind === want && !this.seatTaken(i);
        const seat = msg.seat !== undefined && fits(msg.seat) ? msg.seat : this.seats.findIndex((_, i) => fits(i));
        if (seat < 0) {
          conn.send({ t: 'error', reason: 'NO_SEAT', detail: `no free ${want} seat` });
          return;
        }
        c.seat = seat;
        c.role = want;
        this.welcome(conn, c);
        this.maybeStart();
        return;
      }
      case 'cmd': {
        if (c.seat < 0) return conn.send({ t: 'error', reason: 'NOT_ALLOWED', detail: 'say hello first' });
        if (!this.started) return conn.send({ t: 'result', id: msg.id, ok: false, reason: 'NOT_STARTED' });
        const r = this.gateway.submit(c.seat, msg.command);
        if (!r.ok) return conn.send({ t: 'result', id: msg.id, ok: false, reason: r.reason, retryInTicks: r.retryInTicks });
        this.pendingMeta.push({ conn, id: msg.id });
        if (this.paused) this.flushWhilePaused();
        return;
      }
      case 'observe': {
        if (c.seat < 0) return conn.send({ t: 'error', reason: 'NOT_ALLOWED', detail: 'say hello first' });
        const r = this.gateway.observe(c.seat);
        if (!r.ok) return conn.send({ t: 'result', id: msg.id, ok: false, reason: r.reason, retryInTicks: r.retryInTicks });
        conn.send({ t: 'obs', id: msg.id, obs: obsToWire(r.obs), paused: this.paused, speed: this.speed, reveal: false });
        return;
      }
      case 'ready': {
        if (c.role !== 'agent' || c.seat < 0) return;
        if (this.awaiting) {
          this.awaiting.delete(c.seat);
          if (this.awaiting.size === 0) this.closeWindow();
        }
        return;
      }
      case 'control': {
        // Match controls are for human seats only (local play and debugging).
        if (c.role !== 'human' || c.seat < 0) return conn.send({ t: 'error', reason: 'NOT_ALLOWED' });
        if (msg.action === 'pause') this.paused = true;
        else if (msg.action === 'resume') this.paused = false;
        else if (msg.action === 'speed' && typeof msg.value === 'number') this.speed = Math.max(0.25, Math.min(8, msg.value));
        else if (msg.action === 'reveal') {
          if (!this.debug) return conn.send({ t: 'error', reason: 'NOT_ALLOWED', detail: 'server not in --debug mode' });
          c.reveal = !c.reveal;
        } else if (msg.action === 'restart') {
          this.newGame(typeof msg.value === 'number' ? msg.value : (Math.random() * 1e9) | 0);
          this.started = false;
          for (const [k, v] of this.clients) if (v.seat >= 0) this.welcome(k, v);
          this.maybeStart();
          return;
        } else if (msg.action === 'export') {
          conn.send({ t: 'replay', data: makeReplay(this.state, this.log, { pid: c.seat }) });
          return;
        }
        this.broadcastObservations();
        return;
      }
    }
  }

  private maybeStart(): void {
    if (this.started) return;
    const waiting = this.waitingFor();
    if (waiting.length && !this.autoStart) {
      for (const [k, v] of this.clients) if (v.seat >= 0) k.send({ t: 'lobby', waitingFor: waiting });
      return;
    }
    this.started = true;
    for (const [k, v] of this.clients) if (v.seat >= 0) k.send({ t: 'start', tick: this.state.tick });
    this.schedule();
  }

  // ---- simulation loop ----

  /** While paused, orders apply immediately (same as the offline client), so the view updates. */
  private flushWhilePaused(): void {
    const cmds = this.gateway.drain();
    const meta = this.pendingMeta;
    this.pendingMeta = [];
    cmds.forEach((c, i) => {
      this.log.push([this.state.tick, c.player, c.command]);
      // Same validation path as step(): applyCommand.
      const m = meta[i];
      const r = applyCommand(this.state, c.player, c.command);
      if (m) m.conn.send(r.ok ? { t: 'result', id: m.id, ok: true } : { t: 'result', id: m.id, ok: false, reason: r.reason });
    });
    this.broadcastObservations();
  }

  /** Advance one tick. Public for tests. */
  tick(): void {
    if (!this.started || this.paused || this.state.over) return;
    if (this.windowTicks > 0) {
      if (this.awaiting) return; // waiting for decisions
      if (this.state.tick >= this.nextWindowAt && this.openWindow()) return;
    }
    // In-server bots decide through the same gateway and budgets as remote agents.
    if (this.state.tick % DECISION_INTERVAL === 0) {
      this.bots.forEach((bot, pid) => {
        if (!bot || !this.state.players[pid]?.alive) return;
        const o = this.gateway.observe(pid);
        if (!o.ok) return;
        for (const command of bot.decide(o.obs)) if (this.gateway.submit(pid, command).ok) this.pendingMeta.push(null);
      });
    }
    const cmds = this.gateway.drain();
    const meta = this.pendingMeta;
    this.pendingMeta = [];
    for (const c of cmds) this.log.push([this.state.tick, c.player, c.command]);
    const results = step(this.state, cmds);
    results.forEach((r, i) => {
      const m = meta[i];
      if (m) m.conn.send(r.ok ? { t: 'result', id: m.id, ok: true } : { t: 'result', id: m.id, ok: false, reason: r.reason });
    });
    this.broadcastObservations();
    for (const [k, v] of this.clients) if (v.role === 'agent' && v.seat >= 0) k.send({ t: 'tick', tick: this.state.tick });
    if (this.state.over) {
      for (const [k, v] of this.clients) if (v.seat >= 0) k.send({ t: 'over', winner: this.state.winner, tick: this.state.tick });
    }
    this.onTick?.(this);
  }

  /** Pause for decisions. Returns false when there is no remote agent to wait for. */
  private openWindow(): boolean {
    const agents = new Set<number>();
    for (const v of this.clients.values()) if (v.role === 'agent' && v.seat >= 0) agents.add(v.seat);
    this.nextWindowAt = this.state.tick + this.windowTicks;
    if (!agents.size) return false;
    this.awaiting = agents;
    for (const [k, v] of this.clients)
      if (v.role === 'agent' && v.seat >= 0)
        k.send({ t: 'window', tick: this.state.tick, nextAt: this.nextWindowAt, timeoutMs: this.windowTimeoutMs });
    this.windowTimer = setTimeout(() => this.closeWindow(), this.windowTimeoutMs);
    return true;
  }

  private closeWindow(): void {
    this.awaiting = null;
    if (this.windowTimer) clearTimeout(this.windowTimer);
    this.windowTimer = null;
  }

  private pushObservation(conn: Conn, c: Client): void {
    const o = c.reveal && this.debug ? debugRevealObservation(this.state, c.seat) : observe(this.state, c.seat);
    conn.send({ t: 'obs', obs: obsToWire(o), paused: this.paused, speed: this.speed, reveal: c.reveal && this.debug });
  }

  /** Humans get a fresh view every tick (agents must ask, and pay). */
  private broadcastObservations(): void {
    for (const [k, v] of this.clients) if (v.role === 'human' && v.seat >= 0) this.pushObservation(k, v);
  }

  private schedule(): void {
    if (this.timer || this.stopped) return;
    const loop = () => {
      this.timer = null;
      if (this.stopped) return;
      this.tick();
      const delay = this.tickMs === 0 ? 0 : this.tickMs / this.speed;
      this.timer = setTimeout(loop, this.paused || !this.started ? 50 : delay);
    };
    this.timer = setTimeout(loop, 0);
  }

  stop(): void {
    this.stopped = true;
    this.closeWindow();
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
