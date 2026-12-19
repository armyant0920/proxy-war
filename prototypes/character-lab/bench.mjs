// How long baking a character's sprite atlas takes (8 directions x frames x 2 teams).
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { extname, join, resolve, basename } from 'node:path';
import { chromium } from 'playwright';
const root = resolve(new URL('../..', import.meta.url).pathname);
const lab = resolve(new URL('.', import.meta.url).pathname);
const srv = createServer((q, r) => { const p = join(root, decodeURIComponent(q.url.split('?')[0])); if (!existsSync(p)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': extname(p) === '.js' ? 'text/javascript' : 'text/html' }); r.end(readFileSync(p)); });
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await b.newPage();
await page.goto(`http://127.0.0.1:${srv.address().port}/prototypes/character-lab/viewer.html`);
await page.waitForFunction(() => window.ready);
for (const f of process.argv.slice(2)) {
  const def = JSON.parse(readFileSync(resolve(lab, f), 'utf8'));
  const r = await page.evaluate((d) => window.bake(d), def);
  writeFileSync(join(lab, 'out', basename(f).replace('.json', '-atlas.png')), Buffer.from(r.url.split(',')[1], 'base64'));
  console.log(basename(f), `${r.sprites} sprites in ${r.ms} ms (software GPU)`, `parts ${def.parts.length}`);
}
await b.close(); srv.close();
