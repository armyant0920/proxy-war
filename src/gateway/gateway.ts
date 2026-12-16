import {
  BUDGETS,
  TICK_RATE,
  observe,
  type BucketSpec,
  type Command,
  type GameState,
  type Observation,
  type PlayerId,
  type QueuedCommand,
} from '../sim/index';

/** human: pushed a view every tick, anti-macro cap only. agent: pulls views, hard budget. */
export type SeatKind = 'human' | 'agent';

export type GatewayReject = 'ACTION_BUDGET' | 'OBSERVE_BUDGET' | 'NOT_SEATED';

export interface BudgetStatus {
  /** Whole commands available right now. */
  commands: number;
  commandsPerSecond: number;
  /** Whole observations available right now; null = unlimited. */
  observations: number | null;
  observationsPerSecond: number | null;
}

/** What an agent receives: its observation plus its own budget, so it can plan. */
export interface AgentObservation extends Observation {
  budget: BudgetStatus;
}

/** Token bucket refilled by game ticks (deterministic, pauses with the game). */
class Bucket {
  private tokens: number;
  private last: number;
  constructor(readonly spec: BucketSpec, tick: number) {
    this.tokens = spec.capacity;
    this.last = tick;
  }
  private refill(tick: number): void {
    if (tick > this.last) {
      this.tokens = Math.min(this.spec.capacity, this.tokens + ((tick - this.last) * this.spec.perSecond) / TICK_RATE);
      this.last = tick;
    }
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
  /** Ticks until one token is available. */
  waitTicks(tick: number): number {
    this.refill(tick);
    return this.tokens >= 1 ? 0 : Math.ceil(((1 - this.tokens) * TICK_RATE) / this.spec.perSecond);
  }
}

/**
 * The single door between controllers and the simulation. Every command and
 * every observation passes here and is charged against the seat's budget.
 * Pure logic (no I/O): the server, headless matches and tests all use it.
 */
export class Gateway {
  private commands: Bucket[];
  private observations: (Bucket | null)[];
  private queue: QueuedCommand[] = [];

  constructor(
    private state: GameState,
    readonly seats: SeatKind[],
  ) {
    this.commands = seats.map((k) => new Bucket(BUDGETS[k].commands, state.tick));
    this.observations = seats.map((k) => {
      const spec = BUDGETS[k].observations;
      return spec ? new Bucket(spec, state.tick) : null;
    });
  }

  /** Point the gateway at a new game (restart), resetting budgets. */
  reset(state: GameState): void {
    this.state = state;
    this.queue = [];
    this.commands = this.seats.map((k) => new Bucket(BUDGETS[k].commands, state.tick));
    this.observations = this.seats.map((k) => {
      const spec = BUDGETS[k].observations;
      return spec ? new Bucket(spec, state.tick) : null;
    });
  }

  /**
   * Charge one command against the seat's budget and queue it for the next
   * step. The budget is spent even if the simulation later rejects the
   * command, so probing with invalid commands is not free.
   */
  submit(pid: PlayerId, command: Command): { ok: true } | { ok: false; reason: GatewayReject; retryInTicks?: number } {
    const bucket = this.commands[pid];
    if (!bucket) return { ok: false, reason: 'NOT_SEATED' };
    if (!bucket.take(this.state.tick)) return { ok: false, reason: 'ACTION_BUDGET', retryInTicks: bucket.waitTicks(this.state.tick) };
    this.queue.push({ player: pid, command });
    return { ok: true };
  }

  /** Commands for the next step, in arrival order. */
  drain(): QueuedCommand[] {
    const q = this.queue;
    this.queue = [];
    return q;
  }

  /** An observation for the seat, charged against its observation budget (if any). */
  observe(pid: PlayerId): { ok: true; obs: AgentObservation } | { ok: false; reason: GatewayReject; retryInTicks?: number } {
    if (pid < 0 || pid >= this.seats.length) return { ok: false, reason: 'NOT_SEATED' };
    const bucket = this.observations[pid];
    if (bucket && !bucket.take(this.state.tick)) {
      return { ok: false, reason: 'OBSERVE_BUDGET', retryInTicks: bucket.waitTicks(this.state.tick) };
    }
    return { ok: true, obs: { ...observe(this.state, pid), budget: this.budget(pid) } };
  }

  budget(pid: PlayerId): BudgetStatus {
    const c = this.commands[pid]!;
    const o = this.observations[pid] ?? null;
    return {
      commands: c.available(this.state.tick),
      commandsPerSecond: c.spec.perSecond,
      observations: o ? o.available(this.state.tick) : null,
      observationsPerSecond: o ? o.spec.perSecond : null,
    };
  }
}
