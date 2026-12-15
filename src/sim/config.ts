/**
 * All gameplay numbers live here. Time values are in ticks unless noted.
 * Distances are in tiles. Speeds are tiles per second.
 */
export const TICK_RATE = 20; // ticks per second
export const secs = (s: number): number => Math.round(s * TICK_RATE);

export type UnitType = 'rifleman' | 'assault' | 'heavy';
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
