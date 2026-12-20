// Creatures in squad missions (M7 stage 4): each kind's behaviour (content `creature`), the waves
// that come from the nests, and the hunter that keeps coming back. Run by the game itself (no
// agent), the same way every time; everything in id order.
import { createUnit, getUnit } from './entities';
import { unitDef } from './defs';
import { castEffects, resolveEffects } from './effects';
import { maxHp } from './heroes';
import { nearestFreeSpot, tileWalkable } from './map';
import { pointVisibleTo, unitVisibleTo } from './fog';
import { allied } from './teams';
import { randomInt } from './rng';
import { resetMotion } from './units';
import type { GameState, Mission, Unit, Vec } from './types';

const d2 = (a: Vec, b: Vec) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);
/** Re-think orders this often (ticks); spread over creatures by id. */
const THINK = 10;
/** A nest closer than this to a hero does not send anything (no creatures popping up beside you). */
const NEST_CLEAR = 10;

export function updateCreatures(state: GameState): void {
  const m = state.mission;
  if (!m || m.phase === 'won' || m.phase === 'lost') return;
  const heroes = squadHeroes(state, m);
  waves(state, m, heroes);
  hunter(state, m, heroes);
  for (const u of state.units) {
    if (u.hp <= 0 || u.owner !== m.creatures) continue;
    const c = unitDef(state, u.type).creature;
    if (!c) continue;
    if (c.kind === 'lurker') lurker(state, u, heroes);
    if (state.tick % THINK !== u.id % THINK) continue;
    if (c.kind === 'swarm') swarm(state, m, u, heroes);
    else if (c.kind === 'spitter') spitter(state, u, heroes);
    else if (c.kind === 'hunter' || (c.kind === 'lurker' && !u.burrowed)) charge(state, u, nearest(heroes, u));
  }
}

function squadHeroes(state: GameState, m: Mission): Unit[] {
  const out: Unit[] = [];
  for (const pid of m.squad) {
    const id = state.players[pid]?.hero?.unitId;
    const u = id != null ? getUnit(state, id) : undefined;
    if (u && u.hp > 0) out.push(u);
  }
  return out;
}

function nearest<T extends Vec>(list: T[], p: Vec): T | undefined {
  let best: T | undefined;
  let bd = Infinity;
  for (const e of list) { const d = d2(e, p); if (d < bd - 1e-9) { best = e; bd = d; } }
  return best;
}

/** The nearest hero this creature can see (its side's vision, within its sight). */
function seen(state: GameState, u: Unit, heroes: Unit[], extra = 0): Unit | undefined {
  const r = unitDef(state, u.type).sight + extra;
  return nearest(heroes.filter((h) => d2(h, u) <= r * r && unitVisibleTo(state, h, u.owner)), u);
}

function order(u: Unit, o: Unit['order']): void {
  u.order = o;
  // A new order is the plan now: drop what it was chasing (a move would otherwise still chase it).
  if (o.type !== 'attackMove') u.targetId = null;
  resetMotion(u);
}

/** Go for it (fights whatever it meets on the way). */
function charge(state: GameState, u: Unit, h: Unit | undefined): void {
  if (!h) return;
  const o = u.order;
  if (o.type === 'attackMove' && d2(o, h) < 2) return;
  order(u, { type: 'attackMove', x: h.x, y: h.y });
  void state;
}

/** A spot `dist` tiles from `p` straight away from `from`, on open ground (or nearer if blocked). */
function awayFrom(state: GameState, p: Vec, from: Vec, dist: number): Vec {
  const l = Math.sqrt(d2(p, from)) || 1;
  const ax = (p.x - from.x) / l, ay = (p.y - from.y) / l;
  for (let k = dist; k > 0.5; k -= 0.5) {
    const q = { x: p.x + ax * k, y: p.y + ay * k };
    if (tileWalkable(state, Math.floor(q.x), Math.floor(q.y))) return q;
  }
  return { x: p.x, y: p.y };
}

/**
 * Swarm: alone it would be picked off, so on seeing a hero it falls back toward its pack;
 * once enough of the pack is together, they all charge at once.
 */
function swarm(state: GameState, m: Mission, u: Unit, heroes: Unit[]): void {
  const c = unitDef(state, u.type).creature!;
  const h = seen(state, u, heroes);
  if (u.mode === 'rush') {
    // Charging: keep after the nearest hero it can see; with none in sight for a while, settle.
    if (h) charge(state, u, h);
    else if (u.order.type !== 'attackMove') u.mode = undefined;
    return;
  }
  if (!h) return;
  const near = c.near ?? 5;
  const pack = state.units.filter((o) => o.hp > 0 && o.owner === u.owner && o.type === u.type && d2(o, u) <= near * near);
  if (pack.length >= (c.gather ?? 4)) {
    for (const o of pack) { o.mode = 'rush'; charge(state, o, h); }
    return;
  }
  u.mode = 'gather';
  // Back toward the rest of its kind (or a nest), away from the hero.
  const kin = state.units.filter((o) => o !== u && o.hp > 0 && o.owner === u.owner && o.type === u.type);
  const friend = nearest(kin, u) ?? nearest(m.nests, u);
  const dest = friend && d2(friend, h) > d2(u, h) ? friend : awayFrom(state, u, h, 5);
  if (u.order.type === 'move' && d2(u.order, dest) < 1) return;
  order(u, { type: 'move', x: dest.x, y: dest.y });
}

/** Spitter: keeps its distance from the heroes and lobs its ability at them. */
function spitter(state: GameState, u: Unit, heroes: Unit[]): void {
  const c = unitDef(state, u.type).creature!;
  const h = seen(state, u, heroes, 2);
  if (!h) return;
  const keep = c.keep ?? 7;
  const d = Math.sqrt(d2(u, h));
  if (d < keep - 1.5) order(u, { type: 'move', ...awayFrom(state, u, h, 3) });
  else if (d > keep + 1.5) {
    const k = (d - keep) / d;
    order(u, { type: 'move', x: u.x + (h.x - u.x) * k, y: u.y + (h.y - u.y) * k });
  } else if (u.order.type !== 'idle') order(u, { type: 'idle' });
  if (c.ability) ability(state, u, c.ability, h);
}

/** Lurker: buried until an enemy comes close or it is hurt; then bursts out and fights. */
function lurker(state: GameState, u: Unit, heroes: Unit[]): void {
  if (!u.burrowed) return;
  const c = unitDef(state, u.type).creature!;
  const r = c.trigger ?? 2;
  const close = state.units.some((o) => o.hp > 0 && !allied(state, o.owner, u.owner) && d2(o, u) <= r * r);
  if (!close && u.hp >= maxHp(state, u)) return;
  u.burrowed = false;
  const h = nearest(heroes, u);
  if (c.ability && h) ability(state, u, c.ability, h);
  charge(state, u, h);
}

/** Use a creature's ability (an effects skill) at a target, when it is ready and in reach. */
function ability(state: GameState, u: Unit, id: string, at: Vec): boolean {
  const sk = state.content.skills[id];
  if (!sk?.effects || (u.abilityAt ?? 0) > state.tick) return false;
  if (d2(u, at) > sk.range * sk.range) return false;
  const p = (sk.p ?? {}) as Record<string, number | undefined>;
  castEffects(state, u, id, resolveEffects(sk.effects, p), Math.max(0, Number(p.windup ?? sk.windup ?? 0)), sk.range, at.x, at.y);
  u.abilityAt = state.tick + sk.cooldown;
  return true;
}

/** A nest the squad cannot see and nobody stands near, closest to the squad. */
function hiddenNest(state: GameState, m: Mission, heroes: Unit[]): Vec | undefined {
  const centre = heroes.length
    ? { x: heroes.reduce((a, h) => a + h.x, 0) / heroes.length, y: heroes.reduce((a, h) => a + h.y, 0) / heroes.length }
    : state.map.starts[m.squad[0]!]!;
  const ok = m.nests.filter((n) => !pointVisibleTo(state, n.x, n.y, m.squad[0]!) && !heroes.some((h) => d2(h, n) < NEST_CLEAR * NEST_CLEAR));
  return nearest(ok, centre);
}

function spawn(state: GameState, m: Mission, type: string, at: Vec, i: number): Unit | null {
  const p = nearestFreeSpot(state, at.x + (i % 3) * 0.8 - 0.8, at.y + Math.floor(i / 3) * 0.8 - 0.4);
  if (!p) return null;
  const u = createUnit(state, m.creatures, type, p.x, p.y);
  u.stance = 'aggressive';
  return u;
}

/** Waves: every so often (more often once the bomb is planted) a group comes from a hidden nest. */
function waves(state: GameState, m: Mission, heroes: Unit[]): void {
  const w = m.waves;
  if (!w || state.tick < m.nextWave) return;
  m.nextWave = state.tick + (m.phase === 'extract' ? w.extractEvery : w.every);
  const alive = state.units.filter((u) => u.hp > 0 && u.owner === m.creatures).length;
  const n = Math.min(w.size, w.cap - alive);
  const nest = hiddenNest(state, m, heroes);
  if (n <= 0 || !nest || !w.kinds.length) return;
  const target = nearest(heroes, nest);
  for (let i = 0; i < n; i++) {
    const u = spawn(state, m, w.kinds[randomInt(state, w.kinds.length)]!, nest, i);
    if (!u) continue;
    // A wave comes as a pack: it is already together, so it charges.
    u.mode = 'rush';
    if (target) u.order = { type: 'attackMove', x: target.x, y: target.y };
  }
}

/** The hunter: comes after a while, always knows where the squad is; falls, comes back stronger. */
function hunter(state: GameState, m: Mission, heroes: Unit[]): void {
  const b = m.boss;
  if (!b) return;
  if (b.unitId !== null) {
    if ((getUnit(state, b.unitId)?.hp ?? 0) > 0) return;
    // Down: it crawls away and comes back stronger.
    b.unitId = null;
    b.falls++;
    b.at = state.tick + b.back;
    return;
  }
  if (b.at === null || state.tick < b.at) return;
  const nest = hiddenNest(state, m, heroes) ?? m.nests[0];
  if (!nest) return;
  const u = spawn(state, m, b.type, nest, 0);
  if (!u) return;
  u.power = 1 + b.grow * b.falls;
  u.hp = maxHp(state, u);
  b.unitId = u.id;
  b.at = null;
  charge(state, u, nearest(heroes, u));
}
