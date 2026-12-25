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
  it('none from the start: the squad is painted the plain way and the game says so; asked again once the browser can, the fine way is back', async () => {
    const page = await openGame({ noGl: true });
    await start(page);
    await page.waitForSelector('#hlGlNote');
    const text = await page.$eval('#hlGlNote', (e) => e.textContent ?? '');
    expect(text).toContain('簡化畫法');
    expect(text).toContain('重新整理頁面');
    // The bodies are painted without the graphics card (not left as discs), and the menu says which way is in use.
    await page.waitForSelector('#herolab[data-bodies=plain]');
    expect(await page.textContent('[data-hl=bodies]')).toBe('角色畫法：簡化');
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
    await page.waitForSelector('#herolab[data-bodies=fine]');
    expect(await page.textContent('[data-hl=bodies]')).toBe('角色畫法：精細');
    await page.context().close();
  });

  it('the player can switch to the plain way and back (something wrong with the fine one on this device)', async () => {
    const page = await openGame();
    await start(page);
    await page.waitForSelector('#herolab[data-bodies=fine]');
    await page.click('[data-hl=bodies]');
    await page.waitForSelector('#herolab[data-bodies=plain]');
    expect(await page.textContent('[data-hl=bodies]')).toBe('角色畫法：簡化');
    expect(await page.$('#hlGlNote')).toBeNull(); // chosen, not a fault: nothing to explain
    expect(await page.$eval('#herolab canvas.hl-3d', (c) => (c as HTMLCanvasElement).hidden)).toBe(true);
    // Kept for the next game on this device.
    expect(await page.evaluate(() => localStorage.getItem('proxy-war:plain-bodies'))).toBe('1');
    await page.click('[data-hl=bodies]');
    await page.waitForSelector('#herolab[data-bodies=fine]');
    await page.context().close();
  });

  it('none given: the exported match says what the browser answered when asked (v0.60.3)', async () => {
    const page = await openGame({ noGl: true, claude: {} });
    await start(page);
    await page.waitForSelector('#herolab[data-bodies=plain]');
    await page.click('[data-hl=export]');
    await page.waitForFunction(() => ((window as unknown as { __saved: unknown[] }).__saved ?? []).length > 0);
    const file = await page.evaluate(() => (window as unknown as { __saved: { data: string }[] }).__saved.at(-1)!);
    const gl = (JSON.parse(file.data) as { client: { gl: { state: string; softTris: number; probe: { webgl2: boolean; webgl: boolean; framed: boolean } } } }).client.gl;
    expect(gl.state).toBe('none');
    expect(gl.probe).toMatchObject({ webgl2: false, webgl: false, framed: false });
    expect(gl.softTris).toBeGreaterThan(0);
    await page.context().close();
  });

  it('the command modes draw their units as models all the same, and the menu switches to the plain shapes and back (v0.61.2)', async () => {
    const page = await openGame({ noGl: true });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.click('[data-action=mmPlay]');
    await page.click('#mmPanel [data-action=skStart]');
    await page.waitForSelector('body[data-unit-look=models]', { timeout: 60_000 });
    await page.click('[data-action=gameMenu]');
    expect(await page.textContent('[data-action=unitLook]')).toContain('單位畫法：模型');
    await page.click('[data-action=unitLook]');
    await page.waitForSelector('body[data-unit-look=shapes]');
    expect(await page.textContent('[data-action=unitLook]')).toContain('單位畫法：圖形');
    await page.click('[data-action=unitLook]');
    await page.waitForSelector('body[data-unit-look=models]', { timeout: 60_000 });
    expect(errors).toEqual([]);
    await page.context().close();
  }, 150_000);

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
    await page.waitForSelector('#herolab[data-bodies=plain]');
    await lose(true);
    await page.waitForSelector('#hlGlNote', { state: 'detached' });
    await page.context().close();
  });

  it('the character editor says so and paints its preview the plain way', async () => {
    const page = await openGame({ noGl: true });
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmCharEditor]');
    await page.waitForSelector('#chNoGl:not([hidden])');
    expect(await page.$eval('#chNoGl', (e) => e.textContent ?? '')).toContain('簡化畫法');
    // The preview is painted all the same: its middle is not the bare background.
    await page.waitForFunction(() => {
      const cv = document.querySelector('#chCanvas') as HTMLCanvasElement;
      const g = cv.getContext('2d');
      if (!g || !cv.width) return false;
      const d = g.getImageData(0, 0, cv.width, cv.height).data;
      let other = 0;
      for (let i = 0; i < d.length; i += 4 * 7) if (Math.abs(d[i]! - 0x2a) + Math.abs(d[i + 1]! - 0x30) + Math.abs(d[i + 2]! - 0x22) > 24) other++;
      return other > 200;
    }, undefined, { timeout: 10_000 });
    await page.context().close();
  });
});
