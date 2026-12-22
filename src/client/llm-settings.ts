// What this browser remembers about AI opponents and teammates: the LLM provider settings
// (`pw-llm`) and the simple AI-match choices (`pw-ai-match`). Only reads and writes localStorage.
import type { LlmConfig, Provider } from '../llm/providers';

type LlmSaved = Partial<Record<Provider, { baseUrl: string; model: string; apiKey?: string; maxTokens?: number; timeoutSec?: number; extra?: string; blueModel?: string; thinking?: string; language?: string }>> & {
  last?: Provider;
  /** Strategies written for LLM matches, kept between visits. */
  doctrine?: { red?: string; blue?: string };
};
/** The last saved LLM settings as a config, if complete (the API key only if it was remembered). */
export function cfgFromSaved(): LlmConfig | null {
  const s = loadLlmSettings();
  const p = s.last;
  const c = p ? s[p] : undefined;
  if (!p || !c?.model || (p !== 'claude' && !c.baseUrl) || (p === 'anthropic' && !c.apiKey)) return null;
  let extra: Record<string, unknown> | undefined;
  try { extra = c.extra ? (JSON.parse(c.extra) as Record<string, unknown>) : undefined; } catch { extra = undefined; }
  return {
    provider: p, baseUrl: c.baseUrl, model: c.model, apiKey: c.apiKey ?? '', maxTokens: c.maxTokens, timeoutMs: (c.timeoutSec ?? 300) * 1000,
    retries: 2, extra, thinking: (c.thinking || undefined) as LlmConfig['thinking'], language: c.language ?? '繁體中文',
  };
}

/** Everything saved about LLM providers in this browser (`pw-llm`); empty when there is none or no storage. */
export function loadLlmSettings(): LlmSaved {
  try { return JSON.parse(localStorage.getItem('pw-llm') ?? '{}') as LlmSaved; } catch { return {}; }
}
/** Remember one provider's settings as the last used; the API key only when the player asked to. */
export function saveLlmSettings(p: Provider, c: LlmConfig, rememberKey: boolean, more: { extra: string; blueModel: string; doctrine?: { red: string; blue: string } }): void {
  try {
    const s = loadLlmSettings();
    s[p] = { baseUrl: c.baseUrl, model: c.model, maxTokens: c.maxTokens, timeoutSec: Math.round((c.timeoutMs ?? 300_000) / 1000), extra: more.extra, blueModel: more.blueModel, thinking: c.thinking, language: c.language ?? '', ...(rememberKey && c.apiKey ? { apiKey: c.apiKey } : {}) };
    s.last = p;
    if (more.doctrine) s.doctrine = more.doctrine;
    localStorage.setItem('pw-llm', JSON.stringify(s));
  } catch { /* no storage */ }
}

/** The simple AI-match choices (tiers, blue's controller) remembered in this browser. */
export function loadAiChoices(): { tier: { red: string; blue: string }; blue: 'claude' | 'bot' } {
  const ok = (t: unknown) => (typeof t === 'string' && ['quick', 'default', 'complex'].includes(t) ? t : 'default');
  try {
    const v = JSON.parse(localStorage.getItem('pw-ai-match') ?? '{}') as { tier?: { red?: unknown; blue?: unknown }; blue?: unknown };
    return { tier: { red: ok(v.tier?.red), blue: ok(v.tier?.blue) }, blue: v.blue === 'bot' ? 'bot' : 'claude' };
  } catch {
    return { tier: { red: 'default', blue: 'default' }, blue: 'claude' };
  }
}
