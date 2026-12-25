// v0.60: equal money of one unit type against equal money of another, on open ground. A guard
// against a faction unit that beats everything or loses to everything (scripts/faction-balance.ts
// measures the whole game; this only the fights).
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONTENT as C } from '../src/content';
import { createGame, step, type GameMap } from '../src/sim/index';
import { createUnit } from '../src/sim/entities';

const BUDGET = 840;
const field = (): GameMap => ({ width: 60, height: 30, terrain: new Uint8Array(60 * 30), starts: [{ x: 1, y: 13 }, { x: 56, y: 13 }], points: [] });

/** Share of its value side 0 keeps, minus the share side 1 keeps (> 0: `a` wins). */
function duel(a: string, b: string): number {
  const s = createGame({ seed: 1, map: field(), heroes: false });
  s.units = [];
  const line = (owner: number, t: string, x: number): number[] =>
    Array.from({ length: Math.max(1, Math.round(BUDGET / C.units[t]!.cost)) }, (_, i) => createUnit(s, owner, t, x + (owner ? 1 : -1) * Math.floor(i / 8) * 0.9, 9 + (i % 8) * 1.4).id);
  const ia = line(0, a, 22), ib = line(1, b, 38);
  step(s, [{ player: 0, command: { type: 'attackMove', unitIds: ia, x: 38, y: 14 } }, { player: 1, command: { type: 'attackMove', unitIds: ib, x: 22, y: 14 } }]);
  for (let t = 0; t < 20 * 90 && s.units.some((u) => u.owner === 0) && s.units.some((u) => u.owner === 1); t++) step(s);
  const left = (o: number) => s.units.filter((u) => u.owner === o).reduce((x, u) => x + (u.hp / C.units[u.type]!.hp) * C.units[u.type]!.cost, 0) / BUDGET;
  return left(0) - left(1);
}

describe('faction unit duels at equal cost', () => {
  it('no human or swarm unit wins every matchup, and none loses every one', () => {
    const made = (f: string) => { const fd = C.factions[f]!; return [...new Set([fd.hq, ...fd.buildings].flatMap((b) => C.buildings[b]!.produces))]; };
    const H = made('human'), S = made('swarm');
    expect(H.length).toBeGreaterThanOrEqual(3);
    expect(S.length).toBeGreaterThanOrEqual(3);
    const table = H.map((h) => S.map((x) => duel(h, x)));
    const show = `\n${H.map((h, i) => `${h}: ${table[i]!.map((v, j) => `${S[j]} ${v.toFixed(2)}`).join(', ')}`).join('\n')}`;
    H.forEach((h, i) => {
      expect(table[i]!.some((v) => v > 0.05), `${h} wins nothing${show}`).toBe(true);
      expect(table[i]!.some((v) => v < -0.05), `${h} loses nothing${show}`).toBe(true);
    });
    S.forEach((x, j) => {
      expect(table.some((row) => row[j]! < -0.05), `${x} wins nothing${show}`).toBe(true);
      expect(table.some((row) => row[j]! > 0.05), `${x} loses nothing${show}`).toBe(true);
    });
  }, 120_000);
});
