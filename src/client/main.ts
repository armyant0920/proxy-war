import './style.css';
import {
  unitDef,
  buildingDef,
  skillDef,
  heroDef,
  TICK_RATE,
  UNEXPLORED,
  createGame,
  observe,
  step,
  type BuildingType,
  type Command,
  type CommandResult,
  type GameState,
  type Observation,
  type ObsBuilding,
  type ObsPoint,
  type UnitType,
  type Content,
  type GameMap,
  type HeroId,
  type Stance,
} from '../sim/index';
import { applyCommand, DEFAULT_CONTENT } from '../sim/index';
import { Renderer, renderMinimap, type Ghost } from './render';
import { claudeApp } from '../llm/claude-app';
import { saveFile } from './save-file';
import { bigScreenHelpHtml, DESKTOP_APP_URL, EXTENSION_URL, GAME_PAGE_URL, isFullscreen, LATEST_RELEASE_API, newerVersion, toggleFullscreen } from './screen';
import { pageAiStatus, seatStatus, type SideStatus } from './status';
import { buildReport } from './report';
import { GestureRecognizer } from './gestures';
import { EXAMPLES, MapEditor } from '../editor/map-editor';
import { aiMatchHtml, artTestHtml, desktopHtml, gameMenuHtml, loadSettings, mainMenuHtml, moreHtml, saveSettings, settingsHtml, skirmishHtml, type AiMatchKind, type ArtTestChoices, type Settings } from './menu';
import type { CharEditor } from './char-editor';
import type { Look } from '../art/rig';
import { allSets } from '../art/sets';
import { esc } from './html';
import { mapFromSource } from '../maps/format';
import { ContentEditor } from '../editor/content-editor';
import { Commander } from '../llm/commander';
import { AgentPanel, type PanelSection } from './agent-panel';
import { Voice, routeSpoken } from './voice';
import { runAgent, type AgentRun } from '../agents/run-agent';
import { DetachmentBot } from '../bots/command';
import { MODES } from '../sim/config';
import type { SeatConfig } from '../gateway/protocol';

/** A detachment the player delegated, and the AI running it (an LLM, or a scripted sub-agent). */
interface Delegate {
  detId: number;
  name: string;
  guideline: string;
  commander?: Commander;
  bot?: AgentRun;
}
import { DEFAULTS, listModels, LlmError, type LlmConfig, type Provider } from '../llm/providers';
import { memoryConnector, type Connector } from '../net/channel';
import { Room } from '../server/room';
import type { MapSource } from '../maps/format';
import { LocalAgents, type LocalSide } from '../bots/local';
import { STYLES, ScriptedBot } from '../bots/scripted';
import {
  BUILD,
  ReplayCursor,
  advanceReplay,
  applyTrailing,
  makeReplay,
  parseReplay,
  replayContent,
  replayMap,
  replayCompatible,
  type LoggedCommand,
  type ReplayFile,
} from '../bots/replay';
import { hashState } from '../sim/index';
import { debugRevealObservation, type DebugObservation } from '../gateway/debug';
import type { NoteEntry } from '../gateway/notes';
import { RemoteLink, detectServer, type ServerInfo } from './remote';
import { createRoom, fetchInfo, mixedContentBlocked, normalizeBase, OnlineError, wsUrl, type RoomSummary } from './online';
import { ART_BAR_HELP, HELP_HTML, orderText, REASON_TEXT, reasonText, SKILL_TEXT, STANCE_TEXT, TALENT_TEXT, watchHelpHtml } from './text';
import { Camera, PLAYER_NAMES, pickEntity, playerColor } from './view';

const TICK_MS = 1000 / TICK_RATE;
/** Art test styles (the ids ArtSkin takes, plus 'classic' for today's shapes). */
const ART_LOOKS = [
  { id: 'classic', name: '原本的圖形' },
  { id: 'toon', name: '卡通描邊' },
  { id: 'lowpoly', name: '低多邊形' },
  { id: 'pixel', name: '像素' },
];
/** Opponent choices, cycled by the topbar button. null = no AI (passive side). */
type Opponent = Exclude<LocalSide, 'human'>;
const OPPONENTS: Opponent[] = ['balanced', 'rush', 'lead', null];
const opponentName = (o: Opponent): string => (o === 'lead' ? '電腦（帶分隊作戰）' : o ? `電腦（${STYLES[o]!.name}）` : '不動的對手（練習用）');


type Mode = { kind: 'normal' } | { kind: 'attackMove' } | { kind: 'guard' } | { kind: 'build'; type: BuildingType } | { kind: 'skill'; slot: number };

document.getElementById('app')!.innerHTML = `
  <div id="topbar"></div>
  <div id="view">
    <canvas id="game"></canvas>
    <div id="debugbanner"></div>
    <div id="sidebanner"></div>
    <div id="toasts"></div>
    <div id="replaybar"></div>
    <div id="arttest" hidden></div>
    <div id="dock"><div id="llmpanel" hidden></div><div id="notes"></div></div>
  </div>
  <div id="bottom">
    <canvas id="minimap" width="220" height="151"></canvas>
    <div id="info"></div>
    <div id="commands"></div>
    <div id="morecue" hidden>▼ 往下捲還有按鈕</div>
  </div>
  <div id="mainmenu" hidden></div>
  <div id="overlay"><div class="card"></div></div>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('game');
const minimap = $<HTMLCanvasElement>('minimap');
const topbar = $('topbar');
topbar.innerHTML = '<span id="stats"></span><span id="sides"></span><span class="grow"></span><span id="controls"></span>';
const sidesEl = $('sides');
const statsEl = $('stats');
const controlsEl = $('controls');
const info = $('info');
const commands = $('commands');
const moreCue = $('morecue');
moreCue.addEventListener('click', () => commands.scrollBy({ top: commands.clientHeight * 0.7, behavior: 'smooth' }));
commands.addEventListener('scroll', () => {
  const more = commands.scrollHeight - commands.scrollTop - commands.clientHeight > 4;
  commands.classList.toggle('more', more);
  moreCue.hidden = !more;
});
const toasts = $('toasts');
const overlay = $('overlay');
const overlayCard = overlay.querySelector('.card') as HTMLElement;
const debugBanner = $('debugbanner');
const sideBanner = $('sidebanner');
const replayBar = $('replaybar');
const notesEl = $('notes');
const llmPanel = $('llmpanel');
const mainMenu = $('mainmenu');
mainMenu.innerHTML = mainMenuHtml(BUILD);
const mmPanel = $('mmPanel');
replayBar.innerHTML = `
  <span class="tag">重播中</span>
  <button data-action="pause" id="rbPlay"></button>
  ${[1, 2, 4, 8].map((v) => `<button data-action="speed" data-v="${v}">${v}×</button>`).join('')}
  <input id="rbSlider" type="range" min="0" value="0" step="20">
  <span id="rbTime"></span>
  <button data-action="takeOver" title="從目前這一刻開始自己操作，電腦接手另一方">接手繼續玩</button>
  <button data-action="exitPlayback">離開重播</button>`;
const rbSlider = $<HTMLInputElement>('rbSlider');

class App {
  state!: GameState;
  seed = 0;
  pid = 0;
  speed = 1;
  paused = false;
  revealAll = false;
  obs!: Observation;
  prev: Observation | null = null;
  acc = 0;
  last = performance.now();
  pending: Command[] = [];
  opponent: Opponent = 'balanced';
  spectate = false;
  /** Decision log collected this game (offline: from the local gateway; replay: from the file). */
  notes: NoteEntry[] = [];
  private notesNext = 0;
  showNotes = false;
  private notesKey = '';
  /** Offline: bots speak through an in-browser gateway, with the same budgets as on the server. */
  local: LocalAgents | null = null;
  /** Every command applied this game (human and bots), for replay export. */
  log: LoggedCommand[] = [];
  /** Watching a replay: commands come from the file, not from the player or bots. */
  playback: { file: ReplayFile; cursor: ReplayCursor } | null = null;
  seeking = false;
  /** Online mode: the server owns the game; we only render its observations. */
  remote: RemoteLink | null = null;
  serverInfo: ServerInfo | null = null;
  needCenter = false;
  lobbyShown = '';
  selection = new Set<number>();
  groups = new Map<number, number[]>();
  mode: Mode = { kind: 'normal' };
  camera = new Camera();
  renderer = new Renderer(canvas, this.camera);
  /** x, y: on the map canvas; wx, wy: in the window (edge scrolling works at the screen edges, over the HUD too). */
  mouse = { x: 0, y: 0, inside: false, wx: -1, wy: -1, inWindow: false };
  /**
   * The pointer left the page through an edge (inside Claude the game is a frame, so pushing
   * the mouse to the edge leaves it): keep scrolling that way until it comes back or the page
   * loses focus. Null when it left elsewhere.
   */
  mouseGone: { dx: number; dy: number } | null = null;
  /** Shift was held on the last HUD click (queue several at once). */
  shiftClick = false;
  drag: { x0: number; y0: number; x1: number; y1: number; button: number } | null = null;
  /** Played with a touch screen (set on the first touch): touch buttons shown, no edge scrolling. */
  touch = false;
  /** Build mode on touch: the first tap puts the ghost there, a second tap on it builds. */
  private touchGhostAt: { x: number; y: number } | null = null;
  pan: { x: number; y: number; cx: number; cy: number } | null = null;
  keys = new Set<string>();
  lastClick = { t: 0, id: -1 };
  lastGroupKey = { t: 0, n: -1 };
  helpShown = false;

  /** A map loaded from a map file (editor or import); undefined = generate from the seed. */
  customMap: GameMap | undefined = undefined;
  private editor: MapEditor | null = null;
  /** Content from the content editor or a replay; undefined = the default pack. Kept across restarts. */
  customContent: Content | undefined = undefined;
  private contentEditor: ContentEditor | null = null;
  // ---- art test (測試中): model sprites, art styles and a tilted camera ----
  artChoice: ArtTestChoices = { sides: ['grim', 'bugs'], look: 'toon', view: 'tilt', mode: 'watch' };
  /** Model sprites being prepared (0..1), or null. */
  artProgress: number | null = null;
  /** The test bar on the battlefield is showing. */
  artOn = false;
  private charEditor: CharEditor | null = null;
  private heroLab: import('./hero-lab').HeroLab | null = null;
  private artJob = 0;
  private pausedBeforeEditor = false;

  openContentEditor(): void {
    this.contentEditor ??= new ContentEditor(
      () => this.state.content,
      () => this.customMap,
      (content) => {
        this.exitMenu();
        this.start((Math.random() * 1e9) | 0, content, this.customMap);
        this.paused = false;
        this.toast(`試玩內容：${content.name}`);
      },
      () => { this.paused = this.pausedBeforeEditor; },
      (msg) => this.toast(msg),
    );
    this.pausedBeforeEditor = this.paused;
    this.paused = true;
    this.contentEditor.open();
  }

  /**
   * Art test: draw units and buildings from model sprites in one style ('classic' = the shapes
   * the game draws today), with the camera straight down or tilted.
   */
  async setArt(look: string, view: 'top' | 'tilt', sides: [string, string] = this.artChoice.sides): Promise<void> {
    const job = ++this.artJob;
    const cam = this.camera;
    const mid = cam.toWorld(cam.viewW / 2, cam.viewH / 2);
    const el = view === 'tilt' ? 50 : 90;
    const tilt = view === 'tilt' ? Math.sin((el * Math.PI) / 180) : 1;
    if (look === 'classic') {
      this.renderer.skin = null;
    } else {
      this.artProgress = 0;
      this.renderArtBar();
      try {
        const [{ ArtSkin }, { loadArtModels }] = await Promise.all([import('../art/bake'), import('./char-editor')]);
        const skin = new ArtSkin(look as Look, el, [playerColor(0), playerColor(1)], sides.map((id) => loadArtModels(id)));
        const content = this.state.content;
        await skin.bake((t) => content.units[t]?.radius ?? 0.35, (k) => {
          if (job !== this.artJob) return;
          this.artProgress = k;
          this.renderArtBar();
          if (this.inMenu && this.menuPanel === 'art') this.showMenuPanel('art');
        });
        if (job !== this.artJob) return;
        this.renderer.skin = skin;
      } catch (e) {
        console.warn('art test', e);
        this.toast('這台電腦的瀏覽器沒辦法準備模型（可能關掉了硬體加速），先用原本的圖形');
        this.renderer.skin = null;
      }
      this.artProgress = null;
    }
    cam.tilt = tilt;
    cam.centerOn(mid.x, mid.y);
    this.artChoice.look = look;
    this.artChoice.view = view;
    this.artChoice.sides = [...sides];
    this.renderArtBar();
    if (this.inMenu && this.menuPanel === 'art') this.showMenuPanel('art');
  }

  /** 美術測試區 → 開始. */
  private async startArtTest(): Promise<void> {
    const pickv = (n: string) => (mmPanel.querySelector(`input[name=${n}]:checked`) as HTMLInputElement | null)?.value;
    const look = pickv('atLook') ?? this.artChoice.look;
    const view = (pickv('atView') ?? this.artChoice.view) as 'top' | 'tilt';
    const side = (i: number) => (mmPanel.querySelector(`#atSide${i}`) as HTMLSelectElement | null)?.value ?? this.artChoice.sides[i]!;
    this.artChoice.sides = [side(0), side(1)];
    this.artChoice.mode = (pickv('atMode') ?? this.artChoice.mode) as 'watch' | 'play';
    await this.setArt(look, view);
    this.exitMenu();
    this.opponent = 'balanced';
    this.start((Math.random() * 1e9) | 0, undefined, undefined);
    if (this.artChoice.mode === 'watch') {
      this.spectate = true;
      this.revealAll = true;
      this.rebuildBots();
    }
    this.camera.zoom = 34;
    this.centerOnHq();
    this.artOn = true;
    this.renderArtBar();
  }

  /** The 測試 bar on the battlefield: switch style and camera during a match. */
  renderArtBar(): void {
    const bar = $<HTMLDivElement>('arttest');
    bar.hidden = !this.artOn || this.inMenu;
    if (bar.hidden) return;
    const sel = (id: string, opts: [string, string][], v: string) => `<select id="${id}"${this.artProgress !== null ? ' disabled' : ''}>${opts.map(([k, n]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
    const sets = allSets().map((m) => [m.id, m.short] as [string, string]);
    bar.innerHTML = `<b>測試</b> 藍軍 ${sel('atBarSet0', sets, this.artChoice.sides[0])} 紅軍 ${sel('atBarSet1', sets, this.artChoice.sides[1])} 風格 ${sel('atBarLook', ART_LOOKS.map((l) => [l.id, l.name]), this.artChoice.look)}
      視角 ${sel('atBarView', [['top', '正上方'], ['tilt', '斜角']], this.artChoice.view)}
      ${this.artProgress !== null ? `<span>準備中 ${Math.round(this.artProgress * 100)}%</span>` : ''}
      <button data-action="mmCharEditor">角色編輯器</button> <button data-action="artEnd" title="回到原本的圖形和視角">結束測試</button>`;
  }

  private soundEditor: import('./sound-editor').SoundEditor | null = null;
  async openSoundEditor(): Promise<void> {
    if (!this.soundEditor) {
      const { SoundEditor } = await import('./sound-editor');
      this.soundEditor = new SoundEditor(() => undefined, (msg) => this.toast(msg));
    }
    this.soundEditor.open();
  }

  async openCharEditor(): Promise<void> {
    if (!this.charEditor) {
      const { CharEditor } = await import('./char-editor');
      this.charEditor = new CharEditor(
        (k, id) => (k === 'units' ? this.state.content.units[id]?.name : this.state.content.buildings[id]?.name) ?? id,
        () => {
          if (this.artChoice.look === 'classic') this.artChoice.look = 'toon';
          // The set just edited goes to the blue side; red keeps its own.
          this.artChoice.sides[0] = this.charEditor?.set ?? this.artChoice.sides[0];
          this.charEditor?.close();
          if (this.inMenu) {
            this.showMenuPanel('art');
            this.toast('改好的模型會用在美術測試區，按「開始」看看');
          } else {
            this.artOn = true;
            void this.setArt(this.artChoice.look, this.artChoice.view).then(() => this.toast('戰場上的模型已更新'));
          }
        },
        () => { this.paused = this.pausedBeforeEditor; },
        (msg) => this.toast(msg),
      );
    }
    this.pausedBeforeEditor = this.paused;
    this.paused = true;
    this.charEditor.open(this.artChoice.sides[0]);
  }

  /** 更多 → 測試中 → 英雄測試區. */
  async openHeroLab(scene: 'lab' | 'squad' = 'lab'): Promise<void> {
    if (!this.heroLab) {
      const { HeroLab } = await import('./hero-lab');
      this.heroLab = new HeroLab(() => { this.paused = this.pausedBeforeEditor; }, (msg) => this.toast(msg));
    }
    this.pausedBeforeEditor = this.paused;
    this.paused = true;
    this.heroLab.open(scene);
  }

  openEditor(): void {
    this.editor ??= new MapEditor(
      () => this.state.content,
      (map) => {
        this.exitMenu();
        this.start((Math.random() * 1e9) | 0, this.customContent, map);
        this.paused = false;
        this.toast(`試玩地圖：${map.file?.name ?? ''}`);
      },
      () => { this.paused = this.pausedBeforeEditor; },
      (msg) => this.toast(msg),
    );
    this.pausedBeforeEditor = this.paused;
    this.paused = true;
    const src = this.customMap?.file?.source as MapSource | undefined;
    this.editor.open(src);
  }

  // ---- main menu (title screen) and the in-game menu (F10) ----
  /** On the title screen: a bot-vs-bot match plays behind it, the HUD is hidden. */
  inMenu = false;
  settings: Settings = loadSettings();
  gameMenuOpen = false;
  private pausedBeforeMenu = false;
  private demoT = 0;
  private demoOverAt = 0;
  /** The main menu's 開始遊戲 choices, kept between visits. */
  private skirmish = { side: 0, opponent: 'balanced', map: 'random', seed: '', content: 'default' };

  /** Back to the title screen from wherever we are (a match, a room, a replay, an LLM match). */
  enterMenu(): void {
    this.closeGameMenu(false);
    this.leaveLlmMatch(false);
    this.leaveCoop();
    if (this.online) {
      this.online = null;
      this.remote?.close();
      this.remote = null;
    }
    this.playback = null;
    overlay.classList.remove('show');
    this.helpShown = false;
    this.inMenu = true;
    document.body.classList.add('in-menu');
    mainMenu.hidden = false;
    mmPanel.hidden = true;
    this.renderArtBar();
    this.startDemo();
  }

  /** Leave the title screen (a match is about to start). */
  exitMenu(): void {
    if (!this.inMenu) return;
    this.inMenu = false;
    document.body.classList.remove('in-menu');
    mainMenu.hidden = true;
    this.spectate = false;
    this.revealAll = false;
    this.speed = 1;
    this.paused = false;
    this.renderer.resize();
    this.renderArtBar();
  }

  /** The battle behind the title screen: both sides scripted bots, the camera drifting over it. */
  private startDemo(): void {
    this.spectate = true;
    this.opponent = 'balanced';
    this.revealAll = true;
    this.paused = false;
    this.speed = 1.5;
    this.demoOverAt = 0;
    this.start((Math.random() * 1e9) | 0, this.customContent, this.customMap);
    // Skip the opening so the title screen shows armies, not workers walking out.
    const until = this.state.tick + 100 * TICK_RATE;
    while (this.state.tick < until && !this.state.over) step(this.state, this.botCommands());
    this.obs = this.observe();
    this.prev = null;
    this.demoFocus = null;
    this.demoLook = 0;
    this.renderer.resize();
  }

  private demoFocus: { x: number; y: number } | null = null;
  private demoLook = 0;
  /** Demo camera: drift toward where the fighting is (or the armies' middle), a little sway on top. */
  private demoCamera(dt: number): void {
    this.demoT += dt / 1000;
    this.demoLook -= dt;
    const m = this.obs.map;
    if (this.demoLook <= 0 || !this.demoFocus) {
      this.demoLook = 2500;
      const units = this.obs.units;
      let sx = 0, sy = 0, n = 0;
      for (const a of units) {
        if (units.some((b) => b.owner !== a.owner && (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y) < 64)) {
          sx += a.x; sy += a.y; n++;
        }
      }
      if (!n) for (const a of units) { sx += a.x; sy += a.y; n++; }
      const target = n ? { x: sx / n, y: sy / n } : { x: m.width / 2, y: m.height / 2 };
      if (!this.demoFocus) this.camera.centerOn(target.x, target.y);
      this.demoFocus = target;
    }
    const t = this.demoT;
    const f = this.demoFocus;
    const cx = this.camera.x + this.camera.viewW / this.camera.zoom / 2;
    const cy = this.camera.y + (this.camera.viewH * this.camera.perPxY) / 2;
    const k = Math.min(1, dt / 2500);
    this.camera.zoom = 24;
    // Sit right of centre: the menu covers the left side of the screen.
    const offX = (this.camera.viewW * 0.14) / this.camera.zoom;
    const tx = f.x - offX + Math.sin(t * 0.21) * 3;
    const ty = f.y + Math.sin(t * 0.17 + 1) * 2;
    this.camera.centerOn(cx + (tx - cx) * k, cy + (ty - cy) * k);
  }

  /** Turn on the whole-map view once the watcher's connection is welcomed. */
  pendingReveal = false;
  /** Which main-menu panel is open (re-drawn when Claude's availability becomes known). */
  menuPanel: string | null = null;

  /** A newer release than this page (checked when the page comes from the desktop extension or a host). */
  update: string | null = null;

  showMenuPanel(kind: 'skirmish' | 'settings' | 'more' | 'desktop' | 'art' | AiMatchKind): void {
    mmPanel.hidden = false;
    this.menuPanel = kind;
    if (kind === 'art') {
      mmPanel.innerHTML = artTestHtml({ ...this.artChoice, looks: ART_LOOKS, sets: allSets(), progress: this.artProgress });
      return;
    }
    if (kind === 'desktop') {
      mmPanel.innerHTML = desktopHtml({ extensionUrl: EXTENSION_URL, desktopUrl: DESKTOP_APP_URL, version: BUILD, servedByExtension: this.serverInfo?.kind === 'extension', update: this.update, inClaude: this.hasClaudeApp === true, gamePageUrl: GAME_PAGE_URL });
      return;
    }
    if (kind === 'settings') {
      mmPanel.innerHTML = settingsHtml(this.settings);
      return;
    }
    if (kind === 'more') {
      mmPanel.innerHTML = moreHtml();
      return;
    }
    if (kind === 'vsAi' || kind === 'watch') {
      const a = loadAiChoices();
      const d = loadLlmSettings().doctrine;
      const docs = { red: d?.red ?? '', blue: d?.blue ?? '' };
      mmPanel.innerHTML = aiMatchHtml({ kind, claude: this.hasClaudeApp, tier: a.tier, blue: a.blue, every: this.llmPace.every, pause: this.llmPace.pause, doctrine: docs, gamePageUrl: GAME_PAGE_URL });
      return;
    }
    const k = this.skirmish;
    const maps = [{ value: 'random', name: '隨機產生' }];
    if (this.customMap?.file) maps.push({ value: 'custom', name: `自訂：${this.customMap.file.name}` });
    EXAMPLES.forEach((m, i) => maps.push({ value: `ex:${i}`, name: `範例：${m.name.replace(/^種子地圖 ?(\d+)/, '標準地圖 $1')}` }));
    const contents = [{ value: 'default', name: '標準' }];
    if (this.customContent) contents.push({ value: 'custom', name: `自訂：${this.customContent.source.id === 'default' ? '已修改的預設內容' : this.customContent.name}` });
    mmPanel.innerHTML = skirmishHtml({
      side: k.side,
      opponent: k.opponent,
      opponents: OPPONENTS.map((o) => ({ value: String(o), name: opponentName(o) })),
      maps,
      map: maps.some((m) => m.value === k.map) ? k.map : 'random',
      seed: k.seed,
      contents,
      content: contents.some((c) => c.value === k.content) ? k.content : 'default',
      sideNames: [PLAYER_NAMES[0]!, PLAYER_NAMES[1]!],
      sideColors: [playerColor(0), playerColor(1)],
    });
  }

  /** 和 Claude 對戰／看 AI 對打 → 開始: Claude on the player's subscription, no endpoint to fill in. */
  private startAiMatch(): void {
    const kind = this.menuPanel === 'watch' ? 'watch' : 'vsAi';
    const q = <T extends HTMLElement>(id: string) => mmPanel.querySelector('#' + id) as T | null;
    const prev = loadAiChoices();
    const blue = kind === 'watch' ? (((mmPanel.querySelector('input[name=aiBlue]:checked') as HTMLInputElement | null)?.value ?? prev.blue) as 'claude' | 'bot') : prev.blue;
    const tier = { red: q<HTMLSelectElement>('aiTierRed')?.value ?? prev.tier.red, blue: q<HTMLSelectElement>('aiTierBlue')?.value ?? prev.tier.blue };
    const every = Math.max(10, Math.min(60, Number(q<HTMLSelectElement>('aiEvery')?.value) || 20));
    const pause = !!q<HTMLInputElement>('aiPause')?.checked;
    const od = loadLlmSettings().doctrine;
    const old = { red: od?.red ?? '', blue: od?.blue ?? '' };
    const doctrine = { red: q<HTMLTextAreaElement>('aiDocRed')?.value.trim() ?? old.red, blue: q<HTMLTextAreaElement>('aiDocBlue')?.value.trim() ?? old.blue };
    this.llmPace = { every, pause };
    try {
      localStorage.setItem('pw-llm-pace', JSON.stringify(this.llmPace));
      localStorage.setItem('pw-ai-match', JSON.stringify({ tier, blue }));
      const s = loadLlmSettings();
      s.doctrine = doctrine;
      localStorage.setItem('pw-llm', JSON.stringify(s));
    } catch {
      // not kept: fine
    }
    const cfg = (t: string): LlmConfig => ({ provider: 'claude', baseUrl: '', apiKey: '', model: t, language: '繁體中文', retries: 2 });
    const vs = kind === 'vsAi' ? 'human' : blue === 'claude' ? 'llm' : 'bot';
    this.startLlmMatch(cfg(tier.red), vs, pause ? every : 0, vs === 'llm' ? cfg(tier.blue) : undefined, { red: doctrine.red, blue: vs === 'llm' ? doctrine.blue : undefined }, every);
  }

  /** 開始遊戲 → 開始. */
  private startSkirmish(): void {
    const q = <T extends HTMLElement>(id: string) => mmPanel.querySelector('#' + id) as T;
    const k = this.skirmish;
    k.side = Number((mmPanel.querySelector('input[name=skSide]:checked') as HTMLInputElement | null)?.value ?? 0);
    k.opponent = q<HTMLSelectElement>('skOpp').value;
    k.map = q<HTMLSelectElement>('skMap').value;
    k.seed = q<HTMLInputElement>('skSeed')?.value.trim() ?? '';
    k.content = q<HTMLSelectElement>('skContent').value;
    let map: GameMap | undefined;
    if (k.map === 'custom') map = this.customMap;
    else if (k.map.startsWith('ex:')) map = mapFromSource(EXAMPLES[Number(k.map.slice(3))]!);
    const content = k.content === 'custom' ? this.customContent : undefined;
    const seedNum = Number(k.seed);
    const seed = k.map === 'random' && k.seed && Number.isInteger(seedNum) && seedNum > 0 ? seedNum : (Math.random() * 1e9) | 0;
    this.exitMenu();
    this.opponent = (OPPONENTS.find((o) => String(o) === k.opponent) ?? 'balanced') as Opponent;
    // Keep the user's custom content/map available for next time even when this match uses the defaults.
    const keepContent = this.customContent;
    const keepMap = this.customMap;
    this.start(seed, content, map);
    if (!content) this.customContent = keepContent;
    if (!map) this.customMap = keepMap;
    if (k.side !== this.pid) {
      this.pid = k.side;
      this.rebuildBots();
      this.obs = this.observe();
      this.centerOnHq();
    }
  }

  openGameMenu(): void {
    if (this.inMenu) return;
    this.gameMenuOpen = true;
    if (!this.remote && !this.paused) {
      this.pausedBeforeMenu = false;
      this.paused = true;
    } else this.pausedBeforeMenu = this.paused;
    this.renderGameMenu();
    overlay.classList.add('show');
  }

  renderGameMenu(): void {
    const local = !this.remote && !this.playback;
    const leave = this.online ? (this.serverInfo?.kind === 'extension' ? '結束這一局' : '離開房間') : this.llm ? '結束對戰' : this.coop?.ownRoom ? '收回 AI 分隊，結束這一局' : this.playback ? '離開重播' : '結束這一局';
    overlayCard.dataset.kind = 'gamemenu';
    overlayCard.innerHTML = gameMenuHtml({
      local,
      canRestart: !this.pvp && !this.lost && !(this.remote?.spectator && this.online),
      playback: !!this.playback,
      opponentName: opponentName(this.opponent),
      spectate: this.spectate,
      reveal: !this.remote || this.remote.debug ? (this.remote ? this.remote.reveal : this.revealAll) : null,
      canSwitch: local,
      seed: this.seed,
      frameMs: this.renderer.frameMs,
      leaveLabel: leave,
      paused: this.paused,
    });
  }

  closeGameMenu(resume = true): void {
    if (!this.gameMenuOpen) return;
    this.gameMenuOpen = false;
    overlay.classList.remove('show');
    delete overlayCard.dataset.kind;
    if (resume && !this.remote) this.paused = this.pausedBeforeMenu;
  }

  start(seed: number, content?: Content, map?: GameMap): void {
    this.seed = seed;
    this.customMap = map;
    this.customContent = content && content.hash !== DEFAULT_CONTENT.hash ? content : undefined;
    this.state = createGame({ seed, content, map });
    this.pid = 0;
    this.selection.clear();
    this.groups.clear();
    this.mode = { kind: 'normal' };
    this.prev = null;
    this.acc = 0;
    this.renderer.reset();
    this.log = [];
    this.notes = [];
    this.playback = null;
    this.rebuildBots();
    this.obs = this.observe();
    this.renderer.resize();
    this.centerOnHq();
    overlay.classList.remove('show');
    this.gameMenuOpen = false;
    const url = new URL(location.href);
    url.searchParams.set('seed', String(seed));
    try {
      history.replaceState(null, '', url);
    } catch {
      /* sandboxed */
    }
  }

  /**
   * Bots play every side the human is not controlling (all sides when
   * spectating), through an in-browser Gateway: same budgets and detachment
   * rules as the server.
   */
  rebuildBots(): void {
    this.notesNext = 0;
    this.local = new LocalAgents(
      this.state,
      this.state.players.map((p): LocalSide => {
        if (p.id === this.pid && !this.spectate) return 'human';
        return this.spectate && p.id === this.pid ? 'balanced' : this.opponent;
      }),
    );
  }

  botCommands(): { player: number; command: Command }[] {
    return this.local ? this.local.commands() : [];
  }

  /** All detachments this view may show: own side always, every side in reveal-all (debug). */
  visibleDetachments(): { owner: number; id: number; name: string; share: number; mission: string; unitIds: number[] }[] {
    const dbg = (this.obs as DebugObservation).debugDetachments;
    if (dbg) return dbg;
    return this.obs.detachments.map((d) => ({ ...d, owner: this.pid }));
  }

  detachmentLabels(): Map<number, string> {
    const m = new Map<number, string>();
    for (const d of this.visibleDetachments()) m.set(d.id, d.name.slice(0, 1).toUpperCase());
    return m;
  }

  /** Switch to online mode: connect to the server that served this page. */
  // ---- online (M5d): rooms on a proxy-war server, this page served by it or opened from disk ----
  /** The server and room we are in (null when playing locally or in an in-page room). */
  online: { base: string; code: string } | null = null;
  private lobbyBase = '';
  private lobbyInfo: ServerInfo | null = null;
  private lobbyNote = '';

  /** Join a room on a server as a player (or watch it from one side). */
  joinRoom(base: string, code: string, role: 'human' | 'spectator' = 'human', seat?: number): void {
    this.exitMenu();
    this.leaveLlmMatch(false);
    this.leaveCoop();
    if (this.remote) this.remote.close();
    overlay.classList.remove('show');
    this.gameMenuOpen = false;
    this.online = { base, code };
    try { localStorage.setItem('pw-host', base); } catch { /* no storage */ }
    this.goRemote(wsUrl(base, code), role, seat);
  }

  leaveOnline(): void {
    if (!this.online) return;
    this.enterMenu();
    this.toast('已離開房間');
  }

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
    const mapOpt = this.customMap?.file ? `<option value="current">目前的地圖「${esc(this.customMap.file.name)}」</option>` : '';
    const contentOpt = this.customContent ? `<option value="current" selected>目前的內容「${esc(this.customContent.source.id === 'default' ? '已修改' : this.customContent.name)}」</option>` : '';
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

  private async onlineConnect(): Promise<void> {
    const input = (overlayCard.querySelector('#olBase') as HTMLInputElement | null)?.value ?? this.lobbyBase;
    const base = normalizeBase(input);
    if (!base) return this.toast('請輸入主機位址，例如 192.168.1.20:8787');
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

  private async onlineCreate(): Promise<void> {
    const q = <T extends HTMLElement>(id: string) => overlayCard.querySelector('#' + id) as T | null;
    const picks = [q<HTMLSelectElement>('olSeat0')!.value, q<HTMLSelectElement>('olSeat1')!.value];
    if (picks.filter((p) => p === 'you').length > 1) return this.toast('「你」只能選一邊');
    const mine = picks.indexOf('you');
    const useMap = q<HTMLSelectElement>('olMap')?.value === 'current' && this.customMap?.file;
    const useContent = q<HTMLSelectElement>('olContent')?.value === 'current' && this.customContent;
    try {
      const r = await createRoom(this.lobbyBase, {
        name: q<HTMLInputElement>('olName')?.value.trim() || undefined,
        seats: picks.map((p) => (p === 'you' ? 'human' : p)),
        window: Number(q<HTMLSelectElement>('olWindow')?.value ?? 0),
        map: useMap ? (this.customMap!.file!.source as MapSource) : undefined,
        content: useContent ? this.customContent!.source : undefined,
      });
      const where = this.lobbyInfo?.addresses?.[0] ?? this.lobbyBase.replace(/^https?:\/\//, '');
      this.joinRoom(this.lobbyBase, r.code, mine >= 0 ? 'human' : 'spectator', mine >= 0 ? mine : 0);
      this.toast(`房間 ${r.code} 已建立：朋友在主選單「線上對戰」輸入 ${where}，加入 ${r.code}`, 8000);
    } catch (e) {
      this.lobbyNote = esc(e instanceof OnlineError ? `建立失敗：${e.message}${e.details.length ? `（${e.details.slice(0, 3).join('；')}）` : ''}` : (e as Error).message);
      this.openOnlineDialog();
    }
  }

  /** Play through a host: the server that served this page, or a Room in this page (local LLM match). */
  goRemote(target: string | Connector, role: 'human' | 'spectator' = 'human', seat?: number): void {
    this.lost = false;
    this.playback = null;
    this.local = null;
    this.remote = new RemoteLink(target, {
      onReject: (reason) => this.toast(reasonText(reason)),
      onReplay: (r) => {
        if (this.replayWaiter) {
          this.replayWaiter(r);
          this.replayWaiter = null;
        } else this.showExport(r);
      },
      onError: (reason, detail) => {
        if (reason === 'NO_ROOM' && this.online) {
          this.enterMenu();
          this.toast('找不到這個房間（可能已經關閉）', 5000);
          return;
        }
        if (reason === 'NOT_ALLOWED' && /two players/.test(detail ?? '') && this.online) {
          this.enterMenu();
          this.toast('兩位玩家對戰中的房間不能觀戰（避免幫其中一方看對手）', 6000);
          return;
        }
        const plain: Record<string, string> = {
          NO_SEAT: '這個座位已經有人，或房間沒有空的人類座位',
          NOT_ALLOWED: '只有正在玩這一局的人可以暫停、重來或看全圖',
          RATE_LIMIT: '操作送得太快，主機先擋下了；稍等一下再試',
        };
        this.toast(plain[reason] ?? `主機拒絕了這個動作（${reason}）`);
      },
      onWelcome: () => {
        this.pid = this.remote!.seat;
        this.seed = this.remote!.seed;
        this.lobbyShown = '';
        // A single-player game handed to an in-page room for delegation goes on where it was.
        if (this.coop?.ownRoom) return;
        this.selection.clear();
        this.needCenter = true;
        overlay.classList.remove('show');
        this.toast(this.llm ? (this.remote!.spectator ? `開始觀戰：${this.llm.vs === 'llm' ? 'Claude 對 Claude' : '電腦對 Claude'}` : `對戰開始，你是${PLAYER_NAMES[this.pid]}`) : `已加入遊戲，你是${PLAYER_NAMES[this.pid]}`);
      },
      onClose: () => { if (!this.llm && !this.coop) this.connectionLost(); },
    }, role, seat);
  }

  // ---- LLM match in this page: a Room runs here, the LLM plays through the same MCP tools and Gateway ----
  llm: { room: Room; commanders: Commander[]; vs: 'human' | 'bot' | 'llm'; computers?: Map<number, AgentRun> } | null = null;

  /** Red is always an LLM; blue is you, a scripted bot, or a second LLM (`blue`). */
  startLlmMatch(cfg: LlmConfig, vs: 'human' | 'bot' | 'llm', windowSec: number, blue?: LlmConfig, doctrine: { red?: string; blue?: string } = {}, every = 20): void {
    this.exitMenu();
    this.leaveLlmMatch(false);
    this.leaveCoop();
    const style = this.opponent === 'rush' ? 'rush' : 'balanced';
    const room = new Room({
      seats: [vs === 'human' ? { kind: 'human' } : vs === 'bot' ? { kind: 'bot', style } : { kind: 'agent' }, { kind: 'agent' }],
      seed: this.seed,
      content: this.state.content,
      map: this.customMap,
      // The whole map is for watching AIs; playing against Claude, the player sees only their side.
      debug: vs !== 'human',
      window: windowSec,
      windowTimeoutMs: 10 * 60 * 1000,
    });
    const update = () => {
      this.renderLlmPanel();
      this.pauseForAi();
    };
    const commanders = [new Commander(cfg, memoryConnector(room, '本機對局'), 1, update, { doctrine: doctrine.red, every })];
    if (vs === 'llm') commanders.unshift(new Commander(blue ?? cfg, memoryConnector(room, '本機對局'), 0, update, { doctrine: doctrine.blue, every }));
    this.llm = { room, commanders, vs };
    this.goRemote(memoryConnector(room, '本機對局'), vs === 'human' ? 'human' : 'spectator');
    // Watching AIs play: the whole map by default (marked on screen; one button back to blue's view).
    this.pendingReveal = vs !== 'human';
    for (const c of commanders) void c.run();
    this.renderLlmPanel();
  }

  /** The game was paused because an AI stopped on a problem (resumes when it plays again). */
  aiPaused = false;

  /** An AI that stopped on a problem (usage limit, permission…) would leave its side idle: hold the game until it is back. */
  pauseForAi(): void {
    const l = this.llm;
    if (!l) return;
    const stuck = l.commanders.some((c) => c.status === 'error');
    if (stuck && !l.room.paused) {
      l.room.setPaused(true);
      this.aiPaused = true;
    } else if (!stuck && this.aiPaused) {
      this.aiPaused = false;
      l.room.setPaused(false);
    }
  }

  /** Claude cannot go on (no permission, account, usage): the computer takes that side so the match can be finished. */
  handToComputer(seat: number): void {
    const l = this.llm;
    const c = l?.commanders.find((x) => x.seat === seat);
    if (!l || !c) return;
    c.stop();
    l.commanders = l.commanders.filter((x) => x !== c);
    l.computers ??= new Map();
    l.computers.set(seat, runAgent(memoryConnector(l.room, '本機對局'), new ScriptedBot(STYLES.balanced!), seat));
    this.toast(`${PLAYER_NAMES[seat]}改由電腦指揮`);
    this.pauseForAi();
    this.renderLlmPanel();
  }

  leaveLlmMatch(restart = true): void {
    this.aiPaused = false;
    for (const r of this.llm?.computers?.values() ?? []) r.stop();
    if (!this.llm) return;
    const { room, commanders } = this.llm;
    this.leaveCoop();
    this.llm = null;
    for (const c of commanders) c.stop();
    room.stop();
    this.remote?.close();
    this.remote = null;
    this.agentPanel.hide();
    if (restart) this.enterMenu();
  }

  /** The AI panel: whole-side LLMs of an LLM match, then the player's delegated detachments. */
  renderLlmPanel(): void {
    const sections: PanelSection[] = [];
    const l = this.llm;
    if (l)
      for (const c of l.commanders)
        sections.push({ key: `seat:${c.seat}`, title: `${PLAYER_NAMES[c.seat]} ${c.subscription ? 'Claude' : 'AI'}`, color: playerColor(c.seat), subtitle: c.subscription ? c.model.replace(/^Claude/, '') : c.model, commander: c, canTell: l.vs !== 'human', canRecall: false, hideLog: l.vs === 'human', note: l.vs === 'human' ? '你的對手：它的計畫不會顯示' : undefined });
    for (const d of this.coop?.delegates ?? []) {
      const det = this.obs.detachments.find((x) => x.id === d.detId);
      sections.push({
        key: `det:${d.detId}`, title: `分隊 ${d.name}`, color: playerColor(this.pid),
        subtitle: d.commander ? d.commander.model : '電腦（看不懂準則）', commander: d.commander,
        scriptStatus: () => `${this.obs.detachments.find((x) => x.id === d.detId)?.unitIds.length ?? 0} 個單位・已下 ${d.bot?.stats.sent ?? 0} 個指令`,
        guideline: det?.mission ?? d.guideline, canTell: !!d.commander, canRecall: true,
      });
    }
    if (!sections.length) return this.agentPanel.hide();
    this.agentPanel.show(l ? (l.vs === 'human' ? '對手' : 'AI 的想法') : 'AI 分隊', l ? '結束對戰' : '全部收回', sections);
  }

  // ---- delegation (M4f): units handed to an AI detachment with a guideline, in real time ----
  /** Delegated detachments and the room they run in: the LLM match's, or one that took over this single-player game. */
  coop: { room: Room; ownRoom: boolean; delegates: Delegate[] } | null = null;
  /** LLM settings from the "LLM 對戰" dialog this session (API key included even when not remembered). */
  llmCfg: LlmConfig | null = null;
  /** LLM match pace: AI strategy updates every this many game seconds; pause the game for them or not. */
  llmPace: { every: number; pause: boolean } = (() => {
    try {
      const v = JSON.parse(localStorage.getItem('pw-llm-pace') ?? 'null') as { every?: unknown; pause?: unknown } | null;
      if (v && typeof v.every === 'number' && typeof v.pause === 'boolean') return { every: v.every, pause: v.pause };
    } catch {
      // no storage here (some embedded views): defaults
    }
    return { every: 20, pause: false };
  })();
  /** Inside a Claude artifact: Claude on the player's subscription is available (null = still checking). */
  hasClaudeApp: boolean | null = null;
  private pendingDelegate: number[] = [];
  private panelAt = 0;
  readonly agentPanel = new AgentPanel(llmPanel, {
    voiceStart: (key) => this.voiceStart(key),
    voiceEnd: () => void this.voice.end(),
    tell: (key, text) => this.panelAgent(key)?.tell(text),
    guideline: (key, text) => this.setGuideline(Number(key.slice(4)), text),
    recall: (key) => this.recall(Number(key.slice(4))),
    close: () => (this.llm ? this.leaveLlmMatch() : this.recallAll()),
  });

  // ---- voice orders: hold V (or a 🎙 button), speak, let go: the words go to an AI teammate ----
  private voiceFor: string | null = null;
  private voiceLast: string | null = null;
  private voiceBubble: HTMLDivElement | null = null;
  readonly voice = new Voice({
    onListen: (on) => {
      this.agentPanel.setListening(on ? this.voiceFor : null);
      this.showVoiceBubble(on ? '' : null);
    },
    onHeard: (t) => this.showVoiceBubble(t),
    onDone: (t) => this.voiceDone(t),
    onTrouble: (msg) => this.toast(msg, 6000),
  });

  /** The AI teammates you can talk to now, with the names you might call them by. */
  private voiceTargets(): { key: string; names: string[]; title: string }[] {
    const out: { key: string; names: string[]; title: string }[] = [];
    const l = this.llm;
    if (l && l.vs !== 'human') for (const c of l.commanders) out.push({ key: `seat:${c.seat}`, names: [PLAYER_NAMES[c.seat]!], title: PLAYER_NAMES[c.seat]! });
    for (const d of this.coop?.delegates ?? [])
      if (d.commander) out.push({ key: `det:${d.detId}`, names: [d.name, `分隊${d.name}`, `${d.name}分隊`], title: `分隊 ${d.name}` });
    return out;
  }

  /** Start listening (from a key press or the 🎙 button); `key` is who it is for, if the button said. */
  voiceStart(key: string | null): void {
    if (!this.voiceTargets().length) {
      this.toast('還沒有能聽你說話的 AI 隊友：先選取單位，按「委派給 AI…」交給 Claude 帶的分隊，就能用語音對它下令。', 6000);
      return;
    }
    this.voiceFor = key;
    this.voice.begin();
  }

  private voiceDone(text: string): void {
    const key = this.voiceFor;
    this.voiceFor = null;
    if (!text) return;
    const targets = this.voiceTargets();
    const r = key ? { target: targets.find((t) => t.key === key), text } : routeSpoken(text, targets, this.voiceLast);
    if (!r?.target) return this.toast('那個 AI 隊友已經不在了，話沒有送出');
    this.panelAgent(r.target.key)?.tell(r.text);
    this.voiceLast = r.target.key;
    this.toast(`已對${r.target.title}說：「${r.text}」`, 3500);
  }

  private showVoiceBubble(text: string | null): void {
    if (text === null) {
      this.voiceBubble?.remove();
      this.voiceBubble = null;
      return;
    }
    if (!this.voiceBubble) {
      this.voiceBubble = document.createElement('div');
      this.voiceBubble.id = 'voiceBubble';
      document.body.appendChild(this.voiceBubble);
    }
    const who = this.voiceFor ? this.voiceTargets().find((t) => t.key === this.voiceFor)?.title : null;
    this.voiceBubble.innerHTML = `<b>🎙 正在聽${who ? `（對${esc(who)}）` : ''}…</b><span>${text ? esc(text) : '說出命令，例如「北分隊，守住 C 點」'}</span><small>放開送出・Esc 取消</small>`;
  }

  private panelAgent(key: string): Commander | undefined {
    if (key.startsWith('seat:')) return this.llm?.commanders.find((c) => c.seat === Number(key.slice(5)));
    return this.coop?.delegates.find((d) => d.detId === Number(key.slice(4)))?.commander;
  }

  /** Watching the computer play both sides in this page (not the title screen's demo battle, not a replay). */
  get watchingHere(): boolean {
    return this.spectate && !this.playback && !this.inMenu;
  }

  /** Delegation works on your own side in a game running in this page (not online, not a replay, not watching). */
  canDelegate(): boolean {
    if (this.playback || this.spectate) return false;
    if (this.remote) return !this.remote.spectator && (!!this.coop || this.llm?.vs === 'human');
    return true;
  }

  /** Stop every delegated AI and, if the room was ours, hand control back to the plain single-player loop. */
  leaveCoop(): void {
    const c = this.coop;
    if (!c) return;
    this.coop = null;
    for (const d of c.delegates) { d.commander?.stop(); d.bot?.stop(); }
    if (c.ownRoom) {
      c.room.stop();
      this.remote?.close();
      this.remote = null;
    }
    this.renderLlmPanel();
  }

  /** The single-player game continues in a Room in this page, so agents can join it through the gateway. */
  private handOverToRoom(): Room {
    const seats: SeatConfig[] = this.state.players.map((p) => (p.id === this.pid ? { kind: 'human' } : { kind: 'bot', style: this.opponent === 'rush' ? 'rush' : 'balanced' }));
    const room = new Room({ seats, resume: { state: this.state, log: this.log }, map: this.customMap, debug: true });
    room.paused = this.paused;
    room.speed = this.speed;
    this.goRemote(memoryConnector(room, '本機對局'), 'human');
    return room;
  }

  openDelegateDialog(): void {
    const ids = this.pendingDelegate.length && overlay.classList.contains('show') ? this.pendingDelegate : this.selectedUnits().map((u) => u.id);
    if (!ids.length) return this.toast('先選取要委派的單位');
    if ((this.coop?.delegates.length ?? 0) >= MODES[this.obs.mode]!.maxAgentsPerSide) return this.toast(`最多 ${MODES[this.obs.mode]!.maxAgentsPerSide} 個 AI 分隊`);
    this.pendingDelegate = ids;
    const cfg = this.llmCfg ?? (this.hasClaudeApp ? { provider: 'claude' as const, baseUrl: '', apiKey: '', model: loadAiChoices().tier.red, language: '繁體中文', retries: 2 } : cfgFromSaved());
    let n = (this.coop?.delegates.length ?? 0) + 1;
    while (this.obs.detachments.some((d) => d.name === `分隊${n}`)) n++;
    overlayCard.innerHTML = `<h3>委派給 AI</h3>
      <p class="dim">把選取的 ${ids.length} 個單位交給一個 AI 分隊。遊戲不暫停：AI 照自己的速度下令，兩次下令之間單位依姿態自主行動。你的英雄和其他單位照常由你操作；準則、喊話、收回都在右側面板。</p>
      <table class="llm-form">
        <tr><td>分隊名稱</td><td><input id="dgName" value="分隊${n}" maxlength="24" size="16"></td></tr>
        <tr><td>準則</td><td><textarea id="dgGuide" rows="4" cols="46" maxlength="600" placeholder="例如：守住 C 點，不要追過河；血少就退回據點。之後可以隨時修改。"></textarea></td></tr>
        <tr><td>執行者</td><td>
          <label><input type="radio" name="dgKind" value="llm" ${cfg ? 'checked' : 'disabled'}> ${cfg?.provider === 'claude' ? 'Claude（用你的訂閱）' : cfg ? `AI（${esc(cfg.model)}）` : 'Claude（要在 Claude 裡打開遊戲）'}</label><br>
          <label><input type="radio" name="dgKind" value="bot" ${cfg ? '' : 'checked'}> 電腦：照固定打法先占附近據點再進攻，看不懂你寫的準則</label></td></tr>
      </table>
      <p><button data-action="delegateGo">委派</button> <button data-action="closeOverlay">取消</button></p>`;
    overlay.classList.add('show');
    (overlayCard.querySelector('#dgGuide') as HTMLTextAreaElement).focus();
  }

  private delegateGo(): void {
    const q = <T extends HTMLElement>(id: string) => overlayCard.querySelector('#' + id) as T;
    const name = q<HTMLInputElement>('dgName').value.trim();
    const guide = q<HTMLTextAreaElement>('dgGuide').value.trim();
    const kind = (overlayCard.querySelector('input[name=dgKind]:checked') as HTMLInputElement | null)?.value as 'llm' | 'bot' | undefined;
    if (!name) return this.toast('請填分隊名稱');
    if (this.obs.detachments.some((d) => d.name === name)) return this.toast('已經有同名的分隊');
    if (!kind) return this.toast('請選執行者');
    const cfg = kind === 'llm' ? (this.llmCfg ?? (this.hasClaudeApp ? { provider: 'claude' as const, baseUrl: '', apiKey: '', model: loadAiChoices().tier.red, language: '繁體中文', retries: 2 } : cfgFromSaved())) : null;
    if (kind === 'llm' && !cfg) return this.toast('交給 Claude 要在 Claude 裡打開遊戲');
    const ids = this.pendingDelegate;
    this.pendingDelegate = [];
    overlay.classList.remove('show');
    void this.startDelegate(ids, name, guide, cfg);
  }

  private async startDelegate(ids: number[], name: string, guideline: string, cfg: LlmConfig | null): Promise<void> {
    if (!this.coop) {
      const room = this.llm?.vs === 'human' ? this.llm.room : this.handOverToRoom();
      this.coop = { room, ownRoom: !this.llm, delegates: [] };
    }
    const coop = this.coop;
    const until = async <T>(get: () => T | undefined | false, ms = 5000): Promise<T | undefined> => {
      for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 30))) {
        const v = get();
        if (v) return v;
      }
      return undefined;
    };
    if (!(await until(() => this.remote?.welcomeSeen() && this.remote.obs))) return this.toast('委派失敗：連不上頁面內的對局');
    // Each detachment gets an even share of the side's agent order budget (your own orders are not affected).
    const share = Math.floor(100 / (this.obs.detachments.length + 1));
    for (const d of this.obs.detachments) this.send({ type: 'updateDetachment', detachmentId: d.id, share });
    this.send({ type: 'createDetachment', name, unitIds: ids, share, mission: guideline });
    const det = await until(() => this.obs.detachments.find((d) => d.name === name));
    if (!det || this.coop !== coop) return this.toast('委派失敗：分隊沒有建立起來');
    const conn = memoryConnector(coop.room, '本機對局');
    const d: Delegate = { detId: det.id, name, guideline };
    if (cfg) {
      d.commander = new Commander(cfg, conn, this.pid, () => this.renderLlmPanel(), { detachment: det.id });
      void d.commander.run();
    } else {
      const units = this.obs.units.filter((u) => ids.includes(u.id));
      const y = units.reduce((a, u) => a + u.y, 0) / Math.max(1, units.length);
      d.bot = runAgent(conn, new DetachmentBot(y < this.obs.map.height / 2 ? 'north' : 'south'), this.pid, det.id);
      d.bot.done.catch(() => this.toast(`分隊「${name}」的電腦指揮停下來了，可以在右側面板收回`));
    }
    coop.delegates.push(d);
    this.renderLlmPanel();
    this.toast(`已把 ${ids.length} 個單位交給「${name}」${cfg ? '' : '（電腦指揮）'}`);
  }

  setGuideline(detId: number, text: string): void {
    const d = this.coop?.delegates.find((x) => x.detId === detId);
    if (!d) return;
    d.guideline = text;
    this.send({ type: 'updateDetachment', detachmentId: detId, mission: text });
    d.commander?.missionChanged(text);
    if (!d.commander) this.toast('已更新準則（電腦看不懂準則，只有 Claude 會照著做）');
  }

  /** Stop a detachment's AI and give its units back. */
  recall(detId: number): void {
    const c = this.coop;
    const i = c?.delegates.findIndex((x) => x.detId === detId) ?? -1;
    if (!c || i < 0) return;
    const [d] = c.delegates.splice(i, 1);
    d!.commander?.stop();
    d!.bot?.stop();
    this.send({ type: 'disbandDetachment', detachmentId: detId });
    const rest = this.obs.detachments.filter((x) => x.id !== detId);
    for (const x of rest) this.send({ type: 'updateDetachment', detachmentId: x.id, share: Math.floor(100 / rest.length) });
    this.renderLlmPanel();
    this.toast(`已收回「${d!.name}」，單位回到你手上`);
  }

  recallAll(): void {
    for (const d of [...(this.coop?.delegates ?? [])]) this.recall(d.detId);
  }

  /** setup = opened from the delegate dialog: only the endpoint matters, "儲存" returns there. */
  openLlmDialog(setup = false): void {
    const saved = loadLlmSettings();
    const appOk = this.hasClaudeApp === true;
    overlayCard.innerHTML = `<h3>${setup ? 'LLM 設定' : 'LLM 對戰'}</h3>
      <p class="dim">LLM 透過和 Claude 桌面版一樣的工具、預算與決策窗口下場（紅軍是 LLM；藍軍可以是你、腳本 bot 或另一個 LLM）。</p>
      <table class="llm-form">
        <tr><td>供應商</td><td><select id="llmProv"><option value="claude"${appOk ? '' : ' disabled'}>Claude（你的 Claude 訂閱，不用 API key）${appOk ? '' : '：只能在 Claude 裡開啟遊戲時用'}</option><option value="anthropic">Anthropic API（API key，另外計費）</option><option value="openai">OpenAI 相容（Ollama、LM Studio、OpenAI…）</option></select>
          <div id="llmProvNote" class="dim"></div></td></tr>
        <tr id="llmTierRow"><td>模型</td><td><select id="llmTier"><option value="quick">快速（最快、最省用量，判斷較淺）</option><option value="default">均衡</option><option value="complex">最強（最慢、最耗用量）</option></select></td></tr>
        <tr id="llmUrlRow"><td>網址</td><td><input id="llmUrl" size="38"></td></tr>
        <tr id="llmModelRow"><td>模型</td><td><input id="llmModel" size="38" placeholder="例如 claude-sonnet-5-5、qwen2.5:14b"> <button data-action="llmModels" title="向端點查詢可用的模型 id（填好網址和 key 後按）">取得清單</button><div id="llmModelInfo" class="dim"></div></td></tr>
        <tr id="llmKeyRow"><td>API key</td><td><input id="llmKey" type="password" size="38" placeholder="本機 LLM 通常不用"> <label><input id="llmRemember" type="checkbox"> 記在這個瀏覽器</label></td></tr>
        <tr><td>藍軍</td><td><label><input type="radio" name="llmVs" value="human" checked> 你自己</label> <label><input type="radio" name="llmVs" value="bot"> 腳本 bot</label> <label><input type="radio" name="llmVs" value="llm"> 另一個 LLM（同一個端點）</label><span class="dim">　紅軍一律是 LLM</span></td></tr>
        <tr id="llmBlueRow"><td>藍軍模型</td><td><input id="llmBlueModel" size="38" list="llmModelList" placeholder="留空 = 和紅軍同一個模型"></td></tr>
        <tr id="llmMaxRow"><td>最大輸出</td><td><input id="llmMax" type="number" min="512" max="65536" step="512" style="width:6em"> token（思考型模型要給多一點）　逾時 <input id="llmTimeout" type="number" min="30" max="1800" style="width:5em"> 秒</td></tr>
        <tr id="llmThinkRow"><td>思考</td><td><select id="llmThink"><option value="">端點預設</option><option value="off">關閉</option><option value="low">低</option><option value="medium">中</option><option value="high">高</option></select> <span class="dim">關閉送 enable_thinking=false（Qwen3 等）；低／中／高送 reasoning_effort。有沒有生效看面板有無灰色思考。</span></td></tr>
        <tr id="llmExtraRow"><td>額外參數</td><td><input id="llmExtra" size="38" placeholder='JSON，例如 {"chat_template_kwargs":{"enable_thinking":false}}'></td></tr>
        <tr><td>回報語言</td><td><input id="llmLang" size="16" placeholder="留空＝不指定"> <span class="dim">指令理由與戰況回報用的語言，例如 繁體中文、English、日本語。只是要求，模型不一定照做。</span></td></tr>
        <tr class="llm-match"><td>節奏</td><td>AI 大約每 <input id="llmWin" type="number" min="10" max="60" value="${this.llmPace.every}" style="width:4em"> 秒遊戲時間調整一次戰略　<label><input id="llmPause" type="checkbox"${this.llmPace.pause ? ' checked' : ''}> 暫停遊戲等它下完令</label>
          <div class="dim">不暫停（預設）：遊戲一直進行，單位的基本操作由內建戰術負責（集火、血少後撤、駐守），AI 慢一點只影響戰略。暫停：每到時間遊戲停住，等 AI 下完令再繼續（適合慢的模型、或想看清每一步）。</div></td></tr>
        <tr class="llm-match"><td>紅軍戰略</td><td><textarea id="llmDocRed" rows="3" cols="46" maxlength="4000" placeholder="選填：開戰前寫好的打法，例如「先拿近的兩個點，錢超過 500 就加蓋兵營，第 5 分鐘前不要主動進攻」"></textarea></td></tr>
        <tr class="llm-match" id="llmDocBlueRow"><td>藍軍戰略</td><td><textarea id="llmDocBlue" rows="3" cols="46" maxlength="4000" placeholder="選填：藍軍是 LLM 時給它的打法"></textarea></td></tr>
      </table>
      <p class="dim llm-match">對戰中可以在右側面板對任一方喊話，它下一輪就會看到。</p>
      <p class="dim" id="llmApiNote">API key 與本機 LLM：請求從這個瀏覽器直接送出，key 只存在這台電腦。claude.ai 裡的遊戲不能連外，這兩種要在下載的單檔 HTML 或 <code>npm run dev</code> 裡用。本機 LLM 要允許跨網域請求，例如 Ollama 啟動前設定 <code>OLLAMA_ORIGINS=*</code>；LM Studio 在伺服器設定裡開啟 CORS。</p>
      <p class="dim">地圖用目前這張${this.customMap?.file ? `（${esc(this.customMap.file.name)}）` : ''}。</p>
      <p>${setup ? '' : '<button data-action="llmGo">開始</button> '}<button data-action="llmSave" title="存好設定，之後委派分隊給 LLM 時使用">${setup ? '儲存並返回' : '只儲存設定'}</button> <button data-action="${setup ? 'delegate' : 'closeOverlay'}">${setup ? '返回' : '取消'}</button></p>`;
    overlay.classList.add('show');
    if (setup) overlayCard.querySelectorAll<HTMLElement>('.llm-match, .llm-form tr:has(input[name=llmVs]), #llmBlueRow').forEach((e) => (e.hidden = true));
    const docs = loadLlmSettings().doctrine;
    (overlayCard.querySelector('#llmDocRed') as HTMLTextAreaElement).value = docs?.red ?? '';
    (overlayCard.querySelector('#llmDocBlue') as HTMLTextAreaElement).value = docs?.blue ?? '';
    const $$ = <T extends HTMLElement>(id: string) => overlayCard.querySelector('#' + id) as T;
    const prov = $$<HTMLSelectElement>('llmProv');
    const fill = (p: Provider, keep: boolean) => {
      const s = saved[p];
      const app = p === 'claude';
      for (const id of ['llmUrlRow', 'llmModelRow', 'llmKeyRow', 'llmMaxRow', 'llmExtraRow', 'llmApiNote']) $$<HTMLElement>(id).hidden = app;
      $$<HTMLElement>('llmTierRow').hidden = !app;
      $$<HTMLElement>('llmProvNote').textContent = app
        ? '用量算在你的 Claude 訂閱（和聊天共用額度）。第一次會詢問是否允許這個遊戲使用 Claude。每個決策窗口是一次呼叫，裡面下令的每一輪都會用到額度。'
        : p === 'anthropic'
          ? 'Anthropic API 和 Claude 訂閱分開計費，要在 platform.claude.com 儲值。'
          : '';
      if (app) $$<HTMLSelectElement>('llmTier').value = s?.model && ['quick', 'default', 'complex'].includes(s.model) ? s.model : 'default';
      $$<HTMLInputElement>('llmUrl').value = keep && s?.baseUrl ? s.baseUrl : DEFAULTS[p].baseUrl;
      $$<HTMLInputElement>('llmModel').value = keep && s?.model ? s.model : DEFAULTS[p].model;
      $$<HTMLInputElement>('llmKey').value = s?.apiKey ?? '';
      $$<HTMLInputElement>('llmRemember').checked = !!s?.apiKey;
      $$<HTMLInputElement>('llmMax').value = String(s?.maxTokens ?? (p === 'anthropic' ? 4096 : 8192));
      $$<HTMLInputElement>('llmTimeout').value = String(s?.timeoutSec ?? 300);
      $$<HTMLInputElement>('llmExtra').value = s?.extra ?? '';
      $$<HTMLSelectElement>('llmThink').value = s?.thinking ?? '';
      $$<HTMLInputElement>('llmLang').value = s?.language ?? '繁體中文';
      $$<HTMLElement>('llmThinkRow').hidden = p !== 'openai';
      showBlue();
      $$<HTMLInputElement>('llmBlueModel').value = s?.blueModel ?? '';
    };
    const blueRow = $$<HTMLElement>('llmBlueRow');
    function showBlue(): void {
      if (setup) return;
      const isLlm = (overlayCard.querySelector('input[name=llmVs]:checked') as HTMLInputElement).value === 'llm';
      blueRow.hidden = !isLlm || prov.value === 'claude';
      $$<HTMLElement>('llmDocBlueRow').hidden = !isLlm;
    }
    overlayCard.querySelectorAll<HTMLInputElement>('input[name=llmVs]').forEach((r) => (r.onchange = showBlue));
    showBlue();
    // Inside Claude the subscription is the natural choice; elsewhere it cannot work.
    prov.value = saved.last && (saved.last !== 'claude' || appOk) ? saved.last : appOk ? 'claude' : 'anthropic';
    fill(prov.value as Provider, true);
    prov.onchange = () => fill(prov.value as Provider, true);
  }

  /** Ask the endpoint which model ids it accepts and offer them in the model fields. */
  private async llmModels(): Promise<void> {
    const q = <T extends HTMLElement>(id: string) => overlayCard.querySelector('#' + id) as T;
    const info = q<HTMLElement>('llmModelInfo');
    const cfg = { provider: q<HTMLSelectElement>('llmProv').value as Provider, baseUrl: q<HTMLInputElement>('llmUrl').value.trim(), apiKey: q<HTMLInputElement>('llmKey').value.trim() };
    if (!cfg.baseUrl) return this.toast('請先填網址');
    info.textContent = '查詢中…';
    try {
      const ids = await listModels(cfg);
      // A real drop-down: an <input list> only offers entries matching what is already typed, so a filled-in model hid the others.
      const cur = q<HTMLInputElement>('llmModel').value.trim();
      info.innerHTML = ids.length
        ? `<select id="llmModelPick"><option value="">從 ${ids.length} 個可用模型選一個…</option>${ids.map((id) => `<option value="${esc(id)}"${id === cur ? ' selected' : ''}>${esc(id)}</option>`).join('')}</select>`
        : '端點回報沒有可用的模型。';
    } catch (e) {
      info.textContent = (e as Error).message + (e instanceof LlmError && e.hint ? ` ${e.hint}` : '');
    }
  }

  /** Read and save the LLM dialog; null (with a message) when something is missing. */
  private readLlmDialog(): { cfg: LlmConfig; win: number; every: number; vs: 'human' | 'bot' | 'llm'; blueModel: string; doctrine: { red: string; blue: string } } | null {
    const q = <T extends HTMLElement>(id: string) => overlayCard.querySelector('#' + id) as T;
    const provider = q<HTMLSelectElement>('llmProv').value as Provider;
    let extra: Record<string, unknown> | undefined;
    const extraText = q<HTMLInputElement>('llmExtra').value.trim();
    if (extraText) {
      try { extra = JSON.parse(extraText); } catch { this.toast('額外參數不是有效的 JSON'); return null; }
      if (!extra || typeof extra !== 'object' || Array.isArray(extra)) { this.toast('額外參數要是 JSON 物件 {…}'); return null; }
    }
    const cfg: LlmConfig = {
      provider, baseUrl: q<HTMLInputElement>('llmUrl').value.trim(), model: q<HTMLInputElement>('llmModel').value.trim(), apiKey: q<HTMLInputElement>('llmKey').value.trim(),
      maxTokens: Math.max(512, Number(q<HTMLInputElement>('llmMax').value) || 8192), timeoutMs: Math.max(30, Number(q<HTMLInputElement>('llmTimeout').value) || 300) * 1000, retries: 2, extra,
      thinking: provider === 'openai' ? ((q<HTMLSelectElement>('llmThink').value || undefined) as LlmConfig['thinking']) : undefined,
      language: q<HTMLInputElement>('llmLang').value.trim(),
    };
    if (provider === 'claude') {
      cfg.model = q<HTMLSelectElement>('llmTier').value;
      cfg.baseUrl = '';
      cfg.apiKey = '';
    } else if (!cfg.baseUrl || !cfg.model) { this.toast('請填網址和模型'); return null; }
    if (provider === 'anthropic' && !cfg.apiKey) { this.toast('Anthropic API 需要 API key'); return null; }
    const every = Math.max(10, Math.min(60, Number(q<HTMLInputElement>('llmWin').value) || 20));
    const pause = q<HTMLInputElement>('llmPause').checked;
    this.llmPace = { every, pause };
    try {
      localStorage.setItem('pw-llm-pace', JSON.stringify(this.llmPace));
    } catch {
      // not kept: fine
    }
    // Paused: decision windows of that length. Not paused: real time, the AI asked about that often.
    const win = pause ? every : 0;
    const vs = (overlayCard.querySelector('input[name=llmVs]:checked') as HTMLInputElement).value as 'human' | 'bot' | 'llm';
    const blueModel = provider === 'claude' ? '' : q<HTMLInputElement>('llmBlueModel').value.trim();
    const doctrine = { red: q<HTMLTextAreaElement>('llmDocRed').value.trim(), blue: q<HTMLTextAreaElement>('llmDocBlue').value.trim() };
    saveLlmSettings(provider, cfg, q<HTMLInputElement>('llmRemember').checked, { extra: extraText, blueModel, doctrine });
    this.llmCfg = cfg;
    return { cfg, win, every, vs, blueModel, doctrine };
  }

  private llmGo(): void {
    const r = this.readLlmDialog();
    if (!r) return;
    overlay.classList.remove('show');
    this.startLlmMatch(r.cfg, r.vs, r.win, r.blueModel ? { ...r.cfg, model: r.blueModel } : undefined, { red: r.doctrine.red, blue: r.vs === 'llm' ? r.doctrine.blue : undefined }, r.every);
  }

  /** The only data the client draws from. Debug "reveal all" is the single marked exception. */
  observe(): Observation {
    return this.revealAll ? debugRevealObservation(this.state, this.pid) : observe(this.state, this.pid);
  }

  centerOnHq(): void {
    const hq = this.obs.buildings.find((b) => b.owner === this.pid && b.type === this.obs.content.hq);
    if (hq) this.camera.centerOn(hq.tx + hq.w / 2 + 6, hq.ty + hq.h / 2);
    this.camera.clamp(this.obs.map.width, this.obs.map.height);
  }

  send(cmd: Command): void {
    if (this.remote) {
      if (this.remote.spectator) return this.toast('觀戰中，不能下令');
      this.remote.send(cmd);
      return;
    }
    if (this.playback) {
      this.toast('重播中無法下指令：按「接手繼續玩」後才能操作');
      return;
    }
    if (this.paused) {
      // While paused, orders apply immediately (handy for testing).
      this.log.push([this.state.tick, this.pid, cmd]);
      this.handleResult(applyCommand(this.state, this.pid, cmd));
      this.prev = null;
      this.obs = this.observe();
    } else {
      this.pending.push(cmd);
    }
  }

  handleResult(r: CommandResult): void {
    if (!r.ok) this.toast(REASON_TEXT[r.reason] ?? r.reason);
  }

  /** Messages the player saw recently (for 回報問題). */
  problems: string[] = [];
  /** A problem report is waiting for the server's record of the match. */
  replayWaiter: ((r: ReplayFile) => void) | null = null;

  toast(msg: string, ms = 2200): void {
    this.problems.push(`${new Date().toLocaleTimeString('zh-TW', { hour12: false })} ${msg}`);
    if (this.problems.length > 30) this.problems.shift();
    const d = document.createElement('div');
    d.textContent = msg;
    toasts.appendChild(d);
    setTimeout(() => d.remove(), ms);
    while (toasts.children.length > 4) toasts.firstChild!.remove();
  }

  // ---- selection helpers ----
  ownUnits() {
    return this.obs.units.filter((u) => u.owner === this.pid);
  }
  selectedUnits() {
    return this.ownUnits().filter((u) => this.selection.has(u.id));
  }
  selectedBuilding(): ObsBuilding | undefined {
    if (this.selection.size !== 1) return undefined;
    const id = [...this.selection][0];
    return this.obs.buildings.find((b) => b.id === id && b.visible);
  }
  pruneSelection(): void {
    const alive = new Set([...this.obs.units.map((u) => u.id), ...this.obs.buildings.filter((b) => b.visible).map((b) => b.id)]);
    for (const id of this.selection) if (!alive.has(id)) this.selection.delete(id);
  }

  // ---- main loop ----
  frame = (now: number): void => {
    // The hero test area / squad mission covers the whole screen: the battle behind it is
    // paused, and drawing it every frame anyway (the field, the minimap, the panels) only took
    // time from the frame that is seen.
    if (this.heroLab?.isOpen && !this.remote) { this.last = now; requestAnimationFrame(this.frame); return; }
    const dt = Math.min(250, now - this.last);
    this.last = now;
    if (this.remote) {
      const r = this.remote;
      if (r.obs && r.obs !== this.obs) {
        this.prev = r.prev;
        this.obs = r.obs;
        this.renderer.addShots(this.obs.events, this.obs, now, this.prev);
        if (this.needCenter) {
          this.needCenter = false;
          this.centerOnHq();
        }
      }
      this.paused = r.paused;
      this.speed = r.speed;
      this.acc = Math.min(TICK_MS / r.speed, now - r.obsAt) * r.speed;
      this.showLobby();
    } else if (!this.paused && !this.state.over) {
      this.acc += dt * this.speed;
      let steps = 0;
      while (this.acc >= TICK_MS && steps < 12) {
        if (this.playback) {
          step(this.state, this.playback.cursor.take(this.state.tick));
          if (this.state.tick >= this.playback.file.tick) this.finishPlayback();
        } else {
          const human = this.pending.map((c) => ({ player: this.pid, command: c }));
          this.pending = [];
          const all = [...human, ...this.botCommands()];
          for (const c of all) this.log.push([this.state.tick, c.player, c.command]);
          const results = step(this.state, all);
          results.slice(0, human.length).forEach((r) => this.handleResult(r));
          if (this.local) {
            const n = this.local.gw.notesFor('all', this.notesNext);
            this.notesNext = n.next;
            this.notes.push(...n.entries);
          }
        }
        this.prev = this.obs;
        this.obs = this.observe();
        this.renderer.addShots(this.obs.events, this.obs, now, this.prev);
        this.acc -= TICK_MS;
        steps++;
        if (this.state.over || this.paused) break;
      }
      if (steps === 12) this.acc = 0;
    }
    this.pruneSelection();
    if (this.inMenu) this.demoCamera(dt);
    else this.edgeScroll(dt);
    this.camera.clamp(this.obs.map.width, this.obs.map.height);
    this.renderer.render({
      obs: this.obs,
      prev: this.paused ? null : this.prev,
      alpha: Math.min(1, this.acc / TICK_MS),
      selection: this.selection,
      box: this.drag && this.drag.button === 0 && this.isDragging() ? this.drag : null,
      ghost: this.ghost(),
      now,
      debugRevealAll: this.revealAll,
      detLabels: this.detachmentLabels(),
    });
    renderMinimap(minimap, this.obs, this.camera, this.revealAll);
    this.updateHud();
    if ((this.llm || this.coop) && now - this.panelAt > 250) {
      this.panelAt = now;
      this.renderLlmPanel();
    }
    const over = this.remote ? !!this.remote.over : this.state.over;
    if (this.inMenu) {
      // The demo battle ended: a new one after a short pause.
      if (over && !this.demoOverAt) this.demoOverAt = now;
      if (this.demoOverAt && now - this.demoOverAt > 3000) this.startDemo();
    } else if (over && !overlay.classList.contains('show')) this.showGameOver();
    requestAnimationFrame(this.frame);
  };

  edgeScroll(dt: number): void {
    const speed = ((dt / 1000) * 900 * this.settings.scrollSpeed) / this.camera.zoom;
    let dx = 0;
    let dy = 0;
    if (this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has('ArrowRight')) dx += 1;
    if (this.keys.has('ArrowUp')) dy -= 1;
    if (this.keys.has('ArrowDown')) dy += 1;
    const busy = overlay.classList.contains('show') || this.editor?.isOpen || this.contentEditor?.isOpen;
    if (!this.drag && !this.pan && !busy && document.hasFocus()) {
      // The screen edges: the map sits between the top bar and the bottom panel, so pushing the
      // mouse up or down lands on them; scroll there as at the left and right edges.
      const m = 6;
      const w = this.mouse;
      if (w.inWindow && this.settings.edgeScroll && !this.touch) {
        if (w.wx < m) dx -= 1;
        if (w.wx > window.innerWidth - m) dx += 1;
        if (w.wy < m) dy -= 1;
        if (w.wy > window.innerHeight - m) dy += 1;
      } else if (!w.inWindow && this.mouseGone && this.settings.edgeScroll && !this.touch) {
        dx += this.mouseGone.dx;
        dy += this.mouseGone.dy;
      }
      // Also a band along the map's own border.
      if (this.mouse.inside && this.settings.edgeScroll && !this.touch) {
        const b = 10;
        if (this.mouse.x < b) dx -= 1;
        if (this.mouse.x > this.camera.viewW - b) dx += 1;
        if (this.mouse.y < b) dy -= 1;
        if (this.mouse.y > this.camera.viewH - b) dy += 1;
      }
      dx = Math.max(-1, Math.min(1, dx));
      dy = Math.max(-1, Math.min(1, dy));
    }
    this.camera.x += dx * speed;
    this.camera.y += dy * speed;
  }

  isDragging(): boolean {
    return !!this.drag && Math.abs(this.drag.x1 - this.drag.x0) + Math.abs(this.drag.y1 - this.drag.y0) > 6;
  }

  // ---- build placement (client-side preview from observation only) ----
  ghost(): Ghost | null {
    if (this.mode.kind !== 'build') return null;
    const def = buildingDef(this.obs, this.mode.type);
    const w = this.camera.toWorld(this.mouse.x, this.mouse.y);
    const tx = Math.round(w.x - def.w / 2);
    const ty = Math.round(w.y - def.h / 2);
    // Where it may go: our points' zones, and (except collectors) around our HQ.
    const anchors = [
      ...(buildingDef(this.obs, this.mode.type).collector ? [] : this.obs.buildings.filter((b) => b.owner === this.pid && b.type === this.obs.content.hq).map((b) => ({ x: b.tx + b.w / 2, y: b.ty + b.h / 2, r: this.obs.content.buildRadius }))),
      ...this.obs.points.filter((p) => p.owner === this.pid).map((p) => ({ x: p.x, y: p.y, r: this.obs.content.zoneRadius })),
    ];
    return { type: this.mode.type, tx, ty, ok: this.placementOk(this.mode.type, tx, ty, anchors), anchors };
  }

  placementOk(type: BuildingType, tx: number, ty: number, anchors: { x: number; y: number; r: number }[]): boolean {
    const def = buildingDef(this.obs, type);
    const { width, height, terrain } = this.obs.map;
    if (tx < 0 || ty < 0 || tx + def.w > width || ty + def.h > height) return false;
    for (let y = ty; y < ty + def.h; y++)
      for (let x = tx; x < tx + def.w; x++) {
        const i = y * width + x;
        if (terrain[i] !== 0 || this.obs.vision[i] === UNEXPLORED) return false;
      }
    for (const b of this.obs.buildings)
      if (tx < b.tx + b.w && tx + def.w > b.tx && ty < b.ty + b.h && ty + def.h > b.ty) return false;
    const c = { x: tx + def.w / 2, y: ty + def.h / 2 };
    if (def.collector) {
      // One per point: not in the zone of a point that already has our collector.
      const zone = this.obs.points
        .filter((p) => p.owner === this.pid && Math.hypot(p.x - c.x, p.y - c.y) <= this.obs.content.zoneRadius)
        .sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y) || a.id - b.id)[0];
      if (!zone || this.obs.buildings.some((b) => b.owner === this.pid && b.type === 'collector' && b.pointId === zone.id)) return false;
    }
    return anchors.some((a) => Math.hypot(a.x - c.x, a.y - c.y) <= a.r) && this.obs.resources >= def.cost;
  }

  // ---- input ----
  onMouseDown(e: MouseEvent): void {
    const r = canvas.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    if (e.button === 1) {
      this.pan = { x: sx, y: sy, cx: this.camera.x, cy: this.camera.y };
      e.preventDefault();
      return;
    }
    if (e.button === 0) {
      if (this.mode.kind === 'build') {
        const g = this.ghost()!;
        this.send({ type: 'build', buildingType: g.type, tx: g.tx, ty: g.ty });
        if (!e.shiftKey) this.mode = { kind: 'normal' };
        return;
      }
      if (this.mode.kind === 'skill') {
        const w = this.camera.toWorld(sx, sy);
        const sk = this.obs.hero?.skills[this.mode.slot];
        if (sk?.target === 'unit') {
          const hit = pickEntity(this.obs, w.x, w.y).unit;
          if (hit && hit.owner !== this.pid) this.send({ type: 'useSkill', slot: this.mode.slot, targetId: hit.id });
          else this.toast('要點選一個敵方單位');
        } else if (sk) {
          this.send({ type: 'useSkill', slot: this.mode.slot, x: w.x, y: w.y });
          this.renderer.addMarker('attackMark', w.x, w.y, performance.now());
        }
        this.setMode({ kind: 'normal' });
        return;
      }
      if (this.mode.kind === 'attackMove') {
        const w = this.camera.toWorld(sx, sy);
        const ids = this.selectedUnits().map((u) => u.id);
        if (ids.length) {
          this.send({ type: 'attackMove', unitIds: ids, x: w.x, y: w.y });
          this.renderer.addMarker('attackMark', w.x, w.y, performance.now());
        }
        if (!e.shiftKey) this.setMode({ kind: 'normal' });
        return;
      }
      if (this.mode.kind === 'guard') {
        const w = this.camera.toWorld(sx, sy);
        this.guardAt(w.x, w.y);
        this.setMode({ kind: 'normal' });
        return;
      }
      this.drag = { x0: sx, y0: sy, x1: sx, y1: sy, button: 0 };
    }
    if (e.button === 2) {
      if (this.mode.kind !== 'normal') {
        this.setMode({ kind: 'normal' });
        return;
      }
      const w = this.camera.toWorld(sx, sy);
      this.rightClick(w.x, w.y);
    }
  }

  rightClick(wx: number, wy: number): void {
    const units = this.selectedUnits();
    const b = this.selectedBuilding();
    if (!units.length) {
      if (b && b.owner === this.pid) this.send({ type: 'setRally', buildingId: b.id, x: wx, y: wy });
      return;
    }
    const ids = units.map((u) => u.id);
    const hit = pickEntity(this.obs, wx, wy);
    const target = hit.unit ?? hit.building;
    const point = this.obs.points.find((p) => Math.hypot(p.x - wx, p.y - wy) <= 1.2);
    if (target && target.owner !== this.pid) {
      this.send({ type: 'attack', unitIds: ids, targetId: target.id });
      this.renderer.addMarker('attackMark', wx, wy, performance.now());
    } else if (point) {
      this.send({ type: 'capture', unitIds: ids, pointId: point.id });
      this.renderer.addMarker('moveMark', point.x, point.y, performance.now());
    } else {
      this.send({ type: 'move', unitIds: ids, x: wx, y: wy });
      this.renderer.addMarker('moveMark', wx, wy, performance.now());
    }
  }

  onMouseMove(e: MouseEvent): void {
    const r = canvas.getBoundingClientRect();
    this.mouse.x = e.clientX - r.left;
    this.mouse.y = e.clientY - r.top;
    if (this.drag) {
      this.drag.x1 = this.mouse.x;
      this.drag.y1 = this.mouse.y;
    }
    if (this.pan) {
      this.camera.x = this.pan.cx - (this.mouse.x - this.pan.x) / this.camera.zoom;
      this.camera.y = this.pan.cy - (this.mouse.y - this.pan.y) * this.camera.perPxY;
    }
  }

  onMouseUp(e: MouseEvent): void {
    if (e.button === 1) this.pan = null;
    if (e.button !== 0 || !this.drag) return;
    const d = this.drag;
    this.drag = null;
    if (!e.shiftKey) this.selection.clear();
    if (Math.abs(d.x1 - d.x0) + Math.abs(d.y1 - d.y0) > 6) {
      const a = this.camera.toWorld(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1));
      const b = this.camera.toWorld(Math.max(d.x0, d.x1), Math.max(d.y0, d.y1));
      for (const u of this.ownUnits()) if (u.x >= a.x && u.x <= b.x && u.y >= a.y && u.y <= b.y) this.selection.add(u.id);
      return;
    }
    const w = this.camera.toWorld(d.x1, d.y1);
    const hit = pickEntity(this.obs, w.x, w.y);
    const now = performance.now();
    if (hit.unit) {
      if (hit.unit.owner === this.pid && now - this.lastClick.t < 350 && this.lastClick.id === hit.unit.id) {
        // Double click: same type on screen.
        const tl = this.camera.toWorld(0, 0);
        const br = this.camera.toWorld(this.camera.viewW, this.camera.viewH);
        for (const u of this.ownUnits())
          if (u.type === hit.unit.type && u.x >= tl.x && u.x <= br.x && u.y >= tl.y && u.y <= br.y) this.selection.add(u.id);
      } else if (e.shiftKey && this.selection.has(hit.unit.id)) {
        this.selection.delete(hit.unit.id);
      } else if (hit.unit.owner === this.pid || this.selection.size === 0) {
        if (hit.unit.owner !== this.pid) this.selection.clear();
        this.selection.add(hit.unit.id);
      }
      this.lastClick = { t: now, id: hit.unit.id };
    } else if (hit.building) {
      this.selection.clear();
      this.selection.add(hit.building.id);
    }
  }

  private fakeMouse(sx: number, sy: number): MouseEvent {
    const r = canvas.getBoundingClientRect();
    return { button: 0, clientX: sx + r.left, clientY: sy + r.top, shiftKey: false, preventDefault() {} } as MouseEvent;
  }

  /**
   * A tap on the map. With units selected, a tap on anything that is not ours gives the
   * smart order (what a right click does: move, attack, capture); otherwise it selects
   * (what a click does). Pending modes (attack move, guard, skill target) take the tap.
   */
  touchTap(sx: number, sy: number): void {
    this.mouse.x = sx;
    this.mouse.y = sy;
    if (this.mode.kind === 'build') {
      const at = this.touchGhostAt;
      if (at && Math.abs(at.x - sx) + Math.abs(at.y - sy) < 48) {
        this.mouse.x = at.x;
        this.mouse.y = at.y;
        this.onMouseDown(this.fakeMouse(at.x, at.y));
        this.touchGhostAt = null;
      } else {
        this.touchGhostAt = { x: sx, y: sy };
        this.toast('再點一次建築位置就蓋在這裡', 1800);
      }
      return;
    }
    if (this.mode.kind !== 'normal') {
      this.onMouseDown(this.fakeMouse(sx, sy));
      return;
    }
    const w = this.camera.toWorld(sx, sy);
    const hit = pickEntity(this.obs, w.x, w.y);
    const ours = (hit.unit && hit.unit.owner === this.pid) || (hit.building && hit.building.owner === this.pid);
    if (!ours && this.selectedUnits().length && !this.remote?.spectator && !this.spectate) {
      this.rightClick(w.x, w.y);
      return;
    }
    this.drag = { x0: sx, y0: sy, x1: sx, y1: sy, button: 0 };
    this.onMouseUp(this.fakeMouse(sx, sy));
  }

  /** Selection box from a hold-and-drag on a touch screen. */
  touchBox(phase: 'start' | 'move' | 'end' | 'cancel', sx: number, sy: number): void {
    if (phase === 'start') this.drag = { x0: sx, y0: sy, x1: sx, y1: sy, button: 0 };
    else if (phase === 'move' && this.drag) {
      this.drag.x1 = sx;
      this.drag.y1 = sy;
    } else if (phase === 'end' && this.drag) {
      this.drag.x1 = sx;
      this.drag.y1 = sy;
      this.onMouseUp(this.fakeMouse(sx, sy));
    } else this.drag = null;
  }

  /** All our units (touch screens have no box-select shortcut keys). */
  selectArmy(): void {
    this.selection = new Set(this.ownUnits().map((u) => u.id));
  }

  /** Guard order for the selection: a capture point when the spot is on one, else that spot. */
  guardAt(x: number, y: number): void {
    const ids = this.selectedUnits().map((u) => u.id);
    if (!ids.length) return;
    const r = this.obs.content.capture.radius;
    const p = this.obs.points.find((q) => (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y) <= r * r);
    this.send(p ? { type: 'guard', unitIds: ids, pointId: p.id } : { type: 'guard', unitIds: ids, x, y });
    this.renderer.addMarker('moveMark', p?.x ?? x, p?.y ?? y, performance.now());
  }

  setMode(m: Mode): void {
    this.mode = m;
    this.touchGhostAt = null;
    canvas.classList.toggle('target', m.kind !== 'normal');
  }

  onKey(e: KeyboardEvent): void {
    // The hero test area / squad mission has its own keys (V talks to its squad, not to RTS teammates).
    if (this.heroLab?.isOpen) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') {
      if (e.key === 'Escape') (e.target as HTMLElement).blur();
      return;
    }
    const k = e.key;
    if (this.inMenu) {
      // Title screen: only Esc (close the open dialog or panel).
      if (k === 'Escape') {
        if (overlay.classList.contains('show')) this.closeDialog();
        else mmPanel.hidden = true;
      }
      return;
    }
    if (k === 'F10') {
      e.preventDefault();
      if (this.gameMenuOpen) this.closeGameMenu();
      else this.openGameMenu();
      return;
    }
    if (this.gameMenuOpen) {
      // A dialog opened from the menu goes back to the menu; the menu itself closes.
      if (k === 'Escape') {
        if (overlayCard.querySelector('.gm')) this.closeGameMenu();
        else this.closeDialog();
      }
      return;
    }
    if (k.startsWith('Arrow')) {
      this.keys.add(k);
      e.preventDefault();
      return;
    }
    if (this.helpShown && k === 'Escape') {
      this.toggleHelp();
      return;
    }
    const lower = k.toLowerCase();
    if (lower === 'v') {
      if (!e.repeat && !this.voice.listening) this.voiceStart(null);
      return;
    }
    if (k === 'Escape' && this.voice.listening) {
      void this.voice.end(true);
      return;
    }
    if (/^[1-9]$/.test(k)) {
      const n = Number(k);
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        this.groups.set(n, this.selectedUnits().map((u) => u.id));
      } else {
        const ids = this.groups.get(n) ?? [];
        this.selection = new Set(ids);
        const now = performance.now();
        if (this.lastGroupKey.n === n && now - this.lastGroupKey.t < 400) this.centerOnSelection();
        this.lastGroupKey = { t: now, n };
      }
      return;
    }
    switch (lower) {
      case 'escape':
        if (this.mode.kind !== 'normal') this.setMode({ kind: 'normal' });
        else if (this.selection.size) this.selection.clear();
        else if (!overlay.classList.contains('show')) this.openGameMenu();
        break;
      case 'a':
        if (this.selectedUnits().length) this.setMode({ kind: 'attackMove' });
        break;
      case 'g':
        if (this.selectedUnits().length) this.setMode({ kind: 'guard' });
        break;
      case 's': {
        const ids = this.selectedUnits().map((u) => u.id);
        if (ids.length) this.send({ type: 'stop', unitIds: ids });
        break;
      }
      case 'b':
        this.beginBuild('barracks');
        break;
      case 'c':
        this.beginBuild('collector');
        break;
      case 't':
        this.beginBuild('tower');
        break;
      case 'q':
      case 'w': {
        const b = this.selectedBuilding();
        if (b && b.owner === this.pid) {
          const t = buildingDef(this.obs, b.type).produces[lower === 'q' ? 0 : 1];
          if (t) this.produce(b.id, t, e.shiftKey);
        }
        break;
      }
      case 'e':
        this.castSkill(0);
        break;
      case 'r':
        this.castSkill(1);
        break;
      case 'f':
        this.selectHero();
        break;
      case 'p':
        this.togglePause();
        break;
      case 'h':
      case '?':
        this.toggleHelp();
        break;
      case ' ':
        e.preventDefault();
        this.centerOnSelection();
        break;
    }
  }

  /** Cast a skill: self skills right away, others wait for a click (point or enemy unit). */
  castSkill(slot: number): void {
    const h = this.obs.hero;
    const sk = h?.skills[slot];
    if (!h || !sk) return;
    if (h.unitId === null) return this.toast(REASON_TEXT.HERO_DEAD);
    if (!sk.unlocked) return this.toast(REASON_TEXT.SKILL_LOCKED);
    if (sk.readyIn > 0) return this.toast(`${REASON_TEXT.ON_COOLDOWN}（${Math.ceil(sk.readyIn / TICK_RATE)} 秒）`);
    if (sk.target === 'self') this.send({ type: 'useSkill', slot });
    else this.setMode({ kind: 'skill', slot });
  }

  selectHero(): void {
    const id = this.obs.hero?.unitId;
    if (id === null || id === undefined) return;
    this.selection = new Set([id]);
    this.centerOnSelection();
  }

  beginBuild(type: BuildingType): void {
    if (this.obs.resources < buildingDef(this.obs, type).cost) {
      this.toast(REASON_TEXT.NOT_ENOUGH_RESOURCES);
      return;
    }
    this.setMode({ kind: 'build', type });
  }

  /** Queue one, or with Shift as many as fit (queue room, money, population). */
  produce(buildingId: number, t: UnitType, many = false): void {
    let n = 1;
    if (many) {
      const b = this.obs.buildings.find((x) => x.id === buildingId);
      const def = unitDef(this.obs, t);
      const o = this.obs;
      const room = o.content.economy.maxQueue - (b?.queue?.length ?? 0);
      const money = Math.floor(o.resources / Math.max(1, def.cost));
      const pop = Math.floor((o.pop.cap - o.pop.used - o.pop.queued) / Math.max(1, def.pop));
      n = Math.max(1, Math.min(room, money, pop));
    }
    for (let i = 0; i < n; i++) this.send({ type: 'produce', buildingId, unitType: t });
  }

  centerOnSelection(): void {
    const us = this.selectedUnits();
    if (us.length) {
      this.camera.centerOn(us.reduce((a, u) => a + u.x, 0) / us.length, us.reduce((a, u) => a + u.y, 0) / us.length);
      return;
    }
    const b = this.selectedBuilding();
    if (b) this.camera.centerOn(b.tx + b.w / 2, b.ty + b.h / 2);
    else this.centerOnHq();
  }

  /** Two or more human players: nobody pauses or speeds up the shared game (the server refuses too). */
  get pvp(): boolean {
    return !!this.remote && !this.remote.debug && this.remote.seats.filter((s) => s.kind === 'human').length >= 2;
  }

  togglePause(): void {
    if (this.pvp) return this.toast('多位人類玩家的對局不能暫停');
    if (this.aiPaused) return this.toast('遊戲在等 Claude 恢復：按「再試一次」，或按「改由電腦接手」繼續這一局');
    if (this.remote) {
      this.remote.control(this.remote.paused ? 'resume' : 'pause');
      return;
    }
    if (this.playback && this.paused && this.state.tick >= this.playback.file.tick) {
      this.toast('已經是記錄的最後一刻：拖曳時間軸回看，或按「接手繼續玩」');
      return;
    }
    this.paused = !this.paused;
  }

  /** What 操作說明 paused (so closing it resumes only what it stopped). */
  private helpPaused: 'local' | 'room' | null = null;

  toggleHelp(): void {
    if (this.helpShown) return this.closeDialog();
    this.helpShown = true;
    // Reading the help should not cost the player game time (the hero pick has a timer).
    if (!this.inMenu && !this.gameMenuOpen && !this.helpPaused) {
      if (!this.remote && !this.paused && !this.playback) {
        this.paused = true;
        this.helpPaused = 'local';
      } else if (this.llm && !this.llm.room.paused) {
        this.llm.room.setPaused(true);
        this.helpPaused = 'room';
      }
    }
    // Watching the computer play both sides: no orders to give, so a watcher's help (and the 測試 bar in the art test area).
    const help = this.watchingHere ? watchHelpHtml({ touch: this.touch, artTest: this.artOn, side: PLAYER_NAMES[this.pid]! }) : HELP_HTML + (this.artOn ? ART_BAR_HELP : '');
    overlayCard.innerHTML = help + `<p><button data-action="closeHelp">${this.gameMenuOpen ? '返回選單' : '關閉'}（Esc）</button></p>`;
    overlay.classList.add('show');
  }

  /** Close a dialog: back to the in-game menu if it was opened from there, otherwise to the game (or title screen). */
  closeDialog(): void {
    this.helpShown = false;
    if (this.helpPaused === 'local') this.paused = false;
    else if (this.helpPaused === 'room' && this.llm && !this.aiPaused) this.llm.room.setPaused(false);
    this.helpPaused = null;
    this.pendingDelegate = [];
    if (this.gameMenuOpen) this.renderGameMenu();
    else overlay.classList.remove('show');
  }

  copy(text: string, done: string): void {
    navigator.clipboard
      .writeText(text)
      .then(() => this.toast(done))
      .catch(() => this.toast('瀏覽器不允許自動複製，請手動選取複製'));
  }

  replayJson(): string {
    return JSON.stringify(
      makeReplay(this.state, this.log, { pid: this.pid, opponent: this.opponent, spectate: this.spectate, notes: this.notes }),
    );
  }

  /** What the player is doing, in words (for 回報問題). */
  modeLabel(): string {
    if (this.inMenu) return '主選單';
    const l = this.llm;
    if (l) return l.vs === 'human' ? '和 Claude 對戰' : l.vs === 'llm' ? '看 AI 對打（Claude 對 Claude）' : '看 AI 對打（Claude 對電腦）';
    if (this.playback) return '觀看重播';
    if (this.online) return `線上房間 ${this.online.code}`;
    if (this.remote) return '遊戲伺服器上的對局（例如 Claude 桌面版開的）';
    if (this.coop) return '開始遊戲＋AI 分隊';
    return '開始遊戲（你對電腦）';
  }

  /** The match so far as a replay: this page's game, the in-page room, or the server's record. */
  private async reportReplay(): Promise<ReplayFile | null> {
    if (this.inMenu) return null;
    if (this.llm) return this.llm.room.exportReplay(this.pid);
    if (this.remote) {
      if (!this.remote.welcomeSeen() || this.lost) return null;
      return new Promise((ok) => {
        this.replayWaiter = ok;
        this.remote!.control('export');
        setTimeout(() => {
          if (this.replayWaiter === ok) {
            this.replayWaiter = null;
            ok(null);
          }
        }, 3000);
      });
    }
    return JSON.parse(this.replayJson()) as ReplayFile;
  }

  /** 回報問題: one text to copy (or save) and paste to any AI. */
  async showReport(): Promise<void> {
    overlayCard.dataset.kind = 'report';
    overlayCard.innerHTML = '<h3>回報問題</h3><p>正在整理這一局的狀態…</p>';
    overlay.classList.add('show');
    const sides = this.sideStatuses();
    const replay = await this.reportReplay().catch(() => null);
    const where = this.hasClaudeApp ? '在 Claude 裡打開（用你的 Claude 訂閱）' : location.protocol === 'file:' ? '下載到電腦的遊戲檔' : this.serverInfo ? `遊戲伺服器 ${location.host}（${this.serverInfo.build}）` : location.host || location.protocol;
    const text = buildReport({
      build: BUILD,
      where,
      mode: this.modeLabel(),
      time: this.inMenu ? '（在主選單，沒有進行中的對局）' : fmtTime(this.remote?.obs?.tick ?? this.state.tick),
      over: this.inMenu ? '—' : (this.remote ? this.remote.over : this.state.over ? { winner: this.state.winner } : null) ? '已結束' : null,
      sides: (sides ?? this.state.players.map(() => null)).map((st, i) => ({ name: PLAYER_NAMES[i] ?? `P${i}`, status: st })),
      problems: this.problems,
      ais: (this.llm?.commanders ?? []).concat((this.coop?.delegates ?? []).flatMap((d) => (d.commander ? [d.commander] : []))).map((c) => ({
        side: PLAYER_NAMES[c.seat] ?? `P${c.seat}`, model: c.model, status: c.status, lastError: c.lastError, turns: c.turns,
        log: c.log.slice(-60).map((e) => ({ kind: e.kind, text: e.text.slice(0, 600), ...(e.raw ? { raw: e.raw.slice(0, 600) } : {}) })),
      })),
      details: {
        pace: this.llmPace,
        screen: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio, fullscreen: isFullscreen(), touch: this.touch },
        browser: navigator.userAgent,
        claudeAvailable: this.hasClaudeApp,
        server: this.serverInfo ? { build: this.serverInfo.build, mainRoom: this.serverInfo.mainRoom } : null,
        remote: this.remote ? { welcomed: this.remote.welcomeSeen(), started: this.remote.started, spectator: this.remote.spectator, seat: this.pid, seats: this.remote.seats, room: this.online?.code ?? null } : null,
        seed: this.seed,
      },
      replay,
    });
    overlayCard.dataset.kind = 'report';
    overlayCard.innerHTML = `<h3>回報問題</h3>
      <p>按「複製」，貼給 Claude（或任何 AI），再用一兩句話說你遇到什麼狀況，它就能判斷原因、告訴你怎麼做。</p>
      <textarea id="reportOut" readonly rows="8" style="width:100%">${esc(text)}</textarea>
      <p><button data-action="copyReport" class="mm-go">複製</button> <button data-action="saveReport">存成檔案</button> <button data-action="closeOverlay">關閉</button></p>
      <p class="dim">${this.inMenu ? '內容是遊戲的版本與最近的訊息' : '內容是這一局的狀態與紀錄'}，不含你的帳號或個人資料。</p>`;
    overlay.classList.add('show');
    this.helpShown = true;
  }

  showReplay(): void {
    const exportPart = this.inMenu
      ? ''
      : `<h3>匯出這一局</h3>
      <p class="dim">種子 ${this.seed}・遊戲時間 ${fmtTime(this.state.tick)}・${this.log.length} 個指令・版本 ${BUILD}<br>
      內容是種子＋這一局到目前為止的所有指令。遇到問題時複製貼給 Claude，就能精確重建到這一刻。</p>
      <textarea id="replayOut" readonly rows="4" style="width:100%">${esc(this.replayJson())}</textarea>
      <p><button data-action="copyReplay">複製這一局</button> <button data-action="saveReplay">存成檔案</button> <button data-action="copySeed">只複製種子</button></p>`;
    if (!this.inMenu && !this.paused) this.togglePause();
    overlayCard.innerHTML = `${exportPart}
      <h3>觀看重播</h3>
      <p class="dim">貼上之前複製的對局，或選擇存下來的檔案，從頭播放（可暫停、加速、拖曳時間軸），或直接跳到記錄的最後一刻。
      看完可以「接手繼續玩」。</p>
      <textarea id="replayIn" rows="3" style="width:100%" placeholder="貼上對局 JSON"></textarea>
      <p><label>或選擇檔案：<input type="file" id="replayFile" accept=".json,application/json"></label></p>
      <p><button data-action="playReplay">▶ 從頭播放</button> <button data-action="jumpReplay">跳到最後一刻</button>
      <button data-action="closeOverlay">關閉（Esc）</button></p>`;
    overlay.classList.add('show');
    this.helpShown = true; // Esc closes it
  }

  startPlayback(text: string, toEnd: boolean): void {
    let file: ReplayFile;
    try {
      file = parseReplay(text);
    } catch (e) {
      this.toast(e instanceof Error ? e.message : '重播格式錯誤');
      return;
    }
    this.exitMenu();
    if (!replayCompatible(file)) {
      this.toast(`這個重播是 ${file.build ?? '舊'} 版錄的，規則已經改了（目前 ${BUILD}），無法正確重現`);
      return;
    }
    { const c = replayContent(file); this.start(file.seed, c, replayMap(file, c)); }
    this.playback = { file, cursor: new ReplayCursor(file) };
    this.notes = file.notes ?? [];
    this.pid = file.pid ?? 0;
    this.spectate = file.spectate ?? false;
    if (file.opponent !== undefined) this.opponent = (file.opponent as Opponent) ?? null;
    this.helpShown = false;
    this.gameMenuOpen = false;
    overlay.classList.remove('show');
    rbSlider.max = String(file.tick);
    if (toEnd) this.seek(file.tick);
    else {
      this.paused = false;
      this.toast(`開始播放（共 ${fmtTime(file.tick)}）`);
    }
  }

  /** Jump to a tick by re-simulating from the start (fast: no rendering). */
  seek(tick: number): void {
    const pb = this.playback;
    if (!pb) return;
    const target = Math.max(0, Math.min(pb.file.tick, Math.round(tick)));
    if (target < this.state.tick) {
      const { pid, speed } = this;
      const cam = { x: this.camera.x, y: this.camera.y, zoom: this.camera.zoom };
      const file = pb.file;
      { const c = replayContent(file); this.start(file.seed, c, replayMap(file, c)); }
      this.playback = { file, cursor: new ReplayCursor(file) };
      this.notes = file.notes ?? [];
      Object.assign(this, { pid, speed });
      Object.assign(this.camera, cam);
    }
    advanceReplay(this.state, this.playback!.cursor, target);
    this.prev = null;
    this.acc = 0;
    this.renderer.reset();
    this.obs = this.observe();
    this.paused = true;
    if (this.state.tick >= this.playback!.file.tick) this.finishPlayback();
  }

  /** Reached the end of the recording: apply its last paused orders and verify the hash. */
  finishPlayback(): void {
    const pb = this.playback!;
    applyTrailing(this.state, pb.cursor);
    this.paused = true;
    this.prev = null;
    this.obs = this.observe();
    const ok = hashState(this.state) === pb.file.hash;
    this.toast(ok ? '重播結束：狀態與記錄完全一致' : '重播結束，但狀態與記錄不一致（版本可能不同）');
  }

  /** Stop watching and play on from here; bots take the other side(s). */
  takeOver(): void {
    const pb = this.playback;
    if (!pb) return;
    this.notes = this.notes.filter((n) => n.tick <= this.state.tick);
    this.log = pb.file.commands.slice(0, pb.cursor.consumed);
    this.playback = null;
    this.rebuildBots();
    this.toast(`已接手 ${PLAYER_NAMES[this.pid]}，按「繼續」開始`);
  }

  /**
   * Which log entries this view may show: offline, your own side unless you
   * spectate or reveal (debug); a replay shows everything; online, the server
   * already sent only what you may see.
   */
  visibleNotes(): NoteEntry[] {
    if (this.remote) return this.remote.notes;
    const all = this.playback ? this.notes.filter((n) => n.tick <= this.state.tick) : this.notes;
    if (this.playback || this.spectate || this.revealAll) return all;
    return all.filter((n) => n.pid === this.pid);
  }

  updateNotesPanel(): void {
    notesEl.classList.toggle('show', this.showNotes);
    if (!this.showNotes) return;
    const list = this.visibleNotes();
    const key = `${list.length}:${this.spectate}:${this.revealAll}:${this.pid}`;
    if (key === this.notesKey) return;
    this.notesKey = key;
    const who = (n: NoteEntry) => (n.role === 'sub' ? `分隊 ${esc(n.detachment ?? '?')}` : n.role === 'lead' ? '指揮官' : '玩家');
    const rows = list
      .slice(-80)
      .reverse()
      .map(
        (n) => `<div class="note ${n.kind}">
          <div class="meta"><span style="color:${playerColor(n.pid)}">●</span> ${fmtTime(n.tick)}　${PLAYER_NAMES[n.pid]}・${who(n)}　<span class="kind">${n.kind === 'report' ? '判斷摘要' : '指令理由'}</span></div>
          ${n.order ? `<div class="order">${esc(n.order)}</div>` : ''}
          <div class="text">${esc(n.text)}</div>
        </div>`,
      )
      .join('');
    const scope = this.remote ? '只顯示你這一方' : this.playback || this.spectate || this.revealAll ? '顯示雙方' : '只顯示你這一方（觀戰或全圖時顯示雙方）';
    notesEl.innerHTML = `<div class="head">思考紀錄 <span class="dim">${scope}・共 ${list.length} 則</span></div>${rows || '<div class="dim">還沒有紀錄。你這一方的 AI 分隊下令時寫的理由，會出現在這裡。</div>'}`;
  }

  onlineLabel(): string {
    const r = this.remote!;
    const name = (i: number) => {
      const st = r.seats[i];
      if (!st) return '?';
      return st.kind === 'bot' ? `電腦（${esc(STYLES[st.style ?? '']?.name ?? st.style ?? '')}）` : st.kind === 'agent' ? 'AI' : '玩家';
    };
    if (this.online) {
      const name = (i: number) => {
        const st = r.seats[i];
        return !st ? '?' : st.kind === 'bot' ? `電腦（${esc(STYLES[st.style ?? '']?.name ?? st.style ?? '')}）` : st.kind === 'agent' ? 'AI' : i === this.pid && !r.spectator ? '你' : '玩家';
      };
      return `<span class="dim" title="房號，朋友在主選單「線上對戰」輸入主機位址後加入">房間 <b>${esc(this.online.code)}</b>${r.spectator ? '・觀戰' : ''}：${r.seats.map((_, i) => `${PLAYER_NAMES[i]} ${name(i)}`).join(' vs ')}</span>`;
    }
    if (this.coop?.ownRoom) return `<span class="dim" title=""委派後，這場單機遊戲改在頁面內的房間裡跑，AI 分隊和你一起透過閘道下令">單機・AI 分隊 ${this.coop.delegates.length} 個</span>`;
    const where = this.llm ? '本機' : '線上';
    return `<span class="dim" title="${this.llm ? '頁面內的房間：和伺服器同一套規則與閘道' : '伺服器權威模式'}">${where}：${r.seats.map((_, i) => `${PLAYER_NAMES[i]} ${name(i)}`).join(' vs ')}</span>`;
  }

  /** The game this page showed is gone (its server stopped or the network dropped). */
  lost = false;

  /** Say so where it cannot be missed, with the way back; the old statuses stop (they would be stale). */
  connectionLost(): void {
    if (this.lost) return;
    this.lost = true;
    const ext = this.serverInfo?.kind === 'extension';
    overlayCard.dataset.kind = 'lost';
    overlayCard.innerHTML = ext
      ? `<h3>這一局已經停止</h3>
        <p>遊戲是由 Claude 桌面版裡的 proxy-war 擴充套件在執行的；它關掉或重新啟動時，這一局就結束了。</p>
        <p>要再玩：打開 Claude 桌面版，在對話裡說「我們來打一局 proxy-war」。瀏覽器會打開新的遊戲頁面，這個分頁可以關掉。</p>
        <p><button data-action="closeOverlay">知道了</button></p>`
      : this.online
        ? `<h3>和房間的連線中斷了</h3>
          <p>可能是開房間的電腦關掉了，或網路斷線。</p>
          <p><button data-action="toMenu">回主選單</button></p>`
        : `<h3>這一局已經停止</h3>
          <p>和遊戲的連線中斷了。重新整理這個頁面，或回主選單重新開始。</p>
          <p><button data-action="toMenu">回主選單</button></p>`;
    overlay.classList.add('show');
    this.helpShown = true;
  }

  /** Each side's controller and state, when an AI or another player is involved (null otherwise). */
  sideStatuses(): SideStatus[] | null {
    const l = this.llm;
    if (l) {
      return l.room.seats.map((seat, i) => {
        const c = l.commanders.find((x) => x.seat === i);
        if (c) return pageAiStatus({ status: c.status, lastError: c.lastError, windowMode: l.room.windowTicks > 0, retryable: c.retryable });
        if (l.computers?.has(i)) return { who: '電腦', state: '（接手 Claude）', level: 'ok' };
        return seat.kind === 'bot' ? { who: '電腦', state: '', level: 'ok' } : { who: '你', state: '', level: 'ok' };
      });
    }
    const r = this.remote;
    if (this.lost) return null;
    if (r && r.seats.length && !this.coop)
      return r.seats.map((seat, i) => seatStatus(seat, { mine: i === this.pid && !r.spectator, sinceMs: r.seatsAt ? performance.now() - r.seatsAt : 0, windowMode: false, over: !!r.over }));
    return null;
  }

  /** The top bar's sides strip; also fills the banner that says what to do when a side needs the player. */
  sidesHtml(): string {
    const st = this.sideStatuses();
    const banner = (st ?? [])
      .map((x, i) => (x.action ? `<div class="sb sb-${x.level}"><b style="color:${playerColor(i)}">${PLAYER_NAMES[i]} ${esc(x.who)}</b>：${esc(x.action)}${this.aiPaused && this.llm?.room.paused && x.level === 'bad' && !/暫停/.test(x.action) ? '（遊戲先暫停了）' : ''}${x.retry ? ` <button data-action="aiRetry" data-v="${i}">再試一次</button>` : ''}${x.level === 'bad' && this.llm ? ` <button data-action="aiToComputer" data-v="${i}">改由電腦接手</button>` : ''}${x.level === 'bad' ? ' <button data-action="report">回報問題</button>' : ''}</div>` : ''))
      .join('');
    if (sideBanner.innerHTML !== banner) sideBanner.innerHTML = banner;
    if (!st) return '';
    // A room code matters only when friends join by it (not in the extension's own game).
    const room = this.online && this.serverInfo?.kind !== 'extension' && this.online.code !== 'MAIN' ? `<span class="dim" title="房號，朋友在主選單「線上對戰」輸入主機位址後加入">房間 <b>${esc(this.online.code)}</b></span> ` : '';
    return `${room}${st.map((x, i) => `<span class="side side-${x.level}"><b style="color:${playerColor(i)}">${PLAYER_NAMES[i]}</b> ${esc(x.who)}${x.state ? `<span class="dim">・${esc(x.state)}</span>` : ''}</span>`).join('<span class="dim">vs</span>')}`;
  }

  showLobby(): void {
    const r = this.remote!;
    const key = r.started || !r.welcomeSeen() ? '' : r.waitingFor.join(',');
    if (key === this.lobbyShown) return;
    this.lobbyShown = key;
    if (!key) {
      if (overlayCard.dataset.kind === 'lobby') overlay.classList.remove('show');
      return;
    }
    overlayCard.dataset.kind = 'lobby';
    const waits = r.waitingFor.map((i) => ({ i, st: r.seats[i] ? seatStatus({ ...r.seats[i]!, connected: false }, { mine: false, sinceMs: 0, windowMode: false, over: false }) : null }));
    overlayCard.innerHTML = `<h3>等${esc(waits.map((w) => w.st?.who ?? '對手').join('、'))}加入</h3>
      <p>你是 <b style="color:${playerColor(this.pid)}">${PLAYER_NAMES[this.pid]}</b>。對手一加入，遊戲就會自動開始。</p>
      ${waits.map((w) => (w.st?.action ? `<p><b style="color:${playerColor(w.i)}">${PLAYER_NAMES[w.i]}</b>：${esc(w.st.action)}</p>` : '')).join('')}`;
    overlay.classList.add('show');
  }

  showExport(r: ReplayFile): void {
    overlayCard.dataset.kind = 'export';
    overlayCard.innerHTML = `<h3>匯出這一局（伺服器記錄）</h3>
      <p class="dim">種子 ${r.seed}・遊戲時間 ${fmtTime(r.tick)}・${r.commands.length} 個指令・版本 ${esc(String(r.build))}<br>
      要從頭觀看：在 Claude 裡打開遊戲，主選單選「觀看重播」，貼上這段。</p>
      <textarea id="replayOut" readonly rows="5" style="width:100%">${esc(JSON.stringify(r))}</textarea>
      <p><button data-action="copyReplay">複製這一局</button> <button data-action="saveReplay">存成檔案</button> <button data-action="closeOverlay">關閉（Esc）</button></p>`;
    overlay.classList.add('show');
    this.helpShown = true;
  }

  showGameOver(): void {
    const winner = this.remote ? this.remote.over!.winner : this.state.winner;
    const tick = this.remote ? this.remote.over!.tick : this.state.tick;
    const win = winner === this.pid;
    overlayCard.dataset.kind = 'over';
    overlayCard.innerHTML = `<h2>${win ? '勝利' : '戰敗'}</h2>
      <p>${winner === null ? '平手' : `${PLAYER_NAMES[winner]}摧毀了敵方主堡。`}</p>
      <p class="dim">遊戲時間 ${fmtTime(tick)}　種子 ${this.seed}</p>
      <p>${this.pvp ? '' : '<button data-action="restart">同一張地圖再來一場</button> <button data-action="newMap">換新地圖</button> '}<button data-action="replay">匯出這一局</button> <button data-action="toMenu">回主選單</button></p>`;
    overlay.classList.add('show');
  }

  // ---- HUD ----
  hudParts = { stats: '', controls: '', info: '', commands: '' };
  private sidesShown = '';

  /**
   * Re-render a HUD block only when its structure changes. Progress-bar widths
   * are patched in place so buttons are not replaced every tick (keeps hover/click stable).
   */
  patch(el: HTMLElement, part: keyof App['hudParts'], html: string): void {
    const structure = html.replace(/style="width:[^"]*"/g, '');
    if (structure !== this.hudParts[part]) {
      this.hudParts[part] = structure;
      el.innerHTML = html;
      return;
    }
    const widths = [...html.matchAll(/style="width:([^"]*)"/g)].map((m) => m[1]!);
    el.querySelectorAll<HTMLElement>('[data-bar]').forEach((bar, i) => {
      const w = widths[i];
      if (w !== undefined) bar.style.width = w.replace(/;$/, '');
    });
  }

  updateHud(): void {
    const o = this.obs;
    // Watching AIs: no "your" resources; time and who holds how many points.
    const watching = !!this.remote?.spectator;
    const stats = watching
      ? `<span class="stat">觀戰</span><span class="stat">時間 <b>${fmtTime(o.tick)}</b></span>
      <span class="stat" title="各方占領的據點">據點 ${[0, 1].map((i) => `<span style="color:${playerColor(i)}">${PLAYER_NAMES[i]} <b>${o.points.filter((p) => p.owner === i).length}</b></span>`).join('・')}</span>`
      : `
      <span class="stat" style="color:${playerColor(this.pid)}">● ${PLAYER_NAMES[this.pid]}</span>
      <span class="stat">資源 <b>${Math.floor(o.resources)}</b> <span class="dim">(+${o.incomePerSec}/秒)</span></span>
      <span class="stat">人口 <b>${o.pop.used}</b>${o.pop.queued ? `<span class="dim">+${o.pop.queued}</span>` : ''}/${o.pop.cap}</span>
      <span class="stat">時間 <b>${fmtTime(o.tick)}</b></span>
      ${o.hero ? `<span class="stat hero-stat" title="F 選取英雄">英雄 <b>${esc(unitDef(this.obs, o.hero.id).name)} ${o.hero.level} 級</b> <span class="dim">${o.hero.nextXp === null ? '滿級' : `${Math.floor(o.hero.xp)}/${o.hero.nextXp}`}${o.hero.unitId === null ? `・復活 ${Math.ceil((o.hero.respawnIn ?? 0) / TICK_RATE)} 秒` : ''}${o.hero.talentChoice ? '・<b>可選天賦</b>' : ''}</span></span>` : ''}
      <span class="stat" title="有收入的據點（已蓋好採集點）／總數">據點 <b>${o.points.filter((p) => p.owner === this.pid && p.paying).length}</b>/${o.points.length}${((n) => (n ? ` <span class="dim">（另有 ${n} 個還沒蓋採集點）</span>` : ''))(o.points.filter((p) => p.owner === this.pid && !p.paying).length)}</span>`;
    // In a match the top bar keeps what the battle needs; the rest is behind 選單 (F10).
    const controls = `
      ${this.pvp || this.lost ? '' : `<button data-action="pause" class="${this.paused ? 'on' : ''}" title="${this.aiPaused ? '等 Claude 恢復，或按畫面下方的「改由電腦接手」' : 'P'}"${this.aiPaused ? ' disabled' : ''}>${this.paused ? '▶ 繼續' : '⏸ 暫停'}</button>
      <span class="speeds">${[1, 2, 4].map((s) => `<button data-action="speed" data-v="${s}" class="${this.speed === s ? 'on' : ''}">${s}×</button>`).join('')}</span>`}

      ${this.llm ? '' : `<button data-action="notes" class="${this.showNotes ? 'on' : ''}" title="電腦（或分隊）下令的理由與判斷">思考紀錄</button>`}
      ${this.llm && this.remote?.spectator ? `<button data-action="reveal" title="切換全圖／藍軍視野">${this.remote.reveal ? '只看藍軍視野' : '看全圖'}</button>` : ''}
      <button data-action="fullscreen" title="放大戰場">${isFullscreen() ? '結束全螢幕' : '全螢幕'}</button>
      <button data-action="gameMenu" class="menu-btn" title="F10，或沒有選取東西時按 Esc">選單</button>`;
    if (stats !== this.hudParts.stats) {
      this.hudParts.stats = stats;
      statsEl.innerHTML = stats;
    }
    this.patch(controlsEl, 'controls', controls);
    if (this.lost && sideBanner.innerHTML) sideBanner.innerHTML = '';
    const sides = this.lost ? '<span class="dim">這一局已經停止</span>' : this.sidesHtml() || (this.remote ? this.onlineLabel() : this.spectate ? '<span class="dim">觀戰中</span>' : '');
    if (sides !== this.sidesShown) {
      this.sidesShown = sides;
      sidesEl.innerHTML = sides;
    }
    this.patch(info, 'info', this.infoHtml());
    this.patch(commands, 'commands', this.commandsHtml());
    // More buttons below the fold: say so (a glow at the bottom edge and a hint), since scrollbars may be hidden.
    const more = commands.scrollHeight - commands.scrollTop - commands.clientHeight > 4;
    if (commands.classList.contains('more') !== more) {
      commands.classList.toggle('more', more);
      commands.title = more ? '往下捲還有更多按鈕' : '';
      moreCue.hidden = !more;
    }
    this.updateNotesPanel();
    if (this.pendingReveal && this.remote?.welcomeSeen()) {
      this.pendingReveal = false;
      if (!this.remote.reveal) this.remote.control('reveal');
    }
    const watchingAis = !!this.llm && !!this.remote?.spectator;
    debugBanner.textContent = (this.remote ? this.remote.reveal : this.revealAll) ? (watchingAis ? '觀戰：顯示全圖' : '全圖：看得到整張地圖（練習用，對手的位置也會顯示）') : '';
    replayBar.classList.toggle('show', !!this.playback);
    if (this.playback) {
      const end = this.playback.file.tick;
      (replayBar.querySelector('#rbPlay') as HTMLElement).textContent = this.paused ? '▶ 播放' : '⏸ 暫停';
      replayBar.querySelectorAll<HTMLElement>('[data-action="speed"]').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === this.speed));
      if (!this.seeking) rbSlider.value = String(this.state.tick);
      (replayBar.querySelector('#rbTime') as HTMLElement).textContent =
        `${fmtTime(this.seeking ? Number(rbSlider.value) : this.state.tick)} / ${fmtTime(end)}`;
    }
  }

  infoHtml(): string {
    const o = this.obs;
    const b = this.selectedBuilding();
    if (b) {
      const def = buildingDef(this.obs, b.type);
      const own = b.owner === this.pid;
      let h = `<h4 style="color:${playerColor(b.owner)}">${esc(def.name)}${own ? '' : `（${PLAYER_NAMES[b.owner]}）`}</h4>`;
      h += `<div class="row">耐久 ${Math.ceil(b.hp ?? 0)} / ${def.hp}</div>`;
      if (b.complete === false) h += `<div class="row">建造中 ${Math.floor((b.buildProgress ?? 0) * 100)}%<span class="bar"><i data-bar style="width:${(b.buildProgress ?? 0) * 100}%"></i></span></div>`;
      if (own && b.queue) {
        if (b.queue.length) {
          h += `<div class="row queue">排隊生產：${b.queue.map((t) => `<span>${esc(unitDef(this.obs, t).name)}</span>`).join('')}
            <span class="bar"><i data-bar style="width:${(b.produceProgress ?? 0) * 100}%"></i></span></div>`;
        } else if (b.complete) h += `<div class="row dim">目前沒有排隊生產。右鍵點地面可以設定新兵集合的地方。</div>`;
      }
      return h;
    }
    const units = o.units.filter((u) => this.selection.has(u.id));
    if (units.length === 1) {
      const u = units[0]!;
      const def = unitDef(this.obs, u.type);
      return `<h4 style="color:${playerColor(u.owner)}">${esc(def.name)}${u.owner === this.pid ? '' : `（${PLAYER_NAMES[u.owner]}）`}</h4>
        ${u.heroLevel ? `<div class="row">英雄 ${u.heroLevel} 級</div>` : ''}
        <div class="row">生命 ${Math.ceil(u.hp)} / ${Math.ceil(u.maxHp)}　狀態 ${u.owner === this.pid ? orderText(u.order, !!u.targetId) : '—'}${u.owner === this.pid ? `　姿態 ${esc(STANCE_TEXT[u.stance ?? 'defensive']!.name)}` : ''}${u.detachment ? `　分隊 ${esc(this.obs.detachments.find((d) => d.id === u.detachment)?.name ?? '?')}` : ''}</div>
        <div class="row dim">傷害 ${def.damage}／${(def.cooldown / TICK_RATE).toFixed(1)} 秒　射程 ${def.range}　視野 ${def.sight}　速度 ${def.speed}</div>`;
    }
    if (units.length > 1) {
      const counts = new Map<UnitType, number>();
      for (const u of units) counts.set(u.type, (counts.get(u.type) ?? 0) + 1);
      return `<h4>已選取 ${units.length} 個單位</h4>${[...counts].map(([t, n]) => `<span class="chip">${esc(unitDef(this.obs, t).name)} × ${n}</span>`).join('')}`;
    }
    const dets = this.visibleDetachments();
    const detHtml = dets.length
      ? `<div class="row" style="margin-top:4px">分隊${this.revealAll ? '（除錯：含敵方）' : ''}：${dets
          .map((d) => `<span class="chip" style="border-color:${playerColor(d.owner)}" title="${esc(d.mission)}">${esc(d.name)}・${d.unitIds.length} 單位・預算 ${d.share}%</span>`)
          .join('')}</div>`
      : '';
    if (this.remote?.spectator)
      return `${detHtml}<div class="dim">觀戰中：雙方都由 AI 指揮。點一個單位或建築可以看它的狀態；右邊的面板是雙方 AI 的想法，可以對任一方喊話。${this.remote.reveal ? '' : '頂部「看全圖」可以同時看雙方。'}</div>`;
    if (this.watchingHere)
      return `${detHtml}<div class="dim">觀戰中：雙方都由電腦指揮。${this.touch ? '點一下' : '左鍵點'}單位或建築可以看它的狀態。${this.artOn ? '上方「測試」列可以換角色模型、風格和視角。' : ''}${this.touch ? '「選單」裡可以改成自己操控。' : '按 H 看觀戰說明，F10 選單裡可以改成自己操控。'}</div>
      <div class="dim" style="margin-top:6px">地圖編號 ${this.seed}</div>`;
    const how = this.touch
      ? '點一下選取；選了部隊後點地面移動、點敵人攻擊、點據點佔領。單指拖曳移動畫面，雙指縮放，按住再拖曳框選。'
      : '左鍵選取單位或建築。';
    return `${detHtml}<div class="dim">${how}佔領據點後在範圍內蓋採集點${this.touch ? '' : '（C）'}才有收入，再用防禦塔${this.touch ? '' : '（T）'}保護它；己方據點範圍內，離開戰鬥的單位會慢慢回血；摧毀敵方主堡獲勝。${this.touch ? '「選單」裡有完整操作說明。' : '按 H 看完整操作說明。'}</div>
      <div class="dim" style="margin-top:6px">你是${PLAYER_NAMES[this.pid]}　地圖編號 ${this.seed}</div>`;
  }

  /** Hero pick, talent choice and skill buttons (shown whatever is selected). */
  heroButtons(): string[] {
    const o = this.obs;
    const out: string[] = [];
    if (this.playback || this.spectate) return out;
    if (o.heroPick) {
      const left = Math.max(0, Math.ceil((o.heroPick.until - o.tick) / TICK_RATE));
      for (const id of o.heroPick.options) {
        const skills = esc(heroDef(this.obs, id).skills.map((s) => skillDef(this.obs, s).name).join('、'));
        out.push(`<button data-action="pickHero" data-t="${esc(id)}" class="hero">選英雄：${esc(unitDef(this.obs, id).name)}<br><small>${skills}・${left} 秒內</small></button>`);
      }
      return out;
    }
    const h = o.hero;
    if (!h) return out;
    if (h.talentChoice)
      h.talentChoice.forEach((t, i) => {
        const d = this.obs.content.talents[t]!;
        out.push(`<button data-action="talent" data-v="${i}" class="hero" title="${esc(d.text)}">天賦：${esc(d.name)}<br><small>${esc(TALENT_TEXT[t] ?? d.text)}</small></button>`);
      });
    h.skills.forEach((s, i) => {
      const key = i === 0 ? 'E' : 'R';
      const state = h.unitId === null ? `復活 ${Math.ceil((h.respawnIn ?? 0) / TICK_RATE)} 秒` : !s.unlocked ? `${skillDef(this.obs, s.id).unlock} 級解鎖` : s.readyIn > 0 ? `冷卻 ${Math.ceil(s.readyIn / TICK_RATE)} 秒` : '可用';
      const able = h.unitId !== null && s.unlocked && s.readyIn === 0;
      out.push(`<button data-action="skill" data-v="${i}" class="hero ${this.mode.kind === 'skill' && this.mode.slot === i ? 'on' : ''}" title="${esc(SKILL_TEXT[s.id] ?? '')}" ${able ? '' : 'disabled'}>${esc(s.name)} <small>(${key})</small><br><small>${state}</small></button>`);
    });
    return out;
  }

  commandsHtml(): string {
    // Watching (online, or the computer playing both sides here): no orders, so no order buttons.
    if (this.remote?.spectator || this.lost || this.watchingHere) return '';
    const o = this.obs;
    const b = this.selectedBuilding();
    const parts: string[] = [];
    if (b && b.owner === this.pid && b.complete) {
      buildingDef(this.obs, b.type).produces.forEach((t, i) => {
        const def = unitDef(this.obs, t);
        const can = o.resources >= def.cost && o.pop.used + o.pop.queued + def.pop <= o.pop.cap && (b.queue?.length ?? 0) < o.content.economy.maxQueue;
        const key = ['Q', 'W'][i];
        const queued = (b.queue ?? []).filter((q) => q === t).length;
        const making = b.queue?.[0] === t;
        parts.push(`<button data-action="produce" data-b="${b.id}" data-t="${esc(t)}" class="produce${queued ? ' queued' : ''}" ${can ? '' : 'disabled'} title="Shift＋點擊（或 Shift＋${key ?? ''}）一次排滿">
          ${queued ? `<span class="qn">×${queued}</span>` : ''}${esc(def.name)}${key ? ` <small>(${key})</small>` : ''}<br><small>${def.cost} 資源・${def.buildTime / TICK_RATE} 秒・${def.pop} 人口</small>
          ${making ? `<span class="qbar"><i style="width:${Math.round((b.produceProgress ?? 0) * 100)}%"></i></span>` : ''}</button>`);
      });
      if (b.queue?.length) parts.push(`<button data-action="cancel" data-b="${b.id}">取消最後一個<br><small>退還資源</small></button>`);
    }
    parts.push(...this.heroButtons());
    const sel = this.selectedUnits();
    if (this.touch && !this.spectate && !this.remote?.spectator && !this.playback) {
      parts.push(`<button data-action="selectArmy" title="選取所有部隊">全選部隊</button>`);
      if (this.selection.size) parts.push(`<button data-action="deselect">取消選取</button>`);
      if (this.mode.kind !== 'normal') parts.push(`<button data-action="cancelMode" class="on">取消（${this.mode.kind === 'build' ? '建造' : '指定目標'}）</button>`);
    }
    if (sel.length) {
      parts.push(`<button data-action="attackMove" class="${this.mode.kind === 'attackMove' ? 'on' : ''}">攻擊移動 <small>(A)</small></button>`);
      parts.push(`<button data-action="guard" class="${this.mode.kind === 'guard' ? 'on' : ''}" title="點一個地點或據點：守在那裡，敵人靠近才打、不追遠，打完走回來；血少時退回據點回血再回來">駐守 <small>(G)</small></button>`);
      parts.push(`<button data-action="stop">停止 <small>(S)</small></button>`);
      if (this.canDelegate()) {
        parts.push(`<button data-action="delegate" title="把選取的單位交給一個 AI 分隊（LLM 或腳本 bot），寫準則讓它照著打；遊戲不暫停">委派給 AI…</button>`);
        for (const d of this.coop?.delegates ?? [])
          if (sel.some((u) => u.detachment !== d.detId)) parts.push(`<button data-action="assignDet" data-v="${d.detId}" title="把選取的單位加進這個分隊">加入「${esc(d.name)}」</button>`);
        if (sel.some((u) => u.detachment)) parts.push(`<button data-action="assignDet" data-v="" title="選取的單位離開分隊，回到你手上">移出分隊</button>`);
      }
      const cur = new Set(sel.map((u) => u.stance ?? 'defensive'));
      for (const [k, v] of Object.entries(STANCE_TEXT))
        parts.push(`<button data-action="stance" data-v="${k}" title="${esc(v.tip)}" class="${cur.size === 1 && cur.has(k as never) ? 'on' : ''}">姿態：${esc(v.name)}</button>`);
    }
    const ownsPoint = o.points.some((p) => p.owner === this.pid);
    for (const [t, key, tip] of [
      ['collector', 'C', '據點唯一的收入來源，每個據點一座，只能蓋在己方據點範圍內'],
      ['tower', 'T', '自動攻擊射程內的敵人；重裝兵受到的傷害只有 40%'],
      ['barracks', 'B', '生產步槍兵、重裝兵'],
    ] as const) {
      if (!Object.hasOwn(o.content.buildings, t)) continue;
      const d = buildingDef(this.obs, t);
      const able = o.resources >= d.cost && (t !== 'collector' || ownsPoint);
      parts.push(`<button data-action="build" data-t="${t}" title="${tip}" class="${this.mode.kind === 'build' && this.mode.type === t ? 'on' : ''}" ${able ? '' : 'disabled'}>
        ${esc(d.name)} <small>(${key})</small><br><small>${d.cost} 資源・${d.buildTime / TICK_RATE} 秒</small></button>`);
    }
    return parts.join('');
  }

  onHudAction(el: HTMLElement): void {
    const a = el.dataset.action;
    switch (a) {
      // ---- title screen ----
      case 'mmPlay':
        this.showMenuPanel('skirmish');
        return;
      case 'mmSettings':
        this.showMenuPanel('settings');
        return;
      case 'mmBack':
        if (this.inMenu) mmPanel.hidden = true;
        else this.renderGameMenu();
        return;
      case 'skStart':
        this.startSkirmish();
        return;
      case 'mmOnline':
        this.openOnlineDialog();
        if (this.lobbyBase && !this.lobbyInfo) void this.onlineConnect();
        return;
      case 'mmLlm':
        this.openLlmDialog();
        return;
      case 'mmVsAi':
        this.showMenuPanel('vsAi');
        return;
      case 'mmWatchAi':
        this.showMenuPanel('watch');
        return;
      case 'mmMore':
        this.showMenuPanel('more');
        return;
      case 'mmDesktop':
        this.showMenuPanel('desktop');
        return;
      case 'copySay':
        this.copy('我們來打一局 proxy-war', '已複製，到 Claude 桌面版的新對話貼上送出');
        return;
      case 'aiStart':
        this.startAiMatch();
        return;
      case 'mmReplay':
        this.showReplay();
        return;
      case 'mmMapEditor':
        this.openEditor();
        return;
      case 'mmContentEditor':
        this.openContentEditor();
        return;
      case 'mmArtTest':
        this.showMenuPanel('art');
        return;
      case 'mmCharEditor':
        void this.openCharEditor();
        return;
      case 'mmSoundEditor':
        void this.openSoundEditor();
        return;
      case 'mmHeroLab':
        void this.openHeroLab();
        return;
      case 'mmSquad':
        void this.openHeroLab('squad');
        return;
      case 'artStart':
        void this.startArtTest();
        return;
      case 'artEnd':
        this.artOn = false;
        void this.setArt('classic', 'top');
        this.renderArtBar();
        return;
      case 'mmHelp':
        this.toggleHelp();
        return;
      case 'aiToComputer':
        this.handToComputer(Number(el.dataset.v));
        return;
      case 'aiRetry':
        this.llm?.commanders.find((c) => c.seat === Number(el.dataset.v))?.retry();
        return;
      case 'fullscreen':
        void toggleFullscreen().then((r) => {
          if (r !== 'refused') return;
          overlayCard.dataset.kind = 'bigscreen';
          overlayCard.innerHTML = bigScreenHelpHtml(this.hasClaudeApp === true, this.touch || matchMedia('(pointer: coarse)').matches);
          overlay.classList.add('show');
        });
        return;
      // ---- in-game menu ----
      case 'gameMenu':
        if (this.gameMenuOpen) this.closeGameMenu();
        else this.openGameMenu();
        return;
      case 'gmClose':
        this.closeGameMenu();
        return;
      case 'toMenu':
        this.enterMenu();
        return;
      case 'settingsInGame':
        overlayCard.innerHTML = settingsHtml(this.settings);
        return;
    }
    switch (a) {
      case 'pause':
        this.togglePause();
        break;
      case 'speed':
        if (this.remote) this.remote.control('speed', Number(el.dataset.v));
        else this.speed = Number(el.dataset.v);
        break;
      case 'reveal':
        if (this.remote) {
          this.remote.control('reveal');
          break;
        }
        this.revealAll = !this.revealAll;
        this.obs = this.observe();
        this.prev = null;
        if (this.gameMenuOpen) this.renderGameMenu();
        break;
      case 'opponent': {
        const i = OPPONENTS.indexOf(this.opponent);
        this.opponent = OPPONENTS[(i + 1) % OPPONENTS.length]!;
        this.rebuildBots();
        this.toast(`對手：${opponentName(this.opponent)}`);
        if (this.gameMenuOpen) this.renderGameMenu();
        break;
      }
      case 'spectate':
        this.spectate = !this.spectate;
        this.rebuildBots();
        this.toast(this.spectate ? '觀戰：雙方都由 bot 操控' : '觀戰結束：你重新操控' + PLAYER_NAMES[this.pid]);
        if (this.gameMenuOpen) this.renderGameMenu();
        break;
      case 'switch':
        this.pid = (this.pid + 1) % this.state.players.length;
        this.selection.clear();
        this.pending = [];
        this.rebuildBots();
        this.obs = this.observe();
        this.prev = null;
        this.centerOnHq();
        this.toast(`現在操控：${PLAYER_NAMES[this.pid]}`);
        if (this.gameMenuOpen) this.renderGameMenu();
        break;
      case 'llm':
        this.openLlmDialog();
        break;
      case 'online':
        this.openOnlineDialog();
        if (this.lobbyBase && !this.lobbyInfo) void this.onlineConnect();
        break;
      case 'onlineConnect':
        void this.onlineConnect();
        break;
      case 'onlineCreate':
        void this.onlineCreate();
        break;
      case 'onlineJoin':
      case 'onlineWatch':
        this.joinRoom(this.lobbyBase, el.dataset.code!, a === 'onlineJoin' ? 'human' : 'spectator', Number(el.dataset.seat));
        break;
      case 'onlineLeave':
        this.leaveOnline();
        break;
      case 'llmGo':
        this.llmGo();
        break;
      case 'llmSave':
        if (this.readLlmDialog()) {
          if (this.pendingDelegate.length) this.openDelegateDialog();
          else { this.closeDialog(); this.toast('已儲存 LLM 設定'); }
        }
        break;
      case 'llmSetup':
        this.openLlmDialog(true);
        break;
      case 'delegate':
        this.openDelegateDialog();
        break;
      case 'delegateGo':
        this.delegateGo();
        break;
      case 'assignDet': {
        const ids = this.selectedUnits().map((u) => u.id);
        const det = el.dataset.v === '' ? null : Number(el.dataset.v);
        if (ids.length) this.send({ type: 'assignUnits', unitIds: ids, detachmentId: det });
        this.toast(det === null ? `${ids.length} 個單位回到你手上` : `${ids.length} 個單位加入「${this.obs.detachments.find((d) => d.id === det)?.name ?? '?'}」`);
        break;
      }
      case 'llmModels':
        void this.llmModels();
        break;
      case 'llmLeave':
        this.leaveLlmMatch();
        break;
      case 'mapEditor':
        this.openEditor();
        break;
      case 'contentEditor':
        this.openContentEditor();
        break;
      case 'newMap':
        if (this.coop?.ownRoom) {
          this.leaveCoop();
          this.start((Math.random() * 1e9) | 0, this.customContent);
        } else if (this.remote) this.remote.control('restart');
        else this.start((Math.random() * 1e9) | 0, this.customContent);
        this.closeGameMenu(false);
        overlay.classList.remove('show');
        this.paused = false;
        break;
      case 'restart':
        if (this.coop?.ownRoom) {
          this.leaveCoop();
          this.start(this.seed, this.customContent, this.customMap);
        } else if (this.remote) this.remote.control('restart', this.seed);
        else this.start(this.seed, this.customContent, this.customMap);
        this.closeGameMenu(false);
        overlay.classList.remove('show');
        this.paused = false;
        break;
      case 'notes':
        this.showNotes = !this.showNotes;
        this.notesKey = '';
        break;
      case 'copySeed':
        this.copy(String(this.seed), '已複製種子');
        break;
      case 'replay':
        if (this.remote && this.lost) {
          overlayCard.dataset.kind = 'lost';
          overlayCard.innerHTML = '<h3>匯出這一局</h3><p>這一局已經停止，遊戲那一邊的紀錄也跟著關掉了，沒辦法匯出。遇到問題時可以用「回報問題」。</p><p><button data-action="report">回報問題</button> <button data-action="closeOverlay">關閉</button></p>';
          overlay.classList.add('show');
          this.gameMenuOpen = false;
        } else if (this.remote) this.remote.control('export');
        else this.showReplay();
        break;
      case 'copyReplay': {
        const ta = overlayCard.querySelector('#replayOut') as HTMLTextAreaElement;
        ta.select();
        this.copy(ta.value, '已複製重播');
        break;
      }
      case 'playReplay':
      case 'jumpReplay': {
        const ta = overlayCard.querySelector('#replayIn') as HTMLTextAreaElement;
        this.startPlayback(ta.value, a === 'jumpReplay');
        break;
      }
      case 'takeOver':
        this.takeOver();
        break;
      case 'exitPlayback':
        this.enterMenu();
        this.toast('已離開重播');
        break;
      case 'closeOverlay':
        this.closeDialog();
        break;
      case 'help':
      case 'closeHelp':
        this.toggleHelp();
        break;
      case 'produce':
        this.produce(Number(el.dataset.b), el.dataset.t as UnitType, this.shiftClick);
        break;
      case 'cancel':
        this.send({ type: 'cancelProduce', buildingId: Number(el.dataset.b) });
        break;
      case 'guard':
        this.setMode({ kind: 'guard' });
        break;
      case 'mmReport':
      case 'report':
        void this.showReport();
        break;
      case 'copyReport': {
        const ta = overlayCard.querySelector('#reportOut') as HTMLTextAreaElement;
        ta.select();
        this.copy(ta.value, '已複製，貼給 AI 就可以了');
        break;
      }
      case 'saveReport': {
        const ta = overlayCard.querySelector('#reportOut') as HTMLTextAreaElement;
        const d = new Date();
        const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
        void saveFile(`proxy-war 問題回報 ${stamp}.txt`, ta.value).then((m) => m && this.toast(m, 4000));
        break;
      }
      case 'saveReplay':
      {
        // What the dialog shows: this page's log, or the server's record in an online room.
        const text = (overlayCard.querySelector('#replayOut') as HTMLTextAreaElement | null)?.value ?? this.replayJson();
        let r: { seed?: number; tick?: number } = {};
        try {
          r = JSON.parse(text) as typeof r;
        } catch {
          // keep the default name
        }
        void saveFile(`proxy-war-${r.seed ?? this.seed}-${fmtTime(r.tick ?? this.state.tick).replace(':', 'm')}s.json`, text).then((m) => m && this.toast(m, 4000));
      }
        break;
      case 'selectArmy':
        this.selectArmy();
        break;
      case 'deselect':
        this.selection.clear();
        break;
      case 'cancelMode':
        this.setMode({ kind: 'normal' });
        break;
      case 'attackMove':
        this.setMode({ kind: 'attackMove' });
        break;
      case 'stance': {
        const ids = this.selectedUnits().map((u) => u.id);
        if (ids.length) this.send({ type: 'setStance', unitIds: ids, stance: el.dataset.v as Stance });
        break;
      }
      case 'stop': {
        const ids = this.selectedUnits().map((u) => u.id);
        if (ids.length) this.send({ type: 'stop', unitIds: ids });
        break;
      }
      case 'build':
        this.beginBuild(el.dataset.t as BuildingType);
        break;
      case 'pickHero':
        this.send({ type: 'pickHero', hero: el.dataset.t as HeroId });
        break;
      case 'talent':
        this.send({ type: 'chooseTalent', option: Number(el.dataset.v) });
        break;
      case 'skill':
        this.castSkill(Number(el.dataset.v));
        break;
    }
  }
}


function fmtTime(tick: number): string {
  const s = Math.floor(tick / TICK_RATE);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const app = new App();
const seedParam = Number(new URLSearchParams(location.search).get('seed'));
app.start(Number.isFinite(seedParam) && seedParam > 0 ? seedParam : (Math.random() * 1e9) | 0);

canvas.addEventListener('mousedown', (e) => app.onMouseDown(e));
window.addEventListener('mousemove', (e) => {
  if (e.target === canvas) app.mouse.inside = true;
  app.mouse.wx = e.clientX;
  app.mouse.wy = e.clientY;
  app.mouse.inWindow = true;
  app.mouseGone = null;
  app.onMouseMove(e);
});
canvas.addEventListener('mouseleave', () => (app.mouse.inside = false));
// The pointer left the page (not just the map). Through an edge (the last position was near it):
// keep edge-scrolling that way — in a frame (inside Claude) the mouse cannot stay on the edge.
// Elsewhere, or once the page loses focus (clicked outside), stop.
document.addEventListener('mouseout', (e) => {
  if (e.relatedTarget) return;
  app.mouse.inWindow = false;
  const near = 32;
  const x = e.clientX;
  const y = e.clientY;
  const dx = x <= near ? -1 : x >= window.innerWidth - near ? 1 : 0;
  const dy = y <= near ? -1 : y >= window.innerHeight - near ? 1 : 0;
  app.mouseGone = dx || dy ? { dx, dy } : null;
});
window.addEventListener('blur', () => (app.mouseGone = null));
window.addEventListener('mouseup', (e) => app.onMouseUp(e));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    app.camera.zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.15 : 1 / 1.15);
  },
  { passive: false },
);
window.addEventListener('keydown', (e) => app.onKey(e));
window.addEventListener('keyup', (e) => {
  app.keys.delete(e.key);
  if (e.key.toLowerCase() === 'v' && app.voice.listening) void app.voice.end();
});
void app.voice.ready.then((on) => app.agentPanel.setVoice(on));
window.addEventListener('blur', () => app.keys.clear());
window.addEventListener('resize', () => app.renderer.resize());
document.addEventListener('fullscreenchange', () => {
  app.renderer.resize();
  mainMenu.querySelectorAll('[data-action=fullscreen]').forEach((b) => (b.textContent = isFullscreen() ? '結束全螢幕' : '全螢幕'));
});
// HUD buttons act on mousedown so a HUD refresh between press and release cannot eat the click.
rbSlider.addEventListener('input', () => (app.seeking = true));
rbSlider.addEventListener('change', () => {
  app.seeking = false;
  app.seek(Number(rbSlider.value));
});
const artBar = $<HTMLDivElement>('arttest');
artBar.addEventListener('change', () => {
  const look = (artBar.querySelector('#atBarLook') as HTMLSelectElement | null)?.value ?? app.artChoice.look;
  const view = ((artBar.querySelector('#atBarView') as HTMLSelectElement | null)?.value ?? app.artChoice.view) as 'top' | 'tilt';
  const side = (i: number) => (artBar.querySelector(`#atBarSet${i}`) as HTMLSelectElement | null)?.value ?? app.artChoice.sides[i]!;
  void app.setArt(look, view, [side(0), side(1)]);
});
for (const el of [topbar, commands, overlay, replayBar, llmPanel, mainMenu, sideBanner, artBar]) {
  el.addEventListener('mousedown', (e) => {
    const t = (e.target as HTMLElement).closest('[data-action]') as HTMLElement | null;
    if (t && e.button === 0 && !(t as HTMLButtonElement).disabled) {
      e.preventDefault();
      app.shiftClick = e.shiftKey;
      app.onHudAction(t);
    }
  });
}
// Minimap: left = move camera, right = move order.
const minimapTo = (e: MouseEvent) => {
  const r = minimap.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * app.obs.map.width,
    y: ((e.clientY - r.top) / r.height) * app.obs.map.height,
  };
};
let minimapDrag = false;
minimap.addEventListener('mousedown', (e) => {
  const w = minimapTo(e);
  if (e.button === 0 && app.mode.kind === 'attackMove') {
    const ids = app.selectedUnits().map((u) => u.id);
    if (ids.length) app.send({ type: 'attackMove', unitIds: ids, x: w.x, y: w.y });
    app.setMode({ kind: 'normal' });
  } else if (e.button === 0 && app.mode.kind === 'guard') {
    app.guardAt(w.x, w.y);
    app.setMode({ kind: 'normal' });
  } else if (e.button === 0) {
    minimapDrag = true;
    app.camera.centerOn(w.x, w.y);
  } else if (e.button === 2) {
    app.rightClick(w.x, w.y);
  }
});
window.addEventListener('mousemove', (e) => {
  if (minimapDrag) {
    const w = minimapTo(e);
    app.camera.centerOn(w.x, w.y);
  }
});
window.addEventListener('mouseup', () => (minimapDrag = false));
minimap.addEventListener('contextmenu', (e) => e.preventDefault());

// Touch screens: gestures on the map (src/client/gestures.ts), taps on the minimap.
const gestures = new GestureRecognizer({
  tap: (x, y) => app.touchTap(x, y),
  pan: (dx, dy) => {
    app.camera.x -= dx / app.camera.zoom;
    app.camera.y -= dy * app.camera.perPxY;
  },
  zoom: (x, y, f) => app.camera.zoomAt(x, y, f),
  box: (phase, x, y) => app.touchBox(phase, x, y),
});
const markTouch = () => {
  if (app.touch) return;
  app.touch = true;
  document.body.classList.add('touch');
};
window.addEventListener('touchstart', markTouch, { passive: true, capture: true });
const onTouches = (e: TouchEvent, fn: (id: number, x: number, y: number, t: number) => void) => {
  e.preventDefault(); // no page scroll, zoom or mouse emulation over the map
  const r = canvas.getBoundingClientRect();
  for (const t of Array.from(e.changedTouches)) fn.call(gestures, t.identifier, t.clientX - r.left, t.clientY - r.top, performance.now());
};
canvas.addEventListener('touchstart', (e) => onTouches(e, gestures.down), { passive: false });
canvas.addEventListener('touchmove', (e) => onTouches(e, gestures.move), { passive: false });
canvas.addEventListener('touchend', (e) => onTouches(e, gestures.up), { passive: false });
canvas.addEventListener('touchcancel', (e) => {
  e.preventDefault();
  gestures.cancel();
});
const tickGestures = () => {
  gestures.tick(performance.now());
  requestAnimationFrame(tickGestures);
};
requestAnimationFrame(tickGestures);
const minimapTouch = (e: TouchEvent, first: boolean) => {
  e.preventDefault();
  const t = e.changedTouches[0];
  if (!t) return;
  const w = minimapTo(t as unknown as MouseEvent);
  if (first && app.mode.kind === 'attackMove') {
    const ids = app.selectedUnits().map((u) => u.id);
    if (ids.length) app.send({ type: 'attackMove', unitIds: ids, x: w.x, y: w.y });
    app.setMode({ kind: 'normal' });
  } else if (first && app.mode.kind === 'guard') {
    app.guardAt(w.x, w.y);
    app.setMode({ kind: 'normal' });
  } else app.camera.centerOn(w.x, w.y);
};
minimap.addEventListener('touchstart', (e) => minimapTouch(e, true), { passive: false });
minimap.addEventListener('touchmove', (e) => minimapTouch(e, false), { passive: false });

// A replay file picked in the 觀看重播 dialog goes into its text box.
overlay.addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id !== 'replayFile' || !t.files?.[0]) return;
  void t.files[0].text().then((text) => {
    const box = overlayCard.querySelector('#replayIn') as HTMLTextAreaElement | null;
    if (box) box.value = text;
  });
});

// Settings (title screen panel or in-game menu) and the skirmish map choice apply as they change.
for (const root of [mainMenu, overlay]) {
  root.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'llmModelPick') {
      const input = root.querySelector('#llmModel') as HTMLInputElement | null;
      if (input && t.value) input.value = t.value;
      return;
    }
    if (t.name === 'aiBlue') {
      root.querySelectorAll<HTMLElement>('.ai-blue').forEach((el) => (el.hidden = t.value !== 'claude'));
      return;
    }
    if (t.id === 'stEdge') app.settings.edgeScroll = t.checked;
    else if (t.id === 'stSpeed') {
      app.settings.scrollSpeed = Number(t.value);
      const v = root.querySelector('#stSpeedV');
      if (v) v.textContent = `${Number(t.value).toFixed(1)}×`;
    } else if (t.id === 'skMap') {
      const row = root.querySelector('#skSeedRow') as HTMLElement | null;
      if (row) row.hidden = t.value !== 'random';
      return;
    } else return;
    saveSettings(app.settings);
  });
}

app.enterMenu();
requestAnimationFrame(app.frame);
void claudeApp().then((f) => {
  app.hasClaudeApp = !!f;
  if (app.inMenu && !mmPanel.hidden && (app.menuPanel === 'vsAi' || app.menuPanel === 'watch')) app.showMenuPanel(app.menuPanel);
});
// Served by a proxy-war server: join its command-line room (classic `npm run server`), the room in
// ?room=CODE, or show its lobby. Opened from disk: ?room needs a host, so only the lobby button.
void detectServer().then((info) => {
  const code = new URLSearchParams(location.search).get('room');
  if (!info) return;
  app.serverInfo = info;
  // Pages from the desktop extension or a host may be older than the newest release: say so (best effort).
  void fetch(LATEST_RELEASE_API, { signal: AbortSignal.timeout(4000) })
    .then((r) => (r.ok ? r.json() : null))
    .then((rel: { tag_name?: string } | null) => {
      if (rel?.tag_name && newerVersion(rel.tag_name, BUILD)) {
        app.update = rel.tag_name;
        const note = document.createElement('div');
        note.id = 'mm-update';
        note.innerHTML = `有新版本 ${esc(rel.tag_name)}：主選單「在 Claude 對話裡指揮」可以下載。`;
        mainMenu.querySelector('.mm-foot')?.after(note);
        app.toast(`proxy-war 有新版本 ${rel.tag_name}，主選單「在 Claude 對話裡指揮」可以下載`, 8000);
      }
    })
    .catch(() => undefined);
  if (code) app.joinRoom(location.origin, code);
  else if (info.mainRoom) app.joinRoom(location.origin, info.mainRoom);
  else app.openOnlineDialog(location.origin, info);
});


type LlmSaved = Partial<Record<Provider, { baseUrl: string; model: string; apiKey?: string; maxTokens?: number; timeoutSec?: number; extra?: string; blueModel?: string; thinking?: string; language?: string }>> & {
  last?: Provider;
  /** Strategies written for LLM matches, kept between visits. */
  doctrine?: { red?: string; blue?: string };
};
/** The last saved LLM settings as a config, if complete (the API key only if it was remembered). */
function cfgFromSaved(): LlmConfig | null {
  const s = loadLlmSettings();
  const p = s.last;
  const c = p ? s[p] : undefined;
  if (!p || !c?.model || (p !== 'claude' && !c.baseUrl) || (p === 'anthropic' && !c.apiKey)) return null;
  let extra: Record<string, unknown> | undefined;
  try { extra = c.extra ? (JSON.parse(c.extra) as Record<string, unknown>) : undefined; } catch { extra = undefined; }
  return {
    provider: p, baseUrl: c.baseUrl, model: c.model, apiKey: c.apiKey ?? '', maxTokens: c.maxTokens, timeoutMs: (c.timeoutSec ?? 300) * 1000,
    retries: 2, extra, thinking: (c.thinking || undefined) as LlmConfig['thinking'], language: c.language ?? '繁體中文',
  };
}

function loadLlmSettings(): LlmSaved {
  try { return JSON.parse(localStorage.getItem('pw-llm') ?? '{}') as LlmSaved; } catch { return {}; }
}
function saveLlmSettings(p: Provider, c: LlmConfig, rememberKey: boolean, more: { extra: string; blueModel: string; doctrine?: { red: string; blue: string } }): void {
  try {
    const s = loadLlmSettings();
    s[p] = { baseUrl: c.baseUrl, model: c.model, maxTokens: c.maxTokens, timeoutSec: Math.round((c.timeoutMs ?? 300_000) / 1000), extra: more.extra, blueModel: more.blueModel, thinking: c.thinking, language: c.language ?? '', ...(rememberKey && c.apiKey ? { apiKey: c.apiKey } : {}) };
    s.last = p;
    if (more.doctrine) s.doctrine = more.doctrine;
    localStorage.setItem('pw-llm', JSON.stringify(s));
  } catch { /* no storage */ }
}

/** The simple AI-match choices (tiers, blue's controller) remembered in this browser. */
function loadAiChoices(): { tier: { red: string; blue: string }; blue: 'claude' | 'bot' } {
  const ok = (t: unknown) => (typeof t === 'string' && ['quick', 'default', 'complex'].includes(t) ? t : 'default');
  try {
    const v = JSON.parse(localStorage.getItem('pw-ai-match') ?? '{}') as { tier?: { red?: unknown; blue?: unknown }; blue?: unknown };
    return { tier: { red: ok(v.tier?.red), blue: ok(v.tier?.blue) }, blue: v.blue === 'bot' ? 'bot' : 'claude' };
  } catch {
    return { tier: { red: 'default', blue: 'default' }, blue: 'claude' };
  }
}
