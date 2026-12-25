// Hero versus, measured without a person (developer tool, v0.60):
//   npx tsx scripts/hero-versus.ts [seeds=10] [pilot=follow|idle]
// Both sides are a commander plus a scripted pilot for the hero; ours is the kind asked for
// (the player's stand-in), the other always follows its army (what the game gives the opponent).
// Both seats are tried for each seed. Prints who won, how long it took, and how the hero did.
import { createGame, observe, step, TICK_RATE, type GameState } from '../src/sim/index';
import { HERO_VERSUS_CONTENT } from '../src/content/hero-versus';
import { DECISION_INTERVAL, type Controller } from '../src/bots/controller';
import { HeroSide, type PilotKind } from '../src/bots/hero-pilot';

const seeds = Number(process.argv[2] ?? 10);
const kind = (process.argv[3] ?? 'follow') as PilotKind;
const MAX = 20 * 60 * TICK_RATE;

function play(seed: number, seat: number): { won: boolean | null; minutes: number; level: number; at2: number; deaths: number } {
  const s: GameState = createGame({ seed, content: HERO_VERSUS_CONTENT });
  const sides: Controller[] = [0, 1].map((p) => new HeroSide(p === seat ? kind : 'follow'));
  let at2 = 1, deaths = 0, wasUp = false;
  while (!s.over && s.tick < MAX) {
    const cmds = s.tick % DECISION_INTERVAL === 0 ? sides.flatMap((c, p) => (s.players[p]!.alive ? c.decide(observe(s, p)).map((command) => ({ player: p, command })) : [])) : [];
    step(s, cmds);
    const h = s.players[seat]!.hero;
    if (s.tick === 120 * TICK_RATE) at2 = h?.level ?? 1;
    const up = !!h && h.unitId !== null;
    if (wasUp && !up) deaths++;
    wasUp = up;
  }
  return { won: s.winner === null || s.winner === undefined ? null : s.winner === seat, minutes: s.tick / TICK_RATE / 60, level: s.players[seat]!.hero?.level ?? 0, at2, deaths };
}

const rows = [];
for (let seed = 1; seed <= seeds; seed++) for (const seat of [0, 1]) rows.push({ seed, seat, ...play(seed, seat) });
for (const r of rows) console.log(`seed ${r.seed} seat ${r.seat}: ${r.won === null ? 'no result' : r.won ? 'won' : 'lost'} at ${r.minutes.toFixed(1)} min, hero level ${r.level} (level ${r.at2} at 2 min), died ${r.deaths}`);
const n = rows.length;
const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
console.log(`pilot ${kind}: won ${rows.filter((r) => r.won).length}/${n}, no result ${rows.filter((r) => r.won === null).length}, median ${mid(rows.map((r) => r.minutes)).toFixed(1)} min, median hero level ${mid(rows.map((r) => r.level))}, at 2 min ${mid(rows.map((r) => r.at2))}`);
