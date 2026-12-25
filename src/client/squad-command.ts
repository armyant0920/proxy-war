// The captain's order bar in a squad mission (M7 stage 6): 「📣 下令」 opens a pad of four quick
// orders (the player's own, v0.48) round a speak button; or type, or hold to speak (V, or the
// 🎙 button); Claude reads the words with the situation, and each teammate it concerns gets
// its order and answers. Inside Claude only (it uses the player's subscription); elsewhere the
// bar says so. What the teammates then do goes through their agents and the gateway.
import { claudeApp, isSampleError, sampleErrorText } from '../llm/claude-app';
import { parseTalk, SQUAD_NAMES, talkPrompt, type SquadReply } from '../bots/squad-talk';
import type { SquadAction, SquadOrder } from '../bots/squad-orders';
import type { Observation } from '../sim/index';
import { esc } from './html';
import { Voice } from './voice';
import { defaultOrders, loadOrders, MAX_PHRASE, MAX_PHRASES, removePhrase, saveOrders, SLOT_NAMES, tidy, type OrderSet, type QuickOrders } from './quick-orders';

/** Keys that move or fight: pressed in the empty order box, they go to the game. */
const GAME_KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e', '1', '2', '3', 'f', 'x', ' ']);
/** Voice-typed words are sent after this long without new words (ms). */
const VOICE_PAUSE_MS = 1200;

/**
 * Another game's orders through the same bar (v0.63: a lane game's): it writes the prompt for
 * the captain's words, and reads Claude's answer and carries it out itself.
 */
export interface TalkDialect {
  prompt(words: string): string;
  /** What each teammate answers, lines for the match record, and something said when it was no order; or why the answer could not be used. */
  apply(text: string): { said: { seat: number; reply: string }[]; log: string[]; say: string | null } | { error: string };
}

export interface SquadCommandHost {
  /** The orders of the game being played when they are not a squad mission's (absent or null: a squad mission). */
  dialect?(): TalkDialect | null;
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

  /** The player's quick orders (the pad's four places), and the editor for them. */
  private quick: QuickOrders = loadOrders();
  private set: OrderSet = 'squad';
  private editor: HTMLElement;
  private draft: QuickOrders | null = null;

  constructor(private host: SquadCommandHost, private touch: boolean) {
    this.el = document.createElement('div');
    this.el.className = 'hl-talk';
    this.el.id = 'hlTalk';
    this.el.hidden = true;
    // 「下令」 opens the pad: four quick orders round a speak button (tap: type; hold: speak).
    // The typing box only shows when it is wanted, so it does not sit over the field.
    this.el.innerHTML = `
      <div class="hl-talk-row">
        <button class="hl-order-btn" data-talk="pad" aria-expanded="false" title="常用指令和說話${touch ? '' : '（方向鍵直接下四個常用指令，Enter 打字，按住 V 用說的）'}">📣 下令</button>
        <div class="hl-talk-state" id="hlTalkState"></div>
      </div>
      <div class="hl-pad" hidden>
        <button class="q up" data-talk="q:0"></button>
        <button class="q left" data-talk="q:1"></button>
        <button class="hl-speak" data-talk="speak" title="點一下打字；可以說話時，按住說話">💬<small>說話／打字</small></button>
        <button class="q right" data-talk="q:2"></button>
        <button class="q down" data-talk="q:3"></button>
        <button class="hl-pad-edit" data-talk="edit">⚙ 我的常用指令</button>
      </div>
      <div class="hl-typing" hidden>
        <button class="hl-mic" data-talk="mic" title="按住說話">🎙</button>
        <input id="hlTalkIn" type="text" maxlength="200" autocomplete="off" placeholder="對隊友說…">
        <button data-talk="send">送出</button>
        <button data-talk="cancel" title="收起來">✕</button>
      </div>`;
    this.input = this.el.querySelector('#hlTalkIn') as HTMLInputElement;
    this.status = this.el.querySelector('#hlTalkState') as HTMLElement;
    this.editor = document.createElement('div');
    this.editor.className = 'hl-orders-edit';
    this.editor.hidden = true;
    this.editor.addEventListener('click', (e) => this.onEditor(e));
    this.editor.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.renderPad();
    const mic = this.el.querySelector('[data-talk=mic]') as HTMLButtonElement;
    mic.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); mic.setPointerCapture(e.pointerId); this.listen(); });
    const up = (e: PointerEvent) => { e.stopPropagation(); void this.stopListening(); };
    mic.addEventListener('pointerup', up);
    mic.addEventListener('pointercancel', up);
    // The speak button: a tap opens the typing box; held (when voice works here), it listens.
    const speak = this.el.querySelector('[data-talk=speak]') as HTMLButtonElement;
    let holdTimer: ReturnType<typeof setTimeout> | 0 = 0;
    let held = false;
    speak.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      speak.setPointerCapture(e.pointerId);
      held = false;
      if (this.el.classList.contains('no-voice') || !this.voice) return;
      holdTimer = setTimeout(() => { held = true; this.listen(); }, 280);
    });
    const speakUp = (e: PointerEvent) => {
      e.stopPropagation();
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
      if (held) { held = false; this.closePad(); void this.stopListening(); }
      else if (e.type === 'pointerup') this.openTyping();
    };
    speak.addEventListener('pointerup', speakUp);
    speak.addEventListener('pointercancel', speakUp);
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('[data-talk]') as HTMLElement | null;
      if (!b) return;
      const [k, v] = (b.dataset.talk ?? '').split(':');
      if (k === 'pad') this.togglePad();
      else if (k === 'q') this.quickOrder(Number(v));
      else if (k === 'edit') this.openEditor();
      else if (k === 'send') this.sendTyped();
      else if (k === 'cancel') this.closeTyping();
    });
    this.input.addEventListener('keydown', (e) => {
      if (e.key.length === 1 && !e.isComposing && e.key !== 'Process') this.typedAt = performance.now();
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); this.sendTyped(); }
      else if (e.key === 'Escape') this.closeTyping();
      else if (!this.input.value && !e.isComposing && GAME_KEYS.has(e.key.toLowerCase())) {
        // An empty box and a movement or weapon key: the player meant the game, not the box.
        e.preventDefault();
        this.closeTyping();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: e.key }));
        return;
      }
      e.stopPropagation();
    });
    // An emptied box that loses focus folds away again.
    this.input.addEventListener('blur', () => setTimeout(() => { if (!this.input.value.trim() && document.activeElement !== this.input) this.closeTyping(); }, 150));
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

  /** Which game's quick orders are on the pad (each kind of game keeps its own). */
  useOrders(set: OrderSet): void {
    if (set === this.set) return;
    this.set = set;
    this.quick = loadOrders(set);
    this.renderPad();
  }

  /** The editor sits over the field; the host adds it to the page next to the bar. */
  get editorEl(): HTMLElement {
    return this.editor;
  }

  /** The quick orders are being edited (the mission waits meanwhile). */
  get editing(): boolean {
    return !this.editor.hidden;
  }

  show(on: boolean): void {
    this.el.hidden = !on;
    if (!on) { this.closePad(); this.closeTyping(); this.editor.hidden = true; }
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

  /** Open the typing box and focus it (Enter on the field). */
  focus(): void {
    this.openTyping();
  }

  /** A touch or click on the field folds the pad away (the player went back to fighting). */
  dismiss(): void {
    if (this.padOpen) this.closePad();
  }

  get padOpen(): boolean {
    return !(this.el.querySelector('.hl-pad') as HTMLElement).hidden;
  }

  /** Arrow keys on the open pad pick its quick orders (a computer). True when the key was used. */
  padKey(key: string): boolean {
    // The four arrows give the four orders of the pad straight away, pad open or not (v0.61: no time to open it in a fight).
    const k = ['arrowup', 'arrowleft', 'arrowright', 'arrowdown'].indexOf(key);
    if (k >= 0 && !this.editing) { this.quickOrder(k); return true; }
    if (!this.padOpen) return false;
    if (key === 'escape') { this.closePad(); return true; }
    return false;
  }

  private renderPad(): void {
    this.el.querySelectorAll<HTMLButtonElement>('.hl-pad .q').forEach((b) => {
      const k = Number(b.dataset.talk!.split(':')[1]);
      const i = this.quick.slots[k]!;
      const text = i >= 0 ? this.quick.list[i] ?? '' : '';
      b.textContent = (this.touch ? '' : `${['↑', '←', '→', '↓'][k]} `) + (text || '（空）');
      b.disabled = !text;
      b.title = text ? `${SLOT_NAMES[k]}：${text}` : `${SLOT_NAMES[k]}：沒有放指令（⚙ 我的常用指令）`;
    });
  }

  private togglePad(): void {
    if (this.padOpen) this.closePad();
    else {
      this.closeTyping();
      (this.el.querySelector('.hl-pad') as HTMLElement).hidden = false;
      this.el.querySelector('[data-talk=pad]')!.setAttribute('aria-expanded', 'true');
      this.el.classList.add('pad-open');
    }
  }

  private closePad(): void {
    (this.el.querySelector('.hl-pad') as HTMLElement).hidden = true;
    this.el.querySelector('[data-talk=pad]')!.setAttribute('aria-expanded', 'false');
    this.el.classList.remove('pad-open');
  }

  private openTyping(): void {
    this.closePad();
    (this.el.querySelector('.hl-typing') as HTMLElement).hidden = false;
    this.el.classList.add('typing');
    this.input.focus();
  }

  private closeTyping(): void {
    (this.el.querySelector('.hl-typing') as HTMLElement).hidden = true;
    this.el.classList.remove('typing');
    if (document.activeElement === this.input) this.input.blur();
  }

  private quickOrder(k: number): void {
    const i = this.quick.slots[k] ?? -1;
    const text = i >= 0 ? this.quick.list[i] : undefined;
    if (!text) return;
    this.closePad();
    void this.send(text);
  }

  // ---------- 我的常用指令 ----------

  private openEditor(): void {
    this.closePad();
    this.draft = structuredClone(this.quick);
    this.editor.hidden = false;
    this.renderEditor();
  }

  private renderEditor(): void {
    const q = this.draft!;
    const opts = (k: number) => [`<option value="-1"${q.slots[k] === -1 ? ' selected' : ''}>（空）</option>`, ...q.list.map((t, i) => `<option value="${i}"${q.slots[k] === i ? ' selected' : ''}>${esc(t)}</option>`)].join('');
    this.editor.innerHTML = `
      <div class="hl-oe-card" role="dialog" aria-label="我的常用指令">
        <h3>我的常用指令</h3>
        <p class="dim">常說的話存在這裡，挑四句放在「下令」的上、左、右、下。按下去就像把這句話打出來送給隊友，Claude 會照當下的情況理解。只存在這個瀏覽器。</p>
        <div class="hl-oe-slots">${[0, 1, 2, 3].map((k) => `<label>${SLOT_NAMES[k]}<select data-oe-slot="${k}">${opts(k)}</select></label>`).join('')}</div>
        <ol class="hl-oe-list">${q.list.map((t, i) => `<li><input data-oe-text="${i}" maxlength="${MAX_PHRASE}" value="${esc(t)}"><button data-oe="del:${i}" title="刪掉這句">刪除</button></li>`).join('')}</ol>
        <p>${q.list.length < MAX_PHRASES ? `<input id="hlOeNew" maxlength="${MAX_PHRASE}" placeholder="${this.set === 'lanes' ? '新增一句，例如「山貓回來守南線」' : '新增一句，例如「烏鴉去掩護按開關的人」'}"> <button data-oe="add">新增</button>` : `<span class="dim">最多 ${MAX_PHRASES} 句</span>`}</p>
        <p><button data-oe="save" class="primary">完成</button> <button data-oe="cancel">取消</button> <button data-oe="reset">恢復預設</button></p>
      </div>`;
    this.editor.querySelectorAll<HTMLSelectElement>('[data-oe-slot]').forEach((sel) => sel.addEventListener('change', () => { q.slots[Number(sel.dataset.oeSlot)] = Number(sel.value); }));
    this.editor.querySelectorAll<HTMLInputElement>('[data-oe-text]').forEach((inp) => inp.addEventListener('change', () => { q.list[Number(inp.dataset.oeText)] = inp.value.trim().slice(0, MAX_PHRASE); this.renderEditor(); }));
    const add = this.editor.querySelector<HTMLInputElement>('#hlOeNew');
    add?.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); this.addPhrase(); } });
    this.editor.querySelectorAll('input').forEach((i) => i.addEventListener('keydown', (e) => e.stopPropagation()));
  }

  private addPhrase(): void {
    const q = this.draft!;
    const inp = this.editor.querySelector<HTMLInputElement>('#hlOeNew');
    const t = inp?.value.trim().slice(0, MAX_PHRASE) ?? '';
    if (!t) return;
    if (q.list.includes(t)) { this.host.toast('這句已經有了'); return; }
    q.list.push(t);
    // The first empty place on the pad gets it.
    const free = q.slots.indexOf(-1);
    if (free >= 0) q.slots[free] = q.list.length - 1;
    this.renderEditor();
    this.editor.querySelector<HTMLInputElement>('#hlOeNew')?.focus();
  }

  private onEditor(e: Event): void {
    const b = (e.target as HTMLElement).closest('[data-oe]') as HTMLElement | null;
    if (!b) return;
    const [k, v] = (b.dataset.oe ?? '').split(':');
    if (k === 'add') this.addPhrase();
    else if (k === 'del') { this.draft = removePhrase(this.draft!, Number(v)); this.renderEditor(); }
    else if (k === 'reset') { this.draft = defaultOrders(this.set); this.renderEditor(); }
    else if (k === 'cancel') { this.draft = null; this.editor.hidden = true; }
    else if (k === 'save') {
      this.quick = tidy(this.draft, this.set);
      saveOrders(this.quick, this.set);
      this.draft = null;
      this.editor.hidden = true;
      this.renderPad();
      this.host.toast('存好了：按「📣 下令」就看得到');
    }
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
    this.closeTyping();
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
    const dialect = this.host.dialect?.() ?? null;
    try {
      if (dialect) {
        // Another game's orders: it words the prompt and carries the answer out.
        const r = await sample(dialect.prompt(words), { signal: ctl.signal, modelTier: 'quick', cache: false });
        if (ctl.signal.aborted) return;
        const got = dialect.apply(r.text);
        if ('error' in got) { this.setStatus(got.error); this.host.heard(words, [], `${got.error}：${r.text.slice(0, 300)}`); return; }
        this.host.heard(words, got.log);
        const told = new Set<number>();
        for (const x of got.said) { if (!told.has(x.seat)) this.host.say(x.seat, x.reply); told.add(x.seat); this.given++; }
        if (got.say) this.host.say(got.said[0]?.seat ?? 1, got.say);
        this.setStatus(got.said.length ? `「${words}」（${((performance.now() - this.since) / 1000).toFixed(1)} 秒）` : '');
        return;
      }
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
