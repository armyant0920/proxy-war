/**
 * Balance survey: scripted bots play each other headless (through the same
 * gateway budgets as everywhere else) and we report game length, results and
 * where the money went. A reference for tuning, not a verdict: the bots are
 * simple and an LLM or a human will play differently.
 *
 *   npx tsx scripts/balance.ts [seeds=40] [--out file.json] [--content pack.json] [--map maps/x.json]
 */
import { writeFileSync } from 'node:fs';
import { MATCHUPS, playGame, summarize, type GameRow } from '../src/bots/impact';
import { DEFAULT_CONTENT } from '../src/content';
import { loadContentFile } from '../src/content/load';
import { loadMapFile } from '../src/maps/load';

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const N = Number(args.find((a) => /^\d+$/.test(a)) ?? 40);
const out = opt('--out');
const contentPath = opt('--content');
const content = contentPath ? loadContentFile(contentPath) : undefined;
const mapPath = opt('--map');
const map = mapPath ? loadMapFile(mapPath, content ?? DEFAULT_CONTENT) : undefined;

const rows: GameRow[] = [];
for (const [a, b] of MATCHUPS) for (let seed = 1; seed <= N; seed++) rows.push(playGame(a, b, seed, content, map));
if (out) writeFileSync(out, JSON.stringify(rows));

for (const m of summarize(rows)) {
  const avg = Object.entries(m.made)
    .sort()
    .map(([k, v]) => `${k} ${v.toFixed(1)}`)
    .join(', ');
  const longest = Math.max(...rows.filter((r) => r.a === m.a && r.b === m.b && r.winner !== null).map((r) => r.ticks / 20 / 60));
  console.log(
    `${m.a} vs ${m.b}: ${m.games} games, P0 ${m.w0} / P1 ${m.w1} / no result ${m.none}${m.failed ? ` / failed ${m.failed}` : ''} | ` +
      `median ${m.medianMin.toFixed(1)} min, longest ${longest.toFixed(1)} | buildings ${Math.round(m.buildingShare * 100)}% of spending | per side: ${avg}` +
      (m.errors.length ? ` | ERRORS: ${m.errors.join('; ')}` : ''),
  );
}
