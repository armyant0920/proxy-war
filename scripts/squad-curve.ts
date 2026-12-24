// The campaign's difficulty curve, measured with the scripted squad (developer tool, v0.60):
//   npx tsx scripts/squad-curve.ts [seeds=3] [level id ...]
// Every chapter in campaign order (or the levels named): how long the four scripted heroes take,
// how often one goes down, the squad level they end at, how often they win. A chapter easier
// than the one before it (shorter, or clearly fewer downs: over one less on average, a few
// seeds being a small sample) is marked. Not part of `npm run check`.
import { applyCommand, createMission, observe, step, type GameState, type Level } from '../src/sim/index';
import { SQUAD_CAMPAIGN, SQUAD_CONTENT, SQUAD_LEVELS } from '../src/content/squad';
import { squadCommands } from '../src/bots/squad';
import { starsFor } from '../src/content/campaign';

const args = process.argv.slice(2);
const seeds = Number(args.find((a) => /^\d+$/.test(a)) ?? 3);
const named = args.filter((a) => !/^\d+$/.test(a));
const CAP = 20 * 900;

interface Run { won: boolean; seconds: number; downs: number; level: number }

/** One scripted run: seconds it took, times a hero went down, squad level at the end. */
export function runSquad(level: Level, seed: number): Run {
  const s: GameState = createMission(level, SQUAD_CONTENT, seed, []);
  const m = s.mission!;
  let downs = 0;
  const was = new Set<number>();
  for (let t = 0; t < CAP && !s.over; t++) {
    if (t % 10 === 0) for (const seat of m.squad) for (const c of squadCommands(observe(s, seat), seat)) applyCommand(s, seat, c);
    step(s);
    for (const u of s.units) {
      if (!m.squad.includes(u.owner)) continue;
      if (u.downed && !was.has(u.id)) { was.add(u.id); downs++; }
      else if (!u.downed) was.delete(u.id);
    }
  }
  return { won: m.phase === 'won', seconds: Math.round(s.tick / 20), downs, level: m.growth?.level ?? 1 };
}

const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const ids = named.length ? named : SQUAD_CAMPAIGN.chapters.map((c) => c.level);
let prev: { seconds: number; downs: number } | null = null;
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
console.log('關卡        時間(中位)  倒下(中位)  結束等級  勝率    腳本拿幾顆星  備註');
for (const id of ids) {
  const level = SQUAD_LEVELS.find((l) => l.id === id)?.level;
  if (!level) { console.log(`${id}: 沒有這一關`); continue; }
  const runs: Run[] = [];
  for (let seed = 1; seed <= seeds; seed++) runs.push(runSquad(level, seed));
  const wins = runs.filter((r) => r.won);
  const from = wins.length ? wins : runs;
  const seconds = median(from.map((r) => r.seconds)), downs = median(from.map((r) => r.downs)), lvl = median(from.map((r) => r.level));
  const ch = SQUAD_CAMPAIGN.chapters.find((c) => c.level === id);
  const stars = ch ? median(runs.map((r) => starsFor(ch.par, r))) : '-';
  const notes: string[] = [];
  if (prev && !named.length) {
    if (seconds < prev.seconds) notes.push('比上一關短');
    if (mean(from.map((r) => r.downs)) < prev.downs - 1) notes.push('倒下明顯比上一關少');
  }
  console.log(`${id.padEnd(11)} ${mmss(seconds).padEnd(11)} ${String(downs).padEnd(11)} ${String(lvl).padEnd(9)} ${`${wins.length}/${runs.length}`.padEnd(7)} ${String(stars).padEnd(13)} ${notes.join('、')}  [${runs.map((r) => `${r.won ? '' : '輸 '}${r.seconds}s/${r.downs}`).join(', ')}]`);
  prev = { seconds, downs: mean(from.map((r) => r.downs)) };
}
