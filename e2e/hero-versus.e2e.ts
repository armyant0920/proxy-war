// Hero versus (v0.60): from the title screen, the player drives one hero; the commander runs the rest.
import { afterAll, describe, expect, it } from 'vitest';
import { closeBrowser, openGame } from './helpers';
import { parseReplay } from '../src/bots/replay';

afterAll(closeBrowser);

describe('hero versus', () => {
  it('computer: the title screen shows the four roles; a game starts, W A S D and the space bar drive the hero, no army buttons', async () => {
    const page = await openGame();
    const roles = await page.$$eval('.mm-nav .mm-role b', (els) => els.map((e) => e.textContent));
    expect(roles).toEqual(['隊員', '英雄', '指揮官', '總指揮']);
    await page.click('[data-action=mmHeroVs]');
    await page.waitForSelector('#mmPanel [data-action=hvStart]');
    expect(await page.$$eval('#mmPanel input[name=hvHero]', (els) => els.length)).toBeGreaterThanOrEqual(2);
    await page.click('#mmPanel [data-action=hvStart]');
    await page.waitForSelector('#commands [data-action=hvRoll]', { timeout: 15_000 });
    // The command card is the hero's: skills, roll, take a point, call the army. Nothing to build or produce.
    const actions = await page.$$eval('#commands [data-action]', (els) => els.map((e) => (e as HTMLElement).dataset.action));
    expect(actions).toEqual(expect.arrayContaining(['skill', 'hvRoll', 'hvCapture', 'hvGather']));
    expect(actions).not.toContain('build');
    expect(actions).not.toContain('produce');
    expect(actions).not.toContain('attackMove');
    // A skill that needs a target, pressed with the mouse: it answers (here: nobody in reach), it does not wait in silence.
    await page.dispatchEvent('#commands [data-action=skill][data-v="1"]', 'mousedown', { button: 0, bubbles: true });
    await page.waitForFunction(() => /射程內沒有敵人/.test(document.querySelector('#toasts')?.textContent ?? ''), null, { timeout: 5_000 });
    // Not on a point: the button says why instead of being dead.
    await page.dispatchEvent('#commands [data-action=hvCapture]', 'mousedown', { button: 0, bubbles: true });
    await page.waitForFunction(() => /據點圈/.test(document.querySelector('#toasts')?.textContent ?? ''), null, { timeout: 5_000 });
    await page.keyboard.down('d');
    await page.waitForTimeout(700);
    await page.keyboard.press(' ');
    await page.waitForTimeout(500);
    await page.keyboard.up('d');
    await page.keyboard.press('g');
    await page.waitForSelector('#commands [data-action=hvRelease]', { timeout: 5_000 });
    await page.keyboard.press('b'); // an army key: nothing happens here
    await page.waitForTimeout(300);
    await page.click('#topbar [data-action=gameMenu]');
    await page.click('#overlay [data-action=report]');
    await page.waitForSelector('#reportOut');
    const text = await page.inputValue('#reportOut');
    expect(text).toContain('模式：英雄對抗');
    const mine = parseReplay(text).commands.filter((c) => c[1] === 0).map((c) => c[2].type);
    expect(mine).toEqual(expect.arrayContaining(['pickHero', 'steer', 'roll']));
    // The commander on the player's side went on working: it took points or made units.
    expect(mine.some((t) => t === 'capture' || t === 'produce')).toBe(true);
    await page.context().close();
  });

  it('phone: dragging on the left of the battlefield walks the hero; the buttons fit the screen', async () => {
    const phone = await openGame({ viewport: { width: 844, height: 390 }, touch: true });
    await phone.tap('[data-action=mmHeroVs]');
    await phone.tap('#mmPanel [data-action=hvStart]');
    await phone.waitForSelector('#commands [data-action=hvRoll]', { timeout: 15_000 });
    const box = (await phone.$('#game'))!;
    const r = (await box.boundingBox())!;
    const touch = (type: string, x: number, y: number) => phone.evaluate(([t, px, py]) => {
      const c = document.querySelector('#game')!;
      const pt = new Touch({ identifier: 7, target: c, clientX: px as number, clientY: py as number });
      c.dispatchEvent(new TouchEvent(t as string, { bubbles: true, cancelable: true, touches: t === 'touchend' ? [] : [pt], changedTouches: [pt] }));
    }, [type, x, y] as const);
    await touch('touchstart', r.x + 120, r.y + r.height / 2);
    await touch('touchmove', r.x + 180, r.y + r.height / 2);
    await phone.waitForSelector('.hv-stick:not([hidden])');
    await phone.waitForTimeout(600);
    await touch('touchend', r.x + 180, r.y + r.height / 2);
    expect(await phone.$eval('.hv-stick', (e) => (e as HTMLElement).hidden)).toBe(true);
    const off = await phone.$$eval('#commands [data-action^=hv]', (els) => els.filter((e) => { const b = e.getBoundingClientRect(); return b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || b.left < -1; }).length);
    expect(off).toBe(0);
    await phone.screenshot({ path: '/tmp/hero-versus-phone.png' });
    await phone.tap('#topbar [data-action=gameMenu]');
    await phone.tap('#overlay [data-action=report]');
    await phone.waitForSelector('#reportOut');
    const steers = parseReplay(await phone.inputValue('#reportOut')).commands.filter((c) => c[1] === 0 && c[2].type === 'steer');
    expect(steers.some((c) => (c[2] as { dx: number }).dx > 0.9)).toBe(true);
    await phone.context().close();
  });
});
