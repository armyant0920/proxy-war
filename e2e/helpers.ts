// Shared setup for the walkthroughs: a Chromium page on the built single-file game,
// optionally inside a fake Claude viewer (window.claude) whose `sample` plays scripted turns
// or fails the way the real one does, so every path is testable without a Claude account.
import { chromium, type Browser, type Page } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export const GAME = pathToFileURL(resolve('dist-single/index.html')).href;

let browser: Browser | null = null;
export async function launch(): Promise<Browser> {
  // Software WebGL, so the art test's models render on machines (and CI) without a GPU.
  browser ??= await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  return browser;
}
export async function closeBrowser(): Promise<void> {
  await browser?.close();
  browser = null;
}

export interface FakeClaude {
  /** How the fake Claude answers each turn: 'play' gives orders, or fail with a sample() error code. */
  mode?: 'play' | { code: string; reason?: string; afterTurns?: number };
  /** Milliseconds each turn takes. */
  delay?: number;
  /** Dictation: what the player "says" each time they hold the voice key (no dictation without it). */
  say?: string;
}

/** A page on the game; with `claude`, inside a fake Claude viewer. */
/** `noGl`: the browser gives the page no 3D surface until the page sets `window.__gl = true` (a graphics process that is down, then back). */
/** `clock`: the page's clock and drawn frames are in the test's hands (`frames(page, n, ms)` runs them): the same every run, and game time can go fast. */
export async function openGame(opts: { claude?: FakeClaude; viewport?: { width: number; height: number }; touch?: boolean; noGl?: boolean; clock?: boolean } = {}): Promise<Page> {
  const b = await launch();
  const ctx = await b.newContext({ viewport: opts.viewport ?? { width: 1280, height: 800 }, hasTouch: !!opts.touch, isMobile: !!opts.touch });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('[page error]', e.message));
  if (opts.noGl) await page.addInitScript({ content: `(() => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) && !window.__gl ? null : real.call(this, kind, ...rest); }; })();` });
  if (opts.clock) await page.addInitScript({ content: CLOCK });
  if (opts.claude) await page.addInitScript({ content: `(${FAKE_CLAUDE})(${JSON.stringify(opts.claude)});` });
  await page.goto(GAME);
  await page.waitForSelector('#mainmenu:not([hidden])');
  return page;
}

/** Runs in the page: `performance.now` and animation frames stand still until `__frame(ms)` moves time on and runs one frame. */
const CLOCK = `(() => {
  let now = 1000, id = 0; const q = [];
  performance.now = () => now;
  window.requestAnimationFrame = (cb) => { q.push({ id: ++id, cb }); return id; };
  window.cancelAnimationFrame = (i) => { const k = q.findIndex((x) => x.id === i); if (k >= 0) q.splice(k, 1); };
  window.__frame = (dt) => { now += dt; for (const f of q.splice(0)) f.cb(now); };
})();`;

/** With `clock`: run `n` drawn frames, each `ms` of the page's time on (60 a second unless said; up to 150 ms a frame makes game time go three times as fast). */
export async function frames(page: Page, n = 1, ms = 1000 / 60): Promise<void> {
  await page.evaluate(([k, d]) => { for (let i = 0; i < k!; i++) (window as unknown as { __frame(dt: number): void }).__frame(d!); }, [n, ms]);
}

/** Runs in the page (plain JS, so no bundler helpers leak in): a stand-in for the artifact runtime's `window.claude`. */
const FAKE_CLAUDE = `(cfg) => {
  let turns = 0;
  const saved = [];
  window.__saved = saved;
  window.__fake = cfg;
  const prompts = [];
  window.__prompts = prompts;
  const sample = async (_input, o) => {
    const my = ++turns;
    prompts.push(String(_input));
    await new Promise((r) => setTimeout(r, window.__fake.delay ?? 200));
    const m = window.__fake.mode ?? 'play';
    if (m !== 'play' && my > (m.afterTurns ?? 0)) throw { code: m.code, message: m.code, reason: m.reason };
    // The character editor asks for a whole model back: return the current one plus a gem on top.
    const cur = typeof _input === 'string' ? /(?:Current model|Reference model[^\\n]*):\\n(.*)\\n/.exec(_input) : null;
    if (cur) {
      const model = JSON.parse(cur[1]);
      model.parts.push({ shape: 'gem', size: [0.2, 0.3, 0.2], at: [0, 2.2, 0], color: 'team' });
      return { text: 'Here: ' + JSON.stringify({ say: '頭上加了一顆寶石', model }), truncated: false };
    }
    // The sound editor asks for a whole recipe back: the current one, an octave lower.
    const snd = typeof _input === 'string' ? /Current recipe:\\n(.*)\\n/.exec(_input) : null;
    if (snd) {
      const sound = JSON.parse(snd[1]);
      for (const l of sound.layers) { if (l.freq) l.freq = Math.max(20, l.freq / 2); if (l.freqEnd) l.freqEnd = Math.max(20, l.freqEnd / 2); }
      return { text: JSON.stringify({ say: '降低了一個八度，比較沉', sound }), truncated: false };
    }
    // A lane game's order bar: the captain's words → lane orders (a few plain rules stand in for reading).
    const laneCap = typeof _input === 'string' && _input.includes('Lane orders you can give') ? /The captain says: "(.*)"/.exec(_input) : null;
    if (laneCap) {
      window.__lanePrompts = (window.__lanePrompts || 0) + 1;
      const w = laneCap[1];
      const names = ['獵鷹', '山貓'].filter((n) => w.includes(n));
      const mine = /The captain: on lane (\d+)/.exec(_input);
      const lane = w.includes('北') ? 1 : w.includes('南') ? 2 : mine ? Number(mine[1]) : 1;
      const order = w.includes('推') ? { do: 'push', lane } : w.includes('守') || w.includes('防') ? { do: 'defend', lane } : w.includes('跟') ? { do: 'follow' } : w.includes('撤') ? { do: 'retreat' } : { do: 'free' };
      return { text: JSON.stringify({ orders: [{ to: names.length ? names : 'all', ...order, reply: '收到！' }] }), truncated: false };
    }
    // The squad's order bar: the captain's words → orders (a few plain rules stand in for reading).
    const cap = typeof _input === 'string' ? /The captain says: "(.*)"/.exec(_input) : null;
    if (cap) {
      window.__squadPrompts = (window.__squadPrompts || 0) + 1;
      const w = cap[1];
      const names = ['獵鷹', '山貓', '烏鴉'].filter((n) => w.includes(n));
      const to = names.length ? names : 'all';
      const sw = /#(\\d+) switch/.exec(_input);
      const at = /pointing at \\(([\\d.]+), ([\\d.]+)\\)/.exec(_input);
      const order = w.includes('手榴彈') && at ? { do: 'throw', x: Number(at[1]), y: Number(at[2]) } : w.includes('開關') && sw ? { do: 'work', spot: Number(sw[1]) } : w.includes('跟') ? { do: 'follow' } : w.includes('自由') ? { do: 'free' } : { do: 'wait' };
      return { text: JSON.stringify({ orders: [{ to, ...order, reply: '收到！' }] }), truncated: false };
    }
    const tool = (n) => (o.tools || []).find((t) => t.name === n);
    const sig = o.signal || new AbortController().signal;
    try { await tool('report')?.execute({ summary: 'turn ' + my + ': pushing forward' }, { signal: sig }); } catch {}
    try { await tool('attack_move')?.execute({ units: ['all'], x: 40, y: 30 }, { signal: sig }); } catch {}
    return { text: '第 ' + my + ' 輪：全軍往中央推進。', truncated: false };
  };
  sample.limits = async () => ({ maxPromptBytes: 2000000, tools: { maxCount: 20 } });
  const downloads = { save: async (f) => { saved.push({ filename: f.filename, data: typeof f.data === 'string' ? f.data : '[blob ' + f.data.size + ']' }); return { saved: true }; } };
  const hs = { p: [], f: [], s: [] };
  let on = false;
  const dictation = cfg.say === undefined ? null : {
    start: async () => { on = true; hs.s.forEach((h) => h({ state: 'listening' })); setTimeout(() => on && hs.p.forEach((h) => h({ text: cfg.say.slice(0, 3) })), 60); },
    stop: async () => {
      if (!on) return;
      on = false;
      hs.f.forEach((h) => h({ text: cfg.say }));
      hs.p.forEach((h) => h({ text: '' }));
      hs.s.forEach((h) => h({ state: 'idle', reason: 'stopped' }));
    },
    onPartial: (h) => { hs.p.push(h); return () => {}; },
    onFinal: (h) => { hs.f.push(h); return () => {}; },
    onState: (h) => { hs.s.push(h); return () => {}; },
  };
  window.claude = { use: async (name) => (name === 'sample' ? sample : name === 'downloads' ? downloads : name === 'dictation' ? dictation : null) };
}`;

/** Click a button by its visible text inside a container. */
export async function clickText(page: Page, scope: string, text: string): Promise<void> {
  await page.locator(scope).getByRole('button', { name: text }).first().click();
}

/** Words an everyday player should never see on screen (developer terms). */
export const JARGON = /LLM|\bAPI\b|token|endpoint|端點|\bMCP\b|npm|ws:\/\/|localhost|JSON|\bseat\b|\bagent\b|AI 代理|\btick\b|\bbot\b|伺服器|腳本|artifact|stdout|undefined|null|NaN|\[object/i;

/**
 * Wait for a toast with this text and say whether it is really seen: nothing (a full-screen
 * area or editor) is drawn over its middle. Toasts let clicks through, so the check lets them
 * catch the hit test for a moment.
 */
export async function toastOnTop(page: Page, text: string): Promise<boolean> {
  await page.waitForFunction((t) => [...document.querySelectorAll('#toasts div')].some((d) => d.textContent?.includes(t)), text);
  return page.evaluate((t) => {
    const box = document.querySelector('#toasts') as HTMLElement;
    const d = [...box.querySelectorAll('div')].find((e) => e.textContent?.includes(t))!;
    const was = box.style.pointerEvents;
    box.style.pointerEvents = 'auto';
    const r = d.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    box.style.pointerEvents = was;
    return !!hit && box.contains(hit);
  }, text);
}

/** Press a button on the hero lab's top bar; on a phone that bar is folded into 「☰ 選單」, opened first. */
export async function topBar(page: Page, sel: string): Promise<void> {
  const target = `#herolab .hl-top ${sel}`;
  if (!(await page.isVisible(target)) && (await page.isVisible('#herolab .hl-menu'))) {
    if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) await page.tap('#herolab .hl-menu');
    else await page.click('#herolab .hl-menu');
  }
  if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) await page.tap(target);
  else await page.click(target);
}
