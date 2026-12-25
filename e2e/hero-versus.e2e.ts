// Hero versus (v0.60): from the title screen, the player drives one hero; the commander runs the rest.
import { afterAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { closeBrowser, openGame, type FakeClaude } from './helpers';
import { parseReplay, runReplay } from '../src/bots/replay';
import type { Command } from '../src/sim/index';

afterAll(closeBrowser);

/** 英雄隨軍 (the hero-versus mode of v0.60–v0.62; since v0.63 under 指揮作戰) from the title screen inside (a stand-in) Claude, with Claude picked for the opponent's commander and/or the player's. */
async function startWithClaude(claude: FakeClaude, pick: { opponent?: boolean; aide?: boolean }): Promise<Page> {
  const page = await openGame({ claude });
  await page.click('[data-action=mmPlay]');
  await page.click('[data-action=mmHeroVs]');
  await page.waitForSelector('#mmPanel #hvOpp option[value=claude]:not([disabled])', { state: 'attached' });
  if (pick.opponent) await page.selectOption('#mmPanel #hvOpp', 'claude');
  if (pick.aide) await page.selectOption('#mmPanel #hvAide', 'claude');
  await page.click('#mmPanel [data-action=hvStart]');
  await page.waitForSelector('#commands [data-action=hvRoll]', { timeout: 20_000 });
  return page;
}

/** The match so far, from 選單 → 回報問題: every command with who gave it, and the game rebuilt from them. */
async function matchSoFar(page: Page) {
  await page.click('#topbar [data-action=gameMenu]');
  await page.click('#overlay [data-action=report]');
  await page.waitForSelector('#reportOut');
  const text = await page.inputValue('#reportOut');
  const replay = parseReplay(text);
  const state = runReplay(replay);
  const of = (pid: number) => replay.commands.filter((c) => c[1] === pid).map((c) => c[2]);
  const hero = (pid: number) => state.players[pid]!.hero?.unitId ?? null;
  /** Orders given to this unit alone (a hero's driver orders it this way; a commander orders groups). */
  const alone = (pid: number, id: number | null) => of(pid).filter((c) => 'unitIds' in c && c.unitIds.length === 1 && c.unitIds[0] === id);
  /** The stand-in Claude's one order: everything it commands attack-moves to (40, 30). */
  const marches = (pid: number) => of(pid).filter((c): c is Extract<Command, { type: 'attackMove' }> => c.type === 'attackMove' && c.x === 40 && c.y === 30);
  return { text, of, hero, alone, marches };
}
const prompts = (page: Page) => page.evaluate(() => (window as unknown as { __prompts: string[] }).__prompts);
const gameTime = async (page: Page) => /時間\s*(\S+)/.exec((await page.textContent('#topbar')) ?? '')?.[1];

describe('hero versus', () => {
  it('computer: the title screen shows the four roles; a game starts, W A S D and the space bar drive the hero, no army buttons', async () => {
    const page = await openGame();
    const roles = await page.$$eval('.mm-nav .mm-role b', (els) => els.map((e) => e.textContent));
    expect(roles).toEqual(['隊員', '英雄', '指揮官', '總指揮']);
    await page.click('[data-action=mmPlay]');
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
    expect(text).toContain('模式：英雄隨軍');
    const mine = parseReplay(text).commands.filter((c) => c[1] === 0).map((c) => c[2].type);
    expect(mine).toEqual(expect.arrayContaining(['pickHero', 'steer', 'roll']));
    // The commander on the player's side went on working: it took points or made units.
    expect(mine.some((t) => t === 'capture' || t === 'produce')).toBe(true);
    await page.context().close();
  });

  it('phone: dragging on the left of the battlefield walks the hero; the buttons fit the screen', async () => {
    const phone = await openGame({ viewport: { width: 844, height: 390 }, touch: true });
    await phone.tap('[data-action=mmPlay]');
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

describe('hero versus with Claude (v0.62)', () => {
  it('Claude as the opponent\'s commander: it commands red\'s army, red\'s hero goes on by itself, the player still drives theirs', async () => {
    const page = await startWithClaude({}, { opponent: true });
    // The panel and the top bar say what red's Claude is doing; its plan stays its own.
    await page.waitForFunction(() => /正在想|正在下令|等下一輪/.test(document.querySelector('#llmpanel [data-key="seat:1"] .llm-st')?.textContent ?? ''), null, { timeout: 30_000 });
    await page.waitForFunction(() => /紅軍\s*Claude・(等下一輪|正在)/.test(document.querySelector('#topbar')?.textContent ?? ''), null, { timeout: 30_000 });
    expect(await page.textContent('#topbar')).toMatch(/藍軍\s*你・電腦副官/);
    expect(await page.textContent('#llmpanel')).toContain('紅軍指揮官 Claude');
    expect(await page.textContent('#llmpanel')).not.toContain('往中央推進');
    expect(await page.$('#llmpanel [data-key="seat:0"]')).toBeNull();
    // The player's hero is theirs: walk, roll, call the army (the scripted commander beside them takes the mark).
    await page.keyboard.down('d');
    await page.waitForTimeout(700);
    await page.keyboard.press(' ');
    await page.waitForTimeout(400);
    await page.keyboard.up('d');
    await page.keyboard.press('g');
    await page.waitForSelector('#commands [data-action=hvRelease]', { timeout: 5_000 });
    await page.click('#topbar [data-action=speed][data-v="4"]');
    await page.waitForFunction(() => /時間\s*0:[2-5]\d/.test(document.querySelector('#topbar')?.textContent ?? ''), null, { timeout: 30_000 });
    const m = await matchSoFar(page);
    expect(m.text).toContain('模式：英雄隨軍（你操作英雄；你的副官：電腦；對手的指揮官：Claude）');
    const mine = m.of(0).map((c) => c.type);
    expect(mine).toEqual(expect.arrayContaining(['pickHero', 'steer', 'roll']));
    expect(mine.some((t) => t === 'capture' || t === 'produce')).toBe(true);
    // Red: the pilot picked the hero and orders it alone; Claude's "everything" never had the hero in it.
    const hero = m.hero(1);
    expect(hero).not.toBeNull();
    expect(m.of(1).filter((c) => c.type === 'pickHero')).toHaveLength(1);
    expect(m.alone(1, hero).length).toBeGreaterThanOrEqual(1);
    expect(m.marches(1).length).toBeGreaterThanOrEqual(1);
    for (const c of m.marches(1)) expect(c.unitIds).not.toContain(hero);
    // What Claude was told: the base and the army are its, the hero is a pilot's; no hero tools were offered.
    const asked = await prompts(page);
    expect(asked[0]).toContain('it is NOT yours');
    expect(asked[0]).toContain('A separate pilot drives the hero');
    expect(asked[0]).toMatch(/HERO — driven by its own pilot/);
    await page.context().close();
  });

  it('Claude 副官: it runs the player\'s base and army, and hears what the player types, says and marks', async () => {
    const page = await startWithClaude({ say: '副官，守住主堡' }, { aide: true });
    // Your own Claude's thinking is shown, with a box to talk to it; the top bar names it.
    await page.waitForFunction(() => document.querySelector('#llmpanel [data-key="seat:0"]')?.textContent?.includes('往中央推進'), null, { timeout: 30_000 });
    expect(await page.textContent('#llmpanel')).toContain('你的副官 Claude');
    expect(await page.textContent('#topbar')).toMatch(/藍軍\s*Claude 副官/);
    expect(await page.textContent('#topbar')).toMatch(/紅軍\s*電腦/);
    expect(await page.textContent('#commands')).toContain('Claude 副官');
    // Typed.
    await page.fill('#llmpanel [data-key="seat:0"] .llm-tell input', '先蓋兵營');
    await page.click('#llmpanel [data-key="seat:0"] [data-p=tell]');
    await page.waitForFunction(() => document.querySelector('#llmpanel [data-key="seat:0"]')?.textContent?.includes('你：先蓋兵營'));
    // Spoken: hold V, speak, let go.
    await page.waitForFunction(() => document.querySelector('#llmpanel.voice'), null, { timeout: 30_000 });
    await page.keyboard.down('v');
    await page.waitForSelector('#voiceBubble');
    await page.keyboard.up('v');
    await page.waitForSelector('#voiceBubble', { state: 'detached' });
    await page.waitForFunction(() => document.querySelector('#llmpanel [data-key="seat:0"]')?.textContent?.includes('你：守住主堡'));
    // Marked: "the army comes here" is a message to Claude, with the place.
    await page.keyboard.down('d');
    await page.waitForTimeout(600);
    await page.keyboard.up('d');
    await page.keyboard.press('g');
    await page.waitForFunction(() => /已告訴 Claude 副官/.test(document.querySelector('#toasts')?.textContent ?? ''), null, { timeout: 5_000 });
    expect(await page.$('#commands [data-action=hvRelease]')).toBeNull();
    // Each of the three reached Claude's next turn.
    await page.waitForFunction(() => {
      const all = (window as unknown as { __prompts: string[] }).__prompts.join('\n');
      return all.includes('先蓋兵營') && all.includes('守住主堡') && /bring the army to \(\d+, \d+\)/.test(all);
    }, null, { timeout: 30_000 });
    const asked = await prompts(page);
    expect(asked[0]).toContain('Your human player drives the hero');
    expect(asked[0]).toMatch(/HERO — driven by your human player/);
    const m = await matchSoFar(page);
    expect(m.text).toContain('你的副官：Claude；對手的指揮官：電腦');
    // Blue: the hero's commands are the player's; Claude's "everything" is the army without the hero.
    const hero = m.hero(0);
    expect(hero).not.toBeNull();
    expect(m.of(0).map((c) => c.type)).toEqual(expect.arrayContaining(['pickHero', 'steer']));
    expect(m.marches(0).length).toBeGreaterThanOrEqual(1);
    for (const c of m.marches(0)) expect(c.unitIds).not.toContain(hero);
    // Red is the scripted pair: a commander that works and a pilot that picked.
    expect(m.of(1).map((c) => c.type)).toEqual(expect.arrayContaining(['pickHero']));
    await page.context().close();
  });

  it('重新開始 keeps the choices and Claude plays the new game; back at the title screen nothing is left over', async () => {
    const page = await startWithClaude({}, { opponent: true, aide: true });
    await page.waitForFunction(() => document.querySelector('#llmpanel [data-key="seat:0"]')?.textContent?.includes('往中央推進'), null, { timeout: 30_000 });
    await page.waitForFunction(() => /時間\s*0:0[3-9]/.test(document.querySelector('#topbar')?.textContent ?? ''), null, { timeout: 30_000 });
    const before = (await prompts(page)).length;
    await page.click('#topbar [data-action=gameMenu]');
    await page.click('#overlay [data-action=restart]');
    // A new game from 0:00 with both Claudes at work again, and the hero picked again.
    await page.waitForFunction(() => /時間\s*0:0[0-2]/.test(document.querySelector('#topbar')?.textContent ?? ''), null, { timeout: 15_000 });
    await page.waitForFunction((n) => (window as unknown as { __prompts: string[] }).__prompts.length >= n + 2, before, { timeout: 30_000 });
    await page.waitForSelector('#commands [data-action=hvRoll]', { timeout: 15_000 });
    expect(await page.textContent('#topbar')).toMatch(/藍軍\s*Claude 副官.*紅軍\s*Claude/s);
    expect(await page.textContent('#topbar')).not.toContain('這一局已經停止');
    // 結束對戰 → the title screen; a game against the computer then plays as it always did.
    await page.click('#llmpanel [data-p=close]');
    await page.waitForSelector('#mainmenu:not([hidden])');
    await page.click('[data-action=mmPlay]');
    await page.click('[data-action=mmHeroVs]');
    await page.waitForSelector('#mmPanel #hvOpp');
    // The panel kept what was picked.
    expect(await page.inputValue('#mmPanel #hvOpp')).toBe('claude');
    expect(await page.inputValue('#mmPanel #hvAide')).toBe('claude');
    await page.selectOption('#mmPanel #hvOpp', 'duoRush');
    await page.selectOption('#mmPanel #hvAide', 'computer');
    await page.click('#mmPanel [data-action=hvStart]');
    await page.waitForSelector('#commands [data-action=hvRoll]', { timeout: 15_000 });
    expect(await page.isHidden('#llmpanel')).toBe(true);
    expect(await page.textContent('#topbar')).not.toContain('這一局已經停止');
    await page.keyboard.press('g');
    await page.waitForSelector('#commands [data-action=hvRelease]', { timeout: 5_000 });
    await page.context().close();
  });

  it('outside Claude: the Claude choices are there but cannot be picked, and say where to open the game', async () => {
    const page = await openGame();
    await page.click('[data-action=mmPlay]');
    await page.click('[data-action=mmHeroVs]');
    await page.waitForSelector('#mmPanel a.btn');
    for (const sel of ['#hvOpp', '#hvAide']) {
      const o = await page.$eval(`#mmPanel ${sel} option[value=claude]`, (e) => ({ off: (e as HTMLOptionElement).disabled, text: e.textContent }));
      expect(o.off).toBe(true);
      expect(o.text).toContain('要在 Claude 裡打開遊戲');
    }
    const text = (await page.textContent('#mmPanel')) ?? '';
    expect(text).toContain('在 Claude 打開遊戲');
    expect(text).not.toMatch(/API key|端點|網址/);
    expect(await page.getAttribute('#mmPanel a.btn', 'href')).toMatch(/^https:\/\/claude\.ai\//);
    // 開始 still starts a game against the computer.
    await page.click('#mmPanel [data-action=hvStart]');
    await page.waitForSelector('#commands [data-action=hvRoll]', { timeout: 15_000 });
    expect(await page.isHidden('#llmpanel')).toBe(true);
    await page.context().close();
  });

  it('usage limit on both Claudes: the banners say so, the game waits, and 改由電腦接手 hands each side to the mode\'s own computer commander', async () => {
    const page = await startWithClaude({ mode: { code: 'rate_limited', reason: 'usage_limit' }, delay: 100 }, { opponent: true, aide: true });
    await page.waitForFunction(() => document.querySelectorAll('#sidebanner .sb').length === 2, null, { timeout: 30_000 });
    const banner = (await page.textContent('#sidebanner')) ?? '';
    expect(banner).toContain('用量上限');
    expect(banner).toContain('紅軍 Claude');
    expect(banner).toContain('藍軍 Claude 副官');
    expect(banner.replace(/Claude|claude\.ai/g, '')).not.toMatch(/[A-Za-z_]{4,}/); // no error codes
    expect(await page.isDisabled('#topbar [data-action=pause]')).toBe(true);
    const t1 = await gameTime(page);
    await page.waitForTimeout(1200);
    expect(await gameTime(page)).toBe(t1);
    // Red first: still waiting for blue's Claude.
    await page.click('#sidebanner [data-action=aiToComputer][data-v="1"]');
    await page.waitForFunction(() => document.querySelectorAll('#sidebanner .sb').length === 1, null, { timeout: 15_000 });
    expect(await gameTime(page)).toBe(t1);
    await page.click('#sidebanner [data-action=aiToComputer][data-v="0"]');
    await page.waitForFunction(() => !document.querySelector('#sidebanner .sb'), null, { timeout: 15_000 });
    await page.waitForFunction(() => /藍軍\s*你・電腦副官（接手 Claude）/.test(document.querySelector('#topbar')?.textContent ?? '') && /紅軍\s*電腦・（接手 Claude）/.test(document.querySelector('#topbar')?.textContent ?? ''));
    expect(await page.isHidden('#llmpanel')).toBe(true);
    // The match goes on, with the hero-versus computer on both sides: the player's mark is taken by the computer commander now.
    await page.keyboard.press('g');
    await page.waitForSelector('#commands [data-action=hvRelease]', { timeout: 5_000 });
    await page.click('#topbar [data-action=speed][data-v="4"]');
    await page.waitForFunction(() => /時間\s*0:[3-5]\d/.test(document.querySelector('#topbar')?.textContent ?? ''), null, { timeout: 40_000 });
    const m = await matchSoFar(page);
    for (const pid of [0, 1]) {
      // Each commander worked the base (points, units) and never ordered its side's hero; red's hero is still the pilot's.
      expect(m.of(pid).some((c) => c.type === 'capture' || c.type === 'produce' || c.type === 'build')).toBe(true);
      const hero = m.hero(pid);
      expect(hero).not.toBeNull();
      for (const c of m.of(pid)) if ('unitIds' in c && c.unitIds.length > 1) expect(c.unitIds).not.toContain(hero);
    }
    expect(m.alone(1, m.hero(1)).length).toBeGreaterThanOrEqual(1);
    await page.context().close();
  });
});
