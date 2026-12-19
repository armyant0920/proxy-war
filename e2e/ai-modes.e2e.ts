// Everyday-player walkthroughs: every mode starts from the main menu by clicking, nothing typed.
import { afterAll, describe, expect, it } from 'vitest';
import { closeBrowser, openGame } from './helpers';

afterAll(closeBrowser);

describe('main menu → AI modes (inside Claude)', () => {
  it('和 Claude 對戰: click, click 開始, Claude plays red on the subscription', async () => {
    const page = await openGame({ claude: {} });
    await page.click('[data-action=mmVsAi]');
    await page.waitForSelector('#mmPanel [data-action=aiStart]');
    await page.click('#mmPanel [data-action=aiStart]');
    await page.waitForFunction(() => document.querySelector('#llmpanel')?.textContent?.includes('第 1 輪'));
    await page.waitForFunction(() => document.querySelector('#llmpanel')?.textContent?.includes('往中央推進'), null, { timeout: 30_000 });
    expect(await page.isHidden('#mainmenu')).toBe(true);
    await page.context().close();
  });

  it('看 AI 對打: two Claudes, both sides think in the panel', async () => {
    const page = await openGame({ claude: {} });
    await page.click('[data-action=mmWatchAi]');
    await page.waitForSelector('#mmPanel [data-action=aiStart]');
    await page.click('#mmPanel [data-action=aiStart]');
    await page.waitForFunction(() => (document.querySelector('#llmpanel')?.textContent?.match(/往中央推進/g) ?? []).length >= 2, null, { timeout: 30_000 });
    const text = await page.textContent('#llmpanel');
    expect(text).toContain('藍軍');
    expect(text).toContain('紅軍');
    await page.context().close();
  });

  it('看 AI 對打 with the computer as blue', async () => {
    const page = await openGame({ claude: {} });
    await page.click('[data-action=mmWatchAi]');
    await page.waitForSelector('#mmPanel input[name=aiBlue][value=bot]');
    await page.click('#mmPanel input[name=aiBlue][value=bot]');
    expect(await page.isHidden('#mmPanel #aiTierBlue')).toBe(true);
    await page.click('#mmPanel [data-action=aiStart]');
    await page.waitForFunction(() => document.querySelector('#llmpanel')?.textContent?.includes('往中央推進'), null, { timeout: 30_000 });
    expect(await page.textContent('#topbar')).toContain('電腦');
    await page.context().close();
  });
});

describe('outside Claude', () => {
  it('the AI modes say where to open the game instead of asking for endpoints', async () => {
    const page = await openGame();
    await page.click('[data-action=mmVsAi]');
    await page.waitForSelector('#mmPanel a.btn');
    const text = await page.textContent('#mmPanel');
    expect(text).toContain('在 Claude 打開遊戲');
    expect(text).not.toMatch(/API key|端點|網址/);
    await page.context().close();
  });
});
