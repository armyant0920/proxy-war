import { DEFAULT_MODE, ECONOMY, MODES, START_UNITS } from './config';
import { applyCommand, type Command, type CommandResult } from './commands';
import { createBuilding, createUnit, removeBuildingFootprint, spawnPointFor } from './entities';
import { updateCapture, updateConstruction, updateIncome, updateProduction, zoneBuildings } from './economy';
import { updateFog } from './fog';
import { generateMap, nearestFreeSpot } from './map';
import type { GameMap, GameState, PlayerId } from './types';
import { separateUnits, updateUnits } from './units';
import { updateStructures } from './structures';

export interface GameOptions {
  seed: number;
  /** Use a fixed map instead of generating one (tests, hand-made maps). */
  map?: GameMap;
  /** Key of MODES (default 'standard'). */
  mode?: string;
}

export function createGame(opts: GameOptions): GameState {
  const map = opts.map ?? generateMap(opts.seed);
  const n = map.width * map.height;
  const mode = opts.mode ?? DEFAULT_MODE;
  if (!MODES[mode]) throw new Error(`unknown mode ${mode}`);
  const state: GameState = {
    mode,
    tick: 0,
    seed: opts.seed,
    rngState: opts.seed | 0,
    nextId: 1,
    map,
    occupancy: new Int32Array(n),
    players: map.starts.map((_, id) => ({ id, resources: ECONOMY.startResources, alive: true })),
    units: [],
    buildings: [],
    points: [],
    detachments: [],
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
    const hq = createBuilding(state, pid, 'hq', s.x, s.y, true);
    const toward = { x: map.width / 2, y: map.height / 2 };
    const p = spawnPointFor(state, hq, toward);
    START_UNITS.forEach((t, i) => {
      // Spread across the HQ's front, each on a spot the body fits.
      // The second player's line is created in mirrored order, so unit k of
      // one side is the mirror image of unit k of the other.
      const spot = nearestFreeSpot(state, p.x, p.y + (pid === 1 ? 1 - i : i - 1));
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
  const results = commands.map((c) => applyCommand(state, c.player, c.command));
  if (state.over) return results;
  state.events = [];
  state.tick++;

  updateIncome(state);
  updateConstruction(state);
  updateProduction(state);
  updateUnits(state);
  updateStructures(state);
  separateUnits(state);
  updateCapture(state);
  cleanup(state);
  updateFog(state);
  return results;
}

function cleanup(state: GameState): void {
  state.units = state.units.filter((u) => u.hp > 0);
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
  for (const p of state.players) {
    if (!p.alive) continue;
    const hasHq = state.buildings.some((b) => b.owner === p.id && b.type === 'hq');
    if (!hasHq) p.alive = false;
  }
  const alive = state.players.filter((p) => p.alive);
  if (alive.length <= 1) {
    state.over = true;
    state.winner = alive[0]?.id ?? null;
  }
}

