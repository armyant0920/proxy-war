// Creatures in squad missions (M7 stage 4): each kind's behaviour (content `creature`), the waves
// that come from the nests, and the hunter that keeps coming back. Run by the game itself (no
// agent), the same way every time; everything in id order.
import { createUnit, getUnit } from './entities';
import { unitDef } from './defs';
import { castEffects, clearShot, resolveEffects } from './effects';
import { maxHp, unitStats } from './heroes';
import { TICK_RATE } from './config';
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
  if (m.begun) {
    waves(state, m, heroes);
    hunter(state, m, heroes);
  }
  for (const u of state.units) {
    if (u.hp <= 0 || u.owner !== m.creatures) continue;
    const c = unitDef(state, u.type).creature;
    if (!c) continue;
    if (c.kind === 'lurker') lurker(state, m, u, heroes);
    if (state.tick % THINK !== u.id % THINK) continue;
    if (c.kind === 'swarm') swarm(state, m, u, heroes);
    else if (c.kind === 'spitter') spitter(state, u, heroes);
    else if (c.kind === 'hunter') hunt(state, u, heroes);
    else if (c.kind === 'lurker' && !u.burrowed) charge(state, u, nearest(heroes, u));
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

/** Standing still: working a mission spot, or not walking. */
function still(u: Unit): boolean {
  const o = u.order;
  if (o.type === 'interact') return true;
  if (o.type === 'steer') return o.dx === 0 && o.dy === 0;
  return (o.type === 'idle' || o.type === 'guard') && !u.path;
}

/** Spitter: keeps its distance and lobs its ability, at whoever stands still above all (working a spot). */
function spitter(state: GameState, u: Unit, heroes: Unit[]): void {
  const c = unitDef(state, u.type).creature!;
  const r = unitDef(state, u.type).sight + 2;
  let h: Unit | undefined;
  let best = Infinity;
  // A straight shooter (stinger) wants a hero it has a clear line to: one behind cover is
  // only closed in on, not shot at (so cover is worth taking).
  let open: Unit | undefined;
  let bestOpen = Infinity;
  for (const x of heroes) {
    if (d2(x, u) > r * r || !unitVisibleTo(state, x, u.owner)) continue;
    const score = Math.sqrt(d2(x, u)) - (still(x) ? 6 : 0) - (x.order.type === 'interact' ? 4 : 0);
    if (score < best - 1e-9) { best = score; h = x; }
    if (c.line && score < bestOpen - 1e-9 && clearShot(state, u.x, u.y, x.x, x.y)) { bestOpen = score; open = x; }
  }
  if (c.line && open) h = open;
  if (!h) return;
  const keep = c.keep ?? 7;
  const d = Math.sqrt(d2(u, h));
  if (d < keep - 1.5) order(u, { type: 'move', ...awayFrom(state, u, h, 3) });
  else if (d > keep + 1.5) {
    const k = (d - keep) / d;
    order(u, { type: 'move', x: u.x + (h.x - u.x) * k, y: u.y + (h.y - u.y) * k });
  } else if (u.order.type !== 'idle') order(u, { type: 'idle' });
  if (c.ability && (!c.line || open)) ability(state, u, c.ability, h);
}

/**
 * Hunter: always knows where the squad is. Goes for the nearest hero, but not blindly after
 * one that backs off: when another is clearly closer it turns on that one. Its heavy blow is
 * its ability (a warned area: step out of it), not its plain bite.
 */
const SWITCH_MARGIN = 2.5;
function hunt(state: GameState, u: Unit, heroes: Unit[]): void {
  const c = unitDef(state, u.type).creature!;
  const near = nearest(heroes, u);
  if (!near) return;
  let t = u.targetId !== null ? heroes.find((h) => h.id === u.targetId) : undefined;
  if (!t || (near !== t && Math.sqrt(d2(near, u)) + SWITCH_MARGIN < Math.sqrt(d2(t, u)))) t = near;
  charge(state, u, t);
  u.targetId = t.id;
  if (c.ability) ability(state, u, c.ability, t);
}

/**
 * Lurker: moves underground toward heroes nearby, looking for a spot close to one that no hero
 * sees, and bursts out only from there (its ability lands where that hero stands, after a
 * warning). With no such spot (everyone's directions covered) it keeps its distance and waits.
 * Hurt while buried (a grenade, a blast), it comes out at once.
 */
function lurker(state: GameState, m: Mission, u: Unit, heroes: Unit[]): void {
  if (!u.burrowed) return;
  const c = unitDef(state, u.type).creature!;
  const trig = c.trigger ?? 3;
  const h = nearest(heroes, u);
  const hurt = u.hp < maxHp(state, u);
  if (!h && !hurt) return;
  const seenNow = pointVisibleTo(state, u.x, u.y, m.squad[0]!);
  if (hurt || (h && d2(h, u) <= trig * trig && !seenNow)) {
    u.burrowed = false;
    if (c.ability && h) ability(state, u, c.ability, h);
    // Climbing out takes a moment: the warned lunge is its first hit, not a bite before it.
    u.busyUntil = Math.max(u.busyUntil, state.tick + Math.round(0.9 * TICK_RATE));
    charge(state, u, h);
    return;
  }
  const sense = c.sense ?? 9;
  if (!h || d2(h, u) > sense * sense) return; // lies in wait
  // Where to go: re-thought now and then; between times, keep going.
  if (state.tick % THINK === u.id % THINK || u.order.type !== 'move') {
    let goal: Vec | undefined;
    let gd = Infinity;
    const rr = trig * 0.85;
    for (let i = 0; i < 16; i++) {
      // 16 directions round the hero without trigonometry: points on a square, pulled onto the circle.
      const t = i / 16;
      const sx = t < 0.25 ? 1 : t < 0.5 ? 1 - (t - 0.25) * 8 : t < 0.75 ? -1 : -1 + (t - 0.75) * 8;
      const sy = t < 0.25 ? -1 + t * 8 : t < 0.5 ? 1 : t < 0.75 ? 1 - (t - 0.5) * 8 : -1;
      const l = Math.sqrt(sx * sx + sy * sy);
      const p = { x: h.x + (sx / l) * rr, y: h.y + (sy / l) * rr };
      if (!tileWalkable(state, Math.floor(p.x), Math.floor(p.y)) || pointVisibleTo(state, p.x, p.y, m.squad[0]!)) continue;
      const d = d2(p, u);
      if (d < gd - 1e-9) { gd = d; goal = p; }
    }
    // Nowhere unseen next to it: keep off, out of reach, and wait for a gap.
    goal ??= awayFrom(state, h, { x: 2 * h.x - u.x, y: 2 * h.y - u.y }, sense * 0.6); // on its own side of the hero
    u.order = { type: 'move', x: goal.x, y: goal.y };
  }
  // Tunnelling: straight on toward the goal (the walls still stop it).
  const o = u.order as { x: number; y: number };
  const dx = o.x - u.x, dy = o.y - u.y;
  const l = Math.sqrt(dx * dx + dy * dy);
  if (l < 0.05) return;
  const step = Math.min(l, (unitStats(state, u).speed * 0.85) / TICK_RATE);
  const nx = u.x + (dx / l) * step, ny = u.y + (dy / l) * step;
  if (tileWalkable(state, Math.floor(nx), Math.floor(ny))) { u.x = nx; u.y = ny; }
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
  const open = reachable(state, centre);
  const ok = m.nests.filter((n) => open[Math.floor(n.y) * state.map.width + Math.floor(n.x)] === 1
    && !pointVisibleTo(state, n.x, n.y, m.squad[0]!) && !heroes.some((h) => d2(h, n) < NEST_CLEAR * NEST_CLEAR));
  return nearest(ok, centre);
}

/**
 * Tiles anything can walk to from a point (1), through what can be broken (crates, cover) but
 * not through walls or what cannot (a closed door): a hidden spawn behind a closed door is out.
 */
function reachable(state: GameState, from: Vec): Uint8Array {
  const { width: w, height: h } = state.map;
  const blocked = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) blocked[i] = state.map.terrain[i] === 0 ? 0 : 1;
  for (const p of state.props)
    if (state.content.props[p.type]?.unbreakable)
      for (let y = p.ty; y < p.ty + p.h; y++) for (let x = p.tx; x < p.tx + p.w; x++) if (x >= 0 && y >= 0 && x < w && y < h) blocked[y * w + x] = 1;
  const seen = new Uint8Array(w * h);
  const sx = Math.floor(from.x), sy = Math.floor(from.y);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return seen;
  const queue = [sy * w + sx];
  seen[queue[0]!] = 1;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!, x = i % w, y = (i - x) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (seen[j] || blocked[j]) continue;
      seen[j] = 1;
      queue.push(j);
    }
  }
  return seen;
}

function spawn(state: GameState, m: Mission, type: string, at: Vec, i: number): Unit | null {
  const p = nearestFreeSpot(state, at.x + (i % 3) * 0.8 - 0.8, at.y + Math.floor(i / 3) * 0.8 - 0.4);
  if (!p) return null;
  const u = createUnit(state, m.creatures, type, p.x, p.y);
  u.stance = 'aggressive';
  return u;
}

/** Tiles: a built nest does not send creatures out while a hero stands this close (not into your face). */
const BUILT_NEST_CLEAR = 4;

/**
 * The nests standing on the map (obstacles marked `nest`): where waves come from. A level
 * without any uses its hidden spawn points (`n`) instead, out of the squad's sight.
 */
function standingNests(state: GameState) {
  return state.props.filter((p) => p.hp > 0 && state.content.props[p.type]?.nest);
}

/** Waves: every so often (more often once the bomb is planted) a group comes from a nest. */
function waves(state: GameState, m: Mission, heroes: Unit[]): void {
  const w = m.waves;
  if (!w || state.tick < m.nextWave) return;
  m.nextWave = state.tick + (m.phase === 'extract' ? w.extractEvery : w.every);
  const alive = state.units.filter((u) => u.hp > 0 && u.owner === m.creatures);
  const usesBuilt = m.builtNests > 0 || !m.nests.length;
  // The cap counts what the nests sent out (built nests), or every creature (hidden nests).
  let n = Math.min(w.size, w.cap - (usesBuilt ? alive.filter((u) => u.home !== undefined) : alive).length);
  if (n <= 0 || !w.kinds.length) return;
  let nest: Vec | null;
  let home: number | undefined;
  const built = standingNests(state);
  if (usesBuilt) {
    // Built nests: the one with the fewest of its own out (lowest id on a tie), not one a hero
    // stands next to; each keeps at most perNest out. All broken: no more waves.
    let pick: (typeof built)[number] | undefined, fewest = Infinity;
    for (const p of built) {
      const c = { x: p.tx + p.w / 2, y: p.ty + p.h / 2 };
      if (heroes.some((h) => d2(h, c) < BUILT_NEST_CLEAR * BUILT_NEST_CLEAR)) continue;
      const out = alive.filter((u) => u.home === p.id).length;
      if (out < fewest && out < w.perNest) { fewest = out; pick = p; }
    }
    if (!pick) return;
    n = Math.min(n, w.perNest - fewest);
    nest = { x: pick.tx + pick.w / 2, y: pick.ty + pick.h + 0.5 };
    home = pick.id;
  } else nest = hiddenNest(state, m, heroes) ?? null;
  if (n <= 0 || !nest) return;
  const target = nearest(heroes, nest);
  for (let i = 0; i < n; i++) {
    const u = spawn(state, m, w.kinds[randomInt(state, w.kinds.length)]!, nest, i);
    if (!u) continue;
    if (home !== undefined) u.home = home;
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
  // Only out of a hidden spot the squad can walk to (not behind a closed door, not in plain
  // sight): with none right now, it tries again in a second.
  const nest = hiddenNest(state, m, heroes);
  if (!nest) { b.at = state.tick + TICK_RATE; return; }
  const u = spawn(state, m, b.type, nest, 0);
  if (!u) return;
  u.power = 1 + b.grow * b.falls;
  u.hp = maxHp(state, u);
  b.unitId = u.id;
  b.at = null;
  charge(state, u, nearest(heroes, u));
}
