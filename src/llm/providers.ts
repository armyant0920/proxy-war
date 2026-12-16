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
  maxTokens?: number;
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

async function post(url: string, headers: Record<string, string>, body: unknown, signal?: AbortSignal): Promise<any> {
  let r: Response;
  try {
    r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new LlmError(`連不上 ${url}`, '可能原因：網址錯誤、服務沒開、瀏覽器擋了跨網域請求（本機 LLM 要允許跨網域，例如 Ollama 設定 OLLAMA_ORIGINS=*），或頁面在 claude.ai 的 artifact 裡（它禁止連外）。請下載單檔 HTML 在電腦上打開。');
  }
  const text = await r.text();
  if (!r.ok) {
    let msg = text.slice(0, 300);
    try { const j = JSON.parse(text); msg = j.error?.message ?? j.error ?? j.message ?? msg; } catch { /* keep text */ }
    throw new LlmError(`LLM 回應 ${r.status}：${msg}`, r.status === 401 || r.status === 403 ? '請檢查 API key。' : r.status === 404 ? '請檢查網址與模型名稱。' : r.status === 429 ? '請求太頻繁或額度不足，稍後再試。' : undefined);
  }
  try { return JSON.parse(text); } catch { throw new LlmError('LLM 回應不是 JSON'); }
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
    `${cfg.baseUrl.replace(/\/$/, '')}/v1/messages`,
    { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    { model: cfg.model, max_tokens: cfg.maxTokens ?? 2048, system, messages, tools: tools.map((t) => ({ name: t.name, description: t.description ?? '', input_schema: cleanSchema(t.inputSchema) })) },
    signal,
  );
  const blocks: any[] = Array.isArray(j.content) ? j.content : [];
  return {
    text: blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim(),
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
    `${cfg.baseUrl.replace(/\/$/, '')}/chat/completions`,
    cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {},
    { model: cfg.model, max_tokens: cfg.maxTokens ?? 2048, messages, tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description ?? '', parameters: cleanSchema(t.inputSchema) } })) },
    signal,
  );
  const msg = j.choices?.[0]?.message ?? {};
  let n = 0;
  const calls: ToolCall[] = (msg.tool_calls ?? []).map((c: any) => {
    let args: Record<string, unknown> = {};
    try { args = typeof c.function?.arguments === 'string' ? JSON.parse(c.function.arguments || '{}') : (c.function?.arguments ?? {}); } catch { args = { _unparsed: c.function?.arguments }; }
    return { id: c.id ?? `call_${Date.now()}_${n++}`, name: c.function?.name ?? '', args };
  });
  return {
    text: typeof msg.content === 'string' ? msg.content.trim() : '',
    calls,
    usage: j.usage ? { input: j.usage.prompt_tokens ?? 0, output: j.usage.completion_tokens ?? 0 } : undefined,
  };
}
