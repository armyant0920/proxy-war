/**
 * Faction balance survey (v0.60): scripted bots play human against swarm, every style pair, both
 * seat orders, so neither a seat bias nor a style hides in the average. A reference for tuning,
 * not a verdict: the bots are simple.
 *
 *   npx tsx scripts/faction-balance.ts [seeds=10] [--mirror] [--content pack.json] [--a human] [--b swarm]
 *
 * Styles are the bots' two temperaments (balanced, rush); on a swarm seat they play 細水 and 憋一波.
 */
import { playGame, type GameRow } from '../src/bots/impact';
import { DEFAULT_CONTENT } from '../src/content';
import { loadContentFile } from '../src/content/load';

const args = process.argv.slice(2);
const opt = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const N = Number(args.find((a) => /^\d+$/.test(a)) ?? 10);
const content = opt('--content') ? loadContentFile(opt('--content')!) : DEFAULT_CONTENT;
const A = opt('--a') ?? content.factionIds[0]!;
const B = opt('--b') ?? content.factionIds[1] ?? A;
const STY = ['balanced', 'rush'] as const;
const median = (xs: number[]) => { const s = [...xs].sort((p, q) => p - q); return s.length ? s[Math.floor(s.length / 2)]! : NaN; };

interface Cell { fa: string; fb: string; sa: string; sb: string; rows: GameRow[] }
const cells: Cell[] = [];
const pairs: [string, string][] = args.includes('--mirror') ? [[A, A], [B, B]] : [[A, B], [B, A]];
for (const [fa, fb] of pairs)
  for (const sa of STY)
    for (const sb of STY) {
      const rows: GameRow[] = [];
      for (let seed = 1; seed <= N; seed++) rows.push(playGame(sa, sb, seed, content, undefined, undefined, [fa, fb]));
      cells.push({ fa, fb, sa, sb, rows });
    }

const wins: Record<string, number> = {};
let games = 0, none = 0, early = 0;
const lengths: number[] = [];
for (const c of cells) {
  const w0 = c.rows.filter((r) => r.winner === 0).length, w1 = c.rows.filter((r) => r.winner === 1).length;
  const no = c.rows.length - w0 - w1;
  const mins = c.rows.filter((r) => r.winner !== null).map((r) => r.ticks / 20 / 60);
  const errs = [...new Set(c.rows.map((r) => r.error).filter(Boolean))];
  console.log(`${c.fa}:${c.sa} (P0) vs ${c.fb}:${c.sb} (P1): P0 ${w0} / P1 ${w1} / none ${no} | median ${median(mins).toFixed(1)} min, shortest ${Math.min(...mins).toFixed(1)}${errs.length ? ` | ERRORS ${errs.join('; ')}` : ''}`);
  wins[c.fa] = (wins[c.fa] ?? 0) + (c.fa === c.fb ? 0 : w0);
  wins[c.fb] = (wins[c.fb] ?? 0) + (c.fa === c.fb ? 0 : w1);
  if (c.fa === c.fb) { wins[`${c.fa} P0`] = (wins[`${c.fa} P0`] ?? 0) + w0; wins[`${c.fa} P1`] = (wins[`${c.fa} P1`] ?? 0) + w1; }
  games += c.rows.length; none += no; early += mins.filter((m) => m < 3).length;
  lengths.push(...mins);
}
console.log('---');
console.log(`games ${games} | ${Object.entries(wins).filter(([, v]) => v > 0 || true).map(([k, v]) => `${k} ${v} (${Math.round((v / games) * 100)}%)`).join(' | ')} | no result ${none} (${Math.round((none / games) * 100)}%) | over within 3 min ${early} (${Math.round((early / games) * 100)}%) | median ${median(lengths).toFixed(1)} min`);
