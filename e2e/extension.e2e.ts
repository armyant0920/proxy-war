// The Claude desktop extension path, as a player meets it: the guide in the game page,
// then the page the extension opens (waiting for Claude, Claude joining, Claude going quiet).
import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { serve } from '../src/server/main';
import { closeBrowser, launch, openGame } from './helpers';

afterAll(closeBrowser);

describe('在 Claude 對話裡指揮', () => {
  it('the guide: download link, where to drop the file, the sentence to say (with a copy button)', async () => {
    const page = await openGame({ claude: {} });
    await page.click('[data-action=mmDesktop]');
    await page.waitForSelector('#mmPanel .steps');
    const text = (await page.textContent('#mmPanel')) ?? '';
    expect(text).toContain('下載 proxy-war 擴充套件');
    expect(text).toContain('桌面應用程式');
    expect(text).toContain('我們來打一局 proxy-war');
    expect(await page.getAttribute('#mmPanel a.btn', 'href')).toMatch(/releases\/latest\/download\/proxy-war\.mcpb$/);
    expect(await page.$('#mmPanel [data-action=copySay]')).not.toBeNull();
    await page.context().close();
  });

  it('the page the extension opens: waits for Claude in plain words, then starts when Claude joins', async () => {
    const server = await serve({ port: 0, host: '127.0.0.1', kind: 'extension', clientHtml: readFileSync('dist-single/index.html', 'utf8'), seats: [{ kind: 'human' }, { kind: 'agent' }] });
    const b = await launch();
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${server.port}/`);
    await page.waitForSelector('#overlay.show .card h3');
    const waiting = (await page.textContent('#overlay .card')) ?? '';
    expect(waiting).toContain('等Claude加入');
    expect(waiting).toContain('我們來打一局 proxy-war');
    expect(waiting).not.toMatch(/npm|docs\/|ws:\/\/|代理/);
    // Claude joins (what the extension does on its first tool call).
    const agent = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
    await new Promise((ok) => agent.on('open', ok));
    agent.send(JSON.stringify({ t: 'hello', role: 'agent', name: 'claude' }));
    await page.waitForFunction(() => !document.querySelector('#overlay.show'), null, { timeout: 15_000 });
    await page.waitForFunction(() => /紅軍\s*Claude・指揮中/.test(document.querySelector('#topbar')?.textContent ?? ''), null, { timeout: 15_000 });
    // Claude's desktop app closes: the page says what happened and what to do.
    agent.close();
    await page.waitForFunction(() => document.querySelector('#topbar')?.textContent?.includes('還沒接上'), null, { timeout: 15_000 });
    expect(await page.textContent('#sidebanner')).toContain('我們來打一局 proxy-war');
    await ctx.close();
    await server.close();
  });
});

describe('the extension stops (Claude Desktop closed)', () => {
  it('the page says this game is over and how to start again, instead of stale advice', async () => {
    const server = await serve({ port: 0, host: '127.0.0.1', kind: 'extension', clientHtml: readFileSync('dist-single/index.html', 'utf8'), seats: [{ kind: 'human' }, { kind: 'agent' }] });
    const b = await launch();
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${server.port}/`);
    const agent = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
    await new Promise((ok) => agent.on('open', ok));
    agent.send(JSON.stringify({ t: 'hello', role: 'agent', name: 'claude' }));
    await page.waitForFunction(() => /紅軍\s*Claude・指揮中/.test(document.querySelector('#topbar')?.textContent ?? ''), null, { timeout: 15_000 });
    agent.terminate();
    await server.close();
    await page.waitForSelector('#overlay.show [data-action=closeOverlay]', { timeout: 15_000 });
    const text = (await page.textContent('#overlay .card')) ?? '';
    expect(text).toContain('這一局已經停止');
    expect(text).toContain('我們來打一局 proxy-war');
    expect(text).not.toMatch(/主機|單機|房間/);
    await page.click('#overlay [data-action=closeOverlay]');
    expect(await page.textContent('#topbar')).not.toContain('正在想');
    expect((await page.textContent('#sidebanner')) ?? '').not.toContain('繼續');
    expect(await page.isHidden('#sidebanner .sb')).toBe(true);
    // Nothing left that looks usable but does nothing: no restart in the menu, no pause.
    expect(await page.$('#topbar [data-action=pause]')).toBeNull();
    await page.click('#topbar [data-action=gameMenu]');
    expect(await page.$('#overlay [data-action=restart]')).toBeNull();
    expect(await page.$('#overlay [data-action=newMap]')).toBeNull();
    // 匯出 explains instead of doing nothing.
    await page.click('#overlay [data-action=replay]');
    await page.waitForFunction(() => document.querySelector('#overlay .card')?.textContent?.includes('沒辦法匯出'), null, { timeout: 5000 });
    await ctx.close();
  });
});
