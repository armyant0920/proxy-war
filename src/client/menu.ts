// Main menu (title screen) and the in-game menu, as mature RTS games do it:
// the title screen is where you choose what to do (play, online, LLM match,
// replays, editors, settings); in a match the top bar keeps only what the battle
// needs and everything else sits behind 選單 (F10, or Esc when nothing is selected).
// Buttons carry data-action and are handled by the App like every other HUD button.
import { LOGO_HTML } from './logo';

export interface Settings {
  /** Scroll the map when the mouse is pushed to a screen edge. */
  edgeScroll: boolean;
  /** Camera scroll speed multiplier (edges and arrow keys). */
  scrollSpeed: number;
}
const DEFAULT_SETTINGS: Settings = { edgeScroll: true, scrollSpeed: 1 };

export function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem('pw-settings') ?? '{}') as Partial<Settings>;
    return {
      edgeScroll: typeof s.edgeScroll === 'boolean' ? s.edgeScroll : DEFAULT_SETTINGS.edgeScroll,
      scrollSpeed: typeof s.scrollSpeed === 'number' && s.scrollSpeed >= 0.4 && s.scrollSpeed <= 2.5 ? s.scrollSpeed : DEFAULT_SETTINGS.scrollSpeed,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem('pw-settings', JSON.stringify(s));
  } catch {
    /* no storage */
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** The title screen's frame: logo, the main choices, version. The right panel is filled per choice. */
export function mainMenuHtml(version: string): string {
  return `<div class="mm-shade"></div>
    <div class="mm-left">
      ${LOGO_HTML}
      <nav class="mm-nav">
        <button data-action="mmPlay" class="mm-primary">開始遊戲<small>對 bot、選地圖與內容</small></button>
        <button data-action="mmOnline">線上對戰<small>連到主機，建立或加入房間</small></button>
        <button data-action="mmLlm">LLM 對戰<small>讓你的 LLM 上場，寫戰略、喊話</small></button>
        <button data-action="mmReplay">觀看重播<small>貼上對局，從頭看或接手</small></button>
        <div class="mm-sep"></div>
        <button data-action="mmMapEditor">地圖編輯器</button>
        <button data-action="mmContentEditor">內容編輯器</button>
        <button data-action="mmSettings">設定</button>
        <button data-action="mmHelp">操作說明</button>
      </nav>
      <div class="mm-foot"><button data-action="fullscreen" class="mm-small">全螢幕</button> <claude-share></claude-share> v${esc(version)}・開發中</div>
    </div>
    <div class="mm-panel" id="mmPanel" hidden></div>`;
}

export interface SkirmishChoices {
  side: number;
  opponent: string;
  opponents: { value: string; name: string }[];
  /** Maps to offer: id → name ("random" first). */
  maps: { value: string; name: string }[];
  map: string;
  seed: string;
  contents: { value: string; name: string }[];
  content: string;
  sideNames: string[];
  sideColors: string[];
}

/** "開始遊戲": who you play, against what, on which map with which content. */
export function skirmishHtml(c: SkirmishChoices): string {
  const opt = (list: { value: string; name: string }[], cur: string) => list.map((o) => `<option value="${esc(o.value)}" ${o.value === cur ? 'selected' : ''}>${esc(o.name)}</option>`).join('');
  return `<h2>開始遊戲</h2>
    <table class="mm-form">
      <tr><td>你是</td><td>${c.sideNames.map((n, i) => `<label class="mm-side"><input type="radio" name="skSide" value="${i}" ${i === c.side ? 'checked' : ''}><span style="color:${c.sideColors[i]}">●</span> ${esc(n)}</label>`).join(' ')}</td></tr>
      <tr><td>對手</td><td><select id="skOpp">${opt(c.opponents, c.opponent)}</select></td></tr>
      <tr><td>地圖</td><td><select id="skMap">${opt(c.maps, c.map)}</select>
        <span id="skSeedRow"${c.map === 'random' ? '' : ' hidden'}> 種子 <input id="skSeed" size="10" value="${esc(c.seed)}" placeholder="空白＝隨機"></span></td></tr>
      <tr><td>內容</td><td><select id="skContent">${opt(c.contents, c.content)}</select></td></tr>
    </table>
    <p class="dim">對局中按 F10（或沒有選取東西時按 Esc）打開選單：暫停、重新開始、換對手、匯出重播、回主選單。</p>
    <p><button data-action="skStart" class="mm-go">開始</button> <button data-action="mmBack">返回</button></p>`;
}

/** Settings: camera scrolling now; the LLM endpoint lives in its own dialog. */
export function settingsHtml(s: Settings): string {
  return `<h2>設定</h2>
    <table class="mm-form">
      <tr><td>邊緣捲動</td><td><label><input type="checkbox" id="stEdge" ${s.edgeScroll ? 'checked' : ''}> 滑鼠推到螢幕邊緣時移動鏡頭</label></td></tr>
      <tr><td>捲動速度</td><td><input type="range" id="stSpeed" min="0.4" max="2.5" step="0.1" value="${s.scrollSpeed}"> <span id="stSpeedV">${s.scrollSpeed.toFixed(1)}×</span></td></tr>
      <tr><td>LLM 連線</td><td><button data-action="llmSetup">設定端點與模型…</button> <span class="dim">LLM 對戰、委派分隊共用</span></td></tr>
    </table>
    <p class="dim">設定存在這個瀏覽器。</p>
    <p><button data-action="mmBack">返回</button></p>`;
}

export interface GameMenuState {
  /** Plain single-player game (not online, not a replay). */
  local: boolean;
  /** Restart and new map make sense here (single player, practice rooms, LLM matches). */
  canRestart: boolean;
  playback: boolean;
  opponentName: string;
  spectate: boolean;
  reveal: boolean | null;
  canSwitch: boolean;
  seed: number;
  frameMs: number;
  /** What "回主選單" also does here. */
  leaveLabel: string;
  paused: boolean;
}

/** The in-game menu (F10). */
export function gameMenuHtml(s: GameMenuState): string {
  return `<h2>選單</h2>
    <div class="gm">
      <button data-action="gmClose" class="gm-wide mm-go">繼續遊戲 <small>Esc</small></button>
      ${s.canRestart && !s.playback ? `<button data-action="restart">重新開始<small>同一張地圖</small></button><button data-action="newMap">換一張新地圖</button>` : ''}
      ${s.local && !s.playback ? `<button data-action="opponent">對手：${esc(s.opponentName)}<small>點一下換下一種</small></button>
        <button data-action="spectate" class="${s.spectate ? 'on' : ''}">觀戰${s.spectate ? '中' : ''}<small>我方也交給 bot</small></button>` : ''}
      ${s.canSwitch ? '<button data-action="switch">切換操控方</button>' : ''}
      <button data-action="replay">${s.playback ? '匯出／重播…' : '匯出這一局／看重播…'}</button>
      <button data-action="help">操作說明<small>H</small></button>
      <button data-action="settingsInGame">設定</button>
    </div>
    <h4>除錯</h4>
    <div class="gm">
      ${s.reveal !== null ? `<button data-action="reveal" class="${s.reveal ? 'on' : ''}">全圖${s.reveal ? '（開）' : ''}</button>` : ''}
      <button data-action="copySeed">種子 ${s.seed} ⧉</button>
      <span class="dim gm-note">繪圖 ${Math.max(1, Math.round(s.frameMs))} ms／幀</span>
    </div>
    <p><button data-action="toMenu" class="gm-leave">回主選單<small>${esc(s.leaveLabel)}</small></button></p>`;
}
