// How long the scripted squad takes on a level, and how it goes (developer tool, v0.56):
//   npx tsx scripts/squad-time.ts <level id> [seeds=5]
import { applyCommand, createMission, observe, step } from '../src/sim/index';
import { SQUAD_CONTENT, SQUAD_LEVELS } from '../src/content/squad';
import { squadCommands } from '../src/bots/squad';

const id = process.argv[2] ?? 'outpost';
const seeds = Number(process.argv[3] ?? 5);
const level = SQUAD_LEVELS.find((l) => l.id === id)?.level;
if (!level) throw new Error(`no level ${id}`);
for (let seed = 1; seed <= seeds; seed++) {
  const s = createMission(level, SQUAD_CONTENT, seed, []);
  const marks: string[] = [];
  let downs = 0;
  let last = s.mission!.step;
  const alive = () => [0, 1, 2, 3].filter((p) => s.players[p]!.hero!.respawnAt === null).length;
  let prevAlive = 4;
  for (let t = 0; t < 20 * 900 && !s.over; t++) {
    if (t % 10 === 0) for (const seat of [0, 1, 2, 3]) for (const c of squadCommands(observe(s, seat), seat)) applyCommand(s, seat, c);
    step(s);
    const a = alive();
    if (a < prevAlive) downs += prevAlive - a;
    prevAlive = a;
    if (s.mission!.step !== last) { marks.push(`${s.mission!.steps[last]!.do} ${Math.round(s.tick / 20)}s`); last = s.mission!.step; }
  }
  const g = s.mission!.growth;
  console.log(`seed ${seed}: ${s.mission!.phase} at ${Math.round(s.tick / 20)}s, downs ${downs}, level ${g?.level ?? '-'}, bugs left ${s.units.filter((u) => u.owner === 4).length} | ${marks.join(' → ')}`);
}
