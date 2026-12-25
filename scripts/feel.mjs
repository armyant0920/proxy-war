// How soon the hero screen answers a press, and what it looks like moving (developer tool, v0.63):
//   npm run build:single && node scripts/feel.mjs [--seq <folder>] [--ref <a game's html file>] [--nogl] [--touch]
// A headless page on the built single file, with the page's clock in this script's hands (each
// drawn frame is stepped by hand, 60 a second), so every number is exact and repeatable:
//  - frames (and ms) from a key going down to the first frame the own hero is drawn somewhere
//    else, for the lane game (drawn ahead of the game) and for what the game's last two states
//    alone would show (how the squad screen draws it); the same on the squad screen itself;
//  - from the mouse button going down to the first frame of the attack clip, and to the shot;
//  - from the mouse moving to the body turning; how far the picture slides back after letting go.
// --ref: the same key-to-motion and click-to-swing on another single-file game that keeps its
//   player in `window.__ew` (the owner's reference for handling).
// --seq: 60 consecutive frames of walking, turning, firing, each skill, a roll and taking a hit,
//   saved as contact sheets (PNG) in that folder, to look at (--only a,b: just those sequences).
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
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

/** Contact sheets: 60 consecutive frames of each thing the hero does, cut round the hero. */
async function sequences(dir) {
  mkdirSync(dir, { recursive: true });
  const page = await heroScreen('mmHeroLanes');
  const key = (type, k) => page.evaluate(([t, kk]) => window.dispatchEvent(new KeyboardEvent(t, { key: kk, bubbles: true })), [type, k]);
  const box = await page.locator('#hlCanvas').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const near = { x: Math.round(cx - 180), y: Math.round(cy - 150), width: 360, height: 300 };
  const only = arg('only')?.split(',');
  /** Run `steps` (frame number → what to do), shooting every frame; then lay the frames out as one picture. */
  const wide = { x: Math.round(cx - 270), y: Math.round(cy - 170), width: 540, height: 340 };
  const film = async (name, steps, n = 60, clip = near) => {
    if (only && !only.includes(name)) { for (let i = 0; i < n; i++) { await steps[i]?.(); await frames(page, 1); } return; }
    const files = [];
    for (let i = 0; i < n; i++) {
      await steps[i]?.();
      await frames(page, 1);
      const f = `${dir}/${name}-${String(i).padStart(2, '0')}.jpg`;
      await page.screenshot({ path: f, clip, type: 'jpeg', quality: 80 });
      files.push(f);
    }
    execFileSync('montage', [...files, '-tile', '10x', '-geometry', clip === near ? '240x200+2+2' : '260x164+2+2', '-background', '#111', `${dir}/${name}.png`]);
    for (const f of files) execFileSync('rm', [f]);
    console.log(`  ${dir}/${name}.png`);
    await frames(page, 20);
  };
  const data = (k) => page.evaluate((kk) => document.querySelector('#herolab').dataset[kk] ?? '', k);
  /** Game time on quickly (three game steps a frame), nothing filmed. */
  const fast = (seconds) => frames(page, Math.ceil((seconds * 1000) / 150), 150);
  console.log('\n== frame sequences ==');
  await page.mouse.move(cx + 220, cy - 30);
  await frames(page, 20);
  await film('walk-start-stop', { 5: () => key('keydown', 'd'), 35: () => key('keyup', 'd'), 45: () => key('keydown', 's'), 55: () => key('keyup', 's') });
  await film('turn', { 5: () => page.mouse.move(cx - 220, cy - 30), 25: () => page.mouse.move(cx, cy + 180), 45: () => page.mouse.move(cx + 220, cy - 30) });
  await film('fire', { 5: () => page.mouse.down(), 45: () => page.mouse.up() });
  await film('walk-and-fire', { 3: () => key('keydown', 'w'), 8: () => page.mouse.down(), 40: () => page.mouse.up(), 50: () => key('keyup', 'w') });
  await film('grenade', { 5: () => key('keydown', 'q'), 6: () => key('keyup', 'q') });
  await film('concussion', { 5: () => key('keydown', 'e'), 6: () => key('keyup', 'e') });
  await film('roll', { 3: () => key('keydown', 'a'), 10: () => key('keydown', 'shift'), 11: () => key('keyup', 'shift'), 40: () => key('keyup', 'a') });
  // Up to the north lane, then toward whatever enemy is nearest, keeping it in reach and firing
  // at it by the lock (right button), coming back after a fall: until level 4 (the railgun) or some 10 minutes.
  const held = new Set();
  const hold = async (want) => { for (const k of 'wasd') { if (want.includes(k) && !held.has(k)) { held.add(k); await key('keydown', k); } else if (!want.includes(k) && held.has(k)) { held.delete(k); await key('keyup', k); } } };
  const foe = async () => { const f = (await data('foe')).split(',').map(Number); return f[0] ? { id: f[0], x: f[1], y: f[2], d: f[3], dx: f[5], dy: f[6] } : null; };
  const hero = async () => { const h = (await data('hero')).split(','); return { level: Number(h[0]), hp: Number(h[1]), lock: h[2] }; };
  /** Walk until the nearest enemy is `near` tiles away or less (east along the lane while none is in sight). */
  const approach = async (near, maxFrames = 900) => {
    for (let i = 0; i < maxFrames; i += 6) {
      const f = await foe();
      if (f && f.d <= near) break;
      await hold(!f ? 'd' : `${f.dx > 0.8 ? 'd' : f.dx < -0.8 ? 'a' : ''}${f.dy > 0.8 ? 's' : f.dy < -0.8 ? 'w' : ''}`);
      await frames(page, 6);
    }
    await hold('');
    await frames(page, 3);
    return foe();
  };
  await hold('w'); await fast(3.4); await hold('');
  // (While time runs fast the 3D bodies are not drawn: the frame meter's own switch, P.)
  await key('keydown', 'p'); await key('keyup', 'p');
  await frames(page, 2);
  await page.click('#hlPerfOff [data-hl="perfoff:gl"]');
  /** On its feet (waiting out a fall, then up to the lane again) and within `near` tiles of an enemy. */
  const ready = async (near) => {
    for (let i = 0; i < 40; i++) {
      if (!(await hero()).hp) { await hold(''); while (!(await hero()).hp) await fast(2); await hold('w'); await fast(3.4); await hold(''); }
      const f = await approach(near, 300);
      if (f && f.d <= near + 0.5 && (await hero()).hp) return f;
    }
    return null;
  };
  for (let i = 0; i < 90 && (await hero()).level < 4; i++) {
    const f = await ready(6.5);
    if (f && !(await hero()).lock) await page.mouse.click(f.x, f.y - 8, { button: 'right' });
    await fast(4);
  }
  await page.click('#hlPerfOff [data-hl="perfoff:gl"]');
  await key('keydown', 'p'); await key('keyup', 'p');
  await frames(page, 30);
  console.log(`  (hero: level,hp,lock = ${await data('hero')}; nearest enemy: id,x,y,tiles,hp = ${await data('foe')})`);
  await page.mouse.click(cx, cy + 250, { button: 'right' });
  let f = await ready(4.5);
  if (f) {
    await film('lock-and-hit', { 5: async () => { f = (await foe()) ?? f; await page.mouse.click(f.x, f.y - 8, { button: 'right' }); } }, 80, wide);
    await page.screenshot({ path: `${dir}/fight.png` }); // the whole screen as it is in a fight
    await page.mouse.click(cx, cy + 250, { button: 'right' });
    f = (await ready(5)) ?? f;
    await page.mouse.move(f.x, f.y);
    await film('railgun', { 5: () => key('keydown', 'r'), 6: () => key('keyup', 'r') }, 70, wide);
    f = (await ready(5)) ?? f;
    await page.mouse.move(f.x, f.y);
    await film('grenade-hit', { 5: () => key('keydown', 'q'), 6: () => key('keyup', 'q') }, 60, wide);
    f = (await ready(2.5)) ?? f;
    await page.mouse.move(f.x, f.y);
    const before = [await data('casts'), await data('foe'), await data('hero')];
    await film('concussion-hit', { 5: () => key('keydown', 'e'), 6: () => key('keyup', 'e') }, 60, wide);
    console.log(`  (the blast: skills used ${before[0] || 0} → ${(await data('casts')) || 0}; refused: ${(await data('refusedWhy')) || 'nothing'}; enemy before ${before[1]}, after ${await data('foe')}; hero before ${before[2]})`);
    // In among them, hands off: what taking hits looks like (and the hero fighting back by itself).
    await ready(2);
    await film('taking-hits', {}, 80, wide);
    // The whole screen at the moment the hero falls.
    for (let i = 0; i < 400 && (await hero()).hp; i++) await frames(page, 6);
    await frames(page, 20);
    await page.screenshot({ path: `${dir}/fallen.png` });
  } else console.log('  (no enemy came into reach: the fighting sequences are left out)');
  console.log(`  (after: hero level,hp,lock = ${await data('hero')})`);
  await page.context().close();
}

if (arg('seq') !== undefined) await sequences(arg('seq') || 'feel-frames');
else {
  await measure('lane game (英雄對抗)', 'mmHeroLanes');
  await measure('squad screen as it is (蟲海)', 'mmArcade');
  if (arg('ref')) await reference(arg('ref'));
}
await browser.close();
void writeFileSync;
