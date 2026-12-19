// 回報問題 from the battlefield: one click opens it, the text explains the state, and its replay rebuilds the match.
import { afterAll, describe, expect, it } from 'vitest';
import { parseReplay, runReplay } from '../src/bots/replay';
import { closeBrowser, openGame } from './helpers';

afterAll(closeBrowser);

describe('回報問題', () => {
  it('from the banner after a failure: summary, AI log and a replay that rebuilds the match', async () => {
    const page = await openGame({ claude: { mode: { code: 'upstream_error', afterTurns: 0 }, delay: 100 } });
    await page.click('[data-action=mmVsAi]');
    await page.waitForSelector('#mmPanel [data-action=aiStart]');
    await page.click('#mmPanel [data-action=aiStart]');
    await page.waitForSelector('#sidebanner [data-action=report]', { timeout: 30_000 });
    await page.click('#sidebanner [data-action=report]');
    await page.waitForSelector('#reportOut');
    const text = await page.inputValue('#reportOut');
    expect(text).toContain('模式：和 Claude 對戰');
    expect(text).toContain('紅軍：Claude・停下來了');
    expect(text).toContain('暫時沒有回應');
    const r = parseReplay(text);
    expect(runReplay(r).tick).toBe(r.tick);
    await page.click('[data-action=saveReport]');
    await page.waitForFunction(() => ((window as unknown as { __saved: unknown[] }).__saved ?? []).length > 0);
    const saved = await page.evaluate(() => (window as unknown as { __saved: { filename: string }[] }).__saved[0]!.filename);
    expect(saved).toMatch(/^proxy-war 問題回報 \d{8}-\d{4}\.txt$/);
    await page.context().close();
  });

  it('from the main menu and the in-game menu', async () => {
    const page = await openGame();
    await page.click('[data-action=mmReport]');
    await page.waitForSelector('#reportOut');
    expect(await page.inputValue('#reportOut')).toContain('模式：主選單');
    await page.click('#overlay [data-action=closeOverlay]');
    await page.click('[data-action=mmPlay]');
    await page.click('#mmPanel [data-action=skStart]');
    await page.waitForTimeout(500);
    await page.click('#topbar [data-action=gameMenu]');
    await page.click('#overlay [data-action=report]');
    await page.waitForSelector('#reportOut');
    const text = await page.inputValue('#reportOut');
    expect(text).toContain('模式：開始遊戲（你對電腦）');
    expect(parseReplay(text).seed).toBeGreaterThan(0);
    await page.context().close();
  });
});
