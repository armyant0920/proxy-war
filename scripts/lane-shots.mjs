// Pictures of the lane game (英雄對抗) for judging how it reads (developer tool, v0.64):
//   npm run build:single && node scripts/lane-shots.mjs <folder> [--html file] [--hero id] [--melee] [--reach tiles] [--nogl] [--seed n] [--only a,b,c,d] [--seq]
// A headless page on the built single file, the page's clock in this script's hands, a fixed seed.
// A scripted player (in the page, reading what the screen's probe says is in sight, pressing the
// same keys a person would) stages four pictures of the whole field and saves each when the
// probe says the scene is there:
//   a-alone.png   a hero alone on the lane
//   b-waves.png   two waves meeting with the hero behind its line
//   d-heroes.png  three heroes fighting three (every scripted hero told to push the north lane)
//   c-tower.png   the hero under an enemy tower with its troops
// plus `*-grey.png` of b and d (greyscale, half size) and `measure.txt`: where each kind of
// thing stood on the page in each picture, to measure heights against the view from.
// --seq: also consecutive frames of what the hero does, cut round it and laid out as contact
//   sheets (`seq-<what>.png`: walking and turning, the basic attack, each ability with its key
//   held then let go, being hit), and `seq-digest.png`: ten frames of each on one sheet.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1] ?? ''; };
const has = (name) => process.argv.includes(`--${name}`);
const dir = process.argv[2];
if (!dir || dir.startsWith('--')) { console.error('usage: node scripts/lane-shots.mjs <folder> [--html file] [--hero id] [--reach tiles] [--nogl] [--seed n]'); process.exit(1); }
mkdirSync(dir, { recursive: true });
const GAME = pathToFileURL(resolve(arg('html') ?? 'dist-single/index.html')).href;
const REACH = Number(arg('reach') ?? 6.5);
const only = arg('only')?.split(',');

/** In the page: the clock, a fixed seed, a stand-in Claude, and the scripted player. */
const PAGE = `(() => {
  let now = 1000, id = 0; const q = [];
  performance.now = () => now;
  window.requestAnimationFrame = (cb) => { q.push({ id: ++id, cb }); return id; };
  window.cancelAnimationFrame = (i) => { const k = q.findIndex((x) => x.id === i); if (k >= 0) q.splice(k, 1); };
  window.__frame = (dt) => { now += dt; for (const f of q.splice(0)) f.cb(now); };
  let s = ${Number(arg('seed') ?? 7)}; Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const sample = async () => ({ text: JSON.stringify({ orders: [{ to: 'all', do: 'free', reply: '收到！' }] }), truncated: false });
  sample.limits = async () => ({ maxPromptBytes: 2000000, tools: { maxCount: 20 } });
  window.claude = { use: async (name) => (name === 'sample' ? sample : null) };
  const held = new Set();
  let mending = false;
  const key = (t, k) => window.dispatchEvent(new KeyboardEvent(t, { key: k, bubbles: true }));
  const hold = (want) => { for (const k of 'wasd') { if (want.includes(k) && !held.has(k)) { held.add(k); key('keydown', k); } else if (!want.includes(k) && held.has(k)) { held.delete(k); key('keyup', k); } } };
  const root = () => document.querySelector('#herolab');
  window.__view = () => { try { return JSON.parse(root().dataset.view || '[]'); } catch { return []; } };
  // The player: up from the base to the north lane, then a little behind its side's foremost
  // troop (or on the nearest enemy, for a hero that fights hand to hand), never under an enemy
  // tower without troops of its own there, home along the lane when badly hurt.
  window.__play = (frames, dt, o) => {
    let n = 0;
    for (; n < frames; n++) {
      window.__frame(dt);
      const v = window.__view();
      const me = v.find((t) => t.me);
      const hp = (root().dataset.hero || '').split(',');
      if (!me) { hold(''); continue; }
      const maxHp = Number(hp[4]) || 700;
      // A talent on offer: the first one (T opens the three, 1 takes it).
      const pill = root().querySelector('#hlTalent .hl-tpill');
      if (pill) { key('keydown', 't'); key('keyup', 't'); }
      else if (root().querySelector('#hlTalent.open')) { key('keydown', '1'); key('keyup', '1'); }
      if (me.hp < maxHp * 0.3) mending = true; else if (me.hp > maxHp * 0.85) mending = false;
      let want;
      if (mending) want = me.y < 11.2 && me.x > 10.5 ? { x: 9.5, y: 7.5 } : { x: 9.5, y: 20.5 };
      else if (me.y > 11.2 && me.x < 16.5) want = me.x > 13.5 ? { x: 9.5, y: me.y } : { x: 9.5, y: 7.5 };
      else {
        const lane = (t) => t.y < 12.5;
        const mine = v.filter((t) => t.mine && t.kind === 'troop' && lane(t));
        const foes = v.filter((t) => !t.mine && lane(t) && t.kind !== 'base');
        let front = 21;
        for (const t of mine) front = Math.max(front, t.x);
        let x = Math.min(o.hold ?? 99, front - o.back);
        const near = foes.filter((t) => t.kind === 'troop' || t.kind === 'hero').sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
        let y = 7.5 + (o.side ?? 0);
        if (o.melee && near && Math.hypot(near.x - me.x, near.y - me.y) < 9) { x = near.x - 0.9; y = near.y; }
        const tower = foes.filter((t) => t.kind === 'tower' || t.kind === 'fort').sort((a, b) => a.x - b.x)[0];
        if (tower) {
          const covered = mine.filter((t) => Math.hypot(t.x - tower.x, t.y - tower.y) < 8.5).length;
          x = Math.min(x, covered >= 2 ? tower.x - (o.melee ? 1.6 : 4.5) : tower.x - 11.5);
        }
        want = { x, y };
      }
      const dx = want.x - me.x, dy = want.y - me.y;
      hold((dx > 0.5 ? 'd' : dx < -0.5 ? 'a' : '') + (dy > 0.5 ? 's' : dy < -0.5 ? 'w' : ''));
      if (o.until && o.until(v, me)) break;
    }
    return n;
  };
  window.__idle = () => hold('');
})();`;
const NO_GL = `(() => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : real.call(this, kind, ...rest); }; })();`;

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 804 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.error('[page error]', e.message));
if (has('console')) page.on('console', (m) => console.log('[page]', m.text()));
await page.addInitScript({ content: PAGE });
if (has('nogl')) await page.addInitScript({ content: NO_GL });
await page.goto(GAME);

const frames = (n = 1, dt = 1000 / 60) => page.evaluate(([k, d]) => { for (let i = 0; i < k; i++) window.__frame(d); }, [n, dt]);
const key = (type, k) => page.evaluate(([t, kk]) => window.dispatchEvent(new KeyboardEvent(t, { key: kk, bubbles: true })), [type, k]);
const data = (k) => page.evaluate((kk) => document.querySelector('#herolab').dataset[kk] ?? '', k);
const view = () => page.evaluate(() => window.__view());
const stage = (order) => page.evaluate((o) => { const d = document.querySelector('#herolab').dataset; if (o) d.stage = JSON.stringify(o); else delete d.stage; }, order);

await frames(5);
await page.click('[data-action=mmHeroLanes]');
for (let i = 0; i < 60 && !(await page.$('#hlHelp [data-hl=help]')); i++) { await frames(3); await page.waitForTimeout(50); }
await page.screenshot({ path: `${dir}/card.png` });
const pick = arg('hero');
if (pick && (await page.$(`#hlHelp [data-hl="hero:${pick}"]`))) { await page.click(`#hlHelp [data-hl="hero:${pick}"]`); await frames(3); await page.screenshot({ path: `${dir}/card-${pick}.png` }); }
await page.click('#hlHelp [data-hl=help]');
await page.evaluate(() => { document.querySelector('#herolab').dataset.probe = '1'; });
await frames(30);

const box = await page.locator('#hlCanvas').boundingBox();
const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
const clip = { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, 760) };
const notes = [`field ${box.width}×${box.height}; pictures ${clip.width}×${clip.height}; zoom,tilt = ${await data('cam')}`];
const shoot = async (name, grey = false) => {
  await frames(2);
  const f = `${dir}/${name}.png`;
  await page.screenshot({ path: f, clip });
  if (grey) execFileSync('convert', [f, '-colorspace', 'Gray', '-resize', '50%', `${dir}/${name}-grey.png`]);
  const v = await view();
  notes.push(`${name}: hero,hp,lock,ready = ${await data('hero')}`, ...v.map((t) => `  ${t.mine ? 'ours ' : 'theirs'} ${t.kind.padEnd(5)} ${t.type.padEnd(14)} map (${t.x}, ${t.y}) page (${t.sx}, ${t.sy})${t.me ? '  <- the player' : ''}`));
  console.log(`saved ${f}`);
};
/** Play on (three game steps a frame) until the page's test says the scene is there, or so many seconds pass; true when it came. */
const play = async (seconds, o, until) => {
  let left = Math.ceil((seconds * 1000) / 150);
  while (left > 0) {
    const n = Math.min(left, 14);
    const done = await page.evaluate(([k, oo, u]) => { const test = u ? new Function('v', 'me', `return (${u})(v, me)`) : null; const ran = window.__play(k, 150, { ...oo, until: test }); return ran < k; }, [n, o, until ? until.toString() : null]);
    left -= n;
    if (done) return true;
    // Between chunks, the hands on the mouse: the right button on the nearest enemy in reach, skills at it as they come ready.
    const v = await view();
    const me = v.find((t) => t.me);
    if (!me) continue;
    const d = (t) => Math.hypot(t.x - me.x, t.y - me.y);
    const foes = v.filter((t) => !t.mine && t.y < 13).sort((a, b) => d(a) - d(b));
    const troopsIn = (b) => v.filter((t) => t.mine && t.kind === 'troop' && Math.hypot(t.x - b.x, t.y - b.y) < 8.5).length;
    const f = foes.find((t) => (t.kind === 'troop' || t.kind === 'hero') && d(t) <= REACH + 2) ?? foes.find((t) => t.kind !== 'troop' && t.kind !== 'hero' && d(t) <= REACH + 3 && troopsIn(t) >= 1);
    const h = (await data('hero')).split(',');
    if (!f) continue;
    if (h[2] !== String(f.id)) await page.mouse.click(f.sx, f.sy - 10, { button: 'right' });
    await page.mouse.move(f.sx, f.sy - 6);
    if (d(f) <= REACH + 1 && (f.kind === 'troop' || f.kind === 'hero')) {
      const ready = h[3] ?? '';
      const keys = ['q', 'e', 'r'];
      for (let s = 1; s < ready.length; s++) if (ready[s] === '1' && o.skills !== false) { await key('keydown', keys[s - 1]); await key('keyup', keys[s - 1]); break; }
    }
  }
  return false;
};
const want = (n) => !only || only.includes(n);
const seq = has('seq');
const digest = [];
/** Where the player's hero is on the page now. */
const heroAt = async () => { const me = (await view()).find((t) => t.me); return me ? { x: me.sx, y: me.sy } : { x: cx, y: cy }; };
/** The nearest enemy (a troop or a hero first) to the player's hero, on the page. */
const nearFoe = async () => {
  const v = await view(); const me = v.find((t) => t.me);
  if (!me) return null;
  const d = (t) => Math.hypot(t.x - me.x, t.y - me.y);
  return v.filter((t) => !t.mine && (t.kind === 'troop' || t.kind === 'hero')).sort((a, b) => d(a) - d(b))[0] ?? null;
};
/** `n` drawn frames in a row (60 a second), each saved cut round the hero, with `steps[i]` done before frame i; then one sheet. */
const film = async (name, steps, n = 48, wide = true) => {
  if (!seq) return;
  const h = await heroAt();
  const w = wide ? 520 : 346, ht = wide ? 360 : 240;
  const cut = { x: Math.max(0, Math.min(1280 - w, Math.round(h.x - w * (wide ? 0.4 : 0.5)))), y: Math.max(box.y, Math.min(box.y + 760 - ht, Math.round(h.y - ht * 0.64))), width: w, height: ht };
  const files = [];
  for (let i = 0; i < n; i++) {
    await steps[i]?.();
    await frames(1);
    const f = `${dir}/seq-${name}-${String(i).padStart(2, '0')}.jpg`;
    await page.screenshot({ path: f, clip: cut, type: 'jpeg', quality: 82 });
    files.push(f);
  }
  execFileSync('montage', [...files, '-tile', '8x', '-geometry', '260x180+2+2', '-background', '#111', `${dir}/seq-${name}.png`]);
  const some = Array.from({ length: 10 }, (_, k) => files[Math.min(n - 1, Math.round((k * (n - 1)) / 9))]);
  const row = `${dir}/seq-${name}-row.png`;
  execFileSync('montage', [...some, '-tile', '10x1', '-geometry', '182x126+1+1', '-background', '#111', row]);
  digest.push(row);
  for (const f of files) execFileSync('rm', [f]);
  console.log(`saved ${dir}/seq-${name}.png`);
  await frames(12);
};
/** A key held from frame 4 to frame 16 (its mark on the ground shows), the mouse on the nearest enemy. */
const ability = async (name, k, n = 56) => {
  const f = await nearFoe();
  if (f) await page.mouse.move(f.sx, f.sy - 8); else await page.mouse.move(cx + 200, cy - 20);
  await frames(2);
  await film(name, { 4: () => key('keydown', k), 16: () => key('keyup', k) }, n);
};
const O = { back: Number(arg('back') ?? 5.2), melee: has('melee') };

// The three heroes at their base, before anything moves.
if (!only || only.includes('0')) await shoot('0-start');
// (a) alone on the lane, before the first wave is out.
await page.mouse.move(cx + 220, cy - 20);
await play(6, { ...O, hold: 21, skills: false });
await page.evaluate(() => window.__idle());
await frames(20);
if (want('a')) await shoot('a-alone');
await film('walk-turn', { 3: () => key('keydown', 'd'), 22: () => key('keyup', 'd'), 26: () => page.mouse.move(cx - 220, cy + 60), 38: () => page.mouse.move(cx + 40, cy + 200), 44: () => key('keydown', 's'), 54: () => key('keyup', 's') }, 60, false);
await page.mouse.move(cx + 220, cy - 20);
// (b) the first waves meet in the middle, the hero behind its line.
const met = await play(40, { ...O, back: O.melee ? 5 : O.back, melee: false, skills: false }, (v) => { const a = v.filter((t) => t.kind === 'troop' && t.mine && t.y < 12), b = v.filter((t) => t.kind === 'troop' && !t.mine && t.y < 12); return a.length >= 4 && b.length >= 4 && a.some((t) => b.some((u) => Math.hypot(t.x - u.x, t.y - u.y) < 1.6)); });
await play(1.6, { ...O, back: O.melee ? 5 : O.back, melee: false, skills: false });
await page.evaluate(() => window.__idle());
if (want('b')) await shoot('b-waves', true);
if (!met) notes.push('b-waves: the waves had not met after 40 s');
if (seq) {
  // In reach of the fight: the basic attack held on the nearest enemy, then each ability, then standing in it hands off.
  await play(3, { ...O, back: O.melee ? 0 : 5, side: O.melee ? 0 : 2.4, skills: false });
  await page.evaluate(() => window.__idle());
  await page.mouse.click(cx, cy + 300, { button: 'right' });
  let f = await nearFoe();
  if (f) await page.mouse.move(f.sx, f.sy - 8);
  await film('attack', { 4: () => page.mouse.down(), 66: () => page.mouse.up() }, 72, false);
  await ability('q', 'q');
  await ability('e', 'e');
  await film('shift', { 4: () => key('keydown', 'shift'), 6: () => key('keyup', 'shift') }, 40, false);
  await play(1.5, { ...O, back: -1, melee: true, skills: false });
  await page.evaluate(() => window.__idle());
  await film('hit', {}, 56, false);
}
// (d) every scripted hero told to push the north lane: three against three in the middle.
if (want('d')) {
  await stage({ kind: 'push', lane: 0 });
  const six = (v) => v.filter((t) => t.kind === 'hero' && t.mine).length >= 3 && v.filter((t) => t.kind === 'hero' && !t.mine && Math.abs(t.sx - 640) < 520 && t.sy > 120 && t.sy < 640).length >= 3;
  let ok = await play(70, O, six);
  if (ok) { await play(1.2, O); ok = await page.evaluate((u) => new Function('v', `return (${u})(v)`)(window.__view()), six.toString()); }
  if (!ok) ok = await play(60, O, six);
  await page.evaluate(() => window.__idle());
  await shoot('d-heroes', true);
  if (!ok) notes.push('d-heroes: three against three never stood in one view; this is the last frame');
  await stage({ kind: 'free' });
  await frames(4);
  await stage(null);
}
// (c) on with the troops until they are under the enemy tower and the hero with them.
if (want('c')) {
  const under = (v, me) => { const t = v.find((x) => x.kind === 'tower' && !x.mine && x.y < 13); return !!t && Math.hypot(me.x - t.x, me.y - t.y) < 8 && v.filter((x) => x.mine && x.kind === 'troop' && Math.hypot(x.x - t.x, x.y - t.y) < 7).length >= 2; };
  const ok = await play(420, O, under);
  await play(0.9, O);
  await page.evaluate(() => window.__idle());
  await shoot('c-tower');
  if (!ok) notes.push('c-tower: the hero never stood under the enemy tower with its troops in 7 minutes; this is the last frame');
}
if (seq) {
  // The ultimate, once the hero has it (level 4): on with the game until then, then at the nearest enemy.
  for (let i = 0; i < 40 && Number((await data('hero')).split(',')[0]) < 4; i++) await play(12, { ...O, skills: false });
  await play(8, { ...O, skills: false }, (v, me) => v.some((t) => !t.mine && (t.kind === 'troop' || t.kind === 'hero') && Math.hypot(t.x - me.x, t.y - me.y) < 7));
  await page.evaluate(() => window.__idle());
  await ability('r', 'r', 96);
  if (digest.length) execFileSync('montage', [...digest, '-tile', '1x', '-geometry', '+0+3', '-background', '#111', `${dir}/seq-digest.png`]);
  for (const f of digest) execFileSync('rm', [f]);
}
writeFileSync(`${dir}/measure.txt`, notes.join('\n') + '\n');
console.log(notes.filter((l) => !l.startsWith('  ')).join('\n'));
await browser.close();
