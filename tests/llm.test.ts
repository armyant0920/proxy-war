import { afterEach, describe, expect, it, vi } from 'vitest';
import { Commander } from '../src/llm/commander';
import { chat, splitThinking, toolCallsInText, type LlmConfig, type Msg } from '../src/llm/providers';
import { memoryConnector } from '../src/net/channel';
import { Room } from '../src/server/room';
import type { ServerMessage } from '../src/gateway/protocol';

type Call = { url: string; headers: Record<string, string>; body: any };
function fakeFetch(reply: (body: any, n: number) => unknown) {
  const calls: Call[] = [];
  const f = vi.fn(async (url: string, init: { headers: Record<string, string>; body: string }) => {
    const body = JSON.parse(init.body);
    calls.push({ url, headers: init.headers, body });
    return new Response(JSON.stringify(reply(body, calls.length - 1)), { status: 200, headers: { 'content-type': 'application/json' } });
  });
  vi.stubGlobal('fetch', f);
  return calls;
}
afterEach(() => vi.unstubAllGlobals());

const tools = [{ name: 'capture', description: 'go', inputSchema: { $schema: 'x', type: 'object', properties: { point: { type: 'string' } } } }];
const history: Msg[] = [
  { role: 'user', text: 'hi' },
  { role: 'assistant', text: 'ok', calls: [{ id: 't1', name: 'capture', args: { point: 'A' } }] },
  { role: 'tool', results: [{ id: 't1', name: 'capture', text: 'ok' }] },
];

describe('LLM providers', () => {
  it('Anthropic: browser headers, tool_use/tool_result pairing, $schema stripped; parses text and tool calls', async () => {
    const calls = fakeFetch(() => ({ content: [{ type: 'text', text: 'plan' }, { type: 'tool_use', id: 'u2', name: 'capture', input: { point: 'B' } }], usage: { input_tokens: 10, output_tokens: 3 } }));
    const cfg: LlmConfig = { provider: 'anthropic', baseUrl: 'https://api.anthropic.com/', model: 'm', apiKey: 'k' };
    const r = await chat(cfg, 'sys', history, tools);
    const c = calls[0]!;
    expect(c.url).toBe('https://api.anthropic.com/v1/messages');
    expect(c.headers['x-api-key']).toBe('k');
    expect(c.headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(c.body.system).toEqual([{ type: 'text', text: 'sys', cache_control: { type: 'ephemeral' } }]);
    expect(c.body.messages[1].content[1]).toEqual({ type: 'tool_use', id: 't1', name: 'capture', input: { point: 'A' } });
    expect(c.body.messages[2]).toEqual({ role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }] });
    expect(c.body.tools[0].input_schema.$schema).toBeUndefined();
    expect(r).toEqual({ text: 'plan', calls: [{ id: 'u2', name: 'capture', args: { point: 'B' } }], usage: { input: 10, output: 3 } });
  });

  it('OpenAI-compatible: system first, tool_calls with JSON arguments, tool role results; bearer only with a key', async () => {
    const calls = fakeFetch(() => ({ choices: [{ message: { content: null, tool_calls: [{ id: 'x', type: 'function', function: { name: 'capture', arguments: '{"point":"C"}' } }] } }] }));
    const cfg: LlmConfig = { provider: 'openai', baseUrl: 'http://localhost:11434/v1', model: 'qwen', apiKey: '' };
    const r = await chat(cfg, 'sys', history, tools);
    const c = calls[0]!;
    expect(c.url).toBe('http://localhost:11434/v1/chat/completions');
    expect(c.headers.authorization).toBeUndefined();
    expect(c.body.messages[0]).toEqual({ role: 'system', content: 'sys' });
    expect(c.body.messages[2].tool_calls[0].function).toEqual({ name: 'capture', arguments: '{"point":"A"}' });
    expect(c.body.messages[3]).toEqual({ role: 'tool', tool_call_id: 't1', content: 'ok' });
    expect(r.calls).toEqual([{ id: 'x', name: 'capture', args: { point: 'C' } }]);
  });

  it('Qwen-style replies: thinking split off, tool calls recovered from the text, extra params and max tokens sent', async () => {
    expect(splitThinking('<think>hmm</think>Go.')).toEqual({ text: 'Go.', thinking: 'hmm' });
    expect(toolCallsInText('x<tool_call>{"name":"capture","arguments":{"point":"A"}}</tool_call>').calls[0]).toMatchObject({ name: 'capture', args: { point: 'A' } });
    expect(toolCallsInText('<tool_call>not json</tool_call>').calls).toEqual([]);
    const calls = fakeFetch(() => ({ choices: [{ finish_reason: 'stop', message: { content: '<think>plan it</think>Taking B.<tool_call>{"name":"capture","arguments":"{\\"point\\":\\"B\\"}"}</tool_call>' } }] }));
    const cfg: LlmConfig = { provider: 'openai', baseUrl: 'http://x/v1', model: 'qwen', apiKey: 'k', maxTokens: 16000, extra: { chat_template_kwargs: { enable_thinking: false } } };
    const r = await chat(cfg, 's', [{ role: 'user', text: 'go' }], tools);
    expect(calls[0]!.body.max_tokens).toBe(16000);
    expect(calls[0]!.body.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(calls[0]!.headers.authorization).toBe('Bearer k');
    expect(r.text).toBe('Taking B.');
    expect(r.thinking).toBe('plan it');
    expect(r.calls).toMatchObject([{ name: 'capture', args: { point: 'B' } }]);
  });

  it('thinking switch maps to endpoint parameters; extra wins; cached input tokens are reported', async () => {
    const calls = fakeFetch(() => ({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 7000, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 6500 } } }));
    const base: LlmConfig = { provider: 'openai', baseUrl: 'http://x/v1', model: 'qwen', apiKey: '' };
    const r = await chat({ ...base, thinking: 'off' }, 's', [{ role: 'user', text: 'go' }], tools);
    expect(calls[0]!.body.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(calls[0]!.body.reasoning_effort).toBeUndefined();
    expect(r.usage).toEqual({ input: 7000, output: 10, cached: 6500 });
    await chat({ ...base, thinking: 'low' }, 's', [{ role: 'user', text: 'go' }], tools);
    expect(calls[1]!.body.reasoning_effort).toBe('low');
    await chat({ ...base }, 's', [{ role: 'user', text: 'go' }], tools);
    expect('reasoning_effort' in calls[2]!.body || 'chat_template_kwargs' in calls[2]!.body).toBe(false);
    await chat({ ...base, thinking: 'off', extra: { chat_template_kwargs: { enable_thinking: true } } }, 's', [{ role: 'user', text: 'go' }], tools);
    expect(calls[3]!.body.chat_template_kwargs).toEqual({ enable_thinking: true });
  });

  it('retries server errors, then gives up with the last error', async () => {
    let n = 0;
    vi.stubGlobal('fetch', vi.fn(async () => { n++; return new Response('busy', { status: 503 }); }));
    await expect(chat({ provider: 'openai', baseUrl: 'http://x/v1', model: 'm', apiKey: '', retries: 1 }, 's', [], [])).rejects.toThrow('503');
    expect(n).toBe(2);
  });

  it('reports HTTP errors with a hint', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":{"message":"bad key"}}', { status: 401 })));
    await expect(chat({ provider: 'anthropic', baseUrl: 'https://a', model: 'm', apiKey: 'k' }, 's', [], [])).rejects.toMatchObject({ message: expect.stringContaining('bad key'), hint: expect.stringContaining('API key') });
  });

  it('says an out-of-credit API account is billed apart from a subscription (not "tools unsupported")', async () => {
    const body = '{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status: 400 })));
    await expect(chat({ provider: 'anthropic', baseUrl: 'https://a', model: 'm', apiKey: 'k' }, 's', [], [])).rejects.toMatchObject({ hint: expect.stringContaining('沒有餘額') });
  });
});

describe('browser LLM commander (in-page room)', () => {
  it('plays decision windows through the MCP tools and the gateway', async () => {
    // Fake LLM: on a new window, capture with everything and report; after tool results, end the turn.
    const calls0 = fakeFetch((body, n) => {
      const last = body.messages[body.messages.length - 1];
      const calls = last.role === 'tool'
        ? [{ id: `w${n}`, type: 'function', function: { name: 'wait_for_event', arguments: '{}' } }]
        : [
            { id: `c${n}`, type: 'function', function: { name: 'capture', arguments: JSON.stringify({ units: ['all'], point: 'A' }) } },
            { id: `r${n}`, type: 'function', function: { name: 'report', arguments: JSON.stringify({ summary: `turn ${n}` }) } },
          ];
      return { choices: [{ message: { content: `step ${n}`, tool_calls: calls } }], usage: { prompt_tokens: 5, completion_tokens: 1 } };
    });
    const room = new Room({ seats: [{ kind: 'bot', style: 'balanced' }, { kind: 'agent' }], seed: 9, tickMs: 0, window: 5, windowTimeoutMs: 60_000 });
    const cmd = new Commander({ provider: 'openai', baseUrl: 'http://fake/v1', model: 'fake', apiKey: '', language: '繁體中文' }, memoryConnector(room), 1, () => {});
    void cmd.run();
    const t0 = Date.now();
    while (cmd.turns < 4 && Date.now() - t0 < 20_000 && cmd.status !== 'error') await new Promise((r) => setTimeout(r, 20));
    const status = cmd.status;
    cmd.stop();
    room.stop();
    expect(status).not.toBe('error');
    expect(cmd.turns).toBeGreaterThanOrEqual(4);
    expect(room.state.tick).toBeGreaterThanOrEqual((cmd.turns - 1) * 5 * 20 - 20); // windows of 5 s went by (turn 1 starts at 0:00)
    // Orders went through the gateway into the game: red units were told to capture.
    const applied = room.exportReplay().commands.filter(([, p, c]) => p === 1 && c.type === 'capture');
    expect(applied.length).toBeGreaterThanOrEqual(3);
    expect(cmd.log.some((e) => e.kind === 'tool' && !!e.raw?.startsWith('capture') && e.text.includes('去占領'))).toBe(true);
    // The chosen language is asked for in the system prompt; each turn starts with a marked line in the log.
    expect(calls0[0]!.body.messages[0].content).toMatch(/reports in 繁體中文/);
    expect(cmd.log.filter((e) => e.kind === 'turn').map((e) => e.text).slice(0, 2)).toEqual([expect.stringMatching(/^第 1 輪・0:00$/), expect.stringMatching(/^第 2 輪・0:05$/)]);
  }, 30_000);
});

describe('spectators', () => {
  it('watch from a side, get observations, cannot command, take no seat', async () => {
    const room = new Room({ seats: [{ kind: 'human' }, { kind: 'bot', style: 'balanced' }], seed: 2, tickMs: 0 });
    const got: ServerMessage[] = [];
    const ch = memoryConnector(room)({ open: () => {}, close: () => {}, error: () => {}, message: (m) => got.push(m) });
    ch.send({ t: 'hello', role: 'spectator', seat: 1 });
    await new Promise((r) => setTimeout(r, 20));
    const w = got.find((m) => m.t === 'welcome');
    expect(w && w.t === 'welcome' && w.spectator && w.seat).toBe(1);
    expect(got.some((m) => m.t === 'obs')).toBe(true);
    expect(room.waitingFor()).toEqual([0]); // the human seat is still free
    ch.send({ t: 'cmd', id: 1, command: { type: 'stop', unitIds: [] } });
    await new Promise((r) => setTimeout(r, 20));
    expect(got.some((m) => m.t === 'error' && m.reason === 'NOT_ALLOWED')).toBe(true);
    ch.close();
    room.stop();
  });
});

describe('model names', () => {
  it('lists models and explains an unknown model name', async () => {
    const { listModels, chat, LlmError } = await import('../src/llm/providers');
    const orig = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      if (String(url).endsWith('/models')) return new Response(JSON.stringify({ data: [{ id: 'qwen3.6-35b-a3b' }, { id: 'qwen3.5-122b' }] }));
      return new Response(JSON.stringify({ error: { message: 'Invalid model name passed in model=chpt-qwen3.5-122b. Call `/v1/models` to view available models for your key.' } }), { status: 400 });
    }) as typeof fetch;
    try {
      const cfg = { provider: 'openai' as const, baseUrl: 'http://x/v1/', model: 'chpt-qwen3.5-122b', apiKey: 'k', retries: 0 };
      expect(await listModels(cfg)).toEqual(['qwen3.5-122b', 'qwen3.6-35b-a3b']);
      const err = await chat(cfg, 's', [{ role: 'user', text: 'hi' }], []).catch((e) => e);
      expect(err).toBeInstanceOf(LlmError);
      expect(err.kind).toBe('model');
      expect(err.hint).toContain('模型 id');
    } finally {
      globalThis.fetch = orig;
    }
  });
});
