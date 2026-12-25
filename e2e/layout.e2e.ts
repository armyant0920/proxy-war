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

  // v0.62.2 (the owner: "the fullscreen button has gone missing in RTS spectate mode"; not reproduced, so every way into
  // watching is held here): your own game handed to the computer, a replay, the art test area, at desk, tablet and phone widths.
  it('全螢幕 stays in the top bar while watching: 選單 → 觀戰, a replay, the art test area, from 1536 down to 390 wide', async () => {
    const sizes = [{ width: 1536, height: 864 }, { width: 1100, height: 700 }, { width: 834, height: 600 }, { width: 600, height: 800 }, { width: 390, height: 844 }];
    const hit = (page: Page) => page.evaluate(() => {
      const el = document.querySelector('#topbar [data-action=fullscreen]');
      if (!el) return 'missing';
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.left >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5)) return 'off screen';
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el ? 'ok' : 'covered';
    });
    const page = await openGame();
    await page.click('[data-action=mmPlay]');
    await page.click('#mmPanel [data-action=skStart]');
    await page.waitForTimeout(1500);
    await page.click('[data-action=gameMenu]');
    await page.click('[data-action=spectate]');
    if (await page.isVisible('[data-action=gmClose]')) await page.click('[data-action=gmClose]');
    // (Said in plain words, not "bot".)
    expect(await page.textContent('#toasts')).toContain('雙方都由電腦操控');
    for (const vp of sizes) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(300);
      expect(await hit(page), `觀戰 ${vp.width}×${vp.height}`).toBe('ok');
    }
    // The same match as a replay.
    await page.setViewportSize(sizes[0]!);
    await page.click('[data-action=gameMenu]');
    await page.click('[data-action=replay]');
    await page.evaluate(() => { const t = document.querySelectorAll<HTMLTextAreaElement>('#overlay textarea'); t[1]!.value = t[0]!.value; });
    await page.click('[data-action=playReplay]');
    await page.waitForSelector('#replaybar.show');
    for (const vp of sizes) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(300);
      expect(await hit(page), `重播 ${vp.width}×${vp.height}`).toBe('ok');
    }
    await page.context().close();
    const art = await openGame();
    await art.click('[data-action=mmMore]');
    await art.click('#mmPanel [data-action=mmArtTest]');
    await art.click('#mmPanel [data-action=artStart]');
    await art.waitForSelector('#arttest:not([hidden])', { timeout: 120_000 });
    for (const vp of sizes) {
      await art.setViewportSize(vp);
      await art.waitForTimeout(300);
      expect(await hit(art), `美術測試區 ${vp.width}×${vp.height}`).toBe('ok');
    }
    await art.context().close();
  }, 240_000);

  // Found on the way (v0.62.2): on a small phone held sideways the 大戰場 panel ran off the screen and could not be
  // scrolled, so 開始 could not be pressed at all.
  it('667×375 phone: 大戰場\'s 開始 can be reached, and 全螢幕 and 選單 are on screen while Claude plays both sides', async () => {
    const page = await openGame({ claude: {}, viewport: { width: 667, height: 375 }, touch: true });
    await page.tap('[data-action=mmWatchAi]');
    await page.waitForSelector('#mmPanel [data-action=aiStart]');
    const panel = await page.evaluate(() => { const p = document.querySelector('#mmPanel')!; const r = p.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, scrolls: p.scrollHeight > p.clientHeight, h: innerHeight }; });
    expect(panel.top).toBeGreaterThanOrEqual(0);
    expect(panel.bottom).toBeLessThanOrEqual(panel.h);
    await page.tap('#mmPanel [data-action=aiStart]', { timeout: 10_000 });
    await page.waitForFunction(() => !!document.querySelector('#topbar [data-action=fullscreen]'), undefined, { timeout: 20_000 });
    await page.waitForTimeout(1000);
    for (const a of ['fullscreen', 'gameMenu']) {
      const r = await page.evaluate((act) => { const b = document.querySelector(`#topbar [data-action=${act}]`)!.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, w: innerWidth }; }, a);
      expect(r.l, a).toBeGreaterThanOrEqual(0);
      expect(r.r, a).toBeLessThanOrEqual(r.w + 0.5);
      expect(r.t, a).toBeGreaterThanOrEqual(-1);
    }
    await page.context().close();
  }, 90_000);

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
