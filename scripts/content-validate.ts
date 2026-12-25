/**
 * Check content packs:  npm run content:validate -- [file.json ...]   (default: content/default.json)
 * Prints every problem with its JSON path; exit code 1 if any file is invalid.
 */
import { compileContent, validateContent } from '../src/content/compile';
import { formatErrors, readContentFile } from '../src/content/load';
import type { ContentSource } from '../src/content/types';

const files = process.argv.slice(2).filter((a) => a !== '--');
let bad = 0;
for (const f of files.length ? files : ['content/default.json']) {
  try {
    const src = readContentFile(f);
    const errors = validateContent(src);
    if (errors.length) {
      bad++;
      console.log(formatErrors(f, errors));
      continue;
    }
    const c = compileContent(src as ContentSource);
    const n = (o: object) => Object.keys(o).length;
    console.log(`${f}: OK  ${c.name} (${c.id} v${c.version})  hash ${c.hash}  — ${n(c.units)} units, ${n(c.buildings)} buildings, ${n(c.heroes)} heroes, ${n(c.skills)} skills`);
  } catch (e) {
    bad++;
    console.log((e as Error).message);
  }
}
// The hero test area's content is laid over the default pack (content/hero-lab.json).
if (!files.length) {
  const { LAB_SOURCE } = await import('../src/content/lab');
  const errors = validateContent(LAB_SOURCE);
  if (errors.length) {
    bad++;
    console.log(formatErrors('content/hero-lab.json (over default.json)', errors));
  } else {
    const c = compileContent(LAB_SOURCE);
    console.log(`content/hero-lab.json over default.json: OK  — ${Object.keys(c.statuses).length} statuses, ${Object.keys(c.props).length} obstacles, ${Object.keys(c.heroes).length} heroes, ${Object.keys(c.skills).length} skills`);
  }
  // Squad missions: content/squad.json over that, and the levels build.
  const { SQUAD_SOURCE, SQUAD_LEVELS, ARCADE_LEVELS } = await import('../src/content/squad');
  const sqErrors = validateContent(SQUAD_SOURCE);
  if (sqErrors.length) {
    bad++;
    console.log(formatErrors('content/squad.json (over hero-lab.json)', sqErrors));
  } else {
    const { createMission } = await import('../src/sim/mission');
    const sq = compileContent(SQUAD_SOURCE);
    for (const { id, level } of [...SQUAD_LEVELS, ...ARCADE_LEVELS]) {
      try {
        const s = createMission(level, sq);
        console.log(`content/squad.json + levels/${id}.json: OK  — ${s.map.width}×${s.map.height}, ${s.mission!.objectives.length} objectives, ${s.units.length} units`);
      } catch (e) {
        bad++;
        console.log(`levels/${id}.json: ${(e as Error).message}`);
      }
    }
    // The campaign: its chapters name real levels, and every creature is introduced before (or when) it shows up.
    const { SQUAD_CAMPAIGN } = await import('../src/content/squad');
    const { campaignErrors, levelFoes } = await import('../src/content/campaign');
    const levels = Object.fromEntries(SQUAD_LEVELS.map((l) => [l.id, { creatures: levelFoes(l.level) }]));
    const campErrors = campaignErrors(SQUAD_CAMPAIGN, levels, sq.units);
    if (campErrors.length) {
      bad++;
      console.log(`content/campaign.json:\n${campErrors.map((e) => `  ${e}`).join('\n')}`);
    } else console.log(`content/campaign.json: OK  — ${SQUAD_CAMPAIGN.chapters.length} chapters`);
  }
}
// Lane games (v0.63): content/lanes.json over the squad content, and every lane level builds (point symmetry, footprints, lanes).
if (!files.length) {
  const { LANES_SOURCE, LANE_LEVELS } = await import('../src/content/lanes');
  const errors = validateContent(LANES_SOURCE);
  if (errors.length) {
    bad++;
    console.log(formatErrors('content/lanes.json (over squad.json)', errors));
  } else {
    const { createLanes } = await import('../src/sim/lanes');
    const c = compileContent(LANES_SOURCE);
    for (const { id, level } of LANE_LEVELS) {
      try {
        const s = createLanes(level, c);
        console.log(`content/lanes.json + levels/lane-${id}.json: OK  — ${s.map.width}×${s.map.height}, ${s.lanes!.lanes.length} lanes, ${s.buildings.length} buildings, ${s.lanes!.sides[0].heroes.length} heroes a side`);
      } catch (e) {
        bad++;
        console.log(`levels/lane-${id}.json: ${(e as Error).message}`);
      }
    }
  }
}
process.exit(bad ? 1 : 0);
