import type { BuildingType, Content, HeroId, SkillParams, Stance, UnitType } from './config';
import type { Effect } from '../content/types';

export type PlayerId = number;
export type EntityId = number;

export interface Vec {
  x: number;
  y: number;
}

/** Terrain: 0 = ground, 1 = blocked (rock). */
export interface GameMap {
  width: number;
  height: number;
  terrain: Uint8Array;
  /** Start positions (HQ top-left tile) per player. */
  starts: Vec[];
  /** Capture point centers. */
  points: Vec[];
  /** Set for maps loaded from a map file (src/maps); generated maps have none. */
  file?: { id: string; name: string; hash: string; source: unknown };
  /** How the floor looks where (ground ids from content `grounds`, an index per tile); picture only. */
  ground?: { names: string[]; tiles: Uint8Array };
}

export type Order =
  | { type: 'idle' }
  | { type: 'move'; x: number; y: number }
  | { type: 'attackMove'; x: number; y: number }
  | { type: 'attack'; targetId: EntityId }
  /** Go to a spot inside the point's circle and capture it; fights back if enemies come close. */
  | { type: 'capture'; pointId: EntityId; x: number; y: number }
  /** Hold a post: fight enemies that come within `radius` of it, chase no further, then return. */
  | { type: 'guard'; x: number; y: number; radius: number; auto?: boolean }
  /** Walk straight in a direction (unit vector) until told otherwise: direct (ARPG) control. No pathfinding; walls slide. */
  | { type: 'steer'; dx: number; dy: number; ax?: number; ay?: number; autoFire?: boolean; pace?: number }
  /** Wounded: fall back to a haven (own point, else hq) without fighting, heal, then `resume`. Given by the unit itself. */
  | { type: 'retreat'; x: number; y: number; resume: Order | null }
  /** A squad mission: go to a mission spot and work it (flip a switch, plant the bomb). No shooting meanwhile. */
  | { type: 'interact'; objectiveId: EntityId; x: number; y: number; reach: number }
  /**
   * Out of the way of a blast it saw coming (or a pool on the ground): step to a safe spot, wait
   * there until `until`, then go back to `resume`. Given by the unit's instincts (squad heroes).
   */
  | { type: 'dodge'; x: number; y: number; until: number; resume: Order | null }
  /**
   * Shoot a thing down (an obstacle: a nest, a gas canister): get within reach of it, and its
   * weapons fire at it whenever nothing alive is closer to deal with (squad heroes' instincts).
   */
  | { type: 'breakProp'; propId: EntityId; x: number; y: number };

export interface Unit {
  id: EntityId;
  type: UnitType;
  owner: PlayerId;
  x: number;
  y: number;
  hp: number;
  /** Creatures: stronger each time a hunter comes back (hp and damage times this). */
  power?: number;
  /** A lurker lying buried: does nothing, seen only up close. */
  burrowed?: boolean;
  /** Creatures: what the behaviour is doing (swarm: gather or rush). */
  mode?: 'gather' | 'rush';
  /** Creatures: tick its ability is ready again. */
  abilityAt?: number;
  order: Order;
  /** Current engagement target (from attack order or auto-acquire). */
  targetId: EntityId | null;
  cooldown: number;
  path: Vec[] | null;
  pathIndex: number;
  /** Where the current path leads; used to decide when to re-path. */
  pathGoal: Vec | null;
  repathCooldown: number;
  /** Ticks without getting closer to the end of the current path. */
  stuckTicks: number;
  /** Closest distance reached to the end of the current path. */
  bestDist: number;
  stance: Stance;
  /** Detachment this unit belongs to; null = under the side's lead. */
  detachment: EntityId | null;
  /** Body radius (from its type; kept here so geometry needs no content lookup). */
  radius: number;
  /** Last tick it hit something or was hit (medic stations heal only units out of combat). */
  lastCombat: number;
  /** Where the one that last hurt it stood, and when (instincts turn to look). */
  hurtBy?: { x: number; y: number; tick: number; by?: PlayerId; id?: EntityId };
  /** Who last threw a blast it had to step out of, from where, and when (it shoots that one first). */
  shelledBy?: { id: EntityId; x: number; y: number; tick: number };
  /** The nest (an obstacle id) it came out of (each nest keeps only so many out at once). */
  home?: EntityId;
  /**
   * A creature's job when it sees no hero (squad missions, v0.47): guard its nest, wander near
   * its crevice, go with its pack to where the squad was last noticed, or follow a leader.
   */
  task?: 'guard' | 'wander' | 'pack' | 'escort';
  /** Its pack (Mission.packs), its crevice (Mission.crevices index), the leader it follows. */
  pack?: number;
  crevice?: number;
  leader?: EntityId;
  /** Creatures that hold a spot (a brute's room, a mortar's nest): where they keep to. */
  post?: Vec;
  /** An armoured creature: where its hard front faces (turns slowly; v0.55.2), and the hp phases it has passed. */
  face?: Vec;
  phase?: number;
  /** A squad hero down, not dead (v0.58.1): it dies at `until` unless a teammate gets it up first (`progress` ticks of help). */
  downed?: { until: number; progress: number };
  /** A dodge roll (v0.59): nothing hurts it before this tick; it is in the roll before `rollUntil`. */
  guardUntil?: number;
  rollUntil?: number;
  /** Sent by a step's waves (the step's index; v0.56.2). */
  stepWave?: number;
  /** A hero carrying a mission's cargo (its objective id): it cannot fire and walks slower. */
  carrying?: EntityId;
  /** A lane troop (lanes.ts): the lane it walks, and the waypoint of that lane it is heading for. */
  lane?: number;
  laneAt?: number;
  /** Its place in its row: tiles across the lane from the lane's middle (v0.64; it marches keeping it). */
  laneOff?: number;
  /**
   * A hero's attack target (lock.ts, v0.63): its main weapon fires at this whenever it is ready and
   * in reach. `own`: chosen by a `target` command (kept while walking); otherwise taken by itself
   * when hit while standing still. `px`,`py`: where the target was last tick (to lead a moving one).
   */
  lock?: { id: EntityId; own: boolean; px: number; py: number };
  /** A bloater swelling: it bursts (and is gone) at this tick. Already burst: popped. */
  popAt?: number;
  popped?: boolean;
  /** A mortar firing a volley: shots left, when the next goes, at whom. */
  volley?: { left: number; next: number; target: EntityId };
  /** Timed effects from skills (sorted by skill name; one per skill). */
  buffs: Buff[];
  /** A hero charging an enemy (skill kind "dash"). */
  dash: { targetId: EntityId; damage: number; speedMult: number; until: number } | null;
  /** Moved by force (knockback) or by its own skill (an effects dash): per-tick step, ticks left, what follows. */
  push: { vx: number; vy: number; left: number; then: PendingEffects | null } | null;
  /** Winding up a skill: stands still and does nothing else until this tick. */
  busyUntil: number;
  /** The way it faces (unit vector): where it last walked, aimed or shot. Matters for units that see in a cone. */
  fx: number;
  fy: number;
}

/** Effects waiting to happen: a thrown grenade in the air, a fuse, a wind-up, a dash's ending. */
export interface PendingEffects {
  id: EntityId;
  /** What it is, for the picture: a lob in the air, an area about to go off, a skill being wound up. */
  kind: 'lob' | 'area' | 'cast' | 'then';
  /** A blow wound up from the caster's body (a slam, a sweep): knocking the caster back or stunning it calls it off (v0.59). */
  windup?: boolean;
  owner: PlayerId;
  casterId: EntityId;
  skill: string;
  at: number;
  /** Where it happens, and the aim (unit vector). */
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** The skill's target point. */
  px: number;
  py: number;
  /** The skill's reach when it was cast. */
  range: number;
  /** A lob's start (for its flight). */
  fromX?: number;
  fromY?: number;
  born: number;
  /** For an area: its shape, to show the warning. */
  shape?: { shape: 'circle' | 'cone' | 'line'; radius: number; angle?: number; width?: number };
  effects: Effect[];
}

/** A shot in flight (effects "projectile"). */
export interface Missile {
  id: EntityId;
  owner: PlayerId;
  casterId: EntityId;
  skill: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** Tiles per tick, tiles still to fly, hit radius. */
  step: number;
  left: number;
  width: number;
  pierce: boolean;
  /** Units already hit (pierce). */
  hit: EntityId[];
  /** Where it was fired from (a low obstacle right by it does not stop it; v0.57). */
  ox?: number;
  oy?: number;
  onHit: Effect[];
  onEnd: Effect[];
}

/** A destructible obstacle on the map: blocks movement and shots until destroyed. */
export interface Prop {
  id: EntityId;
  type: string;
  tx: number;
  ty: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
}

export interface Buff {
  skill: string;
  until: number;
  p: SkillParams;
  /** Who put it on (a status that hurts over time counts as their damage). */
  by?: EntityId;
}

/** A player's hero: progress survives the body's death. */
export interface HeroState {
  id: HeroId;
  level: number;
  xp: number;
  /** Chosen talent ids, in the order taken. */
  talents: string[];
  /** The living body, if any. */
  unitId: EntityId | null;
  /** Tick it comes back at the HQ (while dead). */
  respawnAt: number | null;
  /** Per skill slot: tick it is ready again. */
  readyAt: number[];
  /**
   * Skills with a magazine (`p.mag`; v0.58): shots left per slot (absent: full), and the tick each
   * slot's reload is done (while reloading, its shots left are 0).
   */
  ammo?: number[];
  reloadAt?: number[];
  /** A special weapon picked up in a squad mission (v0.58.2): an extra skill slot after the hero's own, until its shots run out. */
  special?: { skill: string; shots: number };
  /** Tick its next dodge roll is ready (v0.59). */
  rollAt?: number;
  /** A squad mission's upgrades on offer now (pick one), and how many level-ups are still owed one (v0.55). */
  offers?: string[];
  owed?: number;
}

/** A delayed area hit (skill kind "strike"). */
export interface Strike {
  id: EntityId;
  owner: PlayerId;
  skill: string;
  x: number;
  y: number;
  at: number;
  radius: number;
  damage: number;
  friendlyFire: boolean;
  buildingMult: number;
}

/** A group of units handed to a sub-agent, with a mission and a share of the side's order budget. */
export interface Detachment {
  id: EntityId;
  owner: PlayerId;
  name: string;
  mission: string;
  /** Percent (0–100) of the side's order budget. */
  share: number;
}

export interface Building {
  id: EntityId;
  type: BuildingType;
  owner: PlayerId;
  tx: number; // top-left tile
  ty: number;
  w: number;
  h: number;
  hp: number;
  /** Ticks of construction done; complete when >= def.buildTime. */
  built: number;
  complete: boolean;
  queue: UnitType[];
  produceProgress: number;
  /** A hatching building (def.hatch): ticks each egg of `queue` has been hatching (same order). */
  eggs?: number[];
  rally: Vec | null;
  /** The capture point whose zone it was built in (null: built by the HQ). */
  pointId: EntityId | null;
  /** Towers: ticks until it can shoot again, and what it is shooting. */
  cooldown: number;
  targetId: EntityId | null;
}

export interface CapturePoint {
  id: EntityId;
  x: number;
  y: number;
  owner: PlayerId | null;
  /** Player currently holding the progress bar (owner or capturer). */
  progressOwner: PlayerId | null;
  progress: number;
}

export interface Player {
  id: PlayerId;
  resources: number;
  alive: boolean;
  hero: HeroState | null;
  /** The side this player is on (head-to-head: its own id; a squad shares one). */
  team: number;
  /** Its faction (a key of content.factions; v0.60). */
  faction: string;
  /** Larvae in its pool and ticks gathered toward the next (factions whose HQ hatches; v0.60). */
  larvae?: number;
  larvaProgress?: number;
}

/** What a player last saw of an enemy building (shown under fog). */
export interface BuildingMemory {
  id: EntityId;
  type: BuildingType;
  owner: PlayerId;
  tx: number;
  ty: number;
  w: number;
  h: number;
}

export interface ShotEvent {
  shooterId: EntityId;
  targetId: EntityId;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  melee: boolean;
  /** A strike landing: blast radius at (x1, y1). */
  blast?: number;
  /**
   * Effects skills, for the picture: "cast" (a hero starts a skill; x2,y2 = aim point),
   * "area" (a shape goes off at x1,y1 toward x2,y2), "impact" (a shot hits at x2,y2).
   */
  fx?: 'cast' | 'area' | 'impact';
  skill?: string;
  shape?: 'circle' | 'cone' | 'line';
  r?: number;
  /** Cone: full angle in degrees. Line: width. */
  angle?: number;
  width?: number;
}

/** One thing to do on a squad mission. */
export interface MissionObjective {
  id: EntityId;
  /**
   * switch: held together with the other switches of its step to open doors; bomb: plant it;
   * extract: everyone gets here; hold: keep a hero in the zone (no creature in it) until the time
   * is up; cargo: pick it up and carry it to the `drop`; sample: walk over it; hunt: these
   * creatures fall (v0.55); survive: stay alive until the time is up (v0.60; nothing to stand on).
   */
  kind: 'switch' | 'bomb' | 'extract' | 'hold' | 'cargo' | 'drop' | 'sample' | 'hunt' | 'survive';
  /** Which step of the mission it belongs to (only that step's objectives can be worked). */
  step: number;
  /** cargo: the hero carrying it (0: on the ground). */
  carrier?: EntityId;
  /** hunt: the creatures to bring down. */
  targets?: EntityId[];
  x: number;
  y: number;
  /** How close a hero must stand. */
  radius: number;
  /** Ticks of work needed (switch, bomb). */
  hold: number;
  /** Ticks of work done. */
  progress: number;
  /** The hero working it now (0: nobody), and its hp then (taking damage slows the work). */
  by: EntityId;
  byHp: number;
  /** Until this tick the work goes at half speed: the worker was hit (v0.48). */
  slowUntil: number;
  done: boolean;
}

export interface Mission {
  /**
   * What the current step is about (door: switches; bomb: plant it; extract: get out; hold:
   * hold a zone; carry: carry cargo; hunt: bring down creatures; collect: pick up samples).
   */
  phase: MissionPhase;
  /** The level's steps in order (each: what it is and what to tell the squad), and the current one. */
  steps: { do: LevelStep['do']; text: string; opens?: string; waves?: LevelStep['waves'] }[];
  /** When the current step started, for its waves, and how many it has sent (v0.56.2). */
  stepAt?: { step: number; tick: number; sent: number };
  step: number;
  /** Doors by group (layout character): opened by a switches step. */
  doorGroups: Record<string, EntityId[]>;
  objectives: MissionObjective[];
  /** The squad's seats (one hero each) and the creatures' seat. */
  squad: PlayerId[];
  creatures: PlayerId;
  hero: string;
  /** Ticks a fallen hero waits before coming back next to a teammate. */
  respawn: number;
  /** Ticks from planting to the blast. */
  bombTimer: number;
  /** Tick the bomb goes off (once planted). */
  bombAt: number | null;
  /** Seats played by a person: their heroes get no instincts (they move them). The first one leads. */
  humans: PlayerId[];
  /** The mission's clock is running (see Level.waitForOrders); until then nextWave and boss.at count from its start. */
  begun: boolean;
  /** Where creatures come from (nests), the waves' settings in ticks, and the next wave. */
  nests: Vec[];
  /** How many built nests (obstacles marked `nest`) the level started with. */
  builtNests: number;
  waves: { first: number; every: number; size: number; cap: number; kinds: string[]; extractEvery: number; perNest: number; rallyAt: number } | null;
  nextWave: number;
  /** Ticks a hit slows work on a switch or the bomb. */
  hurtSlow: number;
  /** Where the creatures last noticed the squad (seen, heard firing, hurt by it), and when (v0.47). */
  lastSeen: { x: number; y: number; tick: number } | null;
  /** Packs out of a nest: where they are going, since when, and until when they search there. */
  packs: { id: number; x: number; y: number; at: number; searchUntil: number | null }[];
  nextPack: number;
  /** The newest sighting a pack has already searched (no pack is sent after it again). */
  searched: number;
  /** Cracks in the ground that let out a few wandering creatures now and then (ticks; v0.47). */
  crevices: Vec[];
  creviceWaves: { every: number; size: number; cap: number; kinds: string[] } | null;
  nextCrevice: number;
  /** The hunter: its settings in ticks, the unit now on the field, when it comes (back), how often it fell. */
  boss: { type: string; back: number; grow: number; unitId: EntityId | null; at: number | null; falls: number } | null;
  /** Supplies on the ground (what left them: a prop type), and the last ones taken (v0.55.1). */
  pickups?: { id: EntityId; kind: string; x: number; y: number }[];
  taken?: { by: PlayerId; kind: string; tick: number };
  /** Heroes go down before they die (ticks: how long they last down, how long a teammate takes to get them up; v0.58.1). */
  downed?: { bleed: number; revive: number };
  /** Squad XP and level for this mission only (v0.55; see Level.growth). */
  growth?: { xp: number; level: number; levels: number[]; pool: string[]; step: number };
  /** Creatures each squad seat brought down (index: place in `squad`; the last hit counts; v0.60). */
  tally: { kills: number[] };
  /** Teammates leave what is in front of the leader to the leader (see Level.leaderFirst). */
  leaderFirst?: boolean;
}

/**
 * A hand-made squad mission level (levels/*.json), one character per tile:
 * `#` rock, `.` floor, `1`–`4` the heroes' starts, `S` a switch, `D` a door tile, `B` the bomb
 * site, `X` the way out, `r` `c` `x` obstacles (rocks, cover 2 wide, crate), `n` a nest, and any
 * character listed in `creatures` a creature of that type.
 */
export type MissionPhase = 'door' | 'bomb' | 'extract' | 'hold' | 'carry' | 'hunt' | 'collect' | 'survive' | 'won' | 'lost';

/**
 * One step of a level's mission (v0.55), done in order. `at`/`to`/`target`: layout characters
 * (defaults: switches S opening doors D, bomb B, extract X, hold Z, carry K to Y, collect Q).
 * `text`: what the squad is told when the step starts (plain words; a default otherwise).
 */
export interface LevelStep {
  do: 'switches' | 'bomb' | 'hold' | 'carry' | 'hunt' | 'collect' | 'extract' | 'survive';
  at?: string;
  to?: string;
  /** hunt: the layout character of the creatures to bring down. */
  target?: string;
  /** switches: the door group (layout character) they open. */
  opens?: string;
  /**
   * hold: seconds to hold the zone; its radius in tiles (default 3). collect: seconds to take each
   * sample (0: walk over it). survive (v0.60): seconds to stay alive; then the next step (nothing
   * to stand on or work: its `waves` are the point, and they come for whichever hero is nearest).
   */
  /**
   * While this step runs (v0.56.2): every `every` seconds `size` creatures (of `kinds`) come out
   * of the hidden spots and cracks (`n`, `v`) out of sight and charge its spot; at most `cap`
   * of them out at once (default 3 × size).
   */
  waves?: { every: number; size: number; kinds: string[]; cap?: number };
  seconds?: number;
  radius?: number;
  text?: string;
}

export interface Level {
  /**
   * Supplies lying on the ground from the start: a layout character → the prop type whose `drop`
   * says what they give (v0.60.2). Not given: `{ W: 'arms' }`, as before.
   */
  supplies?: Record<string, string>;
  name: string;
  /** The mission, step by step (v0.55). Absent: switches (if any), the bomb, then the way out. */
  steps?: LevelStep[];
  /**
   * Squad growth in this level only (v0.55): squad XP needed for each level (index = level - 1,
   * so it starts at 0), XP for each step done, and the upgrades (talent ids) offered three at a
   * time. Bugs give their `creature.xp`, obstacles their `xp` (a hive). `kit` (v0.60): talents
   * every hero has from the start of this level.
   */
  growth?: { levels: number[]; step?: number; pool: string[]; kit?: string[] };
  /**
   * With a person leading (v0.60): teammates do not pick, by themselves, bugs that are in front
   * of the leader and not yet close to anyone: those are the leader's to shoot. Off while the
   * leader is down or badly hurt. Absent: teammates shoot whatever they see, as before.
   */
  leaderFirst?: boolean;
  /** A one-round game (menus and the end screen only: a score, a best list, "again"; v0.60). */
  arcade?: boolean;
  /** A hero brought to 0 hp goes down first (v0.58.1): seconds it lasts down, seconds a teammate next to it takes to get it up. */
  downed?: { bleed: number; revive: number };
  /** One or two plain sentences for the level list: what is special here. */
  brief?: string;
  /** The squad's hero (all four the same for now). */
  hero: string;
  /** Creatures placed on the map: layout character → unit type (e.g. "m": a swarm creature). */
  creatures: Record<string, string>;
  /** Fresh creatures over time from the nests (`n`), out of the squad's sight. */
  waves?: { first: number; every: number; size: number; cap: number; kinds: string[]; extractEvery?: number; perNest?: number; rallyAt?: number };
  /** Crevices (`v`): every so often a few creatures crawl out of each and wander near it, at most `cap` per crevice. */
  crevices?: { first: number; every: number; size: number; cap: number; kinds: string[] };
  /** A hunter that comes for the squad, and comes back stronger each time it falls. */
  boss?: { type: string; after: number; back: number; grow: number };
  /**
   * The mission's clock (waves, the hunter) waits for the squad to start it (a `startMission`
   * command, or the first `interact`): the leader gives orders first. Creatures placed on the
   * map are there from the start all the same.
   */
  waitForOrders?: boolean;
  /** Seconds a hit slows a switch or the bomb to half speed (default 1.5; v0.48). */
  hurtSlow?: number;
  /**
   * How the floor looks (content `grounds`; picture only): `default` everywhere, and in
   * `layout` (same size as the level's) each character listed in `key` is that ground.
   */
  ground?: { default: string; key?: Record<string, string>; layout?: string[] };
  /** Seconds. */
  respawn: number;
  switchHold: number;
  bombHold: number;
  bombTimer: number;
  /** Tiles: how close to stand to a switch, the bomb site, the way out. */
  reach: { switch: number; bomb: number; extract: number };
  layout: string[];
}


/**
 * A lane game's level (levels/lane-*.json, docs/hero-lanes.md), one character per tile: `#` rock,
 * `.` floor, a digit a hero's start, and each character of `structures` one tile of that building's
 * footprint. The map is point-symmetric: whatever stands at (x, y) stands at (W-1-x, H-1-y) too,
 * and each one belongs to the side whose base is nearer.
 */
export interface LaneLevel {
  name: string;
  /** One or two plain sentences for the start screen. */
  brief?: string;
  /** Who made it, and when (docs/briefs: every outsourced piece is signed). */
  by?: string;
  date?: string;
  symmetry: 'point';
  /**
   * The heroes: `roster` gives each side's, by place (the same for both sides; v0.64), `hero` is
   * what every place without one plays; `heroes` is how many each side has (starts `1`..`n`).
   */
  hero: string;
  roster?: string[];
  heroes: number;
  /** Layout character → building type, and what it is on its lane (the base is nobody's lane). */
  structures: Record<string, { type: string; role: 'tower' | 'fort' | 'base' }>;
  /**
   * The lanes: tile-centre waypoints from side 0's base to side 1's (side 1's troops walk them
   * backwards). The set is point-symmetric: each lane mirrored and reversed is a lane of the set.
   */
  lanes: { name: string; path: [number, number][] }[];
  /**
   * Troops: every `every` seconds each side sends `troops` down every lane (the first after
   * `first`), each kind a row abreast across the lane, the first kind in front (v0.64);
   * `first`); every `siegeEvery`-th wave brings `siege` too. Each wave is `grow` stronger than the
   * last (hp and damage), so a game cannot go on for ever. `leash`: tiles from its lane a troop
   * follows a target before it lets go.
   */
  waves: { first: number; every: number; troops: { type: string; count: number }[]; siege?: { type: string; count: number }; siegeEvery?: number; grow: number; leash: number };
  /**
   * Rules in numbers: `skillGrowth` is how much harder a hero's skills hit per level above 1;
   * `callForHelp` the seconds a tower remembers an enemy hero that hurt one of its own heroes
   * in its reach (it shoots that hero first).
   */
  rules: { skillGrowth: number; callForHelp: number };
  /** How the floor looks (as in a squad level; picture only). */
  ground?: Level['ground'];
  layout: string[];
}

/** One side of a lane game: its heroes' seats, the seat its troops and buildings belong to, where its heroes come back. */
export interface LaneSide {
  heroes: PlayerId[];
  army: PlayerId;
  spawn: Vec;
  /** Where each hero seat starts (and comes back), in `heroes` order. */
  starts: Vec[];
}

/** A building of a lane game: whose, on which lane (-1: the base), and how far out (0: the outermost). */
export interface LaneStructure {
  id: EntityId;
  side: number;
  lane: number;
  tier: number;
  role: 'tower' | 'fort' | 'base';
}

/** A lane game in progress (GameState.lanes). */
export interface Lanes {
  name: string;
  hero: string;
  /** Each side's heroes by place (seat `i` of side 0 and of side 1 play `roster[i]`). */
  roster: string[];
  sides: [LaneSide, LaneSide];
  /** `mirror`: the lane that is this one's mirror image (side 1's troops on it are side 0's on this one, mirrored). */
  lanes: { name: string; path: Vec[]; mirror: number }[];
  structures: LaneStructure[];
  /** Where each building stands (its middle) and what it is, by id: kept after it falls (the map shows the ruin). */
  at: Record<number, { x: number; y: number; type: string }>;
  /** The waves' settings in ticks, the next wave's tick, how many have gone. */
  waves: { every: number; troops: { type: string; count: number }[]; siege: { type: string; count: number } | null; siegeEvery: number; grow: number; leash: number };
  nextWave: number;
  wave: number;
  rules: { skillGrowth: number; callForHelp: number };
  /** Seats played by a person: their heroes get no instincts (they move them). */
  humans: PlayerId[];
  /** The side that won (null: both bases fell in the same tick), once it is over. */
  winner?: number | null;
  /** Per side: troops, heroes and buildings of the other side brought down. */
  tally: { troops: number[]; heroes: number[]; structures: number[] };
  /** When each side's first building fell (ticks; for measuring). */
  firstFall: (number | null)[];
}

export interface GameState {
  mode: string;
  /** The game's content (units, buildings, heroes, economy...), fixed for the whole game. */
  content: Content;
  tick: number;
  seed: number;
  rngState: number;
  nextId: number;
  map: GameMap;
  /** Building id per tile, 0 if none. */
  occupancy: Int32Array;
  players: Player[];
  units: Unit[]; // always sorted by id
  buildings: Building[]; // always sorted by id
  points: CapturePoint[];
  detachments: Detachment[]; // sorted by id
  /** Strikes on their way down (sorted by id). */
  strikes: Strike[];
  /** Effects skills: shots in flight and effects waiting to happen (sorted by id). */
  missiles: Missile[];
  pending: PendingEffects[];
  /** Destructible obstacles (sorted by id); their tiles are in `occupancy` too. */
  props: Prop[];
  /** Heroes are on in this game (auto-picked at HERO_RULES.autoPickAt). */
  heroes: boolean;
  /** A test area (sandbox.ts): nobody wins or loses, heroes come back at their start. */
  sandbox?: boolean;
  /** A squad mission (mission.ts): its objectives, and how it is won or lost. */
  mission?: Mission;
  /** A lane game (lanes.ts, v0.63): two sides of heroes, troops walking lanes, towers, forts and bases. */
  lanes?: Lanes;
  /** Per player: 0 unexplored, 1 explored, 2 visible now. */
  vision: Uint8Array[];
  memory: Map<EntityId, BuildingMemory>[];
  /** Events produced during the last tick. */
  events: ShotEvent[];
  winner: PlayerId | null;
  over: boolean;
}
