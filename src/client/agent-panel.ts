// The AI panel beside the game: one section per AI on the player's screen
// (a whole side in an LLM match, or a detachment the player delegated).
// Inputs (guideline, message) are built once per section and survive the
// frequent log updates, so typing is never interrupted.
import type { Commander } from '../llm/commander';

export interface PanelSection {
  key: string;
  title: string;
  color: string;
  /** Model name, or "腳本 bot". */
  subtitle: string;
  commander?: Commander;
  /** Status line for a scripted executor. */
  scriptStatus?: () => string;
  /** Editable guideline (delegated detachments). */
  guideline?: string;
  canTell: boolean;
  canRecall: boolean;
  /** Show only the status, not what it thinks (the player's opponent). */
  hideLog?: boolean;
  note?: string;
}

export interface PanelHandlers {
  tell(key: string, text: string): void;
  guideline(key: string, text: string): void;
  recall(key: string): void;
  close(): void;
  /** Hold-to-talk on a section's 🎙 button: start listening for it / let go. */
  voiceStart?(key: string): void;
  voiceEnd?(): void;
}

const STATUS: Record<string, string> = {
  starting: '準備中', thinking: '正在想…', acting: '正在下令', waiting: '等下一輪', over: '對局結束', stopped: '已停止', error: '停下來了',
};

export class AgentPanel {
  private shape = '';
  private sections: PanelSection[] = [];
  private logShown = new Map<string, string>();

  constructor(private root: HTMLElement, private h: PanelHandlers) {
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button[data-p]') as HTMLButtonElement | null;
      if (!b) return;
      const sec = b.closest('[data-key]') as HTMLElement | null;
      const key = sec?.dataset.key ?? '';
      const p = b.dataset.p;
      if (p === 'close') this.h.close();
      else if (p === 'fold') {
        // Fold to the status lines: the battlefield (and 思考紀錄 below) get the room.
        this.root.classList.toggle('folded');
        b.textContent = this.root.classList.contains('folded') ? '展開' : '收合';
      }
      else if (p === 'recall') this.h.recall(key);
      else if (p === 'tell') this.sendTell(sec!);
      else if (p === 'guide') {
        const ta = sec!.querySelector('textarea') as HTMLTextAreaElement;
        this.h.guideline(key, ta.value);
        ta.dataset.saved = ta.value;
        this.markGuide(ta);
      }
    });
    // 🎙: hold to talk, let go to send (pointer events, so it works with a mouse and a finger).
    root.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest('button[data-p=mic]') as HTMLButtonElement | null;
      if (!b) return;
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      this.h.voiceStart?.((b.closest('[data-key]') as HTMLElement).dataset.key!);
    });
    const micUp = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest('button[data-p=mic]')) this.h.voiceEnd?.();
    };
    root.addEventListener('pointerup', micUp);
    root.addEventListener('pointercancel', micUp);
    root.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement;
      // Typing in a box never reaches the game's hotkeys; a focused button (收合, 送出) does not swallow them.
      if (t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA') return;
      e.stopPropagation();
      if (e.key === 'Enter' && t.tagName === 'INPUT' && t.closest('.llm-tell')) this.sendTell(t.closest('[data-key]') as HTMLElement);
    });
    root.addEventListener('input', (e) => {
      const t = e.target as HTMLElement;
      if (t.tagName === 'TEXTAREA') this.markGuide(t as HTMLTextAreaElement);
    });
  }

  private sendTell(sec: HTMLElement): void {
    const inp = sec.querySelector('.llm-tell input') as HTMLInputElement;
    const text = inp.value.trim();
    if (!text) return;
    this.h.tell(sec.dataset.key!, text);
    inp.value = '';
    inp.blur(); // back to the game: hotkeys work again
  }
  private markGuide(ta: HTMLTextAreaElement): void {
    const btn = ta.parentElement?.querySelector('button[data-p=guide]') as HTMLButtonElement | null;
    if (btn) btn.disabled = ta.value === ta.dataset.saved;
  }

  /** Show or hide the 🎙 buttons (voice exists here or not). */
  setVoice(on: boolean): void {
    this.root.classList.toggle('voice', on);
  }

  /** Light the 🎙 of the section being listened for. */
  setListening(key: string | null): void {
    this.root.querySelectorAll<HTMLElement>('button[data-p=mic]').forEach((b) => b.classList.toggle('on', !!key && (b.closest('[data-key]') as HTMLElement | null)?.dataset.key === key));
  }

  hide(): void {
    this.root.hidden = true;
    this.shape = '';
  }

  /** Show these sections; rebuilds the frame only when the set of sections changed. */
  show(title: string, closeLabel: string, sections: PanelSection[]): void {
    this.sections = sections;
    this.root.hidden = false;
    const shape = JSON.stringify([title, closeLabel, sections.map((s) => [s.key, s.title, s.subtitle, s.canTell, s.canRecall, s.guideline !== undefined, !!s.commander])]);
    if (shape !== this.shape) {
      // On a small screen the panel starts folded (status lines only): the battlefield comes first.
      if (!this.shape && innerWidth < 900) this.root.classList.add('folded');
      this.shape = shape;
      this.logShown.clear();
      this.root.innerHTML = `<div class="head"><b>${esc(title)}</b><span class="grow"></span><button data-p="fold" title="只留狀態列，讓出畫面">${this.root.classList.contains('folded') ? '展開' : '收合'}</button>${closeLabel ? `<button data-p="close">${esc(closeLabel)}</button>` : ''}</div>${sections.map((s) => this.frame(s)).join('')}`;
    }
    // A guideline changed elsewhere (another device, undo) updates the box unless the player is editing it.
    for (const s of sections) {
      if (s.guideline === undefined) continue;
      const ta = this.root.querySelector(`[data-key="${CSS.escape(s.key)}"] textarea`) as HTMLTextAreaElement | null;
      if (ta && ta.dataset.saved !== s.guideline && ta.value === ta.dataset.saved) {
        ta.value = s.guideline;
        ta.dataset.saved = s.guideline;
        this.markGuide(ta);
      }
    }
    this.update();
  }

  private frame(s: PanelSection): string {
    return `<div class="llm-side" data-key="${esc(s.key)}">
      <div class="head"><b style="color:${s.color}">${esc(s.title)}</b> <span class="dim">${esc(s.subtitle)}</span> <span class="llm-st" data-d="st"></span><span class="grow"></span>${s.canRecall ? '<button data-p="recall" title="停止這個 AI，單位回到你手上">收回</button>' : ''}</div>
      <div class="dim" data-d="meta"></div>
      ${s.guideline !== undefined ? `<details class="llm-guide"${s.guideline ? '' : ' open'}><summary>準則</summary><textarea rows="3" data-saved="${esc(s.guideline)}" placeholder="例如：守住 C 點，不要追過河；血少就退回據點">${esc(s.guideline)}</textarea><button data-p="guide" disabled>更新準則</button></details>` : ''}
      ${s.commander && !s.hideLog ? '<div class="llm-log" data-d="log"></div>' : ''}
      ${s.canTell ? '<div class="llm-tell"><input placeholder="對它喊話，例如：該加蓋兵營了" maxlength="600"><button data-p="mic" class="mic" title="按住說話，放開送出（鍵盤：按住 V）">🎙</button><button data-p="tell">送出</button></div>' : ''}
    </div>`;
  }

  /** Refresh status, counters and logs (cheap; called on every AI update). */
  update(): void {
    if (this.root.hidden) return;
    const per = this.sections.length > 1 ? 14 : 40;
    for (const s of this.sections) {
      const el = this.root.querySelector(`[data-key="${CSS.escape(s.key)}"]`) as HTMLElement | null;
      if (!el) continue;
      const c = s.commander;
      const st = el.querySelector('[data-d=st]') as HTMLElement;
      const meta = el.querySelector('[data-d=meta]') as HTMLElement;
      const log = el.querySelector('[data-d=log]') as HTMLElement | null;
      if (c) {
        set(st, STATUS[c.status] ?? c.status, `llm-st llm-${c.status}`);
        const usage = c.subscription
          ? '用你的 Claude 訂閱'
          : `用量：送出 ${c.tokens.input.toLocaleString()}／回覆 ${c.tokens.output.toLocaleString()}`;
        set(meta, `第 ${c.turns} 輪・${usage}${s.note ? `・${s.note}` : ''}`);
        const html = c.log.slice(-per).map((e) => `<div class="llm-${e.kind}">${esc(e.text)}</div>`).join('');
        if (log && this.logShown.get(s.key) !== html) {
          const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 30;
          log.innerHTML = html;
          this.logShown.set(s.key, html);
          if (atBottom || !log.dataset.seen) log.scrollTop = log.scrollHeight;
          log.dataset.seen = '1';
        }
      } else {
        set(st, '執行中', 'llm-st llm-waiting');
        set(meta, s.scriptStatus?.() ?? '');
      }
    }
  }
}

/** Write only when it changed (this runs several times a second). */
function set(el: HTMLElement, text: string, cls?: string): void {
  if (el.textContent !== text) el.textContent = text;
  if (cls !== undefined && el.className !== cls) el.className = cls;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
