// Supplies on the ground in a squad mission (v0.55.1): an obstacle with a `drop` (a hive) leaves
// one where it breaks; the first hero to walk over it takes it — an extra upgrade to choose
// (with squad growth) and some of its hp back.
import { maxHp } from './heroes';
import { owe } from './growth';
import { heroDef } from './defs';
import { randomInt } from './rng';
import type { GameState, Prop, Unit } from './types';

/** How close a hero walks to take one (tiles). */
const REACH = 1.2;

/** Supplies the level lays out from the start (layout mark: a prop type whose `drop` says what they give). */
export function layPickups(state: GameState, kind: string, at: { x: number; y: number }[]): void {
  const m = state.mission;
  if (!m || !state.content.props[kind]?.drop) return;
  for (const p of at) (m.pickups ??= []).push({ id: state.nextId++, kind, x: p.x, y: p.y });
}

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
    // With a person leading and `leaderFirst`, weapons on the ground are the people's: teammates walk past them.
    const forPeople = !!m.leaderFirst && m.humans.length > 0 && !!state.content.props[k.kind]?.drop?.weapons?.length;
    // Something that only heals stays on the ground for whoever needs it: nobody unhurt uses it up by walking past.
    const d = state.content.props[k.kind]?.drop;
    const healOnly = !!d?.heal && !d.upgrade && !d.weapons?.length;
    // A crate of weapons is left alone by a hero keeping something to use later (it would be thrown away for it).
    const keeps = (h: Unit) => { const sp = state.players[h.owner]?.hero?.special; return !!d?.weapons?.length && !!sp && sp.shots > 0 && !!state.content.skills[sp.skill]?.item; };
    const u = heroes.find((h) => (h.x - k.x) * (h.x - k.x) + (h.y - k.y) * (h.y - k.y) <= REACH * REACH && !(forPeople && !m.humans.includes(h.owner)) && !(healOnly && h.hp >= maxHp(state, h)) && !keeps(h));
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
  // A special weapon (one of the list, by the game's dice): it takes the slot after the hero's own.
  if (h && d.weapons?.length) {
    const w = d.weapons[randomInt(state, d.weapons.length)]!;
    h.special = { skill: w.skill, shots: w.shots };
    h.readyAt[heroDef(state, h.id).skills.length] = state.tick;
  }
}
