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
      for (let i = 0; i < n; i++) {
        const b = p2.locator('#commands button').nth(i);
        await b.scrollIntoViewIfNeeded();
        const box = await b.boundingBox();
        expect(box && box.y + box.height <= vp.height + 0.5).toBe(true);
      }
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
});
