import { describe, expect, it } from 'vitest';
import { LocalAgents } from '../src/bots/local';
import { createGame, step } from '../src/sim/index';
import { UNITS } from './defaults';
import { generateMap } from '../src/sim/map';
import { addUnit, run, testGame } from './helpers';

// Fairness between the two seats. The map is point-symmetric, so with the same
// bot on both sides the game should stay a mirror image of itself. Floating
// point rounding eventually breaks perfect symmetry, but nothing structural
// (tile choices, tie-breaks, formations, who shoots first) may favour a seat.

describe('seat fairness', () => {
  it('terrain is exactly point-symmetric, including the middle row and column', () => {
    for (const seed of [1, 2, 3, 11, 42]) {
      const m = generateMap(seed);
      for (let y = 0; y < m.height; y++)
        for (let x = 0; x < m.width; x++)
          expect(m.terrain[y * m.width + x]).toBe(m.terrain[(m.height - 1 - y) * m.width + (m.width - 1 - x)]);
    }
  });

  it('a mirror match (same bot both sides) stays mirrored through the opening', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s = createGame({ seed });
      const local = new LocalAgents(s, ['balanced', 'balanced']);
      const W = s.map.width;
      const H = s.map.height;
      const key = (x: number, y: number) => Math.round(x * 1e3) * 1e6 + Math.round(y * 1e3);
      while (s.tick < 20 * 15) {
        step(s, local.commands());
        const a = s.units.filter((u) => u.owner === 0).sort((p, q) => key(p.x, p.y) - key(q.x, q.y));
        const b = s.units.filter((u) => u.owner === 1).sort((p, q) => key(W - p.x, H - p.y) - key(W - q.x, H - q.y));
        expect(b.length, `seed ${seed} tick ${s.tick}`).toBe(a.length);
        a.forEach((u, i) => {
          const v = b[i]!;
          expect(Math.abs(u.x - (W - v.x)) + Math.abs(u.y - (H - v.y)), `seed ${seed} tick ${s.tick} unit ${u.id}/${v.id}`).toBeLessThan(1e-6);
        });
        expect(s.players[0]!.resources).toBe(s.players[1]!.resources);
      }
    }
  });

  it('an even duel is a trade: both shots land in the same tick, whoever has the lower id', () => {
    const s = testGame();
    const a = addUnit(s, 0, 'rifleman', 10, 10);
    const b = addUnit(s, 1, 'rifleman', 13, 10);
    a.hp = b.hp = UNITS.rifleman.damage;
    run(s, 20 * 3, () => a.hp <= 0 || b.hp <= 0);
    run(s, 1);
    expect(a.hp).toBeLessThanOrEqual(0);
    expect(b.hp).toBeLessThanOrEqual(0);
  });
});
