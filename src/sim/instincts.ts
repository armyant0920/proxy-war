// Instincts (M7 stage 3): what a squad hero does by itself when nobody has told it anything.
// AI teammates (and any hero not played by a person) keep up with the leader, look where no
// teammate is looking, fall back behind a teammate when badly hurt, shoot first at what is
// attacking a teammate (above all one working a mission spot), and use their weapons.
// An order from its agent (move, interact, attack, steer...) replaces all this until it is
// done. Same rules for every seat; everything in id order.
import { getUnit } from './entities';
import { heroSkills, magazine, maxHp, reloadSkill, shotsLeft, skillNumbers, useSkill } from './heroes';
import { allied } from './teams';
import { pointVisibleTo } from './fog';
import { tileWalkable } from './map';
import { clearShot, resolveEffects, secsToTicks } from './effects';
import { leftToLeader } from './leader-first';
import type { Effect } from '../content/types';
import type { EntityId, GameState, MissionObjective, Order, PlayerId, Unit, Vec } from './types';

/** How hurt (share of hp) before falling back behind a teammate. */
const HURT = 0.35;
/** Tiles: keep this far from the leader; fight this far around one's spot. */
const SLOT_DIST = 2.4;
const GUARD_RADIUS = 3;
/** Re-think where to stand and look this often (ticks). */
const THINK_EVERY = 5;
/** Turning while on watch (share of the way per tick). */
const LOOK_TURN = 0.25;
/** Ticks: a blast this close to going off is worth stepping out of (one seen further ahead can wait). */
const DODGE_AHEAD = 40;
/** Tiles of margin outside a blast's edge for a safe spot. */
const DODGE_MARGIN = 0.8;
/** Ticks after being hurt by something it cannot see that it turns to look for it. */
const LOOK_FOR_ATTACKER = 40;
/** Ticks it stays out after the last blast is over, so lobs in a row don't send it back and forth. */
const DODGE_SETTLE = 12;
/** Ticks it remembers who was lobbing at it (shoots that one first, looks for it if unseen). */
const SHELLED_MEMORY = 120;

/** 16 directions, unit vectors (built with sqrt only). */
const DIRS: Vec[] = (() => {
  const raw: [number, number][] = [[1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [-1, 2], [-1, 1], [-2, 1], [-1, 0], [-2, -1], [-1, -1], [-1, -2], [0, -1], [1, -2], [1, -1], [2, -1]];
  return raw.map(([x, y]) => { const l = Math.sqrt(x * x + y * y); return { x: x / l, y: y / l }; });
})();

function heroOf(state: GameState, pid: PlayerId): Unit | undefined {
  const id = state.players[pid]?.hero?.unitId;
  const u = id != null ? getUnit(state, id) : undefined;
  return u && u.hp > 0 ? u : undefined;
}

/**
 * A group of heroes on one side whose instincts work together: a squad mission's four, or one
 * side of a lane game (v0.63). `skills`: its heroes also use the skills that are not weapons.
 */
interface Party { squad: PlayerId[]; humans: PlayerId[]; objectives: MissionObjective[]; skills: boolean; versus: boolean }

function parties(state: GameState): Party[] {
  const m = state.mission;
  if (m) return m.phase === 'won' || m.phase === 'lost' ? [] : [{ squad: m.squad, humans: m.humans, objectives: m.objectives, skills: false, versus: false }];
  const l = state.lanes;
  return l && !state.over ? l.sides.map((sd) => ({ squad: sd.heroes, humans: l.humans, objectives: [], skills: true, versus: true })) : [];
}

/** Instincts drive this hero now: not a person's, and idle or on an instinct's own post. */
function onInstinct(m: Party, u: Unit): boolean {
  if (m.humans.includes(u.owner)) return false;
  return u.order.type === 'idle' || (u.order.type === 'guard' && u.order.auto === true);
}

export function updateInstincts(state: GameState): void {
  // What each party sees coming is read before any of them acts: a blast one side starts this
  // tick must not be seen by the other side a tick sooner than its own is seen by the first
  // (two sides against each other; the parties take their turns in a fixed order).
  const all = parties(state);
  const seen = all.map((m) => { const first = m.squad.map((pid) => heroOf(state, pid)).find((u) => u); return first ? dangers(state, first.owner) : []; });
  all.forEach((m, i) => partyInstincts(state, m, seen[i]!));
}

function partyInstincts(state: GameState, m: Party, zones: Zone[]): void {
  const squad = m.squad.map((pid) => heroOf(state, pid)).filter((u): u is Unit => !!u);
  if (!squad.length) return;
  const leader = m.humans.map((pid) => heroOf(state, pid)).find((u) => u) ?? squad[0]!;
  const enemies = state.units.filter((e) => e.hp > 0 && !allied(state, e.owner, squad[0]!.owner));
  const followers = squad.filter((u) => u !== leader && onInstinct(m, u));
  followers.forEach((u, k) => {
    // (Two sides against each other: the turn goes by place in the side, the same for both, not by id.)
    if (state.tick % THINK_EVERY === ((m.versus ? k : u.id) % THINK_EVERY)) place(state, u, leader, squad, enemies, k);
  });
  // Whatever its order, a hero nobody plays steps out of a blast it sees coming (and out of
  // an acid pool), and turns to look for whatever hurts it from out of sight.
  for (const u of squad) {
    if (m.humans.includes(u.owner)) continue;
    if (zones.length) dodge(state, u, zones);
    lookForAttacker(state, u, enemies);
  }
  // Every hero nobody plays covers its teammates and uses its weapons, whatever its job
  // (walking somewhere, holding a post) — except while working a mission spot.
  for (const u of squad) {
    if (m.humans.includes(u.owner) || u.order.type === 'interact') continue;
    const posted = u.order.type === 'idle' || u.order.type === 'guard';
    // What is in front of the person leading is theirs (a level's `leaderFirst`).
    const foes = state.mission?.leaderFirst ? enemies.filter((e) => !leftToLeader(state, u, e)) : enemies;
    if (posted) protect(state, m, u, squad, foes);
    // Shooting a thing down: at it, unless something alive is close enough to need dealing with first.
    const o = u.order;
    if (o.type === 'breakProp' && !enemies.some((e) => !e.burrowed && d2(e, u) < BREAK_FIRST * BREAK_FIRST && pointVisibleTo(state, e.x, e.y, u.owner))) {
      shootAt(state, u, o);
      continue;
    }
    if (!(m.skills && castSkills(state, u, foes))) shoot(state, u, foes);
    if (posted && u.targetId === null && !u.path) watch(state, u, squad);
  }
}

/** A place about to be hit, or still burning: where, how far, from when to when (ticks). */
interface Zone { x: number; y: number; r: number; from: number; until: number; by: EntityId; bx: number; by_y: number }

/** The biggest area in a list of effects (a grenade's blast, an acid splash), and how long it lingers (ticks). */
function blastOf(effects: Effect[]): { r: number; lingers: number } {
  let r = 0, lingers = 0;
  for (const e of effects)
    if (e.do === 'area') {
      r = Math.max(r, Number(e.radius ?? 0));
      const rep = Math.floor(Number(e.repeat ?? 1));
      if (rep > 1) lingers = Math.max(lingers, (rep - 1) * Math.max(1, secsToTicks(Number(e.every ?? 0.5))));
    }
  return { r, lingers };
}

/**
 * The enemy's blasts the squad can see coming (each shows a warning, or is a lob in the air
 * whose landing spot is shown) and the pools still burning. Only what the squad sees: the
 * same warnings a player gets.
 */
function dangers(state: GameState, squadOwner: PlayerId): Zone[] {
  const out: Zone[] = [];
  for (const p of state.pending) {
    if ((p.kind !== 'area' && p.kind !== 'lob') || allied(state, p.owner, squadOwner)) continue;
    // (A basic attack's swing lands in a blink and comes every second: not something to step out of.)
    if (state.content.skills[p.skill]?.weapon) continue;
    const seen = pointVisibleTo(state, p.x, p.y, squadOwner) || (p.fromX !== undefined && pointVisibleTo(state, p.fromX, p.fromY!, squadOwner));
    if (!seen) continue;
    const b = blastOf(p.effects);
    const r = p.kind === 'area' ? Math.max(p.shape?.radius ?? 0, b.r) : b.r || 1.5;
    if (r <= 0) continue;
    // Who threw it: where it stands now if the squad sees it, else where it threw from.
    const c = state.units.find((e) => e.id === p.casterId && e.hp > 0);
    const cx = c && pointVisibleTo(state, c.x, c.y, squadOwner) ? c.x : p.fromX ?? c?.x ?? p.x;
    const cy = c && pointVisibleTo(state, c.x, c.y, squadOwner) ? c.y : p.fromY ?? c?.y ?? p.y;
    out.push({ x: p.x, y: p.y, r, from: p.at, until: p.at + b.lingers + 1, by: c ? p.casterId : -1, bx: cx, by_y: cy });
  }
  for (const s of state.strikes) {
    if (allied(state, s.owner, squadOwner) || !pointVisibleTo(state, s.x, s.y, squadOwner)) continue;
    out.push({ x: s.x, y: s.y, r: s.radius, from: s.at, until: s.at + 1, by: -1, bx: s.x, by_y: s.y });
  }
  return out;
}

const inZone = (z: Zone, p: Vec, pad: number) => d2(z, p) < (z.r + pad) * (z.r + pad);

/** In a blast about to go off (or a pool): step to the nearest safe spot, then go back to what it was doing. */
function dodge(state: GameState, u: Unit, zones: Zone[]): void {
  const now = state.tick;
  const threats = zones.filter((z) => z.until > now && z.from - now <= DODGE_AHEAD && inZone(z, u, u.radius + 0.2));
  if (u.order.type === 'dodge') {
    // Already out of the way: only move again if its spot is now in danger too.
    const o = u.order;
    if (!zones.some((z) => z.until > now && z.from - now <= DODGE_AHEAD && inZone(z, o, u.radius + 0.2))) return;
  } else if (!threats.length) return;
  const all = zones.filter((z) => z.until > now);
  // Nearest open ground clear of every blast; away from the nearest threat breaks ties.
  const t0 = threats[0] ?? all[0]!;
  const away = norm(u.x - t0.x, u.y - t0.y) ?? { x: -u.fx, y: -u.fy };
  let best: Vec | null = null, bestScore = Infinity;
  for (let k = 1; k <= 6; k++) {
    const step = k * 0.75;
    for (const dv of DIRS) {
      const p = { x: u.x + dv.x * step, y: u.y + dv.y * step };
      if (!tileWalkable(state, Math.floor(p.x), Math.floor(p.y))) continue;
      if (all.some((z) => inZone(z, p, u.radius + DODGE_MARGIN))) continue;
      const score = step - 0.4 * (dv.x * away.x + dv.y * away.y);
      if (score < bestScore - 1e-9) { bestScore = score; best = p; }
    }
    if (best) break;
  }
  if (!best) return;
  const until = Math.max(...(threats.length ? threats : all).map((z) => z.until)) + DODGE_SETTLE;
  // Remember who is lobbing at it (the one whose blast is nearest to going off).
  const thrower = (threats.length ? threats : all).filter((z) => z.by >= 0).sort((a, b) => a.from - b.from || a.by - b.by)[0];
  if (thrower) u.shelledBy = { id: thrower.by, x: thrower.bx, y: thrower.by_y, tick: now };
  const resume: Order | null = u.order.type === 'dodge' ? u.order.resume : u.order;
  u.order = { type: 'dodge', x: best.x, y: best.y, until, resume };
  u.path = null;
  u.pathGoal = null;
}

/** The reach of its longest gun (not a thrown weapon). */
function longestReach(state: GameState, skills: string[]): number {
  let len = 0;
  for (const id of skills) {
    const s = state.content.skills[id];
    if (s?.weapon && s.target !== 'point') len = Math.max(len, s.range ?? 0);
  }
  return len;
}

/** Hurt by something it cannot see (a spitter beyond its cone): turn toward where the hit came from. */
function lookForAttacker(state: GameState, u: Unit, enemies: Unit[]): void {
  const hb = u.hurtBy && state.tick - u.hurtBy.tick <= LOOK_FOR_ATTACKER ? u.hurtBy : undefined;
  // Something lobbing at it from out of sight counts as much as something that hit it.
  const sb = u.shelledBy && state.tick - u.shelledBy.tick <= LOOK_FOR_ATTACKER ? u.shelledBy : undefined;
  const h = hb && (!sb || hb.tick >= sb.tick) ? hb : sb;
  if (!h) return;
  // Already looking at something it can shoot: no need.
  if (u.targetId !== null && enemies.some((e) => e.id === u.targetId && pointVisibleTo(state, e.x, e.y, u.owner))) return;
  const n = norm(h.x - u.x, h.y - u.y);
  if (!n) return;
  const t = norm(u.fx + (n.x - u.fx) * 0.5, u.fy + (n.y - u.fy) * 0.5) ?? n;
  u.fx = t.x;
  u.fy = t.y;
}

/** Where to stand: a spot behind the leader; badly hurt, behind the healthiest teammate, away from danger. */
function place(state: GameState, u: Unit, leader: Unit, squad: Unit[], enemies: Unit[], k: number): void {
  let spot: Vec;
  let radius = GUARD_RADIUS;
  const share = u.hp / maxHp(state, u);
  const near = nearest(enemies.filter((e) => pointVisibleTo(state, e.x, e.y, u.owner)), u);
  if (share < HURT && near && d2(near, u) < 7 * 7) {
    // Behind the healthiest teammate that is further from the danger than it is; with nobody
    // there, just straight away from it.
    const mates = squad.filter((s) => s !== u && d2(s, near) > d2(u, near));
    let best: Unit | undefined;
    for (const s of mates) if (!best || s.hp / maxHp(state, s) > best.hp / maxHp(state, best) + 1e-9) best = s;
    const away = best ? norm(best.x - near.x, best.y - near.y) : norm(u.x - near.x, u.y - near.y);
    const ref = best ?? u;
    const a = away ?? { x: -u.fx, y: -u.fy };
    spot = { x: ref.x + a.x * (best ? 1.8 : 3), y: ref.y + a.y * (best ? 1.8 : 3) };
    radius = 1;
  } else if (u === leader) return;
  else {
    // Slots round the back of the leader: back-left, back-right, straight behind.
    const bx = -leader.fx, by = -leader.fy;
    const px = -leader.fy, py = leader.fx;
    const slot = k % 3 === 0 ? norm(bx + px, by + py)! : k % 3 === 1 ? norm(bx - px, by - py)! : { x: bx, y: by };
    const dist = SLOT_DIST * (k % 3 === 2 ? 1.25 : 1);
    spot = { x: leader.x + slot.x * dist, y: leader.y + slot.y * dist };
  }
  spot = walkableNear(state, spot, leader);
  const o = u.order;
  if (o.type === 'guard' && o.auto && d2(o, spot) < 0.36 && o.radius === radius) return;
  u.order = { type: 'guard', x: spot.x, y: spot.y, radius, auto: true };
}

/** Shoot first at what is hurting a teammate: one working a mission spot above all, then the most hurt. */
function protect(state: GameState, m: Party, u: Unit, squad: Unit[], enemies: Unit[]): void {
  const range = 12;
  let best: Unit | undefined;
  let bestScore = 0;
  for (const e of enemies) {
    if (!pointVisibleTo(state, e.x, e.y, u.owner) || d2(e, u) > range * range) continue;
    const victim = e.targetId !== null ? squad.find((s) => s.id === e.targetId) : undefined;
    if (!victim || victim === u) continue;
    const working = victim.order.type === 'interact' && m.objectives.some((o) => o.by === victim.id);
    const score = 1 + (working ? 2 : 0) + (1 - victim.hp / maxHp(state, victim)) - Math.sqrt(d2(e, u)) / 40;
    if (score > bestScore + 1e-9) { best = e; bestScore = score; }
  }
  if (best && u.targetId !== best.id) u.targetId = best.id;
}

/** Use the weapons on the target: the shotgun up close, a grenade into a crowd, else the rifle. */
function shoot(state: GameState, u: Unit, enemies: Unit[]): void {
  const h = state.players[u.owner]?.hero;
  if (!h) return;
  let t = u.targetId !== null ? enemies.find((e) => e.id === u.targetId && !e.burrowed) : undefined;
  // Whoever is lobbing at it comes first when it can be seen and reached (a rifle outranges the lobs).
  const sb = u.shelledBy && state.tick - u.shelledBy.tick <= SHELLED_MEMORY ? u.shelledBy : undefined;
  if (sb && t?.id !== sb.id) {
    const thrower = enemies.find((e) => e.id === sb.id && !e.burrowed && pointVisibleTo(state, e.x, e.y, u.owner));
    const reach = longestReach(state, h.id ? heroSkills(state, h) : []);
    const close = t && d2(t, u) < 2.5 * 2.5; // something at its throat still comes first
    if (thrower && d2(thrower, u) <= reach * reach && !close) t = thrower;
  }
  if (!t) {
    // Nothing chosen yet: the nearest enemy it can see. A buried one (a mound) only a grenade reaches.
    const seenFoes = enemies.filter((e) => pointVisibleTo(state, e.x, e.y, u.owner));
    t = nearest(seenFoes.filter((e) => !e.burrowed), u) ?? nearest(seenFoes, u);
  }
  if (!t) {
    // A lull: top up a half-empty magazine (v0.58).
    const skills0 = h.id ? heroSkills(state, h) : [];
    skills0.forEach((_id, slot) => {
      const n = skillNumbers(state, h, skills0[slot]!) as unknown as Record<string, number>;
      const { mag } = magazine(n);
      if (mag && shotsLeft(state, h, slot) <= mag / 2 && shotsLeft(state, h, slot) > 0) reloadSkill(state, u.owner, slot);
    });
    return;
  }
  const d = Math.sqrt(d2(t, u));
  const ready = (slot: number) => state.tick >= (h.readyAt[slot] ?? 0);
  const skills = h.id ? heroSkills(state, h) : [];
  let pick = -1;
  let at: Vec = { x: t.x, y: t.y };
  // A special weapon picked up comes first while it reaches (that is what it is for).
  const sp = h.special ? skills.length - 1 : -1;
  const spDef = sp >= 0 ? state.content.skills[skills[sp]!] : undefined;
  if (spDef && ready(sp) && spDef.target !== 'point' && d <= (spDef.range ?? 0) && !t.burrowed) pick = sp;
  // Data, not names: a thrown weapon (lands on a point), a short one, the long one.
  skills.forEach((id, slot) => {
    const s = state.content.skills[id];
    if (!s || !s.weapon || !ready(slot) || pick >= 0) return;
    const reach = s.range ?? 0;
    if (s.target === 'point') {
      const r = Number((s.p as Record<string, unknown> | undefined)?.radius ?? 2);
      const crowd = enemies.filter((e) => d2(e, t!) <= r * r).length;
      const safe = !state.units.some((a) => a.hp > 0 && allied(state, a.owner, u.owner) && d2(a, t!) <= (r + 0.5) * (r + 0.5));
      if (crowd >= 3 && d <= reach && safe) { pick = slot; at = { x: t!.x, y: t!.y }; }
    } else if (reach < 6 && d <= reach * 0.85 && !t!.burrowed) pick = slot;
  });
  if (t.burrowed) {
    // A mound: a grenade if one is ready and nobody of ours is close to it.
    const g = skills.findIndex((id, slot) => state.content.skills[id]?.weapon && state.content.skills[id]!.target === 'point' && ready(slot) && d <= (state.content.skills[id]!.range ?? 0));
    const safe = !state.units.some((a) => a.hp > 0 && allied(state, a.owner, u.owner) && d2(a, t!) <= 2.5 * 2.5);
    if (g < 0 || !safe) return;
    pick = g;
  }
  if (pick < 0) {
    let longest = -1, len = 0;
    skills.forEach((id, slot) => {
      const s = state.content.skills[id];
      if (s?.weapon && s.target !== 'point' && (s.range ?? 0) > len) { longest = slot; len = s.range ?? 0; }
    });
    if (longest >= 0 && ready(longest) && d <= len) pick = longest;
    // The long one reloading: whatever else reaches (a shotgun up close).
    if (pick < 0) skills.forEach((id, slot) => { const s = state.content.skills[id]; if (pick < 0 && s?.weapon && s.target !== 'point' && ready(slot) && d <= (s.range ?? 0)) pick = slot; });
  }
  if (pick < 0) return;
  if (useSkill(state, u.owner, pick, at) === null) {
    u.fx = (t.x - u.x) / (d || 1);
    u.fy = (t.y - u.y) / (d || 1);
  }
}

/** How many enemies together make a thrown skill worth it, and a blast from the body. */
const CROWD_THROW = 3;
const CROWD_BLAST = 2;

/**
 * The skills that are not weapons (lane heroes; v0.63), by what they are (data, not names): one
 * thrown at a point goes at an enemy hero or into a crowd; a blast from the body (a cone, a
 * line) when an enemy hero or a couple of enemies are well inside it; a single long shot at an
 * enemy hero with nothing in the way. True when one was used (the weapons wait a tick).
 */
function castSkills(state: GameState, u: Unit, enemies: Unit[]): boolean {
  const h = state.players[u.owner]?.hero;
  if (!h?.id || state.tick < u.busyUntil) return false;
  const seen = enemies.filter((e) => !e.burrowed && !e.downed && pointVisibleTo(state, e.x, e.y, u.owner));
  const t = (u.targetId !== null ? seen.find((e) => e.id === u.targetId) : undefined) ?? nearest(seen, u);
  if (!t) return false;
  const d = Math.sqrt(d2(t, u));
  const isHero = (e: Unit) => state.players[e.owner]?.hero?.unitId === e.id;
  const skills = heroSkills(state, h);
  for (let slot = 0; slot < skills.length; slot++) {
    const def = state.content.skills[skills[slot]!];
    if (!def || def.weapon || def.kind !== 'effects' || h.level < def.unlock || state.tick < (h.readyAt[slot] ?? 0)) continue;
    const n = skillNumbers(state, h, skills[slot]!);
    const fx = resolveEffects(def.effects ?? [], n as unknown as Record<string, number | undefined>);
    const blast = blastOf(fx.flatMap((e) => (e.do === 'lob' ? e.onLand : [e]))).r;
    let use = false;
    let at: Vec = { x: t.x, y: t.y };
    const dash = fx.find((e) => e.do === 'dash');
    if (dash && dash.do === 'dash') {
      // Its own way of moving (v0.64). One that fights hand to hand closes with an enemy hero just
      // out of its reach; one that shoots gets away when it is hurt and something is on top of it.
      const far = Number(dash.distance);
      const reach = longestReach(state, skills);
      const share = u.hp / maxHp(state, u);
      if (reach < 4) use = isHero(t) && d > reach + 0.5 && d <= far + reach;
      else if (share < 0.5 && d < 3.5 && d > 1e-6) { use = true; at = { x: u.x + ((u.x - t.x) / d) * far, y: u.y + ((u.y - t.y) / d) * far }; }
    } else if (def.target === 'self') {
      const crowd = seen.filter((e) => d2(e, u) <= blast * blast * 0.72).length;
      use = blast > 0 && d <= blast * 0.85 && (isHero(t) || crowd >= CROWD_BLAST);
    } else if (def.target === 'point') {
      const crowd = seen.filter((e) => d2(e, t) <= blast * blast).length;
      use = d <= n.range && (isHero(t) || crowd >= CROWD_THROW);
    } else if (def.target === 'direction' && fx.some((e) => e.do === 'projectile')) {
      // (A shot that comes back soon is worth a troop; one with a long wait is kept for a hero.)
      use = (isHero(t) || def.cooldown <= secsToTicks(8)) && d <= n.range * 0.8 && clearShot(state, u.x, u.y, t.x, t.y, undefined, true);
    } else if (def.target === 'direction' && blast > 0) {
      const crowd = seen.filter((e) => d2(e, u) <= blast * blast * 0.72 && (e.x - u.x) * (t.x - u.x) + (e.y - u.y) * (t.y - u.y) > 0).length;
      use = d <= blast * 0.85 && (isHero(t) || crowd >= CROWD_BLAST);
    }
    if (use && useSkill(state, u.owner, slot, at) === null) return true;
  }
  return false;
}

/** Tiles: an enemy this close is dealt with before the thing being shot down. */
const BREAK_FIRST = 6;

/** Fire the longest gun (not a throw) at a spot, when ready and in reach. */
function shootAt(state: GameState, u: Unit, at: Vec): void {
  const h = state.players[u.owner]?.hero;
  if (!h?.id) return;
  const skills = heroSkills(state, h);
  let slot = -1, len = 0;
  skills.forEach((id, i) => {
    const s = state.content.skills[id];
    if (s?.weapon && s.target !== 'point' && (s.range ?? 0) > len) { slot = i; len = s.range ?? 0; }
  });
  const d = Math.sqrt(d2(at, u));
  if (slot < 0 || d > len + 1 || state.tick < h.readyAt[slot]!) return;
  if (useSkill(state, u.owner, slot, at) === null) {
    u.fx = (at.x - u.x) / (d || 1);
    u.fy = (at.y - u.y) / (d || 1);
  }
}

/** On watch: turn toward the direction no teammate is looking, not at a wall close by. */
function watch(state: GameState, u: Unit, squad: Unit[]): void {
  let best: Vec | null = null;
  let bestScore = Infinity;
  for (const dvec of DIRS) {
    const wx = Math.floor(u.x + dvec.x * 2), wy = Math.floor(u.y + dvec.y * 2);
    if (!tileWalkable(state, wx, wy)) continue;
    let covered = -1;
    for (const s of squad) if (s !== u) covered = Math.max(covered, dvec.x * s.fx + dvec.y * s.fy);
    // Least covered; then the one closest to where it looks already (no needless turning).
    const score = covered - 0.05 * (dvec.x * u.fx + dvec.y * u.fy);
    if (score < bestScore - 1e-9) { bestScore = score; best = dvec; }
  }
  if (!best) return;
  let tx = best.x, ty = best.y;
  if (tx * u.fx + ty * u.fy < -0.9) { tx = -u.fy; ty = u.fx; } // right round: go via the side
  const n = norm(u.fx + (tx - u.fx) * LOOK_TURN, u.fy + (ty - u.fy) * LOOK_TURN);
  if (n) { u.fx = n.x; u.fy = n.y; }
}

function walkableNear(state: GameState, p: Vec, fallback: Vec): Vec {
  if (tileWalkable(state, Math.floor(p.x), Math.floor(p.y))) return p;
  // Step back toward the leader until it is open ground.
  for (let i = 1; i <= 4; i++) {
    const q = { x: p.x + ((fallback.x - p.x) * i) / 4, y: p.y + ((fallback.y - p.y) * i) / 4 };
    if (tileWalkable(state, Math.floor(q.x), Math.floor(q.y))) return q;
  }
  return { x: fallback.x, y: fallback.y };
}

function nearest(list: Unit[], u: Vec): Unit | undefined {
  let best: Unit | undefined;
  let bd = Infinity;
  for (const e of list) { const d = d2(e, u); if (d < bd - 1e-9) { best = e; bd = d; } }
  return best;
}
const d2 = (a: Vec, b: Vec) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);
function norm(x: number, y: number): Vec | null {
  const l = Math.sqrt(x * x + y * y);
  return l > 1e-9 ? { x: x / l, y: y / l } : null;
}

