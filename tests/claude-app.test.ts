import { afterEach, describe, expect, it, vi } from 'vitest';
import { claudeApp, compactSchema, pageTools, resetClaudeApp } from '../src/llm/claude-app';
import { Commander } from '../src/llm/commander';
import { memoryConnector } from '../src/net/channel';
import { Room } from '../src/server/room';

type Tool = { name: string; description: string; inputSchema?: Record<string, unknown>; execute(i: Record<string, unknown>, c: { signal: AbortSignal }): unknown };

/** A stand-in for the artifact runtime's sample(): runs a scripted tool round, then answers. */
function fakeRuntime(script: (input: string, tools: Tool[], n: number) => Promise<string>, maxTools = 20) {
  const calls: { input: string; opts: Record<string, unknown> }[] = [];
  const sample = Object.assign(
    async (input: string, opts: { tools?: Tool[] } & Record<string, unknown>) => {
      calls.push({ input, opts });
      const text = await script(input, opts.tools ?? [], calls.length - 1);
      return { text, truncated: false, modelTierApplied: 'default' };
    },
    { limits: async () => ({ maxPromptBytes: 262144, tools: { maxCount: maxTools } }) },
  );
  vi.stubGlobal('claude', { use: async (name: string) => (name === 'sample' ? sample : null) });
  resetClaudeApp();
  return calls;
}
afterEach(() => {
  vi.unstubAllGlobals();
  resetClaudeApp();
});

const run = (tools: Tool[], name: string, args: Record<string, unknown>) => tools.find((t) => t.name === name)!.execute(args, { signal: new AbortController().signal });

describe('Claude on the subscription (artifact runtime)', () => {
  it('is absent outside a Claude viewer', async () => {
    resetClaudeApp();
    expect(await claudeApp()).toBeNull();
  });

  it('plays decision windows: one call per turn, orders through the gateway, the turn ends when Claude answers', async () => {
    const calls = fakeRuntime(async (_input, tools, n) => {
      await run(tools, 'capture', { units: ['all'], point: 'A' });
      await run(tools, 'report', { summary: `turn ${n}` });
      return `plan ${n}`;
    });
    const room = new Room({ seats: [{ kind: 'bot', style: 'balanced' }, { kind: 'agent' }], seed: 9, tickMs: 0, window: 5, windowTimeoutMs: 60_000 });
    const cmd = new Commander({ provider: 'claude', baseUrl: '', model: 'quick', apiKey: '', language: '繁體中文' }, memoryConnector(room), 1, () => {});
    void cmd.run();
    const t0 = Date.now();
    while (cmd.turns < 4 && Date.now() - t0 < 20_000 && cmd.status !== 'error') await new Promise((r) => setTimeout(r, 20));
    const status = cmd.status;
    cmd.stop();
    room.stop();
    expect(status, cmd.log.map((e) => e.text).join('\n')).not.toBe('error');
    expect(cmd.turns).toBeGreaterThanOrEqual(4);
    expect(cmd.subscription).toBe(true);
    // One runtime call per turn, with the chosen tier, the rules and this turn's situation; no wait_for_event offered.
    expect(calls.length).toBeGreaterThanOrEqual(3);
    expect(calls[0]!.opts.modelTier).toBe('quick');
    expect(calls[0]!.input).toMatch(/# Rules/);
    expect(calls[0]!.input).toMatch(/reports in 繁體中文/);
    expect(calls[1]!.input).toMatch(/New decision window/);
    expect(calls[1]!.input).toMatch(/turn 0/); // its own report comes back next turn
    const offered = (calls[0]!.opts.tools as Tool[]).map((t) => t.name);
    expect(offered).toContain('capture');
    expect(offered).not.toContain('wait_for_event');
    expect(offered).not.toContain('create_detachment');
    // Orders reached the game, and the game moved on window by window.
    const applied = room.exportReplay().commands.filter(([, p, c]) => p === 1 && c.type === 'capture');
    expect(applied.length).toBeGreaterThanOrEqual(3);
    expect(room.state.tick).toBeGreaterThanOrEqual((cmd.turns - 1) * 5 * 20 - 20);
    expect(cmd.log.some((e) => e.kind === 'say' && e.text === 'plan 0')).toBe(true);
  }, 30_000);

  it('real time: the game does not pause; turns come about every `every` game seconds', async () => {
    fakeRuntime(async () => 'plan');
    const room = new Room({ seats: [{ kind: 'bot', style: 'balanced' }, { kind: 'agent' }], seed: 5, tickMs: 5 });
    const cmd = new Commander({ provider: 'claude', baseUrl: '', model: 'default', apiKey: '' }, memoryConnector(room, 'x'), 1, () => {}, { every: 12 });
    void cmd.run();
    const t0 = Date.now();
    const starts: number[] = [];
    let last = 0;
    while (cmd.turns < 3 && Date.now() - t0 < 20_000 && cmd.status !== 'error') {
      if (cmd.turns !== last) {
        last = cmd.turns;
        starts.push(room.state.tick);
      }
      await new Promise((r) => setTimeout(r, 5));
    }
    cmd.stop();
    room.stop();
    expect(cmd.status).not.toBe('error');
    expect(cmd.turns).toBeGreaterThanOrEqual(3);
    // No decision windows; quiet early game, so each wait runs its full 12 s (240 ticks), never the default 10 s.
    expect(room.summary().window).toBe(0);
    expect(starts.length).toBeGreaterThanOrEqual(2);
    expect(starts[1]! - starts[0]!).toBeGreaterThanOrEqual(12 * 20 - 20);
  }, 30_000);

  it('real time on the subscription: a busy battle does not shorten the pace, a message from the player does', async () => {
    fakeRuntime(async () => 'plan');
    // Rush bot against an idle side: contact and losses (major events) come early and often.
    const room = new Room({ seats: [{ kind: 'bot', style: 'rush' }, { kind: 'agent' }], seed: 9, tickMs: 2 });
    const cmd = new Commander({ provider: 'claude', baseUrl: '', model: 'default', apiKey: '' }, memoryConnector(room, 'x'), 1, () => {}, { every: 20 });
    void cmd.run();
    const t0 = Date.now();
    const starts: number[] = [];
    let last = 0;
    let told = false;
    while (cmd.turns < 4 && Date.now() - t0 < 25_000 && cmd.status !== 'error' && !room.state.over) {
      if (cmd.turns !== last) {
        last = cmd.turns;
        starts.push(room.state.tick);
        if (cmd.turns === 3 && !told) {
          told = true;
          await new Promise((r) => setTimeout(r, 30));
          cmd.tell('先守家');
        }
      }
      await new Promise((r) => setTimeout(r, 2));
    }
    cmd.stop();
    room.stop();
    expect(starts.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < 3; i++) expect(starts[i]! - starts[i - 1]!).toBeGreaterThanOrEqual(20 * 20 - 20);
    if (starts.length >= 4) expect(starts[3]! - starts[2]!).toBeLessThan(20 * 20 - 20);
  }, 40_000);

  it('a refused tool call goes back to Claude as an error and the turn goes on', async () => {
    let seen = '';
    fakeRuntime(async (_i, tools) => {
      try {
        await run(tools, 'attack', { units: ['all'], target: 99999 });
      } catch (e) {
        seen = (e as Error).message;
      }
      return 'ok';
    });
    const room = new Room({ seats: [{ kind: 'bot', style: 'balanced' }, { kind: 'agent' }], seed: 3, tickMs: 0, window: 5 });
    const cmd = new Commander({ provider: 'claude', baseUrl: '', model: 'default', apiKey: '' }, memoryConnector(room), 1, () => {});
    void cmd.run();
    const t0 = Date.now();
    while (!seen && Date.now() - t0 < 10_000) await new Promise((r) => setTimeout(r, 20));
    cmd.stop();
    room.stop();
    expect(seen.length).toBeGreaterThan(0);
  });

  it('stops with a clear message on a runtime error (never retried)', async () => {
    let n = 0;
    vi.stubGlobal('claude', {
      use: async () =>
        Object.assign(
          async () => {
            n++;
            throw { code: 'rate_limited', message: 'x', reason: 'usage_limit' };
          },
          { limits: async () => ({ maxPromptBytes: 1, tools: { maxCount: 20 } }) },
        ),
    });
    resetClaudeApp();
    const room = new Room({ seats: [{ kind: 'bot', style: 'balanced' }, { kind: 'agent' }], seed: 4, tickMs: 0, window: 5 });
    const cmd = new Commander({ provider: 'claude', baseUrl: '', model: 'default', apiKey: '' }, memoryConnector(room), 1, () => {});
    await cmd.run();
    room.stop();
    expect(cmd.status).toBe('error');
    expect(n).toBe(1);
    expect(cmd.log.some((e) => e.kind === 'error' && /用量上限/.test(e.text))).toBe(true);
  });

  it('offers orders first when the runtime allows fewer tools, and keeps schemas within its limits', () => {
    const specs = ['get_map', 'report', 'move', 'produce', 'wait_for_event', 'attack_move', 'get_rules'].map((name) => ({ name, description: 'x'.repeat(2000), inputSchema: { type: 'object', properties: { a: { type: 'string' } } } }));
    const t = pageTools(specs, 3, async () => '');
    expect(t.map((x) => x.name)).toEqual(['attack_move', 'move', 'produce']);
    expect(t[0]!.description.length).toBeLessThanOrEqual(1000);
    const big = { $schema: 'x', type: 'object', properties: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`p${i}`, { type: 'string', description: 'd'.repeat(300) }])) };
    const c = compactSchema(big);
    expect('$schema' in c).toBe(false);
    expect(JSON.stringify(c).length).toBeLessThanOrEqual(4000);
  });
});
