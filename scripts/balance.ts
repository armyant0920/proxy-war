/**
 * Balance survey: scripted bots play each other headless (through the same
 * gateway budgets as everywhere else) and we report game length, results and
 * where the money went. A reference for tuning, not a verdict: the bots are
 * simple and an LLM or a human will play differently.
 *
 *   npx tsx scripts/balance.ts [seeds=40] [--out file.json]
 */
import { writeFileSync } from 'node:fs';
import { LocalAgents, type LocalSide } from '../src/bots/local';
import { TICK_RATE, buildingDef, createGame, step, unitDef } from '../src/sim/index';

const args = process.argv.slice(2);
const N = Number(args.find((a) => /^\d+$/.test(a)) ?? 40);
const outIdx = args.indexOf('--out');
const out = outIdx >= 0 ? args[outIdx + 1] : undefined;
const LIMIT = TICK_RATE * 60 * 20;
const pairs: [LocalSide, LocalSide][] = [['balanced', 'balanced'], ['rush', 'rush'], ['balanced', 'rush'], ['rush', 'balanced']];

interface Row {
  a: LocalSide;
  b: LocalSide;
  seed: number;
  ticks: number;
  winner: number | null;
  spend: { units: number; buildings: number }[];
  made: Record<string, number>[];
}

const rows: Row[] = [];
for (const [a, b] of pairs) {
  for (let seed = 1; seed <= N; seed++) {
    const s = createGame({ seed });
    const local = new LocalAgents(s, [a, b]);
    const seen = new Set<number>([...s.units.map((u) => u.id), ...s.buildings.map((x) => x.id)]);
    const spend = [{ units: 0, buildings: 0 }, { units: 0, buildings: 0 }];
    const made: Record<string, number>[] = [{}, {}];
    while (!s.over && s.tick < LIMIT) {
      step(s, local.commands());
      for (const u of s.units)
        if (!seen.has(u.id)) {
          seen.add(u.id);
          spend[u.owner]!.units += unitDef(s, u.type).cost;
          made[u.owner]![u.type] = (made[u.owner]![u.type] ?? 0) + 1;
        }
      for (const x of s.buildings)
        if (!seen.has(x.id)) {
          seen.add(x.id);
          spend[x.owner]!.buildings += buildingDef(s, x.type).cost;
          made[x.owner]![x.type] = (made[x.owner]![x.type] ?? 0) + 1;
        }
    }
    rows.push({ a, b, seed, ticks: s.tick, winner: s.over ? s.winner : null, spend, made });
  }
}
if (out) writeFileSync(out, JSON.stringify(rows));

const median = (xs: number[]) => {
  const s = [...xs].sort((p, q) => p - q);
  return s.length ? s[Math.floor(s.length / 2)]! : NaN;
};
for (const [a, b] of pairs) {
  const rs = rows.filter((r) => r.a === a && r.b === b);
  const done = rs.filter((r) => r.winner !== null);
  const mins = done.map((r) => r.ticks / TICK_RATE / 60);
  const w0 = done.filter((r) => r.winner === 0).length;
  let u = 0;
  let bl = 0;
  const made: Record<string, number> = {};
  for (const r of rs)
    for (const p of [0, 1]) {
      u += r.spend[p]!.units;
      bl += r.spend[p]!.buildings;
      for (const [k, v] of Object.entries(r.made[p]!)) made[k] = (made[k] ?? 0) + v;
    }
  const avg = Object.entries(made)
    .sort()
    .map(([k, v]) => `${k} ${(v / (rs.length * 2)).toFixed(1)}`)
    .join(', ');
  console.log(
    `${a} vs ${b}: ${rs.length} games, P0 ${w0} / P1 ${done.length - w0} / no result ${rs.length - done.length} | ` +
      `median ${median(mins).toFixed(1)} min, longest ${Math.max(...mins).toFixed(1)} | buildings ${Math.round((bl / Math.max(1, u + bl)) * 100)}% of spending | per side: ${avg}`,
  );
}
