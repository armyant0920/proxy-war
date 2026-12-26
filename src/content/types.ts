// Game content: everything a designer (person or AI) changes without touching
// code. Two shapes of the same data:
//  - ContentSource: the JSON file (content/*.json). Times in SECONDS.
//  - Content: what the simulation reads, compiled from a source. Times in TICKS.
// Ids (unit types, buildings, skills...) are plain strings defined by the content.

export type UnitType = string;
export type BuildingType = string;
export type HeroId = string;

export interface UnitDef {
  name: string;
  hp: number;
  damage: number;
  range: number; // edge-to-edge attack range
  cooldown: number; // ticks between attacks (seconds in the source)
  speed: number; // tiles per second
  sight: number;
  radius: number;
  cost: number;
  buildTime: number; // ticks (seconds in the source)
  pop: number;
  /** Damage multiplier when it hits a building (default 1). */
  vsBuildings?: number;
  /** Multiplier on damage it takes from towers (default 1). */
  fromTowers?: number;
  /**
   * Its hits spill over (v0.60): every other enemy unit within `radius` tiles of the one it hits
   * takes `mult` of the damage too. Not buildings.
   */
  splash?: { radius: number; mult: number };
  /** One line for agents (English): what it is for. Shown in the rules text; changes nothing in play. */
  text?: string;
  /** A hero body: never produced, no pop, grows with its player's hero record. */
  hero?: boolean;
  /**
   * Sees only ahead: a wedge `angle` degrees wide and `range` tiles long in the way it faces,
   * plus `near` tiles all round; rock blocks the view. Without it: a circle of `sight`.
   */
  cone?: { angle: number; range: number; near: number };
  /** A creature run by the game in squad missions (docs/squad.md): how it behaves. */
  creature?: CreatureDef;
}

export interface BuildingDef {
  name: string;
  hp: number;
  w: number;
  h: number;
  sight: number;
  cost: number;
  buildTime: number; // ticks (seconds in the source)
  produces: UnitType[];
  /** Can players place it with a build order (the HQ cannot). */
  buildable: boolean;
  /** Only inside the zone of a point you own, at most one per point; makes the point pay. */
  collector?: boolean;
  /** Wins and loses the game: a side without one is out. */
  main?: boolean;
  /** Shoots enemy units on its own (edge-to-edge range, like units). */
  attack?: { damage: number; range: number; cooldown: number };
  /** Heals own units nearby that have been out of combat for `calm` ticks. */
  heal?: { radius: number; perSecond: number; calm: number };
  /**
   * What it pays per second (v0.60): a main building, in place of `economy.baseIncomePerSec`;
   * a collector, in place of `economy.pointIncomePerSec` for the point it makes pay.
   */
  income?: number;
  /**
   * Hatches its units in batches instead of one after another (v0.60, docs/content.md「幼體池」):
   * its owner has a pool of larvae; every `every` ticks (seconds in the source) this building
   * and each paying point add one, up to `max` + `perPoint` per paying point; the pool starts at
   * `start`. A produce order takes larvae (the unit's pop, at least 1) and the egg hatches on
   * its own clock, however many are hatching. Without it: the usual queue, one at a time.
   */
  hatch?: { every: number; max: number; perPoint?: number; start?: number };
  /** One line for agents (English): what it is for. Shown in the rules text; changes nothing in play. */
  text?: string;
  /** The faction it belongs to (a key of `factions`; absent: the first). Only that faction starts with it (an HQ) or may build it. */
  faction?: string;
}

/**
 * A side's kit (v0.60): which HQ it starts with, what it may build, which heroes it picks from.
 * Its units are whatever its buildings produce. In the source a faction is only a name (and
 * start units); buildings and heroes say which faction they belong to (`faction`), so copying
 * or deleting an entry never leaves a stale list. A content without `factions` is one faction
 * holding everything (as before).
 */
export interface FactionDef {
  name: string;
  /** Its HQ: a building with `main: true`. Every faction's HQ has the same footprint. */
  hq: BuildingType;
  /** Buildings its players may place. */
  buildings: BuildingType[];
  /** Heroes its players pick from (the first is the default). */
  heroes: HeroId[];
  /** Units it starts with (absent: the content's `startUnits`). */
  startUnits?: UnitType[];
  /** One line for agents (English): how it plays. */
  text?: string;
}

/**
 * A skill is one effect kind with a flat bag of numbers; talents change those
 * numbers. Kinds the engine knows:
 *  - buff:   everyone of ours within `radius` of the caster (0 = the caster
 *            only) gets the modifiers for `duration`.
 *  - strike: after `delay`, `damage` to every unit within `radius` of the
 *            target point (`friendlyFire` 1: ours too); buildings take `buildingMult`.
 *  - dash:   charge an enemy unit at `speedMult` x speed; `damage` on contact.
 */
export type SkillKind = 'buff' | 'strike' | 'dash' | 'effects';
/** direction: aimed from the caster toward a point (the point only gives the direction). */
export type SkillTarget = 'self' | 'point' | 'unit' | 'direction';

/**
 * A number in an effect: a plain number, or "$key" for the skill's `p.key`
 * (so talents that change the skill's numbers change the effect too).
 */
export type EffNum = number | string;

/**
 * Building blocks of "effects" skills (docs/skills.md). Times in seconds and
 * speeds in tiles per second, in the source and once compiled alike (they are
 * turned into ticks when cast). The effects run in list order.
 */
export type Effect =
  /** Flies along the aim and stops at the first enemy, building or obstacle it meets (or flies through units: pierce). */
  | { do: 'projectile'; speed: EffNum; range?: EffNum; width?: EffNum; pierce?: boolean | EffNum; onHit: Effect[]; onEnd?: Effect[] }
  /** Thrown over everything to the target point (clamped to the skill's range); lands after distance / speed. */
  | { do: 'lob'; speed: EffNum; onLand: Effect[] }
  /**
   * Everything of the chosen side in a shape: circle (radius), cone (radius = length, angle in degrees),
   * line (radius = length, width). at: the caster (default) or the point the effect happens at.
   * blocked: a rock or obstacle between the origin and the target shields it.
   */
  | {
      do: 'area'; shape: 'circle' | 'cone' | 'line'; radius: EffNum; angle?: EffNum; width?: EffNum;
      at?: 'caster' | 'here'; delay?: EffNum; who?: 'enemies' | 'allies' | 'all'; blocked?: boolean;
      /** Multiplier for buildings and obstacles in the area (default 1; 0 leaves them alone). */
      structures?: EffNum; onHit: Effect[];
      /** Lingers: goes off this many times in all, `every` seconds apart, where it first went off (a pool). */
      repeat?: EffNum; every?: EffNum;
    }
  | { do: 'damage'; amount: EffNum }
  | { do: 'heal'; amount: EffNum }
  /** Pushes the target away from where the effect came from, over `time` seconds; walls stop it. */
  | { do: 'knockback'; distance: EffNum; time?: EffNum }
  /** One of `statuses` for `duration` seconds (a new one refreshes the old). */
  | { do: 'status'; id: string; duration: EffNum }
  /** The caster moves along the aim; walls stop it. */
  | { do: 'dash'; distance: EffNum; speed: EffNum; onEnd?: Effect[] };

/** A state a unit can be put in (stun, slow...): modifiers while it lasts. */
export interface StatusDef {
  name: string;
  text: string;
  /** Cannot move, attack or cast. */
  stun?: boolean;
  /** Cannot move (can still attack). */
  root?: boolean;
  speedMult?: number;
  damageMult?: number;
  damageTakenMult?: number;
  /** Damage per second to the one it is on while it lasts (burning; v0.58.3), dealt every half second and counted as the applier's. */
  dot?: number;
}
export interface SkillParams {
  radius?: number;
  duration?: number; // ticks (seconds in the source)
  damageMult?: number;
  speedMult?: number;
  damageTakenMult?: number;
  regen?: number; // hp per second while the buff lasts
  burnRadius?: number;
  burnDps?: number;
  delay?: number; // ticks (seconds in the source)
  damage?: number;
  friendlyFire?: number;
  buildingMult?: number;
  /** Statuses (and skill buffs carrying them): cannot act / cannot move. */
  stun?: number;
  root?: number;
  /** Any other number an "effects" skill names ($key). */
  [key: string]: number | undefined;
}
export interface SkillDef {
  name: string;
  /** One line for players and agents (English: agents read it). */
  text: string;
  kind: SkillKind;
  target: SkillTarget;
  range: number;
  cooldown: number; // ticks (seconds in the source)
  /** Hero level that unlocks it. */
  unlock: number;
  p: SkillParams;
  /** kind "effects": what happens, in order. */
  /** A weapon (follow view): fired by holding the trigger, switched with the others; the game itself treats it as any skill. */
  weapon?: boolean;
  /**
   * Something picked up to use when it is needed (v0.61: the stasis field), not a gun: it is not
   * put in the hero's hand when taken, and a crate walked over does not replace it while it has uses left.
   */
  item?: boolean;
  effects?: Effect[];
  /** kind "effects": seconds of wind-up before it goes off (the caster stands still). */
  windup?: number;
  /** Picture only (v0.63): the clip of the caster's model that plays when it is used, when that is not named after the skill. */
  anim?: string;
  /** Picture only (v0.64): the colour its bolts, blasts and aiming marks are drawn in ("#rrggbb"), so skills can be told apart. */
  color?: string;
  /**
   * Picture only (v0.64.1): a look of its own. "beam": its shot is drawn as a beam along the whole line it flies,
   * as wide as what it hits (a wide projectile gets this anyway). "flame": its cone is a rolling jet of fire.
   */
  look?: 'beam' | 'flame';
}

/** A talent adds to or multiplies numbers of the hero ('hero') or of one of its skills (skill id). */
export interface TalentDef {
  name: string;
  text: string;
  mods: { on: string; key: string; add?: number; mul?: number }[];
  /**
   * More that happens when a skill of the hero hits (v0.58.2): these effects are added to every
   * hit of skill `on` (each projectile or area of it that deals damage), e.g. setting the ground
   * alight, a stun, a mark. `$name` numbers come from the skill's own (talent-changed) numbers.
   */
  hits?: { on: string; effects: Effect[] }[];
  /**
   * Taking it again would add nothing (v0.60.4: its hits set a state that does not pile up, such
   * as alight or stunned): a hero that has it is not offered it again in a mission.
   */
  once?: boolean;
}

export interface HeroDef {
  /** Skills in slot order. */
  skills: string[];
  /** Talent choices offered at these levels: two options, or three (v0.63). */
  talents: Record<number, string[]>;
  /** The faction that may pick it (a key of `factions`; absent: the first). */
  faction?: string;
}

export interface HeroRules {
  /** Total XP needed for each level (index = level - 1). */
  levels: number[];
  /** Per level above 1: hp and damage grow by this fraction of the base. */
  growth: number;
  xpRadius: number;
  xpPerCost: number;
  heroBase: number;
  heroPerLevel: number;
  respawnBase: number; // ticks (seconds in the source)
  respawnPerLevel: number; // ticks (seconds in the source)
  autoPickAt: number; // ticks (seconds in the source)
  dashMax: number; // ticks (seconds in the source)
  /** No shared dodge roll (v0.64, lane games: each hero has its own way of moving or guarding itself). */
  noRoll?: boolean;
}

export interface Economy {
  startResources: number;
  baseIncomePerSec: number;
  pointIncomePerSec: number;
  popCap: number;
  maxQueue: number;
}

export interface CaptureRules {
  radius: number;
  /** Progress needed (ticks of one unit). */
  max: number;
  /** At most this many units speed it up. */
  maxRatePerTick: number;
}

export interface Content {
  id: string;
  name: string;
  version: number;
  economy: Economy;
  capture: CaptureRules;
  /** Most buildings may go up within this distance of the HQ... */
  buildRadius: number;
  /** ...or anywhere within this distance of a point you own. */
  zoneRadius: number;
  /** Your units inside the zone of a point you own slowly heal once out of combat (none if absent). */
  pointHeal?: { perSecond: number; calm: number }; // calm: ticks (seconds in the source)
  startUnits: UnitType[];
  units: Record<UnitType, UnitDef>;
  buildings: Record<BuildingType, BuildingDef>;
  skills: Record<string, SkillDef>;
  talents: Record<string, TalentDef>;
  heroes: Record<HeroId, HeroDef>;
  heroRules: HeroRules;
  statuses: Record<string, StatusDef>;
  /** Destructible obstacles a map can place. */
  props: Record<string, PropDef>;
  grounds: Record<string, GroundDef>;
  /** Hero ids in pick order (the first is the default). */
  heroIds: HeroId[];
  /** The building type that is a side's HQ (main: true); with several factions, the first one's. */
  hq: BuildingType;
  /** Sides' kits by id (always at least one: a content without any gets one holding everything). */
  factions: Record<string, FactionDef>;
  /** Faction ids in order (the first is the default). */
  factionIds: string[];
  /** Stable hash of the source; replays record it. */
  hash: string;
  /** The source it was compiled from (replays of non-default content carry it). */
  source: ContentSource;
}

/** The JSON file: like Content, with times in seconds and capture speed in plain terms. */
export interface ContentSource {
  $schema?: string;
  id: string;
  name: string;
  version: number;
  notes?: string;
  economy: Economy;
  capture: { radius: number; oneUnitSeconds: number; maxUnits: number };
  buildRadius: number;
  zoneRadius: number;
  pointHeal?: { perSecond: number; calm: number };
  startUnits: UnitType[];
  units: Record<string, UnitDef>;
  buildings: Record<string, BuildingDef>;
  skills: Record<string, SkillDef>;
  talents: Record<string, TalentDef>;
  heroes: Record<string, HeroDef>;
  heroRules: HeroRules;
  statuses?: Record<string, StatusDef>;
  props?: Record<string, PropDef>;
  /** How the floor looks in different places (squad missions; a map without any uses plain sand). Picture only. */
  grounds?: Record<string, GroundDef>;
  /** Sides (v0.60), in order (the first is the default). Absent: one faction holding every building and hero. */
  factions?: Record<string, { name: string; startUnits?: UnitType[]; text?: string }>;
}

/** Marks scattered on a ground (count per tile = density). */
export const GROUND_MARKS = ['speck', 'tuft', 'pebble', 'crack', 'stain', 'rivet', 'bubble', 'vein', 'scratch'] as const;
/** A pattern laid over the whole ground. */
export const GROUND_PATTERNS = ['plates', 'grate', 'cells', 'stripes'] as const;

/**
 * A floor's look, drawn by the game from this recipe (no picture files): a base colour, soft
 * patches, an optional pattern, and scattered marks. Purely how it looks; it changes nothing in play.
 */
export interface GroundDef {
  name: string;
  /** "#rrggbb". */
  base: string;
  /** Soft blotches of these colours over the base. */
  patches?: string[];
  pattern?: { kind: (typeof GROUND_PATTERNS)[number]; color: string; light?: string; /** tiles */ size?: number };
  marks?: { kind: (typeof GROUND_MARKS)[number]; color: string; /** per tile, 0..3 */ density: number; /** tiles */ size?: number }[];
}

/** A destructible obstacle (rock pile, cover): blocks movement and shots until destroyed. */
/** A creature's behaviour (squad missions). Numbers are tiles unless said. */
export interface CreatureDef {
  /** swarm: waits for its pack, then charges together; spitter: keeps its distance and lobs its ability;
   *  lurker: lies buried (seen only up close), bursts out when an enemy comes near or it is hurt;
   *  hunter: always knows where the squad is and goes for the nearest hero;
   *  bloater: runs at the nearest hero and, within `trigger`, swells and bursts (its ability; it is gone after);
   *  brute: holds the area round where it stands (`guard` tiles), hits with its ability, and `close` when one is right by it;
   *  turret: does not move; fires its ability `volley` times in a row, `gap` seconds apart, at the hero it sees. */
  kind: 'swarm' | 'spitter' | 'lurker' | 'hunter' | 'bloater' | 'brute' | 'turret';
  /** One plain sentence for the player the first time it shows up (a campaign briefing's card; v0.60). */
  tip?: string;
  /** A skill (effects) it uses: the spitter's lob, the lurker's burst. */
  ability?: string;
  /** swarm: how many together before charging, and how close counts as together. */
  gather?: number;
  near?: number;
  /** spitter: the distance it keeps from heroes. */
  keep?: number;
  /** lurker: comes after heroes this close (underground); bursts out from a spot no hero sees when one is
   *  within `trigger` of it (its ability lands on the hero after a warning). With no unseen spot, it waits. */
  trigger?: number;
  sense?: number;
  /** spitter-like: only uses its ability on a hero it has a clear straight line to (cover stops its shot). */
  line?: boolean;
  /** How it is drawn, if not as its kind (e.g. "stinger"). */
  look?: string;
  /** A skill (effects) that goes off where it falls (a bloater bursting when shot). */
  onDeath?: string;
  /** brute: tiles round its spot it keeps to. */
  guard?: number;
  /** brute: another skill for a hero this close (a stomp when one is right by it). */
  close?: { skill: string; within: number };
  /** turret: shots in a row, and seconds between them. */
  volley?: number;
  gap?: number;
  /** Squad XP when it falls (squad missions with growth; v0.55). */
  xp?: number;
  /**
   * How hard it is to stun or throw about, 0..1 (v0.61; big creatures): a stun lasts and a
   * knockback carries (1 - sturdy) as much, and what is left under a fifth of a second or a
   * sixth of a tile does nothing at all (so a light hit does not even make it flinch).
   */
  sturdy?: number;
  /**
   * A hard front (v0.55.2): damage from in front is multiplied by `front`, from behind by `back`;
   * it turns toward its target only slowly (`turn`: about the seconds to turn round), not while stunned.
   */
  armor?: { front: number; back: number; turn: number };
  /** As its hp falls below each share (in order), it calls `summon.count` of `summon.type` round it. */
  phases?: { below: number; summon?: { type: string; count: number } }[];
}

export interface PropDef {
  name: string;
  w: number;
  h: number;
  hp: number;
  /** Takes no damage (a door that only opens by the mission, a wall piece). */
  unbreakable?: boolean;
  /** Goes off when it breaks (a gas canister): effects at its middle; an area with who "all" hurts everyone. */
  onBreak?: Effect[];
  /** A creature nest (squad missions): waves come out of it while it stands; breaking it stops them. */
  nest?: boolean;
  /**
   * Low (waist-high cover, a crate, a rock pile; v0.57): a shooter right behind it fires over it,
   * while shots from further off stop at it. Explosions on the far side do not reach past it.
   */
  low?: boolean;
  /** The ground around it looks like this (a ground id) out to `radius` tiles while it stands (a hive's creep). */
  creep?: { ground: string; radius: number };
  /** Squad XP when it breaks (squad missions with growth; v0.55). */
  xp?: number;
  /**
   * Supplies it leaves where it breaks (squad missions; v0.55.1): the first hero over them gets
   * `upgrade` more upgrades to choose (with squad growth) and `heal` of its max hp back.
   */
  drop?: { name: string; upgrade?: number; heal?: number; weapons?: { skill: string; shots: number }[] };
}
