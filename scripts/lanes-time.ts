// How a lane game (v0.63, docs/hero-lanes.md) goes with a stand-in for the person playing
// (developer tool):  npx tsx scripts/lanes-time.ts [seeds=6] [level=twinpass] [--bots] [--idle] [--hero id]
// Seat 0 is "the person" (src/bots/lane-pilot.ts: walks with a wave, fires by hand, locks the
// tower its troops are under, uses its skills, goes home when hurt; --hero: which hero it plays); every other hero is
// the scripted one the game gives you, each through the gateway with its own order budget.
// --bots: six scripted heroes and nobody playing (a mirror match); --idle: the person's hero
// stands at its start all game (what the allies and the enemy do without you).
// Prints, per seed: who won and when, when each side's first building fell, hero levels every
// two minutes, deaths, and how long a game step took.
import { applyCommand, createLanes, observe, step, TICK_RATE } from '../src/sim/index';
import { LANES_CONTENT, laneLevel } from '../src/content/lanes';
import { LocalAgents, type LocalSide } from '../src/bots/local';
import { lanePilotCommands, type PilotMemory } from '../src/bots/lane-pilot';

const pickAt = process.argv.indexOf('--hero');
const pick = pickAt >= 0 ? process.argv[pickAt + 1] : undefined;
const args = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--hero');
const bots = process.argv.includes('--bots'), idle = process.argv.includes('--idle');
const seeds = Number(args[0] ?? 6);
const level = laneLevel(args[1] ?? 'twinpass')?.level;
if (!level) throw new Error(`no lane level ${args[1]}`);
const MAX = 30 * 60 * TICK_RATE;
const mmss = (t: number | null) => (t === null ? '—' : `${Math.floor(t / TICK_RATE / 60)}:${String(Math.floor(t / TICK_RATE) % 60).padStart(2, '0')}`);

const rows: { won: number | null | undefined; ticks: number }[] = [];
let worstMs = 0;
for (let seed = 1; seed <= seeds; seed++) {
  const s = createLanes(level, LANES_CONTENT, seed, bots ? [] : [0], pick);
  const l = s.lanes!;
  const n = l.sides[0].heroes.length;
  const sides: LocalSide[] = [...Array.from({ length: 2 * n }, (_, i): LocalSide => (i === 0 && !bots ? 'human' : 'lane')), null, null];
  const agents = new LocalAgents(s, sides);
  const mem: PilotMemory = {};
  const levels: string[] = [];
  const deaths = [0, 0];
  const up = new Map<number, boolean>();
  let ms = 0, peak = 0, refused = 0;
  while (!s.over && s.tick < MAX) {
    if (!bots && !idle && s.tick % 2 === 0) for (const c of lanePilotCommands(observe(s, 0), mem)) if (!applyCommand(s, 0, c).ok) refused++;
    const t0 = performance.now();
    step(s, agents.commands());
    const d = performance.now() - t0;
    ms += d; if (d > peak) peak = d;
    l.sides.forEach((sd, i) => sd.heroes.forEach((p) => { const alive = s.players[p]!.hero!.unitId !== null; if (up.get(p) && !alive) deaths[i]!++; up.set(p, alive); }));
    if (s.tick % (120 * TICK_RATE) === 0) levels.push(l.sides.map((sd) => sd.heroes.map((p) => s.players[p]!.hero!.level).join('')).join('/'));
  }
  if (peak > worstMs) worstMs = peak;
  rows.push({ won: s.over ? l.winner : undefined, ticks: s.tick });
  const hp = (side: number) => l.structures.filter((x) => x.side === side).map((x) => { const b = s.buildings.find((y) => y.id === x.id); return b ? `${x.role[0]}${Math.round((b.hp / LANES_CONTENT.buildings[b.type]!.hp) * 100)}` : `${x.role[0]}✗`; }).join(' ');
  console.log(`seed ${seed}: ${!s.over ? 'no result' : l.winner === null ? 'both bases fell together' : l.winner === 0 ? 'our side won' : 'the other side won'} at ${mmss(s.tick)} | first building fell: ours ${mmss(l.firstFall[0]!)}, theirs ${mmss(l.firstFall[1]!)} | levels every 2 min (ours/theirs) ${levels.join(' ')} | final ${l.sides.map((sd) => sd.heroes.map((p) => s.players[p]!.hero!.level).join('')).join('/')} | deaths ${deaths.join('/')} | waves ${l.wave} | buildings ours [${hp(0)}] theirs [${hp(1)}] | step ${(ms / s.tick).toFixed(2)} ms avg ${peak.toFixed(1)} peak${refused ? ` | stand-in's refused commands ${refused}` : ''}`);
}
const done = rows.filter((r) => r.won !== undefined);
const mid = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]! : NaN);
console.log(`${bots ? 'six scripted heroes' : idle ? 'the person standing still' : 'stand-in on seat 0'}: our side won ${rows.filter((r) => r.won === 0).length}/${seeds}, the other ${rows.filter((r) => r.won === 1).length}, together ${rows.filter((r) => r.won === null).length}, no result in 30 min ${rows.length - done.length}; median length ${mmss(mid(done.map((r) => r.ticks)))} (shortest ${mmss(Math.min(...done.map((r) => r.ticks)))}, longest ${mmss(Math.max(...done.map((r) => r.ticks)))}); slowest step ${worstMs.toFixed(1)} ms`);
