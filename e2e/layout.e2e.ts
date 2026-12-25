// Every button stays reachable: the top bar keeps its buttons on screen, the command card scrolls instead of overflowing.
import { afterAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { closeBrowser, openGame } from './helpers';

afterAll(closeBrowser);

async function onScreen(page: Page, sel: string): Promise<boolean> {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5;
  }, sel);
}

describe('layout', () => {
  for (const vp of [{ width: 1280, height: 800 }, { width: 760, height: 560 }])
    it(`${vp.width}×${vp.height}: 全螢幕 and 選單 stay on screen while watching AIs, and selected units' buttons are reachable`, async () => {
      const page = await openGame({ claude: {}, viewport: vp });
      await page.click('[data-action=mmWatchAi]');
      await page.click('#mmPanel input[name=aiBlue][value=bot]');
      await page.click('#mmPanel [data-action=aiStart]');
      await page.waitForTimeout(1500);
      expect(await onScreen(page, '#topbar [data-action=fullscreen]')).toBe(true);
      expect(await onScreen(page, '#topbar [data-action=gameMenu]')).toBe(true);
      await page.context().close();
      // A game of your own: select the army, every command can be scrolled into view and clicked.
      const p2 = await openGame({ viewport: vp });
      await p2.click('[data-action=mmPlay]');
      await p2.click('#mmPanel [data-action=skStart]');
      await p2.waitForTimeout(500);
      await p2.keyboard.press('Control+a').catch(() => undefined);
      await p2.evaluate(() => (document.querySelector('[data-action=selectArmy]') as HTMLElement | null)?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })));
      await p2.waitForTimeout(300);
      const n = await p2.locator('#commands button').count();
      expect(n).toBeGreaterThan(0);
      // Measured in one go in the page: the buttons are redrawn as the game runs, so holding on to one can go stale.
      const below = await p2.evaluate((h) => [...document.querySelectorAll('#commands button')].filter((b) => {
        b.scrollIntoView({ block: 'nearest' });
        return b.getBoundingClientRect().bottom > h + 0.5;
      }).length, vp.height);
      expect(below).toBe(0);
      expect(await onScreen(p2, '#topbar [data-action=gameMenu]')).toBe(true);
      // When the buttons do not all fit, a clear badge says there are more below.
      const overflow = await p2.evaluate(() => { const c = document.querySelector('#commands')!; return c.scrollHeight - c.clientHeight; });
      if (overflow > 4) {
        await p2.evaluate(() => (document.querySelector('#commands')!.scrollTop = 0));
        await p2.waitForTimeout(200);
        expect(await p2.isVisible('#morecue')).toBe(true);
      }
      await p2.context().close();
    });

  // #65: on a phone every button of the hero test area's top bar can be reached, and the field keeps most of the screen.
  for (const vp of [{ width: 844, height: 390 }, { width: 390, height: 844 }])
    it(`${vp.width}×${vp.height}: every button on the hero test area's top bar is on screen`, async () => {
      const page = await openGame({ viewport: vp, touch: true });
      await page.tap('[data-action=mmMore]');
      await page.tap('#mmPanel [data-action=mmHeroLab]');
      await page.waitForSelector('#herolab:not([hidden])');
      // Folded into 「☰ 選單」 on a phone (v0.47.2): the field gets the whole screen; opened, every button is on screen.
      const full = await page.evaluate(() => document.querySelector('#herolab .hl-stage')!.getBoundingClientRect().height);
      expect(full).toBeGreaterThan(vp.height * 0.95);
      await page.tap('#herolab .hl-menu');
      const n = await page.locator('#herolab .hl-top button').count();
      expect(n).toBeGreaterThan(8);
      const off = await page.evaluate(() => [...document.querySelectorAll('#herolab .hl-top button')]
        .filter((el) => getComputedStyle(el).display !== 'none') // (buttons for the other screen, e.g. the squad mission's 重新開始)
        .filter((el) => { const r = el.getBoundingClientRect(); return !(r.width > 0 && r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5); })
        .map((el) => el.textContent));
      expect(off).toEqual([]);
      await page.tap('#herolab [data-hl=close]');
      await page.waitForSelector('#herolab', { state: 'hidden' });
      await page.context().close();
    });
});
