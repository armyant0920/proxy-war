// Hero versus, measured without a person (developer tool, v0.60):
//   npx tsx scripts/hero-versus.ts [seeds=10] [pilot=follow|idle]
// Both sides are a commander plus a scripted pilot for the hero; ours is the kind asked for
// (the player's stand-in), the other always follows its army (what the game gives the opponent).
// Both seats are tried for each seed. Prints who won, how long it took, and how the hero did.
//   npx tsx scripts/hero-versus.ts [seeds=6] shared
// The seat shared by two agents (v0.62, what a game with Claude in it is made of): on each side a
// scripted commander and a scripted pilot, each through the gateway with its own part of the
// side's order budget. Prints how many of their orders the budget refused (to size `pilotShare`).
import { createGame, MODES, observe, step, TICK_RATE, type GameState } from '../src/sim/index';
import { HERO_VERSUS_CONTENT } from '../src/content/hero-versus';
import { CommanderBot } from '../src/bots/commander';
import { DECISION_INTERVAL, type Controller } from '../src/bots/controller';
import { HeroPilot, HeroSide, type PilotKind } from '../src/bots/hero-pilot';
import { Gateway } from '../src/gateway/gateway';

const seeds = Number(process.argv[2] ?? 10);
const kind = (process.argv[3] ?? 'follow') as PilotKind | 'shared';
const MAX = 20 * 60 * TICK_RATE;

/** One game with both seats shared: who won, and the orders sent and refused over budget, by part. */
function playShared(seed: number) {
  const s: GameState = createGame({ seed, content: HERO_VERSUS_CONTENT });
  const gw = new Gateway(s, ['agent', 'agent']);
  const sides = [0, 1].map((p) => {
    const r = gw.addPart(p, 'hero');
    if (!r.ok) throw new Error(`no pilot on seat ${p}: ${r.reason}`);
    return { parts: [{ id: p, bot: new CommanderBot() as Controller, n: 'army' as const }, { id: r.id, bot: new HeroPilot('follow') as Controller, n: 'hero' as const }] };
  });
  const n = { army: { sent: 0, over: 0 }, hero: { sent: 0, over: 0 }, other: 0 };
  while (!s.over && s.tick < MAX) {
    if (s.tick % DECISION_INTERVAL === 0)
      sides.forEach((side, p) => {
        if (!s.players[p]!.alive) return;
        for (const part of side.parts) {
          const o = gw.observe(part.id);
          if (!o.ok) continue;
          for (const c of part.bot.decide(o.obs)) {
            const r = gw.submit(part.id, c);
            n[part.n].sent++;
            if (!r.ok) r.reason === 'ACTION_BUDGET' ? n[part.n].over++ : n.other++;
          }
        }
      });
    step(s, gw.drain());
  }
  return { winner: s.over ? s.winner : null, minutes: s.tick / TICK_RATE / 60, levels: s.players.map((p) => p.hero?.level ?? 0), ...n };
}

if (kind === 'shared') {
  const rows = Array.from({ length: seeds }, (_, i) => ({ seed: i + 1, ...playShared(i + 1) }));
  for (const r of rows) console.log(`seed ${r.seed}: ${r.winner === null ? 'no result' : `seat ${r.winner} won`} at ${r.minutes.toFixed(1)} min, hero levels ${r.levels.join('/')} | pilots ${r.hero.over}/${r.hero.sent} over budget, commanders ${r.army.over}/${r.army.sent}, other refusals ${r.other}`);
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0);
  const pct = (a: number, b: number) => `${a}/${b} (${b ? ((100 * a) / b).toFixed(1) : '0.0'}%)`;
  console.log(`shared seats, pilot share ${MODES.standard!.pilotShare}%: pilots over budget ${pct(sum((r) => r.hero.over), sum((r) => r.hero.sent))}, commanders ${pct(sum((r) => r.army.over), sum((r) => r.army.sent))}, other refusals ${sum((r) => r.other)}, no result ${rows.filter((r) => r.winner === null).length}`);
  process.exit(0);
}

function play(seed: number, seat: number): { won: boolean | null; minutes: number; level: number; at2: number; deaths: number } {
  const s: GameState = createGame({ seed, content: HERO_VERSUS_CONTENT });
  const sides: Controller[] = [0, 1].map((p) => new HeroSide(p === seat ? (kind as PilotKind) : 'follow'));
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
