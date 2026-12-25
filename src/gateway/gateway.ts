import { describeCommand, type NoteEntry } from './notes';
import {
  BUDGETS,
  MODES,
  NOTES,
  TICK_RATE,
  observe,
  type BucketSpec,
  type Command,
  type EntityId,
  type GameState,
  type Observation,
  type PlayerId,
  type QueuedCommand,
} from '../sim/index';

/** human: pushed a view every tick, anti-macro cap only. agent: pulls views, hard budget. */
export type SeatKind = 'human' | 'agent';

/**
 * Who is speaking for a side:
 * human — a person (anti-macro cap only);
 * lead  — the side's main agent: commands everything, keeps the budget not given to detachments;
 * sub   — a sub-agent bound to one detachment: commands only its units, with that detachment's share;
 * pilot — an agent that drives only the side's hero (hero versus), with the mode's pilot share.
 *
 * A seat can be shared (hero versus): a lead beside a person (the person drives the hero), or a
 * lead beside a pilot. Such a lead commands everything except the hero.
 */
export type ControllerRole = 'human' | 'lead' | 'sub' | 'pilot';

export type GatewayReject =
  | 'ACTION_BUDGET'
  | 'OBSERVE_BUDGET'
  | 'NOT_SEATED'
  | 'NOT_YOUR_UNITS'
  | 'LEAD_ONLY'
  | 'AGENT_LIMIT'
  | 'DETACHMENT_TAKEN'
  | 'NO_DETACHMENT'
  | 'TOO_FREQUENT'
  | 'HERO_NOT_YOURS'
  | 'HERO_ONLY'
  | 'PART_TAKEN';

export interface BudgetStatus {
  /** Whole commands available right now. */
  commands: number;
  commandsPerSecond: number;
  /** Whole observations available right now; null = unlimited. */
  observations: number | null;
  observationsPerSecond: number | null;
  /** Percent of the side's order budget this controller holds (agents only). */
  sharePercent?: number;
}

/** What an agent receives: its observation, its own budget and role, so it can plan. */
export interface AgentObservation extends Observation {
  budget: BudgetStatus;
  /** `heroBy`: someone else drives this side's hero (a person, or a pilot); it is not this controller's to command. */
  you: { role: ControllerRole; detachment: EntityId | null; heroBy?: 'human' | 'pilot' };
}

/** Token bucket refilled by game ticks (deterministic, pauses with the game). */
class Bucket {
  private tokens: number;
  private last: number;
  constructor(
    public spec: BucketSpec,
    tick: number,
  ) {
    this.tokens = spec.capacity;
    this.last = tick;
  }
  private refill(tick: number): void {
    if (tick > this.last) {
      this.tokens = Math.min(this.spec.capacity, this.tokens + ((tick - this.last) * this.spec.perSecond) / TICK_RATE);
      this.last = tick;
    }
  }
  /** Change the rate from now on (budget re-split); stored tokens are kept up to the new capacity. */
  setSpec(spec: BucketSpec, tick: number): void {
    if (spec.capacity === this.spec.capacity && spec.perSecond === this.spec.perSecond) return;
    this.refill(tick);
    this.spec = spec;
    this.tokens = Math.min(this.tokens, spec.capacity);
  }
  take(tick: number): boolean {
    this.refill(tick);
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
  available(tick: number): number {
    this.refill(tick);
    return Math.floor(this.tokens);
  }
  /** Ticks until one token is available (Infinity if the rate is zero). */
  waitTicks(tick: number): number {
    this.refill(tick);
    if (this.tokens >= 1) return 0;
    if (this.spec.perSecond <= 0) return Infinity;
    return Math.ceil(((1 - this.tokens) * TICK_RATE) / this.spec.perSecond);
  }
}

interface Controller {
  id: number;
  pid: PlayerId;
  role: ControllerRole;
  detachment: EntityId | null;
  commands: Bucket;
  observations: Bucket | null;
  lastReportTick: number;
}

/** Orders a sub-agent may give, always limited to its own detachment's units. */
const SUB_ALLOWED = new Set<Command['type']>(['move', 'attackMove', 'attack', 'stop', 'capture', 'guard', 'setStance']);
/** Commands that are the hero's own (no unit list): only whoever drives the hero sends them. */
export const HERO_COMMANDS = new Set<Command['type']>(['pickHero', 'chooseTalent', 'useSkill', 'roll', 'reload', 'target']);
/** Unit orders a pilot may give, with the hero as their only unit. */
const PILOT_ORDERS = new Set<Command['type']>([...SUB_ALLOWED, 'steer']);

/**
 * The single door between controllers and the simulation. Every command and
 * every observation passes here and is charged against that controller's
 * budget. A side's order budget is split: each detachment gets its share,
 * the lead keeps the rest — adding agents never raises the side's total.
 * Pure logic (no I/O): the server, headless matches and tests all use it.
 */
export class Gateway {
  private controllers = new Map<number, Controller>();
  private nextId: number;
  private queue: QueuedCommand[] = [];
  /**
   * The decision log: reasons attached to accepted orders, and reports.
   * Each entry belongs to one side; use notesFor() to hand them out.
   */
  notes: NoteEntry[] = [];
  /** Total entries ever logged (so readers can ask "since"). */
  notesTotal = 0;

  /** One controller per seat is created up front, with id = seat (human seats → human, agent seats → lead). */
  constructor(
    private state: GameState,
    readonly seats: SeatKind[],
  ) {
    this.nextId = seats.length;
    this.createSeatControllers();
  }

  private createSeatControllers(): void {
    this.controllers.clear();
    this.seats.forEach((k, pid) => {
      const role: ControllerRole = k === 'human' ? 'human' : 'lead';
      this.controllers.set(pid, this.makeController(pid, pid, role, null));
    });
  }

  private makeController(id: number, pid: PlayerId, role: ControllerRole, detachment: EntityId | null): Controller {
    const obsSpec = role === 'human' ? BUDGETS.human.observations : MODES[this.state.mode]!.agentObservations;
    const c: Controller = {
      id,
      pid,
      role,
      detachment,
      commands: new Bucket(role === 'human' ? BUDGETS.human.commands : { capacity: 0, perSecond: 0 }, this.state.tick),
      observations: obsSpec ? new Bucket(obsSpec, this.state.tick) : null,
      lastReportTick: -Infinity,
    };
    if (role !== 'human') {
      // Start full at its current share.
      const spec = this.agentSpec(c);
      c.commands = new Bucket(spec, this.state.tick);
    }
    return c;
  }

  /** Point the gateway at a new game (restart), resetting budgets and dropping sub-agents. */
  reset(state: GameState): void {
    this.state = state;
    this.queue = [];
    this.notes = [];
    this.notesTotal = 0;
    this.createSeatControllers();
  }

  /** Percent of the side's order budget this agent holds right now. */
  private sharePercent(c: Controller): number {
    const mine = this.state.detachments.filter((d) => d.owner === c.pid);
    if (c.role === 'sub') return mine.find((d) => d.id === c.detachment)?.share ?? 0;
    // A pilot's share comes out of what the detachments left the lead: the side's total never grows.
    const left = 100 - mine.reduce((a, d) => a + d.share, 0);
    const pilot = this.find(c.pid, 'pilot') ? Math.min(MODES[this.state.mode]!.pilotShare, left) : 0;
    return c.role === 'pilot' ? pilot : left - pilot;
  }

  private find(pid: PlayerId, role: ControllerRole): Controller | undefined {
    for (const c of this.controllers.values()) if (c.pid === pid && c.role === role) return c;
    return undefined;
  }

  /** Who else drives this lead's hero, if its seat is shared (hero versus). */
  private heroBy(c: Controller): 'human' | 'pilot' | undefined {
    if (c.role !== 'lead') return undefined;
    return this.find(c.pid, 'pilot') ? 'pilot' : this.seats[c.pid] === 'human' ? 'human' : undefined;
  }

  /**
   * Share a seat (hero versus). `army` on a person's seat: an agent lead joins beside the
   * person and commands the base and the army, never the hero (the person drives it). `hero`
   * on an agent seat: a pilot joins and commands only the hero; the seat's lead loses it.
   * One of each per side, within the mode's agents per side.
   */
  addPart(pid: PlayerId, part: 'army' | 'hero'): { ok: true; id: number } | { ok: false; reason: GatewayReject } {
    const seat = this.seats[pid];
    if (seat === undefined || seat !== (part === 'army' ? 'human' : 'agent')) return { ok: false, reason: 'NOT_SEATED' };
    const role: ControllerRole = part === 'army' ? 'lead' : 'pilot';
    if (this.find(pid, role)) return { ok: false, reason: 'PART_TAKEN' };
    if (this.agentsOn(pid) >= MODES[this.state.mode]!.maxAgentsPerSide) return { ok: false, reason: 'AGENT_LIMIT' };
    const id = this.nextId++;
    const c = this.makeController(id, pid, role, null);
    this.controllers.set(id, c);
    // A pilot's share exists once it is on the side: start it full at that share, like any agent.
    c.commands = new Bucket(this.agentSpec(c), this.state.tick);
    return { ok: true, id };
  }

  private agentSpec(c: Controller): BucketSpec {
    const mode = MODES[this.state.mode]!;
    const p = this.sharePercent(c) / 100;
    const perSecond = Math.min(mode.sideCommands.perSecond * p, mode.agentCommandCap.perSecond);
    if (perSecond <= 0) return { capacity: 0, perSecond: 0 };
    const capacity = Math.max(1, Math.min(mode.sideCommands.capacity * p, mode.agentCommandCap.capacity));
    return { capacity, perSecond };
  }

  /** Follow budget re-splits (detachments created, re-shared, disbanded). */
  private sync(c: Controller): void {
    if (c.role !== 'human') c.commands.setSpec(this.agentSpec(c), this.state.tick);
  }

  /** Agents (lead + subs) currently speaking for a side. */
  agentsOn(pid: PlayerId): number {
    let n = 0;
    for (const c of this.controllers.values()) if (c.pid === pid && c.role !== 'human') n++;
    return n;
  }

  /**
   * Attach a sub-agent to one of the side's detachments. Limited by the mode's
   * agents per side, and one agent per detachment.
   */
  addSub(pid: PlayerId, detachmentId: EntityId): { ok: true; id: number } | { ok: false; reason: GatewayReject } {
    if (pid < 0 || pid >= this.seats.length) return { ok: false, reason: 'NOT_SEATED' };
    const d = this.state.detachments.find((x) => x.id === detachmentId && x.owner === pid);
    if (!d) return { ok: false, reason: 'NO_DETACHMENT' };
    for (const c of this.controllers.values()) if (c.role === 'sub' && c.detachment === d.id) return { ok: false, reason: 'DETACHMENT_TAKEN' };
    if (this.agentsOn(pid) >= MODES[this.state.mode]!.maxAgentsPerSide) return { ok: false, reason: 'AGENT_LIMIT' };
    const id = this.nextId++;
    this.controllers.set(id, this.makeController(id, pid, 'sub', d.id));
    return { ok: true, id };
  }

  /** Detach a sub-agent, a pilot or a lead that joined beside a person (disconnect). Seat controllers stay. */
  remove(id: number): void {
    if (id >= this.seats.length) this.controllers.delete(id);
  }

  controller(id: number): { pid: PlayerId; role: ControllerRole; detachment: EntityId | null } | undefined {
    const c = this.controllers.get(id);
    return c ? { pid: c.pid, role: c.role, detachment: c.detachment } : undefined;
  }

  /** A shared seat: the pilot gives only the hero's commands, the lead beside it (or beside a person) never does. */
  private heroRule(c: Controller, command: Command): GatewayReject | null {
    const shared = c.role === 'lead' && this.heroBy(c) !== undefined;
    if (c.role !== 'pilot' && !shared) return null;
    const own = HERO_COMMANDS.has(command.type);
    const ids = (command as { unitIds?: unknown }).unitIds;
    const hero = this.state.players[c.pid]?.hero?.unitId ?? null;
    if (shared) return own || (Array.isArray(ids) && hero !== null && ids.includes(hero)) ? 'HERO_NOT_YOURS' : null;
    if (own) return null;
    return PILOT_ORDERS.has(command.type) && Array.isArray(ids) && ids.length === 1 && ids[0] === hero ? null : 'HERO_ONLY';
  }

  /** May this controller give this order at all? (Checked before charging the budget.) */
  private permitted(c: Controller, command: Command): GatewayReject | null {
    if (c.role !== 'sub') return this.heroRule(c, command);
    if (!this.state.detachments.some((d) => d.id === c.detachment && d.owner === c.pid)) return 'NO_DETACHMENT';
    if (!command || !SUB_ALLOWED.has(command.type)) return 'LEAD_ONLY';
    const ids = (command as { unitIds?: unknown }).unitIds;
    if (Array.isArray(ids)) {
      for (const id of ids) {
        const u = this.state.units.find((x) => x.id === id && x.hp > 0);
        if (u && (u.owner !== c.pid || u.detachment !== c.detachment)) return 'NOT_YOUR_UNITS';
      }
    }
    return null;
  }

  /**
   * Charge one command against the controller's budget and queue it for the
   * next step. The budget is spent even if the simulation later rejects the
   * command, so probing with invalid commands is not free.
   */
  submit(id: number, command: Command): { ok: true } | { ok: false; reason: GatewayReject | 'BAD_ARGS'; retryInTicks?: number } {
    const c = this.controllers.get(id);
    if (!c) return { ok: false, reason: 'NOT_SEATED' };
    // Commands arrive from the network as any JSON: anything that is not an object with a type is
    // refused here (not charged), so nothing below can trip over it.
    if (!command || typeof command !== 'object' || Array.isArray(command) || typeof (command as { type?: unknown }).type !== 'string')
      return { ok: false, reason: 'BAD_ARGS' };
    const denied = this.permitted(c, command);
    if (denied) return { ok: false, reason: denied };
    this.sync(c);
    if (!c.commands.take(this.state.tick)) {
      const wait = c.commands.waitTicks(this.state.tick);
      return { ok: false, reason: 'ACTION_BUDGET', retryInTicks: Number.isFinite(wait) ? wait : undefined };
    }
    this.queue.push({ player: c.pid, command });
    if (typeof command.note === 'string' && command.note.trim()) {
      let order: string;
      try {
        order = describeCommand(command, this.state, c.pid);
      } catch {
        order = String(command.type).slice(0, 40);
      }
      this.log(c, 'order', command.note.trim().slice(0, NOTES.maxOrderNote), order);
    }
    return { ok: true };
  }

  /**
   * A periodic summary from a controller ("my read of the battle and my plan").
   * Free (it does not change the game) but rate-limited.
   */
  report(id: number, text: string): { ok: true } | { ok: false; reason: GatewayReject } {
    const c = this.controllers.get(id);
    if (!c) return { ok: false, reason: 'NOT_SEATED' };
    const t = typeof text === 'string' ? text.trim().slice(0, NOTES.maxReport) : '';
    if (!t) return { ok: true };
    if (this.state.tick - c.lastReportTick < NOTES.minReportGapSeconds * TICK_RATE) return { ok: false, reason: 'TOO_FREQUENT' };
    c.lastReportTick = this.state.tick;
    this.log(c, 'report', t);
    return { ok: true };
  }

  private log(c: Controller, kind: NoteEntry['kind'], text: string, order?: string): void {
    const det = c.role === 'sub' ? (this.state.detachments.find((d) => d.id === c.detachment)?.name ?? null) : null;
    this.notes.push({ tick: this.state.tick, pid: c.pid, role: c.role, detachment: det, kind, text, ...(order ? { order } : {}) });
    this.notesTotal++;
    if (this.notes.length > NOTES.keep) this.notes.splice(0, this.notes.length - NOTES.keep);
  }

  /**
   * Log entries numbered `since` and later, for one side (or every side for
   * debug/spectators), with the next number to ask for.
   */
  notesFor(pid: number | 'all', since: number): { entries: NoteEntry[]; next: number } {
    const first = this.notesTotal - this.notes.length;
    const from = Math.max(0, since - first);
    const entries = this.notes.slice(from).filter((e) => pid === 'all' || e.pid === pid);
    return { entries, next: this.notesTotal };
  }

  /** Commands for the next step, in arrival order. */
  drain(): QueuedCommand[] {
    const q = this.queue;
    this.queue = [];
    return q;
  }

  /** An observation for the controller (its side's view), charged against its look budget (if any). */
  observe(id: number): { ok: true; obs: AgentObservation } | { ok: false; reason: GatewayReject; retryInTicks?: number } {
    const c = this.controllers.get(id);
    if (!c) return { ok: false, reason: 'NOT_SEATED' };
    if (c.observations && !c.observations.take(this.state.tick)) {
      return { ok: false, reason: 'OBSERVE_BUDGET', retryInTicks: c.observations.waitTicks(this.state.tick) };
    }
    return {
      ok: true,
      obs: { ...observe(this.state, c.pid), budget: this.budget(id), you: this.you(c) },
    };
  }

  private you(c: Controller): AgentObservation['you'] {
    const heroBy = this.heroBy(c);
    return { role: c.role, detachment: c.detachment, ...(heroBy ? { heroBy } : {}) };
  }

  budget(id: number): BudgetStatus {
    const c = this.controllers.get(id)!;
    this.sync(c);
    const o = c.observations;
    return {
      commands: c.commands.available(this.state.tick),
      commandsPerSecond: c.commands.spec.perSecond,
      observations: o ? o.available(this.state.tick) : null,
      observationsPerSecond: o ? o.spec.perSecond : null,
      ...(c.role === 'human' ? {} : { sharePercent: this.sharePercent(c) }),
    };
  }
}
