import type { GameState } from './types';

/**
 * FNV-1a hash over the whole simulation state. Two runs with the same seed
 * and the same commands must produce the same hash at every tick.
 */
export function hashState(state: GameState): string {
  let h = 0x811c9dc5;
  const buf = new DataView(new ArrayBuffer(8));
  const num = (n: number): void => {
    buf.setFloat64(0, n);
    for (let i = 0; i < 8; i++) {
      h ^= buf.getUint8(i);
      h = Math.imul(h, 0x01000193);
    }
  };
  const str = (s: string): void => {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  };
  num(state.tick);
  num(state.rngState);
  num(state.nextId);
  for (const p of state.players) {
    num(p.id);
    num(p.resources);
    num(p.alive ? 1 : 0);
    if (p.team !== p.id) num(1000 + p.team); // (only squads: head-to-head hashes stay as they were)
    if (p.faction !== state.content.factionIds[0]) str(p.faction);
    if (p.larvae !== undefined) { num(p.larvae); num(p.larvaProgress ?? 0); }
    const h = p.hero;
    if (h) {
      str(h.id);
      num(h.level);
      num(h.xp);
      str(h.talents.join(','));
      num(h.unitId ?? -1);
      num(h.respawnAt ?? -1);
      for (const r of h.readyAt) num(r);
      for (const a of h.ammo ?? []) num(a ?? -1);
      for (const r of h.reloadAt ?? []) num(r ?? -1);
      if (h.special) { str(h.special.skill); num(h.special.shots); }
      if (h.rollAt) num(h.rollAt);
    }
  }
  for (const u of state.units) {
    num(u.id);
    str(u.type);
    num(u.owner);
    if (u.downed) { num(u.downed.until); num(u.downed.progress); }
    if (u.guardUntil) num(u.guardUntil);
    if (u.lane !== undefined) { num(u.lane); num(u.laneAt ?? -1); num(u.laneOff ?? 0); }
    if (u.lock) { num(u.lock.id); num(u.lock.own ? 1 : 0); }
    num(u.x);
    num(u.y);
    num(u.hp);
    str(u.order.type);
    num(u.targetId ?? -1);
    num(u.cooldown);
    num(u.stuckTicks);
    str(u.stance);
    num(u.detachment ?? -1);
    num(u.lastCombat);
    for (const b of u.buffs) {
      str(b.skill);
      num(b.until);
      num(b.by ?? -1);
    }
    if (u.dash) {
      num(u.dash.targetId);
      num(u.dash.until);
    }
    if (u.push) {
      num(u.push.vx);
      num(u.push.vy);
      num(u.push.left);
    }
    num(u.busyUntil);
    num(u.fx);
    num(u.fy);
  }
  for (const m of state.missiles) {
    num(m.id);
    num(m.x);
    num(m.y);
    num(m.left);
  }
  for (const p of state.pending) {
    num(p.id);
    num(p.at);
    num(p.x);
    num(p.y);
  }
  for (const p of state.props) {
    num(p.id);
    num(p.hp);
  }
  for (const s of state.strikes) {
    num(s.id);
    num(s.x);
    num(s.y);
    num(s.at);
  }
  for (const b of state.buildings) {
    num(b.id);
    str(b.type);
    num(b.owner);
    num(b.tx);
    num(b.ty);
    num(b.hp);
    num(b.built);
    num(b.produceProgress);
    str(b.queue.join(','));
    for (const e of b.eggs ?? []) num(e);
    num(b.pointId ?? -1);
    num(b.cooldown);
    num(b.targetId ?? -1);
  }
  for (const cp of state.points) {
    num(cp.owner ?? -1);
    num(cp.progressOwner ?? -1);
    num(cp.progress);
  }
  for (const d of state.detachments) {
    num(d.id);
    num(d.owner);
    str(d.name);
    str(d.mission);
    num(d.share);
  }
  // A squad mission's tally (v0.60); head-to-head hashes stay as they were.
  if (state.mission) for (const k of state.mission.tally.kills) num(k);
  // A lane game's clock and tally (v0.63).
  if (state.lanes) { num(state.lanes.nextWave); num(state.lanes.wave); for (const k of [...state.lanes.tally.troops, ...state.lanes.tally.heroes, ...state.lanes.tally.structures]) num(k); }
  num(state.winner ?? -1);
  return (h >>> 0).toString(16).padStart(8, '0');
}
