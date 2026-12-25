import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { refusalText, toolText } from './plain';
import { reasonText } from '../client/text';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ARMY_INSTRUCTIONS, createMcpServer, GameLink, INSTRUCTIONS } from '../mcp/bridge';
import { fmtTime } from '../mcp/situation';
import { TICK_RATE } from '../sim/index';
import type { Connector } from '../net/channel';
import { claudeApp, isSampleError, NOT_RETRYABLE, pageTools, sampleErrorText, type ModelTier } from './claude-app';
import { chat, listModels, LlmError, type LlmConfig, type Msg, type ToolSpec } from './providers';

// An LLM commander that runs anywhere JavaScript runs (here: the browser).
// It uses exactly the MCP tools Claude Desktop would get, through an
// in-memory MCP client, so the same Gateway budgets and decision windows apply.

export interface LogEntry {
  at: number;
  kind: 'say' | 'think' | 'tool' | 'result' | 'error' | 'info' | 'turn' | 'human';
  /** What the player reads. */
  text: string;
  /** The exact call or error behind it, for the problem report. */
  raw?: string;
}
export type CommanderStatus = 'starting' | 'thinking' | 'acting' | 'waiting' | 'over' | 'stopped' | 'error';

/** Tool calls in one decision window before we end the turn for the model. */
const MAX_CALLS_PER_TURN = 16;
/** An order the game did not accept (the tool still answers normally). */
const REFUSED = /→ (refused|.*budget)/i;
/** Tools the browser commander leaves out: one LLM commands the whole side. */
const SKIP = new Set(['create_detachment', 'assign_units', 'update_detachment', 'disband_detachment', 'diagnose']);

const WINDOW_NOTE = `You play with decision windows: the game pauses while you think. Each turn: read the situation, give a few orders (group orders are cheap, single-unit micromanagement is not), then call wait_for_event to end your turn. Keep turns short — at most a handful of tool calls.`;
const REALTIME_NOTE = `The game runs in real time and does not wait for you: while you think, the battle goes on. Between your orders units fight on their own with the built-in tactics (focus fire, wounded fall back to heal, guards hold their posts) and their stance. You are the strategist, consulted every so often: decide where to expand, what to guard, when and where to attack, what to build — orders that stay good for the next while. Each turn: read the situation, give a few orders (group orders are cheap, single-unit micromanagement is not), then call wait_for_event — it returns when something important happens. Keep turns short.`;
/** Claude on the subscription: the runtime runs the tool loop, so the turn ends when Claude stops calling tools. */
const APP_NOTE = `How turns work here: you are the strategist, consulted every so often while units fight on their own with the built-in tactics; give orders that stay good until your next turn (where to expand, what to guard, when and where to attack, what to build). Each turn you get the current situation; give your orders with the tools (independent orders can go in one round — they run at the same time), then end your answer with your plan for this turn in one or two sentences. Ending your answer ends your turn; you do not have wait_for_event — the game calls it for you. Keep turns short: a handful of tool calls.`;
const SUB_NOTE = `You command one detachment for a human player, who plays the rest of the side at the same time (their hero and other units are not yours). Your mission — the human's guideline for this detachment — is in the situation report; they may change it or send you messages during the game. Follow them; if something makes that impossible, say why in a report.`;

/** Hero versus: who drives the hero of the side this commander runs, and what that means for it. */
const HERO_NOTE = {
  human: `Your human player drives the hero by hand and is in the fight: they see the battle around the hero, you see the whole side. They may send you messages during the game (for example a place to bring the army): treat them as orders and act on them in the same turn; if something makes that impossible, say why in a report.`,
  pilot: `A separate pilot drives the hero: it goes where your army marches, takes free points near it by itself, and walks home when badly hurt. You do not coordinate with it by messages; send the army where you want the fight to be and the hero comes along.`,
};

export const TIER_NAMES: Record<ModelTier, string> = { quick: '快速', default: '均衡', complex: '最強' };

export interface CommanderOptions {
  /** Join as the sub-agent of this detachment (delegated by the human). */
  detachment?: number;
  /** Strategy written before the match by the human; goes into the system prompt. */
  doctrine?: string;
  /**
   * Real time: let at least about this many game seconds pass between turns (wait_for_event's
   * max_seconds, at most 30; important events still end the wait early). The AI updates the
   * strategy periodically while built-in tactics fight. Ignored in decision-window mode.
   */
  every?: number;
  /**
   * Hero versus: command the side's base and army only; its hero is driven by the person on
   * that seat ("human": this commander joins beside them) or by a pilot ("pilot").
   */
  army?: 'human' | 'pilot';
}

export class Commander {
  status: CommanderStatus = 'starting';
  log: LogEntry[] = [];
  tokens = { input: 0, output: 0, cached: 0, cacheReported: false };
  turns = 0;
  /** Why it stopped, in the player's words (status 'error'). */
  lastError = '';
  /** Whether 再試一次 can help (not for a missing permission or an app that cannot run tools). */
  retryable = true;
  private abort = new AbortController();
  private client: Client | null = null;
  private link: GameLink;
  private reports: string[] = [];
  /** Messages from the human this match (kept for the next turns: a fresh turn would forget them). */
  private told: string[] = [];
  private silentTurns = 0;

  constructor(
    private cfg: LlmConfig,
    connector: Connector,
    seat: number,
    private onUpdate: () => void,
    private opts: CommanderOptions = {},
  ) {
    this.link = new GameLink(connector, seat, `llm:${cfg.model || cfg.provider}`, opts.detachment, opts.army ? 'army' : undefined);
  }

  /** The player rewrote this detachment's guideline (the mission in the game state); point it out at once. */
  missionChanged(text: string): void {
    if (this.stopped) return;
    this.note('human', `準則已更新：${text || '（空白）'}`);
    this.link.notify(`your human commander changed your mission to: "${text.slice(0, 600)}"`);
  }

  /**
   * Say something to the LLM during the game: it sees it at once (real time) or in its next
   * window. `meaning`: what the LLM is told when the player did not type it (a button or a mark
   * on the map: the panel shows `text`, the LLM gets the exact place).
   */
  tell(text: string, meaning?: string): void {
    const t = text.trim();
    if (!t || this.stopped) return;
    const m = meaning?.trim() || t;
    this.told.push(m);
    this.note('human', `你：${t}`);
    this.link.notify(`message from your human commander: "${m.slice(0, 600)}"`);
  }

  get seat(): number {
    return this.link.wantSeat ?? -1;
  }
  get model(): string {
    return this.cfg.provider === 'claude' ? `Claude（${TIER_NAMES[this.cfg.model as ModelTier] ?? this.cfg.model}）` : this.cfg.model;
  }
  /** Usage is the player's Claude subscription (no token counts to show). */
  get subscription(): boolean {
    return this.cfg.provider === 'claude';
  }

  /** After an error (usage limit, a network hiccup…): play on from the current situation. */
  retry(): void {
    if (this.status !== 'error' || this.link.over) return;
    this.lastError = '';
    this.retryable = true;
    this.abort = new AbortController();
    this.set('starting');
    this.note('info', '再試一次');
    void this.run();
  }

  stop(): void {
    if (this.status === 'stopped') return;
    this.status = 'stopped';
    this.abort.abort();
    this.link.close();
    this.onUpdate();
  }

  private get stopped(): boolean {
    return this.status === 'stopped';
  }

  private note(kind: LogEntry['kind'], text: string, raw?: string): void {
    this.log.push({ at: Date.now(), kind, text, ...(raw !== undefined ? { raw } : {}) });
    if (this.log.length > 400) this.log.splice(0, this.log.length - 400);
    this.onUpdate();
  }
  private set(s: CommanderStatus): void {
    if (this.status === 'stopped') return;
    this.status = s;
    this.onUpdate();
  }

  /**
   * One MCP tool call. wait_for_event can take as long as the game takes to reach the next
   * window (a paused game, a throttled background tab), so it gets no 60-second limit; other
   * failures go back to the model as a tool error instead of ending the commander.
   */
  /**
   * Between turns on the Claude subscription: let the chosen pace pass (every N game seconds) so a
   * busy battle does not turn every skirmish into a new call; a message from the player ends the wait.
   */
  private async waitTurn(): Promise<string> {
    if (this.link.windowMode || !this.opts.every) return (await this.call('wait_for_event')).text;
    const start = this.link.tick;
    const told = this.told.length;
    const target = this.opts.every * TICK_RATE;
    while (!this.stopped && !this.link.over && this.told.length === told && this.link.tick - start < target) await this.link.waitTicks(TICK_RATE);
    // One short look: the situation with everything that happened during the wait.
    return (await this.call('wait_for_event', { max_seconds: 1 }, false)).text;
  }

  private async call(name: string, args: Record<string, unknown> = {}, pace = true): Promise<{ text: string; error: boolean }> {
    if (pace && name === 'wait_for_event' && this.opts.every && !this.link.windowMode) {
      const asked = typeof args.max_seconds === 'number' ? args.max_seconds : 0;
      args = { ...args, max_seconds: Math.min(30, Math.max(asked, this.opts.every)) };
    }
    try {
      const r = await this.client!.callTool({ name, arguments: args }, undefined, name === 'wait_for_event' ? { timeout: 24 * 3600_000 } : undefined);
      const text = (r.content as { type: string; text?: string }[]).map((c) => c.text ?? '').join('\n');
      return { text, error: !!r.isError };
    } catch (e) {
      if (this.stopped) throw e;
      return { text: `tool call failed: ${(e as Error).message}`, error: true };
    }
  }

  private finish(): void {
    if (!this.link.over) return;
    this.set('over');
    this.note('info', `對局結束：${this.link.over.winner === null ? '平手' : this.link.over.winner === this.link.seat ? '這一方獲勝' : '這一方落敗'}`);
  }

  /** The prompt for a new turn: the latest situation, what the human said, the model's own recent reports. */
  private nextTurn(next: string, ending: string): string {
    const recent = this.reports.slice(-3).map((r) => `- ${r}`).join('\n');
    const told = this.told.slice(-3).map((r) => `- ${r}`).join('\n');
    return `${this.link.windowMode ? 'New decision window.' : 'New turn.'}\n${next}${told ? `\n\nWhat your human commander told you this game (latest last):\n${told}` : ''}${recent ? `\n\nYour recent reports (your own earlier read of the game):\n${recent}` : ''}\n\n${ending}`;
  }

  /**
   * Claude on the player's subscription (inside a Claude artifact): one sample() call per turn,
   * the runtime running the tool loop with our MCP tools as page functions. We end each turn
   * with wait_for_event ourselves. A failed call stops the commander (never retried in a loop).
   */
  private async runClaudeApp(system: string, tools: ToolSpec[]): Promise<void> {
    const sample = await claudeApp();
    if (!sample) {
      this.retryable = false;
      throw new LlmError('「Claude（你的訂閱）」只能在 Claude 裡開啟遊戲時使用（在 claude.ai 打開遊戲）。');
    }
    const lim = await sample.limits().catch(() => null);
    const max = lim?.tools?.maxCount ?? 0;
    if (!max) {
      this.retryable = false;
      throw new LlmError(sampleErrorText({ code: 'tools_unavailable', message: '' }));
    }
    const tier = (['quick', 'default', 'complex'].includes(this.cfg.model) ? this.cfg.model : 'default') as ModelTier;
    const ending = 'Give your orders with the tools, then end with your plan for this turn in one or two sentences.';
    let prompt = `The game has started. Current situation:\n${(await this.call('get_situation')).text}\n\n${ending}`;
    this.turns = Math.max(1, this.turns);
    this.note('turn', `第 ${this.turns} 輪・${fmtTime(this.link.tick)}`);
    while (!this.stopped && !this.link.over) {
      this.set('thinking');
      let calls = 0;
      const run = async (name: string, args: Record<string, unknown>): Promise<string> => {
        if (this.stopped) throw new Error('the match was stopped');
        if (++calls > MAX_CALLS_PER_TURN) throw new Error(`turn limit reached (${MAX_CALLS_PER_TURN} tool calls): stop calling tools and write your short plan to end the turn`);
        this.set('acting');
        this.note('tool', toolText(name, args), `${name} ${JSON.stringify(args)}`);
        if (name === 'report' && typeof args.summary === 'string') this.reports.push(args.summary);
        const r = await this.call(name, args);
        if (r.error) {
          this.note('result', `沒有執行：${refusalText(r.text, reasonText)}`, `${name}: ${r.text.slice(0, 300)}`);
          throw new Error(r.text.slice(0, 2000));
        }
        if (REFUSED.test(r.text)) this.note('result', `沒有執行：${refusalText(r.text, reasonText)}`, `${name}: ${r.text.slice(0, 300)}`);
        return r.text.slice(0, 30_000);
      };
      let res: { text: string; truncated: boolean };
      try {
        res = await sample(`${system}\n\n# This turn\n${prompt}`, { tools: pageTools(tools, max, run), modelTier: tier, signal: this.abort.signal });
      } catch (e) {
        if (isSampleError(e)) {
          if (this.stopped) return;
          this.retryable = !NOT_RETRYABLE.has(e.code);
          if (e.text) this.note('say', e.text);
          throw new LlmError(sampleErrorText(e));
        }
        throw e;
      }
      if (res.text.trim()) this.note('say', res.text.trim());
      if (res.truncated) this.note('error', '這一輪的回答被截斷（太長或太久）。');
      if (this.stopped || this.link.over) break;
      this.set('waiting');
      const next = await this.waitTurn();
      this.turns++;
      this.note('turn', `第 ${this.turns} 輪・${fmtTime(this.link.tick)}`);
      prompt = this.nextTurn(next, ending);
    }
  }

  async run(): Promise<void> {
    try {
      const mcp = createMcpServer(this.link);
      const [a, b] = InMemoryTransport.createLinkedPair();
      this.client = new Client({ name: 'proxy-war-browser', version: '1' });
      await Promise.all([mcp.connect(a), this.client.connect(b)]);
      const tools: ToolSpec[] = (await this.client.listTools()).tools
        .filter((t) => !SKIP.has(t.name))
        .map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema as Record<string, unknown> }));
      const rules = (await this.call('get_rules')).text;
      const lang = this.cfg.language?.trim();
      const langNote = lang ? `\n\nWrite the "why" of your orders and your reports in ${lang}; the people watching read them in that language. Tool names and arguments stay as they are.` : '';
      const doctrine = this.opts.doctrine?.trim();
      const docNote = doctrine ? `\n\n# Strategy from your human commander (written before the match)\n${doctrine.slice(0, 4000)}\nFollow it unless the situation clearly makes it impossible; if you deviate, say why in a report.` : '';
      const subNote = this.opts.detachment !== undefined ? `\n\n${SUB_NOTE}` : this.opts.army ? `\n\n${HERO_NOTE[this.opts.army]}` : '';
      const app = this.cfg.provider === 'claude';
      const turnNote = app ? `${APP_NOTE}${this.link.windowMode ? ' The game is paused while you think.' : ' The game runs in real time while you think.'}` : this.link.windowMode ? WINDOW_NOTE : REALTIME_NOTE;
      const system = `${this.opts.army ? ARMY_INSTRUCTIONS : INSTRUCTIONS}\n\n${turnNote}${subNote}${docNote}${langNote}\n\n# Rules (from get_rules)\n${rules}`;
      this.note('info', '已加入對局', `connected, ${tools.length} tools`);
      if (app) {
        await this.runClaudeApp(system, tools);
        return this.finish();
      }
      let msgs: Msg[] = [{ role: 'user', text: `The game has started. Current situation:\n${(await this.call('get_situation')).text}\n\nGive your first orders, then call wait_for_event.` }];
      this.turns = Math.max(1, this.turns);
      this.note('turn', `第 ${this.turns} 輪・${fmtTime(this.link.tick)}`);
      let callsThisTurn = 0;
      while (!this.stopped && !this.link.over) {
        this.set('thinking');
        const reply = await chat(this.cfg, system, msgs, tools, this.abort.signal);
        if (reply.usage) {
          this.tokens.input += reply.usage.input;
          this.tokens.output += reply.usage.output;
          if (typeof reply.usage.cached === 'number') { this.tokens.cached += reply.usage.cached; this.tokens.cacheReported = true; }
        }
        if (reply.thinking) this.note('think', reply.thinking.length > 600 ? `${reply.thinking.slice(0, 600)}…` : reply.thinking);
        if (reply.text) this.note('say', reply.text);
        if (reply.stop === 'length' || reply.stop === 'max_tokens')
          this.note('error', '回應被截斷（用完最大輸出 token）：思考型模型請調高「最大輸出」，或在額外參數裡降低思考強度。');
        msgs.push({ role: 'assistant', text: reply.text, calls: reply.calls });
        let next: string | null = null;
        if (!reply.calls.length) {
          // The model ended its turn without saying so; end it for it.
          if (++this.silentTurns === 2) this.note('error', '模型連續兩輪沒有呼叫任何工具：端點可能沒開工具呼叫（vLLM 要 --enable-auto-tool-choice 和對應的 --tool-call-parser），或模型不支援。');
          next = (await this.call('wait_for_event')).text;
        } else {
          this.silentTurns = 0;
          this.set('acting');
          const results: Extract<Msg, { role: 'tool' }>['results'] = [];
          for (const c of reply.calls) {
            if (this.stopped) return;
            if (c.name === 'wait_for_event') {
              this.set('waiting');
              const r = await this.call(c.name, c.args);
              results.push({ id: c.id, name: c.name, text: r.text });
              next = r.text;
              continue;
            }
            callsThisTurn++;
            this.note('tool', toolText(c.name, c.args), `${c.name} ${JSON.stringify(c.args)}`);
            if (c.name === 'report' && typeof c.args.summary === 'string') this.reports.push(c.args.summary);
            const r = await this.call(c.name, c.args);
            if (r.error || REFUSED.test(r.text)) this.note('result', `沒有執行：${refusalText(r.text, reasonText)}`, `${c.name}: ${r.text.slice(0, 300)}`);
            results.push({ id: c.id, name: c.name, text: r.text, error: r.error });
          }
          msgs.push({ role: 'tool', results });
          if (next === null && callsThisTurn >= MAX_CALLS_PER_TURN) {
            this.note('info', `這一輪已下 ${callsThisTurn} 個指令，替它結束回合`);
            next = (await this.call('wait_for_event')).text;
          }
        }
        if (next !== null) {
          // New decision window: start a fresh, short conversation so the context stays small.
          this.turns++;
          callsThisTurn = 0;
          this.note('turn', `第 ${this.turns} 輪・${fmtTime(this.link.tick)}`);
          msgs = [{ role: 'user', text: this.nextTurn(next, 'Give your orders, then call wait_for_event.') }];
        }
      }
      this.finish();
    } catch (e) {
      if (this.stopped || (e as Error).name === 'AbortError') return;
      this.lastError = (e as Error).message;
      this.note('error', (e as Error).message + (e instanceof LlmError && e.hint ? `\n${e.hint}` : ''));
      this.set('error');
      if (e instanceof LlmError && e.kind === 'model') {
        try {
          const ids = await listModels(this.cfg);
          this.note('info', ids.length ? `這個端點提供的模型：${ids.join('、')}` : '端點回報沒有可用的模型。');
        } catch { /* the error above already explains */ }
      }
    }
  }
}
