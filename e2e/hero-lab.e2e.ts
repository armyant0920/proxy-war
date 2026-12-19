// 測試中 → 英雄測試區: open it from the menu, use every skill with mouse and keys, switch the
// control style, level up and take a talent, send enemies, and on a phone use a skill button.
import { afterAll, describe, expect, it } from 'vitest';
import { closeBrowser, JARGON, openGame } from './helpers';
import type { Page } from 'playwright';

afterAll(closeBrowser);

const shown = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const out: string[] = [];
    const walk = (el: Element) => {
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') return;
      for (const n of el.childNodes) if (n.nodeType === 3) out.push(n.textContent ?? '');
      for (const c of el.children) walk(c);
    };
    const r = document.querySelector(s);
    if (r) walk(r);
    return out.join(' ');
  }, sel);

/** Seconds left on a skill button (0 if ready). */
const cooldown = (page: Page, slot: number) =>
  page.evaluate((i) => Number(document.querySelector(`#hlHud [data-slot="${i}"] .hl-cdn`)?.textContent ?? 0), slot);

describe('英雄測試區', () => {
  it('desktop: skills by mouse and keys, both control styles, talents, enemies', async () => {
    const page = await openGame({ viewport: { width: 1280, height: 760 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmHeroLab]');
    await page.waitForSelector('#herolab:not([hidden])');
    const help = await shown(page, '#herolab');
    expect(help).toContain('W A S D');
    expect(JARGON.exec(help)).toBeNull();
    await page.click('#hlHelp [data-hl=help]');
    await page.waitForSelector('#hlHelp', { state: 'hidden' });

    // Direct control: walk, left click = rifle, right click = shotgun, hold and let go of 3 = grenade.
    await page.mouse.move(900, 330);
    await page.keyboard.down('d');
    await page.waitForTimeout(500);
    await page.keyboard.up('d');
    await page.mouse.click(900, 330);
    await page.waitForFunction(() => document.querySelector('#hlHud [data-slot="0"] .hl-cdn'));
    await page.mouse.click(900, 330, { button: 'right' });
    await page.waitForFunction(() => document.querySelector('#hlHud [data-slot="1"] .hl-cdn'));
    await page.keyboard.down('3');
    await page.waitForFunction(() => document.querySelector('#hlHud [data-slot="2"].on'));
    await page.keyboard.up('3');
    await page.waitForFunction(() => document.querySelector('#hlHud [data-slot="2"] .hl-cdn'));
    expect(await cooldown(page, 2)).toBeGreaterThan(5);

    // Click-to-move style: Q W E R.
    await page.click('#herolab [data-hl="mode:moba"]');
    expect(await shown(page, '#herolab .hl-top')).toContain('點地移動');
    await page.mouse.click(700, 420, { button: 'right' });
    await page.keyboard.down('r');
    await page.keyboard.up('r');
    await page.waitForFunction(() => document.querySelector('#hlHud [data-slot="3"] .hl-cdn'));

    // Level up: a talent choice appears and goes away once picked.
    await page.click('#herolab [data-hl=level]');
    await page.waitForSelector('#hlTalent:not([hidden])');
    const tal = await shown(page, '#hlTalent');
    expect(tal).toContain('選一個天賦');
    expect(JARGON.exec(tal)).toBeNull();
    await page.click('#hlTalent [data-hl="talent:0"]');
    await page.waitForSelector('#hlTalent', { state: 'hidden' });

    // Enemies, the top-down camera, reset; nothing breaks.
    await page.click('#herolab [data-hl=wave]');
    await page.click('#herolab [data-hl="waves:12"]');
    await page.click('#herolab [data-hl="el:90"]');
    await page.waitForTimeout(1500);
    await page.click('#herolab [data-hl=reset]');
    await page.waitForTimeout(300);
    const all = await shown(page, '#herolab');
    expect(JARGON.exec(all)).toBeNull();
    await page.click('#herolab [data-hl=close]');
    await page.waitForSelector('#herolab', { state: 'hidden' });
    expect(errors).toEqual([]);
  }, 120_000);

  it('phone: the help fits, a tap on a skill button uses it at the nearest enemy', async () => {
    const page = await openGame({ viewport: { width: 844, height: 390 }, touch: true });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmHeroLab]');
    await page.waitForSelector('#herolab:not([hidden])');
    const help = await shown(page, '#hlHelp');
    expect(help).toContain('技能按鈕');
    await page.tap('#hlHelp [data-hl=help]');
    await page.tap('#hlHud [data-slot="2"]');
    await page.waitForFunction(() => document.querySelector('#hlHud [data-slot="2"] .hl-cdn'));
    expect(errors).toEqual([]);
  }, 120_000);
});
