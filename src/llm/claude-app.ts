// Claude on the player's own claude.ai subscription: when the game runs as an
// artifact inside Claude (web, desktop or phone app), the page may ask Claude
// through the artifact runtime (`claude.use("sample")`). No API key, no
// network access from the page: the platform makes the request and counts it
// against the viewer's Claude usage. The first call asks the viewer to allow it.
//
// The runtime runs the tool loop itself: one sample() call per decision window,
// with our MCP tools offered as page functions. Claude calls them (several per
// round), we run them through the same Gateway as every other agent, and the
// turn ends when Claude stops calling tools and writes its plan.

import type { ToolSpec } from './providers';

export type ModelTier = 'quick' | 'default' | 'complex';

interface SampleTool {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
  execute(input: Record<string, unknown>, context: { signal: AbortSignal }): unknown;
}
interface SampleOptions {
  onText?: (u: { text: string; delta: string }) => void;
  signal?: AbortSignal;
  tools?: SampleTool[];
  modelTier?: ModelTier;
  cache?: false;
  /** Pictures for Claude to look at (the page must be allowed to send images). */
  images?: Blob[];
}
export interface SampleFn {
  (input: string, options?: SampleOptions): Promise<{ text: string; truncated: boolean; modelTierApplied?: ModelTier }>;
  limits(): Promise<{ maxPromptBytes: number; tools?: { maxCount: number }; images?: unknown }>;
}
/** What sample() rejects with (a plain object, not an Error). */
export interface SampleError {
  code: string;
  message: string;
  text?: string;
  reason?: string;
}

let found: Promise<SampleFn | null> | null = null;

/**
 * The sample function when the page runs inside a Claude viewer, else null.
 * Outside an artifact there is no `window.claude`; inside one, `use()` may take a few
 * seconds to answer (null where it never can).
 */
export function claudeApp(timeoutMs = 12_000): Promise<SampleFn | null> {
  if (found) return found;
  const rt = (globalThis as { claude?: { use?: (name: string) => Promise<unknown> } }).claude;
  if (typeof rt?.use !== 'function') return (found = Promise.resolve(null));
  found = Promise.race([
    rt.use('sample').then((s) => (typeof s === 'function' ? (s as SampleFn) : null)).catch(() => null),
    new Promise<null>((ok) => setTimeout(() => ok(null), timeoutMs)),
  ]);
  return found;
}

/** For tests. */
export function resetClaudeApp(): void {
  found = null;
}

export function isSampleError(e: unknown): e is SampleError {
  return !!e && typeof e === 'object' && typeof (e as SampleError).code === 'string' && !(e instanceof Error);
}

/** Failures that trying again cannot fix (permission, account or app version). */
export const NOT_RETRYABLE = new Set(['sampling_disabled', 'tools_unavailable']);

/** What to tell the player (and whether the match can go on) for a failed call. */
export function sampleErrorText(e: SampleError): string {
  switch (e.code) {
    case 'not_granted':
      return '你沒有允許這個遊戲使用 Claude。按「再試一次」，詢問視窗出現時按「允許」；如果沒有出現詢問視窗，關掉遊戲再重新打開一次。';
    case 'sampling_disabled':
      return '你的 Claude 帳號目前不能讓這個遊戲使用 Claude。按「改由電腦接手」把這一局打完，或之後改玩「開始遊戲」對電腦。';
    case 'rate_limited':
      return e.reason === 'usage_limit'
        ? '已經用到 Claude 訂閱的用量上限，遊戲先暫停。什麼時候恢復可以在 Claude 的「設定 → 使用量」看到；恢復後按「再試一次」，或按「改由電腦接手」把這一局打完。'
        : 'Claude 一下子被呼叫太多次（可能還開著另一個使用 Claude 的頁面）。等一分鐘再按「再試一次」。';
    case 'session_expired':
      return '登入已過期：重新登入 Claude（網頁版可以在另一個分頁登入，app 請重新打開），再回來按「再試一次」。';
    case 'tools_unavailable':
      return '這個版本的 Claude app 還不能讓 Claude 玩這個遊戲：請更新 app，或改用瀏覽器打開 claude.ai。';
    case 'prompt_too_large':
      return '這一輪要給 Claude 看的資料太多了。按「再試一次」。';
    case 'refused':
      return 'Claude 這一輪沒有回應遊戲。按「再試一次」。';
    case 'cancelled':
      return '已停止。';
    case 'upstream_error':
      return 'Claude 暫時沒有回應（服務或網路問題）。等一下再按「再試一次」。';
    default:
      return 'Claude 發生了沒預料到的問題。按「再試一次」；一直出現的話，用主選單的「回報問題」把狀況交給 AI 判斷。';
  }
}

/** Tool order when the runtime allows fewer tools than we have: orders first, looks last. */
const PRIORITY = ['attack_move', 'move', 'capture', 'produce', 'build', 'attack', 'stop', 'set_rally', 'report', 'use_skill', 'pick_hero', 'choose_talent', 'set_stance', 'get_situation', 'get_map'];

/** Our MCP tools as page functions for one turn (wait_for_event is ours to call: ending the answer ends the turn). */
export function pageTools(
  tools: ToolSpec[],
  max: number,
  run: (name: string, args: Record<string, unknown>, signal: AbortSignal) => Promise<string>,
): SampleTool[] {
  const rank = (n: string) => {
    const i = PRIORITY.indexOf(n);
    return i < 0 ? PRIORITY.length : i;
  };
  return tools
    .filter((t) => t.name !== 'wait_for_event' && t.name !== 'get_rules')
    .sort((a, b) => rank(a.name) - rank(b.name))
    .slice(0, max)
    .map((t) => ({
      name: t.name,
      description: (t.description ?? t.name).slice(0, 1000),
      ...(t.inputSchema && Object.keys((t.inputSchema.properties as object | undefined) ?? {}).length ? { inputSchema: compactSchema(t.inputSchema) } : {}),
      execute: (input: Record<string, unknown>, ctx: { signal: AbortSignal }) => run(t.name, input ?? {}, ctx.signal),
    }));
}

/** The runtime takes at most 4 KB of schema per tool: drop $schema and long descriptions if needed. */
export function compactSchema(s: Record<string, unknown>): Record<string, unknown> {
  const { $schema: _drop, ...rest } = s;
  let out = rest;
  if (JSON.stringify(out).length > 4000) {
    const trim = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(trim) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'description' && typeof x === 'string' ? x.slice(0, 80) : trim(x)])) : v;
    out = trim(out) as Record<string, unknown>;
  }
  return out;
}
