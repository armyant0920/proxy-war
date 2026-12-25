// The browser gives the page no 3D surface, or takes it away mid-game (v0.60.1; found by the
// user: the squad's models were gone and nothing on screen said why).
import { afterAll, describe, expect, it } from 'vitest';
import { closeBrowser, openGame } from './helpers';

afterAll(closeBrowser);

const start = async (page: Awaited<ReturnType<typeof openGame>>) => {
  await page.click('[data-action=mmArcade]');
  await page.waitForSelector('#herolab.squad:not([hidden])');
  await page.click('#hlHelp [data-hl=help]');
};

describe('no 3D', () => {
  it('none from the start: the squad plays on with flat pictures and says so; asked again once the browser can, the models are back', async () => {
    const page = await openGame({ noGl: true });
    await start(page);
    await page.waitForSelector('#hlGlNote');
    const text = await page.$eval('#hlGlNote', (e) => e.textContent ?? '');
    expect(text).toContain('沒辦法顯示 3D 角色');
    expect(text).toContain('重新整理頁面');
    // The game runs: the mission clock moves.
    const clock = () => page.$eval('#hlMission', (e) => e.textContent ?? '');
    const a = await clock();
    await page.waitForTimeout(2500);
    expect(await clock()).not.toBe(a);
    await page.click('#hlGlNote [data-hl="glnote:retry"]');
    expect(await page.$('#hlGlNote')).not.toBeNull(); // still none
    await page.evaluate(() => { (window as unknown as { __gl: boolean }).__gl = true; });
    await page.click('#hlGlNote [data-hl="glnote:retry"]');
    await page.waitForSelector('#hlGlNote', { state: 'detached' });
    expect(await page.$eval('#herolab canvas.hl-3d', (c) => !(c as HTMLCanvasElement).hidden)).toBe(true);
    await page.context().close();
  });

  it('taken away mid-game: said, drawn flat meanwhile, and back by itself when the browser returns it', async () => {
    const page = await openGame();
    await start(page);
    await page.waitForTimeout(1500);
    expect(await page.$('#hlGlNote')).toBeNull();
    const lose = (back: boolean) => page.evaluate((b) => {
      const c = document.querySelector('#herolab canvas.hl-3d') as HTMLCanvasElement;
      const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext;
      const w = window as unknown as { __lose?: WEBGL_lose_context | null };
      w.__lose ??= gl.getExtension('WEBGL_lose_context');
      if (b) w.__lose!.restoreContext(); else w.__lose!.loseContext();
    }, back);
    await lose(false);
    await page.waitForSelector('#hlGlNote');
    expect(await page.$eval('#hlGlNote', (e) => e.textContent ?? '')).toContain('暫時收走');
    await lose(true);
    await page.waitForSelector('#hlGlNote', { state: 'detached' });
    await page.context().close();
  });

  it('the character editor says so where the preview would be', async () => {
    const page = await openGame({ noGl: true });
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmCharEditor]');
    await page.waitForSelector('#chNoGl:not([hidden])');
    expect(await page.$eval('#chNoGl', (e) => e.textContent ?? '')).toContain('沒辦法顯示 3D 畫面');
    await page.context().close();
  });
});
