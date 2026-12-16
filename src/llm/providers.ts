// Talk to an LLM straight from the browser (or Node): the Anthropic Messages
// API, or any OpenAI-compatible chat endpoint (Ollama, LM Studio, vLLM,
// OpenAI, …). Tool calling only; no streaming. The key stays on this machine.

export type Provider = 'anthropic' | 'openai';
export interface LlmConfig {
  provider: Provider;
  /** Anthropic: https://api.anthropic.com · OpenAI-compatible: e.g. http://localhost:11434/v1 */
  baseUrl: string;
  model: string;
  apiKey: string;
  /** Output budget per reply. Thinking models spend much of it before the tool calls. */
  maxTokens?: number;
  /** Extra fields merged into the request body, e.g. {"reasoning_effort":"low"} or {"chat_template_kwargs":{"enable_thinking":false}}. */
  extra?: Record<string, unknown>;
  /** Per-request timeout (ms) and retries on network errors / 5xx / 429. */
  timeoutMs?: number;
  retries?: number;
}
export interface ToolSpec {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}
export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}
export type Msg =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string; calls: ToolCall[] }
  | { role: 'tool'; results: { id: string; name: string; text: string; error?: boolean }[] };
export interface Reply {
  text: string;
  /** Thinking the model returned separately or inside <think> tags (shown, never sent back). */
  thinking?: string;
  /** Why the reply ended, when the endpoint says (e.g. "length" = ran out of output tokens). */
  stop?: string;
  calls: ToolCall[];
  usage?: { input: number; output: number };
}

export const DEFAULTS: Record<Provider, { baseUrl: string; model: string }> = {
  anthropic: { baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-5-5' },
  openai: { baseUrl: 'http://localhost:11434/v1', model: '' },
};

export class LlmError extends Error {
  constructor(message: string, readonly hint?: string) {
    super(message);
  }
}

/** JSON Schema without keys that some endpoints reject. */
function cleanSchema(s: Record<string, unknown>): Record<string, unknown> {
  const { $schema: _a, ...rest } = s;
  return { type: 'object', properties: {}, ...rest };
}

async function post(cfg: LlmConfig, url: string, headers: Record<string, string>, body: unknown, signal?: AbortSignal): Promise<any> {
  const tries = 1 + Math.max(0, cfg.retries ?? 2);
  let last: Error = new LlmError('no attempt');
  for (let i = 0; i < tries; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1500 * i));
    const t = new AbortController();
    const timer = setTimeout(() => t.abort(), cfg.timeoutMs ?? 300_000);
    const onAbort = () => t.abort();
    signal?.addEventListener('abort', onAbort);
    let r: Response;
    try {
      r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: t.signal });
    } catch (e) {
      if (signal?.aborted) throw e;
      last = t.signal.aborted
        ? new LlmError(`等待 LLM 回應超過 ${Math.round((cfg.timeoutMs ?? 300_000) / 1000)} 秒`, '大型思考模型可以把逾時調長，或在額外參數裡降低思考強度。')
        : new LlmError(`連不上 ${url}`, '可能原因：網址錯誤、服務沒開、瀏覽器擋了跨網域請求（端點要回 Access-Control-Allow-Origin；本機 Ollama 設 OLLAMA_ORIGINS=*），或頁面在 claude.ai 的 artifact 裡（它禁止連外，請用下載的 HTML）。');
      continue;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
    const text = await r.text();
    if (!r.ok) {
      let msg = text.slice(0, 300);
      try { const j = JSON.parse(text); msg = j.error?.message ?? j.error ?? j.message ?? msg; } catch { /* keep text */ }
      last = new LlmError(`LLM 回應 ${r.status}：${typeof msg === 'string' ? msg : JSON.stringify(msg)}`, r.status === 401 || r.status === 403 ? '請檢查 API key。' : r.status === 404 ? '請檢查網址（OpenAI 相容端點通常以 /v1 結尾）與模型名稱。' : r.status === 429 ? '請求太頻繁或額度不足。' : r.status === 400 ? '端點不接受這個請求：可能不支援工具呼叫，或額外參數有誤。' : undefined);
      if (r.status === 429 || r.status >= 500) continue;
      throw last;
    }
    try { return JSON.parse(text); } catch { throw new LlmError('LLM 回應不是 JSON'); }
  }
  throw last;
}

/** Split <think>…</think> off a reply's text. */
export function splitThinking(s: string): { text: string; thinking: string } {
  let thinking = '';
  const text = s.replace(/<think>([\s\S]*?)(<\/think>|$)/g, (_, t: string) => { thinking += t.trim() + '\n'; return ''; }).trim();
  return { text, thinking: thinking.trim() };
}

/**
 * Some endpoints leave tool calls in the text (e.g. Qwen's <tool_call>{"name":…,"arguments":…}</tool_call>
 * when the server's tool parser is off). Recover them.
 */
export function toolCallsInText(s: string): { text: string; calls: ToolCall[] } {
  const calls: ToolCall[] = [];
  let n = 0;
  const text = s.replace(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g, (all, body: string) => {
    try {
      const j = JSON.parse(body);
      if (typeof j.name !== 'string') return all;
      const args = typeof j.arguments === 'string' ? JSON.parse(j.arguments || '{}') : (j.arguments ?? j.parameters ?? {});
      calls.push({ id: `text_${Date.now()}_${n++}`, name: j.name, args });
      return '';
    } catch {
      return all;
    }
  }).trim();
  return { text, calls };
}

export async function chat(cfg: LlmConfig, system: string, msgs: Msg[], tools: ToolSpec[], signal?: AbortSignal): Promise<Reply> {
  return cfg.provider === 'anthropic' ? anthropic(cfg, system, msgs, tools, signal) : openai(cfg, system, msgs, tools, signal);
}

async function anthropic(cfg: LlmConfig, system: string, msgs: Msg[], tools: ToolSpec[], signal?: AbortSignal): Promise<Reply> {
  const messages = msgs.map((m) => {
    if (m.role === 'user') return { role: 'user', content: m.text };
    if (m.role === 'assistant')
      return { role: 'assistant', content: [...(m.text ? [{ type: 'text', text: m.text }] : []), ...m.calls.map((c) => ({ type: 'tool_use', id: c.id, name: c.name, input: c.args }))] };
    return { role: 'user', content: m.results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: r.text, ...(r.error ? { is_error: true } : {}) })) };
  });
  const j = await post(
    cfg,
    `${cfg.baseUrl.replace(/\/$/, '')}/v1/messages`,
    { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    { model: cfg.model, max_tokens: cfg.maxTokens ?? 4096, system, messages, tools: tools.map((t) => ({ name: t.name, description: t.description ?? '', input_schema: cleanSchema(t.inputSchema) })), ...cfg.extra },
    signal,
  );
  const blocks: any[] = Array.isArray(j.content) ? j.content : [];
  return {
    text: blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim(),
    thinking: blocks.filter((b) => b.type === 'thinking').map((b) => b.thinking).join('\n').trim() || undefined,
    stop: j.stop_reason,
    calls: blocks.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, args: b.input ?? {} })),
    usage: j.usage ? { input: j.usage.input_tokens ?? 0, output: j.usage.output_tokens ?? 0 } : undefined,
  };
}

async function openai(cfg: LlmConfig, system: string, msgs: Msg[], tools: ToolSpec[], signal?: AbortSignal): Promise<Reply> {
  const messages: any[] = [{ role: 'system', content: system }];
  for (const m of msgs) {
    if (m.role === 'user') messages.push({ role: 'user', content: m.text });
    else if (m.role === 'assistant')
      messages.push({ role: 'assistant', content: m.text || null, ...(m.calls.length ? { tool_calls: m.calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })) } : {}) });
    else for (const r of m.results) messages.push({ role: 'tool', tool_call_id: r.id, content: r.text });
  }
  const j = await post(
    cfg,
    `${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`,
    cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {},
    { model: cfg.model, max_tokens: cfg.maxTokens ?? 8192, messages, tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description ?? '', parameters: cleanSchema(t.inputSchema) } })), ...cfg.extra },
    signal,
  );
  const choice = j.choices?.[0] ?? {};
  const msg = choice.message ?? {};
  let n = 0;
  const calls: ToolCall[] = (msg.tool_calls ?? []).map((c: any) => {
    let args: Record<string, unknown> = {};
    try { args = typeof c.function?.arguments === 'string' ? JSON.parse(c.function.arguments || '{}') : (c.function?.arguments ?? {}); } catch { args = { _unparsed: c.function?.arguments }; }
    return { id: c.id ?? `call_${Date.now()}_${n++}`, name: c.function?.name ?? '', args };
  });
  const raw = splitThinking(typeof msg.content === 'string' ? msg.content : '');
  const inText = calls.length ? { text: raw.text, calls: [] } : toolCallsInText(raw.text);
  const thinking = [msg.reasoning_content, msg.reasoning, raw.thinking].filter((x) => typeof x === 'string' && x.trim()).join('\n').trim();
  return {
    text: inText.text,
    thinking: thinking || undefined,
    stop: choice.finish_reason,
    calls: calls.length ? calls : inText.calls,
    usage: j.usage ? { input: j.usage.prompt_tokens ?? 0, output: j.usage.completion_tokens ?? 0 } : undefined,
  };
}
