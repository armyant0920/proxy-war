// "effects" skills: building blocks (projectile, lob, area, damage, heal, knockback,
// status, dash) that skills combine in data (content: skills.*.effects; docs/skills.md).
// Deterministic like the rest of the simulation: + - * / and Math.sqrt only, ids in
// order, nothing that depends on which side is which.
import type { Effect, EffNum } from '../content/types';
import { TICK_RATE } from './config';
import { unitDef } from './defs';
import { dist } from './geometry';
import { applyDamage, maxHp, unitStats } from './heroes';
import { canOccupy, tileWalkable } from './map';
import type { Building, EntityId, GameState, Missile, PendingEffects, PlayerId, Prop, Unit, Vec } from './types';

export { cosDeg } from './geometry';
import { cosDeg } from './geometry';
import { allied, hostile } from './teams';
import { laneSkillPower } from './lanes';

export const secsToTicks = (s: number): number => Math.max(0, Math.round(s * TICK_RATE));

/** Replace "$key" numbers with the skill's (talent-adjusted) params. */
export function resolveEffects(list: Effect[], params: Record<string, number | undefined>): Effect[] {
  const val = (v: EffNum | undefined): number | undefined => (typeof v === 'string' ? params[v.slice(1)] ?? 0 : v);
  return list.map((e) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(e)) {
      if (Array.isArray(v)) out[k] = resolveEffects(v as Effect[], params);
      else if (typeof v === 'string' && v.startsWith('$')) out[k] = val(v);
      else out[k] = v;
    }
    return out as unknown as Effect;
  });
}

const n = (v: EffNum | undefined, d = 0): number => (typeof v === 'number' ? v : d);

/** Where an effect runs: who cast it, from where, aimed where, and on whom (if anyone). */
export interface EffectCtx {
  owner: PlayerId;
  casterId: EntityId;
  skill: string;
  /** Where it happens (cast spot, landing spot, impact point). */
  x: number;
  y: number;
  /** Aim / travel direction (unit vector). */
  dx: number;
  dy: number;
  /** The skill's target point. */
  px: number;
  py: number;
  /** The one it lands on, for damage, heal, knockback, status. */
  target?: Unit | Building | Prop;
  /** Damage multiplier when the target is a building or obstacle. */
  structures?: number;
  /** The skill's reach (talents applied): the default for projectiles, the limit for lobs. */
  range: number;
}

const isUnit = (e: Unit | Building | Prop): e is Unit => !('tx' in e);
const isProp = (state: GameState, e: Unit | Building | Prop): e is Prop => 'tx' in e && !('owner' in e);

export function getProp(state: GameState, id: EntityId): Prop | undefined {
  return state.props.find((p) => p.id === id);
}

/** Tiles: a shooter this close to a low obstacle (from its edge) fires over it. */
export const LEAN = 1.25;

/** A low obstacle the shooter at `from` is right behind (so its shot goes over). */
function leansOver(state: GameState, p: Prop, from: Vec | undefined): boolean {
  if (!from || !state.content.props[p.type]?.low) return false;
  const cx = Math.max(p.tx, Math.min(p.tx + p.w, from.x)), cy = Math.max(p.ty, Math.min(p.ty + p.h, from.y));
  return (cx - from.x) * (cx - from.x) + (cy - from.y) * (cy - from.y) <= LEAN * LEAN;
}

/** A tile a shot cannot pass: rock, or a standing obstacle. Buildings do not block shots (they are hit). */
export function blocksShots(state: GameState, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= state.map.width || ty >= state.map.height) return true;
  const i = ty * state.map.width + tx;
  if (state.map.terrain[i] !== 0) return true;
  const occ = state.occupancy[i]!;
  return occ !== 0 && state.props.some((p) => p.id === occ);
}

/** Entry time (0..1) of segment a→b into the box, or null. */
function enterBox(ax: number, ay: number, bx: number, by: number, minX: number, minY: number, maxX: number, maxY: number): number | null {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  for (const [d, a, lo, hi] of [[dx, ax, minX, maxX], [dy, ay, minY, maxY]] as const) {
    if (d === 0) {
      if (a < lo || a > hi) return null;
      continue;
    }
    let ta = (lo - a) / d;
    let tb = (hi - a) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return null;
  }
  return t0;
}

/** Entry time (0..1) of segment a→b into a circle, or null. */
function enterCircle(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, r: number): number | null {
  const dx = bx - ax;
  const dy = by - ay;
  const fx = ax - cx;
  const fy = ay - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  if (a === 0) return null;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : null;
}

/** First tile along a→b that blocks shots: its entry time, or null if the line is clear. */
export function shotBlockedAt(state: GameState, ax: number, ay: number, bx: number, by: number, from?: Vec): number | null {
  const x0 = Math.floor(Math.min(ax, bx));
  const x1 = Math.floor(Math.max(ax, bx));
  const y0 = Math.floor(Math.min(ay, by));
  const y1 = Math.floor(Math.max(ay, by));
  let best: number | null = null;
  for (let ty = y0; ty <= y1; ty++)
    for (let tx = x0; tx <= x1; tx++) {
      if (!blocksShots(state, tx, ty)) continue;
      if (from && state.map.terrain[ty * state.map.width + tx] === 0) {
        const occ = state.occupancy[ty * state.map.width + tx]!;
        const p = state.props.find((x) => x.id === occ);
        if (p && leansOver(state, p, from)) continue;
      }
      // Shrunk a hair so a shot grazing a corner exactly passes (mirrored shots must agree).
      const t = enterBox(ax, ay, bx, by, tx + 1e-7, ty + 1e-7, tx + 1 - 1e-7, ty + 1 - 1e-7);
      if (t !== null && (best === null || t < best)) best = t;
    }
  return best;
}

/**
 * Nothing between a and b stops a shot (the end tile itself is not checked). `lean`: a shooter
 * standing at a fires over low obstacles right by it (v0.57).
 */
export function clearShot(state: GameState, ax: number, ay: number, bx: number, by: number, endTile?: { tx: number; ty: number; w: number; h: number }, lean = false): boolean {
  const t = shotBlockedAt(state, ax, ay, bx, by, lean ? { x: ax, y: ay } : undefined);
  if (t === null) return true;
  if (!endTile) return false;
  // The target itself is an obstacle: hitting it is fine.
  const ex = ax + (bx - ax) * t;
  const ey = ay + (by - ay) * t;
  return ex >= endTile.tx - 1e-6 && ex <= endTile.tx + endTile.w + 1e-6 && ey >= endTile.ty - 1e-6 && ey <= endTile.ty + endTile.h + 1e-6;
}

// ---------- casting ----------

/** Start an effects skill: wind-up first if it has one, else its effects now. */
export function castEffects(state: GameState, caster: Unit, skill: string, effects: Effect[], windup: number, range: number, px: number, py: number): void {
  let dx = px - caster.x;
  let dy = py - caster.y;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len > 1e-6) {
    dx /= len;
    dy /= len;
  } else {
    // No aim: toward the map's centre line (mirrors for the other side).
    dx = caster.x < state.map.width / 2 ? 1 : -1;
    dy = 0;
  }
  state.events.push({ shooterId: caster.id, targetId: 0, x1: caster.x, y1: caster.y, x2: px, y2: py, melee: false, fx: 'cast', skill });
  if (len > 1e-6) {
    caster.fx = dx;
    caster.fy = dy;
  }
  const ctx: EffectCtx = { owner: caster.owner, casterId: caster.id, skill, x: caster.x, y: caster.y, dx, dy, px, py, range };
  const w = secsToTicks(windup);
  if (w > 0) {
    caster.busyUntil = state.tick + w;
    pushPending(state, 'cast', ctx, state.tick + w, effects);
    return;
  }
  runEffects(state, ctx, effects);
}

function pushPending(state: GameState, kind: PendingEffects['kind'], ctx: EffectCtx, at: number, effects: Effect[], extra: Partial<PendingEffects> = {}): void {
  state.pending.push({
    id: state.nextId++, kind, owner: ctx.owner, casterId: ctx.casterId, skill: ctx.skill, at,
    x: ctx.x, y: ctx.y, dx: ctx.dx, dy: ctx.dy, px: ctx.px, py: ctx.py, range: ctx.range, born: state.tick, effects, ...extra,
  });
}

/**
 * Knocked back or stunned while winding up a blow from its body: the blow is called off (its
 * warning goes with it). Shots and lobs already on their way still land (v0.59).
 */
export function interrupt(state: GameState, u: Unit): void {
  if (!state.pending.some((p) => p.casterId === u.id && (p.windup || p.kind === 'cast'))) return;
  state.pending = state.pending.filter((p) => !(p.casterId === u.id && (p.windup || p.kind === 'cast')));
  u.busyUntil = Math.min(u.busyUntil, state.tick);
}

function caster(state: GameState, ctx: EffectCtx): Unit | undefined {
  const u = state.units.find((v) => v.id === ctx.casterId);
  return u && u.hp > 0 ? u : undefined;
}

/** Run effects in order. Effects aimed at "the one it lands on" without one use the caster. */
export function runEffects(state: GameState, ctx: EffectCtx, list: Effect[]): void {
  for (const e of list) {
    switch (e.do) {
      case 'projectile': {
        const range = n(e.range, NaN);
        const m: Missile = {
          id: state.nextId++, owner: ctx.owner, casterId: ctx.casterId, skill: ctx.skill,
          x: ctx.x, y: ctx.y, dx: ctx.dx, dy: ctx.dy,
          step: n(e.speed, 10) / TICK_RATE,
          left: Number.isNaN(range) ? ctx.range : range,
          width: n(e.width, 0.15), pierce: typeof e.pierce === 'boolean' ? e.pierce : n(e.pierce, 0) > 0, hit: [], onHit: e.onHit, onEnd: e.onEnd ?? [],
          ox: ctx.x, oy: ctx.y,
        };
        state.missiles.push(m);
        break;
      }
      case 'lob': {
        // To the target point, no further than the skill reaches.
        const range = ctx.range;
        let tx = ctx.px;
        let ty = ctx.py;
        const d = dist(ctx.x, ctx.y, tx, ty);
        if (d > range && d > 0) {
          tx = ctx.x + ((tx - ctx.x) / d) * range;
          ty = ctx.y + ((ty - ctx.y) / d) * range;
        }
        tx = Math.max(0, Math.min(state.map.width - 0.01, tx));
        ty = Math.max(0, Math.min(state.map.height - 0.01, ty));
        const flight = Math.max(1, Math.ceil((dist(ctx.x, ctx.y, tx, ty) / Math.max(0.1, n(e.speed, 8))) * TICK_RATE));
        pushPending(state, 'lob', { ...ctx, x: tx, y: ty }, state.tick + flight, e.onLand, { fromX: ctx.x, fromY: ctx.y });
        break;
      }
      case 'area': {
        const delay = secsToTicks(n(e.delay));
        if (delay > 0) {
          const origin = e.at === 'caster' ? caster(state, ctx) ?? ctx : ctx;
          // The warning shows where it will go off: an area from the caster is fixed where it
          // was cast (docs/skills.md: delay shows the warning first), not where the caster walks to.
          pushPending(state, 'area', { ...ctx, x: origin.x, y: origin.y }, state.tick + delay, [{ ...e, delay: 0, at: 'here' }], {
            ...(e.at === 'caster' ? { windup: true } : {}),
            shape: { shape: e.shape, radius: n(e.radius), angle: e.shape === 'cone' ? n(e.angle, 60) : undefined, width: e.shape === 'line' ? n(e.width, 1) : undefined },
          });
        } else {
          area(state, ctx, e);
          // A lingering area (a pool): goes off again where it is, until its count runs out.
          const left = Math.floor(n(e.repeat, 1)) - 1;
          if (left > 0) {
            const origin = e.at === 'caster' ? caster(state, ctx) ?? ctx : ctx;
            pushPending(state, 'area', { ...ctx, x: origin.x, y: origin.y }, state.tick + Math.max(1, secsToTicks(n(e.every, 0.5))), [{ ...e, delay: 0, at: 'here', repeat: left }], {
              shape: { shape: e.shape, radius: n(e.radius), angle: e.shape === 'cone' ? n(e.angle, 60) : undefined, width: e.shape === 'line' ? n(e.width, 1) : undefined },
            });
          }
        }
        break;
      }
      case 'damage': {
        const t = ctx.target ?? caster(state, ctx);
        if (!t || t.hp <= 0) break;
        // The caster's damage buffs (and debuffs) count.
        let amount = n(e.amount);
        const c = caster(state, ctx);
        if (c) for (const b of c.buffs) amount *= b.p.damageMult ?? 1;
        // A lane game: a hero's skills hit harder with its level.
        if (state.lanes) amount *= laneSkillPower(state, c);
        if (isUnit(t)) applyDamage(state, t, amount, caster(state, ctx));
        else if (isProp(state, t)) { if (!state.content.props[t.type]?.unbreakable) t.hp -= amount * (ctx.structures ?? 1); }
        else applyDamage(state, t, amount * (ctx.structures ?? 1), caster(state, ctx));
        break;
      }
      case 'heal': {
        const t = ctx.target ?? caster(state, ctx);
        if (t && isUnit(t) && t.hp > 0) t.hp = Math.min(maxHp(state, t), t.hp + n(e.amount));
        break;
      }
      case 'knockback': {
        const t = ctx.target;
        if (!t || !isUnit(t) || t.hp <= 0 || (t.guardUntil ?? 0) > state.tick) break;
        // A sturdy creature is thrown less far; too little to notice does nothing (it is not even put off its blow).
        const carry = n(e.distance) * (1 - sturdy(state, t));
        if (carry < STURDY_MIN.tiles) break;
        interrupt(state, t);
        // Away from where it came from; from straight on top, along the aim.
        let kx = t.x - ctx.x;
        let ky = t.y - ctx.y;
        const len = Math.sqrt(kx * kx + ky * ky);
        if (len > 1e-6) {
          kx /= len;
          ky /= len;
        } else {
          kx = ctx.dx;
          ky = ctx.dy;
        }
        const ticks = Math.max(1, secsToTicks(n(e.time, 0.25)));
        const d = carry;
        t.push = { vx: (kx * d) / ticks, vy: (ky * d) / ticks, left: ticks, then: null };
        t.dash = null;
        t.path = null;
        t.pathGoal = null;
        break;
      }
      case 'status': {
        const t = ctx.target ?? caster(state, ctx);
        const def = state.content.statuses[e.id];
        if (!t || !isUnit(t) || t.hp <= 0 || !def) break;
        // Mid-roll: it is not stunned, held or set alight (help from friends still lands).
        if ((t.guardUntil ?? 0) > state.tick && (def.stun || def.root || def.dot)) break;
        const key = `status:${e.id}`;
        // A sturdy creature is stunned for less; too short to notice does nothing.
        const secs = n(e.duration) * (def.stun ? 1 - sturdy(state, t) : 1);
        if (def.stun && secs < STURDY_MIN.seconds && sturdy(state, t) > 0) break;
        t.buffs = t.buffs.filter((b) => b.skill !== key);
        t.buffs.push({
          skill: key,
          until: state.tick + secsToTicks(secs),
          p: {
            ...(def.speedMult !== undefined ? { speedMult: def.speedMult } : {}),
            ...(def.damageMult !== undefined ? { damageMult: def.damageMult } : {}),
            ...(def.damageTakenMult !== undefined ? { damageTakenMult: def.damageTakenMult } : {}),
            ...(def.stun ? { stun: 1 } : {}),
            ...(def.root ? { root: 1 } : {}),
            ...(def.dot ? { dot: def.dot } : {}),
          },
          ...(def.dot ? { by: ctx.casterId } : {}),
        });
        t.buffs.sort((a, b) => (a.skill < b.skill ? -1 : a.skill > b.skill ? 1 : 0));
        if (def.stun || def.root) {
          t.path = null;
          t.pathGoal = null;
        }
        if (def.stun) interrupt(state, t);
        break;
      }
      case 'dash': {
        const c = caster(state, ctx);
        if (!c) break;
        const speed = Math.max(0.1, n(e.speed, 12));
        const ticks = Math.max(1, Math.round((n(e.distance) / speed) * TICK_RATE));
        const then = e.onEnd?.length
          ? { id: 0, kind: 'then' as const, owner: ctx.owner, casterId: ctx.casterId, skill: ctx.skill, at: 0, x: 0, y: 0, dx: ctx.dx, dy: ctx.dy, px: ctx.px, py: ctx.py, range: ctx.range, born: state.tick, effects: e.onEnd }
          : null;
        // (Exactly the distance asked for, in whole ticks: what the screen marks as its path is where it ends.)
        const per = n(e.distance) / ticks;
        c.push = { vx: ctx.dx * per, vy: ctx.dy * per, left: ticks, then };
        c.dash = null;
        c.path = null;
        c.pathGoal = null;
        break;
      }
    }
  }
}

/** Everything of the chosen side inside the shape gets onHit. */
function area(state: GameState, ctx: EffectCtx, e: Extract<Effect, { do: 'area' }>): void {
  const c = e.at === 'caster' ? caster(state, ctx) : undefined;
  const ox = c ? c.x : ctx.x;
  const oy = c ? c.y : ctx.y;
  const R = n(e.radius);
  const who = e.who ?? 'enemies';
  const structures = n(e.structures, 1);
  const cosHalf = e.shape === 'cone' ? cosDeg(n(e.angle, 60) / 2) : 0;
  const halfW = e.shape === 'line' ? n(e.width, 1) / 2 : 0;
  const inShape = (x: number, y: number, r: number): boolean => {
    const vx = x - ox;
    const vy = y - oy;
    const d = Math.sqrt(vx * vx + vy * vy);
    if (e.shape === 'circle') return d <= R + r;
    const along = vx * ctx.dx + vy * ctx.dy;
    if (e.shape === 'line') {
      const across = vx * ctx.dy - vy * ctx.dx;
      return along >= -r && along <= R + r && (across < 0 ? -across : across) <= halfW + r;
    }
    // cone: inside the length, and within the half angle (a body touching the origin counts)
    if (d <= r) return true;
    return d <= R + r && along >= d * cosHalf - r;
  };
  state.events.push({
    shooterId: ctx.casterId, targetId: 0, x1: ox, y1: oy, x2: ox + ctx.dx * R, y2: oy + ctx.dy * R, melee: false,
    fx: 'area', skill: ctx.skill, shape: e.shape, r: R,
    ...(e.shape === 'cone' ? { angle: n(e.angle, 60) } : {}), ...(e.shape === 'line' ? { width: halfW * 2 } : {}),
  });
  const side = (owner: PlayerId) => (who === 'all' ? true : who === 'allies' ? allied(state, owner, ctx.owner) : hostile(state, owner, ctx.owner));
  // A blast fired from the caster (a shotgun's cone) goes over the caster's own low cover.
  const lean = e.at === 'caster';
  const hitUnits = state.units.filter((u) => u.hp > 0 && side(u.owner) && inShape(u.x, u.y, unitDef(state, u.type).radius) && (!e.blocked || clearShot(state, ox, oy, u.x, u.y, undefined, lean)));
  const hitBuildings = structures > 0 && who !== 'allies'
    ? state.buildings.filter((b) => b.hp > 0 && hostile(state, b.owner, ctx.owner) && rectInShape(b, inShape))
    : [];
  const hitProps = structures > 0 ? state.props.filter((p) => p.hp > 0 && rectInShape(p, inShape)) : [];
  const base: EffectCtx = { ...ctx, x: ox, y: oy, structures };
  for (const t of [...hitUnits, ...hitBuildings, ...hitProps]) runEffects(state, { ...base, target: t }, e.onHit);
}

/** A rectangle is in the shape if its closest point to the shape's origin is (good enough for blasts and cones). */
function rectInShape(b: { tx: number; ty: number; w: number; h: number }, inShape: (x: number, y: number, r: number) => boolean): boolean {
  // Test the centre with the half-diagonal as radius, then the four corners.
  const cx = b.tx + b.w / 2;
  const cy = b.ty + b.h / 2;
  if (inShape(cx, cy, 0)) return true;
  return inShape(b.tx, b.ty, 0) || inShape(b.tx + b.w, b.ty, 0) || inShape(b.tx, b.ty + b.h, 0) || inShape(b.tx + b.w, b.ty + b.h, 0);
}

// ---------- per tick ----------

/** Shots fly, pending effects go off, pushed units move. Called once per tick before units act. */
export function updateEffects(state: GameState): void {
  // Pending, in id order; effects they start wait for the next tick.
  const due = state.pending.filter((p) => p.at <= state.tick);
  if (due.length) {
    state.pending = state.pending.filter((p) => p.at > state.tick);
    for (const p of due) {
      const ctx: EffectCtx = { owner: p.owner, casterId: p.casterId, skill: p.skill, x: p.x, y: p.y, dx: p.dx, dy: p.dy, px: p.px, py: p.py, range: p.range };
      if (p.kind === 'cast') {
        // Wind-up over: the caster must still be standing and able to act.
        const c = caster(state, ctx);
        if (!c || stunned(c)) continue;
        runEffects(state, { ...ctx, x: c.x, y: c.y }, p.effects);
      } else runEffects(state, ctx, p.effects);
    }
  }

  const done: EntityId[] = [];
  for (const m of state.missiles) {
    const step = Math.min(m.step, m.left);
    const bx = m.x + m.dx * step;
    const by = m.y + m.dy * step;
    // The nearest things along this tick's flight: enemies, buildings, obstacles, rock. Things
    // reached at exactly the same moment are all hit (no side or id goes first).
    type Hit = { t: number; kind: 'unit' | 'building' | 'prop' | 'wall'; e?: Unit | Building | Prop };
    const found: Hit[] = [];
    const consider = (t: number | null, kind: Hit['kind'], e?: Unit | Building | Prop) => {
      if (t !== null) found.push({ t, kind, e });
    };
    for (const u of state.units)
      if (u.hp > 0 && !u.burrowed && hostile(state, u.owner, m.owner) && !m.hit.includes(u.id)) consider(enterCircle(m.x, m.y, bx, by, u.x, u.y, unitDef(state, u.type).radius + m.width), 'unit', u);
    for (const b of state.buildings)
      if (b.hp > 0 && hostile(state, b.owner, m.owner)) consider(enterBox(m.x, m.y, bx, by, b.tx - m.width, b.ty - m.width, b.tx + b.w + m.width, b.ty + b.h + m.width), 'building', b);
    const from = m.ox !== undefined ? { x: m.ox, y: m.oy! } : undefined;
    for (const p of state.props) if (p.hp > 0 && !leansOver(state, p, from)) consider(enterBox(m.x, m.y, bx, by, p.tx, p.ty, p.tx + p.w, p.ty + p.h), 'prop', p);
    const wall = shotBlockedAt(state, m.x, m.y, bx, by, from);
    // An obstacle's own tiles count as the obstacle, not as a wall.
    if (wall !== null) {
      const wx = m.x + (bx - m.x) * wall;
      const wy = m.y + (by - m.y) * wall;
      const tx = Math.floor(wx + m.dx * 1e-6);
      const ty = Math.floor(wy + m.dy * 1e-6);
      const i = ty * state.map.width + tx;
      if (!(tx >= 0 && ty >= 0 && tx < state.map.width && ty < state.map.height && state.map.terrain[i] === 0)) consider(wall, 'wall');
    }
    if (!found.length) {
      m.x = bx;
      m.y = by;
      m.left -= step;
      if (m.left <= 1e-6) {
        done.push(m.id);
        runEffects(state, missileCtx(m), m.onEnd);
      }
      continue;
    }
    let first = found[0]!.t;
    for (const f of found) if (f.t < first) first = f.t;
    const now = found.filter((f) => f.t <= first + 1e-9);
    const hx = m.x + (bx - m.x) * first;
    const hy = m.y + (by - m.y) * first;
    for (const h of now) {
      state.events.push({ shooterId: m.casterId, targetId: h.e?.id ?? 0, x1: m.x, y1: m.y, x2: hx, y2: hy, melee: false, fx: 'impact', skill: m.skill });
      if (h.e) runEffects(state, { ...missileCtx(m), x: hx, y: hy, target: h.e, structures: 1 }, m.onHit);
    }
    if (m.pierce && now.every((h) => h.kind === 'unit')) {
      for (const h of now) m.hit.push(h.e!.id);
      // Carry on from the hit point next tick.
      m.left -= step * first;
      m.x = hx;
      m.y = hy;
      continue;
    }
    done.push(m.id);
    runEffects(state, { ...missileCtx(m), x: hx, y: hy }, m.onEnd);
  }
  if (done.length) state.missiles = state.missiles.filter((m) => !done.includes(m.id));
}

function missileCtx(m: Missile): EffectCtx {
  return { owner: m.owner, casterId: m.casterId, skill: m.skill, x: m.x, y: m.y, dx: m.dx, dy: m.dy, px: m.x, py: m.y, range: m.left };
}

/** Under these, what is left of a stun or a knockback on a sturdy creature does nothing. */
const STURDY_MIN = { seconds: 0.2, tiles: 0.16 };

/** How sturdy this unit is, 0..1 (its `creature.sturdy`; heroes and ordinary units 0). */
function sturdy(state: GameState, u: Unit): number {
  return state.content.units[u.type]?.creature?.sturdy ?? 0;
}

export function stunned(u: Unit): boolean {
  return u.buffs.some((b) => b.p.stun);
}

export function rooted(u: Unit): boolean {
  return !!u.downed || u.buffs.some((b) => b.p.root || b.p.stun);
}

/**
 * One tick of a unit being pushed (knockback, or its own dash). Returns true while
 * it lasts: the unit does nothing else. Walls stop it.
 */
export function pushStep(state: GameState, u: Unit): boolean {
  const p = u.push;
  if (!p) return false;
  const r = unitDef(state, u.type).radius * 0.9;
  const nx = u.x + p.vx;
  const ny = u.y + p.vy;
  let moved = false;
  if (canOccupy(state, u.x, u.y, nx, ny, r)) {
    u.x = Math.max(0.01, Math.min(state.map.width - 0.01, nx));
    u.y = Math.max(0.01, Math.min(state.map.height - 0.01, ny));
    moved = true;
  } else if (canOccupy(state, u.x, u.y, nx, u.y, r)) {
    u.x = nx;
    moved = true;
  } else if (canOccupy(state, u.x, u.y, u.x, ny, r)) {
    u.y = ny;
    moved = true;
  }
  p.left--;
  if (!moved || p.left <= 0) {
    u.push = null;
    if (p.then) runEffects(state, { owner: p.then.owner, casterId: p.then.casterId, skill: p.then.skill, x: u.x, y: u.y, dx: p.then.dx, dy: p.then.dy, px: p.then.px, py: p.then.py, range: p.then.range }, p.then.effects);
    return moved;
  }
  return true;
}

/** Obstacles that fell this tick: free their tiles; one that goes off when broken (gas) goes off. */
export function clearProps(state: GameState): void {
  if (!state.props.some((p) => p.hp <= 0)) return;
  const fell = state.props.filter((p) => p.hp <= 0);
  for (const p of state.props) {
    if (p.hp > 0) continue;
    for (let y = p.ty; y < p.ty + p.h; y++)
      for (let x = p.tx; x < p.tx + p.w; x++) {
        const i = y * state.map.width + x;
        if (state.occupancy[i] === p.id) state.occupancy[i] = 0;
      }
  }
  state.props = state.props.filter((p) => p.hp > 0);
  // After the tiles are free (its blast may break the next one: that goes off next tick).
  for (const p of fell) {
    const fx = state.content.props[p.type]?.onBreak;
    if (!fx?.length) continue;
    const x = p.tx + p.w / 2, y = p.ty + p.h / 2;
    runEffects(state, { owner: -1, casterId: 0, skill: `prop:${p.type}`, x, y, dx: 1, dy: 0, px: x, py: y, range: 0 }, fx);
  }
}

/** Place an obstacle (maps and scenarios). False if its tiles are not free. */
export function placeProp(state: GameState, type: string, tx: number, ty: number): Prop | null {
  const def = state.content.props[type];
  if (!def) return null;
  for (let y = ty; y < ty + def.h; y++) for (let x = tx; x < tx + def.w; x++) if (!tileWalkable(state, x, y)) return null;
  const p: Prop = { id: state.nextId++, type, tx, ty, w: def.w, h: def.h, hp: def.hp, maxHp: def.hp };
  for (let y = ty; y < ty + def.h; y++) for (let x = tx; x < tx + def.w; x++) state.occupancy[y * state.map.width + x] = p.id;
  state.props.push(p);
  return p;
}

/** How fast a hero carrying a mission's cargo walks (share of its speed). */
export const CARRY_PACE = 0.75;

/** Speed after statuses (used by steering). */
export function moveStep(state: GameState, u: Unit): number {
  // Carrying a mission's cargo: three quarters of the pace. Down: not at all.
  return rooted(u) || u.downed ? 0 : (unitStats(state, u).speed / TICK_RATE) * (u.carrying ? CARRY_PACE : 1);
}
