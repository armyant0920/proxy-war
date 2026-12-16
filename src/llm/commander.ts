import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer, GameLink, INSTRUCTIONS } from '../mcp/bridge';
import { fmtTime } from '../mcp/situation';
import type { Connector } from '../net/channel';
import { chat, listModels, LlmError, type LlmConfig, type Msg, type ToolSpec } from './providers';

// An LLM commander that runs anywhere JavaScript runs (here: the browser).
// It uses exactly the MCP tools Claude Desktop would get, through an
// in-memory MCP client, so the same Gateway budgets and decision windows apply.

export interface LogEntry {
  at: number;
  kind: 'say' | 'think' | 'tool' | 'result' | 'error' | 'info' | 'turn' | 'human';
  text: string;
}
export type CommanderStatus = 'starting' | 'thinking' | 'acting' | 'waiting' | 'over' | 'stopped' | 'error';

/** Tool calls in one decision window before we end the turn for the model. */
const MAX_CALLS_PER_TURN = 16;
/** Tools the browser commander leaves out: one LLM commands the whole side. */
const SKIP = new Set(['create_detachment', 'assign_units', 'update_detachment', 'disband_detachment']);

const WINDOW_NOTE = `You play with decision windows: the game pauses while you think. Each turn: read the situation, give a few orders (group orders are cheap, single-unit micromanagement is not), then call wait_for_event to end your turn. Keep turns short — at most a handful of tool calls.`;
const REALTIME_NOTE = `The game runs in real time and does not wait for you: while you think, the battle goes on. Between your orders units act on their stance (they defend themselves, hold or chase as set). Each turn: read the situation, give a few orders (group orders are cheap, single-unit micromanagement is not), then call wait_for_event — it returns when something important happens. Keep turns short.`;
const SUB_NOTE = `You command one detachment for a human player, who plays the rest of the side at the same time (their hero and other units are not yours). Your mission — the human's guideline for this detachment — is in the situation report; they may change it or send you messages during the game. Follow them; if something makes that impossible, say why in a report.`;

export interface CommanderOptions {
  /** Join as the sub-agent of this detachment (delegated by the human). */
  detachment?: number;
  /** Strategy written before the match by the human; goes into the system prompt. */
  doctrine?: string;
}

export class Commander {
  status: CommanderStatus = 'starting';
  log: LogEntry[] = [];
  tokens = { input: 0, output: 0, cached: 0, cacheReported: false };
  turns = 0;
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
    this.link = new GameLink(connector, seat, `llm:${cfg.model || cfg.provider}`, opts.detachment);
  }

  /** The player rewrote this detachment's guideline (the mission in the game state); point it out at once. */
  missionChanged(text: string): void {
    if (this.stopped) return;
    this.note('human', `準則已更新：${text || '（空白）'}`);
    this.link.notify(`your human commander changed your mission to: "${text.slice(0, 600)}"`);
  }

  /** Say something to the LLM during the game: it sees it at once (real time) or in its next window. */
  tell(text: string): void {
    const t = text.trim();
    if (!t || this.stopped) return;
    this.told.push(t);
    this.note('human', `你：${t}`);
    this.link.notify(`message from your human commander: "${t.slice(0, 600)}"`);
  }

  get seat(): number {
    return this.link.wantSeat ?? -1;
  }
  get model(): string {
    return this.cfg.model;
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

  private note(kind: LogEntry['kind'], text: string): void {
    this.log.push({ at: Date.now(), kind, text });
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
  private async call(name: string, args: Record<string, unknown> = {}): Promise<{ text: string; error: boolean }> {
    try {
      const r = await this.client!.callTool({ name, arguments: args }, undefined, name === 'wait_for_event' ? { timeout: 24 * 3600_000 } : undefined);
      const text = (r.content as { type: string; text?: string }[]).map((c) => c.text ?? '').join('\n');
      return { text, error: !!r.isError };
    } catch (e) {
      if (this.stopped) throw e;
      return { text: `tool call failed: ${(e as Error).message}`, error: true };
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
      const subNote = this.opts.detachment !== undefined ? `\n\n${SUB_NOTE}` : '';
      const system = `${INSTRUCTIONS}\n\n${this.link.windowMode ? WINDOW_NOTE : REALTIME_NOTE}${subNote}${docNote}${langNote}\n\n# Rules (from get_rules)\n${rules}`;
      this.note('info', `已連上對局，${tools.length} 個工具可用`);
      let msgs: Msg[] = [{ role: 'user', text: `The game has started. Current situation:\n${(await this.call('get_situation')).text}\n\nGive your first orders, then call wait_for_event.` }];
      this.turns = 1;
      this.note('turn', `第 1 輪・${fmtTime(this.link.tick)}`);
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
            this.note('tool', `${c.name} ${JSON.stringify(c.args)}`);
            if (c.name === 'report' && typeof c.args.summary === 'string') this.reports.push(c.args.summary);
            const r = await this.call(c.name, c.args);
            if (r.error) this.note('error', `${c.name}：${r.text.slice(0, 200)}`);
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
          const recent = this.reports.slice(-3).map((r) => `- ${r}`).join('\n');
          const told = this.told.slice(-3).map((r) => `- ${r}`).join('\n');
          msgs = [{
            role: 'user',
            text: `${this.link.windowMode ? 'New decision window.' : 'New turn.'}\n${next}${told ? `\n\nWhat your human commander told you this game (latest last):\n${told}` : ''}${recent ? `\n\nYour recent reports (your own earlier read of the game):\n${recent}` : ''}\n\nGive your orders, then call wait_for_event.`,
          }];
        }
      }
      if (this.link.over) this.set('over');
      if (this.link.over) this.note('info', `對局結束，勝方：${this.link.over.winner === null ? '平手' : this.link.over.winner === this.link.seat ? 'LLM' : '對手'}`);
    } catch (e) {
      if (this.stopped || (e as Error).name === 'AbortError') return;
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
