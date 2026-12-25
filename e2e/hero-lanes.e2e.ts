// 英雄對抗 (the lane game; v0.64: three heroes to pick from) from the title screen, as an everyday
// player meets it: the card that says what to do and offers the heroes, a hero that answers the keys in the very next drawn frame, a target
// picked with the right button, a skill on a key, an order on an arrow key that reaches the
// allies through (a stand-in) Claude, a building that falls as the game runs on; a phone's
// screen with everything in reach; and bodies drawn without a graphics card.
// The page's clock is in the test's hands (helpers `clock`), so the game can run fast and every
// run is the same.
import { afterAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { closeBrowser, frames, JARGON, openGame } from './helpers';

afterAll(closeBrowser);

const data = (page: Page, k: string): Promise<string> => page.evaluate((kk) => (document.querySelector('#herolab') as HTMLElement).dataset[kk] ?? '', k);
const feel = async (page: Page) => { const [x, y] = (await data(page, 'feel')).split(',').map(Number); return { x: x!, y: y! }; };
const key = (page: Page, type: 'keydown' | 'keyup', k: string) => page.evaluate(([t, kk]) => window.dispatchEvent(new KeyboardEvent(t!, { key: kk!, bubbles: true })), [type, k]);
/** Game time on quickly: three game steps a drawn frame. */
const fast = (page: Page, seconds: number) => frames(page, Math.ceil((seconds * 1000) / 150), 150);

/** 英雄 on the title screen, then 開始 on the card. */
async function start(page: Page, tap = false): Promise<void> {
  await frames(page, 5);
  if (tap) await page.tap('[data-action=mmHeroLanes]'); else await page.click('[data-action=mmHeroLanes]');
  for (let i = 0; i < 60 && !(await page.$('#hlHelp [data-hl=help]')); i++) { await frames(page, 3); await page.waitForTimeout(50); }
  await page.evaluate(() => { (document.querySelector('#herolab') as HTMLElement).dataset.probe = '1'; });
}
async function go(page: Page, tap = false): Promise<void> {
  if (tap) await page.tap('#hlHelp [data-hl=help]'); else await page.click('#hlHelp [data-hl=help]');
  await frames(page, 20);
}

describe('英雄對抗: the lane game', () => {
  it('title screen → 英雄 → a card in plain words → 開始; the hero answers a key in the next drawn frame', async () => {
    const page = await openGame({ clock: true });
    expect(await page.$$eval('.mm-nav .mm-role b', (els) => els.map((e) => e.textContent))).toEqual(['隊員', '英雄', '指揮官', '總指揮']);
    await start(page);
    const card = await page.innerText('#hlHelp');
    expect(card).toContain('打掉對方主堡就贏');
    expect(card).toContain('右鍵點敵人');
    expect(card).not.toMatch(JARGON);
    // Three heroes on the card, each with its picture; one is chosen, and its five skills are listed with their keys.
    expect(await page.$$eval('#hlHelp .lk-hero b', (els) => els.map((e) => e.textContent))).toEqual(['遠望', '鋼脊', '燼語者']);
    expect(await page.$$eval('#hlHelp .lk-hero img', (els) => els.filter((e) => (e as HTMLImageElement).src.startsWith('data:image/png')).length)).toBe(3);
    expect(await page.$$eval('#hlHelp .lk-about li', (els) => els.length)).toBe(5);
    // Another one picked: the card says so, and the game starts with it.
    await page.click('#hlHelp [data-hl="hero:bulwark"]');
    await frames(page, 3);
    expect(await page.$eval('#hlHelp .lk-hero.on b', (e) => e.textContent)).toBe('鋼脊');
    expect(await page.innerText('#hlHelp .lk-about')).toContain('重鎚');
    expect(await page.innerText('#hlHelp .hl-go')).toBe('用鋼脊開始');
    await page.click('#hlHelp [data-hl="hero:longshot"]');
    await frames(page, 3);
    // The game waits while the card is open.
    await frames(page, 3);
    const before = await data(page, 'lane');
    await fast(page, 3);
    expect(await data(page, 'lane')).toBe(before);
    await go(page);
    expect(await page.innerText('#hlMission')).toContain('防禦塔');
    expect(await page.isVisible('#hlMini')).toBe(true);
    expect((await page.innerText('#herolab')).replace(/\s+/g, ' ')).not.toMatch(JARGON);
    // The basic attack and four skills, their keys, the ultimate not yet to be had; the scoreboard on top.
    const keys = await page.$$eval('#hlHud .hl-skill .hl-k', (els) => els.map((e) => e.textContent));
    expect(keys).toEqual(['左鍵', 'Q', 'E', 'Shift', 'R']);
    expect(await page.$$eval('#hlHud .hl-skill.locked', (els) => els.length)).toBe(1);
    expect(await page.innerText('#hlScore')).toMatch(/我方 擊倒 0・建築 5\s*0:0\d\s*建築 5・擊倒 0 敵方/);
    expect(await page.isVisible('#hlOver')).toBe(true);
    // A key down: the hero is drawn further on in the very next frame, and keeps on at its speed.
    const a = await feel(page);
    await key(page, 'keydown', 'd');
    await frames(page, 1);
    const b = await feel(page);
    expect(b.x - a.x).toBeGreaterThan(0.03);
    await frames(page, 29);
    const c = await feel(page);
    expect((c.x - b.x) / (29 / 60)).toBeGreaterThan(3.6);
    // Let go: it stops where it is, and does not come back.
    await key(page, 'keyup', 'd');
    await frames(page, 1);
    const d = await feel(page);
    await frames(page, 20);
    const e = await feel(page);
    expect(e.x).toBeGreaterThanOrEqual(d.x - 0.01);
    expect(e.x - d.x).toBeLessThan(0.1);
    await page.context().close();
  });

  it('an arrow key gives the allies an order through Claude; right button picks a target the hero keeps firing at; Q and E use skills; a building falls as the game runs on', async () => {
    const page = await openGame({ clock: true, claude: { delay: 20 } });
    await start(page);
    await go(page);
    // ↑: 大家推我這條路 → both allies told to push the captain's lane.
    await key(page, 'keydown', 'arrowup');
    for (let i = 0; i < 100 && !(await data(page, 'laneOrders')); i++) { await page.waitForTimeout(30); await frames(page, 2); }
    const orders = JSON.parse(await data(page, 'laneOrders')) as { kind: string; lane: number }[];
    expect(orders.map((o) => o.kind)).toEqual(['push', 'push']);
    expect(await page.evaluate(() => (window as unknown as { __lanePrompts?: number }).__lanePrompts)).toBe(1);
    expect(await page.innerText('#hlMission')).toBeTruthy();
    // Up to the north lane.
    await page.mouse.move(900, 380);
    await key(page, 'keydown', 'w'); await fast(page, 3.4); await key(page, 'keyup', 'w');
    // Toward the nearest enemy in sight (east along the lane while there is none), as a player would steer;
    // then the right button on it: the hero is locked on, and fires with no button held. (Should the
    // hero fall on the way, it comes back at its base and sets out again.)
    const held = new Set<string>();
    const hold = async (want: string) => { for (const k of 'wasd') { if (want.includes(k) && !held.has(k)) { held.add(k); await key(page, 'keydown', k); } else if (!want.includes(k) && held.has(k)) { held.delete(k); await key(page, 'keyup', k); } } };
    let lock = '', shots = 0;
    for (let attempt = 0; attempt < 4 && !(lock && shots >= 2); attempt++) {
      let foe: number[] = [];
      for (let i = 0; i < 400; i++) {
        foe = (await data(page, 'foe')).split(',').map(Number);
        if (foe[0] && foe[3]! < 6.5) break;
        await hold(!foe[0] ? 'd' : `${foe[5]! > 0.8 ? 'd' : foe[5]! < -0.8 ? 'a' : ''}${foe[6]! > 0.8 ? 's' : foe[6]! < -0.8 ? 'w' : ''}`);
        await frames(page, 6);
      }
      await hold('');
      await frames(page, 4);
      foe = (await data(page, 'foe')).split(',').map(Number);
      if (!foe[0]) { await fast(page, 15); continue; }
      await page.mouse.click(foe[1]!, foe[2]! - 6, { button: 'right' });
      lock = '';
      shots = 0;
      for (let i = 0; i < 60; i++) {
        await frames(page, 1);
        lock ||= (await data(page, 'hero')).split(',')[2] ?? '';
        shots += Number((await data(page, 'heroAt')).split(',')[4]) > 0 ? 1 : 0;
      }
    }
    expect(lock, 'the game took the enemy under the pointer as the hero\'s target').not.toBe('');
    expect(shots, 'frames in which the hero had just fired, with no button held').toBeGreaterThanOrEqual(2);
    // Right button on open ground lets go.
    await page.mouse.click(640, 700, { button: 'right' });
    await frames(page, 4);
    // (Should the hero have fallen in that fight, it is back at its base a few seconds later: the skills are tried there.)
    for (let i = 0; i < 30 && !Number((await data(page, 'hero')).split(',')[1]); i++) await fast(page, 2);
    await frames(page, 10);
    // Q held: its button lights (the mark is on the ground) and nothing is cast yet; let go: it is cast, and its wait starts.
    const casts1 = Number(await data(page, 'casts') || 0);
    await key(page, 'keydown', 'q');
    await frames(page, 4);
    expect(await page.$$eval('#hlHud .hl-skill.aiming', (els) => els.length)).toBe(1);
    expect(Number(await data(page, 'casts') || 0)).toBe(casts1);
    await key(page, 'keyup', 'q');
    await frames(page, 6);
    expect(Number(await data(page, 'casts') || 0)).toBeGreaterThan(casts1);
    expect(await page.$$eval('#hlHud .hl-skill.aiming', (els) => els.length)).toBe(0);
    expect(await page.$$eval('#hlHud .hl-skill.cooling', (els) => els.length)).toBeGreaterThanOrEqual(1);
    // E the same way, once the first shot has left (on the mission screen E is "use": here it is the second skill).
    await frames(page, 30);
    const casts2 = Number(await data(page, 'casts') || 0);
    await key(page, 'keydown', 'e'); await frames(page, 2); await key(page, 'keyup', 'e');
    await frames(page, 6);
    expect(Number(await data(page, 'casts') || 0), 'E used a skill').toBeGreaterThan(casts2);
    // Shift: the hero's own way of moving goes off at the press, the way it walks, and the picture moves in that very frame.
    await frames(page, 30);
    const casts3 = Number(await data(page, 'casts') || 0);
    await key(page, 'keydown', 'a');
    await frames(page, 8);
    const before = await feel(page);
    await key(page, 'keydown', 'shift'); await key(page, 'keyup', 'shift');
    await frames(page, 1);
    const one = await feel(page);
    expect(before.x - one.x, 'the slide is drawn from the press').toBeGreaterThan(0.2);
    await frames(page, 14);
    await key(page, 'keyup', 'a');
    const after = await feel(page);
    expect(before.x - after.x, 'the slide carried the hero on (less when something stands in its way)').toBeGreaterThan(2);
    expect(Number(await data(page, 'casts') || 0), 'Shift used a skill').toBeGreaterThan(casts3);
    // R before level 4: the screen says why not, in plain words.
    if ((await data(page, 'hero')).split(',')[0] !== '' && Number((await data(page, 'hero')).split(',')[0]) < 4) {
      await key(page, 'keydown', 'r'); await key(page, 'keyup', 'r');
      await frames(page, 2);
      expect(await page.innerText('#toasts')).toContain('4 級才能用');
    }
    // The game runs on (fast): a building falls on one side or the other, and the screen says so.
    let fallen = 0;
    for (let i = 0; i < 120 && !fallen; i++) { await fast(page, 10); const l = (await data(page, 'lane')).split(','); fallen = Number(l[1]) + Number(l[2]); if (l[3] !== '') break; }
    expect(fallen, 'a building fell within 20 minutes of game time').toBeGreaterThan(0);
    await page.context().close();
  }, 300_000);

  it('a phone: the card, then the sticks; every control is on the screen; a drag on the left walks the hero', async () => {
    const page = await openGame({ clock: true, viewport: { width: 844, height: 390 }, touch: true });
    await start(page, true);
    expect(await page.innerText('#hlHelp')).toContain('點一下敵人或敵方建築');
    // The three heroes fit across the phone's card.
    for (const b of await page.$$('#hlHelp .lk-hero')) { const r = await b.boundingBox(); expect(r!.x).toBeGreaterThanOrEqual(0); expect(r!.x + r!.width).toBeLessThanOrEqual(844 + 1); }
    await go(page, true);
    const vw = 844, vh = 390;
    for (const sel of ['#hlHud .hl-skill[data-slot="0"]', '#hlHud .hl-skill[data-slot="1"]', '#hlHud .hl-skill[data-slot="2"]', '#hlHud .hl-skill[data-slot="3"]', '#hlHud .hl-skill[data-slot="4"]', '#hlTalk .hl-order-btn', '#hlMini', '#hlMission .hl-mtog', '#hlScore']) {
      const box = await page.locator(sel).boundingBox();
      expect(box, sel).not.toBeNull();
      expect(box!.x, sel).toBeGreaterThanOrEqual(0);
      expect(box!.y, sel).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, sel).toBeLessThanOrEqual(vw + 1);
      expect(box!.y + box!.height, sel).toBeLessThanOrEqual(vh + 1);
    }
    // The left thumb: a drag to the right walks the hero right.
    const a = await feel(page);
    const client = await page.context().newCDPSession(page);
    const touch = (type: string, x: number, y: number) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    await touch('touchStart', 150, 250);
    await touch('touchMove', 215, 250);
    await frames(page, 30);
    const b = await feel(page);
    expect(b.x - a.x).toBeGreaterThan(1);
    await touch('touchEnd', 215, 250);
    await page.context().close();
  });

  it('without a graphics card: the bodies are painted the plain way, and the game still runs', async () => {
    const page = await openGame({ clock: true, noGl: true });
    await start(page);
    await go(page);
    await frames(page, 10);
    expect(await data(page, 'bodies')).toBe('plain');
    const w0 = Number((await data(page, 'lane')).split(',')[0]);
    await fast(page, 12);
    expect(Number((await data(page, 'lane')).split(',')[0])).toBeGreaterThan(w0);
    await page.context().close();
  });
});
