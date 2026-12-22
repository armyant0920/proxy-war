// 測試中: the art test battlefield and the character editor, from the main menu, with no commands typed.
import { afterAll, describe, expect, it } from 'vitest';
import { closeBrowser, JARGON, openGame, toastOnTop } from './helpers';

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
    expect(await page.inputValue('#atBarSet0')).toBe('grim');
    expect(await page.inputValue('#atBarSet1')).toBe('bugs');
    expect(await page.inputValue('#atBarView')).toBe('tilt');
    await page.selectOption('#atBarLook', 'pixel');
    await page.waitForFunction(() => !document.querySelector('#arttest span') && !document.querySelector('#atBarLook')?.hasAttribute('disabled'), null, { timeout: 90_000 });
    await page.selectOption('#atBarSet1', 'waste');
    await page.waitForFunction(() => !document.querySelector('#arttest span') && !document.querySelector('#atBarLook')?.hasAttribute('disabled'), null, { timeout: 90_000 });
    await page.selectOption('#atBarView', 'top');
    await page.waitForTimeout(500);
    const text = await visibleText(page, '#arttest');
    expect(JARGON.exec(text)).toBeNull();
    // Still a working match: the clock runs and nothing crashed.
    expect(await page.locator('#topbar').textContent()).toMatch(/時間 \d+:\d\d/);
    // Watching the computer play: the bottom panel and H speak to a watcher, not a player (patrol #74).
    const info = await visibleText(page, '#info');
    expect(info).toContain('觀戰中');
    expect(info).not.toMatch(/你是/);
    expect(await page.locator('#commands [data-action=build]').count()).toBe(0);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('h');
    await page.waitForSelector('#overlay.show');
    const help = await visibleText(page, '#overlay');
    expect(help).toContain('觀戰說明');
    expect(help).toContain('「測試」列');
    expect(help).not.toContain('選一位英雄');
    expect(JARGON.exec(help)).toBeNull();
    await page.keyboard.press('Escape');
    await page.waitForSelector('#overlay:not(.show)', { state: 'attached' });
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

describe('角色編輯器：小隊英雄', () => {
  it('shows the hero against its budget, checks its silhouette and keeps a two-tone edit for the squad game', async () => {
    const page = await openGame();
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmCharEditor]');
    await page.waitForSelector('#chareditor:not([hidden])');
    await page.click('[data-pick="heroes:trooper"]');
    await page.waitForFunction(() => document.querySelector('#chBudget')?.textContent?.includes('英雄的預算內'));
    const budget = await visibleText(page, '#chBudget');
    expect(budget).toMatch(/零件 \d+／70/);
    expect(JARGON.exec(budget)).toBeNull();
    await page.click('[data-ch=sil]');
    expect(await page.getAttribute('[data-ch=sil]', 'class')).toContain('on');
    await page.click('[data-ch=sil]');
    // A part's lower half fades to another colour; the edit is kept for the squad game.
    await page.click('#chSide [data-part="0"]');
    await page.selectOption('[data-f=shade]', 'brass');
    await page.waitForFunction(() => document.querySelector('[data-pick="heroes:trooper"]')?.textContent?.includes('已修改'));
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('pw-art-heroes-v1') ?? '{}').trooper?.parts?.[0]?.shade);
    expect(kept).toBe('brass');
    expect(JARGON.exec(await visibleText(page, '#chareditor'))).toBeNull();
    // The squad's bugs are there too, against the creatures' budget.
    await page.click('[data-pick="creatures:bloater"]');
    await page.waitForFunction(() => document.querySelector('#chBudget')?.textContent?.includes('小怪的預算'));
    await page.context().close();
  });
});

describe('角色編輯器：依設定稿做一套', () => {
  it('reads a pasted brief with two sets, makes the chosen one and lists it in the art test', async () => {
    const page = await openGame({ claude: { delay: 50 } });
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmCharEditor]');
    await page.waitForSelector('#chareditor:not([hidden])');
    await page.click('#chList [data-tab=spec]');
    expect(JARGON.exec(await visibleText(page, '#chSide'))).toBeNull();
    await page.fill('#chSpec', `## 共通
- 人物 1.2–1.8 高
# 世界 A
#### 甲步槍兵（對應 \`rifleman\`）
- 防毒面具
# 世界 B｜蟲
**palette：** 甲殼黑
#### 噴射蟲（對應 \`rifleman\`）
- 細長節肢
#### 主母巢（對應 \`hq\`）
- 3×3`);
    await page.waitForSelector('#chSpecSet');
    await page.selectOption('#chSpecSet', '1');
    await page.waitForFunction(() => document.querySelector('#chSide')?.textContent?.includes('找到 2 段'));
    expect(await page.inputValue('#chSpecName')).toBe('世界 B｜蟲');
    await page.click('[data-ch=specGo]');
    // When it finishes the editor opens the new set.
    await page.waitForFunction(() => (document.querySelector('#chSet') as HTMLSelectElement | null)?.selectedOptions[0]?.textContent?.includes('自訂：世界 B｜蟲'), null, { timeout: 30_000 });
    await page.click('[data-pick="units:rifleman"]');
    await page.click('[data-tab=parts]');
    // The fake Claude added a gem to the reference model: the set's rifleman is its own.
    expect(await page.locator('[data-pick="units:rifleman"]').textContent()).toContain('步槍兵');
    await page.click('[data-ch=close]');
    await page.click('#mmPanel [data-action=mmArtTest]').catch(async () => {
      await page.click('[data-action=mmMore]');
      await page.click('#mmPanel [data-action=mmArtTest]');
    });
    expect(await visibleText(page, '#mmPanel')).toContain('自訂：世界 B｜蟲');
    await page.context().close();
  });
});

describe('角色編輯器：手機橫拿', () => {
  it('parts have plain names, the parts list and the model have room, messages show over the editor', async () => {
    // Not inside Claude: asking Claude says why it cannot, and that message must be seen (#60).
    const page = await openGame({ viewport: { width: 844, height: 390 }, touch: true });
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmCharEditor]');
    await page.waitForSelector('#chareditor:not([hidden])');
    await page.waitForSelector('#chSide [data-part]');
    // #75: what a part hangs on is in plain words, never the model's English ids.
    const hangs = await page.$$eval('#chSide [data-part] small', (els) => els.map((e) => e.textContent ?? ''));
    expect(hangs.length).toBeGreaterThan(10);
    expect(hangs.filter((t) => /[a-z]/i.test(t))).toEqual([]);
    // About eight or more parts in view at once, and the toolbar leaves the model mostly clear.
    const room = await page.evaluate(() => {
      const list = document.querySelector('#chSide .ch-parts')!.getBoundingClientRect().height;
      const row = document.querySelector('#chSide [data-part]')!.getBoundingClientRect().height;
      const st = document.querySelector('#chStage')!.getBoundingClientRect();
      const bar = document.querySelector('#chareditor .ch-bar')!.getBoundingClientRect();
      return { rows: list / row, bar: (bar.bottom - st.top) / st.height };
    });
    expect(room.rows).toBeGreaterThan(7);
    expect(room.bar).toBeLessThan(0.2);
    await page.click('[data-tab=spec]');
    const spec = await visibleText(page, '#chSide');
    expect(spec).not.toContain('rifleman');
    expect(spec).not.toContain('`');
    await page.click('[data-tab=claude]');
    await page.fill('#chAsk', '頭上加一顆寶石');
    await page.click('[data-ch=ask]');
    expect(await toastOnTop(page, '要在 Claude 裡打開遊戲')).toBe(true);
    expect(JARGON.exec(await visibleText(page, '#chareditor'))).toBeNull();
    await page.context().close();
  });
});
