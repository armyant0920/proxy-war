import { afterAll, it } from 'vitest';
import { closeBrowser, openGame } from './helpers';
afterAll(closeBrowser);
it('frame cost', async () => {
  for (const scene of ['mmHeroLab', 'mmSquad']) {
    const page = await openGame({ viewport: { width: 1280, height: 720 } });
    // Count the batches given to the graphics card (works on any build).
    await page.evaluate(() => {
      const w = window as any; w.__draws = 0;
      for (const P of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype] as any[]) for (const f of ['drawArrays', 'drawElements']) {
        const o = P[f]; P[f] = function (this: unknown, ...a: unknown[]) { w.__draws++; return o.apply(this, a); };
      }
    });
    await page.click('[data-action=mmMore]');
    await page.click(`#mmPanel [data-action=${scene}]`);
    await page.waitForSelector('#herolab:not([hidden])');
    await page.click('#hlHelp [data-hl=help]').catch(() => undefined);
    if (scene === 'mmHeroLab') await page.click('#herolab [data-hl="mode:twin"]').then(() => page.click('#hlHelp [data-hl=help]')).catch(() => undefined);
    await page.keyboard.press('p'); // the frame meter: 3D batches per frame
    await page.waitForTimeout(8000); // let the mission get going (creatures, teammates)
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
    await page.evaluate(() => { (window as any).__ft = []; (window as any).__draws = 0; let l = performance.now(); const f = (t: number) => { (window as any).__ft.push(t - l); l = t; const m = (performance as any).memory?.usedJSHeapSize ?? 0; const w = window as any; if (w.__hp !== undefined) { if (m > w.__hp) w.__alloc = (w.__alloc ?? 0) + (m - w.__hp); else w.__gcs = (w.__gcs ?? 0) + 1; } w.__hp = m; if ((window as any).__ft.length < 400) requestAnimationFrame(f); }; requestAnimationFrame(f); });
    await page.waitForTimeout(6000);
    const { profile } = await cdp.send('Profiler.stop');
    const ft: number[] = await page.evaluate(() => (window as any).__ft);
    const calls = await page.evaluate(() => Math.round((window as any).__draws / (window as any).__ft.length));
    const mem = await page.evaluate(() => ({ mb: Math.round(((window as any).__alloc ?? 0) / 1e5) / 10, gcs: (window as any).__gcs ?? 0 }));
    const s = [...ft].sort((a, b) => a - b);
    const self = new Map<string, number>();
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    (profile.samples ?? []).forEach((id, i) => { const n = byId.get(id)!; const k = `${n.callFrame.functionName || '(anon)'}`; self.set(k, (self.get(k) ?? 0) + (profile.timeDeltas?.[i] ?? 0) / 1000); });
    const total = [...self.values()].reduce((a, b) => a + b, 0);
    const top = [...self].filter(([k]) => !['(idle)', '(program)'].includes(k)).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k}:${Math.round(v)}`).join(' ');
    console.log('SCENE', scene, 'frames', ft.length, 'p50', s[Math.floor(s.length / 2)]!.toFixed(0), 'p95', s[Math.floor(s.length * 0.95)]!.toFixed(0), 'max', s[s.length - 1]!.toFixed(0), '3D batches', calls, 'GC ms', Math.round(self.get('(garbage collector)') ?? 0), '| idle', Math.round(self.get('(idle)') ?? 0), 'of', Math.round(total), '| top', top);
    await page.context().close();
  }
}, 120000);
