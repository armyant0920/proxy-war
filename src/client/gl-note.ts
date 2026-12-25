// The graphics card's 3D surface is not there (v0.60.1): the browser would not give the page
// one, or took it away. The bodies are painted the plain way meanwhile (v0.60.2, `soft-3d.ts`);
// this says so in plain words, with what to try.
import { esc } from './html';

const TEXT = {
  none: '這個瀏覽器現在不讓遊戲用顯示卡畫角色，先改用簡化畫法（比較粗、可能比較慢），玩法不受影響。',
  lost: '顯示卡畫面被瀏覽器暫時收走了，先改用簡化畫法；通常幾秒內會自己回來。',
};
const TRY = '按「再試一次」；還是不行就重新整理頁面，或把瀏覽器整個關掉再開。一直這樣的話，看看瀏覽器設定裡的「硬體加速」（或「圖形加速」）有沒有打開。';

/**
 * Shows, updates or removes the note. `state`: 'ok' removes it. The player can put it away
 * (`data-hl="glnote:close"`); it comes back only if the state changes.
 */
export class GlNote {
  private shown = '';
  private closed = '';

  render(root: HTMLElement, state: 'ok' | 'none' | 'lost'): void {
    const want = state === 'ok' || this.closed === state ? '' : state;
    if (state === 'ok') this.closed = '';
    if (want === this.shown) return;
    this.shown = want;
    let el = root.querySelector('#hlGlNote') as HTMLElement | null;
    if (!want) { el?.remove(); return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'hlGlNote';
      el.className = 'hl-glnote';
      root.appendChild(el);
    }
    el.innerHTML = `<span>${esc(TEXT[want as 'none' | 'lost'])}<small>${esc(TRY)}</small></span><button data-hl="glnote:retry">再試一次</button><button data-hl="glnote:close">知道了</button>`;
  }

  close(state: 'ok' | 'none' | 'lost'): void {
    this.closed = state;
  }
}
