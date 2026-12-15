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
process.exit(bad ? 1 : 0);
