// Everything an everyday player sees on the ordinary paths is free of developer words.
// (The 更多 → 進階功能 screens are for people who set things up themselves and are not scanned.)
import { afterAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { closeBrowser, openGame } from './helpers';

afterAll(closeBrowser);

/** Words an everyday player should not have to read. */
export { JARGON } from './helpers';
import { JARGON } from './helpers';

async function visible(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walk = (el: Element) => {
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || (el as HTMLElement).hidden) return;
      for (const n of el.childNodes) {
        if (n.nodeType === 3) out.push(n.textContent ?? '');
        else if (n.nodeType === 1) walk(n as Element);
      }
      const ph = (el as HTMLInputElement).placeholder;
      if (ph) out.push(ph);
      if ((el as HTMLElement).title) out.push((el as HTMLElement).title);
    };
    walk(document.body);
    return out.join(' ').replace(/\s+/g, ' ');
  });
}

async function noJargon(page: Page, where: string): Promise<void> {
  const text = await visible(page);
  const m = JARGON.exec(text);
  expect(m ? `${where}: 「…${text.slice(Math.max(0, m.index - 30), m.index + 30)}…」` : '').toBe('');
}

describe('plain words on every ordinary screen', () => {
  it('main menu and its panels, inside Claude', async () => {
    const page = await openGame({ claude: {} });
    await noJargon(page, '主選單');
    for (const a of ['mmPlay', 'mmHeroVs', 'mmVsAi', 'mmWatchAi', 'mmDesktop', 'mmSettings', 'mmMore']) {
      await page.click(`[data-action=${a}]`);
      await page.waitForTimeout(150);
      await noJargon(page, a);
    }
    await page.click('[data-action=mmHelp]');
    await page.waitForTimeout(150);
    await noJargon(page, '操作說明');
    await page.context().close();
  });

  it('an AI match, the in-game menu and a failure', async () => {
    const page = await openGame({ claude: { mode: { code: 'upstream_error', afterTurns: 1 } } });
    await page.click('[data-action=mmWatchAi]');
    await page.click('#mmPanel [data-action=aiStart]');
    await page.waitForFunction(() => document.querySelector('#llmpanel')?.textContent?.includes('往中央推進'), null, { timeout: 30_000 });
    await noJargon(page, '看 AI 對打');
    await page.waitForSelector('#sidebanner .sb', { timeout: 60_000 });
    await noJargon(page, '出問題時');
    await page.click('#topbar [data-action=gameMenu]');
    await page.waitForTimeout(150);
    await noJargon(page, '遊戲選單');
    await page.context().close();
  });

  it('outside Claude and a game against the computer', async () => {
    const page = await openGame();
    for (const a of ['mmVsAi', 'mmDesktop']) {
      await page.click(`[data-action=${a}]`);
      await page.waitForTimeout(150);
      await noJargon(page, `${a}（不在 Claude 裡）`);
    }
    await page.click('[data-action=mmPlay]');
    await page.click('#mmPanel [data-action=skStart]');
    await page.waitForTimeout(600);
    await noJargon(page, '開始遊戲');
    await page.context().close();
  });

  it('hero versus (v0.60): its panel and the game itself', async () => {
    const page = await openGame();
    await page.click('[data-action=mmPlay]');
    await page.click('[data-action=mmHeroVs]');
    await noJargon(page, '英雄隨軍（說明）');
    await page.click('#mmPanel [data-action=hvStart]');
    await page.waitForSelector('#commands [data-action=hvRoll]', { timeout: 15_000 });
    await page.keyboard.press('g');
    await page.waitForTimeout(400);
    await noJargon(page, '英雄隨軍（對局中）');
    await page.context().close();
  });

  it('the lane game: its card with each hero on it, the game itself and the order buttons', async () => {
    const page = await openGame();
    await page.click('[data-action=mmHeroLanes]');
    await page.waitForSelector('#hlHelp [data-hl=help]', { timeout: 20_000 });
    await noJargon(page, '英雄對抗（說明卡）');
    // (v0.64: each hero's own words on the card.)
    for (const id of ['bulwark', 'emberseer']) { await page.click(`#hlHelp [data-hl="hero:${id}"]`); await page.waitForTimeout(200); await noJargon(page, `英雄對抗（說明卡：${id}）`); }
    await page.click('#hlHelp [data-hl=help]');
    await page.waitForTimeout(1500);
    await noJargon(page, '英雄對抗（對局中）');
    await page.click('[data-talk=pad]');
    await page.waitForTimeout(300);
    await noJargon(page, '英雄對抗（下令）');
    await page.context().close();
  });

  it('hero versus with Claude (v0.62): the game with Claude on both sides, an order to it, a failure and the computer taking over', async () => {
    const page = await openGame({ claude: { mode: { code: 'rate_limited', reason: 'usage_limit', afterTurns: 2 } } });
    await page.click('[data-action=mmPlay]');
    await page.click('[data-action=mmHeroVs]');
    await page.waitForSelector('#mmPanel #hvOpp option[value=claude]:not([disabled])', { state: 'attached' });
    await page.selectOption('#mmPanel #hvOpp', 'claude');
    await page.selectOption('#mmPanel #hvAide', 'claude');
    await noJargon(page, '英雄隨軍（選了 Claude）');
    await page.click('#mmPanel [data-action=hvStart]');
    await page.waitForSelector('#commands [data-action=hvRoll]', { timeout: 20_000 });
    await page.waitForFunction(() => document.querySelector('#llmpanel')?.textContent?.includes('往中央推進'), null, { timeout: 30_000 });
    await page.keyboard.press('g');
    await page.waitForTimeout(400);
    await noJargon(page, '英雄隨軍（Claude 副官）');
    await page.waitForSelector('#sidebanner .sb', { timeout: 60_000 });
    await noJargon(page, '英雄隨軍（Claude 停下來）');
    for (;;) {
      const b = await page.$('#sidebanner [data-action=aiToComputer]');
      if (!b) break;
      await b.click();
      await page.waitForTimeout(300);
    }
    await page.waitForTimeout(600);
    await noJargon(page, '英雄隨軍（電腦接手後）');
    await page.context().close();
  });
});
