import { afterAll, it } from 'vitest';
import { closeBrowser, openGame } from './helpers';
afterAll(closeBrowser);
it('frame cost', async () => {
  for (const scene of ['mmHeroLab', 'mmSquad']) {
    const page = await openGame({ viewport: { width: 1280, height: 720 } });
    await page.click('[data-action=mmMore]');
    await page.click(`#mmPanel [data-action=${scene}]`);
    await page.waitForSelector('#herolab:not([hidden])');
    await page.click('#hlHelp [data-hl=help]').catch(() => undefined);
    if (scene === 'mmHeroLab') await page.click('#herolab [data-hl="mode:twin"]').then(() => page.click('#hlHelp [data-hl=help]')).catch(() => undefined);
    await page.waitForTimeout(8000); // let the mission get going (creatures, teammates)
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
    await page.evaluate(() => { (window as any).__ft = []; let l = performance.now(); const f = (t: number) => { (window as any).__ft.push(t - l); l = t; if ((window as any).__ft.length < 400) requestAnimationFrame(f); }; requestAnimationFrame(f); });
    await page.waitForTimeout(6000);
    const { profile } = await cdp.send('Profiler.stop');
    const ft: number[] = await page.evaluate(() => (window as any).__ft);
    const s = [...ft].sort((a, b) => a - b);
    const self = new Map<string, number>();
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    (profile.samples ?? []).forEach((id, i) => { const n = byId.get(id)!; const k = `${n.callFrame.functionName || '(anon)'}`; self.set(k, (self.get(k) ?? 0) + (profile.timeDeltas?.[i] ?? 0) / 1000); });
    const total = [...self.values()].reduce((a, b) => a + b, 0);
    const top = [...self].filter(([k]) => !['(idle)', '(program)'].includes(k)).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k}:${Math.round(v)}`).join(' ');
    console.log('SCENE', scene, 'frames', ft.length, 'p50', s[Math.floor(s.length / 2)]!.toFixed(0), 'p95', s[Math.floor(s.length * 0.95)]!.toFixed(0), 'max', s[s.length - 1]!.toFixed(0), '| idle', Math.round(self.get('(idle)') ?? 0), 'of', Math.round(total), '| top', top);
    await page.context().close();
  }
}, 120000);
