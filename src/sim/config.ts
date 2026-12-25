/**
 * All gameplay numbers live here. Time values are in ticks unless noted.
 * Distances are in tiles. Speeds are tiles per second.
 */
export { TICK_RATE } from '../content/compile'; // ticks per second
import { TICK_RATE } from '../content/compile';
export const secs = (s: number): number => Math.round(s * TICK_RATE);

// Game content (units, buildings, heroes, economy...) lives in content/*.json
// and is compiled per game into state.content (src/content). This file keeps
// only engine constants.
export type {
  UnitType, BuildingType, HeroId, UnitDef, BuildingDef, SkillDef, SkillParams, SkillKind, SkillTarget, TalentDef, HeroDef, HeroRules, Content,
} from '../content/types';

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
  /**
   * Percent of the side's order budget set aside for the hero's pilot, when the side has one
   * (hero versus: one agent commands the army, another drives the hero). It comes out of the
   * lead's part, so the side's total stays the same.
   */
  pilotShare: number;
}

export const MODES: Record<string, ModeSpec> = {
  standard: {
    name: '標準',
    sideCommands: { capacity: 15, perSecond: 1.5 },
    agentCommandCap: { capacity: 15, perSecond: 1.5 },
    agentObservations: { capacity: 4, perSecond: 2 },
    maxAgentsPerSide: 4,
    pilotShare: 40,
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
 * Built-in unit tactics: every side's units have them, so orders can stay at the
 * level of the battle plan (what a slow commander, human on a phone or LLM, can give).
 * Explicit orders still win: move and attack are never interrupted.
 */
export const TACTICS = {
  /** Units choosing their own target shoot the weakest (share of hp) enemy unit in range first. */
  focusFire: true,
  /** Fighting units (stance defensive or skirmish) fall back to heal at this share of their hp. 0 = never. */
  retreatAt: 0.3,
  /** ...and go back to what they were doing once healed to this share. */
  resumeAt: 0.8,
  /** No falling back when the haven is this close (tiles): they are already home. */
  retreatMinDistance: 6,
  /** A guarding unit chases enemies up to this far from its post, then returns. */
  guardRadius: 6,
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
