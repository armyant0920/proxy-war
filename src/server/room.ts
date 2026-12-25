import { makeReplay, BUILD, type LoggedCommand } from '../bots/replay';
import type { Controller } from '../bots/controller';
import { DECISION_INTERVAL } from '../bots/controller';
import { ScriptedBot, STYLES } from '../bots/scripted';
import { debugRevealObservation } from '../gateway/debug';
import { Gateway, type SeatKind } from '../gateway/gateway';
import type { ClientMessage, SeatConfig, SeatState, ServerMessage } from '../gateway/protocol';
import { mapToWire, obsToWire } from '../gateway/wire';
import { applyCommand, createGame, DEFAULT_CONTENT, observe, step, TICK_RATE, type Content, type GameMap, type GameState } from '../sim/index';

/** A connected client, as the room sees it. Real sockets and test fakes both fit. */
export interface Conn {
  send(msg: ServerMessage): void;
}

export interface RoomOptions {
  seats: SeatConfig[];
  seed?: number;
  /** Compiled content pack (units, buildings, heroes...). Default: content/default.json. */
  content?: Content;
  /** A map from a map file; default: generated from the seed. */
  map?: GameMap;
  /** Each seat's faction (keys of the content's factions; default: the first for everyone). */
  factions?: string[];
  /** Wall milliseconds per tick at 1× speed; 0 = run as fast as possible. */
  tickMs?: number;
  /** Allow the "reveal all" debug view. */
  debug?: boolean;
  /** Rooms made in the lobby: whoever may control the game (see mayControl) may also see the whole map. */
  practiceReveal?: boolean;
  /** Start without waiting for every seat (tests, agent-only runs). */
  autoStart?: boolean;
  /**
   * Hero versus: seats may be shared (`hello` with `part`: an agent commanding the army beside a
   * person, a pilot for an agent seat's hero). Off unless the room is made for it: anyone who
   * can connect could otherwise take a part of somebody's side.
   */
  shareSeats?: boolean;
  /**
   * Decision-window mode: every `window` seconds of game time the game pauses
   * until every agent seat sends `ready` (or `windowTimeoutMs` passes).
   * Thinking time then does not cost game time. 0/undefined = real time.
   */
  window?: number;
  windowTimeoutMs?: number;
  /**
   * Continue a game already in progress (a single-player game handed over to
   * an in-page room when the player first delegates units): its state and the
   * commands so far, so the replay still covers the whole game. Seed, content
   * and map come from the state.
   */
  resume?: { state: GameState; log: LoggedCommand[] };
}

interface Client {
  seat: number;
  role: 'human' | 'agent' | 'spectator';
  /** Gateway controller id (= seat for human/lead, a new id for sub-agents and for those sharing a seat); -1 before hello. */
  ctrl: number;
  /** Speaks for a side without taking its seat: a detachment's sub-agent, or one sharing the seat (`part`). */
  sub: boolean;
  /** Sharing a seat (hero versus): the army beside a person, or the hero's pilot beside the seat's lead. */
  part?: 'army' | 'hero';
  reveal: boolean;
  /** Next decision-log entry number to send (humans). */
  notesNext: number;
  /** Name from hello (agents say who they are, e.g. "Claude"). */
  name?: string;
  /** Wall-clock time of this connection's last message: an agent silent for long has probably stopped. */
  lastAt: number;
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
  readonly content: Content | undefined;
  readonly factions: string[] | undefined;
  readonly map: GameMap | undefined;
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
  private readonly practiceReveal: boolean;
  private readonly shareSeats: boolean;
  private autoStart: boolean;
  readonly windowTicks: number;
  readonly windowTimeoutMs: number;
  /** Agent controllers (leads and sub-agents) we are waiting on in the current decision window (null = no window open). */
  awaiting: Set<number> | null = null;
  private nextWindowAt = 0;
  private windowTimer: ReturnType<typeof setTimeout> | null = null;
  /** Called after every tick (tests). */
  onTick?: (room: Room) => void;

  constructor(opts: RoomOptions) {
    this.seats = opts.seats;
    this.content = opts.content ?? opts.resume?.state.content;
    this.factions = opts.factions;
    this.map = opts.map;
    this.tickMs = opts.tickMs ?? 1000 / TICK_RATE;
    this.debug = !!opts.debug;
    this.practiceReveal = !!opts.practiceReveal;
    this.shareSeats = !!opts.shareSeats;
    this.autoStart = !!opts.autoStart;
    this.windowTicks = Math.round((opts.window ?? 0) * TICK_RATE);
    this.windowTimeoutMs = opts.windowTimeoutMs ?? 60_000;
    if (opts.resume) this.newGame(opts.resume.state.seed, opts.resume);
    else this.newGame(opts.seed ?? ((Math.random() * 1e9) | 0));
  }

  private newGame(seed: number, resume?: RoomOptions['resume']): void {
    this.state = resume ? resume.state : createGame({ seed, content: this.content, map: this.map, factions: this.factions });
    this.gateway = new Gateway(this.state, this.seats.map(gatewayKind));
    this.bots = this.seats.map((s) => (s.kind === 'bot' ? new ScriptedBot(STYLES[s.style] ?? STYLES.balanced) : null));
    this.log = resume ? [...resume.log] : [];
    this.pendingMeta = [];
    this.paused = false;
    this.closeWindow();
    this.nextWindowAt = 0;
  }

  // ---- connections ----

  connect(conn: Conn): void {
    this.clients.set(conn, { seat: -1, role: 'human', ctrl: -1, sub: false, reveal: false, notesNext: 0, lastAt: Date.now() });
  }

  /** Each seat as players see it: who is there and whether its AI still answers. */
  seatStates(now = Date.now()): SeatState[] {
    return this.seats.map((s, i) => {
      const lead = [...this.clients.values()].find((c) => c.seat === i && !c.sub && c.role !== 'spectator');
      return {
        kind: s.kind,
        ...(s.kind === 'bot' ? { style: s.style } : {}),
        connected: s.kind === 'bot' || !!lead,
        ...(lead?.name ? { name: lead.name } : {}),
        ...(lead && lead.role === 'agent' ? { idleMs: now - lead.lastAt, deciding: !!this.awaiting?.has(lead.ctrl) } : {}),
      };
    });
  }

  private seatsSentAt = 0;
  /** Tell humans and spectators how the seats stand (on changes, and every second for the idle clocks). */
  private broadcastSeats(): void {
    this.seatsSentAt = Date.now();
    const seats = this.seatStates(this.seatsSentAt);
    for (const [k, v] of this.clients) if ((v.role === 'human' || v.role === 'spectator') && v.seat >= 0) k.send({ t: 'seats', seats });
  }

  disconnect(conn: Conn): void {
    const c = this.clients.get(conn);
    this.clients.delete(conn);
    if (c && c.seat >= 0) queueMicrotask(() => this.broadcastSeats());
    if (c?.sub) this.gateway.remove(c.ctrl);
    if (c && this.awaiting) {
      this.awaiting.delete(c.ctrl);
      if (this.awaiting.size === 0) this.closeWindow();
    }
  }

  /** A seat is taken by its human or lead connection (sub-agents do not occupy seats). */
  private seatTaken(seat: number): boolean {
    for (const c of this.clients.values()) if (c.seat === seat && !c.sub && c.role !== 'spectator') return true;
    return false;
  }

  /** Seats that need a remote player and do not have one. */
  private humanSeats(): number {
    return this.seats.filter((s) => s.kind === 'human').length;
  }

  /**
   * Pause, speed, restart: the one human of a practice room (playing against computers or AI),
   * anyone in a room with no human players (watching AIs), everyone only on a --debug server.
   * Spectators never control a game someone is playing (issue #71).
   */
  private mayControl(c: Client): boolean {
    if (this.debug) return c.role === 'spectator' || (c.role === 'human' && !c.sub);
    const humans = this.humanSeats();
    return (c.role === 'human' && !c.sub && humans < 2) || (c.role === 'spectator' && humans === 0);
  }

  /** The whole map: as for match controls (seeing everything only spoils your own practice). */
  private mayReveal(c: Client): boolean {
    return (this.debug || this.practiceReveal) && this.mayControl(c);
  }

  /** Everyone connected (players, agents, spectators). */
  get clientCount(): number {
    return this.clients.size;
  }

  /** What the lobby shows about this room. */
  summary() {
    const st = this.state;
    return {
      seats: this.seats.map((s, i) => ({ kind: s.kind, ...(s.kind === 'bot' ? { style: s.style } : {}), taken: s.kind === 'bot' || this.seatTaken(i) })),
      started: this.started,
      over: st.over,
      winner: st.over ? st.winner : null,
      tick: st.tick,
      seed: st.seed,
      map: st.map.file?.name ?? null,
      content: st.content.hash === DEFAULT_CONTENT.hash ? null : st.content.name,
      window: this.windowTicks / TICK_RATE,
      spectators: [...this.clients.values()].filter((c) => c.role === 'spectator').length,
      debug: this.debug || (this.practiceReveal && this.humanSeats() < 2),
    };
  }

  waitingFor(): number[] {
    return this.seats.map((s, i) => (s.kind !== 'bot' && !this.seatTaken(i) ? i : -1)).filter((i) => i >= 0);
  }

  private welcome(conn: Conn, c: Client): void {
    conn.send({
      t: 'welcome',
      seat: c.seat,
      kind: gatewayKind(this.seats[c.seat]!),
      role: this.gateway.controller(c.ctrl)?.role ?? 'human',
      detachment: this.gateway.controller(c.ctrl)?.detachment ?? null,
      mode: this.state.mode,
      build: BUILD,
      seed: this.state.seed,
      map: mapToWire(this.state.map, this.state.content),
      seats: this.seats.map((s, i) => ({ kind: s.kind, style: s.kind === 'bot' ? s.style : undefined, connected: s.kind === 'bot' || this.seatTaken(i) })),
      budget: this.gateway.budget(c.ctrl),
      debug: this.mayReveal(c),
      started: this.started,
      window: this.windowTicks / TICK_RATE,
      ...(c.role === 'spectator' ? { spectator: true } : {}),
    });
    if (c.role === 'human' || c.role === 'spectator') this.pushObservation(conn, c);
  }

  /**
   * One message from a connection. Messages are any JSON a client chose to send: a bad one gets
   * BAD_MESSAGE back and never takes the room (or the server around it) down.
   */
  handle(conn: Conn, msg: ClientMessage): void {
    try {
      this.handleMessage(conn, msg);
    } catch (e) {
      try {
        conn.send({ t: 'error', reason: 'BAD_MESSAGE', detail: `could not handle this message: ${(e as Error)?.message ?? 'unknown error'}`.slice(0, 200) });
      } catch {
        /* the connection is gone */
      }
    }
  }

  private handleMessage(conn: Conn, msg: ClientMessage): void {
    const c = this.clients.get(conn);
    if (!c) return;
    if (!msg || typeof msg !== 'object' || typeof (msg as { t?: unknown }).t !== 'string') {
      conn.send({ t: 'error', reason: 'BAD_MESSAGE' });
      return;
    }
    c.lastAt = Date.now();
    switch (msg.t) {
      case 'hello': {
        if (typeof msg.name === 'string') c.name = msg.name.slice(0, 40);
        if (msg.role === 'spectator') {
          // Two people playing each other: watching one side would tell the other where things are.
          if (!this.debug && this.humanSeats() >= 2) return conn.send({ t: 'error', reason: 'NOT_ALLOWED', detail: 'games between two players cannot be watched (yet)' });
          const seat = typeof msg.seat === 'number' && msg.seat >= 0 && msg.seat < this.seats.length ? msg.seat : 0;
          Object.assign(c, { seat, role: 'spectator', ctrl: seat, sub: false });
          this.welcome(conn, c);
          return;
        }
        if (msg.role === 'agent' && (msg.part === 'hero' || (msg.part === 'army' && Number.isInteger(msg.seat) && this.seats[msg.seat!]?.kind === 'human'))) return this.joinPart(conn, c, msg.seat, msg.part);
        if (msg.role === 'agent' && msg.detachment !== undefined && msg.detachment !== null) {
          // Sub-agent: bind to an existing detachment of a side.
          const d = this.state.detachments.find((x) =>
            typeof msg.detachment === 'number' ? x.id === msg.detachment : x.name === msg.detachment && x.owner === msg.seat,
          );
          if (!d) return conn.send({ t: 'error', reason: 'NO_DETACHMENT', detail: `no detachment ${JSON.stringify(msg.detachment)}${typeof msg.detachment === 'string' && msg.seat === undefined ? ' (give seat with a name)' : ''} yet` });
          const r = this.gateway.addSub(d.owner, d.id);
          if (!r.ok) return conn.send({ t: 'error', reason: r.reason === 'NOT_SEATED' ? 'NO_SEAT' : (r.reason as 'NO_DETACHMENT' | 'DETACHMENT_TAKEN' | 'AGENT_LIMIT') });
          this.seatBeside(conn, c, d.owner, r.id);
          return;
        }
        const want = msg.role === 'agent' ? 'agent' : 'human';
        const fits = (i: number) => this.seats[i]?.kind === want && !this.seatTaken(i);
        const seat = Number.isInteger(msg.seat) && fits(msg.seat!) ? msg.seat! : this.seats.findIndex((_, i) => fits(i));
        if (seat < 0) {
          conn.send({ t: 'error', reason: 'NO_SEAT', detail: `no free ${want} seat` });
          return;
        }
        c.seat = seat;
        c.role = want;
        c.ctrl = seat;
        c.sub = false;
        this.welcome(conn, c);
        this.maybeStart();
        this.broadcastSeats();
        return;
      }
      case 'cmd': {
        if (c.seat < 0) return conn.send({ t: 'error', reason: 'NOT_ALLOWED', detail: 'say hello first' });
        if (c.role === 'spectator') return conn.send({ t: 'error', reason: 'NOT_ALLOWED', detail: 'spectators cannot command' });
        if (!this.started) return conn.send({ t: 'result', id: msg.id, ok: false, reason: 'NOT_STARTED' });
        const r = this.gateway.submit(c.ctrl, msg.command);
        if (!r.ok) return conn.send({ t: 'result', id: msg.id, ok: false, reason: r.reason, retryInTicks: r.retryInTicks });
        this.pendingMeta.push({ conn, id: msg.id });
        if (this.paused) this.flushWhilePaused();
        return;
      }
      case 'observe': {
        if (c.seat < 0 || c.role === 'spectator') return conn.send({ t: 'error', reason: 'NOT_ALLOWED', detail: c.seat < 0 ? 'say hello first' : 'spectators get observations pushed' });
        const r = this.gateway.observe(c.ctrl);
        if (!r.ok) return conn.send({ t: 'result', id: msg.id, ok: false, reason: r.reason, retryInTicks: r.retryInTicks });
        conn.send({ t: 'obs', id: msg.id, obs: obsToWire(r.obs), paused: this.paused, speed: this.speed, reveal: false });
        return;
      }
      case 'ready': {
        if (c.role !== 'agent' || c.seat < 0) return;
        if (this.awaiting) {
          this.awaiting.delete(c.ctrl);
          if (this.awaiting.size === 0) this.closeWindow();
        }
        return;
      }
      case 'report': {
        if (c.seat < 0 || c.role !== 'agent') return;
        this.gateway.report(c.ctrl, msg.text);
        return;
      }
      case 'control': {
        // Match controls are for human seats only (local play and debugging); with two or
        // more human players nobody may pause, speed up or restart the others' game.
        if (!this.mayControl(c) || c.seat < 0) return conn.send({ t: 'error', reason: 'NOT_ALLOWED' });
        if (msg.action === 'pause') this.paused = true;
        else if (msg.action === 'resume') this.paused = false;
        else if (msg.action === 'speed' && typeof msg.value === 'number') this.speed = Math.max(0.25, Math.min(8, msg.value));
        else if (msg.action === 'reveal') {
          if (!this.mayReveal(c)) return conn.send({ t: 'error', reason: 'NOT_ALLOWED', detail: 'only the player of a practice game (or a --debug server) may see the whole map' });
          c.reveal = !c.reveal;
        } else if (msg.action === 'restart') {
          this.newGame(typeof msg.value === 'number' ? msg.value : (Math.random() * 1e9) | 0);
          this.started = false;
          for (const v of this.clients.values()) v.notesNext = 0;
          // Sub-agents belonged to detachments of the old game: unseat them. Those sharing a seat keep their part.
          for (const [k, v] of this.clients) {
            const again = v.sub && v.part ? this.gateway.addPart(v.seat, v.part) : null;
            if (again?.ok) v.ctrl = again.id;
            else if (v.sub) {
              k.send({ t: 'error', reason: 'NO_DETACHMENT', detail: 'the game restarted; join again when the lead has created detachments' });
              Object.assign(v, { seat: -1, ctrl: -1, sub: false, part: undefined });
            }
          }
          for (const [k, v] of this.clients) if (v.seat >= 0) this.welcome(k, v);
          this.maybeStart();
          return;
        } else if (msg.action === 'export') {
          conn.send({ t: 'replay', data: this.exportReplay(c.seat) });
          return;
        }
        this.broadcastObservations();
        return;
      }
    }
  }

  /** A connection that speaks for a side without taking its seat is in (a sub-agent, or one sharing the seat). */
  private seatBeside(conn: Conn, c: Client, seat: number, ctrl: number, part?: 'army' | 'hero'): void {
    Object.assign(c, { seat, role: 'agent', ctrl, sub: true, part });
    this.welcome(conn, c);
    if (this.awaiting) {
      // Joining mid-window: it gets this window too.
      this.awaiting.add(c.ctrl);
      conn.send({ t: 'window', tick: this.state.tick, nextAt: this.nextWindowAt, timeoutMs: this.windowTimeoutMs });
    }
  }

  /**
   * Share a seat (hero versus): "army" beside the person of a human seat, "hero" (the pilot)
   * beside the lead of an agent seat. Only in a room made for it (`shareSeats`); a seat played by
   * the room's own script cannot be shared.
   */
  private joinPart(conn: Conn, c: Client, seat: number | undefined, part: 'army' | 'hero'): void {
    if (!this.shareSeats) return conn.send({ t: 'error', reason: 'NOT_ALLOWED', detail: 'this room does not share seats (hello.part is for hero-versus rooms)' });
    const kind = Number.isInteger(seat) ? this.seats[seat!]?.kind : undefined;
    if (seat === undefined || kind !== (part === 'army' ? 'human' : 'agent'))
      return conn.send({ t: 'error', reason: 'NO_SEAT', detail: part === 'army' ? 'the army beside a person needs a human seat (give seat)' : 'a hero pilot needs an agent seat (give seat)' });
    const r = this.gateway.addPart(seat, part);
    if (!r.ok) return conn.send(r.reason === 'AGENT_LIMIT' ? { t: 'error', reason: 'AGENT_LIMIT' } : { t: 'error', reason: 'NO_SEAT', detail: `seat ${seat} already has ${part === 'army' ? 'an agent commanding its army' : 'a hero pilot'}` });
    this.seatBeside(conn, c, seat, r.id, part);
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

  /** The whole game so far, with every side's decision log. */
  exportReplay(pid?: number) {
    return makeReplay(this.state, this.log, { pid, notes: this.gateway.notesFor('all', 0).entries });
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

  /** Pause or resume from the page that runs this room (e.g. while its AI waits for the player to fix a problem). */
  setPaused(p: boolean): void {
    if (this.paused === p) return;
    this.paused = p;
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
        const rep = bot.report?.(o.obs);
        if (rep) this.gateway.report(pid, rep);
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
    for (const v of this.clients.values()) if (v.role === 'agent' && v.seat >= 0) agents.add(v.ctrl);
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
    const o = c.reveal && this.mayReveal(c) ? debugRevealObservation(this.state, c.seat) : observe(this.state, c.seat);
    conn.send({ t: 'obs', obs: obsToWire(o), paused: this.paused, speed: this.speed, reveal: c.reveal && this.mayReveal(c) });
  }

  /** Humans get a fresh view every tick (agents must ask, and pay), plus their side's new log entries. */
  private broadcastObservations(): void {
    for (const [k, v] of this.clients) {
      if ((v.role !== 'human' && v.role !== 'spectator') || v.seat < 0) continue;
      this.pushObservation(k, v);
      const n = this.gateway.notesFor(v.reveal && this.mayReveal(v) ? 'all' : v.seat, v.notesNext);
      v.notesNext = n.next;
      if (n.entries.length) k.send({ t: 'notes', entries: n.entries });
    }
  }

  private schedule(): void {
    if (this.timer || this.stopped) return;
    const loop = () => {
      this.timer = null;
      if (this.stopped) return;
      this.tick();
      if (Date.now() - this.seatsSentAt >= 1000) this.broadcastSeats();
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
