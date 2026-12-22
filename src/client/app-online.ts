// Online play: rooms on a proxy-war server (docs/protocol.md「大廳」). Joining, the 線上對戰 dialog,
// the waiting lobby, the top bar's room label and what to show when the connection is lost.
import { STYLES } from '../bots/scripted';
import type { MapSource } from '../maps/format';
import type { App } from './main';
import { overlay, overlayCard } from './dom';
import { esc } from './html';
import { createRoom, fetchInfo, mixedContentBlocked, normalizeBase, OnlineError, wsUrl, type RoomSummary } from './online';
import type { ServerInfo } from './remote';
import { seatStatus } from './status';
import { fmtTime } from './text';
import { PLAYER_NAMES, playerColor } from './view';

/** The online flows of one App. Which room we are in stays on the App (`app.online`); this keeps the dialog's state. */
export class OnlineRooms {
  constructor(private readonly app: App) {}

  lobbyBase = '';
  lobbyInfo: ServerInfo | null = null;
  lobbyNote = '';

  /** Join a room on a server as a player (or watch it from one side). */
  joinRoom(base: string, code: string, role: 'human' | 'spectator' = 'human', seat?: number): void {
    this.app.exitMenu();
    this.app.leaveLlmMatch(false);
    this.app.leaveCoop();
    if (this.app.remote) this.app.remote.close();
    overlay.classList.remove('show');
    this.app.gameMenuOpen = false;
    this.app.online = { base, code };
    try { localStorage.setItem('pw-host', base); } catch { /* no storage */ }
    this.app.goRemote(wsUrl(base, code), role, seat);
  }

  /** Leave the room and go back to the title screen. */
  leaveOnline(): void {
    if (!this.app.online) return;
    this.app.enterMenu();
    this.app.toast('已離開房間');
  }

  /** The 線上對戰 dialog: the host's address, its rooms, and the form to make one. */
  openOnlineDialog(base?: string, info?: ServerInfo): void {
    if (base !== undefined) this.lobbyBase = base;
    if (info) this.lobbyInfo = info;
    if (!this.lobbyBase) {
      try { this.lobbyBase = localStorage.getItem('pw-host') ?? ''; } catch { /* no storage */ }
    }
    const i = this.lobbyInfo;
    const blocked = this.lobbyBase && mixedContentBlocked(this.lobbyBase);
    const seatName = (s: RoomSummary['seats'][number]) => (s.kind === 'bot' ? `電腦（${esc(STYLES[s.style ?? '']?.name ?? s.style ?? '')}）` : s.kind === 'agent' ? 'Claude 或其他 AI' : '玩家') + (s.kind !== 'bot' && !s.taken ? '<span class="dim">（空位）</span>' : '');
    const status = (r: RoomSummary) => (r.over ? `已結束${r.winner !== null ? `（${PLAYER_NAMES[r.winner]}勝）` : ''}` : r.started ? `進行中 ${fmtTime(r.tick)}` : '等待玩家');
    const rooms = i
      ? i.rooms.length
        ? i.rooms.map((r) => `<div class="lobby-room"><div><b>${esc(r.name)}</b> <code>${esc(r.code)}</code> <span class="dim">${status(r)}${r.map ? `・地圖 ${esc(r.map)}` : ''}${r.content ? `・內容 ${esc(r.content)}` : ''}${r.window ? `・決策窗口 ${r.window} 秒` : ''}${r.spectators ? `・${r.spectators} 人觀戰` : ''}</span></div>
            <div>${r.seats.map((s, k) => `<span style="color:${playerColor(k)}">${PLAYER_NAMES[k]}</span> ${seatName(s)}`).join(' vs ')}</div>
            <div>${r.seats.map((s, k) => (s.kind === 'human' && !s.taken && !r.over ? `<button data-action="onlineJoin" data-code="${esc(r.code)}" data-seat="${k}">加入${PLAYER_NAMES[k]}</button>` : '')).join(' ')}
              ${r.seats.map((_, k) => `<button data-action="onlineWatch" data-code="${esc(r.code)}" data-seat="${k}">觀戰（${PLAYER_NAMES[k]}視角）</button>`).join(' ')}</div></div>`).join('')
        : '<p class="dim">這台主機還沒有房間，在下面建立一個。</p>'
      : '';
    const kinds = (def: string) => [['you', '你'], ['human', '人類（等朋友加入）'], ...((i?.styles ?? ['balanced', 'rush']).map((st) => [esc(`bot:${st}`), `電腦（${esc(STYLES[st]?.name ?? st)}）`])), ['agent', 'Claude 或其他 AI（從 Claude 桌面版加入）']]
      .map(([v, t]) => `<option value="${v}" ${v === def ? 'selected' : ''}>${t}</option>`).join('');
    const mapOpt = this.app.customMap?.file ? `<option value="current">目前的地圖「${esc(this.app.customMap.file.name)}」</option>` : '';
    const contentOpt = this.app.customContent ? `<option value="current" selected>目前的內容「${esc(this.app.customContent.source.id === 'default' ? '已修改' : this.app.customContent.name)}」</option>` : '';
    overlayCard.innerHTML = `<h3>線上對戰</h3>
      <p>主機位址 <input id="olBase" size="28" value="${esc(this.lobbyBase.replace(/^http:\/\//, ''))}" placeholder="例如 192.168.1.20:8787"> <button data-action="onlineConnect">連線</button>${i ? ' <button data-action="onlineConnect">重新整理</button>' : ''}</p>
      <p class="dim">開主機：執行主機程式（或 <code>npm run server -- --lobby</code>），它會列出朋友要輸入的位址。${blocked ? '<br><b class="me-bad">在 claude.ai 開的版本不能連到 http 主機，請用下載的單檔 HTML，或直接開主機的網址。</b>' : ''}</p>
      ${this.lobbyNote ? `<p class="me-bad">${this.lobbyNote}</p>` : ''}
      ${i ? `<h4>房間（${i.rooms.length}／${i.maxRooms}）<span class="dim">主機 ${esc(i.build)}</span></h4>${rooms}
      <h4>建立房間</h4>
      <table class="llm-form">
        <tr><td>名稱</td><td><input id="olName" size="20" maxlength="40" placeholder="選填"></td></tr>
        <tr><td style="color:${playerColor(0)}">${PLAYER_NAMES[0]}</td><td><select id="olSeat0">${kinds('you')}</select></td></tr>
        <tr><td style="color:${playerColor(1)}">${PLAYER_NAMES[1]}</td><td><select id="olSeat1">${kinds('human')}</select></td></tr>
        <tr><td>地圖</td><td><select id="olMap">${mapOpt}<option value="random" ${mapOpt ? '' : 'selected'}>隨機產生</option></select></td></tr>
        ${contentOpt ? `<tr><td>內容</td><td><select id="olContent">${contentOpt}<option value="default">預設內容</option></select></td></tr>` : ''}
        <tr><td>時間</td><td><select id="olWindow"><option value="0">即時</option><option value="5">決策窗口 5 秒</option><option value="15">決策窗口 15 秒</option><option value="30">決策窗口 30 秒</option></select> <span class="dim">決策窗口只在有 AI 代理時有意義</span></td></tr>
      </table>
      <p class="dim">兩位以上人類玩家的房間不能暫停、加速或開全圖。</p>
      <p><button data-action="onlineCreate">建立並進入</button> <button data-action="closeOverlay">關閉</button></p>` : '<p><button data-action="closeOverlay">關閉</button></p>'}`;
    overlay.classList.add('show');
  }

  /** Ask the host in the dialog for its rooms, and show them (or why it could not be reached). */
  async onlineConnect(): Promise<void> {
    const input = (overlayCard.querySelector('#olBase') as HTMLInputElement | null)?.value ?? this.lobbyBase;
    const base = normalizeBase(input);
    if (!base) return this.app.toast('請輸入主機位址，例如 192.168.1.20:8787');
    this.lobbyBase = base;
    this.lobbyNote = '';
    try {
      this.lobbyInfo = await fetchInfo(base);
      try { localStorage.setItem('pw-host', base); } catch { /* no storage */ }
    } catch (e) {
      this.lobbyInfo = null;
      this.lobbyNote = esc(e instanceof OnlineError ? `${e.message}${e.details.length ? `：${e.details.join('；')}` : ''}` : (e as Error).message);
    }
    this.openOnlineDialog();
  }

  /** Make the room filled in in the dialog and enter it. */
  async onlineCreate(): Promise<void> {
    const q = <T extends HTMLElement>(id: string) => overlayCard.querySelector('#' + id) as T | null;
    const picks = [q<HTMLSelectElement>('olSeat0')!.value, q<HTMLSelectElement>('olSeat1')!.value];
    if (picks.filter((p) => p === 'you').length > 1) return this.app.toast('「你」只能選一邊');
    const mine = picks.indexOf('you');
    const useMap = q<HTMLSelectElement>('olMap')?.value === 'current' && this.app.customMap?.file;
    const useContent = q<HTMLSelectElement>('olContent')?.value === 'current' && this.app.customContent;
    try {
      const r = await createRoom(this.lobbyBase, {
        name: q<HTMLInputElement>('olName')?.value.trim() || undefined,
        seats: picks.map((p) => (p === 'you' ? 'human' : p)),
        window: Number(q<HTMLSelectElement>('olWindow')?.value ?? 0),
        map: useMap ? (this.app.customMap!.file!.source as MapSource) : undefined,
        content: useContent ? this.app.customContent!.source : undefined,
      });
      const where = this.lobbyInfo?.addresses?.[0] ?? this.lobbyBase.replace(/^https?:\/\//, '');
      this.joinRoom(this.lobbyBase, r.code, mine >= 0 ? 'human' : 'spectator', mine >= 0 ? mine : 0);
      this.app.toast(`房間 ${r.code} 已建立：朋友在主選單「線上對戰」輸入 ${where}，加入 ${r.code}`, 8000);
    } catch (e) {
      this.lobbyNote = esc(e instanceof OnlineError ? `建立失敗：${e.message}${e.details.length ? `（${e.details.slice(0, 3).join('；')}）` : ''}` : (e as Error).message);
      this.openOnlineDialog();
    }
  }

  /** The top bar's line about the room when no side needs a status of its own. */
  onlineLabel(): string {
    const r = this.app.remote!;
    const name = (i: number) => {
      const st = r.seats[i];
      if (!st) return '?';
      return st.kind === 'bot' ? `電腦（${esc(STYLES[st.style ?? '']?.name ?? st.style ?? '')}）` : st.kind === 'agent' ? 'AI' : '玩家';
    };
    if (this.app.online) {
      const name = (i: number) => {
        const st = r.seats[i];
        return !st ? '?' : st.kind === 'bot' ? `電腦（${esc(STYLES[st.style ?? '']?.name ?? st.style ?? '')}）` : st.kind === 'agent' ? 'AI' : i === this.app.pid && !r.spectator ? '你' : '玩家';
      };
      return `<span class="dim" title="房號，朋友在主選單「線上對戰」輸入主機位址後加入">房間 <b>${esc(this.app.online.code)}</b>${r.spectator ? '・觀戰' : ''}：${r.seats.map((_, i) => `${PLAYER_NAMES[i]} ${name(i)}`).join(' vs ')}</span>`;
    }
    if (this.app.coop?.ownRoom) return `<span class="dim" title=""委派後，這場單機遊戲改在頁面內的房間裡跑，AI 分隊和你一起透過閘道下令">單機・AI 分隊 ${this.app.coop.delegates.length} 個</span>`;
    const where = this.app.llm ? '本機' : '線上';
    return `<span class="dim" title="${this.app.llm ? '頁面內的房間：和伺服器同一套規則與閘道' : '伺服器權威模式'}">${where}：${r.seats.map((_, i) => `${PLAYER_NAMES[i]} ${name(i)}`).join(' vs ')}</span>`;
  }

  /** Say so where it cannot be missed, with the way back; the old statuses stop (they would be stale). */
  connectionLost(): void {
    if (this.app.lost) return;
    this.app.lost = true;
    const ext = this.app.serverInfo?.kind === 'extension';
    overlayCard.dataset.kind = 'lost';
    overlayCard.innerHTML = ext
      ? `<h3>這一局已經停止</h3>
        <p>遊戲是由 Claude 桌面版裡的 proxy-war 擴充套件在執行的；它關掉或重新啟動時，這一局就結束了。</p>
        <p>要再玩：打開 Claude 桌面版，在對話裡說「我們來打一局 proxy-war」。瀏覽器會打開新的遊戲頁面，這個分頁可以關掉。</p>
        <p><button data-action="closeOverlay">知道了</button></p>`
      : this.app.online
        ? `<h3>和房間的連線中斷了</h3>
          <p>可能是開房間的電腦關掉了，或網路斷線。</p>
          <p><button data-action="toMenu">回主選單</button></p>`
        : `<h3>這一局已經停止</h3>
          <p>和遊戲的連線中斷了。重新整理這個頁面，或回主選單重新開始。</p>
          <p><button data-action="toMenu">回主選單</button></p>`;
    overlay.classList.add('show');
    this.app.helpShown = true;
  }

  /** While the room waits for players: say who is missing; closes itself when the match starts. */
  showLobby(): void {
    const r = this.app.remote!;
    const key = r.started || !r.welcomeSeen() ? '' : r.waitingFor.join(',');
    if (key === this.app.lobbyShown) return;
    this.app.lobbyShown = key;
    if (!key) {
      if (overlayCard.dataset.kind === 'lobby') overlay.classList.remove('show');
      return;
    }
    overlayCard.dataset.kind = 'lobby';
    const waits = r.waitingFor.map((i) => ({ i, st: r.seats[i] ? seatStatus({ ...r.seats[i]!, connected: false }, { mine: false, sinceMs: 0, windowMode: false, over: false }) : null }));
    overlayCard.innerHTML = `<h3>等${esc(waits.map((w) => w.st?.who ?? '對手').join('、'))}加入</h3>
      <p>你是 <b style="color:${playerColor(this.app.pid)}">${PLAYER_NAMES[this.app.pid]}</b>。對手一加入，遊戲就會自動開始。</p>
      ${waits.map((w) => (w.st?.action ? `<p><b style="color:${playerColor(w.i)}">${PLAYER_NAMES[w.i]}</b>：${esc(w.st.action)}</p>` : '')).join('')}`;
    overlay.classList.add('show');
  }
}
