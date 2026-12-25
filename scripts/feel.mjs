// How soon the hero screen answers a press, and what it looks like moving (developer tool, v0.63):
//   npm run build:single && node scripts/feel.mjs [--seq <folder> [--hero id] [--melee]] [--ref <a game's html file>] [--nogl] [--touch]
// A headless page on the built single file, with the page's clock in this script's hands (each
// drawn frame is stepped by hand, 60 a second), so every number is exact and repeatable:
//  - frames (and ms) from a key going down to the first frame the own hero is drawn somewhere
//    else, for the lane game (drawn ahead of the game) and for what the game's last two states
//    alone would show (how the squad screen draws it); the same on the squad screen itself;
//  - from the mouse button going down to the first frame of the attack clip, and to the shot;
//  - from the mouse moving to the body turning; how far the picture slides back after letting go.
// --ref: the same key-to-motion and click-to-swing on another single-file game that keeps its
//   player in `window.__ew` (the owner's reference for handling).
// --seq <folder> [--hero id] [--melee]: consecutive frames of walking, turning, the basic attack,
//   each ability and taking a hit, saved as contact sheets (PNG) in that folder, to look at
//   (scripts/lane-shots.mjs --seq does it).
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1] ?? ''; };
const has = (name) => process.argv.includes(`--${name}`);
const FRAME = 1000 / 60;
const GAME = pathToFileURL(resolve('dist-single/index.html')).href;

/** The page's clock and frames in our hands: `__frame(dt)` moves time on and runs one drawn frame. */
const CLOCK = `(() => {
  let now = 1000, id = 0; const q = [];
  performance.now = () => now;
  window.requestAnimationFrame = (cb) => { q.push({ id: ++id, cb }); return id; };
  window.cancelAnimationFrame = (i) => { const k = q.findIndex((x) => x.id === i); if (k >= 0) q.splice(k, 1); };
  window.__frame = (dt) => { now += dt; for (const f of q.splice(0)) f.cb(now); };
})();`;
const NO_GL = `(() => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : real.call(this, kind, ...rest); }; })();`;

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const touch = has('touch');

async function open(url) {
  const ctx = await browser.newContext(touch ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('[page error]', e.message));
  await page.addInitScript({ content: CLOCK });
  if (has('nogl')) await page.addInitScript({ content: NO_GL });
  await page.goto(url);
  return page;
}
const frames = (page, n = 1, dt = FRAME) => page.evaluate(([k, d]) => { for (let i = 0; i < k; i++) window.__frame(d); }, [n, dt]);
/** `n` frames (0: none), then what the screen says about the own hero (one round trip to the page). */
const feel = async (page, n = 0) => {
  const [s, casts] = await page.evaluate((k) => { for (let i = 0; i < k; i++) window.__frame(1000 / 60); const d = document.querySelector('#herolab')?.dataset; return [d?.feel ?? '', Number(d?.casts ?? 0)]; }, n);
  const [x, y, sx, sy, face, clip, shots] = s.split(',');
  return { x: +x, y: +y, sx: +sx, sy: +sy, face: +face, clip: clip ?? '', shots: +shots, casts };
};
const stats = (xs) => { const a = [...xs].sort((p, q) => p - q); return { min: a[0], median: a[Math.floor(a.length / 2)], max: a[a.length - 1] }; };
const line = (name, xs) => { const s = stats(xs); return `${name}: ${s.median} frames (${(s.median * FRAME).toFixed(0)} ms) median, ${s.min}–${s.max} frames (${(s.min * FRAME).toFixed(0)}–${(s.max * FRAME).toFixed(0)} ms) over ${xs.length} presses`; };

/** Into a game on the hero screen: the menu button, then 開始 on its card. */
async function heroScreen(action) {
  const page = await open(GAME);
  await frames(page, 5);
  await page.click(`[data-action=${action}]`);
  for (let i = 0; i < 40 && !(await page.$('#hlHelp [data-hl=help]')); i++) { await frames(page, 3); await page.waitForTimeout(50); }
  await page.click('#hlHelp [data-hl=help]');
  await page.evaluate(() => { document.querySelector('#herolab').dataset.probe = '1'; });
  await frames(page, 30);
  return page;
}

/** Presses of a key at every phase of the game's step: frames until the value read changes. */
async function untilChange(page, press, release, read, changed, trials = 12) {
  const out = [];
  for (let t = 0; t < trials; t++) {
    // A different moment of the game's 50 ms step each time (frames are 16.7 ms: an odd extra one moves the phase).
    await frames(page, 1, 3 + ((t * 7) % 47));
    await frames(page, 2);
    const before = await read(0);
    await press();
    let n = 0;
    for (; n < 30; ) { n++; if (changed(before, await read(1))) break; }
    out.push(n);
    await release();
    await frames(page, 14);
  }
  return out;
}

async function measure(name, action) {
  const page = await heroScreen(action);
  const key = (type, k) => page.evaluate(([t, kk]) => window.dispatchEvent(new KeyboardEvent(t, { key: kk, bubbles: true })), [type, k]);
  const box = await page.locator('#hlCanvas').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx + 200, cy);
  await frames(page, 10);
  console.log(`\n== ${name} ==`);
  const moved = (a, b) => Math.hypot(b.x - a.x, b.y - a.y) > 0.004;
  const movedOld = (a, b) => Math.hypot(b.sx - a.sx, b.sy - a.sy) > 0.004;
  console.log(line('key down → the hero is drawn somewhere else', await untilChange(page, () => key('keydown', 'd'), () => key('keyup', 'd'), (n) => feel(page, n), moved)));
  console.log(line('key down → it would be, drawn from the game\'s last two states alone', await untilChange(page, () => key('keydown', 'a'), () => key('keyup', 'a'), (n) => feel(page, n), movedOld)));
  // Letting go: how far the picture comes back after its furthest point (tiles).
  let worst = 0;
  for (let t = 0; t < 6; t++) {
    await key('keydown', 'd');
    await frames(page, 20 + (t % 5));
    await frames(page, 1, 3 + ((t * 11) % 47));
    await key('keyup', 'd');
    let far = -Infinity, end = 0;
    for (let i = 0; i < 20; i++) { end = (await feel(page, 1)).x; if (end > far) far = end; }
    worst = Math.max(worst, far - end);
    await key('keydown', 'a'); await frames(page, 24); await key('keyup', 'a'); await frames(page, 12);
  }
  console.log(`key up → the picture comes back at most ${worst.toFixed(3)} tiles (${(worst * 40).toFixed(1)} px at this zoom)`);
  console.log(line('mouse button down → the attack clip starts', await untilChange(page, () => page.mouse.down(), () => page.mouse.up(), (n) => feel(page, n), (a, b) => b.clip !== a.clip && b.clip !== '')));
  console.log(line('mouse button down → the shot is in the game and drawn', await untilChange(page, () => page.mouse.down(), () => page.mouse.up(), (n) => feel(page, n), (a, b) => b.casts > a.casts)));
  let flip = 1;
  console.log(line('mouse moved to the other side → the body has begun to turn', await untilChange(page, () => page.mouse.move(cx + 200 * (flip = -flip), cy + 40), async () => {}, (n) => feel(page, n), (a, b) => Math.abs(b.face - a.face) > 0.05)));
  await page.context().close();
}

/** The reference: a single-file game that keeps its player in window.__ew. */
async function reference(file) {
  const page = await open(pathToFileURL(resolve(file)).href);
  await frames(page, 5);
  await page.click('#bStart');
  await frames(page, 60);
  const read = (n) => page.evaluate((k) => { for (let i = 0; i < k; i++) window.__frame(1000 / 60); return { x: window.__ew.P.x, y: window.__ew.P.y, swing: window.__ew.P.swing }; }, n);
  const key = (type, code) => page.evaluate(([t, c]) => window.dispatchEvent(new KeyboardEvent(t, { code: c, bubbles: true })), [type, code]);
  console.log(`\n== the reference (${file}) ==`);
  console.log(line('key down → the player has moved (drawn that same frame)', await untilChange(page, () => key('keydown', 'KeyD'), () => key('keyup', 'KeyD'), read, (a, b) => Math.hypot(b.x - a.x, b.y - a.y) > 0.01)));
  await page.mouse.move(800, 400);
  console.log(line('mouse button down → the swing starts', await untilChange(page, () => page.mouse.down(), () => page.mouse.up(), read, (a, b) => b.swing > 0 && !(a.swing > 0))));
  await page.context().close();
}

/**
 * Contact sheets of what the hero does (walking and turning, the basic attack, each ability,
 * being hit): the picture tool's own (scripts/lane-shots.mjs --seq), which plays the lane game
 * to where each can be filmed. --hero <id> [--melee] picks the hero.
 */
function sequences(dir) {
  const extra = process.argv.slice(2).filter((a, i, all) => a !== '--seq' && all[i - 1] !== '--seq');
  execFileSync(process.execPath, [resolve('scripts/lane-shots.mjs'), dir, '--seq', '--only', 'a,b', ...extra], { stdio: 'inherit' });
}

if (arg('seq') !== undefined) sequences(arg('seq') || 'feel-frames');
else {
  await measure('lane game (英雄對抗)', 'mmHeroLanes');
  await measure('squad screen as it is (蟲海)', 'mmArcade');
  if (arg('ref')) await reference(arg('ref'));
}
await browser.close();
void writeFileSync;
