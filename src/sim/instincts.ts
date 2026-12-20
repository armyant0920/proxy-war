// Instincts (M7 stage 3): what a squad hero does by itself when nobody has told it anything.
// AI teammates (and any hero not played by a person) keep up with the leader, look where no
// teammate is looking, fall back behind a teammate when badly hurt, shoot first at what is
// attacking a teammate (above all one working a mission spot), and use their weapons.
// An order from its agent (move, interact, attack, steer...) replaces all this until it is
// done. Same rules for every seat; everything in id order.
import { getUnit } from './entities';
import { useSkill, maxHp } from './heroes';
import { allied } from './teams';
import { pointVisibleTo } from './fog';
import { tileWalkable } from './map';
import type { GameState, Mission, PlayerId, Unit, Vec } from './types';

/** How hurt (share of hp) before falling back behind a teammate. */
const HURT = 0.35;
/** Tiles: keep this far from the leader; fight this far around one's spot. */
const SLOT_DIST = 2.4;
const GUARD_RADIUS = 3;
/** Re-think where to stand and look this often (ticks). */
const THINK_EVERY = 5;
/** Turning while on watch (share of the way per tick). */
const LOOK_TURN = 0.25;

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

/** Instincts drive this hero now: not a person's, and idle or on an instinct's own post. */
function onInstinct(m: Mission, u: Unit): boolean {
  if (m.humans.includes(u.owner)) return false;
  return u.order.type === 'idle' || (u.order.type === 'guard' && u.order.auto === true);
}

export function updateInstincts(state: GameState): void {
  const m = state.mission;
  if (!m || m.phase === 'won' || m.phase === 'lost') return;
  const squad = m.squad.map((pid) => heroOf(state, pid)).filter((u): u is Unit => !!u);
  if (!squad.length) return;
  const leader = m.humans.map((pid) => heroOf(state, pid)).find((u) => u) ?? squad[0]!;
  const enemies = state.units.filter((e) => e.hp > 0 && !allied(state, e.owner, squad[0]!.owner));
  const followers = squad.filter((u) => u !== leader && onInstinct(m, u));
  followers.forEach((u, k) => {
    if (state.tick % THINK_EVERY === (u.id % THINK_EVERY)) place(state, u, leader, squad, enemies, k);
  });
  // Every hero nobody plays covers its teammates and uses its weapons, whatever its job
  // (walking somewhere, holding a post) — except while working a mission spot.
  for (const u of squad) {
    if (m.humans.includes(u.owner) || u.order.type === 'interact') continue;
    const posted = u.order.type === 'idle' || u.order.type === 'guard';
    if (posted) protect(state, m, u, squad, enemies);
    shoot(state, u, enemies);
    if (posted && u.targetId === null && !u.path) watch(state, u, squad);
  }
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
function protect(state: GameState, m: Mission, u: Unit, squad: Unit[], enemies: Unit[]): void {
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
  if (!t) {
    // Nothing chosen yet: the nearest enemy it can see. A buried one (a mound) only a grenade reaches.
    const seenFoes = enemies.filter((e) => pointVisibleTo(state, e.x, e.y, u.owner));
    t = nearest(seenFoes.filter((e) => !e.burrowed), u) ?? nearest(seenFoes, u);
  }
  if (!t) return;
  const d = Math.sqrt(d2(t, u));
  const ready = (slot: number) => state.tick >= h.readyAt[slot]!;
  const skills = h.id ? state.content.heroes[h.id]!.skills : [];
  let pick = -1;
  let at: Vec = { x: t.x, y: t.y };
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
  }
  if (pick < 0) return;
  if (useSkill(state, u.owner, pick, at) === null) {
    u.fx = (t.x - u.x) / (d || 1);
    u.fy = (t.y - u.y) / (d || 1);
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

