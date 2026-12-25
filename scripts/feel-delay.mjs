// Press-to-motion and click-to-shot delay, on a stepped clock (results do not depend on how fast this machine draws).
// The lead's measuring tool of 12/25 (scratch/feel/measure.mjs), with the lane game added:
// node scripts/feel-delay.mjs ours|lanes <dist-single/index.html> [n] [hero id]  |  ref <a reference game's html> [n]
// "ours": the squad screen (landing level); "lanes": 英雄對抗, where the own hero is drawn ahead of the game and
// an attack's first drawn sign is its clip starting at the press (the shot itself follows at the next game step: also printed).
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
const [which, file, nArg, heroId] = process.argv.slice(2);
const N = Number(nArg ?? 24);
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await b.newContext({ viewport: { width: 1280, height: 760 } })).newPage();
page.on('pageerror', (e) => console.error('[page error]', e.message));
await page.clock.install();
await page.goto(pathToFileURL(file).href);
let read, fireDown, fireUp;
const hero = () => page.evaluate(() => { const a = document.querySelector('#herolab').dataset.heroAt.split(',').map(Number); return { x: a[0], y: a[1], tick: a[2], shots: a[4], face: a[5], act: a[6] ?? 0 }; });
if (which === 'lanes') {
  await page.click('[data-action=mmHeroLanes]');
  await page.waitForSelector('#herolab.lanes:not([hidden])');
  // (v0.64: the card offers the heroes; another than the first is picked there, e.g. `bulwark` for the swing.)
  if (heroId) await page.click(`#hlHelp [data-hl="hero:${heroId}"]`);
  await page.click('#hlHelp [data-hl=help]');
  await page.waitForFunction(() => !!document.querySelector('#herolab')?.dataset.heroAt);
  read = hero;
} else if (which === 'ours') {
  await page.click('[data-action=mmSquad]');
  await page.waitForSelector('#herolab.squad:not([hidden])');
  await page.click('#hlHelp [data-hl="tab:free"]');
  await page.click('#hlHelp [data-hl="pick:landing"]');
  await page.click('#hlHelp [data-hl=help]');
  await page.waitForFunction(() => !!document.querySelector('#herolab')?.dataset.heroAt);
  read = () => page.evaluate(() => { const a = document.querySelector('#herolab').dataset.heroAt.split(',').map(Number); return { x: a[0], y: a[1], tick: a[2], shots: a[4], face: a[5] }; });
} else {
  await page.click('#bStart');
  await page.waitForFunction(() => typeof P === 'object' && !!P && G.state === 'play');
  // shots: the swing timer starting is the first drawn sign of an attack there
  read = () => page.evaluate(() => ({ x: P.x, y: P.y, tick: 0, shots: P.swing > 0 ? 1 : 0, face: P.face }));
}
await page.mouse.move(900, 300);
await page.clock.pauseAt(await page.evaluate(() => Date.now() + 400));
const step = async (ms) => { await page.clock.runFor(ms); };
const moved = (a, c) => Math.abs(a.x - c.x) + Math.abs(a.y - c.y) > 1e-3;
const med = (v) => { const s = [...v].sort((a, c) => a - c); return s[Math.floor(s.length / 2)]; };
const out = { first: [], full: [], stop: [], shot: [], turn: [], act: [] };
const keys = ['d', 'a', 'w', 's'];
for (let i = 0; i < N; i++) {
  await step(200 + ((i * 7) % 50));
  const k = keys[i % 4];
  const base = await read();
  await page.keyboard.down(k);
  const pos = [base];
  for (let ms = 1; ms <= 320; ms++) { await step(1); pos.push(await read()); }
  // first drawn change; and when the drawn speed (over the last 16 ms) reaches 90% of the speed it settles at
  const first = pos.findIndex((p) => moved(p, base));
  const sp = (j) => Math.hypot(pos[j].x - pos[j - 16].x, pos[j].y - pos[j - 16].y);
  const steady = med(Array.from({ length: 60 }, (_, j) => sp(260 + j)));
  let full = -1;
  for (let j = 16; j <= 320; j++) if (sp(j) >= 0.9 * steady) { full = j; break; }
  if (first > 0 && steady > 0) { out.first.push(first); out.full.push(full); }
  const b2 = await read();
  await page.keyboard.up(k);
  const after = [b2];
  for (let ms = 1; ms <= 260; ms++) { await step(1); after.push(await read()); }
  let stop = -1;
  for (let j = 1; j <= 244; j++) if (!moved(after[j], after[j + 16])) { stop = j; break; }
  if (stop > 0) out.stop.push(stop);
}
// attack: press, first sign
// (v0.64: a lane hero's basic attack comes about once a second, so each press waits until the last
// one's wait is over; a press during that wait answers when the wait ends, which is the game's rule, not delay.)
for (let i = 0; i < N; i++) {
  await step((which === 'lanes' ? 1300 : 700) + ((i * 7) % 50));
  const base = await read();
  await page.mouse.down();
  let shot = -1, act = -1;
  for (let ms = 1; ms <= 400; ms++) {
    await step(1);
    const r = await read();
    if (act < 0 && which === 'lanes' && r.act !== base.act) act = ms;
    if (r.shots > 0 && !(base.shots > 0)) { shot = ms; break; }
  }
  await page.mouse.up();
  if (shot > 0) out.shot.push(shot);
  if (act > 0) out.act.push(act);
}
// facing: move the pointer to the other side, when has the facing turned 90% of the way
for (let i = 0; i < N; i++) {
  await step(300 + ((i * 7) % 50));
  const base = await read();
  await page.mouse.move(i % 2 ? 900 : 300, i % 2 ? 300 : 500);
  const fs = [base.face];
  for (let ms = 1; ms <= 300; ms++) { await step(1); fs.push((await read()).face); }
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const total = wrap(fs[300] - fs[0]);
  let t = -1;
  if (Math.abs(total) > 0.2) for (let j = 1; j <= 300; j++) if (Math.abs(wrap(fs[j] - fs[0])) >= 0.9 * Math.abs(total)) { t = j; break; }
  if (t > 0) out.turn.push(t);
}
const line = (name, v) => console.log(name.padEnd(34), v.length ? `n=${v.length} min ${Math.min(...v)} median ${med(v)} max ${Math.max(...v)} ms` : 'no samples');
console.log(which, file);
line('key down -> first drawn motion', out.first);
line('key down -> 90% of walking speed', out.full);
line('key up -> drawn hero stands still', out.stop);
if (which === 'lanes') line('mouse down -> attack clip starts', out.act);
line(which === 'lanes' ? 'mouse down -> the shot (game step)' : 'mouse down -> attack begins', out.shot);
line('pointer moved -> facing 90% there', out.turn);
await b.close();
