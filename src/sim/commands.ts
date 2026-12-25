import { unitDef, buildingDef, heroDef, hasDef, factionOf, isMain } from './defs';
import { DETACHMENT, MODES, STANCES, TACTICS, type HeroId, type BuildingType, type Stance, type UnitType } from './config';
import { buildingCenter, dist } from './geometry';
import { createBuilding, footprintFree, getBuilding, getEntity, populationOf } from './entities';
import { buildingVisibleTo, unitVisibleTo, UNEXPLORED } from './fog';
import { larvaCost, zoneBuildings } from './economy';
import { chooseTalent, pendingTalents, pickHero, reloadSkill, useSkill } from './heroes';
import { nearestWalkable } from './map';
import { resetMotion } from './units';
import type { EntityId, GameState, PlayerId, Unit } from './types';
import { allied } from './teams';
import { beginMission, startInteract } from './mission';
import { chooseUpgrade } from './growth';
import { roll } from './roll';
import { setLock } from './lock';

/**
 * Every way of controlling the game. Human UI, scripted bots and AI agents
 * all send these; nothing else can change the state.
 */
export type CommandBody =
  | { type: 'move'; unitIds: EntityId[]; x: number; y: number }
  | { type: 'attackMove'; unitIds: EntityId[]; x: number; y: number }
  | { type: 'attack'; unitIds: EntityId[]; targetId: EntityId }
  | { type: 'stop'; unitIds: EntityId[] }
  /** Direct control (ARPG style): walk this way until told otherwise; (0, 0) stands still. Shoots what is in range, never chases. */
  /** `pace` (v0.63): a share of its speed, over 0 up to 1 (a stick pushed part of the way; a screen that draws its own hero ahead uses it to land the game exactly where it drew). */
  | { type: 'steer'; unitIds: EntityId[]; dx: number; dy: number; ax?: number; ay?: number; autoFire?: boolean; pace?: number }
  /** Squad mission: your hero goes to a mission spot and works it (see Mission). Moving or new orders stop it. */
  | { type: 'interact'; objectiveId: EntityId }
  /** Squad missions: start the mission's clock (waves, the hunter) when the level waits for orders. */
  | { type: 'startMission' }
  /** Shoot an obstacle down (a nest, a gas canister): units go within reach, their weapons do the rest. */
  | { type: 'breakProp'; unitIds: EntityId[]; propId: EntityId }
  | { type: 'capture'; unitIds: EntityId[]; pointId: EntityId }
  /** Hold a post (a spot, or a capture point): fight what comes near, chase no further, return. */
  | { type: 'guard'; unitIds: EntityId[]; x?: number; y?: number; pointId?: EntityId }
  | { type: 'produce'; buildingId: EntityId; unitType: UnitType }
  | { type: 'cancelProduce'; buildingId: EntityId }
  | { type: 'build'; buildingType: BuildingType; tx: number; ty: number }
  | { type: 'setRally'; buildingId: EntityId; x: number; y: number }
  | { type: 'setStance'; unitIds: EntityId[]; stance: Stance }
  /** Heroes: pick one (once; the hero appears at the HQ), cast a skill slot, take a talent option (0 or 1; a squad mission's upgrades 0, 1 or 2). */
  | { type: 'pickHero'; hero: HeroId }
  | { type: 'useSkill'; slot: number; x?: number; y?: number; targetId?: EntityId }
  | { type: 'chooseTalent'; option: number }
  /** Reload a hero skill with a magazine (v0.58). */
  | { type: 'reload'; slot: number }
  /** A dodge roll the way given (zero: the way the hero faces); v0.59. */
  | { type: 'roll'; dx: number; dy: number }
  /** Your hero's attack target (v0.63): its main weapon keeps firing at this enemy unit or building while it is in reach; null lets go. */
  | { type: 'target'; targetId: EntityId | null }
  /** Lead only: hand units to a new detachment with a mission and a share (%) of the side's order budget. */
  | { type: 'createDetachment'; name: string; unitIds: EntityId[]; share: number; mission?: string }
  | { type: 'updateDetachment'; detachmentId: EntityId; name?: string; mission?: string; share?: number }
  /** Move units into a detachment, or back to the lead (detachmentId null). */
  | { type: 'assignUnits'; unitIds: EntityId[]; detachmentId: EntityId | null }
  | { type: 'disbandDetachment'; detachmentId: EntityId };

/**
 * A command may carry a short reason. The simulation ignores it; the gateway
 * records it in the side's decision log (never shown to the opponent).
 */
export type Command = CommandBody & { note?: string };

export type RejectReason =
  | 'GAME_OVER'
  | 'CARRYING'
  | 'BAD_ARGS'
  | 'NO_UNITS'
  | 'TARGET_INVALID'
  | 'NOT_YOUR_BUILDING'
  | 'BUILDING_NOT_READY'
  | 'CANNOT_PRODUCE'
  | 'QUEUE_FULL'
  | 'NO_LARVAE'
  | 'NOT_ENOUGH_RESOURCES'
  | 'POP_CAP'
  | 'QUEUE_EMPTY'
  | 'NOT_BUILDABLE'
  | 'BLOCKED'
  | 'UNEXPLORED'
  | 'OUT_OF_RANGE'
  | 'ALREADY_OWNED'
  | 'BAD_STANCE'
  | 'BAD_NAME'
  | 'NAME_TAKEN'
  | 'TOO_MANY_DETACHMENTS'
  | 'SHARE_EXCEEDED'
  | 'NO_DETACHMENT'
  | 'COLLECTOR_EXISTS'
  | 'BAD_HERO'
  | 'ALREADY_PICKED'
  | 'NO_HERO'
  | 'HERO_DEAD'
  | 'SKILL_LOCKED'
  | 'ON_COOLDOWN'
  | 'STUNNED'
  | 'BUSY'
  | 'NO_TALENT_PENDING'
  | 'FORTIFIED'
  /** interact: no mission, no such mission spot, or it is not the time for it. */
  | 'NO_MISSION'
  | 'NOT_NOW';

export type CommandResult = { ok: true } | { ok: false; reason: RejectReason };

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const reject = (reason: RejectReason): CommandResult => ({ ok: false, reason });

function ownUnits(state: GameState, pid: PlayerId, ids: unknown): Unit[] {
  if (!Array.isArray(ids)) return [];
  const set = new Set(ids);
  return state.units.filter((u) => u.hp > 0 && u.owner === pid && set.has(u.id));
}

function clampX(state: GameState, x: number): number {
  return Math.max(0.5, Math.min(state.map.width - 0.5, x));
}
function clampY(state: GameState, y: number): number {
  return Math.max(0.5, Math.min(state.map.height - 0.5, y));
}

/**
 * Spread a group around a target so units do not fight over one spot. The
 * grid is laid out as seen from the player's own side (rotated for the second
 * player), so mirrored orders give mirrored spots.
 */
function formation(
  state: GameState,
  pid: PlayerId,
  units: Unit[],
  x: number,
  y: number,
  maxRadius = Infinity,
): { x: number; y: number }[] {
  const n = units.length;
  const cols = Math.ceil(Math.sqrt(n));
  const spacing = pid === 1 ? -0.9 : 0.9;
  return units.map((_, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    let ox = (col - (cols - 1) / 2) * spacing;
    let oy = (row - (Math.ceil(n / cols) - 1) / 2) * spacing;
    const d = Math.sqrt(ox * ox + oy * oy);
    if (d > maxRadius && d > 0) {
      ox = (ox / d) * maxRadius;
      oy = (oy / d) * maxRadius;
    }
    const p = nearestWalkable(state, clampX(state, x + ox), clampY(state, y + oy));
    return p ?? { x, y };
  });
}


function cleanName(v: unknown): string {
  return typeof v === 'string' ? v.trim().slice(0, DETACHMENT.maxNameLength) : '';
}
function cleanMission(v: unknown): string {
  return typeof v === 'string' ? v.trim().slice(0, DETACHMENT.maxMissionLength) : '';
}
function validShare(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100;
}

/** Validate and apply one command for one player. */
export function applyCommand(state: GameState, pid: PlayerId, cmd: Command): CommandResult {
  if (state.over) return reject('GAME_OVER');
  if (!cmd || typeof cmd !== 'object') return reject('BAD_ARGS');
  const player = state.players[pid];
  if (!player || !player.alive) return reject('BAD_ARGS');

  switch (cmd.type) {
    case 'move':
    case 'attackMove': {
      if (!isNum(cmd.x) || !isNum(cmd.y)) return reject('BAD_ARGS');
      const units = ownUnits(state, pid, cmd.unitIds);
      if (!units.length) return reject('NO_UNITS');
      const spots = formation(state, pid, units, clampX(state, cmd.x), clampY(state, cmd.y));
      units.forEach((u, i) => {
        const s = spots[i]!;
        u.order = { type: cmd.type, x: s.x, y: s.y };
        u.targetId = null;
        resetMotion(u);
      });
      return { ok: true };
    }
    case 'steer': {
      if (!isNum(cmd.dx) || !isNum(cmd.dy)) return reject('BAD_ARGS');
      if ((cmd.ax !== undefined && !isNum(cmd.ax)) || (cmd.ay !== undefined && !isNum(cmd.ay))) return reject('BAD_ARGS');
      if (cmd.autoFire !== undefined && typeof cmd.autoFire !== 'boolean') return reject('BAD_ARGS');
      if (cmd.pace !== undefined && !(isNum(cmd.pace) && cmd.pace > 0 && cmd.pace <= 1)) return reject('BAD_ARGS');
      const al = cmd.ax !== undefined && cmd.ay !== undefined ? Math.sqrt(cmd.ax * cmd.ax + cmd.ay * cmd.ay) : 0;
      const units = ownUnits(state, pid, cmd.unitIds);
      if (!units.length) return reject('NO_UNITS');
      // Any length in, a unit vector (or nothing) out.
      const len = Math.sqrt(cmd.dx * cmd.dx + cmd.dy * cmd.dy);
      const dx = len > 1e-6 ? cmd.dx / len : 0;
      const dy = len > 1e-6 ? cmd.dy / len : 0;
      for (const u of units) {
        if (u.order.type !== 'steer') {
          u.targetId = null;
          resetMotion(u);
        }
        u.order = { type: 'steer', dx, dy, ...(al > 1e-6 ? { ax: cmd.ax! / al, ay: cmd.ay! / al } : {}), ...(cmd.autoFire === false ? { autoFire: false } : {}), ...(cmd.pace !== undefined && cmd.pace < 1 ? { pace: cmd.pace } : {}) };
        if (al > 1e-6) {
          u.fx = cmd.ax! / al;
          u.fy = cmd.ay! / al;
        }
      }
      return { ok: true };
    }
    case 'attack': {
      const units = ownUnits(state, pid, cmd.unitIds);
      if (!units.length) return reject('NO_UNITS');
      const target = isNum(cmd.targetId) ? getEntity(state, cmd.targetId) : undefined;
      if (!target || allied(state, target.owner, pid)) return reject('TARGET_INVALID');
      const visible = 'tx' in target ? buildingVisibleTo(state, target, pid) : unitVisibleTo(state, target, pid);
      if (!visible) return reject('TARGET_INVALID');
      for (const u of units) {
        u.order = { type: 'attack', targetId: target.id };
        u.targetId = target.id;
        resetMotion(u);
      }
      return { ok: true };
    }
    case 'capture': {
      const units = ownUnits(state, pid, cmd.unitIds);
      if (!units.length) return reject('NO_UNITS');
      const cp = state.points.find((p) => p.id === cmd.pointId);
      if (!cp) return reject('TARGET_INVALID');
      if (cp.owner === pid && cp.progressOwner === pid && cp.progress >= state.content.capture.max) return reject('ALREADY_OWNED');
      // Every enemy building in the zone must be destroyed first (the point then turns neutral).
      if (cp.owner !== null && cp.owner !== pid && zoneBuildings(state, cp.id, cp.owner).length) return reject('FORTIFIED');
      const spots = formation(state, pid, units, cp.x, cp.y, state.content.capture.radius - 0.6);
      units.forEach((u, i) => {
        const s = spots[i]!;
        u.order = { type: 'capture', pointId: cp.id, x: s.x, y: s.y };
        u.targetId = null;
        resetMotion(u);
      });
      return { ok: true };
    }
    case 'guard': {
      const units = ownUnits(state, pid, cmd.unitIds);
      if (!units.length) return reject('NO_UNITS');
      let x: number;
      let y: number;
      let radius = TACTICS.guardRadius;
      let spread = Infinity;
      if (cmd.pointId !== undefined) {
        const cp = state.points.find((p) => p.id === cmd.pointId);
        if (!cp) return reject('TARGET_INVALID');
        x = cp.x;
        y = cp.y;
        radius = Math.max(radius, state.content.capture.radius + 2);
        spread = state.content.capture.radius - 0.6;
      } else {
        if (!isNum(cmd.x) || !isNum(cmd.y)) return reject('BAD_ARGS');
        x = clampX(state, cmd.x);
        y = clampY(state, cmd.y);
      }
      const spots = formation(state, pid, units, x, y, spread);
      units.forEach((u, i) => {
        const s = spots[i]!;
        u.order = { type: 'guard', x: s.x, y: s.y, radius };
        u.targetId = null;
        resetMotion(u);
      });
      return { ok: true };
    }
    case 'stop': {
      const units = ownUnits(state, pid, cmd.unitIds);
      if (!units.length) return reject('NO_UNITS');
      for (const u of units) {
        u.order = { type: 'idle' };
        u.targetId = null;
        resetMotion(u);
      }
      return { ok: true };
    }
    case 'produce': {
      const b = isNum(cmd.buildingId) ? getBuilding(state, cmd.buildingId) : undefined;
      if (!b || b.owner !== pid) return reject('NOT_YOUR_BUILDING');
      if (!b.complete) return reject('BUILDING_NOT_READY');
      if (!(hasDef(state.content.units, cmd.unitType)) || !buildingDef(state, b.type).produces.includes(cmd.unitType)) return reject('CANNOT_PRODUCE');
      // A hatching building takes larvae instead of a place in a queue (as many eggs as there are larvae).
      const hatches = !!buildingDef(state, b.type).hatch;
      if (!hatches && b.queue.length >= state.content.economy.maxQueue) return reject('QUEUE_FULL');
      const def = unitDef(state, cmd.unitType);
      if (player.resources < def.cost) return reject('NOT_ENOUGH_RESOURCES');
      const pop = populationOf(state, pid);
      if (pop.used + pop.queued + def.pop > state.content.economy.popCap) return reject('POP_CAP');
      if (hatches) {
        const need = larvaCost(state, cmd.unitType);
        if ((player.larvae ?? 0) < need) return reject('NO_LARVAE');
        player.larvae = (player.larvae ?? 0) - need;
        (b.eggs ??= []).push(0);
      }
      player.resources -= def.cost;
      b.queue.push(cmd.unitType);
      return { ok: true };
    }
    case 'cancelProduce': {
      const b = isNum(cmd.buildingId) ? getBuilding(state, cmd.buildingId) : undefined;
      if (!b || b.owner !== pid) return reject('NOT_YOUR_BUILDING');
      const t = b.queue.pop();
      if (!t) return reject('QUEUE_EMPTY');
      player.resources += unitDef(state, t).cost;
      if (buildingDef(state, b.type).hatch) {
        b.eggs?.pop();
        player.larvae = (player.larvae ?? 0) + larvaCost(state, t);
      }
      if (b.queue.length === 0) b.produceProgress = 0;
      return { ok: true };
    }
    case 'build': {
      if (!hasDef(state.content.buildings, cmd.buildingType)) return reject('NOT_BUILDABLE');
      const def = buildingDef(state, cmd.buildingType);
      if (!def.buildable || !factionOf(state, pid).buildings.includes(cmd.buildingType)) return reject('NOT_BUILDABLE');
      if (!Number.isInteger(cmd.tx) || !Number.isInteger(cmd.ty)) return reject('BAD_ARGS');
      if (player.resources < def.cost) return reject('NOT_ENOUGH_RESOURCES');
      const r = canPlaceBuilding(state, pid, cmd.buildingType, cmd.tx, cmd.ty);
      if (!r.ok) return r;
      player.resources -= def.cost;
      const b = createBuilding(state, pid, cmd.buildingType, cmd.tx, cmd.ty, false);
      b.pointId = r.zone ?? null;
      return { ok: true };
    }
    case 'pickHero': {
      if (player.hero) return reject('ALREADY_PICKED');
      if (!hasDef(state.content.heroes, cmd.hero)) return reject('BAD_HERO');
      // (A mission or the test area hands out its own heroes: no faction there.)
      if (!state.mission && !state.sandbox && !factionOf(state, pid).heroes.includes(cmd.hero)) return reject('BAD_HERO');
      return pickHero(state, pid, cmd.hero) ? { ok: true } : reject('BLOCKED');
    }
    case 'startMission': {
      if (!state.mission) return reject('NO_MISSION');
      if (!state.mission.squad.includes(pid)) return reject('NOT_NOW');
      beginMission(state);
      return { ok: true };
    }
    case 'breakProp': {
      const p = state.props.find((x) => x.id === cmd.propId && x.hp > 0);
      if (!p || state.content.props[p.type]?.unbreakable) return reject('TARGET_INVALID');
      const units = ownUnits(state, pid, cmd.unitIds);
      if (!units.length) return reject('NO_UNITS');
      for (const u of units) {
        u.order = { type: 'breakProp', propId: p.id, x: p.tx + p.w / 2, y: p.ty + p.h / 2 };
        u.targetId = null;
        u.path = null;
        u.pathGoal = null;
      }
      return { ok: true };
    }
    case 'interact': {
      const err = startInteract(state, pid, cmd.objectiveId);
      return err ? reject(err) : { ok: true };
    }
    case 'roll': {
      if (!Number.isFinite(cmd.dx) || !Number.isFinite(cmd.dy)) return reject('BAD_ARGS');
      const err = roll(state, pid, cmd.dx, cmd.dy);
      return err ? reject(err) : { ok: true };
    }
    case 'target': {
      if (cmd.targetId !== null && !isNum(cmd.targetId)) return reject('BAD_ARGS');
      const err = setLock(state, pid, cmd.targetId);
      return err ? reject(err) : { ok: true };
    }
    case 'reload': {
      if (!Number.isInteger(cmd.slot)) return reject('BAD_ARGS');
      const err = reloadSkill(state, pid, cmd.slot);
      return err ? reject(err) : { ok: true };
    }
    case 'useSkill': {
      if (!Number.isInteger(cmd.slot)) return reject('BAD_ARGS');
      const err = useSkill(state, pid, cmd.slot, { x: cmd.x, y: cmd.y, unitId: cmd.targetId });
      return err ? reject(err) : { ok: true };
    }
    case 'chooseTalent': {
      if (!player.hero) return reject('NO_HERO');
      if (!pendingTalents(state, player.hero)) return reject('NO_TALENT_PENDING');
      if (player.hero.offers?.length) return chooseUpgrade(state, pid, cmd.option) ? { ok: true } : reject('BAD_ARGS');
      return chooseTalent(state, pid, cmd.option) ? { ok: true } : reject('BAD_ARGS');
    }
    case 'setStance': {
      if (!STANCES.includes(cmd.stance)) return reject('BAD_STANCE');
      const units = ownUnits(state, pid, cmd.unitIds);
      if (!units.length) return reject('NO_UNITS');
      for (const u of units) u.stance = cmd.stance;
      return { ok: true };
    }
    case 'createDetachment': {
      const name = cleanName(cmd.name);
      if (!name) return reject('BAD_NAME');
      if (state.detachments.some((d) => d.owner === pid && d.name === name)) return reject('NAME_TAKEN');
      const mine = state.detachments.filter((d) => d.owner === pid);
      if (mine.length >= MODES[state.mode]!.maxAgentsPerSide - 1) return reject('TOO_MANY_DETACHMENTS');
      if (!validShare(cmd.share)) return reject('BAD_ARGS');
      if (mine.reduce((a, d) => a + d.share, 0) + cmd.share > 100) return reject('SHARE_EXCEEDED');
      const d = { id: state.nextId++, owner: pid, name, mission: cleanMission(cmd.mission), share: cmd.share };
      state.detachments.push(d);
      for (const u of ownUnits(state, pid, cmd.unitIds)) u.detachment = d.id;
      return { ok: true };
    }
    case 'updateDetachment': {
      const d = state.detachments.find((x) => x.id === cmd.detachmentId && x.owner === pid);
      if (!d) return reject('NO_DETACHMENT');
      if (cmd.name !== undefined) {
        const name = cleanName(cmd.name);
        if (!name) return reject('BAD_NAME');
        if (state.detachments.some((x) => x.owner === pid && x.id !== d.id && x.name === name)) return reject('NAME_TAKEN');
        d.name = name;
      }
      if (cmd.share !== undefined) {
        if (!validShare(cmd.share)) return reject('BAD_ARGS');
        const others = state.detachments.filter((x) => x.owner === pid && x.id !== d.id).reduce((a, x) => a + x.share, 0);
        if (others + cmd.share > 100) return reject('SHARE_EXCEEDED');
        d.share = cmd.share;
      }
      if (cmd.mission !== undefined) d.mission = cleanMission(cmd.mission);
      return { ok: true };
    }
    case 'assignUnits': {
      if (cmd.detachmentId !== null && !state.detachments.some((x) => x.id === cmd.detachmentId && x.owner === pid)) return reject('NO_DETACHMENT');
      const units = ownUnits(state, pid, cmd.unitIds);
      if (!units.length) return reject('NO_UNITS');
      for (const u of units) u.detachment = cmd.detachmentId;
      return { ok: true };
    }
    case 'disbandDetachment': {
      const i = state.detachments.findIndex((x) => x.id === cmd.detachmentId && x.owner === pid);
      if (i < 0) return reject('NO_DETACHMENT');
      const id = state.detachments[i]!.id;
      state.detachments.splice(i, 1);
      for (const u of state.units) if (u.detachment === id) u.detachment = null;
      return { ok: true };
    }
    case 'setRally': {
      const b = isNum(cmd.buildingId) ? getBuilding(state, cmd.buildingId) : undefined;
      if (!b || b.owner !== pid) return reject('NOT_YOUR_BUILDING');
      if (!isNum(cmd.x) || !isNum(cmd.y)) return reject('BAD_ARGS');
      b.rally = { x: clampX(state, cmd.x), y: clampY(state, cmd.y) };
      return { ok: true };
    }
    default:
      return reject('BAD_ARGS');
  }
}

/**
 * Placement rules (also used by the client to draw the placement ghost):
 * on the map, free footprint, fully explored, and inside the zone of a point we own
 * (state.content.zoneRadius) or near our HQ (state.content.buildRadius). Collectors: zone only, one per point.
 */
export function canPlaceBuilding(
  state: GameState,
  pid: PlayerId,
  type: BuildingType,
  tx: number,
  ty: number,
): CommandResult & { zone?: EntityId } {
  const def = buildingDef(state, type);
  if (tx < 0 || ty < 0 || tx + def.w > state.map.width || ty + def.h > state.map.height) return reject('BLOCKED');
  const vis = state.vision[pid]!;
  for (let y = ty; y < ty + def.h; y++)
    for (let x = tx; x < tx + def.w; x++) if (vis[y * state.map.width + x] === UNEXPLORED) return reject('UNEXPLORED');
  if (!footprintFree(state, tx, ty, def.w, def.h)) return reject('BLOCKED');
  const c = { x: tx + def.w / 2, y: ty + def.h / 2 };
  // The zone of a point we own (nearest first; ties by id).
  const zone = state.points
    .filter((p) => p.owner === pid && dist(p.x, p.y, c.x, c.y) <= state.content.zoneRadius)
    .sort((a, b) => dist(a.x, a.y, c.x, c.y) - dist(b.x, b.y, c.x, c.y) || a.id - b.id)[0];
  if (def.collector) {
    if (!zone) return reject('OUT_OF_RANGE');
    if (zoneBuildings(state, zone.id, pid).some((b) => buildingDef(state, b.type).collector)) return reject('COLLECTOR_EXISTS');
    return { ok: true, zone: zone.id };
  }
  if (zone) return { ok: true, zone: zone.id };
  const nearHq = state.buildings.some((b) => b.owner === pid && b.hp > 0 && isMain(state, b.type) && dist(buildingCenter(b).x, buildingCenter(b).y, c.x, c.y) <= state.content.buildRadius);
  return nearHq ? { ok: true } : reject('OUT_OF_RANGE');
}
