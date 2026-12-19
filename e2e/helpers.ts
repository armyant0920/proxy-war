// Shared setup for the walkthroughs: a Chromium page on the built single-file game,
// optionally inside a fake Claude viewer (window.claude) whose `sample` plays scripted turns
// or fails the way the real one does, so every path is testable without a Claude account.
import { chromium, type Browser, type Page } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export const GAME = pathToFileURL(resolve('dist-single/index.html')).href;

let browser: Browser | null = null;
export async function launch(): Promise<Browser> {
  browser ??= await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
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
}

/** A page on the game; with `claude`, inside a fake Claude viewer. */
export async function openGame(opts: { claude?: FakeClaude; viewport?: { width: number; height: number }; touch?: boolean } = {}): Promise<Page> {
  const b = await launch();
  const ctx = await b.newContext({ viewport: opts.viewport ?? { width: 1280, height: 800 }, hasTouch: !!opts.touch, isMobile: !!opts.touch });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('[page error]', e.message));
  if (opts.claude) await page.addInitScript({ content: `(${FAKE_CLAUDE})(${JSON.stringify(opts.claude)});` });
  await page.goto(GAME);
  await page.waitForSelector('#mainmenu:not([hidden])');
  return page;
}

/** Runs in the page (plain JS, so no bundler helpers leak in): a stand-in for the artifact runtime's `window.claude`. */
const FAKE_CLAUDE = `(cfg) => {
  let turns = 0;
  const saved = [];
  window.__saved = saved;
  window.__fake = cfg;
  const sample = async (_input, o) => {
    const my = ++turns;
    await new Promise((r) => setTimeout(r, window.__fake.delay ?? 200));
    const m = window.__fake.mode ?? 'play';
    if (m !== 'play' && my > (m.afterTurns ?? 0)) throw { code: m.code, message: m.code, reason: m.reason };
    const tool = (n) => (o.tools || []).find((t) => t.name === n);
    const sig = o.signal || new AbortController().signal;
    try { await tool('report')?.execute({ summary: 'turn ' + my + ': pushing forward' }, { signal: sig }); } catch {}
    try { await tool('attack_move')?.execute({ units: ['all'], x: 40, y: 30 }, { signal: sig }); } catch {}
    return { text: '第 ' + my + ' 輪：全軍往中央推進。', truncated: false };
  };
  sample.limits = async () => ({ maxPromptBytes: 2000000, tools: { maxCount: 20 } });
  const downloads = { save: async (f) => { saved.push({ filename: f.filename, data: typeof f.data === 'string' ? f.data : '[blob ' + f.data.size + ']' }); return { saved: true }; } };
  window.claude = { use: async (name) => (name === 'sample' ? sample : name === 'downloads' ? downloads : null) };
}`;

/** Click a button by its visible text inside a container. */
export async function clickText(page: Page, scope: string, text: string): Promise<void> {
  await page.locator(scope).getByRole('button', { name: text }).first().click();
}
