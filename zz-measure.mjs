import { chromium } from 'playwright';
const [file, secs = '60', throttle = '4', music = 'on'] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.addInitScript(() => {
  const f = [];
  window.__frames = f;
  let last = 0;
  const loop = (t) => { if (last) f.push(t - last); last = t; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
});
if (music === 'off') await p.addInitScript(() => localStorage.setItem('proxy-war:music-off', '1'));
await p.goto('file://' + file);
await p.waitForSelector('#mainmenu:not([hidden])');
await p.tap('[data-action=mmMore]');
await p.tap('#mmPanel [data-action=mmSquad]');
await p.waitForSelector('#herolab:not([hidden])');
await p.waitForTimeout(500);
await p.tap('#hlHelp [data-hl=help]').catch(() => {});
const cdp = await ctx.newCDPSession(p);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(throttle) });
await cdp.send('Performance.enable');
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
await p.evaluate(() => { window.__frames.length = 0; });
const t0 = Date.now();
const samples = [];
let k = 0;
// Left thumb walks around in a slow circle, right thumb aims and fires in a sweeping direction.
await touch('touchStart', [{ x: 150, y: 250, id: 1 }]);
await touch('touchStart', [{ x: 150, y: 250, id: 1 }, { x: 680, y: 250, id: 2 }]);
while (Date.now() - t0 < Number(secs) * 1000) {
  k++;
  const a = k * 0.05, c = k * 0.13;
  await touch('touchMove', [{ x: 150 + Math.cos(a) * 40, y: 250 + Math.sin(a) * 40, id: 1 }, { x: 680 + Math.cos(c) * 45, y: 250 + Math.sin(c) * 45, id: 2 }]);
  await p.waitForTimeout(50);
  if (Date.now() - t0 > (samples.length + 1) * 10000) {
    const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const f = await p.evaluate(() => window.__frames.splice(0));
    f.sort((x, y) => x - y);
    samples.push({ t: Math.round((Date.now() - t0) / 1000), fps: +(1000 / (f.reduce((s, x) => s + x, 0) / f.length)).toFixed(1), p95: Math.round(f[Math.floor(f.length * 0.95)] ?? 0), max: Math.round(f[f.length - 1] ?? 0), heapMB: +(m.JSHeapUsedSize / 1e6).toFixed(1), nodes: m.Nodes, listeners: m.JSEventListeners });
  }
}
await touch('touchEnd', []);
const info = await p.evaluate(() => ({ text: document.querySelector('#hlMission')?.textContent?.slice(0, 80) }));
console.log(JSON.stringify({ file: file.split('/').pop(), samples, info, errs: errs.slice(0, 3) }));
await b.close();
