import { unitDef, buildingDef, skillDef, heroDef, hasDef, factionOf, isMain } from './defs';
import { armourMult } from './boss';
import { TICK_RATE, type HeroId, type SkillParams } from './config';
import { createUnit, getUnit, spawnPointFor } from './entities';
import { dist, distToRect } from './geometry';
import { nearestFreeSpot } from './map';
import type { Building, EntityId, GameState, HeroState, PlayerId, Unit } from './types';
import type { Effect } from '../content/types';
import { castEffects, resolveEffects, stunned } from './effects';
import { allied, hostile } from './teams';
import { missionSpawn } from './mission';
import { laneShielded, laneSpawn } from './lanes';

// Heroes are ordinary units whose numbers come from their player's HeroState:
// level growth, talents and skill buffs. Everything here reads plain data from
// config (HEROES, SKILLS, TALENTS), so a new hero is a data change.

export function heroOf(state: GameState, u: Unit): HeroState | null {
  const h = state.players[u.owner]?.hero;
  return h && h.unitId === u.id ? h : null;
}

/** Sum of talent mods on one target ('hero' or a skill id) and key. */
function talentMod(state: GameState, h: HeroState | null, on: string, key: string): { add: number; mul: number } {
  let add = 0;
  let mul = 1;
  if (!h) return { add, mul };
  for (const t of h.talents) {
    for (const m of state.content.talents[t]?.mods ?? []) {
      if (m.on !== on || m.key !== key) continue;
      if (m.add !== undefined) add += m.add;
      if (m.mul !== undefined) mul *= m.mul;
    }
  }
  return { add, mul };
}

/**
 * A switch a talent turns on for the hero (mods `on: "hero"`, any key the rules look for; v0.60):
 * the sum of what its talents add (0: off). E.g. `rollReload`: a dodge roll fills every magazine.
 */
export function heroPerk(state: GameState, h: HeroState | null, key: string): number {
  return talentMod(state, h, 'hero', key).add;
}

/** Every magazine full again, now (a reload under way is done). */
export function refillMagazines(h: HeroState): void {
  h.ammo = undefined;
  h.reloadAt = undefined;
}

/** A skill's numbers for this hero, talents applied. Includes `cooldown` and `range`. */
export function skillNumbers(state: GameState, h: HeroState | null, skill: string): SkillParams & { cooldown: number; range: number } {
  const def = skillDef(state, skill);
  const base: Record<string, number> = { ...(def.p as Record<string, number>), cooldown: def.cooldown, range: def.range };
  // Effects skills: the wind-up (seconds) is a number talents can change too.
  if (def.kind === 'effects' && base.windup === undefined) base.windup = def.windup ?? 0;
  const keys = new Set(Object.keys(base));
  if (h) for (const t of h.talents) for (const m of state.content.talents[t]?.mods ?? []) if (m.on === skill) keys.add(m.key);
  const out: Record<string, number> = {};
  for (const k of keys) {
    const { add, mul } = talentMod(state, h, skill, k);
    out[k] = ((base[k] ?? 0) + add) * mul;
  }
  return out as unknown as SkillParams & { cooldown: number; range: number };
}

export interface UnitStats {
  maxHp: number;
  damage: number;
  range: number;
  cooldown: number;
  speed: number;
  /** Multiplier on damage it takes. */
  taken: number;
  lifesteal: number;
}

/** Effective numbers of a unit right now: type, hero level and talents, active buffs. */
export function unitStats(state: GameState, u: Unit): UnitStats {
  const def = unitDef(state, u.type);
  const h = def.hero ? heroOf(state, u) : null;
  const grow = h ? 1 + state.content.heroRules.growth * (h.level - 1) : 1;
  const hp = talentMod(state, h, 'hero', 'hp');
  const range = talentMod(state, h, 'hero', 'range');
  const leech = talentMod(state, h, 'hero', 'lifesteal');
  const pace = talentMod(state, h, 'hero', 'speed');
  const armour = talentMod(state, h, 'hero', 'taken');
  let damageMult = 1;
  let speedMult = 1;
  let taken = armour.mul;
  for (const b of u.buffs) {
    damageMult *= b.p.damageMult ?? 1;
    speedMult *= b.p.speedMult ?? 1;
    taken *= b.p.damageTakenMult ?? 1;
  }
  const power = u.power ?? 1;
  return {
    maxHp: (def.hp * grow + hp.add) * hp.mul * power,
    damage: def.damage * grow * damageMult * power,
    range: (def.range + range.add) * range.mul,
    cooldown: def.cooldown,
    speed: (def.speed + pace.add) * pace.mul * speedMult,
    taken,
    lifesteal: leech.add,
  };
}

export function maxHp(state: GameState, u: Unit): number {
  return unitDef(state, u.type).hero ? unitStats(state, u).maxHp : unitDef(state, u.type).hp * (u.power ?? 1);
}

/**
 * Damage to a unit or building, after the target's damage-taken modifiers;
 * a unit attacker with lifesteal heals. Returns the damage dealt.
 */
export function applyDamage(state: GameState, target: Unit | Building, amount: number, attacker?: Unit): number {
  let dealt = amount;
  // Down (a squad hero waiting to be got up): nothing more can hurt it.
  if (!('tx' in target) && (target.downed || (target.guardUntil ?? 0) > state.tick)) return 0;
  // A lane game's buildings fall in order: one behind a standing one takes nothing yet.
  if ('tx' in target && state.lanes && laneShielded(state, target)) return 0;
  if (!('tx' in target)) {
    dealt = amount * unitStats(state, target).taken * armourMult(state, target, attacker);
    target.lastCombat = state.tick;
  }
  target.hp -= dealt;
  if (attacker && !('tx' in target)) target.hurtBy = { x: attacker.x, y: attacker.y, tick: state.tick, by: attacker.owner, id: attacker.id };
  if (attacker && attacker.hp > 0) {
    const ls = unitDef(state, attacker.type).hero ? unitStats(state, attacker).lifesteal : 0;
    if (ls > 0) attacker.hp = Math.min(maxHp(state, attacker), attacker.hp + dealt * ls);
  }
  return dealt;
}

// ---- commands (validated in commands.ts) ----

export function pickHero(state: GameState, pid: PlayerId, id: HeroId): boolean {
  const player = state.players[pid];
  if (!player || player.hero || !hasDef(state.content.heroes, id)) return false;
  player.hero = { id, level: 1, xp: 0, talents: [], unitId: null, respawnAt: null, readyAt: heroDef(state, id).skills.map(() => 0) };
  return spawnHero(state, pid);
}

function spawnHero(state: GameState, pid: PlayerId): boolean {
  const h = state.players[pid]!.hero!;
  const hq = state.buildings.find((b) => b.owner === pid && isMain(state, b.type) && b.hp > 0);
  let p: { x: number; y: number } | null;
  if (hq) p = spawnPointFor(state, hq, hq.rally ?? { x: state.map.width / 2, y: state.map.height / 2 });
  else if (state.mission) p = missionSpawn(state, pid);
  else if (state.lanes) p = laneSpawn(state, pid);
  else if (state.sandbox) p = nearestFreeSpot(state, state.map.starts[pid]!.x, state.map.starts[pid]!.y);
  else return false;
  if (!p) return false;
  const u = createUnit(state, pid, h.id, p.x, p.y);
  h.unitId = u.id;
  h.respawnAt = null;
  // Back in with full magazines.
  h.ammo = undefined;
  h.reloadAt = undefined;
  u.hp = maxHp(state, u);
  return true;
}

/** Talent options waiting for a choice: the lowest talent level reached but not chosen. */
export function pendingTalents(state: GameState, h: HeroState): string[] | null {
  // A squad mission's upgrades (v0.55): three on offer at a time.
  if (h.offers?.length) return h.offers;
  const levels = Object.keys(heroDef(state, h.id).talents).map(Number).sort((a, b) => a - b);
  const reached = levels.filter((l) => l <= h.level);
  if (h.talents.length >= reached.length) return null;
  return heroDef(state, h.id).talents[reached[h.talents.length]!]!;
}

export function chooseTalent(state: GameState, pid: PlayerId, option: number): boolean {
  const h = state.players[pid]?.hero;
  if (!h) return false;
  const opts = pendingTalents(state, h);
  if (!opts || !Number.isInteger(option) || option < 0 || option >= opts.length) return false;
  const u = h.unitId !== null ? getUnit(state, h.unitId) : undefined;
  const before = u ? maxHp(state, u) : 0;
  h.talents.push(opts[option]!);
  if (u) u.hp = Math.min(maxHp(state, u), u.hp * (maxHp(state, u) / before));
  return true;
}

export type SkillError = 'NO_HERO' | 'HERO_DEAD' | 'SKILL_LOCKED' | 'ON_COOLDOWN' | 'OUT_OF_RANGE' | 'TARGET_INVALID' | 'BAD_ARGS' | 'STUNNED' | 'BUSY' | 'CARRYING';

/** Cast skill `slot` of pid's hero. Target: a point for point skills, a unit id for unit skills. */
export function useSkill(state: GameState, pid: PlayerId, slot: number, target: { x?: number; y?: number; unitId?: EntityId }): SkillError | null {
  const h = state.players[pid]?.hero;
  if (!h) return 'NO_HERO';
  const skill = heroSkills(state, h)[slot];
  if (!skill) return 'BAD_ARGS';
  const def = skillDef(state, skill);
  const u = h.unitId !== null ? getUnit(state, h.unitId) : undefined;
  if (!u || u.hp <= 0) return 'HERO_DEAD';
  if (h.level < def.unlock && slot < heroDef(state, h.id).skills.length) return 'SKILL_LOCKED';
  if (state.tick < (h.readyAt[slot] ?? 0)) return 'ON_COOLDOWN';
  if (stunned(u)) return 'STUNNED';
  if (state.tick < u.busyUntil || u.push) return 'BUSY';
  if (u.downed) return 'HERO_DEAD';
  // Both hands on the cargo (a squad mission): no weapons, no skills until it is put down.
  if (u.carrying) return 'CARRYING';
  const n = skillNumbers(state, h, skill);
  if (def.kind === 'effects') {
    let px = u.x;
    let py = u.y;
    if (def.target !== 'self') {
      if (typeof target.x !== 'number' || typeof target.y !== 'number' || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return 'BAD_ARGS';
      px = target.x;
      py = target.y;
      // A point too far is pulled in to the skill's reach (aiming should not fail on a pixel).
      const d = dist(u.x, u.y, px, py);
      if (def.target === 'point' && d > n.range && d > 0) {
        px = u.x + ((px - u.x) / d) * n.range;
        py = u.y + ((py - u.y) / d) * n.range;
      }
    }
    const params = n as unknown as Record<string, number | undefined>;
    castEffects(state, u, skill, withTalentHits(state, h, skill, resolveEffects(def.effects ?? [], params), params), Math.max(0, params.windup ?? 0), n.range, px, py);
    u.dash = null;
  } else if (def.kind === 'buff') {
    const radius = n.radius ?? 0;
    const until = state.tick + (n.duration ?? 0);
    for (const v of state.units) {
      if (v.hp <= 0 || v.owner !== pid) continue;
      if (v.id !== u.id && (radius <= 0 || dist(v.x, v.y, u.x, u.y) > radius)) continue;
      v.buffs = v.buffs.filter((b) => b.skill !== skill);
      v.buffs.push({ skill, until, p: { ...n } });
      v.buffs.sort((a, b) => (a.skill < b.skill ? -1 : a.skill > b.skill ? 1 : 0));
    }
  } else if (def.kind === 'strike') {
    if (typeof target.x !== 'number' || typeof target.y !== 'number' || !Number.isFinite(target.x) || !Number.isFinite(target.y)) return 'BAD_ARGS';
    if (dist(u.x, u.y, target.x, target.y) > n.range) return 'OUT_OF_RANGE';
    state.strikes.push({
      id: state.nextId++, owner: pid, skill, x: target.x, y: target.y, at: state.tick + (n.delay ?? 0),
      radius: n.radius ?? 0, damage: n.damage ?? 0, friendlyFire: (n.friendlyFire ?? 0) > 0, buildingMult: n.buildingMult ?? 1,
    });
  } else if (def.kind === 'dash') {
    const t = target.unitId !== undefined ? getUnit(state, target.unitId) : undefined;
    if (!t || t.hp <= 0 || allied(state, t.owner, pid)) return 'TARGET_INVALID';
    if (dist(u.x, u.y, t.x, t.y) - unitDef(state, t.type).radius > n.range) return 'OUT_OF_RANGE';
    u.dash = { targetId: t.id, damage: n.damage ?? 0, speedMult: n.speedMult ?? 1, until: state.tick + state.content.heroRules.dashMax };
    u.path = null;
    u.pathGoal = null;
  }
  h.readyAt[slot] = state.tick + Math.max(0, n.cooldown);
  spendShot(state, h, slot, n);
  spendSpecial(state, h, slot);
  return null;
}

/**
 * The hero's talents that add to a skill's hits (TalentDef.hits): their effects joined to every
 * projectile or area of the cast that deals damage. Returns a new list (the content is untouched).
 */
function withTalentHits(state: GameState, h: HeroState, skill: string, effects: Effect[], params: Record<string, number | undefined>): Effect[] {
  const more: Effect[] = [];
  for (const t of h.talents) for (const hh of state.content.talents[t]?.hits ?? []) if (hh.on === skill) more.push(...resolveEffects(hh.effects, params));
  if (!more.length) return effects;
  const walk = (list: Effect[]): Effect[] => list.map((e) => {
    const x = { ...e } as Effect & { onHit?: Effect[]; onLand?: Effect[]; onEnd?: Effect[] };
    if (x.onHit) x.onHit = x.onHit.some((y) => y.do === 'damage') ? [...walk(x.onHit), ...more] : walk(x.onHit);
    if (x.onLand) x.onLand = walk(x.onLand);
    if (x.onEnd) x.onEnd = walk(x.onEnd);
    return x;
  });
  return walk(effects);
}

/** Ticks between the hits of a status that hurts over time (burning). */
const DOT_EVERY = 10;

/** The hero's skills by slot: its own, then a special weapon it picked up (if any). */
export function heroSkills(state: GameState, h: HeroState): string[] {
  const own = heroDef(state, h.id).skills;
  return h.special ? [...own, h.special.skill] : own;
}

/** A shot of the special weapon used: gone when the last is. */
function spendSpecial(state: GameState, h: HeroState, slot: number): void {
  if (!h.special || slot !== heroDef(state, h.id).skills.length) return;
  h.special.shots--;
  if (h.special.shots <= 0) { h.special = undefined; h.readyAt.length = heroDef(state, h.id).skills.length; }
}

/** A skill's magazine (shots before it must reload; 0: none) and reload time in ticks (`p.mag`, `p.reload` seconds). */
export function magazine(n: Record<string, number | undefined>): { mag: number; reload: number } {
  return { mag: Math.max(0, Math.round(n.mag ?? 0)), reload: Math.max(0, Math.round((n.reload ?? 0) * TICK_RATE)) };
}

/** Shots left in a slot's magazine (Infinity: it has none). */
export function shotsLeft(state: GameState, h: HeroState, slot: number): number {
  const skill = heroSkills(state, h)[slot];
  const { mag } = magazine(skill ? (skillNumbers(state, h, skill) as unknown as Record<string, number>) : {});
  return mag ? Math.min(mag, h.ammo?.[slot] ?? mag) : Infinity;
}

function spendShot(state: GameState, h: HeroState, slot: number, n: object): void {
  const { mag, reload } = magazine(n as Record<string, number>);
  if (!mag) return;
  const left = Math.min(mag, h.ammo?.[slot] ?? mag) - 1;
  (h.ammo ??= [])[slot] = Math.max(0, left);
  // The last shot: it reloads by itself.
  if (left <= 0) startReload(state, h, slot, reload);
}

function startReload(state: GameState, h: HeroState, slot: number, reload: number): void {
  (h.ammo ??= [])[slot] = 0;
  (h.reloadAt ??= [])[slot] = state.tick + reload;
  h.readyAt[slot] = Math.max(h.readyAt[slot]!, state.tick + reload);
}

/** The reload command: refill skill `slot`'s magazine now (it cannot fire until done). */
export function reloadSkill(state: GameState, pid: PlayerId, slot: number): SkillError | null {
  const h = state.players[pid]?.hero;
  if (!h) return 'NO_HERO';
  const skill = heroSkills(state, h)[slot];
  if (!skill) return 'BAD_ARGS';
  const u = h.unitId !== null ? getUnit(state, h.unitId) : undefined;
  if (!u || u.hp <= 0) return 'HERO_DEAD';
  const { mag, reload } = magazine(skillNumbers(state, h, skill) as unknown as Record<string, number>);
  if (!mag) return 'BAD_ARGS';
  const left = shotsLeft(state, h, slot);
  if (left >= mag || (left === 0 && state.tick < (h.reloadAt?.[slot] ?? 0))) return 'BUSY';
  startReload(state, h, slot, reload);
  return null;
}

// ---- per tick ----

/** Auto-pick, respawns, strikes landing, buff upkeep (expiry, regen, burn). */
export function updateHeroes(state: GameState): void {
  if (state.heroes && state.tick === state.content.heroRules.autoPickAt)
    for (const p of state.players) if (p.alive && !p.hero) pickHero(state, p.id, factionOf(state, p.id).heroes[0] ?? state.content.heroIds[0]!);
  for (const p of state.players) {
    const h = p.hero;
    if (h && h.respawnAt !== null && state.tick >= h.respawnAt) spawnHero(state, p.id);
    // Reloads done: full again.
    if (h?.reloadAt) h.reloadAt.forEach((t, slot) => { if (t && state.tick >= t) { h.ammo![slot] = shotsLeft(state, { ...h, ammo: undefined }, slot); h.reloadAt![slot] = 0; } });
  }

  // Strikes due this tick, in id order. Damage to everyone in the radius at once.
  const due = state.strikes.filter((s) => s.at <= state.tick);
  if (due.length) {
    state.strikes = state.strikes.filter((s) => s.at > state.tick);
    for (const s of due) {
      const hitU = state.units.filter((u) => u.hp > 0 && (s.friendlyFire || hostile(state, u.owner, s.owner)) && dist(u.x, u.y, s.x, s.y) <= s.radius + unitDef(state, u.type).radius);
      const hitB = state.buildings.filter((b) => b.hp > 0 && hostile(state, b.owner, s.owner) && distToRect(s.x, s.y, b) <= s.radius);
      for (const u of hitU) applyDamage(state, u, s.damage);
      for (const b of hitB) applyDamage(state, b, s.damage * s.buildingMult);
      state.events.push({ shooterId: s.id, targetId: 0, x1: s.x, y1: s.y, x2: s.x, y2: s.y, melee: false, blast: s.radius });
    }
  }

  // Buffs: drop expired ones, then regen and burn from the rest.
  for (const u of state.units) {
    if (u.hp <= 0 || !u.buffs.length) continue;
    u.buffs = u.buffs.filter((b) => b.until > state.tick);
    for (const b of u.buffs) {
      if (b.p.regen) u.hp = Math.min(maxHp(state, u), u.hp + b.p.regen / TICK_RATE);
      // Burning: every half second, half a second's worth (as the one who set it alight).
      if (b.p.dot && state.tick % DOT_EVERY === 0) applyDamage(state, u, (b.p.dot * DOT_EVERY) / TICK_RATE, b.by !== undefined ? getUnit(state, b.by) : undefined);
      if (b.p.burnDps && b.p.burnRadius)
        for (const e of state.units)
          if (e.hp > 0 && hostile(state, e.owner, u.owner) && dist(e.x, e.y, u.x, u.y) <= b.p.burnRadius + unitDef(state, e.type).radius)
            applyDamage(state, e, b.p.burnDps / TICK_RATE, u);
    }
  }
}

/** One tick of a charging hero. Returns true while the charge goes on (the unit skips its normal update). */
export function dashStep(state: GameState, u: Unit, canMove: (x: number, y: number) => boolean): boolean {
  const d = u.dash;
  if (!d) return false;
  const t = getUnit(state, d.targetId);
  if (!t || t.hp <= 0 || state.tick >= d.until) {
    u.dash = null;
    return false;
  }
  const gap = dist(u.x, u.y, t.x, t.y) - unitDef(state, u.type).radius - unitDef(state, t.type).radius;
  const step = (unitStats(state, u).speed * d.speedMult) / TICK_RATE;
  if (gap <= Math.max(0.6, unitDef(state, u.type).range)) {
    applyDamage(state, t, d.damage, u);
    u.lastCombat = state.tick;
    u.targetId = t.id; // keep fighting it
    u.dash = null;
    state.events.push({ shooterId: u.id, targetId: t.id, x1: u.x, y1: u.y, x2: t.x, y2: t.y, melee: true });
    return true;
  }
  const k = Math.min(step, gap) / (gap + unitDef(state, u.type).radius + unitDef(state, t.type).radius);
  const nx = u.x + (t.x - u.x) * k;
  const ny = u.y + (t.y - u.y) * k;
  if (!canMove(nx, ny)) {
    u.dash = null; // blocked: the charge fizzles
    return false;
  }
  u.x = nx;
  u.y = ny;
  return true;
}

/** XP for heroes near something of their enemy's that just died. Called before the dead are removed. */
export function awardXp(state: GameState, dead: Unit | Building): void {
  let xp: number;
  const deadHero = !('tx' in dead) ? heroOf(state, dead) : null;
  if (deadHero) xp = state.content.heroRules.heroBase + state.content.heroRules.heroPerLevel * deadHero.level;
  else xp = ('tx' in dead ? buildingDef(state, dead.type).cost : unitDef(state, dead.type).cost) * state.content.heroRules.xpPerCost;
  const at = 'tx' in dead ? { x: dead.tx + dead.w / 2, y: dead.ty + dead.h / 2 } : dead;
  for (const p of state.players) {
    const h = p.hero;
    if (!h || h.unitId === null || p.id === dead.owner) continue;
    const u = getUnit(state, h.unitId);
    if (!u || u.hp <= 0 || dist(u.x, u.y, at.x, at.y) > state.content.heroRules.xpRadius) continue;
    gainXp(state, h, u, xp);
  }
}

export function gainXp(state: GameState, h: HeroState, u: Unit, xp: number): void {
  if (xp <= 0) return;
  h.xp += xp;
  const max = state.content.heroRules.levels.length;
  while (h.level < max && h.xp >= state.content.heroRules.levels[h.level]!) {
    const before = maxHp(state, u);
    h.level++;
    u.hp += maxHp(state, u) - before; // growth comes with the hp it adds
  }
}

/** A hero body died: start the respawn timer. */
export function heroDied(state: GameState, u: Unit): void {
  const h = heroOf(state, u);
  if (!h) return;
  h.unitId = null;
  h.respawnAt = state.mission ? state.tick + state.mission.respawn : state.tick + state.content.heroRules.respawnBase + state.content.heroRules.respawnPerLevel * h.level;
}
