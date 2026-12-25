// A hero's attack target (v0.63, lane games): "attack that one" without holding a trigger.
// A `target` command locks the hero's main weapon onto an enemy unit or building: it fires at it
// each time it is ready while the target is in reach, walking or standing, until the target is
// gone, out of sight, or let go. In a lane game a hero a person plays also takes a lock by
// itself when it is hit while standing still (it fights what attacks it); that one drops as soon
// as it walks. The shots are the weapon's own (a skill like any other): they lead a moving
// target, and stop at whatever enemy is in the way.
import type { Effect } from '../content/types';
import { TICK_RATE } from './config';
import { getEntity, getUnit } from './entities';
import { stunned } from './effects';
import { buildingVisibleTo, unitVisibleTo } from './fog';
import { buildingCenter, edgeDistance } from './geometry';
import { heroSkills, skillNumbers, useSkill } from './heroes';
import { allied } from './teams';
import type { Building, EntityId, GameState, PlayerId, Unit, Vec } from './types';

/** Tiles past the weapon's reach at which a lock the hero took by itself is let go. */
const REFLEX_SLACK = 2;
/** Ticks: a hit this fresh makes a standing hero turn on whoever dealt it. */
const REFLEX_TICKS = 30;

/** The slot of a hero's main weapon: its first skill marked as a weapon that is aimed, not thrown. */
export function mainWeapon(state: GameState, pid: PlayerId): number {
  const h = state.players[pid]?.hero;
  if (!h) return -1;
  return heroSkills(state, h).findIndex((id) => { const s = state.content.skills[id]; return !!s?.weapon && s.target !== 'point'; });
}

function heroUnit(state: GameState, pid: PlayerId): Unit | undefined {
  const id = state.players[pid]?.hero?.unitId;
  return id != null ? getUnit(state, id) : undefined;
}

/** The `target` command: lock the hero onto an enemy it can see (null: let go). */
export function setLock(state: GameState, pid: PlayerId, targetId: EntityId | null): 'NO_HERO' | 'HERO_DEAD' | 'TARGET_INVALID' | null {
  if (!state.players[pid]?.hero) return 'NO_HERO';
  const u = heroUnit(state, pid);
  if (!u) return 'HERO_DEAD';
  if (targetId === null) { u.lock = undefined; return null; }
  const t = getEntity(state, targetId);
  if (!t || allied(state, t.owner, pid) || !seen(state, t, pid)) return 'TARGET_INVALID';
  const at = where(t);
  u.lock = { id: t.id, own: true, px: at.x, py: at.y };
  return null;
}

const isBuilding = (e: Unit | Building): e is Building => 'tx' in e;
const where = (e: Unit | Building): Vec => (isBuilding(e) ? buildingCenter(e) : { x: e.x, y: e.y });
const seen = (state: GameState, e: Unit | Building, pid: PlayerId): boolean => (isBuilding(e) ? buildingVisibleTo(state, e, pid) : unitVisibleTo(state, e, pid) && !e.burrowed);

/** How fast the weapon's shot flies (tiles a second), from its first projectile; 0: it does not fly. */
function shotSpeed(effects: Effect[] | undefined, p: Record<string, number | undefined>): number {
  const e = (effects ?? []).find((x) => x.do === 'projectile');
  if (!e || e.do !== 'projectile') return 0;
  return typeof e.speed === 'number' ? e.speed : p[e.speed.slice(1)] ?? 0;
}

/** Each tick: heroes with a lock fire at it when they can; in a lane game, a person's hero standing still takes one when hit. */
export function updateLocks(state: GameState): void {
  for (const p of state.players) {
    const u = heroUnit(state, p.id);
    if (!u) continue;
    if (state.lanes?.humans.includes(p.id)) reflex(state, u);
    if (u.lock) fire(state, p.id, u);
  }
}

/** Standing still and just hit by something it sees: that becomes its target (until it walks). */
function reflex(state: GameState, u: Unit): void {
  const walking = u.order.type === 'steer' ? u.order.dx !== 0 || u.order.dy !== 0 : u.order.type !== 'idle';
  if (walking) { if (u.lock && !u.lock.own) u.lock = undefined; return; }
  const hb = u.hurtBy;
  if (u.lock || !hb || hb.id === undefined || state.tick - hb.tick > REFLEX_TICKS) return;
  const a = getUnit(state, hb.id);
  if (a && !allied(state, a.owner, u.owner) && seen(state, a, u.owner)) u.lock = { id: a.id, own: false, px: a.x, py: a.y };
}

function fire(state: GameState, pid: PlayerId, u: Unit): void {
  const lock = u.lock!;
  const t = getEntity(state, lock.id);
  if (!t || !seen(state, t, pid)) { u.lock = undefined; return; }
  const at = where(t);
  const vx = at.x - lock.px, vy = at.y - lock.py;
  lock.px = at.x;
  lock.py = at.y;
  const slot = mainWeapon(state, pid);
  const h = state.players[pid]!.hero!;
  if (slot < 0) return;
  const n = skillNumbers(state, h, heroSkills(state, h)[slot]!);
  const d = edgeDistance(u, t);
  if (d > n.range) { if (!lock.own && d > n.range + REFLEX_SLACK) u.lock = undefined; return; }
  if (u.downed || u.carrying || u.push || stunned(u) || state.tick < u.busyUntil || state.tick < (h.readyAt[slot] ?? 0)) return;
  // Lead a moving target by the shot's flight time (a building, or a shot that does not fly: none).
  const speed = shotSpeed(state.content.skills[heroSkills(state, h)[slot]!]?.effects, n as unknown as Record<string, number | undefined>);
  const lead = speed > 0 && !isBuilding(t) ? ((d + u.radius) / speed) * TICK_RATE : 0;
  useSkill(state, pid, slot, { x: at.x + vx * lead, y: at.y + vy * lead });
}
