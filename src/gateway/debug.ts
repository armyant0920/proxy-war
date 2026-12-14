import { BUILDINGS, UNITS, observe, type GameState, type Observation, type PlayerId } from '../sim/index';

/**
 * DEBUG ONLY: an observation that also shows everything hidden by fog.
 * Reads raw state; never used for normal play. The server only serves it
 * when started with --debug.
 */
export function debugRevealObservation(state: GameState, pid: PlayerId): Observation {
  const o = observe(state, pid);
  o.vision = new Uint8Array(o.vision.length).fill(2);
  const known = new Set(o.units.map((u) => u.id));
  for (const u of state.units)
    if (u.hp > 0 && !known.has(u.id))
      o.units.push({ id: u.id, type: u.type, owner: u.owner, x: u.x, y: u.y, hp: u.hp, maxHp: UNITS[u.type].hp });
  o.buildings = o.buildings.filter((b) => b.visible);
  const kb = new Set(o.buildings.map((b) => b.id));
  for (const b of state.buildings)
    if (b.hp > 0 && !kb.has(b.id))
      o.buildings.push({
        id: b.id, type: b.type, owner: b.owner, tx: b.tx, ty: b.ty, w: b.w, h: b.h,
        maxHp: BUILDINGS[b.type].hp, visible: true, hp: b.hp, complete: b.complete,
        buildProgress: BUILDINGS[b.type].buildTime ? b.built / BUILDINGS[b.type].buildTime : 1,
      });
  return o;
}
