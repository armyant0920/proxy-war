import { createGame, step, type Command, type GameMap, type GameState } from '../src/sim/index';
import { createUnit } from '../src/sim/entities';
import { type UnitType } from '../src/sim/config';
import { CAPTURE } from './defaults';

/**
 * Open 40x20 test map. HQ 0 at the left, HQ 1 at the right, one capture
 * point in the middle. `walls` are tiles to block.
 */
export function testMap(walls: [number, number][] = [], points = [{ x: 20, y: 10 }]): GameMap {
  const width = 40;
  const height = 20;
  const terrain = new Uint8Array(width * height);
  for (const [x, y] of walls) terrain[y * width + x] = 1;
  return { width, height, terrain, starts: [{ x: 1, y: 8 }, { x: 36, y: 8 }], points };
}

/** Game on the test map with the starting units removed. */
export function testGame(walls: [number, number][] = [], points?: { x: number; y: number }[]): GameState {
  const s = createGame({ seed: 1, map: testMap(walls, points), heroes: false });
  s.units = [];
  return s;
}

export function addUnit(s: GameState, owner: number, type: UnitType, x: number, y: number) {
  return createUnit(s, owner, type, x, y);
}

export function run(s: GameState, ticks: number, until?: () => boolean): void {
  for (let i = 0; i < ticks; i++) {
    step(s);
    if (until?.()) return;
  }
}

/** Give a point to a player outright (as if fully captured). */
export function own(s: GameState, pid: number, cp: { owner: number | null; progressOwner: number | null; progress: number }): void {
  cp.owner = pid;
  cp.progressOwner = pid;
  cp.progress = CAPTURE.max;
}

export function cmd(s: GameState, player: number, command: Command) {
  return step(s, [{ player, command }])[0]!;
}
