// Scripted heroes for lane games (v0.63, docs/hero-lanes.md): what each one was told (push a
// lane, defend one, stay with the captain, go home, use its own judgement) and the commands
// that carry it out. They stand in for a hero's judgement on both sides until an AI drives one;
// the player's allies take their orders from the captain's words (lane-talk.ts). Works only from
// an observation, like any agent, and speaks through the gateway; the game's instincts do the
// moment-to-moment shooting. Nothing here looks at which side is which: side 1 does what side 0
// would do on the mirrored map.
import { alongLane, laneLength, lanePoint, type Command, type Observation, type ObsLanes, type ObsLaneStructure, type ObsUnit } from '../sim/index';
import type { Controller } from './controller';

export type LaneOrder =
  /** Go with the troops of this lane and bring its buildings down. */
  | { kind: 'push'; lane: number }
  /** Stand by our outermost building on this lane and fight there. */
  | { kind: 'defend'; lane: number }
  /** Stay with the captain (instincts keep a spot near them). */
  | { kind: 'follow' }
  /** Back to the base (it mends there), and stay until told otherwise. */
  | { kind: 'retreat' }
  /** Its own judgement: a lane of its own, defending it when it is in trouble. */
  | { kind: 'free' };

/** Share of its hp under which a hero goes home to mend by itself, and the share it comes back at. */
const HURT = 0.3;
const MENDED = 0.85;
/** Tiles behind its side's foremost troop a hero stands (its rifle reaches over them). */
const BEHIND = 3;
/** Tiles outside an enemy building's reach a hero waits while no troops of ours are inside it. */
const CLEAR_OF_TOWER = 1.5;
/** Troops of ours inside an enemy building's reach before a hero goes in with them. */
const TANKS = 1;
/** Tiles from the lane a unit still counts as on it. */
const ON_LANE = 5.5;
/** A new spot is ordered only when it is this far (tiles) from the one it has. */
const RESEND = 2;

const d2 = (a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);

/** A lane as one side walks it: how far along a point is (0 at its own base), and the point that far along. */
function laneFor(L: ObsLanes, lane: number, side: number) {
  const path = L.lanes[lane]!.path;
  const len = laneLength(path);
  return {
    len,
    at: (p: { x: number; y: number }) => { const a = alongLane(path, p); return { off: a.off, at: side === 0 ? a.at : len - a.at }; },
    point: (at: number) => lanePoint(path, side === 0 ? at : len - at),
  };
}

/** The lane a seat takes by itself: each hero its own lane in turn; side 1 takes the mirror image of what side 0 would. */
export function ownLane(L: ObsLanes, seat: number, style = 0): number {
  const side = L.sides.findIndex((s) => s.heroes.includes(seat));
  const k = Math.max(0, L.sides[side]?.heroes.indexOf(seat) ?? 0);
  const lane = (k + style) % L.lanes.length;
  return side === 1 ? L.lanes[lane]!.mirror : lane;
}

/** The enemy's building a side must bring down next on a lane: its outermost standing one, then the base. */
export function nextTarget(L: ObsLanes, lane: number, side: number): ObsLaneStructure | undefined {
  const theirs = L.structures.filter((s) => s.side !== side && s.standing);
  return theirs.filter((s) => s.lane === lane).sort((a, b) => a.tier - b.tier)[0] ?? theirs.find((s) => s.role === 'base');
}

/** Our outermost standing building on a lane (the base when none is left). */
function ownFront(L: ObsLanes, lane: number, side: number): ObsLaneStructure | undefined {
  const ours = L.structures.filter((s) => s.side === side && s.standing);
  return ours.filter((s) => s.lane === lane).sort((a, b) => a.tier - b.tier)[0] ?? ours.find((s) => s.role === 'base');
}

/** `fight`: one that fights hand to hand may go for an enemy near this spot (it is pushing or holding a lane, not walking home). */
interface Plan { x: number; y: number; lock?: number; walk?: boolean; fight?: boolean }
/** Tiles from its spot a hero that fights hand to hand goes after an enemy. */
const CHASE = 6;

/**
 * A spot to send a hero to, moved off the tile lines: a coordinate exactly on a line would be
 * put on the tile to its right (or below) by both sides alike, which is not the mirror image.
 * Off the line toward the middle of the map is the same choice seen from either end.
 */
function offLines(obs: Observation, p: Plan): Plan {
  const nudge = (v: number, size: number): number => (Math.abs(v - Math.round(v)) < 1e-6 ? Math.round(v) + (v < size / 2 ? 0.25 : -0.25) : v);
  return { ...p, x: nudge(p.x, obs.map.width), y: nudge(p.y, obs.map.height) };
}

/** How far a building's shots reach, measured from its middle (its content's range plus half its size). */
function reachOf(obs: Observation, s: ObsLaneStructure): number {
  const def = obs.content.buildings[s.type];
  return (def?.attack?.range ?? 0) + Math.max(def?.w ?? 2, def?.h ?? 2) / 2;
}

/** How far the hero's basic attack reaches (its first weapon skill); a hero whose reach is under `MELEE` fights hand to hand. */
export function heroReach(obs: Observation): number {
  const w = obs.hero?.skills.find((k) => obs.content.skills[k.id]?.weapon);
  return w?.range ?? 8;
}
const MELEE = 4;

/** Where a hero pushing a lane should stand now, and the building to fire at when it is safe to. */
export function pushPlan(obs: Observation, L: ObsLanes, lane: number, me: ObsUnit, k: number): Plan {
  // One that fights hand to hand stands in its side's front row, and right at the building it brings down.
  const melee = heroReach(obs) < MELEE;
  const side = L.side;
  const ln = laneFor(L, lane, side);
  const army = L.sides[side]!.army;
  // Our troops on this lane, and how far the foremost has come.
  const troops = obs.units.filter((u) => u.owner === army && u.hp > 0).map((u) => ({ u, a: ln.at(u) })).filter((t) => t.a.off <= ON_LANE);
  const home = ownFront(L, lane, side);
  const homeAt = home ? ln.at(home).at : 0;
  let front = homeAt;
  for (const t of troops) if (t.a.at > front) front = t.a.at;
  let want = Math.max(homeAt, front - (melee ? -0.5 : BEHIND));
  const next = nextTarget(L, lane, side);
  let lock: number | undefined;
  if (next) {
    const at = ln.at(next).at, reach = reachOf(obs, next);
    const inside = troops.filter((t) => d2(t.u, next) <= reach * reach).length;
    if (inside >= TANKS && !next.shielded) {
      // Troops of ours take its shots: in with them, and bring it down.
      lock = next.id;
      want = melee ? at - 1.2 : Math.min(want, at - 4);
    } else want = Math.min(want, at - reach - CLEAR_OF_TOWER);
  }
  const p = ln.point(Math.max(0, want));
  // A little to one side of the lane, each hero its own (the same for both sides, seen from its own end).
  const a = ln.point(Math.max(0, want) + 0.5), dx = a.x - p.x, dy = a.y - p.y, l = Math.sqrt(dx * dx + dy * dy) || 1;
  const off = (k % 3) - 1;
  return { x: p.x - (dy / l) * off * 1.2, y: p.y + (dx / l) * off * 1.2, ...(lock !== undefined ? { lock } : {}), ...(melee ? { fight: true } : {}) };
}

/** Where a hero defending a lane stands: by our outermost building there, on the side the enemy comes from. */
function defendPlan(L: ObsLanes, lane: number, k: number): Plan {
  const ln = laneFor(L, lane, L.side);
  const home = ownFront(L, lane, L.side);
  const at = home ? ln.at(home).at : 0;
  const p = ln.point(at + 2 + (k % 3));
  return { x: p.x, y: p.y };
}

/** Is this lane of ours in trouble: enemies by our outermost building there with none of our troops to meet them? */
function threatened(obs: Observation, L: ObsLanes, lane: number): boolean {
  const home = ownFront(L, lane, L.side);
  if (!home) return false;
  const r = reachOf(obs, home) + 3;
  const near = obs.units.filter((u) => u.hp > 0 && d2(u, home) <= r * r);
  const foes = near.filter((u) => !obs.allies.includes(u.owner)).length;
  const ours = near.filter((u) => u.owner === L.sides[L.side]!.army).length;
  return foes >= 3 && foes > ours + 1;
}

/** The enemy unit a hand-to-hand hero should close with from its spot, if there is one it can safely reach. */
export function meleePrey(obs: Observation, L: ObsLanes, me: ObsUnit, plan: { x: number; y: number }): ObsUnit | undefined {
  const army = L.sides[L.side]!.army;
  const guns = L.structures.filter((s) => s.side !== L.side && s.standing && reachOf(obs, s) > 0);
  // Under an enemy building's reach is safe only while troops of ours are in it too.
  const covered = (s: ObsLaneStructure) => { const r = reachOf(obs, s); return obs.units.some((u) => u.owner === army && u.hp > 0 && d2(u, s) <= r * r); };
  const cx = obs.map.width / 2, cy = obs.map.height / 2;
  let best: ObsUnit | undefined, bestKey = Infinity;
  for (const u of obs.units) {
    if (obs.allies.includes(u.owner) || u.hp <= 0 || d2(u, plan) > CHASE * CHASE) continue;
    if (guns.some((s) => { const r = reachOf(obs, s) + 1; return d2(u, s) <= r * r && !covered(s); })) continue;
    // Nearest first; exactly as near: the one nearer the middle of the map (the same choice from either side).
    const key = d2(u, me) + 1e-6 * ((u.x - cx) * (u.x - cx) + (u.y - cy) * (u.y - cy));
    if (key < bestKey) { best = u; bestKey = key; }
  }
  return best;
}

/** Commands for the seat to carry out `order` now (nothing if it already is). */
export function laneCommands(obs: Observation, order: LaneOrder, style = 0, mem: { mending?: boolean } = {}): Command[] {
  const L = obs.lanes;
  const H = obs.hero;
  if (!L || !H) return [];
  const out: Command[] = [];
  // A talent to take: which one goes by the hero's style, so the six of them do not all grow alike.
  if (H.talentChoice?.length) out.push({ type: 'chooseTalent', option: (style + H.talents.length) % H.talentChoice.length });
  const me = obs.units.find((u) => u.id === H.unitId);
  if (!me) return out;
  if (me.order?.type === 'dodge') return out; // stepping out of a blast: the order waits
  const k = Math.max(0, L.sides[L.side]!.heroes.indexOf(obs.playerId));
  const spawn = L.sides[L.side]!.spawn;
  // Badly hurt: home to mend, whatever it was told (except staying with the captain, who decides that).
  const share = me.hp / me.maxHp;
  if (share < HURT && order.kind !== 'follow') mem.mending = true;
  else if (share >= MENDED) mem.mending = false;
  let plan: Plan | null = null;
  if (order.kind === 'retreat' || mem.mending) plan = { x: spawn.x, y: spawn.y, walk: true };
  else if (order.kind === 'push') plan = pushPlan(obs, L, order.lane, me, k);
  else if (order.kind === 'defend') plan = defendPlan(L, order.lane, k);
  else if (order.kind === 'free') {
    const lane = ownLane(L, obs.playerId, style);
    plan = threatened(obs, L, lane) ? defendPlan(L, lane, k) : pushPlan(obs, L, lane, me, k);
  }
  if (me.stance !== 'hold') out.push({ type: 'setStance', unitIds: [me.id], stance: 'hold' });
  if (!plan) {
    // With the captain: back to its instincts, which keep it close.
    const o = me.order;
    if (o && o.type !== 'idle' && !(o.type === 'guard' && o.auto)) out.push({ type: 'stop', unitIds: [me.id] });
    return out;
  }
  plan = offLines(obs, plan);
  if (plan.lock !== undefined && me.lock?.id !== plan.lock) out.push({ type: 'target', targetId: plan.lock });
  // One that fights hand to hand walks up to an enemy near its spot (holding the spot, it would
  // stand and watch): the nearest one that is not under an enemy building with nothing of ours in it.
  const prey = plan.fight && plan.lock === undefined ? meleePrey(obs, L, me, plan) : undefined;
  if (prey) {
    if (!(me.order?.type === 'attack' && me.order.targetId === prey.id)) out.push({ type: 'attack', unitIds: [me.id], targetId: prey.id });
    return out;
  }
  const o = me.order;
  // Going home it only walks (no stopping to fight on the way); once there it holds the spot.
  const kind = plan.walk && d2(me, plan) >= 4 ? 'move' : 'guard';
  const same = o && o.type === kind && d2(o as { x: number; y: number }, plan) < RESEND * RESEND && !(kind === 'guard' && (o as { auto?: boolean }).auto);
  if (!same) out.push({ type: kind, unitIds: [me.id], x: plan.x, y: plan.y });
  return out;
}

/** In words, for the panel. */
export function laneOrderText(L: ObsLanes | undefined, order: LaneOrder): string {
  const name = (i: number) => L?.lanes[i]?.name ?? '這條路';
  switch (order.kind) {
    case 'push': return `推${name(order.lane)}`;
    case 'defend': return `守${name(order.lane)}`;
    case 'follow': return '跟著你';
    case 'retreat': return '回主堡';
    case 'free': return '自己判斷';
  }
}

/**
 * A lane hero's agent (through the gateway, like any agent): carries out its latest order;
 * with none, its own judgement. `style` varies which lane it takes and how it grows.
 */
export class LaneBot implements Controller {
  readonly name = 'lane';
  order: LaneOrder = { kind: 'free' };
  private mem: { mending?: boolean } = {};
  constructor(readonly style = 0) {}
  decide(obs: Observation): Command[] {
    return laneCommands(obs, this.order, this.style, this.mem);
  }
}
