// Creatures in squad missions (M7 stage 4): each kind's behaviour (content `creature`), the waves
// that come from the nests, and the hunter that keeps coming back. Run by the game itself (no
// agent), the same way every time; everything in id order.
import { inFront } from './boss';
import { createUnit, getUnit } from './entities';
import { unitDef } from './defs';
import { castEffects, clearShot, resolveEffects, runEffects, secsToTicks } from './effects';
import { maxHp, unitStats } from './heroes';
import { TICK_RATE } from './config';
import { nearestFreeSpot, tileWalkable } from './map';
import { pointVisibleTo, unitVisibleTo } from './fog';
import { allied } from './teams';
import { randomInt } from './rng';
import { resetMotion } from './units';
import type { EntityId, GameState, Mission, Unit, Vec } from './types';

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
    crevices(state, m, heroes);
    hunter(state, m, heroes);
  }
  notice(state, m, heroes);
  if (state.tick % THINK === 0) rally(state, m);
  for (const u of state.units) {
    if (u.hp <= 0 || u.owner !== m.creatures) continue;
    const c = unitDef(state, u.type).creature;
    if (!c) continue;
    if (c.kind === 'lurker') lurker(state, m, u, heroes);
    if (u.popAt !== undefined && state.tick >= u.popAt) { u.popped = true; u.hp = 0; continue; }
    if (u.volley) volley(state, u, heroes);
    if (state.tick % THINK !== u.id % THINK) continue;
    if (c.kind === 'swarm') swarm(state, m, u, heroes);
    else if (c.kind === 'spitter') spitter(state, u, heroes);
    else if (c.kind === 'hunter') hunt(state, u, heroes);
    else if (c.kind === 'lurker' && !u.burrowed) charge(state, u, nearest(heroes, u));
    else if (c.kind === 'bloater') bloater(state, u, heroes);
    else if (c.kind === 'brute') brute(state, u, heroes);
    else if (c.kind === 'turret') turret(state, u, heroes);
    // Nothing in sight: about its job (guarding its nest, wandering, with its pack, after its leader).
    if (u.task && c.kind !== 'hunter' && c.kind !== 'lurker' && c.kind !== 'brute' && c.kind !== 'turret' && u.mode !== 'rush' && u.popAt === undefined && !provoked(state, u) && !seen(state, u, heroes)) roam(state, m, u);
  }
}

// ---------- the bugs' ways (v0.47): noticing the squad, nests that guard and send packs, crevices ----------

/** Tiles: creatures this close to a hero firing hear it. */
const HEAR = 10;
/** Tiles round its nest a guard stays in. */
const GUARD_R = 3;
/** Tiles round its crevice a wanderer roams. */
const WANDER_R = 6;
/** A crevice lets nothing out while a hero is this close (tiles). */
const CREVICE_CLEAR = 6;
/** Ticks a pack searches round where the squad was before giving up. */
const SEARCH = 15 * TICK_RATE;
/** Ticks a sighting stays worth sending a pack after. */
const STALE = 60 * TICK_RATE;
/** Look for heroes this often (ticks). */
const NOTICE_EVERY = 5;

function mark(state: GameState, m: Mission, p: Vec): void {
  m.lastSeen = { x: p.x, y: p.y, tick: state.tick };
}

/** What the creatures notice of the squad: a hero seen, a hero firing nearby (heard), a hit taken. */
function notice(state: GameState, m: Mission, heroes: Unit[]): void {
  if (!heroes.length) return;
  const bugs = state.units.filter((u) => u.hp > 0 && u.owner === m.creatures && !u.burrowed);
  for (const e of state.events) {
    const shooter = getUnit(state, e.shooterId);
    if (!shooter || !m.squad.includes(shooter.owner)) continue;
    if (bugs.some((b) => d2(b, shooter) <= HEAR * HEAR)) { mark(state, m, shooter); break; }
  }
  if (state.tick % NOTICE_EVERY !== 0) return;
  for (const u of bugs) {
    const h = seen(state, u, heroes);
    if (h) { mark(state, m, h); return; }
    if (u.hurtBy && state.tick - u.hurtBy.tick <= NOTICE_EVERY) { mark(state, m, u.hurtBy); return; }
  }
}

function hiveOf(state: GameState, id: EntityId | undefined) {
  return id === undefined ? undefined : state.props.find((p) => p.id === id && p.hp > 0 && state.content.props[p.type]?.nest);
}

/** Back to its nest if it still stands, else wandering where it is. */
function goHome(state: GameState, u: Unit): void {
  u.pack = undefined;
  u.leader = undefined;
  u.task = hiveOf(state, u.home) ? 'guard' : 'wander';
  if (u.order.type !== 'idle') order(u, { type: 'idle' });
}

/**
 * Packs: a nest whose guards are enough sends them, together, to where the squad was last
 * noticed (at once, more readily, once the bomb is planted). A pack follows newer sightings,
 * searches round the last one a while, then goes home.
 */
function rally(state: GameState, m: Mission): void {
  const now = state.tick;
  for (const p of [...m.packs]) {
    const members = state.units.filter((u) => u.hp > 0 && u.owner === m.creatures && u.pack === p.id && u.task === 'pack');
    if (!members.length) { m.packs = m.packs.filter((x) => x !== p); continue; }
    if (m.lastSeen && m.lastSeen.tick > p.at) { p.x = m.lastSeen.x; p.y = m.lastSeen.y; p.at = m.lastSeen.tick; p.searchUntil = null; }
    if (p.searchUntil !== null && now > p.searchUntil) {
      m.searched = Math.max(m.searched, p.at);
      for (const u of members) goHome(state, u);
      m.packs = m.packs.filter((x) => x !== p);
    }
  }
  const w = m.waves;
  const seenAt = m.lastSeen;
  // Only after a sighting that is fresh and not searched already (or a pack already on its way).
  if (!w || !seenAt || now - seenAt.tick > STALE || seenAt.tick <= m.searched) return;
  const need = m.phase === 'extract' ? Math.max(2, Math.ceil(w.rallyAt / 2)) : w.rallyAt;
  for (const hive of standingNests(state)) {
    const guards = state.units.filter((u) => u.hp > 0 && u.owner === m.creatures && u.home === hive.id && u.task === 'guard');
    if (guards.length < need) continue;
    const id = m.nextPack++;
    m.packs.push({ id, x: seenAt.x, y: seenAt.y, at: seenAt.tick, searchUntil: null });
    for (const u of guards) { u.task = 'pack'; u.pack = id; }
  }
}

/** A spot near `c` for this creature (spread by id, so a group does not stack on one point). */
function spotNear(state: GameState, u: Unit, c: Vec, r: number): Vec {
  const k = u.id % 8;
  const dx = [1, 0.7, 0, -0.7, -1, -0.7, 0, 0.7][k]!, dy = [0, 0.7, 1, 0.7, 0, -0.7, -1, -0.7][k]!;
  const p = { x: c.x + dx * r, y: c.y + dy * r };
  return tileWalkable(state, Math.floor(p.x), Math.floor(p.y)) ? p : nearestFreeSpot(state, p.x, p.y) ?? c;
}

/** Somewhere open within `r` tiles of `c`, picked at random (a wander, a search). */
function randomSpot(state: GameState, c: Vec, r: number): Vec | null {
  for (let tries = 0; tries < 6; tries++) {
    const x = c.x + (randomInt(state, 2001) / 1000 - 1) * r, y = c.y + (randomInt(state, 2001) / 1000 - 1) * r;
    if (tileWalkable(state, Math.floor(x), Math.floor(y))) return { x, y };
  }
  return null;
}

const arrived = (u: Unit) => u.order.type === 'idle' || (u.order.type === 'move' && !u.path && d2(u, u.order) < 1);

function roam(state: GameState, m: Mission, u: Unit): void {
  if (u.mode === 'gather') u.mode = undefined;
  switch (u.task) {
    case 'guard': {
      const hive = hiveOf(state, u.home);
      if (!hive) { u.task = 'wander'; return; }
      const c = { x: hive.tx + hive.w / 2, y: hive.ty + hive.h / 2 };
      if (d2(u, c) > (GUARD_R + 1) * (GUARD_R + 1) && !(u.order.type === 'move' && d2(u.order, c) <= (GUARD_R + 1) * (GUARD_R + 1)))
        order(u, { type: 'move', ...spotNear(state, u, c, GUARD_R - 0.5) });
      return;
    }
    case 'wander': {
      if (!arrived(u) || randomInt(state, 3) !== 0) return;
      const c = u.crevice !== undefined ? m.crevices[u.crevice] ?? u : u;
      const p = randomSpot(state, c, WANDER_R);
      if (p) order(u, { type: 'move', x: p.x, y: p.y });
      return;
    }
    case 'pack': {
      const p = m.packs.find((x) => x.id === u.pack);
      if (!p) { goHome(state, u); return; }
      if (p.searchUntil === null) {
        if (d2(u, p) < 2.5 * 2.5) { p.searchUntil = state.tick + SEARCH; return; }
        const to = spotNear(state, u, p, 0.8);
        if (u.order.type !== 'attackMove' || d2(u.order, to) > 1) order(u, { type: 'attackMove', x: to.x, y: to.y });
      } else if (arrived(u) || u.order.type === 'attackMove') {
        const s = randomSpot(state, p, 5);
        if (s) order(u, { type: 'move', x: s.x, y: s.y });
      }
      return;
    }
    case 'escort': {
      const leader = u.leader !== undefined ? getUnit(state, u.leader) : undefined;
      if (!leader || leader.hp <= 0) { goHome(state, u); return; }
      if (d2(u, leader) > 2.5 * 2.5) {
        const to = spotNear(state, u, leader, 1.2);
        if (u.order.type !== 'attackMove' || d2(u.order, to) > 2) order(u, { type: 'attackMove', x: to.x, y: to.y });
      }
      return;
    }
  }
}

/** Crevices: now and then a few creatures crawl out of each (none with a hero close by) and wander near it. */
function crevices(state: GameState, m: Mission, heroes: Unit[]): void {
  const cw = m.creviceWaves;
  if (!cw || state.tick < m.nextCrevice) return;
  m.nextCrevice = state.tick + cw.every;
  m.crevices.forEach((c, i) => {
    if (heroes.some((h) => d2(h, c) < CREVICE_CLEAR * CREVICE_CLEAR)) return;
    const out = state.units.filter((u) => u.hp > 0 && u.owner === m.creatures && u.crevice === i).length;
    const n = Math.min(cw.size, cw.cap - out);
    for (let k = 0; k < n; k++) {
      const u = spawn(state, m, cw.kinds[randomInt(state, cw.kinds.length)]!, c, k);
      if (!u) continue;
      u.task = 'wander';
      u.crevice = i;
    }
  });
}

function squadHeroes(state: GameState, m: Mission): Unit[] {
  const out: Unit[] = [];
  for (const pid of m.squad) {
    const id = state.players[pid]?.hero?.unitId;
    const u = id != null ? getUnit(state, id) : undefined;
    if (u && u.hp > 0 && !u.downed) out.push(u);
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

/** Ticks a creature hit from out of its sight keeps going for where the shot came from. */
const PROVOKED = 3 * TICK_RATE;

/**
 * Hit by a hero it cannot see (shot from beyond its sight; v0.57): where the shot came from, for
 * a few seconds. Without this a bug shot from far off just stood there.
 */
function provoked(state: GameState, u: Unit): Vec | undefined {
  return u.hurtBy && state.tick - u.hurtBy.tick <= PROVOKED ? u.hurtBy : undefined;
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
  if (!h) {
    // Shot from out of sight: it and its kind close by go for where the shot came from.
    const p = provoked(state, u);
    if (!p) return;
    const near = c.near ?? 5;
    for (const o of state.units) {
      if (o.hp <= 0 || o.owner !== u.owner || o.type !== u.type || o.mode === 'rush' || d2(o, u) > near * near) continue;
      o.mode = 'rush';
      order(o, { type: 'attackMove', x: p.x, y: p.y });
    }
    return;
  }
  const near = c.near ?? 5;
  const pack = state.units.filter((o) => o.hp > 0 && o.owner === u.owner && o.type === u.type && d2(o, u) <= near * near);
  // Being shot: no more falling back to the pack, it goes for them (v0.59; it used to back off
  // into a corner and stand there taking it).
  if (pack.length >= (c.gather ?? 4) || provoked(state, u)) {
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
    if (c.line && score < bestOpen - 1e-9 && clearShot(state, u.x, u.y, x.x, x.y, undefined, true)) { bestOpen = score; open = x; }
  }
  if (c.line && open) h = open;
  else if (c.line && h && provoked(state, u)) {
    // Shot at from behind cover it cannot shoot past: it goes round for a line (v0.59), not stand there.
    flank(state, u, h, c.keep ?? 7);
    return;
  }
  if (!h) {
    // Shot from out of sight: closes in until it can see who did it.
    const p = provoked(state, u);
    if (p && !(u.order.type === 'move' && d2(u.order, p) < 2)) order(u, { type: 'move', x: p.x, y: p.y });
    return;
  }
  const keep = c.keep ?? 7;
  const d = Math.sqrt(d2(u, h));
  if (d < keep - 1.5) order(u, { type: 'move', ...awayFrom(state, u, h, 3) });
  else if (d > keep + 1.5) {
    const k = (d - keep) / d;
    order(u, { type: 'move', x: u.x + (h.x - u.x) * k, y: u.y + (h.y - u.y) * k });
  } else if (u.order.type !== 'idle') order(u, { type: 'idle' });
  if (c.ability && (!c.line || open)) ability(state, u, c.ability, h);
}

/** Turns of the bearing round the hero to try, nearest first: ±45°, ±90° (cos, sin). */
const FLANK_TURNS: [number, number][] = [[0.7071, 0.7071], [0.7071, -0.7071], [0, 1], [0, -1]];

/** A spot `keep` tiles from the hero, round to one side, with a clear line to it; none: close in. */
function flank(state: GameState, u: Unit, h: Unit, keep: number): void {
  const l = Math.sqrt(d2(u, h)) || 1;
  const bx = (u.x - h.x) / l, by = (u.y - h.y) / l;
  const r = Math.min(keep, l);
  for (const [co, si] of FLANK_TURNS) {
    const q = { x: h.x + (bx * co - by * si) * r, y: h.y + (bx * si + by * co) * r };
    if (!tileWalkable(state, Math.floor(q.x), Math.floor(q.y))) continue;
    if (!clearShot(state, q.x, q.y, h.x, h.y, undefined, true)) continue;
    if (!(u.order.type === 'move' && d2(u.order, q) < 1)) order(u, { type: 'move', x: q.x, y: q.y });
    return;
  }
  if (!(u.order.type === 'attackMove' && d2(u.order, h) < 2)) order(u, { type: 'attackMove', x: h.x, y: h.y });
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

// ---------- first batch of new creatures (v0.51): bloater, webber (a spitter), brute, mortar ----------

/**
 * A creature fell (cleanup, before it is removed): its death skill goes off where it fell (a
 * bloater shot before it swelled still bursts, after a short warning). One that already burst does not.
 */
export function creatureFell(state: GameState, u: Unit): void {
  const c = unitDef(state, u.type).creature;
  if (!c?.onDeath || u.popped || !state.mission || u.owner !== state.mission.creatures) return;
  u.popped = true;
  const sk = state.content.skills[c.onDeath];
  if (!sk?.effects) return;
  const dx = u.fx || 1, dy = u.fy || 0;
  runEffects(state, { owner: u.owner, casterId: u.id, skill: c.onDeath, x: u.x, y: u.y, dx, dy, px: u.x, py: u.y, range: sk.range }, resolveEffects(sk.effects, (sk.p ?? {}) as Record<string, number | undefined>));
}

/**
 * Bloater: runs at the nearest hero it sees; close enough, it stops, swells (its ability: a
 * warned blast round it that hurts everything, bugs and gas canisters too) and is gone when it bursts.
 */
function bloater(state: GameState, u: Unit, heroes: Unit[]): void {
  if (u.popAt !== undefined) return;
  const c = unitDef(state, u.type).creature!;
  const h = seen(state, u, heroes);
  if (!h) {
    const p = provoked(state, u);
    if (p) { u.mode = 'rush'; if (!(u.order.type === 'attackMove' && d2(u.order, p) < 2)) order(u, { type: 'attackMove', x: p.x, y: p.y }); }
    return;
  }
  u.mode = 'rush';
  const trig = c.trigger ?? 1.8;
  if (d2(h, u) <= trig * trig && c.ability) {
    const sk = state.content.skills[c.ability];
    if (!sk?.effects) return;
    const p = (sk.p ?? {}) as Record<string, number | undefined>;
    castEffects(state, u, c.ability, resolveEffects(sk.effects, p), 0, sk.range, h.x, h.y);
    // Swelling: stands where it is until it bursts (when its blast goes off).
    const fuse = secsToTicks(Number(p.delay ?? 0.8));
    u.popAt = state.tick + fuse;
    u.busyUntil = u.popAt + 1;
    order(u, { type: 'idle' });
    return;
  }
  charge(state, u, h);
}

/**
 * Brute: holds the room round where it stands. It goes for heroes inside (or just at the edge
 * of) its area, not after ones that back off out of it; its heavy blow is warned (step aside),
 * and a hero right by it gets the stomp instead.
 */
function brute(state: GameState, u: Unit, heroes: Unit[]): void {
  const c = unitDef(state, u.type).creature!;
  const post = (u.post ??= { x: u.x, y: u.y });
  const R = c.guard ?? 6;
  const inArea = (p: Vec) => d2(p, post) <= (R + 2) * (R + 2);
  // Shot from beyond its room: it does not stand there taking it, it comes out after whoever
  // shot it for as long as the shots keep coming (v0.59: it used to stop at twice its room and
  // stand there); a few quiet seconds and it goes back.
  // A boss (an armoured one) keeps to its arena: twice its room at most, then back to its post.
  const p = provoked(state, u);
  const leash = c.armor ? 2 * R : Infinity;
  const far = (x: Vec) => !!p && d2(x, p) <= 4 * 4 && d2(x, post) <= leash * leash;
  const h = nearest(heroes.filter((x) => (inArea(x) || far(x)) && unitVisibleTo(state, x, u.owner)), u);
  if (!h && p && d2(p, post) <= leash * leash) {
    if (!(u.order.type === 'attackMove' && d2(u.order, p) < 2)) order(u, { type: 'attackMove', x: p.x, y: p.y });
    return;
  }
  if (!h) {
    if (d2(u, post) > 1.5 * 1.5 && !(u.order.type === 'move' && d2(u.order, post) < 1)) order(u, { type: 'move', x: post.x, y: post.y });
    return;
  }
  if (state.tick < u.busyUntil) return;
  const close = c.close;
  if (close && d2(h, u) <= close.within * close.within && ability(state, u, close.skill, h)) return;
  // An armoured one only swings at what is in front of it (it has to turn round first).
  if (c.ability && (!c.armor || inFront(u, h)) && ability(state, u, c.ability, h)) return;
  charge(state, u, h);
  u.targetId = h.id;
}

/** After casting a warned blow, a creature stands still until it lands. */
function holdForBlow(state: GameState, u: Unit, id: string): void {
  const sk = state.content.skills[id];
  const p = (sk?.p ?? {}) as Record<string, number | undefined>;
  const t = secsToTicks(Number(p.delay ?? 0));
  if (t > 0) {
    u.busyUntil = Math.max(u.busyUntil, state.tick + t);
    order(u, { type: 'idle' });
  }
}

/**
 * Mortar: never moves. When ready it picks the hero it sees (one standing still, or working a
 * spot, above all) and fires a volley at where that hero is at each shot: keep moving.
 */
function turret(state: GameState, u: Unit, heroes: Unit[]): void {
  const c = unitDef(state, u.type).creature!;
  if (u.volley || !c.ability || (u.abilityAt ?? 0) > state.tick) return;
  const sk = state.content.skills[c.ability];
  if (!sk?.effects) return;
  let h: Unit | undefined, best = Infinity;
  for (const x of heroes) {
    if (d2(x, u) > sk.range * sk.range || !unitVisibleTo(state, x, u.owner)) continue;
    const score = Math.sqrt(d2(x, u)) - (still(x) ? 6 : 0) - (x.order.type === 'interact' ? 4 : 0);
    if (score < best - 1e-9) { best = score; h = x; }
  }
  if (!h) return;
  u.volley = { left: Math.max(1, Math.round(c.volley ?? 1)), next: state.tick, target: h.id };
  u.abilityAt = state.tick + sk.cooldown;
}

function volley(state: GameState, u: Unit, heroes: Unit[]): void {
  const v = u.volley!;
  if (state.tick < v.next) return;
  const c = unitDef(state, u.type).creature!;
  const sk = c.ability ? state.content.skills[c.ability] : undefined;
  const h = heroes.find((x) => x.id === v.target && unitVisibleTo(state, x, u.owner)) ?? nearest(heroes.filter((x) => unitVisibleTo(state, x, u.owner)), u);
  if (!sk?.effects || !h || d2(h, u) > sk.range * sk.range) { u.volley = undefined; return; }
  castEffects(state, u, c.ability!, resolveEffects(sk.effects, (sk.p ?? {}) as Record<string, number | undefined>), 0, sk.range, h.x, h.y);
  v.left--;
  v.next = state.tick + Math.max(1, secsToTicks(c.gap ?? 0.5));
  if (v.left <= 0) u.volley = undefined;
}

/** Use a creature's ability (an effects skill) at a target, when it is ready and in reach. */
function ability(state: GameState, u: Unit, id: string, at: Vec): boolean {
  const sk = state.content.skills[id];
  if (!sk?.effects || (u.abilityAt ?? 0) > state.tick) return false;
  if (d2(u, at) > sk.range * sk.range) return false;
  const p = (sk.p ?? {}) as Record<string, number | undefined>;
  castEffects(state, u, id, resolveEffects(sk.effects, p), Math.max(0, Number(p.windup ?? sk.windup ?? 0)), sk.range, at.x, at.y);
  u.abilityAt = state.tick + sk.cooldown;
  if (unitDef(state, u.type).creature?.kind === 'brute') holdForBlow(state, u, id);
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
    if (home !== undefined) {
      // From a nest that stands on the map: it guards the nest until there are enough to send.
      u.home = home;
      u.task = 'guard';
      continue;
    }
    // From a hidden spot: a wave comes as a pack, already together, so it charges.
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
    // Down: it crawls away and comes back stronger; the ones it led are on their own again.
    for (const u of state.units) if (u.hp > 0 && u.task === 'escort' && u.leader === b.unitId) goHome(state, u);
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
  // It leads: the guards of the nearest nest still standing come along behind it.
  let best: ReturnType<typeof standingNests>[number] | undefined, bd = Infinity;
  for (const hv of standingNests(state)) {
    const d = d2({ x: hv.tx + hv.w / 2, y: hv.ty + hv.h / 2 }, u);
    if (d < bd - 1e-9 && state.units.some((g) => g.hp > 0 && g.home === hv.id && g.task === 'guard')) { bd = d; best = hv; }
  }
  if (best) for (const g of state.units) if (g.hp > 0 && g.home === best.id && g.task === 'guard') { g.task = 'escort'; g.leader = u.id; }
}
