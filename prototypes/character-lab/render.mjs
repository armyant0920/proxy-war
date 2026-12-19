// Render character sheets so the author (person or AI) can look at the result.
//   node prototypes/character-lab/render.mjs chars/a.json [chars/b.json …]   → out/<name>.png
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { extname, join, resolve, basename } from 'node:path';
import { chromium } from 'playwright';

const root = resolve(new URL('../..', import.meta.url).pathname);
const lab = resolve(new URL('.', import.meta.url).pathname);
const types = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' };
const srv = createServer((q, r) => {
  const p = join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(root) || !existsSync(p)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' });
  r.end(readFileSync(p));
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const port = srv.address().port;
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await b.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));
page.on('console', (m) => m.type() === 'error' && console.error('console:', m.text()));
await page.goto(`http://127.0.0.1:${port}/prototypes/character-lab/viewer.html`);
await page.waitForFunction(() => window.ready, null, { timeout: 20000 });
let failed = 0;
for (const f of process.argv.slice(2)) {
  const file = resolve(lab, f);
  try {
    const def = JSON.parse(readFileSync(file, 'utf8'));
    // "ref": a reference image (path relative to the character file) shown beside the result.
    let refUrl = null;
    if (def.ref) {
      const rp = resolve(join(file, '..'), def.ref);
      const ext = extname(rp).slice(1).replace('jpg', 'jpeg');
      refUrl = `data:image/${ext};base64,${readFileSync(rp).toString('base64')}`;
    }
    const url = await page.evaluate(([d, r]) => window.renderSheet(d, r), [def, refUrl]);
    const out = join(lab, 'out', basename(file).replace(/\.json$/, '.png'));
    writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
    console.log('wrote', out);
  } catch (e) {
    failed++;
    console.error(f, (e.message ?? String(e)).split('\n')[0]);
  }
}
await b.close();
srv.close();
process.exit(failed ? 1 : 0);
