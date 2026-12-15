/**
 * All gameplay numbers live here. Time values are in ticks unless noted.
 * Distances are in tiles. Speeds are tiles per second.
 */
export const TICK_RATE = 20; // ticks per second
export const secs = (s: number): number => Math.round(s * TICK_RATE);

export type UnitType = 'rifleman' | 'assault' | 'heavy' | HeroId;
/** Heroes are units too (their base stats live in UNITS); their kit lives in HEROES. */
export type HeroId = 'commander' | 'vanguard';
export type BuildingType = 'hq' | 'barracks' | 'collector' | 'tower' | 'medic';

export interface UnitDef {
  name: string;
  hp: number;
  damage: number;
  range: number; // edge-to-edge attack range
  cooldown: number; // ticks between attacks
  speed: number; // tiles per second
  sight: number;
  radius: number;
  cost: number;
  buildTime: number; // ticks
  pop: number;
  /** Damage multiplier when it hits a building (default 1). */
  vsBuildings?: number;
  /** Multiplier on damage it takes from towers (default 1). */
  fromTowers?: number;
  /** A hero body: never produced, no pop, grows with its player's hero record. */
  hero?: boolean;
}

export interface BuildingDef {
  name: string;
  hp: number;
  w: number;
  h: number;
  sight: number;
  cost: number;
  buildTime: number; // ticks
  produces: UnitType[];
  buildable: boolean; // can players place it with a build order
  /** Only inside the zone of a point you own, at most one per point; pays ECONOMY.pointIncomePerSec once complete. */
  collector?: boolean;
  /** Shoots enemy units on its own (edge-to-edge range, like units). */
  attack?: { damage: number; range: number; cooldown: number };
  /** Heals own units nearby that have been out of combat long enough. */
  heal?: { radius: number; perSecond: number; calmTicks: number };
}

export const UNITS: Record<UnitType, UnitDef> = {
  rifleman: {
    name: '步槍兵', hp: 100, damage: 10, range: 5, cooldown: secs(1),
    speed: 2.5, sight: 7, radius: 0.3, cost: 60, buildTime: secs(8), pop: 1,
  },
  assault: {
    name: '突擊兵', hp: 140, damage: 18, range: 0.5, cooldown: secs(0.8),
    speed: 3.5, sight: 6, radius: 0.32, cost: 70, buildTime: secs(8), pop: 1,
    vsBuildings: 1.5, // raids: a fast way to knock down outposts
  },
  heavy: {
    name: '重裝兵', hp: 280, damage: 32, range: 6.5, cooldown: secs(2),
    speed: 1.8, sight: 8, radius: 0.45, cost: 140, buildTime: secs(14), pop: 2,
    fromTowers: 0.4, // armour: the answer to towers (same range as a tower)
  },
  // Heroes: level 1 stats (see HERO_LEVELS for growth).
  commander: {
    name: '指揮官', hp: 450, damage: 18, range: 6, cooldown: secs(1),
    speed: 2.6, sight: 9, radius: 0.45, cost: 0, buildTime: 0, pop: 0, hero: true,
  },
  vanguard: {
    name: '先鋒', hp: 650, damage: 30, range: 0.6, cooldown: secs(0.9),
    speed: 3.2, sight: 7, radius: 0.45, cost: 0, buildTime: 0, pop: 0, hero: true,
  },
};

// ---------------------------------------------------------------------------
// Heroes, skills and talents. Plain data only (no functions), so a hero can be
// added or tuned without touching code, and later loaded from a content file.

/**
 * A skill is one effect kind with a flat bag of numbers. Talents change those
 * numbers. Kinds the engine knows:
 *  - buff:   everyone of ours within `radius` of the caster (0 = the caster
 *            only) gets the modifiers for `duration` ticks.
 *  - strike: after `delay` ticks, `damage` to every unit within `radius` of the
 *            target point (`friendlyFire`: ours too); buildings take `buildingMult`.
 *  - dash:   charge an enemy unit at `speedMult` x speed; `damage` on contact.
 */
export type SkillKind = 'buff' | 'strike' | 'dash';
export type SkillTarget = 'self' | 'point' | 'unit';
export interface SkillDef {
  name: string;
  /** One line for players and agents. */
  text: string;
  kind: SkillKind;
  target: SkillTarget;
  /** Max cast distance (point/unit targets). */
  range: number;
  cooldown: number; // ticks
  /** Hero level that unlocks it. */
  unlock: number;
  /** Effect numbers (see SkillKind). Missing = neutral (1 for multipliers, 0 otherwise). */
  p: SkillParams;
}
export interface SkillParams {
  radius?: number;
  duration?: number;
  damageMult?: number;
  speedMult?: number;
  damageTakenMult?: number;
  regen?: number; // hp per second while the buff lasts
  burnRadius?: number; // buff: enemies this close to the bearer take burnDps
  burnDps?: number;
  delay?: number;
  damage?: number;
  friendlyFire?: number; // 1 = hits our own units too
  buildingMult?: number;
}

/** A talent adds to or multiplies numbers of the hero or of one of its skills. */
export interface TalentDef {
  name: string;
  text: string;
  mods: { on: 'hero' | string; key: string; add?: number; mul?: number }[];
}

export interface HeroDef {
  /** Two skills, in slot order. */
  skills: string[];
  /** Talent choices offered at these levels: [option A, option B]. */
  talents: Record<number, [string, string]>;
}

export const SKILLS: Record<string, SkillDef> = {
  rally: {
    name: '集結號令', text: 'nearby units of ours hit harder and move faster for a while',
    kind: 'buff', target: 'self', range: 0, cooldown: secs(30), unlock: 1,
    p: { radius: 6, duration: secs(6), damageMult: 1.3, speedMult: 1.2 },
  },
  artillery: {
    name: '砲擊', text: 'shells land on a point after a delay and hit EVERY unit there, ours included',
    kind: 'strike', target: 'point', range: 10, cooldown: secs(40), unlock: 3,
    p: { delay: secs(1.5), radius: 2.5, damage: 120, friendlyFire: 1, buildingMult: 0.5 },
  },
  charge: {
    name: '衝鋒', text: 'charge an enemy unit and hit it on contact',
    kind: 'dash', target: 'unit', range: 7, cooldown: secs(15), unlock: 1,
    p: { speedMult: 4, damage: 60 },
  },
  guard: {
    name: '堅守', text: 'take half damage for a while',
    kind: 'buff', target: 'self', range: 0, cooldown: secs(30), unlock: 3,
    p: { radius: 0, duration: secs(6), damageTakenMult: 0.5 },
  },
};

export const TALENTS: Record<string, TalentDef> = {
  rally_wide: { name: '號令範圍', text: 'rally reaches 3 tiles further', mods: [{ on: 'rally', key: 'radius', add: 3 }] },
  rally_mend: { name: '戰地醫護', text: 'rallied units regain 5 hp per second', mods: [{ on: 'rally', key: 'regen', add: 5 }] },
  arty_fast: { name: '快速裝填', text: 'artillery cooldown 15 s shorter', mods: [{ on: 'artillery', key: 'cooldown', add: -secs(15) }] },
  arty_wide: { name: '擴大彈幕', text: 'artillery radius +1', mods: [{ on: 'artillery', key: 'radius', add: 1 }] },
  cmd_range: { name: '神射手', text: 'hero range +1.5', mods: [{ on: 'hero', key: 'range', add: 1.5 }] },
  rally_shield: { name: '堅定意志', text: 'rallied units take 20% less damage', mods: [{ on: 'rally', key: 'damageTakenMult', mul: 0.8 }] },
  charge_fast: { name: '迅捷', text: 'charge cooldown 5 s shorter', mods: [{ on: 'charge', key: 'cooldown', add: -secs(5) }] },
  charge_hard: { name: '重擊', text: 'charge deals 40 more damage', mods: [{ on: 'charge', key: 'damage', add: 40 }] },
  guard_thorns: { name: '反擊姿態', text: 'while guarding, enemies within 3 take 15 damage per second', mods: [{ on: 'guard', key: 'burnRadius', add: 3 }, { on: 'guard', key: 'burnDps', add: 15 }] },
  guard_long: { name: '不動如山', text: 'guard lasts 3 s longer', mods: [{ on: 'guard', key: 'duration', add: secs(3) }] },
  van_hp: { name: '強韌', text: 'max hp +25%', mods: [{ on: 'hero', key: 'hp', mul: 1.25 }] },
  van_leech: { name: '嗜血', text: 'heals 20% of the damage it deals', mods: [{ on: 'hero', key: 'lifesteal', add: 0.2 }] },
};

export const HEROES: Record<HeroId, HeroDef> = {
  commander: { skills: ['rally', 'artillery'], talents: { 2: ['rally_wide', 'rally_mend'], 4: ['arty_fast', 'arty_wide'], 6: ['cmd_range', 'rally_shield'] } },
  vanguard: { skills: ['charge', 'guard'], talents: { 2: ['charge_fast', 'charge_hard'], 4: ['guard_thorns', 'guard_long'], 6: ['van_hp', 'van_leech'] } },
};
export const HERO_IDS = Object.keys(HEROES) as HeroId[];

export const HERO_RULES = {
  /** Total XP needed for each level (index = level - 1). */
  levels: [0, 100, 250, 450, 700, 1000],
  /** Per level above 1: hp and damage grow by this fraction of the base. */
  growth: 0.1,
  /** Enemies dying this close to a living hero give it XP. */
  xpRadius: 10,
  /** XP = cost x this; an enemy hero is worth heroBase + heroPerLevel x level. */
  xpPerCost: 0.5,
  heroBase: 100,
  heroPerLevel: 30,
  respawnBase: secs(15),
  respawnPerLevel: secs(5),
  /** A player who has not picked by then gets the first hero. */
  autoPickAt: secs(30),
  /** A dash that has not connected by then ends. */
  dashMaxTicks: secs(2),
};

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  hq: {
    name: '主堡', hp: 2500, w: 3, h: 3, sight: 9, cost: 0, buildTime: 0,
    produces: ['rifleman', 'assault'], buildable: false,
  },
  barracks: {
    name: '兵營', hp: 900, w: 3, h: 2, sight: 6, cost: 150, buildTime: secs(20),
    produces: ['rifleman', 'heavy'], buildable: true,
  },
  // The only source of point income, and deliberately fragile: worth guarding.
  collector: {
    name: '採集點', hp: 400, w: 2, h: 2, sight: 5, cost: 100, buildTime: secs(15),
    produces: [], buildable: true, collector: true,
  },
  // Tower range equals the heavy's; heavies take reduced damage from towers (UNITS.heavy.fromTowers).
  tower: {
    name: '防禦塔', hp: 1200, w: 2, h: 2, sight: 8, cost: 150, buildTime: secs(20),
    produces: [], buildable: true,
    attack: { damage: 20, range: 6.5, cooldown: secs(1) },
  },
  medic: {
    name: '醫療站', hp: 900, w: 2, h: 2, sight: 7, cost: 120, buildTime: secs(20),
    produces: [], buildable: true,
    heal: { radius: 4, perSecond: 8, calmTicks: secs(3) },
  },
};

export const ECONOMY = {
  startResources: 300,
  baseIncomePerSec: 5,
  pointIncomePerSec: 4,
  popCap: 30,
  maxQueue: 5,
};

export const CAPTURE = {
  radius: 2.5,
  max: 300, // progress needed; each present unit adds 1 per tick, capped
  maxRatePerTick: 3,
};

/** Buildings must be placed within this distance of an own HQ or owned point. */
export const BUILD_RADIUS = 9;
/** Once you own a point you may build anywhere within this distance of its center. */
export const ZONE_RADIUS = 7;

export const START_UNITS: UnitType[] = ['rifleman', 'rifleman', 'rifleman'];

/** Idle units auto-engage enemies within max(range + this, IDLE_ACQUIRE_MIN). */
export const IDLE_ACQUIRE_EXTRA = 2;
export const IDLE_ACQUIRE_MIN = 5;

/**
 * Gateway budgets, in game time (they refill only while the game runs).
 * Agents (AI, scripted bots) get a hard budget; humans only an anti-macro cap.
 * Scripted bots use ~30 APM with at most 8 commands in any 5 s, so the agent
 * budget does not cripple them but stops brute-force micro.
 */
export interface BucketSpec {
  capacity: number;
  perSecond: number;
}
/**
 * A mode decides how much AI a side may bring. The side's command budget is
 * shared by its lead agent and every detachment (each gets a share); looks
 * are per agent. Adding agents never raises the side's total.
 */
export interface ModeSpec {
  name: string;
  /** Orders per second for the whole side (lead + detachments together). */
  sideCommands: BucketSpec;
  /** No single agent's order budget exceeds this, whatever its share. */
  agentCommandCap: BucketSpec;
  /** Looks per agent. */
  agentObservations: BucketSpec;
  /** Lead + sub-agents per side. Detachments per side = this − 1. */
  maxAgentsPerSide: number;
}

export const MODES: Record<string, ModeSpec> = {
  standard: {
    name: '標準',
    sideCommands: { capacity: 15, perSecond: 1.5 },
    agentCommandCap: { capacity: 15, perSecond: 1.5 },
    agentObservations: { capacity: 4, perSecond: 2 },
    maxAgentsPerSide: 4,
  },
};
export const DEFAULT_MODE = 'standard';

export const DETACHMENT = { maxNameLength: 24, maxMissionLength: 600 };

/** Decision log limits: reasons on orders and periodic reports (they never affect the game). */
export const NOTES = {
  maxOrderNote: 200,
  maxReport: 1000,
  /** At most one report per controller per this many game seconds. */
  minReportGapSeconds: 2,
  /** Entries kept per game (oldest dropped). */
  keep: 3000,
};

/**
 * How units act on their own between orders.
 * defensive (default): engage enemies close by, chase a little.
 * aggressive: engage anything in sight and chase it.
 * hold: never leave position on their own; only shoot what is in range.
 * skirmish: ranged units back off from enemies that get too close while reloading.
 */
export type Stance = 'defensive' | 'aggressive' | 'hold' | 'skirmish';
export const STANCES: Stance[] = ['defensive', 'aggressive', 'hold', 'skirmish'];

export const BUDGETS: Record<'agent' | 'human', { commands: BucketSpec; observations: BucketSpec | null }> = {
  agent: { commands: MODES.standard!.sideCommands, observations: MODES.standard!.agentObservations },
  human: { commands: { capacity: 30, perSecond: 10 }, observations: null },
};
