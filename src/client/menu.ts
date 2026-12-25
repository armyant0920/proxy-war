// Main menu (title screen) and the in-game menu, as mature RTS games do it:
// the title screen is where you choose what to do (play, online, LLM match,
// replays, editors, settings); in a match the top bar keeps only what the battle
// needs and everything else sits behind 選單 (F10, or Esc when nothing is selected).
// Buttons carry data-action and are handled by the App like every other HUD button.
import { LOGO_HTML } from './logo';
import { esc } from './html';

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


/** The title screen's frame: logo, the main choices, version. The right panel is filled per choice. */
export function mainMenuHtml(version: string): string {
  return `<div class="mm-shade"></div>
    <div class="mm-left">
      ${LOGO_HTML}
      <nav class="mm-nav">
        <div class="mm-ask">你想當哪個角色？</div>
        <div class="mm-pair">
          <button data-action="mmSquad" class="mm-role"><b>隊員</b>小隊闖關 <span class="mm-test">測試中</span><small>只操作你自己，帶 3 名 AI 隊友闖關</small></button>
          <button data-action="mmArcade" class="mm-pill" title="單局：撐過一波波蟲海再殺去撤離，輸贏都算分數">蟲海<small>爽玩一局</small></button>
        </div>
        <button data-action="mmHeroLanes" class="mm-role"><b>英雄</b>英雄對抗 <span class="mm-test">測試中</span><small>只操作一位英雄：跟著小兵推線、拆塔，打掉對方主堡</small></button>
        <button data-action="mmPlay" class="mm-role mm-primary"><b>指揮官</b>指揮作戰<small>自己蓋基地、帶部隊，對手是電腦</small></button>
        <button data-action="mmWatchAi" class="mm-role"><b>總指揮</b>大戰場 <span class="mm-test">先行版</span><small>你只出計畫和喊話，Claude 替你打整場</small></button>
        <div class="mm-sep"></div>
        <button data-action="mmVsAi">和 Claude 對戰<small>你指揮，對手是 Claude（用你的 Claude 訂閱）</small></button>
        <button data-action="mmDesktop">在 Claude 對話裡指揮<small>用 Claude 桌面版，邊聊邊打</small></button>
        <div class="mm-sep"></div>
        <div class="mm-row">
          <button data-action="mmSettings">設定</button>
          <button data-action="mmHelp">操作說明</button>
          <button data-action="mmReport">回報問題</button>
          <button data-action="mmMore" title="觀看重播、地圖與內容編輯器、進階功能">更多</button>
        </div>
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
  /** Table rows for picking factions ('' when the content has only one). */
  factionRows?: string;
}

/** "開始遊戲": who you play, against what, on which map with which content. */
export function skirmishHtml(c: SkirmishChoices): string {
  const opt = (list: { value: string; name: string }[], cur: string) => list.map((o) => `<option value="${esc(o.value)}" ${o.value === cur ? 'selected' : ''}>${esc(o.name)}</option>`).join('');
  return `<h2>指揮作戰</h2>
    <table class="mm-form">
      <tr><td>你是</td><td>${c.sideNames.map((n, i) => `<label class="mm-side"><input type="radio" name="skSide" value="${i}" ${i === c.side ? 'checked' : ''}><span style="color:${c.sideColors[i]}">●</span> ${esc(n)}</label>`).join(' ')}</td></tr>
      ${c.factionRows ?? ''}
      <tr><td>對手</td><td><select id="skOpp">${opt(c.opponents, c.opponent)}</select></td></tr>
      <tr><td>地圖</td><td><select id="skMap">${opt(c.maps, c.map)}</select>
        <span id="skSeedRow"${c.map === 'random' ? '' : ' hidden'}> 地圖編號 <input id="skSeed" size="10" value="${esc(c.seed)}" placeholder="空白＝每次不同"></span></td></tr>
      <tr${c.contents.length > 1 ? '' : ' hidden'}><td>規則</td><td><select id="skContent">${opt(c.contents, c.content)}</select></td></tr>
    </table>
    <p class="dim">對局中按 F10（或沒有選取東西時按 Esc）打開選單：暫停、重新開始、換對手、匯出重播、回主選單。</p>
    <p><button data-action="skStart" class="mm-go">開始</button> <button data-action="mmBack">返回</button></p>
    <p class="dim">另一種打法：<button data-action="mmHeroVs">英雄隨軍 <span class="mm-test">測試中</span></button> 同樣的戰場，你只操作一位英雄，蓋基地和帶部隊交給副官（電腦或 Claude）。</p>`;
}

export interface HeroVsChoices {
  hero: string;
  heroes: { id: string; name: string; skills: string }[];
  /** Who commands the other side's base and army: the computer (duo: balanced, duoRush: rush) or Claude. */
  opponent: string;
  /** Who commands yours: the computer or Claude. */
  aide: string;
  /** Claude on the player's subscription: true here, false outside Claude, null while still checking. */
  claude: boolean | null;
  gamePageUrl: string;
  touch: boolean;
}

/** "英雄隨軍" (v0.60–v0.62's 英雄對抗; since v0.63 that name is the lane game's): which hero you drive, and who commands each side's base and army (the computer, or Claude on your subscription). */
export function heroVsHtml(c: HeroVsChoices): string {
  // Outside Claude its choices stay in the list, greyed, and the line under the table says where to open the game.
  const claude = (label: string) => (c.claude ? `${label}（用你的訂閱）` : c.claude === null ? `${label}（正在確認能不能使用…）` : `${label}（要在 Claude 裡打開遊戲）`);
  const opt = (value: string, name: string, cur: string, off = false) => `<option value="${value}"${value === cur && !off ? ' selected' : ''}${off ? ' disabled' : ''}>${esc(name)}</option>`;
  const opp = c.claude || c.opponent !== 'claude' ? c.opponent : 'duo';
  const aide = c.claude ? c.aide : 'computer';
  const where = c.claude
    ? '<p class="dim">選了 Claude：用量算在你的 Claude 訂閱；第一次開始時 Claude 會問你是否允許這個遊戲使用，按允許即可。Claude 每隔一小段時間調整一次戰略，中間部隊自己作戰。</p>'
    : c.claude === null
      ? ''
      : `<p class="dim">想讓 Claude 當對手的指揮官或你的副官，要在 Claude 裡打開遊戲：<a class="btn" href="${esc(c.gamePageUrl)}" target="_blank" rel="noopener">在 Claude 打開遊戲</a><br>打開後登入你的 Claude 帳號，再從主選單選「指揮作戰」裡的「英雄隨軍」。現在可以先和電腦打。</p>`;
  return `<h2>英雄隨軍 <span class="mm-test">測試中</span></h2>
    <p>一般對戰的戰場上，你只操作一位英雄。蓋基地、出兵、帶部隊都由我方的<b>副官</b>負責；對面也是一位英雄加一位指揮官。副官和對面的指揮官可以是電腦，也可以是 Claude。打掉對方主堡就贏。</p>
    <table class="mm-form">
      <tr><td>英雄</td><td>${c.heroes.map((h) => `<label class="mm-side"><input type="radio" name="hvHero" value="${esc(h.id)}" ${h.id === c.hero ? 'checked' : ''}> <b>${esc(h.name)}</b> <span class="dim">${esc(h.skills)}</span></label>`).join('<br>')}</td></tr>
      <tr><td>對手的指揮官</td><td><select id="hvOpp">${opt('duo', '電腦（平衡）', opp)}${opt('duoRush', '電腦（快攻）', opp)}${opt('claude', claude('Claude'), opp, !c.claude)}</select><br><span class="dim">對面的英雄一律由電腦操作</span></td></tr>
      <tr><td>你的副官</td><td><select id="hvAide">${opt('computer', '電腦副官', aide)}${opt('claude', claude('Claude 副官'), aide, !c.claude)}</select><br><span class="dim">帶你的基地和部隊，不碰你的英雄。Claude 副官聽得懂你說的話或打的字</span></td></tr>
    </table>
    ${where}
    <ul class="mm-tips">
      ${c.touch ? '<li>左半邊螢幕拖曳：走路。技能、翻滾、佔領在畫面下方的按鈕</li>' : '<li><b>W A S D</b> 走路、<b>空白鍵</b>翻滾（翻滾中不會受傷）、<b>E R</b> 放技能（朝滑鼠的方向）</li>'}
      <li>英雄會自己攻擊射程內的敵人。全隊共享經驗：部隊在別處打贏，你也會升級</li>
      <li>走進還不是我方的據點圈，按「佔領據點」；佔下後副官會來蓋採集點</li>
      <li>「部隊來我這裡」：叫副官把部隊帶過來${c.touch ? '' : '（在戰場上按右鍵可以指定別的地點）'}</li>
    </ul>
    <p><button data-action="hvStart" class="mm-go">開始</button> <button data-action="mmBack">返回</button></p>`;
}

/** Settings: camera scrolling now; the LLM endpoint lives in its own dialog. */
export function settingsHtml(s: Settings): string {
  return `<h2>設定</h2>
    <table class="mm-form">
      <tr><td>邊緣捲動</td><td><label><input type="checkbox" id="stEdge" ${s.edgeScroll ? 'checked' : ''}> 滑鼠推到螢幕邊緣時移動鏡頭</label></td></tr>
      <tr><td>捲動速度</td><td><input type="range" id="stSpeed" min="0.4" max="2.5" step="0.1" value="${s.scrollSpeed}"> <span id="stSpeedV">${s.scrollSpeed.toFixed(1)}×</span></td></tr>
      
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
  /** Units are drawn as models (not the plain shapes). */
  models: boolean;
}

/** The in-game menu (F10). */
export function gameMenuHtml(s: GameMenuState): string {
  return `<h2>選單</h2>
    <div class="gm">
      <button data-action="gmClose" class="gm-wide mm-go">繼續遊戲 <small>Esc</small></button>
      ${s.canRestart && !s.playback ? `<button data-action="restart">重新開始<small>同一張地圖</small></button><button data-action="newMap">換一張新地圖</button>` : ''}
      ${s.local && !s.playback ? `<button data-action="opponent">對手：${esc(s.opponentName)}<small>點一下換下一種</small></button>
        <button data-action="spectate" class="${s.spectate ? 'on' : ''}">觀戰${s.spectate ? '中' : ''}<small>我方也交給電腦</small></button>` : ''}
      ${s.canSwitch ? '<button data-action="switch">切換操控方<small>改操作另一方（練習用）</small></button>' : ''}
      <button data-action="replay">${s.playback ? '匯出／重播…' : '匯出這一局／看重播…'}</button>
      <button data-action="help">操作說明<small>H</small></button>
      <button data-action="report">回報問題<small>複製狀況給 AI 判斷</small></button>
      <button data-action="settingsInGame">設定</button>
      <button data-action="unitLook">單位畫法：${s.models ? '模型' : '圖形'}<small>點一下換成${s.models ? '原本的圖形' : '模型'}</small></button>
    </div>
    <h4>進階</h4>
    <div class="gm">
      ${s.reveal !== null ? `<button data-action="reveal" class="${s.reveal ? 'on' : ''}">看全圖${s.reveal ? '（開）' : ''}<small>練習用：連對手的位置也看得到</small></button>` : ''}
      <button data-action="copySeed" title="複製這張地圖的編號，開始遊戲時填入就能再玩同一張">地圖編號 ${s.seed} ⧉</button>
    </div>
    <p><button data-action="toMenu" class="gm-leave">回主選單<small>${esc(s.leaveLabel)}</small></button></p>`;
}

export type AiMatchKind = 'vsAi' | 'watch';
export interface AiMatchChoices {
  kind: AiMatchKind;
  /** Claude on the player's subscription: true here, false outside Claude, null while still checking. */
  claude: boolean | null;
  tier: { red: string; blue: string };
  /** Blue in 看 AI 對打: another Claude or the computer. */
  blue: 'claude' | 'bot';
  every: number;
  pause: boolean;
  doctrine: { red: string; blue: string };
  gamePageUrl: string;
}

const TIERS: [string, string][] = [['quick', '快速（反應快、比較省用量）'], ['default', '均衡（建議）'], ['complex', '最強（想得最久、最耗用量）']];

/** 和 Claude 對戰／看 AI 對打: everything an everyday player needs, nothing about endpoints or keys. */
export function aiMatchHtml(c: AiMatchChoices): string {
  const title = c.kind === 'vsAi' ? '和 Claude 對戰' : '大戰場（先行版）';
  /** What the title screen calls it (the button to look for). */
  const entry = c.kind === 'vsAi' ? '和 Claude 對戰' : '總指揮 大戰場';
  const what = c.kind === 'vsAi' ? '' : '<p>你是總指揮：只出計畫和喊話，Claude 替你打整場，你在旁邊看、隨時喊話。<b>現在可以</b>：寫下打法、看 Claude 對 Claude（或對電腦）打一場、對任一方喊話。<b>還不行</b>：更大的地圖、多位 AI 參謀分頭帶兵。</p>';
  if (c.claude === null)
    return `<h2>${title}</h2><p>正在確認能不能使用 Claude…</p><p class="dim">通常幾秒內就好。</p><p><button data-action="mmBack">返回</button></p>`;
  if (!c.claude)
    return `<h2>${title}</h2>${what}
      <p>這個模式用你的 Claude 訂閱讓 Claude 上場，要在 Claude 裡打開遊戲才能用。</p>
      <p><a class="btn" href="${esc(c.gamePageUrl)}" target="_blank" rel="noopener">在 Claude 打開遊戲</a></p>
      <p class="dim">打開後登入你的 Claude 帳號，再從主選單選「${entry}」。</p>
      <p class="dim">已經有其他 AI 服務的帳號：主選單「更多」→「其他 AI 服務」。</p>
      <p><button data-action="mmBack">返回</button></p>`;
  const tier = (id: string, cur: string) => `<select id="${id}">${TIERS.map(([v, t]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  const everyOpts = [10, 20, 30, 60].map((v) => `<option value="${v}"${v === c.every ? ' selected' : ''}>${v} 秒</option>`).join('');
  const watch = c.kind === 'watch';
  return `<h2>${title}</h2>
    ${what}
    <p class="dim">${watch ? '右邊會顯示雙方 AI 的想法。' : '你是藍軍，Claude 是紅軍。'}用量算在你的 Claude 訂閱；第一次開始時 Claude 會問你是否允許這個遊戲使用，按允許即可。</p>
    <table class="mm-form">
      ${watch ? `<tr><td style="color:#4da3ff">藍軍</td><td><label><input type="radio" name="aiBlue" value="claude"${c.blue === 'claude' ? ' checked' : ''}> Claude</label> <label><input type="radio" name="aiBlue" value="bot"${c.blue === 'bot' ? ' checked' : ''}> 電腦</label></td></tr>
      <tr class="ai-blue"${c.blue === 'claude' ? '' : ' hidden'}><td>藍軍強度</td><td>${tier('aiTierBlue', c.tier.blue)}</td></tr>` : ''}
      <tr><td style="color:#ff6b57">${watch ? '紅軍強度' : 'Claude 強度'}</td><td>${tier('aiTierRed', c.tier.red)}</td></tr>
      <tr><td>節奏</td><td>Claude 每 <select id="aiEvery">${everyOpts}</select> 調整一次戰略<br><label><input type="checkbox" id="aiPause"${c.pause ? ' checked' : ''}> Claude 思考時暫停遊戲</label></td></tr>
    </table>
    <p class="dim">不暫停時遊戲一直進行，部隊會自己集火、撤退、駐守，Claude 負責大方向；勾選暫停可以看清每一步，但比較慢。</p>
    <details class="mm-more"${c.doctrine.red || (watch && c.doctrine.blue) ? ' open' : ''}><summary>給 AI 的打法（選填）</summary>
      ${watch ? `<p class="ai-blue"${c.blue === 'claude' ? '' : ' hidden'}><span style="color:#4da3ff">藍軍</span><br><textarea id="aiDocBlue" rows="3" maxlength="4000" placeholder="例如：先搶近的兩個點，守穩再進攻">${esc(c.doctrine.blue)}</textarea></p>` : ''}
      <p><span style="color:#ff6b57">${watch ? '紅軍' : 'Claude'}</span><br><textarea id="aiDocRed" rows="3" maxlength="4000" placeholder="例如：一開始就猛攻，不要蓋防禦塔">${esc(c.doctrine.red)}</textarea></p>
      <p class="dim">對戰中也可以在右邊的面板對任一方喊話，它下一輪就會看到。</p>
    </details>
    <p><button data-action="aiStart" class="mm-go">開始</button> <button data-action="mmBack">返回</button></p>`;
}

/** 更多: editors and the features that need something installed or set up. */
export function moreHtml(): string {
  return `<h2>更多</h2>
    <div class="gm">
      <button data-action="mmReplay">觀看重播<small>貼上對局，從頭看或接手</small></button>
      <button data-action="mmMapEditor">地圖編輯器<small>畫自己的地圖</small></button>
      <button data-action="mmContentEditor">內容編輯器<small>調整單位、建築與數值</small></button>
    </div>
    <h4>測試中 <span class="mm-test">還在做，可能有問題</span></h4>
    <div class="gm">
      <button data-action="mmHeroLab">英雄測試區<small>操作一個英雄：技能、障礙物、暈眩緩速</small></button>
      <button data-action="mmArtTest">美術測試區<small>用模型做的單位與建築，可以換風格和視角</small></button>
      <button data-action="mmCharEditor">角色編輯器<small>改模型外觀，或請 Claude 做</small></button>
      <button data-action="mmSoundEditor">音效編輯器<small>試聽和改遊戲裡的聲音，或描述給 Claude 做</small></button>
    </div>
    <h4>進階功能</h4>
    <p class="dim">下面這些需要另外安裝程式或準備連線資料，適合熟悉電腦設定的玩家。</p>
    <div class="gm">
      <button data-action="mmLlm">其他 AI 服務<small>用其他公司的 AI，或自己電腦上的模型</small></button>
      <button data-action="mmOnline">區域網路對戰<small>同一個網路裡的朋友，需要有人開主機</small></button>
    </div>
    <p><button data-action="mmBack">返回</button></p>`;
}

/** 在 Claude 對話裡指揮: the Claude desktop extension, step by step for someone who never installed one. */
export function desktopHtml(c: { extensionUrl: string; desktopUrl: string; version: string; servedByExtension: boolean; update: string | null; inClaude: boolean; gamePageUrl: string }): string {
  if (c.servedByExtension)
    return `<h2>在 Claude 對話裡指揮</h2>
      <p>你現在打開的就是擴充套件的遊戲頁面。回到 Claude 桌面版的對話，跟 Claude 說「我們來打一局 proxy-war」或「繼續」，它就會上場。</p>
      ${c.update ? `<p class="me-warn">有新版本 ${esc(c.update)}：<a class="btn" href="${esc(c.extensionUrl)}" target="_blank" rel="noopener">下載新的擴充套件</a>，照下面第 2 步再裝一次就會更新。</p>` : `<p class="dim">擴充套件版本 v${esc(c.version)}。</p>`}
      <p><button data-action="mmBack">返回</button></p>`;
  return `<h2>在 Claude 對話裡指揮</h2>
    <p>讓 Claude 在聊天裡當你的對手：你可以邊打邊問它為什麼這樣走、叫它換打法。需要電腦版的 Claude（Windows 或 Mac）。</p>
    <ol class="steps">
      <li><b>下載擴充套件</b><br><a class="btn" href="${esc(c.extensionUrl)}" target="_blank" rel="noopener">下載 proxy-war 擴充套件</a> <span class="dim">檔名 proxy-war.mcpb，不到 1 MB</span></li>
      <li><b>裝進 Claude 桌面版</b><br>打開 Claude 桌面版 → 左下角你的名字 → <b>設定</b> → <b>桌面應用程式</b> → 「擴充功能」旁的 <b>管理</b>，把下載的 <b>proxy-war.mcpb</b> 拖進那一頁，照畫面按安裝。</li>
      <li><b>開一個新對話，說：</b><br><code class="say">我們來打一局 proxy-war</code> <button data-action="copySay">複製這句</button></li>
      <li><b>開打</b><br>瀏覽器會自動打開遊戲頁面：你是藍軍，Claude 是紅軍。Claude 停下來時，到對話裡說「繼續」。</li>
    </ol>
    <p class="dim">還沒有 Claude 桌面版：<a href="${esc(c.desktopUrl)}" target="_blank" rel="noopener">到 Claude 官網下載</a>。Claude 第一次使用遊戲時會問你是否允許，選允許即可。</p>
    <p class="dim">${c.inClaude ? '只想在這裡和 Claude 對戰（不用安裝）：選主選單的「和 Claude 對戰」。' : `不想安裝：<a href="${esc(c.gamePageUrl)}" target="_blank" rel="noopener">在 Claude 打開遊戲</a>，選「和 Claude 對戰」也能對戰。`}</p>
    <p><button data-action="mmBack">返回</button></p>`;
}

export interface ArtTestChoices {
  /** Model set for the blue and the red side: different sets make it two races at war. */
  sides: [string, string];
  look: string;
  view: 'top' | 'tilt';
  mode: 'watch' | 'play';
}

/** 美術測試區: the battlefield with model-based units and buildings (a test, not the game's final look). */
export function artTestHtml(c: ArtTestChoices & { looks: { id: string; name: string }[]; sets: { id: string; name: string }[]; progress: number | null }): string {
  const pickSet = (id: string, v: string) => `<select id="${id}">${c.sets.map((m) => `<option value="${esc(m.id)}"${m.id === v ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select>`;
  const radio = (name: string, v: string, label: string, on: boolean) => `<label class="mm-side"><input type="radio" name="${name}" value="${v}"${on ? ' checked' : ''}> ${label}</label>`;
  return `<h2>美術測試區 <span class="mm-test">測試中</span></h2>
    <p class="dim">單位和建築換成用角色編輯器做的模型。兵種和玩法都不變；外觀只是測試，世界觀還沒決定。兩邊可以選不同的套組，就像不同種族對戰。「未來戰爭」是同一種風格的一整套；「廢土拾荒」「外星蟲族」照設定稿做；「混搭」是第一版的各種參考圖。</p>
    <table class="mm-form">
      <tr><td>藍軍</td><td>${pickSet('atSide0', c.sides[0])}</td></tr>
      <tr><td>紅軍</td><td>${pickSet('atSide1', c.sides[1])}</td></tr>
      <tr><td>風格</td><td>${c.looks.map((l) => radio('atLook', l.id, l.name, l.id === c.look)).join('')}</td></tr>
      <tr><td>視角</td><td>${radio('atView', 'top', '正上方（現在的樣子）', c.view === 'top')}${radio('atView', 'tilt', '斜角（類似 Dota、暴雪英霸）', c.view === 'tilt')}</td></tr>
      <tr><td>對局</td><td>${radio('atMode', 'watch', '看電腦對打', c.mode === 'watch')}${radio('atMode', 'play', '你對電腦', c.mode === 'play')}</td></tr>
    </table>
    <p class="dim">對局中左上角的「測試」列可以隨時換風格和視角，方便比較。第一次換到某種風格要準備幾秒。</p>
    ${c.progress !== null ? `<p>正在準備模型… ${Math.round(c.progress * 100)}%</p>` : ''}
    <p><button data-action="artStart" class="mm-go"${c.progress !== null ? ' disabled' : ''}>開始</button> <button data-action="mmCharEditor">角色編輯器</button> <button data-action="mmBack">返回</button></p>`;
}
