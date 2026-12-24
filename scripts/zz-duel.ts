import { createGame, step, type GameMap } from '../src/sim/index';
import { createUnit } from '../src/sim/entities';
import { DEFAULT_CONTENT as C } from '../src/content';
const map = (): GameMap => ({ width: 60, height: 30, terrain: new Uint8Array(60 * 30), starts: [{ x: 1, y: 13 }, { x: 56, y: 13 }], points: [] });
export function duel(a: string, b: string, budget = 840): number {
  const s = createGame({ seed: 1, map: map(), heroes: false });
  s.units = [];
  const put = (owner: number, t: string, x: number) => {
    const n = Math.max(1, Math.round(budget / C.units[t]!.cost));
    const ids: number[] = [];
    for (let i = 0; i < n; i++) ids.push(createUnit(s, owner, t, x + (owner ? 1 : -1) * Math.floor(i / 8) * 0.9, 9 + (i % 8) * 1.4).id);
    return ids;
  };
  const ia = put(0, a, 22), ib = put(1, b, 38);
  step(s, [{ player: 0, command: { type: 'attackMove', unitIds: ia, x: 38, y: 14 } }, { player: 1, command: { type: 'attackMove', unitIds: ib, x: 22, y: 14 } }]);
  for (let t = 0; t < 20 * 90; t++) { step(s); if (!s.units.some((u) => u.owner === 0) || !s.units.some((u) => u.owner === 1)) break; }
  const left = (o: number) => s.units.filter((u) => u.owner === o).reduce((x, u) => x + u.hp / C.units[u.type]!.hp * C.units[u.type]!.cost, 0) / budget;
  return left(0) - left(1); // >0: a wins (share of its value left)
}
if (process.argv[1]?.includes('zz-duel')) {
  const H = ['rifleman', 'assault', 'heavy', 'grenadier'], S = ['grub', 'acid_spitter', 'shellbug', 'tunneler'];
  console.log('row human vs col swarm (+: human keeps that share of its value; -: swarm does)');
  console.log(''.padEnd(10) + S.map((x) => x.padStart(13)).join(''));
  for (const h of H) console.log(h.padEnd(10) + S.map((x) => duel(h, x).toFixed(2).padStart(13)).join(''));
}
