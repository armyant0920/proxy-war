import { DEFAULT_CONTENT } from '../content';
import type { Content } from '../content/types';
import { DEFAULT_MODE, MODES } from './config';
import { applyCommand, type Command, type CommandResult } from './commands';
import { createBuilding, createUnit, removeBuildingFootprint, spawnPointFor } from './entities';
import { updateCapture, updateConstruction, updateIncome, updateLarvae, updateProduction, zoneBuildings } from './economy';
import { factionOf, isMain } from './defs';
import { updateFog } from './fog';
import { generateMap, nearestFreeSpot } from './map';
import type { GameMap, GameState, PlayerId } from './types';
import { separateUnits, updateUnits } from './units';
import { updateStructures } from './structures';
import { awardXp, heroDied, updateHeroes } from './heroes';
import { clearProps, updateEffects } from './effects';
import { updateMission } from './mission';
import { updateInstincts } from './instincts';
import { creatureFell, updateCreatures } from './creatures';
import { creatureXp, creditKill, propXp } from './growth';
import { dropFrom } from './pickups';
import { updateBosses } from './boss';
import { updateStepWaves } from './step-waves';
import { fallDown } from './downed';
import { laneFell, laneOutcome, updateLanes } from './lanes';
import { updateLocks } from './lock';

export interface GameOptions {
  seed: number;
  /** Use a fixed map instead of generating one (tests, hand-made maps). */
  map?: GameMap;
  /** Key of MODES (default 'standard'). */
  mode?: string;
  /** Heroes on (default). Off: nobody gets one unless a pickHero order is given. */
  heroes?: boolean;
  /** Game content (default: content/default.json). */
  content?: Content;
  /** Team per player (default: everyone on their own). Allies never hurt each other and share vision. */
  teams?: number[];
  /** Faction per player (keys of content.factions; default: the first, for everyone). */
  factions?: string[];
}

export function createGame(opts: GameOptions): GameState {
  const content = opts.content ?? DEFAULT_CONTENT;
  const hqDef = content.buildings[content.hq]!;
  for (const f of opts.factions ?? []) if (!Object.hasOwn(content.factions, f)) throw new Error(`unknown faction ${f}`);
  const factionId = (pid: number): string => opts.factions?.[pid] ?? content.factionIds[0]!;
  const map = opts.map ?? generateMap(opts.seed, undefined, undefined, hqDef);
  const n = map.width * map.height;
  const mode = opts.mode ?? DEFAULT_MODE;
  if (!MODES[mode]) throw new Error(`unknown mode ${mode}`);
  const state: GameState = {
    mode,
    content,
    tick: 0,
    seed: opts.seed,
    rngState: opts.seed | 0,
    nextId: 1,
    map,
    occupancy: new Int32Array(n),
    players: map.starts.map((_, id) => ({ id, resources: content.economy.startResources, alive: true, hero: null, team: opts.teams?.[id] ?? id, faction: factionId(id) })),
    units: [],
    buildings: [],
    points: [],
    detachments: [],
    strikes: [],
    missiles: [],
    pending: [],
    props: [],
    heroes: opts.heroes ?? true,
    vision: map.starts.map(() => new Uint8Array(n)),
    memory: map.starts.map(() => new Map()),
    events: [],
    winner: null,
    over: false,
  };
  for (const p of map.points) {
    state.points.push({ id: state.nextId++, x: p.x, y: p.y, owner: null, progressOwner: null, progress: 0 });
  }
  map.starts.forEach((s, pid) => {
    const fac = factionOf(state, pid);
    const hq = createBuilding(state, pid, fac.hq, s.x, s.y, true);
    const hatch = content.buildings[fac.hq]!.hatch;
    if (hatch) { state.players[pid]!.larvae = hatch.start ?? 0; state.players[pid]!.larvaProgress = 0; }
    const toward = { x: map.width / 2, y: map.height / 2 };
    const p = spawnPointFor(state, hq, toward);
    (fac.startUnits ?? state.content.startUnits).forEach((t, i) => {
      // Spread across the HQ's front, each on a spot the body fits.
      // The second player's line is created in mirrored order, so unit k of
      // one side is the mirror image of unit k of the other.
      // (More than three: a second row of three in front of the first, toward the middle of the map.)
      const row = Math.floor(i / 3) * (toward.x >= p.x ? 1 : -1);
      const spot = nearestFreeSpot(state, p.x + row, p.y + (pid === 1 ? 1 - (i % 3) : (i % 3) - 1));
      createUnit(state, pid, t, spot?.x ?? p.x, spot?.y ?? p.y);
    });
  });
  updateFog(state);
  return state;
}

export interface QueuedCommand {
  player: PlayerId;
  command: Command;
}

/**
 * Advance the simulation by one tick. Commands are applied first, in the
 * order given. Returns one result per command.
 */
export function step(state: GameState, commands: QueuedCommand[] = []): CommandResult[] {
  // Events of this tick start now: skills cast by a command show up in it too.
  if (!state.over) state.events = [];
  const results = commands.map((c) => applyCommand(state, c.player, c.command));
  if (state.over) return results;
  state.tick++;

  updateIncome(state);
  updateConstruction(state);
  updateLarvae(state);
  updateProduction(state);
  updateHeroes(state);
  updateEffects(state);
  updateCreatures(state);
  updateStepWaves(state);
  updateLanes(state);
  updateInstincts(state);
  updateLocks(state);
  updateUnits(state);
  updateStructures(state);
  separateUnits(state);
  updateBosses(state);
  updateCapture(state);
  updateMission(state);
  cleanup(state);
  updateFog(state);
  return results;
}

function cleanup(state: GameState): void {
  // Squad heroes brought to 0 go down first (if the level says so).
  fallDown(state);
  // Heroes near the fallen earn XP first (a hero that died this tick earns nothing).
  for (const u of state.units) if (u.hp <= 0) (state.lanes ? laneFell(state, u) : state.mission?.growth ? creatureXp(state, u) : awardXp(state, u));
  for (const u of state.units) if (u.hp <= 0) creditKill(state, u);
  for (const p of state.props) if (p.hp <= 0) { propXp(state, p); dropFrom(state, p); }
  for (const b of state.buildings) if (b.hp <= 0) (state.lanes ? laneFell(state, b) : awardXp(state, b));
  for (const u of state.units) if (u.hp <= 0) heroDied(state, u);
  for (const u of state.units) if (u.hp <= 0) creatureFell(state, u);
  state.units = state.units.filter((u) => u.hp > 0);
  clearProps(state);
  for (const u of state.units) if (u.dash && !state.units.some((t) => t.id === u.dash!.targetId)) u.dash = null;
  // A side that is gone keeps no detachments.
  state.detachments = state.detachments.filter((d) => state.players[d.owner]?.alive !== false);
  for (const b of state.buildings) {
    if (b.hp > 0) continue;
    removeBuildingFootprint(state, b);
    // When the owner's last building in a point's zone falls, the point turns neutral.
    const cp = b.pointId !== null ? state.points.find((p) => p.id === b.pointId) : undefined;
    if (cp && cp.owner === b.owner && !zoneBuildings(state, cp.id, b.owner).some((x) => x.hp > 0)) {
      cp.owner = null;
      cp.progressOwner = null;
      cp.progress = 0;
    }
  }
  state.buildings = state.buildings.filter((b) => b.hp > 0);
  if (state.lanes) return laneOutcome(state); // (a lane game ends when a base falls)
  if (state.sandbox || state.mission) return; // (missions are won and lost in mission.ts)
  for (const p of state.players) {
    if (!p.alive) continue;
    const hasHq = state.buildings.some((b) => b.owner === p.id && isMain(state, b.type));
    if (!hasHq) p.alive = false;
  }
  const alive = state.players.filter((p) => p.alive);
  if (alive.length <= 1) {
    state.over = true;
    state.winner = alive[0]?.id ?? null;
  }
}

