import {
  unitDef,
  buildingDef,
  observe,
  type GameState,
  type ObsDetachment,
  type Observation,
  type PlayerId,
} from '../sim/index';

/** DEBUG ONLY: every side's detachments, shown in the reveal-all view. */
export type DebugObservation = Observation & { debugDetachments?: (ObsDetachment & { owner: PlayerId })[] };

/**
 * DEBUG ONLY: an observation that also shows everything hidden by fog.
 * Reads raw state; never used for normal play. The server only serves it
 * when started with --debug.
 */
export function debugRevealObservation(state: GameState, pid: PlayerId): DebugObservation {
  const o: DebugObservation = observe(state, pid);
  o.vision = new Uint8Array(o.vision.length).fill(2);
  const known = new Set(o.units.map((u) => u.id));
  for (const u of state.units)
    if (u.hp > 0 && !known.has(u.id))
      o.units.push({ id: u.id, type: u.type, owner: u.owner, x: u.x, y: u.y, hp: u.hp, maxHp: unitDef(state, u.type).hp, fx: u.fx, fy: u.fy, stance: u.stance, detachment: u.detachment });
  o.buildings = o.buildings.filter((b) => b.visible);
  const kb = new Set(o.buildings.map((b) => b.id));
  for (const b of state.buildings)
    if (b.hp > 0 && !kb.has(b.id))
      o.buildings.push({
        id: b.id, type: b.type, owner: b.owner, tx: b.tx, ty: b.ty, w: b.w, h: b.h,
        maxHp: buildingDef(state, b.type).hp, visible: true, hp: b.hp, complete: b.complete,
        buildProgress: buildingDef(state, b.type).buildTime ? b.built / buildingDef(state, b.type).buildTime : 1,
        ...(b.pointId !== null ? { pointId: b.pointId } : {}),
      });
  o.debugDetachments = state.detachments.map((d) => ({
    id: d.id,
    owner: d.owner,
    name: d.name,
    mission: d.mission,
    share: d.share,
    unitIds: state.units.filter((u) => u.hp > 0 && u.detachment === d.id).map((u) => u.id),
  }));
  return o;
}
