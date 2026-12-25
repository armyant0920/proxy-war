// Voice orders: hold a key (V) or the 🎙 button, speak, let go, and the words go to an AI
// teammate as if typed in its box, without taking your hands off the game.
//
// Two ways to hear: inside Claude (an artifact), the platform's dictation (`claude.use("dictation")`,
// Anthropic's speech-to-text; Chrome/Edge tabs and the Claude desktop app's main window). Outside
// Claude (the desktop extension's page, the host program), the browser's own speech recognition
// when it has one. Otherwise there is no voice here and the player types.

type State = 'idle' | 'starting' | 'listening' | 'finishing';

interface Dictation {
  start(o?: { language?: string }): Promise<void>;
  stop(): Promise<void>;
  onPartial(h: (e: { text: string }) => void): () => void;
  onFinal(h: (e: { text: string }) => void): () => void;
  onState(h: (e: { state: State; reason?: string }) => void): () => void;
}

/** What hearing needs: start (from the player's key or click), stop, and the words. */
interface Ear {
  start(): Promise<void>;
  stop(): Promise<void>;
  partial: (text: string) => void;
  final: (text: string) => void;
  ended: (reason: string) => void;
}

function dictationEar(d: Dictation): Ear {
  const ear: Ear = {
    start: () => d.start(),
    stop: () => d.stop(),
    partial: () => {},
    final: () => {},
    ended: () => {},
  };
  d.onPartial((e) => ear.partial(e.text));
  d.onFinal((e) => ear.final(e.text));
  d.onState((e) => { if (e.state === 'idle') ear.ended(e.reason ?? 'stopped'); });
  return ear;
}

interface SpeechRec {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}

function browserEar(Rec: new () => SpeechRec): Ear {
  let rec: SpeechRec | null = null;
  let done: (() => void) | null = null;
  let error = '';
  const ear: Ear = {
    start: () => {
      rec?.abort();
      const r = new Rec();
      rec = r;
      error = '';
      r.lang = navigator.language || 'zh-TW';
      r.continuous = true;
      r.interimResults = true;
      r.onresult = (e) => {
        let partial = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i]!;
          if (res.isFinal) ear.final(res[0].transcript);
          else partial += res[0].transcript;
        }
        ear.partial(partial);
      };
      r.onerror = (e) => { error = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'not_granted' : e.error === 'no-speech' ? 'stopped' : 'upstream_error'; };
      r.onend = () => {
        if (rec === r) rec = null;
        ear.ended(error || 'stopped');
        done?.();
        done = null;
      };
      r.start();
      return Promise.resolve();
    },
    stop: () => new Promise<void>((ok) => {
      if (!rec) return ok();
      done = ok;
      rec.stop();
    }),
    partial: () => {},
    final: () => {},
    ended: () => {},
  };
  return ear;
}

/** Plain words for why voice stopped or did not start; '' when nothing needs saying. */
export function voiceTrouble(code: string): string {
  switch (code) {
    case 'stopped':
    case 'viewer_stopped':
    case 'hidden':
      return '';
    case 'not_granted':
      return '沒有允許這個遊戲使用麥克風，所以聽不到。要用語音的話，在遊戲頁面的權限設定裡打開麥克風（或語音輸入），再試一次；也可以直接打字下令。';
    case 'dismissed':
      return '詢問視窗被關掉了。再按一次語音鍵，出現詢問時按「允許」。';
    case 'preparing':
      return '語音還在準備中（剛打開遊戲時平台要一點時間），過幾秒再按一次；也可以先打字下令。';
    case 'not_here':
      return '這個畫面沒有提供語音輸入（安裝成應用程式的視窗、嵌在對話旁的面板都沒有）。請在電腦的 Chrome 或 Edge 一般分頁打開遊戲網址，或用 Claude 桌面版；也可以直接打字下令。';
    case 'unavailable':
      return '這裡不能用語音輸入（需要電腦上的 Chrome、Edge 或 Claude 桌面版）。可以打字下令；手機可以用鍵盤上的麥克風說話輸入。';
    case 'rate_limited':
      return '語音輸入一下子用太多次了（或其他地方正在用麥克風），等一下再試。';
    case 'no_gesture':
      return '要按住語音鍵或按鈕才會開始聽。';
    default:
      return '語音輸入出了問題（麥克風或語音服務沒有回應），等一下再試，或改用打字。';
  }
}

export interface VoiceEvents {
  /** Listening started / what is heard so far (live, may still change) / listening ended. */
  onListen(on: boolean): void;
  onHeard(text: string): void;
  /** The whole thing said, once the player let go (empty if nothing was heard or it was cancelled). */
  onDone(text: string): void;
  onTrouble(msg: string): void;
}

export class Voice {
  private ear: Ear | null = null;
  private said = '';
  private live = '';
  private holding = false;
  private cancelled = false;
  private failedFor = '';
  /** Still asking the platform whether this view has voice (it can take a minute to answer). */
  private finding = true;
  /** How voice was found here, for problem reports: 'dictation', 'browser' or 'none', and how long it took. */
  how = '';
  /** Why there is no voice, when we know better than "unavailable". */
  private whyNot = 'unavailable';
  /** Resolves once we know whether voice exists here. */
  readonly ready: Promise<boolean>;

  constructor(private ev: VoiceEvents) {
    const t0 = performance.now();
    this.ready = this.find().then((ear) => {
      this.finding = false;
      this.how += ` ${Math.round(performance.now() - t0)}ms`;
      this.ear = ear;
      if (ear) {
        ear.partial = (t) => { this.live = t; this.ev.onHeard((this.said + ' ' + t).trim()); };
        ear.final = (t) => { this.said = (this.said + ' ' + t).trim(); this.live = ''; this.ev.onHeard(this.said); };
        ear.ended = (reason) => {
          if (this.holding) this.finish(reason);
        };
      }
      return !!ear;
    });
  }

  private async find(): Promise<Ear | null> {
    const rt = (globalThis as { claude?: { use?: (n: string) => Promise<unknown> } }).claude;
    if (typeof rt?.use === 'function') {
      // Inside Claude the platform's dictation; its answer can take a minute or more (it resolves
      // null when this view has none). Waiting only 15 s gave up too early (v0.42.1).
      const d = await Promise.race([rt.use('dictation').catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 120_000))]);
      if (d && typeof (d as Dictation).start === 'function') { this.how = 'dictation'; return dictationEar(d as Dictation); }
      // Claude has no dictation in this view (an installed-app window, the panel beside a chat): the browser's own
      // recognition cannot have the microphone inside Claude's frame either, and trying it only
      // said "you did not allow the microphone" (v0.42.1). Say where voice works instead.
      this.how = 'none-in-claude';
      this.whyNot = 'not_here';
      return null;
    }
    // Outside Claude, or Claude has no dictation in this view: the browser's own speech
    // recognition if it has one (it may still be refused the microphone inside a frame).
    const w = globalThis as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const Rec = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    this.how = Rec ? 'browser' : 'none';
    return Rec ? browserEar(Rec) : null;
  }

  get available(): boolean {
    return !!this.ear && this.failedFor !== 'unavailable' && this.failedFor !== 'not_granted';
  }

  get listening(): boolean {
    return this.holding;
  }

  /** Call straight from the key press or click (nothing awaited before it). */
  begin(): void {
    if (this.holding) return;
    if (!this.ear) return this.ev.onTrouble(voiceTrouble(this.finding ? 'preparing' : this.whyNot));
    if (this.failedFor === 'not_granted' || this.failedFor === 'unavailable') return this.ev.onTrouble(voiceTrouble(this.failedFor));
    this.holding = true;
    this.cancelled = false;
    this.said = '';
    this.live = '';
    this.ev.onListen(true);
    this.ear.start().catch((e: { code?: string }) => this.finish(e?.code ?? 'upstream_error'));
  }

  /** Let go: wait for the last words, then hand over what was said. */
  async end(cancel = false): Promise<void> {
    if (!this.holding) return;
    this.cancelled = cancel;
    try {
      await this.ear?.stop();
    } catch {
      // stop never matters for the words already heard
    }
    this.finish('stopped');
  }

  private finish(reason: string): void {
    if (!this.holding) return;
    this.holding = false;
    this.ev.onListen(false);
    const text = this.cancelled ? '' : (this.said + ' ' + this.live).trim();
    this.said = '';
    this.live = '';
    const msg = voiceTrouble(reason);
    if (msg) {
      this.failedFor = reason;
      this.ev.onTrouble(msg);
    }
    this.ev.onDone(text);
  }
}

/**
 * Who a spoken order is for: a teammate named at the start ("北分隊，守住 C 點" goes to 北分隊,
 * without the name), else the last one spoken to, else the first.
 */
export function routeSpoken<T extends { key: string; names: string[] }>(text: string, to: T[], last: string | null): { target: T; text: string } | null {
  if (!to.length) return null;
  const clean = text.trim();
  const norm = (s: string) => s.replace(/[\s，,。.:：、!！]/g, '').toLowerCase();
  const head = norm(clean);
  let best: { t: T; len: number } | null = null;
  for (const t of to)
    for (const n of t.names) {
      const k = norm(n);
      if (k && head.startsWith(k) && (!best || k.length > best.len)) best = { t, len: k.length };
    }
  if (best) {
    // Drop the name (counting only the letters that matched) and the comma after it.
    let i = 0, seen = 0;
    while (i < clean.length && seen < best.len) {
      if (norm(clean[i]!)) seen++;
      i++;
    }
    return { target: best.t, text: clean.slice(i).replace(/^[\s，,。.:：、!！]+/, '') || clean };
  }
  return { target: to.find((t) => t.key === last) ?? to[0]!, text: clean };
}
