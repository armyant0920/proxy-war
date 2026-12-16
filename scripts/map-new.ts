/**
 * Start a map file from a generated map:
 *   npm run map:new -- --seed 5 [--id my-map] [--name 我的地圖] [--size 95x63] [--out maps/my-map.json]
 * Without --out the file is printed. Edit it (terrain rows: "." ground, "#" rock), then npm run map:validate.
 */
import { writeFileSync } from 'node:fs';
import { DEFAULT_CONTENT } from '../src/content';
import { formatMap, mapToSource, mapRulesFor, validateMap } from '../src/maps/format';
import { generateMap } from '../src/sim/map';

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : undefined; };
const seed = Number(arg('seed') ?? 1);
const [w, h] = (arg('size') ?? '95x63').split('x').map(Number) as [number, number];
const hq = DEFAULT_CONTENT.buildings[DEFAULT_CONTENT.hq]!;
const src = mapToSource(generateMap(seed, w, h, hq), { id: arg('id') ?? `seed-${seed}`, name: arg('name') ?? `種子 ${seed}`, notes: `generated from seed ${seed}` });
const errors = validateMap(src, mapRulesFor(DEFAULT_CONTENT));
if (errors.length) console.error(`warning: the generated map has ${errors.length} problem(s), first: ${errors[0]!.path} ${errors[0]!.message}`);
const text = formatMap(src);
const out = arg('out');
if (out) { writeFileSync(out, text); console.log(`wrote ${out} (${w}×${h}, ${src.points.length} points)`); }
else process.stdout.write(text);
