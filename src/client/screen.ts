// Big screen: the battlefield is hard to read in a small frame beside a chat.
// Full screen needs a click (browsers refuse it otherwise) and some frames
// refuse it anyway; then the player is told where a bigger view is.

/** The game's own page on claude.ai: same game, whole browser tab, Claude on the player's subscription. */
export const GAME_PAGE_URL = 'https://claude.ai/artifact/MvTzjjDvect2xh3r1dyZ5B';

/** The Claude desktop extension, always the newest release. */
export const EXTENSION_URL = 'https://github.com/armyant0920/proxy-war/releases/latest/download/proxy-war.mcpb';
/** Where people get the Claude desktop app. */
export const DESKTOP_APP_URL = 'https://claude.ai/download';
/** The newest release, for the update notice (GitHub's API answers pages from any site). */
export const LATEST_RELEASE_API = 'https://api.github.com/repos/armyant0920/proxy-war/releases/latest';

/** a > b for versions like 0.26.1. */
export function newerVersion(a: string, b: string): boolean {
  const pa = a.replace(/^v/, '').split('.').map(Number);
  const pb = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
}

export function isFullscreen(): boolean {
  return !!document.fullscreenElement;
}

/** Enter or leave full screen. Must run inside a click/press handler. 'refused': this frame or browser does not allow it. */
export async function toggleFullscreen(): Promise<'on' | 'off' | 'refused'> {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return 'off';
    }
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
    else return 'refused';
    return document.fullscreenElement ? 'on' : 'refused';
  } catch {
    return 'refused';
  }
}

/** What to show when full screen was refused: where the player gets a bigger view instead. */
export function bigScreenHelpHtml(inClaude: boolean, touch: boolean): string {
  if (touch && inClaude)
    return `<h3>放大畫面</h3>
      <p>在 Claude App 裡，遊戲不能切換全螢幕。想要全螢幕，可以用手機的瀏覽器（例如 Chrome）打開遊戲，進去後再按一次「全螢幕」。</p>
      <p>不開全螢幕也可以玩：把手機轉成橫向，小隊闖關和英雄測試區上方的按鈕都收在「☰ 選單」裡，戰場會用到整個畫面；兩指開合可以縮放戰場。</p>
      <p><a class="btn" href="${GAME_PAGE_URL}" target="_blank" rel="noopener">用瀏覽器打開遊戲</a> <button data-action="closeOverlay">知道了</button></p>
      <p class="dim">瀏覽器裡一樣用你的 Claude 訂閱。</p>`;
  if (touch)
    return `<h3>放大畫面</h3>
      <p>這個瀏覽器不支援全螢幕（例如 iPhone 的 Safari）。把手機轉成橫向，畫面會用到整個寬度；小隊闖關和英雄測試區上方的按鈕都收在「☰ 選單」裡；兩指開合可以縮放戰場。</p>
      <p><button data-action="closeOverlay">知道了</button></p>`;
  if (inClaude)
    return `<h3>放大畫面</h3>
      <p>這個視窗不允許全螢幕。在新分頁打開遊戲，就會用到整個瀏覽器分頁，進去後再按一次「全螢幕」。</p>
      <p><a class="btn" href="${GAME_PAGE_URL}" target="_blank" rel="noopener">在新分頁打開遊戲</a> <button data-action="closeOverlay">關閉</button></p>
      <p class="dim">新分頁裡一樣用你的 Claude 訂閱。</p>`;
  return `<h3>放大畫面</h3>
    <p>這個瀏覽器不允許這個頁面切換全螢幕。可以按鍵盤的 F11（Mac 是 Control＋Command＋F）讓瀏覽器全螢幕。</p>
    <p><button data-action="closeOverlay">知道了</button></p>`;
}
