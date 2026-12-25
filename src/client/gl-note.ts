// The 3D layer is not there (v0.60.1): the browser would not give the page a 3D surface, or took
// it away. The game goes on with flat pictures; this says so in plain words, with what to try,
// instead of leaving the player to wonder where the models went.
import { esc } from './html';

const TEXT = {
  none: '這個瀏覽器現在沒辦法顯示 3D 角色，先用平面圖示代替，玩法不受影響。',
  lost: '3D 畫面被瀏覽器暫時收走了，先用平面圖示代替；通常幾秒內會自己回來。',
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
