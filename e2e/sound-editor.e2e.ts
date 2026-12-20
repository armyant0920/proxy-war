import { afterAll, describe, expect, it } from 'vitest';
import { closeBrowser, JARGON, openGame } from './helpers';

afterAll(closeBrowser);

describe('音效編輯器', () => {
  it('every sound renders (not silent), plays, and can be changed, kept and reset; bad recipes are refused in plain words', async () => {
    const page = await openGame({ viewport: { width: 1200, height: 760 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmSoundEditor]');
    await page.waitForSelector('#soundeditor:not([hidden])');
    const ids = await page.$$eval('#seList [data-se^="pick:"]', (bs) => bs.map((b) => (b as HTMLElement).dataset.se!.slice(5)));
    expect(ids.length).toBeGreaterThan(10);
    for (const id of ids) {
      await page.click(`#seList [data-se="pick:${id}"]`);
      await page.waitForFunction(() => Number((document.querySelector('#seWave') as HTMLElement | null)?.dataset.peak ?? 0) !== 0);
      const peak = Number(await page.getAttribute('#seWave', 'data-peak'));
      expect(peak, id).toBeGreaterThan(0.02);
    }
    // Play, then a slider makes an unsaved version; keep it; reset it.
    await page.click('#seList [data-se="pick:frag_boom"]');
    const played = Number(await page.getAttribute('#soundeditor', 'data-played'));
    await page.click('[data-se=play]');
    expect(Number(await page.getAttribute('#soundeditor', 'data-played'))).toBe(played + 1);
    await page.$eval('[data-k=pitch]', (el) => { (el as HTMLInputElement).value = '1.5'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
    await page.waitForSelector('.se-draft');
    await page.click('[data-se=keep]');
    await page.waitForSelector('#seList [data-se="pick:frag_boom"] small');
    await page.click('[data-se=reset]');
    await page.waitForFunction(() => !document.querySelector('#seList [data-se="pick:frag_boom"] small'));
    // A broken recipe pasted into 完整資料 is refused, saying what is wrong.
    await page.click('#seMain summary');
    await page.fill('#seJson', '{"layers":[{"wave":"kazoo","duration":0.1}]}');
    await page.click('[data-se=json]');
    await page.waitForFunction(() => document.querySelector('#toasts')?.textContent?.includes('wave'));
    expect(JARGON.exec((await page.textContent('#soundeditor')) ?? '')).toBeNull();
    expect(errors).toEqual([]);
  }, 120_000);

  it('inside Claude: describe a sound, Claude makes it, it plays as a draft and is kept on request', async () => {
    const page = await openGame({ claude: {}, viewport: { width: 1200, height: 760 } });
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmSoundEditor]');
    await page.waitForSelector('#soundeditor:not([hidden])');
    await page.click('#seList [data-se="pick:hunter_roar"]');
    await page.fill('#seAsk', '更低沉一點');
    await page.click('[data-se=ask]');
    await page.waitForSelector('.se-draft', { timeout: 15_000 });
    expect(await page.textContent('#seSaid')).toContain('Claude');
    await page.click('[data-se=keep]');
    await page.waitForSelector('#seList [data-se="pick:hunter_roar"] small');
  }, 60_000);
});
