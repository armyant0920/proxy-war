// v0.60: picking factions in 「開始遊戲」, and playing the swarm: larvae in the top bar, the hive's four units, its own buildings.
import { afterAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { closeBrowser, openGame } from './helpers';

afterAll(closeBrowser);

/** Click along the row the HQ is drawn on (left of the middle of the view at the start) until its production buttons show. */
async function selectHq(page: Page): Promise<void> {
  const box = (await page.locator('#game').boundingBox())!;
  for (let dx = -2; dx >= -22; dx -= 2) {
    await page.mouse.click(box.x + box.width / 2 + dx * 26, box.y + box.height / 2);
    await page.waitForTimeout(120);
    if (await page.locator('#commands [data-action=produce]').count()) return;
  }
  throw new Error('could not select the HQ');
}

describe('factions', () => {
  it('開始遊戲 offers both factions (you human against the swarm by default); as the swarm you hatch from larvae and build swarm buildings', async () => {
    const page = await openGame({ viewport: { width: 1280, height: 800 } });
    await page.click('[data-action=mmPlay]');
    expect(await page.locator('#skFaction').inputValue()).toBe('human');
    expect(await page.locator('#skEnemyFaction').inputValue()).toBe('swarm');
    expect(await page.locator('#skFaction option').allTextContents()).toEqual(['人類', '蟲族']);
    await page.selectOption('#skFaction', 'swarm');
    await page.selectOption('#skEnemyFaction', 'human');
    await page.click('#mmPanel [data-action=skStart]');
    // Each side in its own models (v0.61.2), not the plain shapes.
    await page.waitForSelector('body[data-unit-look=models]', { timeout: 60_000 });
    await page.waitForTimeout(600);
    expect(await page.locator('#topbar').innerText()).toMatch(/幼體\s*\d+\/\d+/);
    const builds = await page.locator('#commands [data-action=build]').allTextContents();
    expect(builds.join(' ')).toContain('生物質節點');
    expect(builds.join(' ')).toContain('刺塔');
    expect(builds.join(' ')).not.toContain('兵營');
    await selectHq(page);
    const units = await page.locator('#commands [data-action=produce]').allTextContents();
    expect(units).toHaveLength(4);
    expect(units.join(' ')).toContain('幼蟲兵');
    const before = Number((await page.locator('#topbar').innerText()).match(/幼體\s*(\d+)\//)![1]);
    await page.keyboard.press('q');
    await page.waitForTimeout(400);
    const after = Number((await page.locator('#topbar').innerText()).match(/幼體\s*(\d+)\//)![1]);
    expect(after).toBeLessThan(before);
    expect(await page.locator('#commands [data-action=produce].queued').count()).toBe(1);
    await page.screenshot({ path: '/tmp/factions-swarm.png' });
    await page.context().close();
  });

  it('by default you are human against the swarm: the usual buildings, no larvae; the match runs', async () => {
    const page = await openGame({ viewport: { width: 1280, height: 800 } });
    await page.click('[data-action=mmPlay]');
    await page.click('#mmPanel [data-action=skStart]');
    await page.waitForTimeout(600);
    expect(await page.locator('#topbar').innerText()).not.toContain('幼體');
    const builds = (await page.locator('#commands [data-action=build]').allTextContents()).join(' ');
    expect(builds).toContain('採集點');
    expect(builds).toContain('防禦塔');
    expect(builds).toContain('兵營');
    await selectHq(page);
    expect(await page.locator('#commands [data-action=produce]').count()).toBe(2);
    await page.context().close();
  });
});
