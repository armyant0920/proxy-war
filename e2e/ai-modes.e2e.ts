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
    await page.waitForFunction(() => /紅軍\s*Claude・(等下一輪|正在)/.test(document.querySelector('#topbar')?.textContent ?? ''), null, { timeout: 30_000 });
    await page.waitForTimeout(1500);
    expect(await page.isHidden('#mainmenu')).toBe(true);
    // Your opponent's plans are not shown to you.
    expect(await page.textContent('#llmpanel')).not.toContain('往中央推進');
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

  it('voice orders: hold V, speak, let go: the words reach the AI named first', async () => {
    const page = await openGame({ claude: { say: '紅軍，先守住中間的據點' } });
    await page.click('[data-action=mmWatchAi]');
    await page.waitForSelector('#mmPanel [data-action=aiStart]');
    await page.click('#mmPanel [data-action=aiStart]');
    await page.waitForFunction(() => document.querySelector('#llmpanel.voice'), null, { timeout: 30_000 });
    await page.keyboard.down('v');
    await page.waitForSelector('#voiceBubble');
    expect(await page.textContent('#voiceBubble')).toContain('正在聽');
    await page.keyboard.up('v');
    await page.waitForSelector('#voiceBubble', { state: 'detached' });
    await page.waitForFunction(() => document.querySelector('#llmpanel [data-key="seat:1"]')?.textContent?.includes('你：先守住中間的據點'));
    expect(await page.textContent('#llmpanel [data-key="seat:0"]')).not.toContain('先守住中間的據點');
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

describe('after an AI match', () => {
  it('結束對戰, then a plain game: it plays (regression: the page took leaving for a lost connection and said 這一局已經停止)', async () => {
    const page = await openGame({ claude: {} });
    await page.click('[data-action=mmVsAi]');
    await page.waitForSelector('#mmPanel [data-action=aiStart]');
    await page.click('#mmPanel [data-action=aiStart]');
    await page.waitForSelector('#llmpanel:not([hidden])', { timeout: 30_000 });
    await page.click('#llmpanel [data-p=close]');
    await page.waitForSelector('#mainmenu:not([hidden])');
    await page.click('[data-action=mmPlay]');
    await page.waitForSelector('#mmPanel [data-action=skStart]');
    await page.click('#mmPanel [data-action=skStart]');
    await page.waitForSelector('#topbar [data-action=pause]', { timeout: 15_000 });
    expect(await page.textContent('#topbar')).not.toContain('這一局已經停止');
    await page.waitForFunction(() => /時間\s*0:0[1-9]/.test(document.querySelector('#topbar')?.textContent ?? ''), null, { timeout: 15_000 });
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
