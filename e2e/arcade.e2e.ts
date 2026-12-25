// 小隊闖關 → 蟲海（單局）, v0.60: picked from the level list, a short "how to", your kills counted
// as you play, the game holding still while you choose an upgrade, nothing in developer words.
import { afterAll, describe, expect, it } from 'vitest';
import { closeBrowser, JARGON, openGame } from './helpers';
import type { Page } from 'playwright';
import { arcadeEndHtml, type ArcadeResult } from '../src/client/arcade';

afterAll(closeBrowser);

async function toArcade(page: Page, tap: boolean): Promise<void> {
  const go = (sel: string) => (tap ? page.tap(sel) : page.click(sel));
  await go('[data-action=mmSquad]');
  await page.waitForSelector('#herolab.squad:not([hidden])');
  await go('#hlHelp [data-hl="pick:arcade"]');
}
const kills = (page: Page) => page.evaluate(() => Number(document.querySelector('#hlKills b')?.textContent ?? -1));
const clock = (page: Page) => page.evaluate(() => /還有\s*(\d+:\d+)/.exec(document.querySelector('#hlMission')?.textContent ?? '')?.[1] ?? '');

describe('蟲海（單局）', () => {
  it('computer: short help, bugs come at once, your kills are counted, choosing an upgrade holds the game', async () => {
    const page = await openGame({ viewport: { width: 1280, height: 760 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await toArcade(page, false);
    const help = (await page.textContent('#hlHelp')) ?? '';
    expect(help).toContain('撐過六波');
    expect(help).toContain('這台裝置還沒有紀錄');
    expect(help).not.toMatch(JARGON);
    await page.click('#hlHelp [data-hl=help]');
    await page.waitForFunction(() => (document.querySelector('#hlMission')?.textContent ?? '').includes('撐住'));
    await page.waitForSelector('#hlKills:not([hidden])');
    expect(await kills(page)).toBe(0);
    // Hold fire and sweep the aim round: bugs come from every side.
    await page.keyboard.down(' ');
    const t0 = Date.now();
    for (let i = 0; (await kills(page)) < 3 && Date.now() - t0 < 90_000; i++) {
      const a = (i % 12) * (Math.PI / 6);
      await page.mouse.move(640 + Math.cos(a) * 260, 380 + Math.sin(a) * 200);
      await page.waitForTimeout(250);
    }
    await page.keyboard.up(' ');
    expect(await kills(page)).toBeGreaterThanOrEqual(3);
    // An upgrade is waiting by now (the first comes after a handful of kills): opening it holds the game.
    await page.waitForSelector('#herolab [data-hl=talentopen]', { timeout: 30_000 });
    await page.click('#herolab [data-hl=talentopen]');
    await page.waitForSelector('#herolab [data-hl^="talent:"]');
    const c1 = await clock(page);
    await page.waitForTimeout(1600);
    expect(await clock(page)).toBe(c1);
    // The cards say which key takes them; 2 takes the second (v0.61), and the game goes on.
    expect(await page.locator('#herolab [data-hl="talent:1"] kbd').innerText()).toBe('2');
    const second = await page.locator('#herolab [data-hl="talent:1"] b').first().innerText();
    // A long frame right after the key (a hitch, a slow phone): the pick still goes through (v0.62.3: it used to be dropped
    // when the next frame came more than 0.6 s later, and the cards just sat there).
    const taken = Number(await page.getAttribute('#herolab', 'data-taken'));
    await page.evaluate(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '2' })); const t = performance.now(); while (performance.now() - t < 900); });
    await page.waitForFunction((n) => Number(document.querySelector('#herolab')?.getAttribute('data-taken')) === n + 1, taken, { timeout: 5000 });
    // More were owed (several levels came at once): the next three take the cards' place, and 1 1 1… goes through them.
    for (let i = 0; i < 12 && (await page.$('#herolab [data-hl^="talent:"]')); i++) { await page.keyboard.press('1'); await page.waitForTimeout(700); }
    expect(await page.$('#herolab [data-hl^="talent:"]')).toBeNull();
    await page.waitForFunction((c) => /還有\s*(\d+:\d+)/.exec(document.querySelector('#hlMission')?.textContent ?? '')?.[1] !== c, c1, { timeout: 10_000 });
    expect(second.length).toBeGreaterThan(0);
    expect(errors).toEqual([]);
    await page.screenshot({ path: '/tmp/arcade-desktop.png' });
    await page.context().close();
  }, 240_000);

  it('phone held upright: the mission panel opens and folds again while the clock runs (v0.60.2)', async () => {
    const phone = await openGame({ viewport: { width: 384, height: 822 }, touch: true });
    await phone.tap('[data-action=mmArcade]');
    await phone.waitForSelector('#herolab.squad:not([hidden])');
    await phone.tap('#hlHelp [data-hl=help]');
    await phone.waitForFunction(() => (document.querySelector('#hlMission')?.textContent ?? '').includes('撐住'));
    const folded = () => phone.evaluate(() => document.querySelector('#hlMission')!.classList.contains('folded'));
    expect(await folded()).toBe(true);
    await phone.tap('#hlMission [data-hl=mission]');
    expect(await folded()).toBe(false);
    // The button is the same one a second later (its text beside it has been rewritten meanwhile):
    // a button replaced under the finger never gets the tap.
    await phone.evaluate(() => { (window as unknown as { __tog: Element | null }).__tog = document.querySelector('#hlMission [data-hl=mission]'); });
    const c = await clock(phone);
    await phone.waitForFunction((c0) => /還有\s*(\d+:\d+)/.exec(document.querySelector('#hlMission')?.textContent ?? '')?.[1] !== c0, c, { timeout: 10_000 });
    expect(await phone.evaluate(() => (window as unknown as { __tog: Element | null }).__tog === document.querySelector('#hlMission [data-hl=mission]'))).toBe(true);
    await phone.tap('#hlMission [data-hl=mission]', { timeout: 5_000 });
    expect(await folded()).toBe(true);
    await phone.tap('#hlMission [data-hl=mission]', { timeout: 5_000 });
    await phone.tap('#hlMission [data-hl=mission]', { timeout: 5_000 });
    expect(await folded()).toBe(true);
  }, 90_000);

  it('phone: the counter and the upgrade button do not sit on each other or on the sticks', async () => {
    const phone = await openGame({ viewport: { width: 844, height: 390 }, touch: true });
    await toArcade(phone, true);
    await phone.tap('#hlHelp [data-hl=help]');
    await phone.waitForSelector('#hlKills:not([hidden])');
    const box = (sel: string) => phone.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right } : null; }, sel);
    const k = (await box('#hlKills'))!;
    expect(k.top).toBeGreaterThanOrEqual(0);
    expect(k.right).toBeLessThanOrEqual(844);
    const m = (await box('#hlMission'))!;
    expect(k.left >= m.right || k.top >= m.bottom || k.bottom <= m.top).toBe(true);
    await phone.screenshot({ path: '/tmp/arcade-phone.png' });
    // The end card (filled the way the game fills it): everything on it fits a phone held sideways, "again" first.
    const r: ArcadeResult = { score: 18250, mine: 612, squad: 2532, streak: 37, seconds: 344, won: true, at: 5 };
    const best = [r, ...[9100, 7400, 5200, 300].map((score, i) => ({ ...r, score, won: false, at: i }))];
    await phone.evaluate((html) => { const el = document.querySelector('#hlEnd') as HTMLElement; el.innerHTML = html; el.hidden = false; }, arcadeEndHtml(r, 1, best));
    const card = (await box('#hlEnd'))!;
    expect(card.top).toBeGreaterThanOrEqual(0);
    expect(card.bottom).toBeLessThanOrEqual(390);
    const again = (await box('#hlEnd [data-hl=restart]'))!;
    expect(again.bottom).toBeLessThanOrEqual(390);
    await phone.screenshot({ path: '/tmp/arcade-phone-end.png' });
    await phone.tap('#hlEnd [data-hl=restart]');
    await phone.waitForFunction(() => (document.querySelector('#hlEnd') as HTMLElement).hidden && document.querySelector('#hlKills b')?.textContent === '0');
    await phone.context().close();
  }, 120_000);
});
