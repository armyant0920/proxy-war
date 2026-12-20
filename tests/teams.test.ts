import { describe, expect, it } from 'vitest';
import { applyCommand, createGame, observe, step, type GameMap, type GameState } from '../src/sim/index';
import { createUnit } from '../src/sim/entities';
import { allied, hostile } from '../src/sim/teams';

/** Three seats: 0 and 1 on one team, 2 on the other. Starting units removed. */
function squadGame(teams = [0, 0, 1]): GameState {
  const width = 40, height = 20;
  const map: GameMap = { width, height, terrain: new Uint8Array(width * height), starts: [{ x: 1, y: 2 }, { x: 1, y: 15 }, { x: 36, y: 8 }], points: [] };
  const s = createGame({ seed: 3, map, heroes: false, teams });
  s.units = [];
  return s;
}

describe('teams', () => {
  it('head-to-head stays as before: everyone is their own team', () => {
    const s = createGame({ seed: 1 });
    expect(s.players.map((p) => p.team)).toEqual(s.players.map((p) => p.id));
    expect(hostile(s, 0, 1)).toBe(true);
  });

  it('allies never fight each other; enemies do', () => {
    const s = squadGame();
    expect(allied(s, 0, 1)).toBe(true);
    expect(hostile(s, 0, 2)).toBe(true);
    const a = createUnit(s, 0, 'rifleman', 18, 9);
    const b = createUnit(s, 1, 'rifleman', 19, 9);
    const hpA = a.hp, hpB = b.hp;
    for (let i = 0; i < 60; i++) step(s);
    expect([a.hp, b.hp]).toEqual([hpA, hpB]);
    // Ordering an attack on a teammate is refused.
    expect(applyCommand(s, 0, { type: 'attack', unitIds: [a.id], targetId: b.id })).toEqual({ ok: false, reason: 'TARGET_INVALID' });
    // An enemy next to them gets shot.
    const c = createUnit(s, 2, 'rifleman', 20, 9);
    const hp0 = c.hp;
    for (let i = 0; i < 40; i++) step(s);
    expect(c.hp).toBeLessThan(hp0);
  });

  it('teammates see what each other sees', () => {
    const s = squadGame();
    createUnit(s, 1, 'rifleman', 30, 15); // only seat 1 is near here
    const enemy = createUnit(s, 2, 'rifleman', 32, 15);
    step(s);
    expect(observe(s, 1).units.some((u) => u.id === enemy.id)).toBe(true);
    expect(observe(s, 0).units.some((u) => u.id === enemy.id)).toBe(true); // through seat 1's eyes
    // With seats on separate teams, seat 0 does not.
    const t = squadGame([0, 1, 2]);
    createUnit(t, 1, 'rifleman', 30, 15);
    const e2 = createUnit(t, 2, 'rifleman', 32, 15);
    step(t);
    expect(observe(t, 0).units.some((u) => u.id === e2.id)).toBe(false);
  });
});
