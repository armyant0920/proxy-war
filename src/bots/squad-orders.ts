// The captain's orders to AI teammates (M7 stage 6, first part): what each teammate was told,
// and the commands that carry it out. The words become orders elsewhere (Claude reads them, see
// squad-talk); here an order is plain data, and the teammate obeys it as given (for now
// without second-guessing: the point is to see that orders are understood and carried out).
// The game's instincts still shoot back and cover teammates whatever the order.
import type { Command, Observation, ObsUnit } from '../sim/index';
import type { Controller } from './controller';
import { squadCommands } from './squad';

export type SquadOrder =
  /** Stay with the captain (instincts keep a spot near them). */
  | { kind: 'follow' }
  /** Go to a place and hold it (fighting around it). */
  | { kind: 'hold'; x: number; y: number }
  /** Do a mission spot (hold a switch, plant the bomb); the way out: go there and stay. */
  | { kind: 'work'; objectiveId: number }
  /** Its own judgement: the scripted plan (who works which spot, who covers whom). */
  | { kind: 'free' };

/**
 * A one-off on top of the standing order: throw a grenade (the hero's thrown weapon) at a spot,
 * walking closer first if it is out of reach; then back to the standing order. Given up after
 * `ACTION_TICKS` if it cannot be done (the weapon not ready, the way blocked).
 */
export type SquadAction = { kind: 'throw'; x: number; y: number };
const ACTION_TICKS = 8 * 20;

const d2 = (a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);

function heroOf(obs: Observation, seat: number): ObsUnit | undefined {
  return obs.units.find((u) => u.owner === seat && obs.content.units[u.type]?.hero && u.hp > 0);
}

/** Commands for seat `seat` to carry out `order` now (nothing if it already is). */
export function orderCommands(obs: Observation, seat: number, order: SquadOrder, humans: number[]): Command[] {
  if (order.kind === 'free') {
    // Its own judgement also starts the mission's clock if nobody has (as in a game with no captain).
    const start: Command[] = obs.mission && !obs.mission.begun ? [{ type: 'startMission' }] : [];
    return [...start, ...squadCommands(obs, seat, humans)];
  }
  const me = heroOf(obs, seat);
  if (!me) return [];
  const o = me.order;
  const hold = (x: number, y: number): Command[] =>
    (o?.type === 'guard' && !o.auto && d2(o, { x, y }) < 1) ? [] : [{ type: 'guard', unitIds: [me.id], x, y }];
  switch (order.kind) {
    case 'follow':
      // Back to its instincts, which keep it with the captain.
      return !o || o.type === 'idle' || (o.type === 'guard' && o.auto) ? [] : [{ type: 'stop', unitIds: [me.id] }];
    case 'hold':
      return hold(order.x, order.y);
    case 'work': {
      const spot = obs.mission?.objectives.find((x) => x.id === order.objectiveId);
      if (!spot) return [];
      // Not yet (or no longer) something to do there, or the way out: be there.
      if (spot.kind === 'extract' || !spot.active || spot.done) return hold(spot.x, spot.y);
      return o?.type === 'interact' && o.objectiveId === spot.id ? [] : [{ type: 'interact', objectiveId: spot.id }];
    }
  }
}

/** In words, for the squad panel. */
export function orderText(obs: Observation | null, order: SquadOrder, spotName: (id: number) => string): string {
  switch (order.kind) {
    case 'follow': return '跟著隊長';
    case 'free': return '自己判斷';
    case 'hold': return '守在指定位置';
    case 'work': return obs?.mission?.objectives.find((o) => o.id === order.objectiveId)?.kind === 'extract' ? '去撤離點' : `去${spotName(order.objectiveId)}`;
  }
}

/**
 * A teammate's agent (through the gateway, like any agent): carries out the captain's latest
 * order; with none (or "free"), the scripted plan.
 */
export class SquadBot implements Controller {
  readonly name = 'squad';
  order: SquadOrder = { kind: 'free' };
  /** A one-off being carried out (see SquadAction), and the tick it is given up at. */
  action: (SquadAction & { until?: number }) | null = null;
  constructor(private humans: number[] = []) {}
  decide(obs: Observation): Command[] {
    const a = this.action;
    if (a) {
      a.until ??= obs.tick + ACTION_TICKS;
      const step = actionCommands(obs, obs.playerId, a);
      if (step.done || obs.tick >= a.until) this.action = null;
      // While it lasts the standing order waits (it would walk the hero back out of reach).
      if (step.commands.length || this.action) return step.commands;
    }
    return orderCommands(obs, obs.playerId, this.order, this.humans);
  }
}

/**
 * The next step of a one-off: commands to give now (none: on the way, or waiting for the weapon),
 * and whether it is over (thrown, or it cannot be done at all).
 */
export function actionCommands(obs: Observation, seat: number, a: SquadAction): { commands: Command[]; done: boolean } {
  const me = heroOf(obs, seat);
  const skills = obs.hero?.skills ?? [];
  const slot = skills.findIndex((s) => s.target === 'point' && s.unlocked);
  if (!me || slot < 0) return { commands: [], done: true };
  const sk = skills[slot]!;
  const d = Math.sqrt(d2(me, a));
  if (d > sk.range) {
    // Out of reach: walk until it is (to a point on the way, a tile inside the reach).
    const k = (d - sk.range + 1) / d;
    const to = { x: me.x + (a.x - me.x) * k, y: me.y + (a.y - me.y) * k };
    const o = me.order;
    return { commands: o?.type === 'move' && d2(o, to) < 1 ? [] : [{ type: 'move', unitIds: [me.id], x: to.x, y: to.y }], done: false };
  }
  if (sk.readyIn > 0) return { commands: [], done: false };
  return { commands: [{ type: 'useSkill', slot, x: a.x, y: a.y }], done: true };
}
