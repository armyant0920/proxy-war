// 測試中: the art test battlefield and the character editor, from the main menu, with no commands typed.
import { afterAll, describe, expect, it } from 'vitest';
import { closeBrowser, JARGON, openGame } from './helpers';

afterAll(closeBrowser);

async function visibleText(page: import('playwright').Page, scope: string): Promise<string> {
  return page.evaluate((sel) => {
    const out: string[] = [];
    const walk = (el: Element) => {
      if (el instanceof HTMLTextAreaElement && el.id === 'chJson') return;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') return;
      for (const n of el.childNodes) if (n.nodeType === 3) out.push(n.textContent ?? '');
      for (const c of el.children) walk(c);
    };
    const root = document.querySelector(sel);
    if (root) walk(root);
    return out.join(' ');
  }, scope);
}

describe('美術測試區', () => {
  it('starts from 更多, switches style and camera during the match, and ends', async () => {
    const page = await openGame();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmArtTest]');
    expect(await visibleText(page, '#mmPanel')).toContain('測試中');
    await page.click('#mmPanel [data-action=artStart]');
    await page.waitForSelector('#arttest:not([hidden])', { timeout: 90_000 });
    await page.waitForFunction(() => !document.querySelector('#arttest span'), null, { timeout: 90_000 });
    expect(await page.inputValue('#atBarLook')).toBe('toon');
    expect(await page.inputValue('#atBarSet')).toBe('grim');
    expect(await page.inputValue('#atBarView')).toBe('tilt');
    await page.selectOption('#atBarLook', 'pixel');
    await page.waitForFunction(() => !document.querySelector('#arttest span') && !document.querySelector('#atBarLook')?.hasAttribute('disabled'), null, { timeout: 90_000 });
    await page.selectOption('#atBarSet', 'mixed');
    await page.waitForFunction(() => !document.querySelector('#arttest span') && !document.querySelector('#atBarLook')?.hasAttribute('disabled'), null, { timeout: 90_000 });
    await page.selectOption('#atBarView', 'top');
    await page.waitForTimeout(500);
    const text = await visibleText(page, '#arttest');
    expect(JARGON.exec(text)).toBeNull();
    // Still a working match: the clock runs and nothing crashed.
    expect(await page.locator('#topbar').textContent()).toMatch(/時間 \d+:\d\d/);
    await page.click('#arttest [data-action=artEnd]');
    await page.waitForSelector('#arttest', { state: 'hidden' });
    expect(errors).toEqual([]);
    await page.context().close();
  });
});

describe('角色編輯器', () => {
  it('edits a part by hand and asks Claude for a change', async () => {
    const page = await openGame({ claude: { delay: 100 } });
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmCharEditor]');
    await page.waitForSelector('#chareditor:not([hidden])');
    expect(JARGON.exec(await visibleText(page, '#chareditor'))).toBeNull();
    await page.click('[data-pick="units:assault"]');
    const before = await page.locator('#chSide [data-part]').count();
    await page.click('#chSide [data-part="0"]');
    await page.fill('[data-f=at][data-i="1"]', '0.7');
    await page.waitForFunction(() => document.querySelector('[data-pick="units:assault"]')?.textContent?.includes('已修改'));
    await page.click('[data-tab=colors]');
    expect(JARGON.exec(await visibleText(page, '#chSide'))).toBeNull();
    await page.click('[data-tab=claude]');
    expect(JARGON.exec(await visibleText(page, '#chSide'))).toBeNull();
    await page.fill('#chAsk', '頭上加一顆寶石');
    await page.click('[data-ch=ask]');
    await page.waitForFunction(() => document.querySelector('#chSaid')?.textContent?.includes('頭上加了一顆寶石'), null, { timeout: 30_000 });
    await page.click('[data-tab=parts]');
    expect(await page.locator('#chSide [data-part]').count()).toBe(before + 1);
    await page.click('[data-ch=undo]');
    expect(await page.locator('#chSide [data-part]').count()).toBe(before);
    await page.click('[data-ch=apply]');
    await page.waitForSelector('#chareditor', { state: 'hidden' });
    await page.waitForSelector('#mmPanel [data-action=artStart]');
    await page.context().close();
  });
});
