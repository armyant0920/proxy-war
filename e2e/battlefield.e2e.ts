// v0.62.2: the command modes' battlefield is dressed (grounds by region, scenery on the blocked tiles, each
// faction's buildings on their own ground), with or without a graphics card; the squad's levels are left as they are.
import { afterAll, describe, expect, it } from 'vitest';
import { closeBrowser, openGame } from './helpers';

afterAll(closeBrowser);

const THEMES = ['desert', 'quarry', 'frost'];

describe('the battlefield', () => {
  for (const noGl of [false, true])
    it(`${noGl ? 'without' : 'with'} a graphics card: a match is dressed in one of the themes, its scenery stands on the ground, and nothing breaks`, async () => {
      const page = await openGame({ noGl });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.click('[data-action=mmPlay]');
      await page.fill('#skSeed', '7');
      await page.click('#mmPanel [data-action=skStart]');
      await page.waitForFunction((t) => t.includes(document.body.dataset.battlefield ?? ''), THEMES, { timeout: 30_000 });
      await page.waitForFunction(() => Number(document.body.dataset.scenery) > 40, undefined, { timeout: 90_000 });
      await page.waitForSelector('body[data-unit-look=models]', { timeout: 90_000 });
      // The same map again is the same battlefield.
      const first = await page.evaluate(() => [document.body.dataset.battlefield, document.body.dataset.scenery]);
      await page.click('[data-action=gameMenu]');
      await page.click('[data-action=restart]');
      await page.waitForTimeout(1500);
      expect(await page.evaluate(() => [document.body.dataset.battlefield, document.body.dataset.scenery])).toEqual(first);
      // The plain shapes for units leave the scenery where it is (it costs nothing once painted).
      await page.click('[data-action=gameMenu]');
      await page.click('[data-action=unitLook]');
      await page.waitForSelector('body[data-unit-look=shapes]');
      await page.click('[data-action=gmClose]');
      await page.waitForTimeout(800);
      expect(Number(await page.evaluate(() => document.body.dataset.scenery))).toBeGreaterThan(40);
      // The game runs: the clock moves.
      const clock = () => page.$eval('#topbar', (e) => /時間\s*(\d+:\d+)/.exec(e.textContent ?? '')?.[1]);
      const a = await clock();
      await page.waitForTimeout(2500);
      expect(await clock()).not.toBe(a);
      expect(errors).toEqual([]);
      await page.screenshot({ path: `/tmp/battlefield-${noGl ? 'nogl' : 'gl'}.png` });
      await page.context().close();
    }, 200_000);

  it('a different map can get a different theme', async () => {
    const seen = new Set<string>();
    for (const seed of ['7', '8', '9']) {
      const page = await openGame();
      await page.click('[data-action=mmPlay]');
      await page.fill('#skSeed', seed);
      await page.click('#mmPanel [data-action=skStart]');
      await page.waitForFunction((t) => t.includes(document.body.dataset.battlefield ?? ''), THEMES, { timeout: 30_000 });
      seen.add((await page.evaluate(() => document.body.dataset.battlefield))!);
      await page.context().close();
    }
    expect(seen.size).toBeGreaterThan(1);
  }, 120_000);
});
