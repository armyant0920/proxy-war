/**
 * Rebuild a game from a replay file exported by the client and report on it.
 *   npm run replay -- path/to/replay.json [tick]
 */
import { readFileSync } from 'node:fs';
import { BUILD, parseReplay, replayCompatible, runReplay } from '../src/bots/replay';
import { deviceReport, timeline } from '../src/bots/replay-report';
import { hashState, TICK_RATE, unitDef } from '../src/sim/index';

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, v !== undefined && !v.startsWith('--') ? 2 : 1);
  return v !== undefined && !v.startsWith('--') ? v : '';
};
const tl = flag('timeline'), from = flag('from'), to = flag('until');
const [file, tickArg] = args;
if (!file) {
  console.error('usage: npm run replay -- <replay.json> [tick] [--timeline [seconds]] [--from s] [--until s]');
  process.exit(1);
}
const r = parseReplay(readFileSync(file, 'utf8'));
// A squad mission (or --timeline): what happened, step by step.
if (tl !== undefined || r.mission) {
  if (!replayCompatible(r)) console.log(`warning: recorded with build ${r.build}, this is ${BUILD}; rules differ, the result will not match`);
  console.log(`seed ${r.seed}  build ${r.build}  ${r.mission ? `小隊闖關「${r.mission.level.name}」` : '對戰'}  到 tick ${r.tick}  指令 ${r.commands.length}  下令 ${r.talk?.length ?? 0} 次`);
  console.log(timeline(r, { every: tl ? Number(tl) : undefined, from: from ? Number(from) : undefined, until: to ? Number(to) : undefined }));
  const c = (r as { client?: import('../src/client/client-log').ClientLog }).client;
  if (c) console.log(deviceReport(c));
  const end = runReplay(r);
  console.log(hashState(end) === r.hash ? `hash ✓ 重建結果和錄下的一致` : `hash ✗ 重建結果和錄下的不一致（版本或規則不同？）`);
  process.exit(0);
}
const until = tickArg ? Number(tickArg) : r.tick;
const s = runReplay(r, until);
const hash = hashState(s);
const mm = (t: number) => `${Math.floor(t / TICK_RATE / 60)}:${String(Math.floor(t / TICK_RATE) % 60).padStart(2, '0')}`;
if (!replayCompatible(r)) console.log(`warning: recorded with build ${r.build}, this is ${BUILD}; rules differ, the result will not match`);
console.log(`seed ${r.seed}  build ${r.build}  ${mm(s.tick)} (tick ${s.tick})  commands ${r.commands.length}`);
if (until === r.tick) console.log(hash === r.hash ? `hash ${hash} ✓ matches the recording` : `hash ${hash} ✗ recording says ${r.hash}`);
for (const p of s.players) {
  const units = s.units.filter((u) => u.owner === p.id);
  console.log(
    `P${p.id} resources ${p.resources} units ${units.length} pop ${units.reduce((a, u) => a + unitDef(s, u.type).pop, 0)} points ${s.points.filter((c) => c.owner === p.id).length}`,
  );
  for (const u of units)
    console.log(`  #${u.id} ${u.type} (${u.x.toFixed(2)}, ${u.y.toFixed(2)}) ${u.order.type}${u.targetId ? ' target ' + u.targetId : ''}${u.path ? ' path ' + u.path.length : ''}`);
}
