// How a one-round level (v0.60, `arcade`) goes with a stand-in for the person leading
// (developer tool):  npx tsx scripts/arcade-time.ts [level id=arcade] [seeds=10] [--nolead] [--everyone]
// (--nolead: four scripted teammates, nobody leading; --everyone: the level's `leaderFirst` off,
// to see what that rule does to the leader's share of the kills)
// Seat 0 is "the person": it only turns to the nearest bug it sees and fires its rifle, walks
// to the way out when it is time, rolls when something is on top of it. Seats 1-3 follow, as
// they do in the game. Prints, per seed: how it ended, the leader's share of the kills, how
// many bugs were out every 30 s, and how long a game step took.
import { applyCommand, createMission, observe, step } from '../src/sim/index';
import { SQUAD_CONTENT, squadLevel } from '../src/content/squad';
import { orderCommands } from '../src/bots/squad-orders';
import { squadCommands } from '../src/bots/squad';
import { pilotCommands } from '../src/bots/squad-pilot';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const noLead = process.argv.includes('--nolead');
const id = args[0] ?? 'arcade';
const seeds = Number(args[1] ?? 10);
const level = squadLevel(id)?.level;
if (!level) throw new Error(`no level ${id}`);

let wins = 0, shareSum = 0, worstMs = 0;
for (let seed = 1; seed <= seeds; seed++) {
  const s = createMission(level, SQUAD_CONTENT, seed, noLead ? [] : [0]);
  if (process.argv.includes('--everyone')) s.mission!.leaderFirst = undefined; // teammates shoot everything, as in an ordinary level
  const out: number[] = [];
  let ms = 0, peak = 0, steps = 0, dry = 0, worstDry = 0, downs = 0;
  let prevUp = 4;
  for (let t = 0; t < 20 * 900 && !s.over; t++) {
    if (t % 2 === 0 && !noLead) for (const c of pilotCommands(observe(s, 0))) applyCommand(s, 0, c);
    if (t % 10 === 0) for (const seat of noLead ? [0, 1, 2, 3] : [1, 2, 3]) {
      const o = observe(s, seat);
      for (const c of noLead ? squadCommands(o, seat) : orderCommands(o, seat, { kind: 'follow' }, [0])) applyCommand(s, seat, c);
    }
    const t0 = performance.now();
    step(s);
    const d = performance.now() - t0;
    ms += d; steps++; if (d > peak) peak = d;
    const bugs = s.units.filter((u) => u.owner === 4).length;
    if (s.tick % 600 === 0) out.push(bugs);
    // Under the cap with nothing new coming for a while: the spots were all in sight.
    const w = s.mission!.steps[s.mission!.step]?.waves;
    if (w && bugs === 0) { dry++; if (dry > worstDry) worstDry = dry; } else dry = 0;
    const up = [0, 1, 2, 3].filter((p) => { const u = s.units.find((x) => x.id === s.players[p]!.hero!.unitId); return u && !u.downed; }).length;
    if (up < prevUp) downs += prevUp - up;
    prevUp = up;
  }
  const m = s.mission!;
  const k = m.tally.kills, total = k.reduce((a, b) => a + b, 0);
  const share = total ? k[0]! / total : 0;
  if (m.phase === 'won') wins++;
  shareSum += share;
  if (peak > worstMs) worstMs = peak;
  console.log(`seed ${seed}: ${m.phase} at ${Math.round(s.tick / 20)}s (step ${m.step + 1}/${m.steps.length}), kills ${total} (leader ${k[0]} = ${(share * 100).toFixed(0)}%, mates ${k.slice(1).join('/')}), downs ${downs}, level ${m.growth?.level ?? '-'}, xp ${m.growth?.xp ?? 0}, bugs every 30s [${out.join(' ')}], step ${(ms / steps).toFixed(2)} ms avg ${peak.toFixed(1)} peak, longest with no bugs ${(worstDry / 20).toFixed(1)}s`);
}
console.log(`won ${wins}/${seeds}, leader's share ${(100 * shareSum / seeds).toFixed(0)}% on average, slowest step ${worstMs.toFixed(1)} ms`);
