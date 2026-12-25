/**
 * MCP bridge: lets an MCP client (Claude Desktop, local-model clients, …)
 * command one side of a proxy-war game. It connects to the game server as an
 * agent seat, so every look and every order goes through the server's
 * Gateway and its budgets — exactly like any other agent.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import WebSocket from 'ws';
import { z } from 'zod';
import { BUILD } from '../bots/replay';
import { findSpot, toward } from '../bots/placement';
import type { ClientMessage, ServerMessage } from '../gateway/protocol';
import { wsConnector, type Channel, type Connector } from '../net/channel';
import { b64ToBytes, obsFromWire, type WireMap } from '../gateway/wire';
import { STANCES, type HeroId, TICK_RATE, type Command, type Observation, type BuildingType, type Stance, type UnitType } from '../sim/index';
import type { BudgetStatus, ControllerRole } from '../gateway/gateway';
import { asciiMap, briefing, diffEvents, fmtTime, pointLabel, rulesText } from './situation';

type Obs = Observation & { budget?: BudgetStatus; you?: { role: ControllerRole; detachment: number | null; heroBy?: 'human' | 'pilot' } };

/** One agent connection to the game server, with promise-based helpers. */
export class GameLink {
  private ch: Channel | null = null;
  private readonly connector: Connector;
  private ready: Promise<void> | null = null;
  private nextId = 1;
  private pending = new Map<number, (m: ServerMessage) => void>();
  /** Orders sent inside a decision window, by request id: their result comes later, and a refusal should say which order it was. */
  private late = new Map<number, string>();
  private tickWaiters: { at: number; ok: () => void }[] = [];
  private windowWaiters: (() => void)[] = [];
  map: WireMap | null = null;
  private terrain: Uint8Array | undefined;
  seat = -1;
  role: ControllerRole | null = null;
  detachmentId: number | null = null;
  tick = 0;
  started = false;
  windowMode = false;
  windowOpen = false;
  over: { winner: number | null } | null = null;
  lastObs: Obs | null = null;
  groups = new Map<string, number[]>();
  /** What went wrong lately (connection, refusals), for the diagnose tool. */
  problems: string[] = [];
  /** When the commander last called a tool (before the current call): a long gap means it stopped. */
  lastCallAt = 0;
  private callAt = 0;
  /** Note a tool call (for diagnose). */
  called(): void {
    this.lastCallAt = this.callAt;
    this.callAt = Date.now();
  }
  /** Events not yet shown to the commander. `human` = a message from the player: wait_for_event returns at once. */
  events: { text: string; major: boolean; human?: boolean }[] = [];

  constructor(
    /** A ws:// URL (Node: the `ws` package) or a connector, e.g. an in-memory link to a Room in the same page. */
    target: string | Connector,
    readonly wantSeat?: number,
    readonly name = 'mcp-bridge',
    /** Join as a sub-agent of this detachment (name needs wantSeat, or an id). */
    readonly detachment?: string | number,
    /**
     * "army" (hero versus): command the side's base and army, never its hero, which someone else
     * drives: the person of a human seat (the link joins beside them), or a pilot on an agent seat.
     */
    readonly part?: 'army',
  ) {
    this.connector = typeof target === 'string' ? wsConnector(target, WebSocket as never) : target;
  }

  /** A message from the human player, shown in the next situation; wakes wait_for_event. */
  notify(text: string): void {
    this.events.push({ text, major: true, human: true });
  }

  /** The state of this connection and the game, for when the player says something is wrong. */
  diagnostics(): Record<string, unknown> {
    return {
      server: this.connector.label ?? 'the game',
      connected: !!this.ch,
      seat: this.seat,
      role: this.role,
      started: this.started,
      over: this.over,
      decisionWindows: this.windowMode,
      windowOpen: this.windowOpen,
      tick: this.tick,
      problems: this.problems.slice(-10),
    };
  }

  /** Connect (once) and wait for the seat to be assigned. */
  ensure(): Promise<void> {
    if (this.ready) return this.ready;
    const where = this.connector.label ?? 'the game';
    this.ready = new Promise<void>((ok, fail0) => {
      const fail = (e: Error) => {
        this.problems.push(`${new Date().toISOString()} ${e.message}`);
        if (this.problems.length > 20) this.problems.shift();
        fail0(e);
      };
      const ch = this.connector({
        error: (e) => {
          this.ready = null;
          // A connector that already explains what to do (the local-game mode) is passed through as is.
          fail((e as { explained?: boolean }).explained ? e : new Error(`cannot reach the game server at ${where} (${e.message}). Start it with: npm run server -- --p0 human --p1 agent`));
        },
        close: () => {
          this.ready = null;
          this.ch = null;
          // Closed before we got a seat: give up now instead of leaving the tool call waiting.
          fail(new Error(`the game server at ${where} closed the connection before giving us a seat`));
        },
        open: () => this.raw({ t: 'hello', role: 'agent', seat: this.wantSeat, name: this.name, detachment: this.detachment, ...(this.part ? { part: this.part } : {}) }),
        message: (m) => {
          if (m.t === 'welcome') ok();
          if (m.t === 'error' && m.reason === 'NO_ROOM') fail(new Error(`${m.detail ?? 'no such room'} — the room may have been closed; restart the game server`));
          if (m.t === 'error' && m.reason === 'NO_SEAT') fail(new Error(`the server has no free agent seat (${m.detail ?? ''})`));
          if (m.t === 'error' && (m.reason === 'NO_DETACHMENT' || m.reason === 'DETACHMENT_TAKEN' || m.reason === 'AGENT_LIMIT')) {
            ch.close();
            fail(
              new Error(
                m.reason === 'NO_DETACHMENT'
                  ? `detachment ${JSON.stringify(this.detachment)} does not exist yet — the side's lead must create it first. Try again later.`
                  : m.reason === 'DETACHMENT_TAKEN'
                    ? `another agent already commands detachment ${JSON.stringify(this.detachment)}`
                    : 'this side already has the maximum number of agents for this mode',
              ),
            );
          }
          this.receive(m);
        },
      });
      this.ch = ch;
    });
    return this.ready;
  }

  private raw(m: ClientMessage): void {
    this.ch?.send(m);
  }

  private receive(m: ServerMessage): void {
    switch (m.t) {
      case 'welcome':
        this.seat = m.seat;
        this.role = m.role;
        this.detachmentId = m.detachment;
        this.map = m.map;
        this.terrain = b64ToBytes(m.map.terrain);
        this.started = m.started;
        this.windowMode = m.window > 0;
        this.over = null;
        this.lastObs = null;
        break;
      case 'start':
        this.started = true;
        break;
      case 'tick':
        this.tick = m.tick;
        this.windowOpen = false;
        this.tickWaiters = this.tickWaiters.filter((w) => (m.tick >= w.at ? (w.ok(), false) : true));
        break;
      case 'window':
        this.windowMode = true;
        this.windowOpen = true;
        this.tick = m.tick;
        for (const w of this.windowWaiters.splice(0)) w();
        break;
      case 'over':
        this.over = { winner: m.winner };
        for (const w of this.windowWaiters.splice(0)) w();
        for (const w of this.tickWaiters.splice(0)) w.ok();
        break;
      case 'obs':
      case 'result':
        if (m.id !== undefined) {
          const p = this.pending.get(m.id);
          if (p) {
            this.pending.delete(m.id);
            p(m);
          } else if (m.t === 'result') {
            const what = this.late.get(m.id);
            this.late.delete(m.id);
            if (!m.ok) this.events.push({ text: `an earlier order was refused${what ? ` (${what})` : ''}: ${m.reason}`, major: false });
          }
        }
        break;
    }
  }

  private request(msg: ClientMessage & { id: number }, timeoutMs: number): Promise<ServerMessage | null> {
    return new Promise((ok) => {
      const t = setTimeout(() => {
        this.pending.delete(msg.id);
        ok(null);
      }, timeoutMs);
      this.pending.set(msg.id, (m) => {
        clearTimeout(t);
        ok(m);
      });
      this.raw(msg);
    });
  }

  /** Resolve after `ticks` more game ticks (or at game over). */
  waitTicks(ticks: number): Promise<void> {
    if (this.over) return Promise.resolve();
    return new Promise((ok) => this.tickWaiters.push({ at: this.tick + ticks, ok }));
  }

  /** Resolve at the next decision window (or game over). */
  waitWindow(): Promise<void> {
    if (this.over) return Promise.resolve();
    return new Promise((ok) => this.windowWaiters.push(ok));
  }

  /** Send a summary to the side's decision log. */
  report(text: string): void {
    this.raw({ t: 'report', text });
  }

  endTurn(): void {
    this.windowOpen = false;
    this.raw({ t: 'ready' });
  }

  /**
   * Look at the battlefield (costs one look). If the look budget is empty,
   * waits for it in real time; inside a decision window (no refill) it
   * returns the last view instead, marked stale.
   */
  async observe(): Promise<{ obs: Obs; stale: boolean }> {
    await this.ensure();
    for (let attempt = 0; attempt < 20; attempt++) {
      const id = this.nextId++;
      const m = await this.request({ t: 'observe', id }, 5000);
      if (m?.t === 'obs' && this.map) {
        const obs: Obs = obsFromWire(m.obs, this.map, this.terrain);
        if (this.lastObs) this.events.push(...diffEvents(this.lastObs, obs));
        this.lastObs = obs;
        this.tick = Math.max(this.tick, obs.tick);
        return { obs, stale: false };
      }
      if (m?.t === 'result' && !m.ok && m.reason === 'OBSERVE_BUDGET') {
        if (this.windowOpen && this.lastObs) return { obs: this.lastObs, stale: true };
        await this.waitTicks(Math.max(1, m.retryInTicks ?? 5));
        continue;
      }
      if (this.lastObs) return { obs: this.lastObs, stale: true };
      throw new Error('no answer from the game server');
    }
    if (this.lastObs) return { obs: this.lastObs, stale: true };
    throw new Error('could not observe');
  }

  /** Send one order. Waits briefly for the result; inside a decision window it is only queued. */
  async command(command: Command, label?: string): Promise<string> {
    await this.ensure();
    const id = this.nextId++;
    const m = await this.request({ t: 'cmd', id, command }, this.windowOpen ? 150 : 1500);
    if (!m) {
      this.late.set(id, label ?? describeCommand(command));
      if (this.late.size > 200) this.late.delete(this.late.keys().next().value!);
      return 'queued (it applies when the game advances; refusals will be reported in the next situation)';
    }
    if (m.t === 'result') {
      if (m.ok) return 'ok';
      return `refused: ${m.reason}${m.retryInTicks ? ` (budget refills in ${(m.retryInTicks / TICK_RATE).toFixed(1)}s of game time)` : ''}`;
    }
    return 'ok';
  }

  close(): void {
    this.ch?.close();
  }
}

const SUB_INSTRUCTIONS = `You command ONE DETACHMENT of a side in proxy-war, a real-time strategy game. Your lead gave you a mission (see get_situation) and a share of the side's order budget.
Loop: call get_rules once, then get_situation; order your units (move, attack_move, attack, capture, guard, stop, set_stance); then call wait_for_event and repeat until the game is over.
You can only command units of your detachment. Refer to them by id, group label from the last situation (e.g. "G1"), or "all".
Explain yourself: give a short "why" with your orders and call report about every 30 seconds of game time. Write them in the language the user talks to you in.`;

export const INSTRUCTIONS = `You are the commander of one side in proxy-war, a real-time strategy game.
Loop: call get_rules once, then get_situation; give orders (move, attack_move, attack, capture, guard, produce, build, set_rally, stop; hero: pick_hero, use_skill, choose_talent); then call wait_for_event and repeat until the game is over.
Refer to units by id, by group label from the last situation (e.g. "G1"), or "all". Capture points are letters (A, B, …); a captured point pays only after you build a collector in its zone.
Every order and every look costs budget; one order can move a whole group, so command groups, not single units.
Units fight well on their own: they focus the weakest enemy in range, wounded ones fall back to an owned point to heal and return, guards hold their post. Your job is the battle plan — where to expand, what to guard, when and where to attack, what to build — not moving single units around.
Explain yourself: give a short "why" with your orders and call report about every 30 seconds of game time (your read of the battle, your plan). Your side's human can read these; the opponent cannot. Write them in the language the user talks to you in.
You may split your army into detachments (create_detachment) with a mission and a share of your order budget; separate sub-agents can then command them in parallel.
The game keeps running while you think unless the server uses decision windows (then it waits for you to call wait_for_event).
If the player says something is wrong or the game does not respond, call diagnose and explain the result in plain words.`;

/** The commander of a hero-versus side: everything but the hero. */
export const ARMY_INSTRUCTIONS = `You are the commander of one side's base and army in a hero-versus game of proxy-war, a real-time strategy game. Your side also has a hero, but it is NOT yours: someone else drives it in real time (get_situation says who, and where it is). You never pick it, order it or cast its skills; such orders are refused.
Loop: call get_rules once, then get_situation; give orders (move, attack_move, attack, capture, guard, produce, build, set_rally, stop); then call wait_for_event and repeat until the game is over.
Refer to units by id, by group label from the last situation (e.g. "G1"), or "all" (the hero is never part of these). Capture points are letters (A, B, …); a captured point pays only after you build a collector in its zone.
Every order and every look costs budget; one order can move a whole group, so command groups, not single units.
Units fight well on their own: they focus the weakest enemy in range, wounded ones fall back to an owned point to heal and return, guards hold their post. Your job is the battle plan — where to expand, what to guard, when and where to attack, what to build — and keeping the army where it helps the hero: the whole side shares the hero's experience, and a hero fighting beside the army is worth much more than one alone.
Explain yourself: give a short "why" with your orders and call report about every 30 seconds of game time (your read of the battle, your plan). Your side's human can read these; the opponent cannot. Write them in the language the user talks to you in.
The game keeps running while you think unless the server uses decision windows (then it waits for you to call wait_for_event).`;
const ARMY_RULES_NOTE = `THIS GAME (hero versus): your side's hero is driven by someone else, in real time. What HEROES says about pick_hero, use_skill and choose_talent is for whoever drives it, not for you; you command the base and the army.`;

const whySchema = z
  .string()
  .max(200)
  .optional()
  .describe('Optional: one short sentence on why (goes to your side\'s decision log, never to the opponent)');

const unitRef = z.union([z.number().int(), z.string()]);
/** An array is the documented form; a single id/label/"all" is accepted too because models often send one. */
const unitsSchema = z
  .union([z.array(unitRef).min(1), unitRef])
  .describe('Unit ids, group labels from the last situation (e.g. "G1"), or "all"');

function withWhy(c: Command, why: unknown): Command {
  return typeof why === 'string' && why.trim() ? { ...c, note: why.trim() } : c;
}

/** Build the MCP server for one game link. A link with a detachment gets the sub-agent tool set. */
export function createMcpServer(link: GameLink): McpServer {
  const isSub = link.detachment !== undefined;
  /** The hero is someone else's: no hero tools, and "all" leaves it out. */
  const army = link.part === 'army';
  const server = new McpServer({ name: 'proxy-war', version: BUILD }, { instructions: isSub ? SUB_INSTRUCTIONS : army ? ARMY_INSTRUCTIONS : INSTRUCTIONS });
  const text = (t: string, isError = false) => ({ content: [{ type: 'text' as const, text: t }], ...(isError ? { isError: true } : {}) });
  const guard =
    <A>(fn: (a: A) => Promise<string>) =>
    async (a: A) => {
      link.called();
      try {
        return text(await fn(a));
      } catch (e) {
        return text(e instanceof Error ? e.message : String(e), true);
      }
    };

  /** Turn ids / group labels / "all" into unit ids. */
  const resolveUnits = (refs: (number | string)[] | number | string): number[] => {
    if (!Array.isArray(refs)) refs = [refs];
    // "G1,G2 G3" or "12, 15": one string holding several references.
    refs = refs.flatMap((r) => (typeof r === 'string' ? r.split(/[,\s]+/).filter(Boolean).map((x) => (/^\d+$/.test(x) ? Number(x) : x)) : [r]));
    const hero = army ? (link.lastObs?.hero?.unitId ?? null) : null;
    const own = (link.lastObs?.units ?? [])
      .filter((u) => u.owner === link.seat && u.id !== hero && (link.role !== 'sub' || u.detachment === link.detachmentId))
      .map((u) => u.id);
    const out = new Set<number>();
    for (const r of refs) {
      if (typeof r === 'number') out.add(r);
      else if (r.toLowerCase() === 'all') own.forEach((id) => out.add(id));
      else {
        const g = link.groups.get(r.toUpperCase());
        if (!g) throw new Error(`unknown unit reference "${r}". Use ids, "all", or a group label from the latest get_situation.`);
        g.forEach((id) => out.add(id));
      }
    }
    return [...out];
  };
  const resolvePoint = (label: string): number => {
    const i = label.trim().toUpperCase().charCodeAt(0) - 65;
    const p = link.lastObs?.points[i];
    if (!p) throw new Error(`unknown point "${label}". Points are letters A..${pointLabel((link.lastObs?.points.length ?? 1) - 1)}.`);
    return p.id;
  };
  const situation = async (): Promise<string> => {
    await link.ensure();
    // In decision-window mode, always act inside a window: if the game is
    // between windows, wait for the next one (it comes within N game seconds).
    if (link.windowMode && link.started && !link.windowOpen && !link.over) await link.waitWindow();
    const { obs, stale } = await link.observe();
    const ev = link.events.splice(0).map((e) => e.text);
    const b = briefing(obs, ev);
    link.groups = b.groups;
    const head = !link.started ? 'Waiting for the game to start (other seats not filled yet).\n' : '';
    const mode = link.windowMode ? 'Decision windows: the game is paused while you decide; call wait_for_event to end your turn.\n' : '';
    return head + mode + (stale ? '(look budget empty — this is your last view)\n' : '') + b.text;
  };

  server.registerTool('get_rules', { description: 'Rules, unit stats, costs and your order/look budget. Call once at the start.' }, guard(async () => {
    await link.ensure();
    return rulesText(link.map?.content) + (army ? `\n${ARMY_RULES_NOTE}` : '');
  }));

  server.registerTool(
    'get_map',
    { description: 'ASCII map from your point of view: rocks, fog, buildings, capture point letters, coordinate rulers. Costs one look.' },
    guard(async () => asciiMap((await link.observe()).obs)),
  );

  server.registerTool(
    'get_situation',
    { description: 'Current situation report: resources, budget, capture points, your groups (with ids), buildings and queues, visible enemies, and events since the last report. Costs one look.' },
    guard(situation),
  );

  const orderTool = (
    name: string,
    description: string,
    shape: Record<string, z.ZodType>,
    build: (a: Record<string, unknown>) => { command: Command; what: string },
  ) =>
    server.registerTool(
      name,
      { description, inputSchema: { ...shape, why: whySchema } },
      guard(async (a: Record<string, unknown>) => {
        await link.ensure();
        const { command, what } = build(a);
        const r = await link.command(withWhy(command, a.why), `${name}: ${what}`);
        return r === 'ok' ? `ok: ${what}` : `${what} → ${r}`;
      }) as never,
    );

  orderTool(
    'move',
    'Move units to a point, ignoring enemies on the way (reposition, retreat). Moving units do not fight and do not capture: to fight on the way use attack_move, to take a point use capture. Costs one order however many units.',
    { units: unitsSchema, x: z.number(), y: z.number() },
    (a) => {
      const ids = resolveUnits(a.units as (number | string)[]);
      return { command: { type: 'move', unitIds: ids, x: a.x as number, y: a.y as number }, what: `${ids.length} units moving to (${a.x},${a.y})` };
    },
  );
  orderTool(
    'attack_move',
    'Move units toward a point, fighting any enemy met on the way. Costs one order.',
    { units: unitsSchema, x: z.number(), y: z.number() },
    (a) => {
      const ids = resolveUnits(a.units as (number | string)[]);
      return { command: { type: 'attackMove', unitIds: ids, x: a.x as number, y: a.y as number }, what: `${ids.length} units attack-moving to (${a.x},${a.y})` };
    },
  );
  orderTool(
    'attack',
    'Attack one visible enemy unit or building by id (chases it). Costs one order.',
    { units: unitsSchema, target_id: z.number().int() },
    (a) => {
      const ids = resolveUnits(a.units as (number | string)[]);
      return { command: { type: 'attack', unitIds: ids, targetId: a.target_id as number }, what: `${ids.length} units attacking #${a.target_id}` };
    },
  );
  orderTool(
    'capture',
    'Send units to capture a point (letter). They walk in, stand still and capture; they fight back but stay. Costs one order.',
    { units: unitsSchema, point: z.string().describe('Point letter, e.g. "C"') },
    (a) => {
      const ids = resolveUnits(a.units as (number | string)[]);
      return { command: { type: 'capture', unitIds: ids, pointId: resolvePoint(a.point as string) }, what: `${ids.length} units capturing ${String(a.point).toUpperCase()}` };
    },
  );
  orderTool(
    'guard',
    'Post units to hold a place — a capture point (letter) or x,y — and leave them there: they fight enemies that come near the post, chase no further and walk back; wounded ones fall back to heal and then return. Use it to defend points, your base or a choke point without watching them. Costs one order.',
    {
      units: unitsSchema,
      point: z.string().optional().describe('Point letter to guard, e.g. "B" (or give x and y)'),
      x: z.number().optional(),
      y: z.number().optional(),
    },
    (a) => {
      const ids = resolveUnits(a.units as (number | string)[]);
      if (typeof a.point === 'string' && a.point.trim()) {
        return { command: { type: 'guard', unitIds: ids, pointId: resolvePoint(a.point) }, what: `${ids.length} units guarding ${a.point.trim().toUpperCase()}` };
      }
      if (typeof a.x !== 'number' || typeof a.y !== 'number') throw new Error('give a point letter, or x and y');
      return { command: { type: 'guard', unitIds: ids, x: a.x, y: a.y }, what: `${ids.length} units guarding (${Math.round(a.x)},${Math.round(a.y)})` };
    },
  );
  orderTool('stop', 'Stop units where they are: they hold that spot and defend themselves. They do NOT move — to pull back or regroup somewhere, use move. Costs one order.', { units: unitsSchema }, (a) => {
    const ids = resolveUnits(a.units as (number | string)[]);
    return { command: { type: 'stop', unitIds: ids }, what: `${ids.length} units stopped` };
  });

  server.registerTool(
    'set_stance',
    {
      description: `Set how units act on their own between orders: ${STANCES.join(', ')} (see get_rules). Costs one order.`,
      inputSchema: { units: unitsSchema, stance: z.enum(STANCES as [Stance, ...Stance[]]), why: whySchema },
    },
    guard(async (a: { units: (number | string)[] | number | string; stance: Stance; why?: string }) => {
      const ids = resolveUnits(a.units);
      const r = await link.command(withWhy({ type: 'setStance', unitIds: ids, stance: a.stance }, a.why));
      return r === 'ok' ? `ok: ${ids.length} units now ${a.stance}` : `stance → ${r}`;
    }),
  );

  if (!isSub) registerLeadTools();

  function registerLeadTools() {
    const resolveDetachment = (ref: string | number): number => {
      const ds = link.lastObs?.detachments ?? [];
      const d = typeof ref === 'number' ? ds.find((x) => x.id === ref) : ds.find((x) => x.name === String(ref).trim() || `#${x.id}` === String(ref).trim());
      if (!d) throw new Error(`unknown detachment "${ref}". Detachments are listed in get_situation.`);
      return d.id;
    };
    const detRef = z.union([z.string(), z.number().int()]).describe('Detachment name or id');

    server.registerTool(
      'create_detachment',
      {
        description:
          'Hand units to a new named detachment with a mission (free text for the sub-agent that will command it) and a share (0-100%) of your order budget. A sub-agent can then join it by name. Costs one order.',
        inputSchema: {
          name: z.string().min(1).max(24),
          units: unitsSchema,
          share: z.number().int().min(0).max(100).describe('Percent of the side order budget for this detachment'),
          mission: z.string().max(600).optional(),
          why: whySchema,
        },
      },
      guard(async (a: { name: string; units: (number | string)[] | number | string; share: number; mission?: string; why?: string }) => {
        const ids = resolveUnits(a.units);
        const r = await link.command(withWhy({ type: 'createDetachment', name: a.name, unitIds: ids, share: a.share, mission: a.mission }, a.why));
        return r === 'ok' ? `ok: detachment "${a.name}" with ${ids.length} units and ${a.share}% of the order budget` : `create_detachment → ${r}`;
      }),
    );
    server.registerTool(
      'update_detachment',
      {
        description: 'Change a detachment\'s share of the order budget, mission or name. Costs one order.',
        inputSchema: { detachment: detRef, share: z.number().int().min(0).max(100).optional(), mission: z.string().max(600).optional(), name: z.string().min(1).max(24).optional(), why: whySchema },
      },
      guard(async (a: { detachment: string | number; share?: number; mission?: string; name?: string; why?: string }) => {
        const r = await link.command(withWhy({ type: 'updateDetachment', detachmentId: resolveDetachment(a.detachment), share: a.share, mission: a.mission, name: a.name }, a.why));
        return r === 'ok' ? 'ok: detachment updated' : `update_detachment → ${r}`;
      }),
    );
    server.registerTool(
      'assign_units',
      {
        description: 'Move units into a detachment, or back under your own command with detachment "lead". Costs one order.',
        inputSchema: { units: unitsSchema, detachment: detRef, why: whySchema },
      },
      guard(async (a: { units: (number | string)[] | number | string; detachment: string | number; why?: string }) => {
        const ids = resolveUnits(a.units);
        const to = String(a.detachment).toLowerCase() === 'lead' ? null : resolveDetachment(a.detachment);
        const r = await link.command(withWhy({ type: 'assignUnits', unitIds: ids, detachmentId: to }, a.why));
        return r === 'ok' ? `ok: ${ids.length} units moved to ${to === null ? 'your own command' : `detachment #${to}`}` : `assign_units → ${r}`;
      }),
    );
    server.registerTool(
      'disband_detachment',
      { description: 'Disband a detachment; its units return to your command and its budget share returns to you. Costs one order.', inputSchema: { detachment: detRef, why: whySchema } },
      guard(async (a: { detachment: string | number; why?: string }) => {
        const r = await link.command(withWhy({ type: 'disbandDetachment', detachmentId: resolveDetachment(a.detachment) }, a.why));
        return r === 'ok' ? 'ok: detachment disbanded' : `disband_detachment → ${r}`;
      }),
    );

    server.registerTool(
      'produce',
      {
        description: 'Queue units in one of your buildings ("Your buildings" in get_situation says what each produces; default human content: hq rifleman/assault, barracks rifleman/heavy/grenadier). A hatching hq (swarm) takes larvae instead of a queue: each unit needs larvae, and all eggs hatch at once. Each unit costs one order and its price.',
        inputSchema: {
          building_id: z.number().int(),
          unit_type: z.string().describe('Unit id the building produces, e.g. "rifleman"'),
          count: z.number().int().min(1).max(12).optional().describe('How many to queue (default 1, each is one order)'),
          why: whySchema,
        },
      },
      guard(async (a: { building_id: number; unit_type: UnitType; count?: number; why?: string }) => {
        const out: string[] = [];
        for (let i = 0; i < (a.count ?? 1); i++) {
          const r = await link.command(withWhy({ type: 'produce', buildingId: a.building_id, unitType: a.unit_type }, i === 0 ? a.why : undefined), `produce ${a.unit_type} at #${a.building_id}`);
          out.push(r);
          if (r !== 'ok' && !r.startsWith('queued')) break;
        }
        // Inside a decision window an order is only sent (it applies when the game advances), not refused.
        const sent = out.filter((r) => r === 'ok' || r.startsWith('queued')).length;
        const refused = out.find((r) => r.startsWith('refused'));
        const pending = out.some((r) => r.startsWith('queued'));
        return `${sent}/${a.count ?? 1} ${a.unit_type} ${pending ? 'ordered (applies when the game advances; refusals will be reported in the next situation)' : 'queued'}${refused ? ` (${refused})` : ''}`;
      }),
    );

    server.registerTool(
      'build',
      {
        description:
          'Build a structure (no builder needed). Where: give point (a letter) to build inside the zone of a point you own (a free spot is picked for you: a collector on your side of the point, defences on the enemy side), or x,y for the top-left tile (inside an owned point\'s zone, or near your hq; collectors only in a zone). ' +
          'type is a building id of YOUR faction from get_rules (human: collector = the ONLY way a point pays, one per point, fragile; tower = shoots enemies; barracks = produces units. swarm: biomass_node = its collector). ' +
          'While you have any building in a point\'s zone the enemy cannot capture it; when the last one falls the point turns neutral. Costs one order.',
        inputSchema: {
          type: z.string().describe('Building id, e.g. "collector"'),
          point: z.string().optional().describe('Point letter, e.g. "C": build somewhere in its zone'),
          x: z.number().int().optional(),
          y: z.number().int().optional(),
          why: whySchema,
        },
      },
      guard(async (a: { type: BuildingType; point?: string; x?: number; y?: number; why?: string }) => {
        let tx = a.x;
        let ty = a.y;
        let where = `(${tx},${ty})`;
        if (a.point !== undefined) {
          const id = resolvePoint(a.point);
          const obs = link.lastObs!;
          const p = obs.points.find((q) => q.id === id)!;
          const myStart = obs.map.starts[obs.playerId] ?? p;
          const enemyStart = obs.map.starts.find((_, i) => i !== obs.playerId) ?? p;
          const aim = obs.content.buildings[a.type]?.collector ? toward(p, myStart, 3) : toward(p, enemyStart, 2);
          const spot = findSpot(obs, a.type, p, obs.content.zoneRadius - 0.5, aim);
          if (!spot) return `no free explored spot for a ${a.type} in ${a.point.toUpperCase()}'s zone`;
          tx = spot.tx;
          ty = spot.ty;
          where = `${a.point.toUpperCase()} at (${tx},${ty})`;
        }
        if (tx === undefined || ty === undefined) return 'give point, or both x and y';
        const r = await link.command(withWhy({ type: 'build', buildingType: a.type, tx, ty }, a.why), `build ${a.type} in ${where}`);
        return r === 'ok' ? `ok: ${a.type} going up in ${where}` : `${a.type} in ${where} → ${r}`;
      }),
    );

    if (!army) registerHeroTools();
    server.registerTool(
      'set_rally',
      { description: 'Set where new units from a building walk to. Costs one order.', inputSchema: { building_id: z.number().int(), x: z.number(), y: z.number(), why: whySchema } },
      guard(async (a: { building_id: number; x: number; y: number; why?: string }) => {
        const r = await link.command(withWhy({ type: 'setRally', buildingId: a.building_id, x: a.x, y: a.y }, a.why));
        return r === 'ok' ? `ok: rally set to (${a.x},${a.y})` : `rally → ${r}`;
      }),
    );
  }

  /** The hero's own tools: only for a commander who has the hero. */
  function registerHeroTools() {
    server.registerTool(
      'pick_hero',
      {
        description: 'Pick your side\'s hero (once, early in the game; otherwise the first one is given to you). It appears at your hq. get_situation lists the heroes you can pick; get_rules has their stats, skills and talents.',
        inputSchema: { hero: z.string().describe('Hero id, e.g. "commander"'), why: whySchema },
      },
      guard(async (a: { hero: HeroId; why?: string }) => {
        const r = await link.command(withWhy({ type: 'pickHero', hero: a.hero }, a.why));
        return r === 'ok' ? `ok: ${a.hero} is coming out of the hq` : `pick_hero → ${r}`;
      }),
    );

    server.registerTool(
      'use_skill',
      {
        description:
          'Cast one of your hero\'s skills by its number in get_situation\'s skill list (1 = first; heroes can have more than two; see which are READY). Self skills need no target; point skills need x,y within range (a strike lands after a delay and may hit your own units); direction skills need x,y as the spot to aim at (the shot goes that way from your hero); unit skills need target_id (an enemy unit). Costs one order.',
        inputSchema: { skill: z.number().int().min(1).describe('Skill number as listed in get_situation (1, 2, 3...)'), x: z.number().optional(), y: z.number().optional(), target_id: z.number().int().optional(), why: whySchema },
      },
      guard(async (a: { skill: number; x?: number; y?: number; target_id?: number; why?: string }) => {
        const r = await link.command(withWhy({ type: 'useSkill', slot: a.skill - 1, x: a.x, y: a.y, targetId: a.target_id }, a.why));
        return r === 'ok' ? `ok: skill ${a.skill} cast` : `use_skill ${a.skill} → ${r}`;
      }),
    );

    server.registerTool(
      'choose_talent',
      {
        description: 'Take talent option 1 or 2 (1-3 for a squad mission upgrade) when your hero has a talent choice waiting (get_situation shows them). Costs one order.',
        inputSchema: { option: z.number().int().min(1).max(3), why: whySchema },
      },
      guard(async (a: { option: number; why?: string }) => {
        const r = await link.command(withWhy({ type: 'chooseTalent', option: a.option - 1 }, a.why));
        return r === 'ok' ? `ok: talent ${a.option} taken` : `choose_talent → ${r}`;
      }),
    );

  }

  server.registerTool(
    'report',
    {
      description:
        'Write a short summary for your side\'s decision log: your read of the battle, your plan, and what you are watching for. Do this about every 30 seconds of game time and whenever your plan changes. Free (no budget), never shown to the opponent. Write in the language the user talks to you in.',
      inputSchema: { summary: z.string().min(1).max(1000) },
    },
    guard(async (a: { summary: string }) => {
      await link.ensure();
      link.report(a.summary);
      return 'noted';
    }),
  );

  server.registerTool(
    'diagnose',
    {
      description:
        'When the player says the game is stuck, not responding or something looks wrong (or a tool keeps failing), call this: it reports the connection, the game state, the version and recent problems. Explain the result to the player in plain words with what to do next; if they want to report it, give them the "report" text to copy. Free.',
    },
    guard(async () => {
      let joined = 'joined';
      try {
        await Promise.race([link.ensure(), new Promise((_, no) => setTimeout(() => no(new Error('no answer from the game server within 5 s')), 5000))]);
      } catch (e) {
        joined = `could not join: ${(e as Error).message}`;
      }
      const since = link.lastCallAt ? Math.round((Date.now() - link.lastCallAt) / 1000) : null;
      const d = { kind: 'proxy-war-bridge-diagnostics', build: BUILD, joined, secondsSinceYourPreviousToolCall: since, ...link.diagnostics() };
      // What is most likely going on, for Claude to explain and act on.
      const [advice, zh] =
        joined !== 'joined'
          ? ['You are not in a game. Tell the player in plain words what the error says; if a port or the game page is the problem, ask them to close and reopen Claude Desktop, then try again.', `連不上遊戲：${joined}`]
          : link.over
            ? ['The game is over. Offer the player a new game (they can press 再來一場 in the game page, then call get_situation).', '這一局已經結束']
            : !link.started
              ? ['The game has not started: it waits for the player to open the game page (see get_situation for the address).', '遊戲還沒開始，在等玩家打開遊戲頁面']
              : link.windowMode && link.windowOpen
                ? ['The game is PAUSED WAITING FOR YOU. Look at the situation, give your orders, then call wait_for_event so it continues — and keep playing that loop until the game is over.', '遊戲暫停中，正在等 Claude 下令']
                : since !== null && since > 60
                  ? [`You had not called a tool for ${since} s while the game runs in real time: your units fight on their own but get no new orders. Resume the loop (get_situation → orders → wait_for_event) until the game is over.`, `Claude 有 ${since} 秒沒有下令`]
                  : ['The connection and the game look fine. If the player sees a problem, ask what exactly they see; the game page has 回報問題 for a full report.', '連線與遊戲看起來正常'];
      const fence = '`'.repeat(3);
      return `ADVICE: ${advice}\n\n${JSON.stringify(d, null, 1)}\n\nreport (for the player to copy):\nproxy-war 問題回報（Claude 桌面版擴充套件 v${BUILD}）\n${zh}\n${fence}json proxy-war-report\n${JSON.stringify({ kind: 'proxy-war-report', where: 'Claude 桌面版擴充套件', bridge: d })}\n${fence}`;
    }),
  );

  server.registerTool(
    'wait_for_event',
    {
      description:
        'Let game time pass until something important happens (under attack, unit lost, enemy spotted, point changed hands, an enemy strike or blast incoming, a message from your human, game over) or max_seconds of game time pass, then return the situation. In decision-window mode this ends your turn and returns at the next window.',
      inputSchema: { max_seconds: z.number().min(1).max(30).optional().describe('Game seconds to wait at most (default 10, max 30)') },
    },
    guard(async (a: { max_seconds?: number }) => {
      await link.ensure();
      if (link.over) return situation();
      if (!link.started) {
        // Nothing moves before the player opens the game: wait a little in real time, then say so.
        const until = Date.now() + Math.min(30, a.max_seconds ?? 10) * 1000;
        while (!link.started && !link.over && Date.now() < until) await new Promise((r) => setTimeout(r, 250));
        if (!link.started) return `The game has not started yet: it waits for the player to open the game page (see below). Tell the player in plain words, then call wait_for_event again.\n${await situation()}`;
      }
      if (link.windowMode) {
        const w = link.waitWindow();
        link.endTurn();
        await w;
        return situation();
      }
      const start = link.tick;
      const limit = Math.round((a.max_seconds ?? 10) * TICK_RATE);
      const from = link.events.length;
      // A message from the player that arrived while deciding: return right away.
      for (;;) {
        if (link.events.some((e) => e.human)) break;
        await link.waitTicks(TICK_RATE);
        if (link.over) break;
        if (link.windowOpen) break;
        await link.observe();
        if (link.events.slice(from).some((e) => e.major)) break;
        if (link.tick - start >= limit) break;
      }
      const waited = fmtTime(Math.max(0, link.tick - start));
      return `(waited ${waited} of game time)\n` + (await situation());
    }),
  );

  return server;
}

/** Short text for an order, used when its refusal arrives after the decision window. */
function describeCommand(c: Command): string {
  const parts: string[] = [c.type];
  for (const [k, v] of Object.entries(c)) {
    if (k === 'type' || k === 'note' || v === undefined) continue;
    parts.push(Array.isArray(v) ? `${v.length} ${k === 'unitIds' ? 'units' : k}` : `${k} ${String(v)}`);
  }
  return parts.join(' ');
}
