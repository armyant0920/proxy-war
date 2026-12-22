// Supplies on the ground in a squad mission (v0.55.1): an obstacle with a `drop` (a hive) leaves
// one where it breaks; the first hero to walk over it takes it — an extra upgrade to choose
// (with squad growth) and some of its hp back.
import { maxHp } from './heroes';
import { owe } from './growth';
import type { GameState, Prop, Unit } from './types';

/** How close a hero walks to take one (tiles). */
const REACH = 1.2;

/** An obstacle that broke this tick leaves its supplies where it stood. */
export function dropFrom(state: GameState, p: Prop): void {
  const m = state.mission;
  const d = state.content.props[p.type]?.drop;
  if (!m || !d) return;
  (m.pickups ??= []).push({ id: state.nextId++, kind: p.type, x: p.tx + p.w / 2, y: p.ty + p.h / 2 });
}

/** Heroes walking over supplies take them. */
export function updatePickups(state: GameState, heroes: Unit[]): void {
  const m = state.mission;
  if (!m?.pickups?.length) return;
  m.pickups = m.pickups.filter((k) => {
    const u = heroes.find((h) => (h.x - k.x) * (h.x - k.x) + (h.y - k.y) * (h.y - k.y) <= REACH * REACH);
    if (!u) return true;
    take(state, u, k.kind);
    m.taken = { by: u.owner, kind: k.kind, tick: state.tick };
    return false;
  });
}

function take(state: GameState, u: Unit, kind: string): void {
  const d = state.content.props[kind]!.drop!;
  if (d.heal) u.hp = Math.min(maxHp(state, u), u.hp + maxHp(state, u) * d.heal);
  const h = state.players[u.owner]?.hero;
  if (h && d.upgrade && state.mission?.growth) for (let i = 0; i < d.upgrade; i++) owe(state, h);
}
