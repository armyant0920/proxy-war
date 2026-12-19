// Fault injection: every way an AI match can go wrong shows plain words and the next step on the battlefield.
import { afterAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { closeBrowser, openGame } from './helpers';

afterAll(closeBrowser);

async function startVsAi(page: Page): Promise<void> {
  await page.click('[data-action=mmVsAi]');
  await page.waitForSelector('#mmPanel [data-action=aiStart]');
  await page.click('#mmPanel [data-action=aiStart]');
}

const CASES: { name: string; mode: { code: string; reason?: string; afterTurns?: number }; expect: RegExp; retry?: false }[] = [
  { name: 'subscription usage limit', mode: { code: 'rate_limited', reason: 'usage_limit', afterTurns: 1 }, expect: /用量上限/ },
  { name: 'player did not allow Claude', mode: { code: 'not_granted' }, expect: /沒有允許/ },
  { name: 'account cannot use Claude here', mode: { code: 'sampling_disabled' }, expect: /帳號目前不能/, retry: false },
  { name: 'Claude service hiccup', mode: { code: 'upstream_error' }, expect: /暫時沒有回應/ },
  { name: 'signed out', mode: { code: 'session_expired' }, expect: /重新登入/ },
];

describe('AI match failures', () => {
  it('while Claude is stopped the game waits for it (no free minutes against an idle side), and resumes after 再試一次', async () => {
    const page = await openGame({ claude: { mode: { code: 'rate_limited', reason: 'usage_limit' }, delay: 100 } });
    await startVsAi(page);
    await page.waitForSelector('#sidebanner .sb', { timeout: 30_000 });
    expect(await page.textContent('#sidebanner')).toContain('使用量');
    // The player cannot accidentally resume against an idle side.
    expect(await page.isDisabled('#topbar [data-action=pause]')).toBe(true);
    const t1 = await page.textContent('#topbar');
    await page.waitForTimeout(1500);
    expect(/時間\s*(\S+)/.exec((await page.textContent('#topbar')) ?? '')?.[1]).toBe(/時間\s*(\S+)/.exec(t1 ?? '')?.[1]);
    await page.evaluate(() => ((window as unknown as { __fake: { mode: string } }).__fake.mode = 'play'));
    await page.click('#sidebanner [data-action=aiRetry]');
    await page.waitForFunction((t) => /時間\s*(\S+)/.exec(document.querySelector('#topbar')?.textContent ?? '')?.[1] !== t, /時間\s*(\S+)/.exec(t1 ?? '')?.[1], { timeout: 15_000 });
    await page.context().close();
  });

  for (const c of CASES)
    it(`${c.name}: banner says what happened and what to do`, async () => {
      const page = await openGame({ claude: { mode: c.mode, delay: 100 } });
      await startVsAi(page);
      await page.waitForSelector('#sidebanner .sb', { timeout: 30_000 });
      const text = (await page.textContent('#sidebanner')) ?? '';
      expect(text).toMatch(c.expect);
      expect(text).toContain('紅軍 Claude');
      expect(text.replace(/Claude|claude\.ai/g, '')).not.toMatch(/[A-Za-z_]{4,}/); // no error codes
      expect(await page.textContent('#topbar')).toContain('停下來了');
      if (c.retry === false) {
        expect(await page.$('#sidebanner [data-action=aiRetry]')).toBeNull();
        await page.context().close();
        return;
      }
      // The cause goes away (limit reset, permission given): one click and the match goes on.
      await page.evaluate(() => ((window as unknown as { __fake: { mode: string } }).__fake.mode = 'play'));
      await page.click('#sidebanner [data-action=aiRetry]');
      await page.waitForFunction(() => !document.querySelector('#sidebanner .sb'), null, { timeout: 30_000 });
      await page.waitForFunction(() => /紅軍\s*Claude・(等下一輪|正在)/.test(document.querySelector('#topbar')?.textContent ?? ''), null, { timeout: 30_000 });
      await page.context().close();
    });

  it('when Claude cannot go on, the computer can take its side and the match continues', async () => {
    const page = await openGame({ claude: { mode: { code: 'sampling_disabled' }, delay: 100 } });
    await startVsAi(page);
    await page.waitForSelector('#sidebanner [data-action=aiToComputer]', { timeout: 30_000 });
    const t1 = /時間\s*(\S+)/.exec((await page.textContent('#topbar')) ?? '')?.[1];
    await page.click('#sidebanner [data-action=aiToComputer]');
    await page.waitForFunction(() => !document.querySelector('#sidebanner .sb'), null, { timeout: 15_000 });
    expect(await page.textContent('#topbar')).toMatch(/紅軍\s*電腦/);
    await page.waitForFunction((t) => /時間\s*(\S+)/.exec(document.querySelector('#topbar')?.textContent ?? '')?.[1] !== t, t1, { timeout: 15_000 });
    await page.context().close();
  });

  it('outside Claude, a match that needs Claude cannot be started by mistake', async () => {
    const page = await openGame();
    await page.click('[data-action=mmWatchAi]');
    await page.waitForSelector('#mmPanel a.btn');
    expect(await page.$('#mmPanel [data-action=aiStart]')).toBeNull();
    await page.context().close();
  });
});
