import { createGame, step } from '../src/sim/index';
import { incomePerSecond, payingPoints } from '../src/sim/economy';
import { LocalAgents, type LocalSide } from '../src/bots/local';
const [fa, sa, fb, sb, seedS] = process.argv.slice(2);
const s = createGame({ seed: Number(seedS ?? 1), factions: [fa!, fb!] });
const local = new LocalAgents(s, [sa as LocalSide, sb as LocalSide]);
const lost = [0, 0];
let prev = new Map<number, number>();
while (!s.over && s.tick < 20 * 60 * 20) {
  step(s, local.commands());
  const now = new Map(s.units.map((u) => [u.id, u.owner]));
  for (const [id, o] of prev) if (!now.has(id)) lost[o]!++;
  prev = now;
  if (s.tick % (20 * 30) === 0 || s.over) {
    const side = (p: number) => {
      const c: Record<string, number> = {};
      for (const u of s.units) if (u.owner === p) c[u.type] = (c[u.type] ?? 0) + 1;
      const hq = s.buildings.find((b) => b.owner === p && s.content.buildings[b.type]!.main);
      const bl = s.buildings.filter((b) => b.owner === p && !s.content.buildings[b.type]!.main).map((b) => b.type[0]).join('');
      return `[${Object.entries(c).map(([k, v]) => `${k.slice(0, 5)}${v}`).join(' ')}] res ${Math.floor(s.players[p]!.resources)} +${incomePerSecond(s, p)} pts ${payingPoints(s, p)} hq ${Math.round(hq?.hp ?? 0)} b:${bl} lost ${lost[p]}${s.players[p]!.larvae !== undefined ? ` lv ${s.players[p]!.larvae}` : ''}`;
    };
    console.log(`${(s.tick / 20 / 60).toFixed(1)}m  P0 ${side(0)}\n       P1 ${side(1)}`);
  }
}
console.log('winner', s.winner, (s.tick / 1200).toFixed(1));
