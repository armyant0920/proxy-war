// The captain's order bar in a squad mission (M7 stage 6): type or hold to speak (V, or the
// 🎙 button), Claude reads the words with the situation, and each teammate it concerns gets
// its order and answers. Inside Claude only (it uses the player's subscription); elsewhere the
// bar says so. What the teammates then do goes through their agents and the gateway.
import { claudeApp, isSampleError, sampleErrorText } from '../llm/claude-app';
import { parseTalk, SQUAD_NAMES, talkPrompt, type SquadReply } from '../bots/squad-talk';
import type { SquadAction, SquadOrder } from '../bots/squad-orders';
import type { Observation } from '../sim/index';
import { esc } from './html';
import { Voice } from './voice';

/** Keys that move or fight: pressed in the empty order box, they go to the game. */
const GAME_KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e', '1', '2', '3', 'f', 'x', ' ']);
/** Voice-typed words are sent after this long without new words (ms). */
const VOICE_PAUSE_MS = 1200;

export interface SquadCommandHost {
  obs(): Observation;
  /** Each teammate seat's current order (read and set). */
  order(seat: number): SquadOrder | undefined;
  setOrder(seat: number, order: SquadOrder): void;
  /** A one-off on top of the standing order (throw a grenade there). */
  setAction(seat: number, action: SquadAction): void;
  /** Where the captain points now (mouse, or ahead of the aim), if anywhere. */
  aim(): { x: number; y: number } | null;
  /** A teammate says something (speech bubble). */
  say(seat: number, text: string): void;
  /** For the match record: what the captain said, how it was read (or why it could not be). */
  heard(words: string, orders: string[], error?: string): void;
  /** The first real order starts the mission's clock. */
  startMission(): void;
  toast(msg: string): void;
}

export class SquadCommand {
  readonly el: HTMLElement;
  private input: HTMLInputElement;
  private status: HTMLElement;
  private voice: Voice | null = null;
  private busy: AbortController | null = null;
  private since = 0;
  /** Orders given so far (tests read it). */
  given = 0;
  /** When a key last typed a character into the box, and the pending send of voice-typed words. */
  private typedAt = -1e9;
  private voiceSend: ReturnType<typeof setTimeout> | 0 = 0;

  constructor(private host: SquadCommandHost, touch: boolean) {
    this.el = document.createElement('div');
    this.el.className = 'hl-talk';
    this.el.id = 'hlTalk';
    this.el.hidden = true;
    this.el.innerHTML = `
      <button class="hl-mic" data-talk="mic" title="按住說話">🎙</button>
      <input id="hlTalkIn" type="text" maxlength="200" autocomplete="off" placeholder="${touch ? '對隊友說…' : '對隊友說…（Enter 打字，按住 V 用說的）'}">
      <button data-talk="send">送出</button>
      <div class="hl-talk-state" id="hlTalkState"></div>`;
    this.input = this.el.querySelector('#hlTalkIn') as HTMLInputElement;
    this.status = this.el.querySelector('#hlTalkState') as HTMLElement;
    const mic = this.el.querySelector('[data-talk=mic]') as HTMLButtonElement;
    mic.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); mic.setPointerCapture(e.pointerId); this.listen(); });
    const up = (e: PointerEvent) => { e.stopPropagation(); void this.stopListening(); };
    mic.addEventListener('pointerup', up);
    mic.addEventListener('pointercancel', up);
    this.el.querySelector('[data-talk=send]')!.addEventListener('click', () => this.sendTyped());
    this.input.addEventListener('keydown', (e) => {
      if (e.key.length === 1 && !e.isComposing && e.key !== 'Process') this.typedAt = performance.now();
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); this.sendTyped(); }
      else if (e.key === 'Escape') this.input.blur();
      else if (!this.input.value && !e.isComposing && GAME_KEYS.has(e.key.toLowerCase())) {
        // An empty box and a movement or weapon key: the player meant the game, not the box.
        e.preventDefault();
        this.input.blur();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: e.key }));
        return;
      }
      e.stopPropagation();
    });
    // Words from the system's voice typing (Windows Win+H, a phone keyboard's mic) arrive
    // without key presses: once they stop for a moment they are sent, and the game gets the
    // keys back (no Enter needed, no WASD typed into the box).
    this.input.addEventListener('input', () => {
      if (this.voiceSend) clearTimeout(this.voiceSend);
      if (performance.now() - this.typedAt < 600) return;
      this.voiceSend = setTimeout(() => {
        this.voiceSend = 0;
        if (this.input.value.trim() && performance.now() - this.typedAt > 600) this.sendTyped();
      }, VOICE_PAUSE_MS);
    });
    // Taps on the bar are not the field's (no walking or firing through it).
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
  }

  show(on: boolean): void {
    this.el.hidden = !on;
    if (on && !this.voice) {
      this.voice = new Voice({
        onListen: (l) => { this.el.classList.toggle('listening', l); if (l) this.setStatus('在聽…（放開就送出）'); },
        onHeard: (t) => this.setStatus(`「${t}」`),
        onDone: (t) => { if (t) void this.send(t); else if (!this.busy) this.setStatus(''); },
        onTrouble: (msg) => this.host.toast(msg),
      });
      void this.voice.ready.then((ok) => this.el.classList.toggle('no-voice', !ok));
    }
  }

  /** Focus the typing box (Enter on the field). */
  focus(): void {
    this.input.focus();
  }

  /** Hold-to-talk: call straight from the key press or the button press. */
  listen(): void {
    this.voice?.begin();
  }

  async stopListening(): Promise<void> {
    await this.voice?.end();
  }

  get listening(): boolean {
    return !!this.voice?.listening;
  }

  private sendTyped(): void {
    const t = this.input.value.trim();
    if (!t) return;
    this.input.value = '';
    this.input.blur();
    void this.send(t);
  }

  private setStatus(text: string): void {
    if (this.status.textContent !== text) this.status.textContent = text;
  }

  /** The words go to Claude with the situation; the answer becomes orders. Newer words replace older ones still waiting. */
  async send(words: string): Promise<void> {
    const sample = await claudeApp();
    if (!sample) {
      this.host.toast('要在 Claude 裡打開遊戲，才能用說的或打字指揮隊友');
      this.setStatus('');
      return;
    }
    this.busy?.abort();
    const ctl = new AbortController();
    this.busy = ctl;
    this.since = performance.now();
    this.setStatus(`「${words}」— 隊友在聽…`);
    const orders = new Map(SQUAD_NAMES.map((n) => [n.seat, this.host.order(n.seat)!] as const));
    const situation = { obs: this.host.obs(), orders, aim: this.host.aim() };
    try {
      const r = await sample(talkPrompt(words, situation), { signal: ctl.signal, modelTier: 'quick', cache: false });
      if (ctl.signal.aborted) return;
      const got = parseTalk(r.text, { ...situation, obs: this.host.obs() });
      if ('error' in got) { this.setStatus(got.error); this.host.heard(words, [], `${got.error}：${r.text.slice(0, 300)}`); return; }
      this.host.heard(words, got.replies.map((x) => `${SQUAD_NAMES.find((n) => n.seat === x.seat)?.name ?? x.seat}: ${x.order ? JSON.stringify(x.order) : ''}${x.action ? ` ${JSON.stringify(x.action)}` : ''}「${x.reply}」`).concat(got.say ? [`say「${got.say}」`] : []));
      this.apply(got.replies);
      if (got.say) this.host.say(got.replies[0]?.seat ?? 1, got.say);
      const secs = ((performance.now() - this.since) / 1000).toFixed(1);
      this.setStatus(got.replies.length ? `「${words}」（${secs} 秒）` : '');
    } catch (e) {
      if (ctl.signal.aborted) return;
      this.setStatus(isSampleError(e) ? sampleErrorText(e) : '沒傳到隊友那裡，再說一次');
    } finally {
      if (this.busy === ctl) this.busy = null;
    }
  }

  private apply(replies: SquadReply[]): void {
    const obs = this.host.obs();
    let starts = false;
    const said = new Set<number>();
    for (const r of replies) {
      // Waiting in place is an order too, but it does not start the mission.
      const u = obs.units.find((x) => x.owner === r.seat && obs.content.units[x.type]?.hero);
      const o = r.order;
      const stays = !!o && o.kind === 'hold' && !!u && Math.hypot(u.x - o.x, u.y - o.y) < 1.5;
      if (!stays) starts = true;
      if (o) this.host.setOrder(r.seat, o);
      if (r.action) this.host.setAction(r.seat, r.action);
      if (!said.has(r.seat)) { this.host.say(r.seat, r.reply); said.add(r.seat); }
      this.given++;
    }
    if (starts && obs.mission && !obs.mission.begun) this.host.startMission();
  }
}

/** The roster for the mission panel: each teammate's colour, name and current order. */
export function rosterHtml(order: (seat: number) => string, colour: (seat: number) => string): string {
  return SQUAD_NAMES.map((n) => `<span class="mate"><b style="color:${colour(n.seat)}">${esc(n.name)}</b>：${esc(order(n.seat))}</span>`).join('');
}
