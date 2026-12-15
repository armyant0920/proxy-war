import type { BuildingType, Stance, UnitType } from './config';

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
}

export type Order =
  | { type: 'idle' }
  | { type: 'move'; x: number; y: number }
  | { type: 'attackMove'; x: number; y: number }
  | { type: 'attack'; targetId: EntityId }
  /** Go to a spot inside the point's circle and capture it; fights back if enemies come close. */
  | { type: 'capture'; pointId: EntityId; x: number; y: number };

export interface Unit {
  id: EntityId;
  type: UnitType;
  owner: PlayerId;
  x: number;
  y: number;
  hp: number;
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
  /** Last tick it hit something or was hit (medic stations heal only units out of combat). */
  lastCombat: number;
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
  rally: Vec | null;
  /** Outposts: the capture point it stands on. */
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
  /** The outpost standing on the point (tower, medic), if any. */
  outpostId: EntityId | null;
}

export interface Player {
  id: PlayerId;
  resources: number;
  alive: boolean;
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
}

export interface GameState {
  mode: string;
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
  /** Per player: 0 unexplored, 1 explored, 2 visible now. */
  vision: Uint8Array[];
  memory: Map<EntityId, BuildingMemory>[];
  /** Events produced during the last tick. */
  events: ShotEvent[];
  winner: PlayerId | null;
  over: boolean;
}
