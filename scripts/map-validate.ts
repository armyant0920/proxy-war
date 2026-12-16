/**
 * Check map files:  npm run map:validate -- maps/a.json [more.json ...]   (default: every file in maps/)
 * Prints every problem with its JSON path and map position; exit code 1 if any file is invalid.
 * --content pack.json checks against that content (HQ size, capture radius).
 */
import { readdirSync } from 'node:fs';
import { DEFAULT_CONTENT } from '../src/content';
import { loadContentFile } from '../src/content/load';
import { mapFromSource, mapRulesFor, validateMap, type MapSource } from '../src/maps/format';
import { formatMapErrors, readMapFile } from '../src/maps/load';

const args = process.argv.slice(2).filter((a) => a !== '--');
const ci = args.indexOf('--content');
const content = ci >= 0 ? loadContentFile(args.splice(ci, 2)[1]!) : DEFAULT_CONTENT;
const files = args.length ? args : readdirSync('maps').filter((f) => f.endsWith('.json') && !f.endsWith('.schema.json')).map((f) => `maps/${f}`);
let bad = 0;
for (const f of files) {
  try {
    const src = readMapFile(f);
    const errors = validateMap(src, mapRulesFor(content));
    if (errors.length) { bad++; console.log(formatMapErrors(f, errors)); continue; }
    const m = mapFromSource(src as MapSource);
    console.log(`${f}: OK  ${m.file!.name} (${m.file!.id})  ${m.width}×${m.height}, ${m.points.length} points, ${(src as MapSource).symmetry} symmetry  hash ${m.file!.hash}`);
  } catch (e) {
    bad++;
    console.log((e as Error).message);
  }
}
process.exit(bad ? 1 : 0);
