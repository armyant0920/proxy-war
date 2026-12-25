// 測試中 → 英雄測試區: open it from the menu, use every skill with mouse and keys, switch the
// control style, level up and take a talent, send enemies, and on a phone use a skill button.
import { afterAll, describe, expect, it } from 'vitest';
import { closeBrowser, JARGON, openGame, toastOnTop, topBar } from './helpers';
import type { Page } from 'playwright';

afterAll(closeBrowser);

const shown = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const out: string[] = [];
    const walk = (el: Element) => {
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden') return;
      for (const n of el.childNodes) if (n.nodeType === 3) out.push(n.textContent ?? '');
      for (const c of el.children) walk(c);
    };
    const r = document.querySelector(s);
    if (r) walk(r);
    return out.join(' ');
  }, sel);

/** Seconds left on a skill button (0 if ready). */
const cooldown = (page: Page, slot: number) =>
  page.evaluate((i) => Number(document.querySelector(`#hlHud [data-slot="${i}"] .hl-cdn`)?.textContent || 0), slot);
/** Wait until a skill button shows a countdown. */
const cooling = (page: Page, slot: number) =>
  page.waitForFunction((i) => !!document.querySelector(`#hlHud [data-slot="${i}"] .hl-cdn`)?.textContent, slot);

describe('英雄測試區', () => {
  it('desktop: skills by mouse and keys, both control styles, talents, enemies', async () => {
    const page = await openGame({ viewport: { width: 1280, height: 760 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmHeroLab]');
    await page.waitForSelector('#herolab:not([hidden])');
    const help = await shown(page, '#herolab');
    expect(help).toContain('W A S D');
    expect(JARGON.exec(help)).toBeNull();
    await page.click('#hlHelp [data-hl=help]');
    await page.waitForSelector('#hlHelp', { state: 'hidden' });
    // H opens and closes this area's own instructions (#74).
    await page.keyboard.press('h');
    await page.waitForSelector('#hlHelp:not([hidden])');
    expect(await shown(page, '#hlHelp')).toContain('英雄測試區');
    await page.keyboard.press('h');
    await page.waitForSelector('#hlHelp', { state: 'hidden' });

    // Direct control: walk, left click = rifle, right click = shotgun, hold and let go of 3 = grenade.
    await page.mouse.move(900, 330);
    await page.keyboard.down('d');
    await page.waitForTimeout(500);
    await page.keyboard.up('d');
    await page.mouse.click(900, 330);
    await cooling(page, 0);
    await page.mouse.click(900, 330, { button: 'right' });
    await cooling(page, 1);
    await page.keyboard.down('3');
    await page.waitForFunction(() => document.querySelector('#hlHud [data-slot="2"].on'));
    await page.keyboard.up('3');
    await cooling(page, 2);
    expect(await cooldown(page, 2)).toBeGreaterThan(5);

    // Click-to-move style: Q W E R.
    await topBar(page, '[data-hl="mode:moba"]');
    expect(await shown(page, '#herolab .hl-top')).toContain('點地移動');
    // Its message shows over the test area, not under it (#60).
    expect(await toastOnTop(page, '點地移動：')).toBe(true);
    await page.mouse.click(700, 420, { button: 'right' });
    await page.keyboard.down('r');
    await page.keyboard.up('r');
    await cooling(page, 3);

    // Level up: a small button says a talent is waiting (it does not pop up over the fight, v0.58.3);
    // opened, the choice; it goes away once picked.
    await topBar(page, '[data-hl=level]');
    await page.waitForSelector('#hlTalent:not([hidden])');
    expect(await shown(page, '#hlTalent')).toContain('可以選天賦');
    expect(await page.$('#hlTalent [data-hl="talent:0"]')).toBeNull();
    await page.click('#hlTalent [data-hl=talentopen]');
    const tal = await shown(page, '#hlTalent');
    expect(tal).toContain('選一個天賦');
    expect(JARGON.exec(tal)).toBeNull();
    await page.click('#hlTalent [data-hl="talent:0"]');
    await page.waitForSelector('#hlTalent', { state: 'hidden' });

    // Enemies, the top-down camera, reset; nothing breaks.
    await topBar(page, '[data-hl=wave]');
    await topBar(page, '[data-hl="waves:12"]');
    await topBar(page, '[data-hl="el:90"]');
    await page.waitForTimeout(1500);
    await topBar(page, '[data-hl=reset]');
    await page.waitForTimeout(300);
    const all = await shown(page, '#herolab');
    expect(JARGON.exec(all)).toBeNull();
    await topBar(page, '[data-hl=close]');
    await page.waitForSelector('#herolab', { state: 'hidden' });
    expect(errors).toEqual([]);
  }, 120_000);

  it('phone: drag a skill button off the button and let go: it is used there; countdowns run out', async () => {
    const page = await openGame({ viewport: { width: 844, height: 390 }, touch: true });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmHeroLab]');
    await page.waitForSelector('#herolab:not([hidden])');
    const help = await shown(page, '#hlHelp');
    expect(help).toContain('技能按鈕');
    await page.tap('#hlHelp [data-hl=help]');
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, pts: { x: number; y: number }[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p) => ({ x: p.x, y: p.y, id: 1 })) } as never);
    // Grenade: press, drag well off the button toward the field, let go there.
    const b = (await page.locator('#hlHud [data-slot="2"]').boundingBox())!;
    const x0 = b.x + b.width / 2, y0 = b.y + b.height / 2;
    await touch('touchStart', [{ x: x0, y: y0 }]);
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', [{ x: x0 - i * 12, y: y0 - i * 6 }]);
      await page.waitForTimeout(30);
    }
    await touch('touchEnd', []);
    await cooling(page, 2);
    // A tap on the rifle: used, and its countdown clears when it is ready again.
    await page.tap('#hlHud [data-slot="0"]');
    await cooling(page, 0);
    await page.waitForFunction(() => !document.querySelector('#hlHud [data-slot="0"] .hl-cdn')?.textContent, null, { timeout: 5000 });
    expect(errors).toEqual([]);
  }, 120_000);

  it('follow view: turns with the hero, fires by hand, one weapon at a time; on a phone too', async () => {
    const page = await openGame({ viewport: { width: 1200, height: 720 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmHeroLab]');
    await page.waitForSelector('#herolab:not([hidden])');
    await page.click('#hlHelp [data-hl=help]');
    await topBar(page, '[data-hl="mode:follow"]');
    const help = await shown(page, '#hlHelp');
    expect(help).toContain('只看得到前方');
    expect(JARGON.exec(help)).toBeNull();
    await page.click('#hlHelp [data-hl=help]');
    // Nothing fires on its own; holding the space bar fires the rifle (weapon 1).
    await page.keyboard.down('d');
    await page.waitForTimeout(300);
    await page.keyboard.up('d');
    await page.keyboard.down(' ');
    await cooling(page, 0);
    await page.keyboard.up(' ');
    // 2: the shotgun is now in hand and the left button fires it.
    await page.keyboard.press('2');
    await page.waitForFunction(() => document.querySelector('#hlHud [data-slot="1"].on'));
    await page.mouse.click(600, 300);
    await cooling(page, 1);
    expect(JARGON.exec(await shown(page, '#herolab'))).toBeNull();
    expect(errors).toEqual([]);

    const phone = await openGame({ viewport: { width: 844, height: 390 }, touch: true });
    await phone.click('[data-action=mmMore]');
    await phone.click('#mmPanel [data-action=mmHeroLab]');
    await phone.waitForSelector('#herolab:not([hidden])');
    await phone.tap('#hlHelp [data-hl=help]');
    await topBar(phone, '[data-hl="mode:follow"]');
    await phone.tap('#hlHelp [data-hl=help]');
    // Both thumbs at once: the left one on the stick, the right one holding fire and sliding to turn.
    const cdp = await phone.context().newCDPSession(phone);
    const touch = (type: string, pts: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts } as never);
    const fb = (await phone.locator('#hlHud [data-fire]').boundingBox())!;
    const fx = fb.x + fb.width / 2, fy = fb.y + fb.height / 2;
    const h0 = Number(await phone.getAttribute('#herolab', 'data-heading'));
    await touch('touchStart', [{ x: 150, y: 250, id: 1 }]);
    await touch('touchMove', [{ x: 150, y: 200, id: 1 }]);
    await touch('touchStart', [{ x: 150, y: 200, id: 1 }, { x: fx, y: fy, id: 2 }]);
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', [{ x: 150, y: 200, id: 1 }, { x: fx - i * 12, y: fy, id: 2 }]);
      await phone.waitForTimeout(40);
    }
    await cooling(phone, 0);
    const h1 = Number(await phone.getAttribute('#herolab', 'data-heading'));
    expect(Math.abs(h1 - h0)).toBeGreaterThan(0.4);
    await touch('touchEnd', []);
    // A slide down on the fire button: a quick turn round (about 180°).
    const h2 = Number(await phone.getAttribute('#herolab', 'data-heading'));
    await touch('touchStart', [{ x: fx, y: fy - 30, id: 3 }]);
    for (let i = 1; i <= 5; i++) {
      await touch('touchMove', [{ x: fx, y: fy - 30 + i * 15, id: 3 }]);
      await phone.waitForTimeout(30);
    }
    await touch('touchEnd', []);
    await phone.waitForTimeout(600);
    const h3 = Number(await phone.getAttribute('#herolab', 'data-heading'));
    expect(Math.abs(Math.abs(h3 - h2) - Math.PI)).toBeLessThan(0.15);
    await phone.tap('#hlHud [data-weapon="2"]');
    await phone.waitForFunction(() => document.querySelector('#hlHud [data-slot="2"].on'));
    await phone.tap('#hlHud [data-fire]');
    await cooling(phone, 2);
  }, 120_000);

  it('two sticks: the right stick aims and fires, a throw goes where it was pushed; the mouse aims on a computer', async () => {
    const phone = await openGame({ viewport: { width: 844, height: 390 }, touch: true });
    const errors: string[] = [];
    phone.on('pageerror', (e) => errors.push(e.message));
    await phone.click('[data-action=mmMore]');
    await phone.click('#mmPanel [data-action=mmHeroLab]');
    await phone.waitForSelector('#herolab:not([hidden])');
    await phone.tap('#hlHelp [data-hl=help]');
    await topBar(phone, '[data-hl="mode:twin"]');
    const help = await shown(phone, '#hlHelp');
    expect(help).toContain('瞄準搖桿');
    expect(JARGON.exec(help)).toBeNull();
    await phone.tap('#hlHelp [data-hl=help]');
    const cdp = await phone.context().newCDPSession(phone);
    const touch = (type: string, pts: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts } as never);
    // Left thumb walks, right thumb pushes the aim stick backwards (down): fires at once, no turning needed.
    // (The shotgun: the rifle's countdown is too short to catch reliably.)
    await phone.tap('#hlHud [data-weapon="1"]');
    await phone.waitForFunction(() => document.querySelector('#hlHud [data-slot="1"].on'));
    await touch('touchStart', [{ x: 150, y: 250, id: 1 }]);
    await touch('touchMove', [{ x: 150, y: 200, id: 1 }]);
    await touch('touchStart', [{ x: 150, y: 200, id: 1 }, { x: 560, y: 200, id: 2 }]);
    for (let i = 1; i <= 4; i++) {
      await touch('touchMove', [{ x: 150, y: 200, id: 1 }, { x: 560, y: 200 + i * 12, id: 2 }]);
      await phone.waitForTimeout(40);
    }
    await cooling(phone, 1);
    await touch('touchEnd', []);
    // Grenade: push and let go.
    await phone.tap('#hlHud [data-weapon="2"]');
    await phone.waitForFunction(() => document.querySelector('#hlHud [data-slot="2"].on'));
    await touch('touchStart', [{ x: 560, y: 220, id: 3 }]);
    for (let i = 1; i <= 4; i++) {
      await touch('touchMove', [{ x: 560 + i * 15, y: 220 - i * 10, id: 3 }]);
      await phone.waitForTimeout(40);
    }
    expect(await cooldown(phone, 2)).toBe(0); // not thrown yet: throws go on release
    await touch('touchEnd', []);
    await cooling(phone, 2);
    expect(errors).toEqual([]);

    const page = await openGame({ viewport: { width: 1200, height: 720 } });
    await page.click('[data-action=mmMore]');
    await page.click('#mmPanel [data-action=mmHeroLab]');
    await page.waitForSelector('#herolab:not([hidden])');
    await page.click('#hlHelp [data-hl=help]');
    await topBar(page, '[data-hl="mode:twin"]');
    await page.click('#hlHelp [data-hl=help]');
    await page.keyboard.press('2'); // the shotgun: its countdown is long enough to see
    await page.mouse.move(300, 600);
    await page.mouse.down();
    await cooling(page, 1);
    await page.mouse.up();
    // The right button: a grenade where the mouse is, let go to throw; the shotgun stays in hand.
    await page.mouse.move(420, 520);
    await page.mouse.down({ button: 'right' });
    await page.mouse.up({ button: 'right' });
    await cooling(page, 2);
    expect(await page.$eval('#hlHud .hl-skill.on', (e) => e.getAttribute('data-slot'))).toBe('1');
    // The frame meter (P), and switching layers off to see which one is slow.
    await page.keyboard.press('p');
    await page.waitForFunction(() => /每秒 \d+ 張/.test(document.querySelector('#hlPerf')?.textContent ?? ''));
    for (const k of ['gl', 'fog', 'fx']) await page.click(`#hlPerfOff [data-hl="perfoff:${k}"]`);
    expect(await page.$$eval('#hlPerfOff button.on', (b) => b.length)).toBe(3);
    await page.waitForTimeout(300);
    expect(await page.$eval('canvas.hl-3d', (c) => (c as HTMLCanvasElement).hidden)).toBe(true);
    for (const k of ['gl', 'fog', 'fx']) await page.click(`#hlPerfOff [data-hl="perfoff:${k}"]`);
    await page.keyboard.press('p');
    expect(await page.$eval('#hlPerfOff', (e) => (e as HTMLElement).hidden)).toBe(true);
    expect(JARGON.exec(await shown(page, '#herolab'))).toBeNull();
  }, 120_000);

  it('two sticks on a phone: wherever a resting right thumb lands, pushing it fires; a grenade pushed off its button is thrown', async () => {
    const W = 844, H = 390;
    const phone = await openGame({ viewport: { width: W, height: H }, touch: true });
    const errors: string[] = [];
    phone.on('pageerror', (e) => errors.push(e.message));
    await phone.click('[data-action=mmMore]');
    await phone.click('#mmPanel [data-action=mmHeroLab]');
    await phone.waitForSelector('#herolab:not([hidden])');
    await phone.tap('#hlHelp [data-hl=help]');
    await topBar(phone, '[data-hl="mode:twin"]');
    await phone.tap('#hlHelp [data-hl=help]');
    const cdp = await phone.context().newCDPSession(phone);
    const touch = (type: string, pts: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts } as never);
    const casts = () => phone.evaluate(() => Number((document.querySelector('#herolab') as HTMLElement).dataset.casts ?? 0));
    // Where a right thumb rests holding a phone sideways: 60–160 px from the right edge, 50–140 px
    // from the bottom (much of it on the weapon buttons). Each spot: put the thumb down, push, hold.
    const missed: string[] = [];
    for (const [ox, oy] of [[150, 130], [120, 100], [95, 70], [75, 55], [140, 60], [65, 120], [110, 140], [85, 95]]) {
      const x = W - ox!, y = H - oy!;
      await phone.tap('#hlHud [data-weapon="0"]');
      const before = await casts();
      await touch('touchStart', [{ x, y, id: 7 }]);
      for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: x - i * 10, y: y - i * 6, id: 7 }]); await phone.waitForTimeout(30); }
      await phone.waitForTimeout(400);
      await touch('touchEnd', []);
      await phone.waitForTimeout(500); // a throw goes on letting go
      // Fired — or the weapon the thumb landed on is still cooling down from an earlier throw.
      const cooling = await phone.evaluate(() => !!document.querySelector('#hlHud .hl-skill.on .hl-cdn')?.textContent);
      if ((await casts()) <= before && !cooling) missed.push(`${x},${y}`);
    }
    expect(missed).toEqual([]);
    // Grenade: push straight off its own button and let go: thrown (its countdown starts).
    await phone.waitForFunction(() => !document.querySelector('#hlHud [data-slot="2"] .hl-cdn')?.textContent, undefined, { timeout: 15_000 });
    const g = await phone.locator('#hlHud [data-weapon="2"]').boundingBox();
    const gx = g!.x + g!.width / 2, gy = g!.y + g!.height / 2;
    await touch('touchStart', [{ x: gx, y: gy, id: 8 }]);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: gx - i * 14, y: gy - i * 8, id: 8 }]); await phone.waitForTimeout(30); }
    expect(await cooldown(phone, 2)).toBe(0); // not before letting go
    await touch('touchEnd', []);
    await cooling(phone, 2);
    expect(errors).toEqual([]);
  }, 240_000);

  it('follow view on a phone: grenade goes on letting go, so press, slide down to turn round, let go throws it behind', async () => {
    const phone = await openGame({ viewport: { width: 844, height: 390 }, touch: true });
    await phone.click('[data-action=mmMore]');
    await phone.click('#mmPanel [data-action=mmHeroLab]');
    await phone.waitForSelector('#herolab:not([hidden])');
    await phone.tap('#hlHelp [data-hl=help]');
    await topBar(phone, '[data-hl="mode:follow"]');
    await phone.tap('#hlHelp [data-hl=help]');
    const cdp = await phone.context().newCDPSession(phone);
    const touch = (type: string, pts: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts } as never);
    const heading = async () => Number(await phone.getAttribute('#herolab', 'data-heading'));
    // Hold the grenade button itself (no need to pick it first and let go), slide down, let go.
    const g = await phone.locator('#hlHud [data-weapon="2"]').boundingBox();
    const gx = g!.x + g!.width / 2, gy = g!.y + g!.height / 2;
    const h0 = await heading();
    await touch('touchStart', [{ x: gx, y: gy, id: 9 }]);
    for (let i = 1; i <= 6; i++) { await touch('touchMove', [{ x: gx, y: gy + i * 14, id: 9 }]); await phone.waitForTimeout(30); }
    await phone.waitForTimeout(500);
    expect(Math.abs(Math.abs((await heading()) - h0) - Math.PI)).toBeLessThan(0.35);
    expect(await cooldown(phone, 2)).toBe(0); // held: not thrown yet
    await touch('touchEnd', []);
    await cooling(phone, 2);
    // A quick tap on a weapon button only picks it.
    await phone.waitForTimeout(200);
    const s = await phone.locator('#hlHud [data-weapon="1"]').boundingBox();
    await phone.tap('#hlHud [data-weapon="1"]');
    void s;
    await phone.waitForFunction(() => document.querySelector('#hlHud [data-slot="1"].on'));
  }, 120_000);

  it('squad mission on a phone: teammates wait for orders; "大家自由行動" by voice and they go and hold the switches', async () => {
    const phone = await openGame({ viewport: { width: 844, height: 390 }, touch: true, claude: { say: '大家自由行動', delay: 50 } });
    const errors: string[] = [];
    phone.on('pageerror', (e) => errors.push(e.message));
    await phone.click('[data-action=mmSquad]');
    await phone.waitForSelector('#herolab.squad:not([hidden])');
    // The level with the two switches, from 自由挑戰 (the campaign opens on its first chapter).
    await phone.tap('#hlHelp [data-hl="tab:free"]');
    await phone.tap('#hlHelp [data-hl="pick:hive"]');
    await phone.waitForFunction(() => document.querySelector('#hlHelp .hl-levels .on')?.textContent?.includes('蟲巢基地'));
    const help = await shown(phone, '#hlHelp');
    expect(help).toContain('同時');
    expect(help).toContain('獵鷹');
    expect(JARGON.exec(help)).toBeNull();
    await phone.tap('#hlHelp [data-hl=help]');
    // The mission panel starts folded to one line (v0.56.4): what to do now, and that they wait.
    expect(await phone.textContent('#hlMission')).toContain('等你下令');
    expect(await phone.textContent('#hlMission')).not.toContain('獵鷹');
    const folded = await phone.$eval('#hlMission', (e) => e.getBoundingClientRect().height);
    await phone.tap('#hlMission [data-hl=mission]');
    expect(await phone.textContent('#hlMission')).toContain('獵鷹');
    expect(await phone.$eval('#hlMission', (e) => e.getBoundingClientRect().height)).toBeGreaterThan(folded);
    // Nobody has said anything: they stay where they are.
    await phone.waitForTimeout(1500);
    expect(await phone.textContent('#hlMission')).toContain('等你下令');
    // The typing box is not over the field: only 「📣 下令」 is.
    expect(await phone.isVisible('#hlTalkIn')).toBe(false);
    // 下令 → hold the speak button in the middle of the pad, speak, let go.
    await phone.waitForSelector('#hlTalk:not(.no-voice)');
    await phone.tap('#hlTalk [data-talk=pad]');
    const sp = (await phone.locator('#hlTalk [data-talk=speak]').boundingBox())!;
    const cdp = await phone.context().newCDPSession(phone);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sp.x + sp.width / 2, y: sp.y + sp.height / 2, id: 9 }] });
    await phone.waitForTimeout(450);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await phone.waitForFunction(() => (document.querySelector('#hlMission')?.textContent ?? '').includes('獵鷹：自己判斷'));
    // (The order shows at once; "waiting for your order" goes with the game's next step, a frame or two later.)
    await phone.waitForFunction(() => !(document.querySelector('#hlMission')?.textContent ?? '').includes('等你下令'), undefined, { timeout: 5_000 });
    // Left to their own judgement, they go and hold the two switches.
    await phone.waitForFunction(() => document.querySelector('#hlMission')?.textContent?.includes('按住的人：2 / 2'), undefined, { timeout: 60_000 });
    expect(JARGON.exec(await shown(phone, '#herolab'))).toBeNull();
    expect(errors).toEqual([]);
  }, 120_000);

  it('the order pad (v0.48): four quick orders round the speak button; the player edits their own and picks which four', async () => {
    const phone = await openGame({ viewport: { width: 844, height: 390 }, touch: true, claude: { delay: 50 } });
    const errors: string[] = [];
    phone.on('pageerror', (e) => errors.push(e.message));
    await phone.tap('[data-action=mmSquad]');
    await phone.waitForSelector('#herolab.squad:not([hidden])');
    await phone.tap('#hlHelp [data-hl=help]');
    await phone.tap('#hlMission [data-hl=mission]'); // unfold: who is doing what
    await phone.tap('#hlTalk [data-talk=pad]');
    const pad = () => phone.$$eval('#hlTalk .hl-pad .q', (bs) => bs.map((b) => b.textContent));
    expect(await pad()).toEqual(['大家跟我來', '守住這裡', '自由行動，自己判斷', '集中火力打最近的蟲巢']);
    // A quick order goes to the teammates like typed words.
    await phone.tap('#hlTalk .hl-pad .right');
    await phone.waitForFunction(() => (document.querySelector('#hlMission')?.textContent ?? '').includes('獵鷹：自己判斷'));
    expect(await phone.isVisible('#hlTalk .hl-pad')).toBe(false);
    // The speak button, tapped: the typing box opens (and folds away again when emptied).
    await phone.tap('#hlTalk [data-talk=pad]');
    await phone.tap('#hlTalk [data-talk=speak]');
    await phone.waitForSelector('#hlTalkIn', { state: 'visible' });
    await phone.tap('#hlTalk [data-talk=cancel]');
    await phone.waitForSelector('#hlTalkIn', { state: 'hidden' });
    // 我的常用指令: add one, put it on 上, the game waits meanwhile.
    await phone.tap('#hlTalk [data-talk=pad]');
    await phone.tap('#hlTalk [data-talk=edit]');
    await phone.waitForSelector('.hl-orders-edit:not([hidden])');
    const tick = () => phone.evaluate(() => (document.querySelector('#hlMission')?.textContent ?? ''));
    const before = await tick();
    await phone.fill('#hlOeNew', '烏鴉跟著我');
    await phone.tap('.hl-orders-edit [data-oe=add]');
    await phone.selectOption('[data-oe-slot="0"]', { label: '烏鴉跟著我' });
    await phone.tap('.hl-orders-edit [data-oe="del:1"]'); // 守住這裡 goes; 左 becomes empty
    await phone.waitForTimeout(600);
    expect(await tick()).toBe(before);
    expect(JARGON.exec(await shown(phone, '.hl-orders-edit'))).toBeNull();
    await phone.tap('.hl-orders-edit [data-oe=save]');
    await phone.tap('#hlTalk [data-talk=pad]');
    expect(await pad()).toEqual(['烏鴉跟著我', '（空）', '自由行動，自己判斷', '集中火力打最近的蟲巢']);
    await phone.tap('#hlTalk .hl-pad .up');
    await phone.waitForFunction(() => (document.querySelector('#hlMission')?.textContent ?? '').includes('烏鴉：跟著隊長'));
    // Kept in this browser: there after reopening the game.
    await phone.reload();
    await phone.waitForSelector('#mainmenu:not([hidden])');
    await phone.tap('[data-action=mmSquad]');
    await phone.waitForSelector('#herolab.squad:not([hidden])');
    await phone.tap('#hlHelp [data-hl=help]');
    await phone.tap('#hlTalk [data-talk=pad]');
    expect((await pad())[0]).toBe('烏鴉跟著我');
    expect(errors).toEqual([]);
  }, 120_000);

  it('squad levels: the list in the briefing, each with what is special about it; the pick is played, remembered and exported', async () => {
    const page = await openGame({ viewport: { width: 1280, height: 760 }, claude: { delay: 50 } });
    await page.click('[data-action=mmSquad]');
    await page.waitForSelector('#herolab.squad:not([hidden])');
    await page.click('#hlHelp [data-hl="tab:free"]');
    expect(await page.locator('#hlHelp .hl-levels button').count()).toBe(9);
    await page.click('#hlHelp [data-hl="pick:depot"]');
    await page.waitForFunction(() => document.querySelector('#hlHelp .hl-levels .on')?.textContent?.includes('燃料倉庫'));
    expect(await page.locator('#hlHelp .hl-brief').innerText()).toContain('爆囊蟲');
    expect(JARGON.exec(await page.locator('#hlHelp').innerText())).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem('proxy-war:squad-level'))).toBe('depot');
    await page.click('#hlHelp [data-hl=help]');
    await topBar(page, '[data-hl=export]');
    await page.waitForFunction(() => ((window as unknown as { __saved: unknown[] }).__saved ?? []).length > 0);
    const file = await page.evaluate(() => (window as unknown as { __saved: { data: string }[] }).__saved.at(-1)!);
    expect((JSON.parse(file.data) as { mission: { level: { name: string } } }).mission.level.name).toContain('燃料倉庫');
  }, 60_000);

  it('squad mission inside Claude where there is no voice: no mic button, and V says where voice works', async () => {
    const page = await openGame({ viewport: { width: 1280, height: 760 }, claude: { delay: 50 } });
    await page.click('[data-action=mmSquad]');
    await page.waitForSelector('#herolab.squad:not([hidden])');
    await page.click('#hlHelp [data-hl=help]');
    await page.waitForSelector('#hlTalk.no-voice');
    await page.keyboard.down('v');
    await page.keyboard.up('v');
    await page.waitForFunction(() => document.body.innerText.includes('一般分頁'));
    expect(await page.evaluate(() => document.body.innerText)).not.toContain('沒有允許');
  }, 60_000);

  it('squad mission on a computer: orders typed (Enter) or spoken (hold V) reach the teammate named', async () => {
    const page = await openGame({ viewport: { width: 1280, height: 760 }, claude: { say: '山貓跟著我', delay: 50 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.click('[data-action=mmSquad]');
    await page.waitForSelector('#herolab.squad:not([hidden])');
    await page.click('#hlHelp [data-hl="tab:free"]');
    await page.click('#hlHelp [data-hl="pick:hive"]');
    await page.waitForFunction(() => document.querySelector('#hlHelp .hl-levels .on')?.textContent?.includes('蟲巢基地'));
    await page.click('#hlHelp [data-hl=help]');
    await page.click('#hlMission [data-hl=mission]'); // unfold: who is doing what
    const roster = () => page.textContent('#hlMission');
    expect(await roster()).toContain('獵鷹：守在指定位置');
    // Typed: Enter opens the box, Enter sends.
    await page.keyboard.press('Enter');
    await page.keyboard.type('獵鷹去開關');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /獵鷹：去(左邊|右邊)的開關/.test(document.querySelector('#hlMission')?.textContent ?? ''));
    expect(await roster()).toContain('山貓：守在指定位置');
    // Spoken: hold V, let go.
    await page.keyboard.down('v');
    await page.waitForTimeout(150);
    await page.keyboard.up('v');
    await page.waitForFunction(() => (document.querySelector('#hlMission')?.textContent ?? '').includes('山貓：跟著隊長'));
    expect(await roster()).toContain('烏鴉：守在指定位置');
    // System voice typing (Win+H): words arrive with no key presses and go by themselves after a pause.
    await page.keyboard.press('Enter');
    await page.evaluate(() => {
      const box = document.querySelector('#hlTalkIn') as HTMLInputElement;
      box.value = '烏鴉跟著我';
      box.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: '烏鴉跟著我' }));
    });
    await page.waitForFunction(() => (document.querySelector('#hlMission')?.textContent ?? '').includes('烏鴉：跟著隊長'));
    expect(await page.evaluate(() => document.activeElement?.id)).not.toBe('hlTalkIn');
    // The box open but empty: W walks instead of typing a "w".
    await page.keyboard.press('Enter');
    await page.keyboard.down('w');
    await page.waitForTimeout(100);
    await page.keyboard.up('w');
    expect(await page.evaluate(() => [document.activeElement?.id, (document.querySelector('#hlTalkIn') as HTMLInputElement).value])).toEqual([expect.not.stringMatching(/^hlTalkIn$/), '']);
        // A one-off on top of the standing order: a grenade where the mouse points.
    await page.mouse.move(700, 380);
    await page.keyboard.press('Enter');
    await page.keyboard.type('烏鴉往那邊丟手榴彈');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => (window as unknown as { __squadPrompts: number }).__squadPrompts === 4);
    await page.waitForFunction(() => document.querySelector('#hlHud') && !(document.querySelector('#hlTalkState')?.textContent ?? '').includes('在聽'));
    expect(await roster()).toContain('烏鴉：跟著隊長');
    // The typed order was a real one: the mission's clock runs.
    expect(await roster()).not.toContain('等你下令');
    // 匯出這一局: a file with every command and what the captain said, to look into together.
    // The arrows give the pad's four orders without opening it (v0.61): up is the first of them.
    expect(await page.$eval('#herolab .hl-pad', (e) => (e as HTMLElement).hidden)).toBe(true);
    await page.keyboard.press('ArrowUp');
    await page.waitForFunction(() => (document.querySelector('#hlTalkState')?.textContent ?? '').includes('大家跟我來') || (document.querySelector('#herolab')?.textContent ?? '').includes('收到'), undefined, { timeout: 10_000 });
    await page.waitForTimeout(800);
    await topBar(page, '[data-hl=export]');
    await page.waitForFunction(() => ((window as unknown as { __saved: unknown[] }).__saved ?? []).length > 0);
    const file = await page.evaluate(() => (window as unknown as { __saved: { filename: string; data: string }[] }).__saved.at(-1)!);
    expect(file.filename).toMatch(/^proxy-war 小隊闖關 \d+ \d+m\d\ds\.json$/);
    expect((JSON.parse(file.data) as { talk?: { words: string }[] }).talk?.map((t) => t.words)).toContain('大家跟我來');
    const rec = JSON.parse(file.data) as { mission?: { humans: number[] }; talk?: { words: string }[]; commands: unknown[] };
    expect(rec.mission?.humans).toEqual([0]);
    expect(rec.talk?.map((t) => t.words)).toContain('獵鷹去開關');
    expect(rec.commands.length).toBeGreaterThan(0);
    // The device's side (v0.47.1): smoothness, the sticks each second, fingers and buttons.
    const dev = (rec as { client?: { device: { dpr: number }; fps: unknown[]; sticks: unknown[]; input: unknown[] } }).client;
    expect(dev?.device.dpr).toBeGreaterThan(0);
    expect(dev?.sticks.length).toBeGreaterThan(0);
    expect(Array.isArray(dev?.input)).toBe(true);
    expect(JARGON.exec(await shown(page, '#herolab'))).toBeNull();
    expect(errors).toEqual([]);
  }, 120_000);

  it('magazines on a phone (v0.58): shots left under the weapon, the reload button reloads on a tap', async () => {
    const phone = await openGame({ viewport: { width: 844, height: 390 }, touch: true });
    await phone.tap('[data-action=mmSquad]');
    await phone.waitForSelector('#herolab.squad:not([hidden])');
    await phone.tap('#hlHelp [data-hl=help]');
    const ammo = () => phone.textContent('#hlHud [data-weapon="0"] .hl-ammo');
    expect(await ammo()).toBe('30 / 30');
    const cdp = await phone.context().newCDPSession(phone);
    const touch = (type: string, pts: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts } as never);
    await touch('touchStart', [{ x: 600, y: 150, id: 3 }]);
    for (let i = 1; i <= 5; i++) { await touch('touchMove', [{ x: 600 + i * 12, y: 150 - i * 4, id: 3 }]); await phone.waitForTimeout(40); }
    await phone.waitForTimeout(600);
    await touch('touchEnd', []);
    expect(await ammo()).not.toBe('30 / 30');
    await phone.tap('#hlHud [data-reload]');
    await phone.waitForTimeout(150);
    expect(await ammo()).toContain('裝填');
    await phone.context().close();
  });
  it('phone (v0.59): a special weapon has its own place above, the weapon buttons do not move; the roll button rolls', async () => {
    const phone = await openGame({ viewport: { width: 844, height: 390 }, touch: true });
    await phone.tap('[data-action=mmSquad]');
    await phone.waitForSelector('#herolab.squad:not([hidden])');
    await phone.tap('#hlHelp [data-hl=help]');
    const rects = () => phone.evaluate(() => [...document.querySelectorAll('#hlHud .hl-skills > .hl-skill, #hlHud .hl-reload')].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; }));
    const before = await rects();
    // The place a picked-up weapon goes (filled the same way the game fills it).
    await phone.evaluate(() => { document.querySelector('#hlHud [data-h="sp"]')!.innerHTML = '<button class="hl-skill weapon hl-special" data-slot="9" data-weapon="9"><span class="hl-n">磁軌砲</span></button>'; });
    expect(await rects()).toEqual(before);
    const sp = await phone.evaluate(() => { const r = document.querySelector('#hlHud .hl-special')!.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; });
    const w0 = await phone.evaluate(() => document.querySelector('#hlHud [data-weapon="0"]')!.getBoundingClientRect().top);
    expect(sp.bottom).toBeLessThanOrEqual(w0);
    expect(sp.top).toBeGreaterThan(0);
    expect(sp.right).toBeLessThanOrEqual(844);
    await phone.tap('#hlHud [data-roll]');
    await phone.waitForFunction(() => /\d/.test(document.querySelector('#hlHud [data-roll] .hl-cdn')?.textContent ?? ''));
    await phone.screenshot({ path: '/tmp/phone-extra.png' });
    await phone.context().close();
  });
  it('the campaign (v0.60): chapters in order with a briefing; only the first is open; free play has every level; a broken save starts over', async () => {
    const page = await openGame({ viewport: { width: 1280, height: 760 }, claude: { delay: 50 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const open = async () => {
      await page.click('[data-action=mmSquad]');
      await page.waitForSelector('#herolab.squad:not([hidden])');
    };
    await open();
    // 戰役 is the tab it opens on: nine chapters, the first one picked, the rest locked.
    expect(await page.locator('#hlHelp .hl-tabs .on').innerText()).toBe('戰役');
    expect(await page.locator('#hlHelp .hl-chapters button').count()).toBe(9);
    expect(await page.locator('#hlHelp .hl-chapters button:disabled').count()).toBe(8);
    const brief = await shown(page, '#hlHelp');
    expect(brief).toContain('第 1 關');
    expect(brief).toContain('第一次遇到：突擊蟲');
    expect(brief).toContain('三顆星');
    expect(JARGON.exec(brief)).toBeNull();
    // A locked chapter does nothing when clicked.
    await page.locator('#hlHelp .hl-chapters button:disabled').first().click({ force: true });
    expect(await page.locator('#hlHelp .hl-chapters .on').innerText()).toContain('降落');
    // 出發: command says what to do first; the teammates come along without being told.
    await page.click('#hlHelp [data-hl=help]');
    await page.waitForSelector('.hl-radio:not([hidden])');
    const said = await page.locator('.hl-radio').innerText();
    expect(said).toContain('指揮部');
    expect(said).toContain('信標');
    expect(JARGON.exec(said)).toBeNull();
    await page.click('#hlMission [data-hl=mission]');
    expect(await page.textContent('#hlMission')).toContain('獵鷹：跟著隊長');
    await page.screenshot({ path: '/tmp/a1-campaign-field.png' });
    // 自由挑戰: every level, none locked.
    await topBar(page, '[data-hl=help]');
    await page.click('#hlHelp [data-hl="tab:free"]');
    expect(await page.locator('#hlHelp .hl-levels button').count()).toBe(9);
    expect(await page.locator('#hlHelp .hl-levels button:disabled').count()).toBe(0);
    await page.click('#hlHelp [data-hl="pick:outpost"]');
    await page.waitForFunction(() => document.querySelector('#hlHelp .hl-levels .on')?.textContent?.includes('前哨站'));
    // What this browser kept is rubbish (or was cleared): the campaign starts over, nothing breaks.
    await page.evaluate(() => { localStorage.setItem('proxy-war:campaign', '{{{ not a save'); localStorage.setItem('proxy-war:squad-tab', 'campaign'); });
    await page.reload();
    await page.waitForSelector('#mainmenu:not([hidden])');
    await open();
    expect(await page.locator('#hlHelp .hl-chapters button:disabled').count()).toBe(8);
    await page.click('#hlHelp [data-hl=help]');
    await page.waitForSelector('#hlHelp', { state: 'hidden' });
    expect(errors).toEqual([]);
  }, 120_000);

  it('the campaign on a phone (v0.60): chapters won show their stars, the next one is open, and the kit carried along starts the mission and is in the exported match', async () => {
    const phone = await openGame({ viewport: { width: 844, height: 390 }, touch: true, claude: { delay: 50 } });
    const errors: string[] = [];
    phone.on('pageerror', (e) => errors.push(e.message));
    await phone.evaluate(() => localStorage.setItem('proxy-war:campaign', JSON.stringify({ v: 1, done: { landing: { stars: 3, seconds: 95, downs: 0 }, hive: { stars: 2, seconds: 400, downs: 1 } }, kit: ['up_armor', 'up_pierce'] })));
    await phone.reload();
    await phone.waitForSelector('#mainmenu:not([hidden])');
    await phone.tap('[data-action=mmSquad]');
    await phone.waitForSelector('#herolab.squad:not([hidden])');
    // It opens on the next chapter to play (the third), with the fourth and later still locked.
    expect(await phone.locator('#hlHelp .hl-chapters .on').innerText()).toContain('燃料倉庫');
    expect(await phone.locator('#hlHelp .hl-chapters button:disabled').count()).toBe(6);
    expect(await phone.locator('#hlHelp .hl-chapters button').first().innerText()).toContain('★★★');
    const brief = await shown(phone, '#hlHelp');
    expect(brief).toContain('第一次遇到：爆囊蟲');
    expect(brief).toContain('隨身裝備');
    expect(brief).toContain('強化護甲');
    expect(JARGON.exec(brief)).toBeNull();
    // The briefing fits the phone: the 出發 button can be reached.
    await phone.screenshot({ path: '/tmp/a1-campaign-phone.png' });
    await phone.tap('#hlHelp [data-hl=help]');
    await phone.waitForSelector('#hlHelp', { state: 'hidden' });
    await phone.waitForSelector('.hl-radio:not([hidden])');
    await phone.screenshot({ path: '/tmp/a1-campaign-phone-field.png' });
    // Command's words go away on a tap, and do not cover the buttons.
    const r = (await phone.locator('.hl-radio').boundingBox())!;
    const w = (await phone.locator('#hlHud [data-weapon="0"]').boundingBox())!;
    expect(r.y + r.height).toBeLessThan(w.y);
    await phone.tap('.hl-radio');
    await phone.waitForSelector('.hl-radio', { state: 'hidden' });
    await topBar(phone, '[data-hl=export]');
    await phone.waitForFunction(() => ((window as unknown as { __saved: unknown[] }).__saved ?? []).length > 0);
    const file = await phone.evaluate(() => (window as unknown as { __saved: { data: string }[] }).__saved.at(-1)!);
    const rec = JSON.parse(file.data) as { mission: { level: { name: string }; start?: { talents: string[] } } };
    expect(rec.mission.level.name).toContain('燃料倉庫');
    expect(rec.mission.start?.talents).toEqual(['up_armor', 'up_pierce']);
    expect(errors).toEqual([]);
  }, 120_000);
});
