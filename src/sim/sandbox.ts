// Hero test area: one hero (player 0) on a small hand-made field with rock walls,
// destructible obstacles, practice targets and optional enemy waves (player 1).
// Nobody wins or loses here. The scenario is deterministic like any game; the
// test area's buttons (waves on/off, reset targets) are scenario settings, not
// player commands, so they are passed to stepSandbox.
import type { Content } from '../content/types';
import { TICK_RATE } from './config';
import { createUnit } from './entities';
import { placeProp } from './effects';
import { createGame, step, type QueuedCommand } from './game';
import { gainXp, maxHp } from './heroes';
import { nearestFreeSpot } from './map';
import { updateFog } from './fog';
import type { CommandResult } from './commands';
import type { GameMap, GameState } from './types';

export const SANDBOX_W = 44;
export const SANDBOX_H = 30;

/**
 * The field, one character per tile: `#` rock, `r` rock pile, `c` cover (2 wide),
 * `x` crate, `d` practice target, `H` the hero's start, `E` where enemy waves come in.
 */
const LAYOUT = [
  '############################################',
  '#..........................................#',
  '#..........................................#',
  '#..............x.............###...........#',
  '#.......r......x.............###.....d.....#',
  '#..........................................#',
  '#.......c.c.........................d......#',
  '#..................r.r.....................#',
  '#.......................c..............E...#',
  '#....######...........................d....#',
  '#....######...........x.x..................#',
  '#....................................d.....#',
  '#..H.............r.........c...............#',
  '#........................................d.#',
  '#..............########....................#',
  '#..............########.........r..........#',
  '#..................................d.......#',
  '#.........c...........xx...................#',
  '#..........................................#',
  '#...r..............r.......c........E......#',
  '#......................................d...#',
  '#......######..............................#',
  '#......######.........r.r..................#',
  '#................c.........................#',
  '#...............................d..........#',
  '#..........x..x............................#',
  '#..........................................#',
  '#..........................................#',
  '#..........................................#',
  '############################################',
];

export interface SandboxOptions {
  content: Content;
  /** Practice targets' unit type (default: the content's tankiest non-hero unit). */
  targetType?: string;
  /** Enemy wave unit types (default: the content's start units). */
  waveTypes?: string[];
}

export interface SandboxSettings {
  /** Send an enemy wave every this many seconds (0: none). */
  wavesEvery: number;
  /** The player sees only what its units see (fog of war); otherwise the whole field. */
  fog?: boolean;
}

function parse(): { map: GameMap; hero: { x: number; y: number }; targets: { x: number; y: number }[]; gates: { x: number; y: number }[]; props: { type: string; tx: number; ty: number }[] } {
  const terrain = new Uint8Array(SANDBOX_W * SANDBOX_H);
  let hero = { x: 3, y: 12 };
  const targets: { x: number; y: number }[] = [];
  const gates: { x: number; y: number }[] = [];
  const props: { type: string; tx: number; ty: number }[] = [];
  LAYOUT.forEach((row, y) => {
    for (let x = 0; x < SANDBOX_W; x++) {
      const ch = row[x] ?? '#';
      if (ch === '#') terrain[y * SANDBOX_W + x] = 1;
      else if (ch === 'r') props.push({ type: 'rocks', tx: x, ty: y });
      else if (ch === 'c' && row[x - 1] !== 'c') props.push({ type: 'cover', tx: x, ty: y });
      else if (ch === 'x') props.push({ type: 'crate', tx: x, ty: y });
      else if (ch === 'd') targets.push({ x: x + 0.5, y: y + 0.5 });
      else if (ch === 'H') hero = { x: x + 0.5, y: y + 0.5 };
      else if (ch === 'E') gates.push({ x: x + 0.5, y: y + 0.5 });
    }
  });
  return {
    map: { width: SANDBOX_W, height: SANDBOX_H, terrain, starts: [{ x: hero.x, y: hero.y }, { x: gates[0]!.x, y: gates[0]!.y }], points: [] },
    hero, targets, gates, props,
  };
}

/** A fresh test area with `hero` (a hero id of the content) for player 0. */
export function createSandbox(hero: string, opts: SandboxOptions): GameState {
  const { map, targets, props } = parse();
  const content = opts.content;
  const state = createGameWithoutBases(map, content);
  for (const p of props) if (content.props[p.type]) placeProp(state, p.type, p.tx, p.ty);
  // The hero: picked at once, standing at its start.
  state.players[0]!.hero = { id: hero, level: 1, xp: 0, talents: [], unitId: null, respawnAt: null, readyAt: content.heroes[hero]!.skills.map(() => 0) };
  const u = createUnit(state, 0, hero, map.starts[0]!.x, map.starts[0]!.y);
  state.players[0]!.hero.unitId = u.id;
  u.hp = maxHp(state, u);
  const tt = opts.targetType ?? targetTypeOf(content);
  for (const t of targets) {
    const d = createUnit(state, 1, tt, t.x, t.y);
    d.stance = 'hold';
  }
  updateFog(state);
  return state;
}

function targetTypeOf(content: Content): string {
  if (content.units.dummy && !content.units.dummy.hero) return 'dummy';
  const all = Object.entries(content.units).filter(([, u]) => !u.hero);
  all.sort((a, b) => b[1].hp - a[1].hp || (a[0] < b[0] ? -1 : 1));
  return all[0]![0];
}

function createGameWithoutBases(map: GameMap, content: Content): GameState {
  // createGame puts an HQ and start units on each start; the test area has neither.
  const empty = { ...content, startUnits: [] };
  const state = createGame({ seed: 1, map, content: empty, heroes: false, mode: undefined });
  state.content = content;
  for (const b of state.buildings) {
    for (let y = b.ty; y < b.ty + b.h; y++) for (let x = b.tx; x < b.tx + b.w; x++) if (state.occupancy[y * map.width + x] === b.id) state.occupancy[y * map.width + x] = 0;
  }
  state.buildings = [];
  state.memory.forEach((m) => m.clear());
  state.sandbox = true;
  // Everything on the field is in plain view.
  for (const v of state.vision) v.fill(2);
  return state;
}

/** One tick of the test area: the game's tick, then waves. Vision stays full. */
export function stepSandbox(state: GameState, commands: QueuedCommand[], settings: SandboxSettings, opts: Omit<SandboxOptions, 'content'> = {}): CommandResult[] {
  const results = step(state, commands);
  const every = Math.round(settings.wavesEvery * TICK_RATE);
  if (every > 0 && state.tick % every === 0) sendWave(state, opts.waveTypes);
  // Enemy waves keep after the hero.
  if (state.tick % TICK_RATE === 0) {
    const h = state.players[0]!.hero;
    const hu = h?.unitId != null ? state.units.find((u) => u.id === h.unitId) : undefined;
    if (hu)
      for (const u of state.units)
        if (u.owner === 1 && u.stance !== 'hold' && u.order.type !== 'attack' && u.targetId === null) u.order = { type: 'attackMove', x: hu.x, y: hu.y };
  }
  state.vision.forEach((v, pid) => { if (!(settings.fog && pid === 0)) v.fill(2); });
  return results;
}

/** A group of enemies at each gate, heading for the hero. */
export function sendWave(state: GameState, types?: string[]): void {
  const { gates } = parse();
  const list = types ?? state.content.startUnits.filter((t) => state.content.units[t] && !state.content.units[t]!.hero);
  const kinds = list.length ? list : Object.keys(state.content.units).filter((k) => !state.content.units[k]!.hero).slice(0, 2);
  for (const g of gates)
    kinds.forEach((t, i) => {
      const p = nearestFreeSpot(state, g.x + (i % 2) * 0.9, g.y + Math.floor(i / 2) * 0.9);
      if (!p) return;
      const u = createUnit(state, 1, t, p.x, p.y);
      u.stance = 'aggressive';
      u.order = { type: 'attackMove', x: state.map.starts[0]!.x, y: state.map.starts[0]!.y };
    });
}

/** Put the practice targets back (full health, at their spots) and remove waves. */
export function resetTargets(state: GameState, opts: Omit<SandboxOptions, 'content'> = {}): void {
  const { targets } = parse();
  state.units = state.units.filter((u) => u.owner !== 1);
  const tt = opts.targetType ?? targetTypeOf(state.content);
  for (const t of targets) {
    const p = nearestFreeSpot(state, t.x, t.y) ?? t;
    const d = createUnit(state, 1, tt, p.x, p.y);
    d.stance = 'hold';
  }
}

/** Put the obstacles back. */
export function resetProps(state: GameState): void {
  const { props } = parse();
  for (const p of props) {
    if (!state.content.props[p.type]) continue;
    if (state.props.some((q) => q.tx === p.tx && q.ty === p.ty)) continue;
    // Skip it if someone stands there now.
    const blocked = state.units.some((u) => u.hp > 0 && u.x > p.tx - 0.5 && u.x < p.tx + state.content.props[p.type]!.w + 0.5 && u.y > p.ty - 0.5 && u.y < p.ty + state.content.props[p.type]!.h + 0.5);
    if (!blocked) placeProp(state, p.type, p.tx, p.ty);
  }
  state.props.sort((a, b) => a.id - b.id);
}

/**
 * The test area's 「英雄升一級」: give the hero just enough experience for the next level, the
 * same way kills do (so the hp the level adds comes with it). False when already at the top.
 */
export function levelUp(state: GameState, pid = 0): boolean {
  const h = state.players[pid]?.hero;
  const lv = state.content.heroRules.levels;
  if (!h || h.level >= lv.length) return false;
  const need = lv[h.level]! - h.xp;
  const u = h.unitId != null ? state.units.find((x) => x.id === h.unitId) : undefined;
  if (u) gainXp(state, h, u, Math.max(1, need));
  else {
    // Down and waiting to come back: it returns at full health anyway.
    h.xp = Math.max(h.xp, lv[h.level]!);
    h.level++;
  }
  return true;
}
