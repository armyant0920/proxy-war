// 英雄測試區: one hero on a small field with rock, obstacles, practice targets and optional
// enemy waves, to try how a hero feels to control. Two control styles:
//   直接操控 (ARPG): WASD walks, the mouse aims, left/right click and 1-4 use skills.
//   點地移動 (MOBA): right click walks or attacks, Q W E R use skills at the cursor.
// Phone: a joystick on the left, skill buttons on the right (drag a button to aim).
// The game runs locally (the same simulation as matches); everything here sends commands.
import { LAB_CONTENT } from '../content/lab';
import { observe, REVIVE_REACH, TICK_RATE, type Command, type Observation, type ObsUnit, type GameState } from '../sim/index';
import { createSandbox, levelUp, resetProps, resetTargets, sendWave, stepSandbox, type SandboxSettings } from '../sim/sandbox';
import { createMission, step, type Level, type ObsMission, type ObsObjective } from '../sim/index';
import { ARCADE_LEVELS, SQUAD_CONTENT, SQUAD_LEVELS, squadLevel } from '../content/squad';
import { ArcadeHud, arcadeEndHtml, arcadeHelpHtml, arcadeResult, loadBest, saveBest } from './arcade';
import { LocalAgents } from '../bots/local';
import { GameSounds } from '../audio/game-sounds';
import { GameMusic } from '../audio/game-music';
import { DeviceLog } from './client-log';
import { lineFor } from './lines';
import { unlockAudio } from '../audio/synth';
import { isMusicOff, isMuted, setMusicOff, setMuted } from '../audio/store';
import type { Effect, SkillDef } from '../content/types';
import { Renderer } from './render';
import { Camera, playerColor, setPalette, SQUAD_COLORS } from './view';
import { Hero3D } from './hero-3d';
import { GlNote } from './gl-note';
import { drawPickup } from './pickup-icon';
import { shapePath } from './skill-fx';
import { esc } from './html';
import { CampaignUi, radio } from './campaign';
import { aimAssist, heavyShot, rollButton, specialButton } from './hero-feel';
import { rosterHtml, SquadCommand, type TalkDialect } from './squad-command';
import { makeReplay, type LoggedCommand, type TalkEntry } from '../bots/replay';
import { saveFile } from './save-file';
import { orderText, type SquadBot } from '../bots/squad-orders';
import { SQUAD_NAMES } from '../bots/squad-talk';
import { createLanes, laneRoster, ROLL } from '../sim/index';
import { HeroAhead } from './hero-ahead';
import { bodyFits, heroSpeed, inHand } from './hero-feel';
import { LANES_CONTENT, laneLevel, LANE_LEVELS } from '../content/lanes';
import { laneOrderText, type LaneBot, type LaneOrder } from '../bots/lane-orders';
import { laneView } from './lane-probe';
import { heroPortrait } from './lane-portrait';
import { LANE_HEROES } from '../art/lane-models';
import { drawLaneGlows, laneScoreHtml, LaneShots, laneXpFor } from './lane-draw';
import { aimShape, ATTACK_KEY, drawAim, keyOf, kitSlots, LANE_KEYS, skillColor } from './lane-kit';
import { laneMates, laneTalkPrompt, parseLaneTalk } from '../bots/lane-talk';
import { drawLaneGround, drawLaneMap, drawLaneOver, LANE_COLORS, LANE_ROCK, laneEndHtml, laneFeedback, laneHelpHtml, LaneNews, lanePanelHtml } from './lanes-ui';

type Mode = 'arpg' | 'moba' | 'follow' | 'twin';
const TICK_MS = 1000 / TICK_RATE;
/** Seconds of the own hero's walk the view leans ahead by (a lane game, where it is drawn ahead of the game). */
const CAM_LEAD = 0.22;
const KEYS: Record<Mode, string[]> = { arpg: ['1', '2', '3', '4'], moba: ['q', 'w', 'e', 'r'], follow: [], twin: [] };
/** The hero for each control style (the follow view's sees only ahead and fires by hand). */
const HERO: Record<Mode, string> = { arpg: 'trooper', moba: 'trooper', follow: 'trooper_follow', twin: 'trooper_follow' };
/** Control styles where the hero sees only ahead and fires by hand (weapons). */
const MANUAL = (m: Mode) => m === 'follow' || m === 'twin';
/** Two sticks: how far (px) the aim stick must be pushed before it fires, and a full push (px) for the longest throw. */
const AIM_DEAD = 16;
const AIM_FULL = 95;
/** How quickly the drawn sight cone catches up with a turn (ms; about 2/3 of the way in this time). */
const CONE_EASE_MS = 90;
/** Follow view: turning speed with keys (radians a second), and with a dragged finger or mouse (radians a pixel). */
const TURN_KEYS = 3.2;
const TURN_DRAG = 0.0085;
/** A quick slide turns more than a slow one (like phone shooters' accelerated turning): up to (1 + TURN_ACCEL_MAX) times. */
const TURN_ACCEL = 0.035;
const TURN_ACCEL_MAX = 1.2;
/** Slide this far down (px) on the fire button or the turning area: a quick turn round (180°). */
const QUICK_TURN_PX = 55;
/** How fast a quick turn swings round (radians a second). */
const QUICK_TURN_SPEED = 14;

/** What a skill's aim looks like before it is used: from its effects (the first shape found). */
interface Preview {
  kind: 'shot' | 'cone' | 'line' | 'circle' | 'self';
  range: number;
  radius: number;
  angle: number;
  width: number;
}

function previewOf(def: SkillDef, p: Record<string, number | undefined>): Preview {
  const num = (v: unknown, d: number) => (typeof v === 'number' ? v : typeof v === 'string' ? p[v.slice(1)] ?? d : d);
  const range = p.range ?? def.range;
  let out: Preview = { kind: def.target === 'self' ? 'self' : def.target === 'point' ? 'circle' : 'shot', range, radius: 1, angle: 60, width: 1 };
  const walk = (list: Effect[], depth: number): boolean => {
    for (const e of list) {
      if (e.do === 'area') {
        const r = num(e.radius, 1);
        if (e.shape === 'cone') out = { ...out, kind: 'cone', radius: r, angle: num(e.angle, 60) };
        else if (e.shape === 'line') out = { ...out, kind: 'line', radius: r, width: num(e.width, 1) };
        else out = { ...out, kind: def.target === 'point' ? 'circle' : out.kind === 'self' ? 'circle' : 'circle', radius: r };
        return true;
      }
      if (e.do === 'projectile' && depth === 0) out = { ...out, kind: 'shot', width: num(e.width, 0.15), range: typeof e.range === 'undefined' ? range : num(e.range, range) };
      const kids = (e as { onHit?: Effect[]; onLand?: Effect[]; onEnd?: Effect[] });
      for (const k of [kids.onLand, kids.onHit, kids.onEnd]) if (k && walk(k, depth + 1)) return true;
    }
    return false;
  };
  walk(def.effects ?? [], 0);
  return out;
}

interface Floater { x: number; y: number; text: string; born: number; color: string }

export class HeroLab {
  private root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private cam = new Camera();
  private renderer: Renderer;
  private h3d: Hero3D;
  private glNote = new GlNote();
  private state!: GameState;
  private obs!: Observation;
  private prev: Observation | null = null;
  private settings: SandboxSettings = { wavesEvery: 0 };
  private mode: Mode = 'arpg';
  private el = 55;
  private raf = 0;
  private acc = 0;
  private last = 0;
  private queue: Command[] = [];
  /** 'lab': the hero test area; 'squad': a squad mission (M7) with three AI teammates. */
  private scene: 'lab' | 'squad' = 'lab';
  /** The squad level being played (SQUAD_LEVELS id); the last one picked is remembered. */
  private levelId = loadKey(LEVEL_KEY) ?? 'hive';
  /** The campaign (v0.60): which tab of the level picker, what this browser has won, the kit carried along. */
  private camp = new CampaignUi((id) => talentText(this.obs, id));
  private helpWas = false;
  /** A lane game (英雄對抗, v0.63) is being played on this screen: its level id (null: a squad mission or the test area). */
  private laneId: string | null = null;
  private laneNews = new LaneNews();
  private laneShots = new LaneShots();
  /** The hero the player last picked for a lane game (kept in this browser); null: the level's first. */
  private lanePick: string | null = (() => { try { return localStorage.getItem('proxy-war:lane-hero'); } catch { return null; } })();
  /** A lane game's layer above the 3D bodies (bars, names, bolts, numbers): a tower must not hide a health bar. */
  private over!: HTMLCanvasElement;
  private scoreHtml = '';
  /**
   * The player's own hero drawn ahead of the game (a lane game; hero-ahead.ts): the screen's own
   * position for it, the input it walks by, where it expected the game to put it at the step
   * being run, the steer last asked for, a roll begun at the press, and a cast it stands still for.
   */
  private lead = new HeroAhead();
  private aheadOn = false;
  private inDir = { x: 0, y: 0 };
  private inAim: { x: number; y: number } | null = null;
  private aheadWant: { x: number; y: number } | null = null;
  private aheadKey = '';
  private localRoll: { x: number; y: number; at: number; seen: boolean; speed: number; dist: number; dash?: boolean } | null = null;
  /** A lane game: the skill whose key is held down, being aimed (its mark is on the ground; letting go casts it). */
  private laneAim: { slot: number; key: string } | null = null;
  private castHold = 0;
  /** The view's recoil from the hero's own shots (pixels, fading), and the red at the edges when it is hurt (0..1, fading). */
  private kick = { x: 0, y: 0 };
  private hurt = 0;
  private hurtShown = '';
  private agents: LocalAgents | null = null;
  /** Teammates' speech bubbles (scripted for now), and when each last said something. */
  private bubbles: { id: number; text: string; until: number }[] = [];
  private spoke = new Map<string, number>();
  private endShown = false;
  /** A one-round game (v0.60): your kills and streak, and the moment the game holds after a big hit (ms clock). */
  private arc = new ArcadeHud();
  private holdUntil = 0;
  private sounds = new GameSounds();
  private music = new GameMusic();
  /** What this device went through (smoothness, sticks, fingers), carried by 匯出這一局. */
  private dlog = new DeviceLog();
  private stepsThisFrame = 0;
  /** The frame meter (key P): time spent per part, for telling where a stutter comes from. */
  /**
   * The frame meter (P). Per frame: game steps, 2D drawing, 3D drawing, and our other script
   * (steering, camera, the page's text); what is left of the gap between frames is not ours to
   * time from here (memory clearing, the graphics card, other tabs): "未歸類".
   */
  private perf = { on: false, frames: 0, worst: 0, sim: 0, draw: 0, gl: 0, other: 0, since: 0, lastFrame: 0, hitches: 0, calls: 0, fog: 0, cur: { sim: 0, draw: 0, gl: 0, other: 0 }, worstParts: { sim: 0, draw: 0, gl: 0, other: 0 } };
  private held = new Set<string>();
  private steerSent = { dx: 0, dy: 0 };
  /** The special weapon now in its own place ('' none). */
  private spKey = '';
  private mouse = { x: 0, y: 0, in: false };
  /** Skill slot being aimed (key or button held), cast when let go. */
  private armed: { slot: number; touch?: { id: number; x0: number; y0: number; x: number; y: number } } | null = null;
  private stick: { id: number; x0: number; y0: number; x: number; y: number; t0?: number } | null = null;
  private floaters: Floater[] = [];
  private shake = 0;
  private touch = false;
  /** The mission panel unfolded (all its details) or folded to the one line of what to do now. */
  /** The upgrade choice opened (it waits folded as a small button until the player opens it). */
  private talentOpen = false;
  /** A finger down on the reload button (it reloads if let go there). */
  private reloadTap: { id: number; x: number; y: number } | null = null;
  private missionOpen = (() => { try { return localStorage.getItem(MISSION_OPEN_KEY) === '1'; } catch { return false; } })();
  private helpOpen = true;
  private paused = false;
  // ---- follow view ----
  /** Which way the hero faces (radians on the ground, x right, y down): the view turns with it. */
  private heading = -Math.PI / 2;
  private weapon = 0;
  private firing: { id: number; t0?: number; moved?: boolean } | null = null;
  private turnDrag: { id: number; x: number; y0: number; turned: boolean } | null = null;
  /** The angle the sight cone is drawn at (eased toward where the hero faces). */
  private coneAng: number | null = null;
  /** Two sticks: the right thumb's aim stick, and how far a throw goes (tiles). */
  private aimStick: { id: number; x0: number; y0: number; x: number; y: number; t0: number; from?: 'button' | 'skill'; slot?: number } | null = null;
  /** Two sticks on a computer: the right button is held to throw a grenade where the mouse is. */
  private lobbing: number | null = null;
  /**
   * Switched off from the frame meter, to find what makes a frame slow: the 3D bodies (gl), the
   * 3D layer hidden but still drawn (glhide: is it the drawing or the blending of the layers?),
   * the 3D layer's smoothed edges (aa). The 2D layers' switches are the renderer's `off`.
   */
  private diag = { gl: false, glhide: false, aa: false };
  /** The upgrades that were on show when one was last taken (a second press before the next ones arrive is not a choice among them). */
  private talentPickedAt = 0;
  private feetHeld = false;
  private diagOff(v: string): boolean {
    return v === 'fog' || v === 'fx' ? this.renderer.off[v] : !!this.diag[v as keyof HeroLab['diag']];
  }
  private aimDist = 0;
  private aiming = false;
  /** What is left of a quick turn (radians), swung round over a few frames. */
  private turnLeft = 0;
  private steerKey = '';
  private firedTick = -1;
  /** A quick click or tap on the trigger still fires once (if the weapon is ready within a moment). */
  private shotUntil = 0;
  /** Where the hero stands on screen in the follow view (its ground point), and the view's turn. */
  private pivot = { x: 0, y: 0, hx: 0, hy: 0, angle: 0 };

  constructor(private onClose: () => void, private toast: (msg: string) => void) {
    this.root = document.createElement('div');
    this.root.id = 'herolab';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="hl-top">
        <b class="hl-title">英雄測試區</b><span class="ch-test">測試中</span>
        <span class="hl-group hl-modes">操作
          <button class="lab-only" data-hl="mode:arpg" title="WASD 走路，滑鼠瞄準">直接操控</button><button class="lab-only" data-hl="mode:moba" title="右鍵點地走路，QWER 放技能">點地移動</button><button data-hl="mode:follow" title="畫面跟著英雄轉，只看得到前方；自己開火">跟隨視角</button><button data-hl="mode:twin" title="畫面不轉，只看得到瞄準的方向；左手移動、右手瞄準開火">雙搖桿</button></span>
        <span class="hl-group lab-only">敵人
          <button data-hl="waves:0">不派</button><button data-hl="waves:12">每 12 秒一波</button><button data-hl="wave">現在派一波</button></span>
        <span class="hl-group">視角
          <button data-hl="el:55">斜角</button><button data-hl="el:90">正上方</button></span>
        <button class="lab-only" data-hl="reset">重設靶子和障礙</button>
        <button class="lab-only" data-hl="level" title="測試用：直接升一級，看天賦">英雄升一級</button>
        <button class="sq-only" data-hl="restart">重新開始</button>
        <button class="sq-only" data-hl="export" title="把這一局存成檔案，拖進和 Claude 的對話就能一起查發生了什麼">匯出這一局</button>
        <span class="grow"></span>
        <button data-hl="bodies" title="角色看不到、怪怪的或畫面很卡時換一種畫法：「精細」用顯示卡畫，「簡化」不用">角色畫法：精細</button>
        <button data-hl="mute" title="遊戲音效（在「更多 → 音效編輯器」可以改）">聲音：開</button>
        <button class="sq-only" data-hl="music" title="背景音樂（在「更多 → 音效編輯器」的「音樂」可以改）">音樂：開</button>
        <button data-hl="help" title="快捷鍵 H">操作說明</button>
        <button data-hl="close">返回</button>
      </div>
      <div class="hl-stage">
        <canvas id="hlCanvas"></canvas>
        <canvas class="hl-over" id="hlOver" hidden></canvas>
        <div class="lk-score" id="hlScore" hidden></div>
        <button class="hl-menu" data-hl="menu" aria-expanded="false" title="操作、視角、聲音、匯出、說明、返回">☰ 選單</button>
        <div class="hl-hud" id="hlHud"></div>
        <div class="hl-talent" id="hlTalent" hidden></div>
        <div class="hl-mission" id="hlMission" hidden></div>
        <div class="hl-perf" id="hlPerf" hidden>每秒 <b data-p="fps">–</b> 張｜每張平均：<span data-p="avg"></span>｜3D 每張 <span data-p="calls">–</span> 批｜戰霧每秒重算 <span data-p="fog">–</span> 次<br>卡頓（超過 25 ms）<span data-p="hitch">–</span> 次｜最慢一張 <span data-p="worst">–</span></div>
        <div class="hl-perfoff" id="hlPerfOff" hidden><span>暫時關掉，看卡頓會不會消失：</span><button data-hl="perfoff:gl">3D 英雄</button><button data-hl="perfoff:glhide">3D 照算不顯示</button><button data-hl="perfoff:aa">3D 抗鋸齒</button><button data-hl="perfoff:fog">戰霧</button><button data-hl="perfoff:fx">特效</button></div>
        <canvas class="hl-mini" id="hlMini" width="216" height="132" hidden></canvas>
        <div class="hl-hurt" id="hlHurt"></div>
        <button class="hl-act" id="hlAct" hidden></button>
        <div class="hl-end" id="hlEnd" hidden></div>
        <div class="hl-help" id="hlHelp"></div>
      </div>`;
    document.body.appendChild(this.root);
    this.canvas = this.root.querySelector('#hlCanvas') as HTMLCanvasElement;
    this.renderer = new Renderer(this.canvas, this.cam);
    this.h3d = new Hero3D();
    this.renderer.bodies = (u) => this.h3d.has(u);
    this.renderer.buildingBodies = (type) => this.h3d.hasBuilding(type);
    this.renderer.placeUnit = (u) => (this.aheadOn && u.id === this.obs.hero?.unitId ? this.lead.pos() : null);
    this.renderer.fx.propBodies = false; // (obstacles are bodies too: drawn by the 3D layer, with or without the graphics card)
    this.h3d.plain = (() => { try { return localStorage.getItem(PLAIN_KEY) === '1'; } catch { return false; } })();
    this.renderer.fx.headLift = (u, z) => this.h3d.headLift(u, z);
    // Bullets and gun flashes come from the 3D model's gun, not the shooter's feet.
    this.renderer.fx.drawShots = () => !this.h3d.drawsShots;
    this.renderer.fx.flashFor = (id) => !(this.h3d.drawsShots && this.h3d.hasMuzzle(id));
    this.h3d.hitAt = this.renderer.fx.hitAt;
    this.h3d.hitDir = this.renderer.fx.hitDir;
    this.renderer.fx.impactLift = (z) => (this.h3d.drawsShots ? this.h3d.lift(GUN_HEIGHT, z) : 0);
    // The 3D bodies: their own layer right over the field (not copied into it each frame, which
    // made the picture stutter), at no more than 1.5 pixels per screen point.
    const dpr = () => Math.min(1.5, window.devicePixelRatio || 1);
    this.h3d.canvas.className = 'hl-3d';
    this.canvas.after(this.h3d.canvas);
    this.renderer.midLayer = (ctx, r) => {
      // No 3D surface (never given, or taken away): the bodies are painted the plain way onto this picture, and the player is told.
      this.glNote.render(this.root, this.h3d.report().state);
      if (this.diag.gl) { this.h3d.canvas.hidden = true; return; }
      const t0 = performance.now();
      const pv = this.pivot;
      const c = this.h3d.render(r.obs, r.prev, r.alpha, this.cam, r.now, dpr(), this.mode === 'follow'
        ? { hx: pv.hx, hy: pv.hy, fx: Math.cos(this.heading), fy: Math.sin(this.heading), sx: pv.x, sy: pv.y }
        : undefined, ctx);
      this.h3d.canvas.hidden = !c;
      // (Which way the bodies are drawn, readable from outside: tests, and anyone looking at the page.)
      const way = this.h3d.hardware ? 'fine' : this.h3d.painted ? 'plain' : 'plain-empty';
      if (this.root.dataset.bodies !== way) { this.root.dataset.bodies = way; this.renderTop(); }
      // Drawn but not shown: the layer stays out of the picture without being dropped from it.
      this.h3d.canvas.style.visibility = this.diag.glhide ? 'hidden' : '';
      this.perf.gl += performance.now() - t0;
    };
    // Follow view: the field turns about the hero's spot so the way it faces is up.
    this.renderer.viewXform = (ctx) => {
      if (this.mode !== 'follow') return;
      const pv = this.pivot;
      const hs = this.cam.toScreen(pv.hx, pv.hy);
      ctx.translate(pv.x, pv.y);
      ctx.scale(1, this.tilt());
      ctx.rotate(pv.angle);
      ctx.translate(-hs.x, -hs.y);
    };
    // The captain's order bar (squad missions): words → Claude → each teammate's order.
    this.talk = new SquadCommand({
      obs: () => this.obs,
      order: (seat) => this.squadBot(seat)?.order,
      setOrder: (seat, order) => { const b = this.squadBot(seat); if (b) b.order = order; },
      setAction: (seat, action) => { const b = this.squadBot(seat); if (b) b.action = { ...action }; },
      aim: () => this.talkAim(),
      say: (seat, text) => this.mateSays(seat, text),
      heard: (words, orders, error) => this.talkLog.push({ tick: this.state.tick, words, orders, ...(error ? { error } : {}) }),
      startMission: () => this.queue.push({ type: 'startMission' }),
      toast: (msg) => this.toast(msg),
      dialect: () => (this.laneId ? this.laneDialect() : null),
    }, matchMedia('(pointer: coarse)').matches);
    this.root.querySelector('.hl-stage')!.appendChild(this.talk.el);
    this.root.querySelector('.hl-stage')!.appendChild(this.talk.editorEl);
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.bindInput();
  }

  private talk: SquadCommand;
  /** This squad mission so far, for 匯出這一局: every command, and what the captain said. */
  private matchLog: LoggedCommand[] = [];
  private talkLog: TalkEntry[] = [];

  /** Save this squad mission as a replay file (to drop into a chat with Claude and look at together). */
  private async exportMatch(): Promise<void> {
    if (this.scene !== 'squad' || !(this.state.mission || this.state.lanes)) return;
    const what = this.state.lanes ? { lanes: { level: this.laneLevel().level, humans: [0], pick: this.state.lanes.roster[0] } } : { mission: { level: this.level().level, humans: [0], ...(this.camp.start ? { start: this.camp.start } : {}) } };
    const r = { ...makeReplay(this.state, this.matchLog, { ...what, talk: this.talkLog, pid: 0 }), client: { ...this.dlog.log, gl: this.h3d.report() } };
    const secs = Math.floor(this.state.tick / TICK_RATE);
    const name = `proxy-war ${this.state.lanes ? '英雄對抗' : '小隊闖關'} ${this.state.seed} ${Math.floor(secs / 60)}m${String(secs % 60).padStart(2, '0')}s.json`;
    const msg = await saveFile(name, JSON.stringify(r));
    this.toast(msg || '存好了：把這個檔案拖進和 Claude 的對話，說一下大概第幾秒哪裡怪');
  }

  /** A teammate seat's agent (squad missions). */
  private squadBot(seat: number): SquadBot | undefined {
    return this.agents?.agents.find((a) => a.pid === seat)?.bot as SquadBot | undefined;
  }

  /** An allied hero's agent in a lane game. */
  private laneBot(seat: number): LaneBot | undefined {
    return this.laneId ? (this.agents?.agents.find((a) => a.pid === seat)?.bot as LaneBot | undefined) : undefined;
  }

  private laneLevel() {
    return laneLevel(this.laneId ?? '') ?? LANE_LEVELS[0]!;
  }

  /** A lane game's orders through the order bar: the prompt for the captain's words, and Claude's answer carried out. */
  private laneDialect(): TalkDialect {
    const mates = () => laneMates(this.obs.lanes!, 0);
    return {
      prompt: (words) => laneTalkPrompt(words, this.obs, new Map(mates().map((n) => [n.seat, this.laneBot(n.seat)?.order ?? { kind: 'free' }] as const))),
      apply: (text) => {
        const got = parseLaneTalk(text, this.obs);
        if ('error' in got) return got;
        for (const r of got.replies) { const b = this.laneBot(r.seat); if (b) b.order = r.order; }
        const name = (seat: number) => mates().find((n) => n.seat === seat)?.name ?? String(seat);
        this.root.dataset.laneOrders = JSON.stringify(mates().map((n) => this.laneBot(n.seat)?.order ?? null));
        return { said: got.replies.map((r) => ({ seat: r.seat, reply: r.reply })), log: got.replies.map((r) => `${name(r.seat)}: ${JSON.stringify(r.order)}「${r.reply}」`).concat(got.say ? [`say「${got.say}」`] : []), say: got.say };
      },
    };
  }

  /** Where the captain points, for "go there": the mouse on the field, else a few tiles ahead. */
  private talkAim(): { x: number; y: number } | null {
    const h = this.hero();
    if (!h) return null;
    if (this.mouse.in && !this.touch) return this.cam.toWorld(this.mouse.x, this.mouse.y);
    return { x: h.x + Math.cos(this.heading) * 6, y: h.y + Math.sin(this.heading) * 6 };
  }

  /** A teammate's speech bubble. */
  private mateSays(seat: number, text: string): void {
    const u = this.obs.units.find((x) => x.owner === seat && this.obs.content.units[x.type]?.hero);
    if (!u) return;
    this.bubbles = this.bubbles.filter((b) => b.id !== u.id);
    this.bubbles.push({ id: u.id, text, until: performance.now() + 3500 });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(scene: 'lab' | 'squad' = 'lab', level?: string, lane: string | null = null): void {
    this.scene = scene;
    this.laneId = scene === 'squad' ? lane : null;
    this.root.classList.toggle('squad', scene === 'squad');
    this.root.classList.toggle('lanes', !!this.laneId);
    (this.root.querySelector('.hl-title') as HTMLElement).textContent = this.laneId ? '英雄對抗' : scene === 'squad' ? '小隊闖關' : '英雄測試區';
    setPalette(this.laneId ? LANE_COLORS : scene === 'squad' ? SQUAD_COLORS : null);
    this.renderer.rockLook = this.laneId ? LANE_ROCK : null;
    if (scene === 'squad' && !MANUAL(this.mode)) this.mode = 'twin';
    // A lane game is played with the fixed view (aim with the mouse or the right thumb).
    if (this.laneId) this.mode = 'twin';
    this.talk.useOrders(this.laneId ? 'lanes' : 'squad');
    this.root.hidden = false;
    this.touch = matchMedia('(pointer: coarse)').matches;
    this.talk.show(scene === 'squad');
    if (scene === 'squad') this.levelId = level ?? this.camp.startLevel(loadKey(LEVEL_KEY));
    this.newField();
    this.helpOpen = true;
    this.renderTop();
    this.renderHelp();
    this.resize();
    this.last = performance.now();
    cancelAnimationFrame(this.raf);
    const loop = (t: number) => {
      if (this.root.hidden) return;
      this.frame(t);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  close(): void {
    this.root.hidden = true;
    this.music.stop();
    setPalette(null);
    cancelAnimationFrame(this.raf);
    this.h3d.reset();
    this.onClose();
  }

  private newField(): void {
    // No 3D surface last time: the browser may give one now (a new level is a good moment to ask again).
    this.h3d.retry();
    this.matchLog = [];
    this.talkLog = [];
    this.bubbles = [];
    this.spoke.clear();
    this.endShown = false;
    this.arc.reset();
    this.holdUntil = 0;
    (this.root.querySelector('#hlEnd') as HTMLElement).hidden = true;
    this.laneNews.reset();
    this.laneShots.reset();
    this.laneAim = null;
    this.aheadOn = false;
    this.aheadKey = '';
    this.localRoll = null;
    this.h3d.own = null;
    this.hurt = 0;
    (this.root.querySelector('#hlMini') as HTMLElement).hidden = !this.laneId;
    this.over = this.root.querySelector('#hlOver') as HTMLCanvasElement;
    this.over.hidden = !this.laneId;
    (this.root.querySelector('#hlScore') as HTMLElement).hidden = !this.laneId;
    this.renderer.fx.ichor = !this.laneId;
    if (this.laneId) {
      // Seat 0 is you; the other five heroes are scripted, each through the gateway; the last two seats are the sides' troops.
      this.state = createLanes(this.laneLevel().level, LANES_CONTENT, 1 + Math.floor(Math.random() * 1e6), [0], this.lanePick ?? undefined);
      radio(this.root, '');
      const n = this.state.lanes!.sides[0].heroes.length;
      this.agents = new LocalAgents(this.state, [...Array.from({ length: 2 * n }, (_, i) => (i === 0 ? 'human' as const : 'lane' as const)), null, null]);
    } else if (this.scene === 'squad') {
      // Seat 0 is you; seats 1-3 are teammates on the scripted plan (through the gateway); seat 4 the creatures.
      this.state = createMission(this.level().level, SQUAD_CONTENT, 1 + Math.floor(Math.random() * 1e6), [0], this.camp.begin(this.levelId));
      radio(this.root, '');
      this.agents = new LocalAgents(this.state, ['human', 'squad', 'squad', 'squad', null]);
      // Until the captain says otherwise, each teammate waits where it starts; in a level that
      // does not wait for orders (the first one), they come along with the captain instead.
      const wait = !!this.level().level.waitForOrders;
      for (const a of this.agents.agents) {
        const u = this.state.units.find((x) => x.id === this.state.players[a.pid]?.hero?.unitId);
        if (u) (a.bot as SquadBot).order = wait ? { kind: 'hold', x: u.x, y: u.y } : { kind: 'follow' };
      }
    } else {
      this.state = createSandbox(HERO[this.mode], { content: LAB_CONTENT });
      this.agents = null;
    }
    this.settings.fog = MANUAL(this.mode);
    // (A lane game's map is known from the start: places out of sight are only dimmed.)
    this.renderer.fogExplored = this.laneId ? 110 : MANUAL(this.mode) ? 205 : 120;
    this.renderer.fogUnseen = this.laneId ? 110 : 240;
    this.aimStick = null;
    // The follow view starts in the dark: only what the hero sees from here.
    if (this.settings.fog && this.scene === 'lab') this.state.vision[0]!.fill(0);
    this.weapon = 0;
    this.firing = null;
    this.turnDrag = null;
    this.steerKey = '';
    this.obs = observe(this.state, 0);
    this.prev = null;
    this.renderer.reset();
    this.h3d.reset();
    // Every kind of bug this level can bring, posed now (behind the briefing) rather than the
    // first time one shows up, which froze phones for a moment mid-fight.
    if (this.scene === 'squad' && !this.laneId) this.h3d.prewarm(levelCreatures(this.level().level, this.state));
    this.steerSent = { dx: 0, dy: 0 };
    this.queue = [{ type: 'steer', unitIds: [this.heroId()], dx: 0, dy: 0 }];
    const hu = this.state.units.find((u) => u.id === this.heroId());
    if (hu) this.heading = Math.atan2(hu.fy, hu.fx);
    // A phone in a squad mission sees a little further (v0.60: bugs were on you a second after they showed).
    this.cam.zoom = this.touch ? (this.scene === 'squad' ? 24 : 30) : 40;
    // A lane game is seen from closer (one hero's fight, not a squad's): things cross the screen faster.
    if (this.laneId) this.cam.zoom = this.touch ? 32 : 52;
    this.setEl(this.el);
  }

  /** Ground squash of the tilted view (1 looking straight down). */
  private tilt(): number {
    return this.el >= 89.9 ? 1 : Math.sin((this.el * Math.PI) / 180);
  }

  private setEl(el: number): void {
    this.el = el;
    // The follow view turns and squashes the field itself (viewXform); the camera stays flat.
    this.cam.tilt = this.mode === 'follow' ? 1 : this.tilt();
    this.h3d.el = el >= 89.9 ? 89.9 : el;
    const h = this.hero();
    if (h) this.cam.centerOn(h.x, h.y);
  }

  private heroId(): number {
    return this.state.players[0]!.hero?.unitId ?? -1;
  }

  private hero(): ObsUnit | undefined {
    const id = this.obs.hero?.unitId;
    return id != null ? this.obs.units.find((u) => u.id === id) : undefined;
  }

  // ---------- loop ----------
  private frame(t: number): void {
    const dt = Math.min(250, t - this.last);
    this.last = t;
    const pf = this.perf;
    // The gap since the last frame, and what the last frame itself spent (ours); the rest of a
    // long gap was the browser (clearing memory, drawing, other tabs).
    if (pf.lastFrame) {
      const gap = t - pf.lastFrame;
      if (gap > 25) pf.hitches++;
      if (gap > pf.worst) { pf.worst = gap; pf.worstParts = { ...pf.cur }; }
    }
    pf.lastFrame = t;
    pf.frames++;
    const f0 = performance.now();
    const gl0 = pf.gl;
    this.updateSteer();
    const s0 = performance.now();
    // A squad mission waits while its instructions are open: nobody moves until you press 開始.
    // It also waits while you choose an upgrade (you play alone: nobody else is held up), and for
    // the blink a big hit holds everything.
    const choice = this.obs.hero?.talentChoice ?? null;
    if (this.talentOpen && !choice) { this.talentOpen = false; this.renderHud(); }
    // A pick already asked for goes through first: the game takes the one step that applies it, however long this frame took.
    const picking = this.queue.some((c) => c.type === 'chooseTalent');
    const waiting = this.scene === 'squad' && (this.helpOpen || this.talk.editing || (this.talentOpen && !!choice && !picking));
    if (!this.paused && !waiting && t >= this.holdUntil) {
      this.aheadFrame(dt, t);
      this.acc += dt;
      // At most a few game steps in one frame: after a long pause, drop the rest instead of
      // making the next frame longer still.
      let n = 0;
      while (this.acc >= TICK_MS && n < 3) {
        this.acc -= TICK_MS;
        this.tick(t);
        n++;
      }
      this.stepsThisFrame = n;
      if (this.acc >= TICK_MS) this.acc = 0;
    }
    const simT = performance.now() - s0;
    pf.sim += simT;
    const alpha = this.paused || waiting ? 1 : this.acc / TICK_MS;
    // Camera follows the hero (a little ahead toward the aim in direct control).
    const h = this.hero();
    if (this.mode === 'follow') this.followFrame(dt, alpha, t);
    else if (h) {
      const p = this.prev?.units.find((u) => u.id === h.id);
      const own = this.aheadOn ? this.lead.pos() : null;
      const hx = own ? own.x : p ? p.x + (h.x - p.x) * alpha : h.x;
      const hy = own ? own.y : p ? p.y + (h.y - p.y) * alpha : h.y;
      let tx = hx, ty = hy;
      // Drawn ahead: the view leans the way the hero is going, so it eases toward where it will be, not where it was.
      if (own) { const v = this.lead.velocity(); tx += v.x * CAM_LEAD; ty += v.y * CAM_LEAD; }
      if ((this.mode === 'arpg' || this.mode === 'twin') && this.mouse.in && !this.touch) {
        const a = this.cam.toWorld(this.mouse.x, this.mouse.y);
        tx += (a.x - hx) * 0.15;
        ty += (a.y - hy) * 0.15;
      } else if (this.mode === 'twin' && this.aiming) {
        // A phone: the view leans the way you aim, so more of what you shoot at is on screen.
        tx += Math.cos(this.heading) * 2.4;
        ty += Math.sin(this.heading) * 2.4;
      }
      const cw = this.cam.viewW / this.cam.zoom / 2, ch = this.cam.viewH / (this.cam.zoom * this.cam.tilt) / 2;
      const cx = this.cam.x + cw, cy = this.cam.y + ch;
      const k = Math.min(1, dt / 120);
      this.cam.centerOn(cx + (tx - cx) * k, cy + (ty - cy) * k);
      this.cam.clamp(this.obs.map.width, this.obs.map.height);
    }
    // Aim: the hero faces the cursor in direct control (or the stick while aiming on a phone).
    let aimAt = this.aimPoint();
    // Phone: face where the stick points right away (the walk itself starts on the next game step).
    if (!aimAt && h && this.stick && (this.steerSent.dx || this.steerSent.dy)) aimAt = { x: h.x + this.steerSent.dx * 3, y: h.y + this.steerSent.dy * 3 };
    this.h3d.aim = h && aimAt && (this.mode === 'arpg' || this.armed) ? { id: h.id, x: aimAt.x, y: aimAt.y } : null;
    if (this.mode === 'follow' && h) this.h3d.aim = { id: h.id, x: this.pivot.hx + Math.cos(this.heading) * 3, y: this.pivot.hy + Math.sin(this.heading) * 3 };
    if (this.mode === 'twin' && h) {
      if (!this.aiming) this.heading = Math.atan2(h.fy, h.fx);
      this.h3d.aim = this.aiming ? { id: h.id, x: h.x + Math.cos(this.heading) * 3, y: h.y + Math.sin(this.heading) * 3 } : null;
    }
    // The sight cone, smooth while walking (the tile fog only changes each game step).
    const cone = h ? this.obs.content.units[h.type]?.cone : undefined;
    if (MANUAL(this.mode) && h && cone) {
      const p = this.prev?.units.find((u) => u.id === h.id);
      const lp = (a: number, b: number) => (p ? a + (b - a) * alpha : b);
      // Turn the drawn cone along the short way round and ease it, so a quick turn (or a
      // wobbling thumb) sweeps instead of snapping. It only ever lags behind what the hero sees.
      const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
      const a1 = Math.atan2(h.fy, h.fx);
      const a0 = p ? Math.atan2(p.fy, p.fx) : a1;
      const target = a0 + wrap(a1 - a0) * (p ? alpha : 1);
      this.coneAng = this.coneAng === null ? target : this.coneAng + wrap(target - this.coneAng) * (1 - Math.exp(-dt / CONE_EASE_MS));
      this.renderer.sightCone = { x: lp(p?.x ?? h.x, h.x), y: lp(p?.y ?? h.y, h.y), fx: Math.cos(this.coneAng), fy: Math.sin(this.coneAng), ...cone };
    } else { this.renderer.sightCone = null; this.coneAng = null; }
    const fade = Math.exp(-dt / 55);
    this.kick.x *= fade;
    this.kick.y *= fade;
    const sx = (this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0) + this.kick.x;
    const sy = (this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0) + this.kick.y;
    this.shake *= 0.86;
    if (this.hurt > 0.004 || this.hurtShown) {
      this.hurt *= Math.exp(-dt / 220);
      const o = this.hurt > 0.004 ? this.hurt.toFixed(2) : '0';
      if (o !== this.hurtShown) { (this.root.querySelector('#hlHurt') as HTMLElement).style.opacity = o; this.hurtShown = o === '0' ? '' : o; }
    }
    this.cam.x += sx / this.cam.zoom;
    this.cam.y += sy / this.cam.zoom;
    const d0 = performance.now();
    this.renderer.render({ obs: this.obs, prev: this.prev, alpha, selection: new Set(), box: null, ghost: null, now: t, debugRevealAll: false, detLabels: new Map() });
    this.cam.x -= sx / this.cam.zoom;
    this.cam.y -= sy / this.cam.zoom;
    this.overlay(alpha, t);
    if (this.laneId) this.drawLanes(alpha, t);
    else if (this.scene === 'squad') { this.drawMission(alpha, t); this.renderMission(); }
    this.renderHud();
    this.heroAt(alpha);
    if (this.root.dataset.probe) this.probe(alpha);
    const drawT = performance.now() - d0;
    pf.draw += drawT;
    if (pf.on) { pf.calls += this.h3d.calls(); }
    if (pf.on && t - pf.since >= 1000) this.showPerf(t);
    const other = Math.max(0, performance.now() - f0 - simT - drawT);
    pf.other += other;
    pf.cur = { sim: simT, draw: drawT - (pf.gl - gl0), gl: pf.gl - gl0, other };
    this.dlog.frame(dt, simT, drawT - (pf.gl - gl0), pf.gl - gl0, other, this.stepsThisFrame);
    const a = this.aimStick;
    this.dlog.sticks(this.state.tick, !!this.stick, a ? Math.hypot(a.x - a.x0, a.y - a.y0) : null, () => ({ music: this.scene === 'squad' && !isMusicOff(), sound: !isMuted(), holds: a && this.throwing() ? 'throw' : a && this.working() ? 'work' : undefined }));
    this.stepsThisFrame = 0;
  }

  private tick(now: number): void {
    this.aheadStep();
    const cmds = this.queue.splice(0).map((command) => ({ player: 0, command }));
    let res;
    if (this.agents) {
      const all = [...cmds, ...this.agents.commands()];
      // Every command of the step, for 匯出這一局 (the game is deterministic: these rebuild it exactly).
      if (this.scene === 'squad') for (const c of all) this.matchLog.push([this.state.tick, c.player, c.command]);
      res = step(this.state, all).slice(0, cmds.length);
    } else res = stepSandbox(this.state, cmds, this.settings);
    res.forEach((r, i) => {
      if (cmds[i]!.command.type !== 'useSkill') return;
      this.dlog.shot(r.ok, r.ok ? undefined : r.reason);
      // Counts for tests (and for problem reports): skills the game took and refused.
      const d = this.root.dataset;
      if (r.ok) d.casts = String(Number(d.casts ?? 0) + 1);
      else {
        d.refused = String(Number(d.refused ?? 0) + 1);
        d.refusedWhy = r.reason;
        this.toast(SKILL_NO[r.reason] ?? '現在不能用這個技能');
      }
    });
    this.prev = this.obs;
    this.obs = observe(this.state, 0);
    this.aheadSettle();
    if (this.laneId) this.lanesStep(now);
    else if (this.scene === 'squad') this.squadNews(now);
    const me = this.hero();
    this.arcadeStep(now, me);
    this.sounds.update(this.obs, this.prev, me ? { x: me.x, y: me.y } : null);
    if (this.scene === 'squad') this.music.update(this.obs, me ? { x: me.x, y: me.y } : null);
    // (A lane game draws its troops' and towers' shots itself, as bolts in their side's colour: lane-draw.ts.)
    this.renderer.addShots(this.laneId ? this.obs.events.filter((e) => !LaneShots.owns(e, this.obs)) : this.obs.events, this.obs, now, this.prev);
    this.h3d.events(this.obs.events, this.obs, now);
    for (const e of this.obs.events) if (e.fx === 'area' && e.shape === 'circle') this.shake = Math.max(this.shake, 9);
    for (const e of this.obs.events) if (e.fx === 'cast' && me && e.shooterId === me.id && heavyShot(this.obs, e.skill)) this.shake = Math.max(this.shake, 7);
    // Damage and healing numbers.
    const before = new Map(this.prev.units.map((u) => [u.id, u.hp]));
    // A lane game is full of soldiers hurting each other: numbers only for what the player's hero deals and takes.
    const mine = this.laneId ? this.ownHits(me) : null;
    for (const u of this.obs.units) {
      const h0 = before.get(u.id);
      if (h0 === undefined || (mine && !mine.has(u.id))) continue;
      const d = Math.round(h0 - u.hp);
      if (d >= 3) this.floaters.push({ x: u.x, y: u.y, text: String(d), born: now, color: u.owner === 0 ? '#ff8a7a' : '#fff1c2' });
    }
    const was = new Map((this.prev.props ?? []).map((p) => [p.id, p.hp]));
    for (const p of this.obs.props ?? []) {
      const d = Math.round((was.get(p.id) ?? p.hp) - p.hp);
      if (d >= 3) this.floaters.push({ x: p.tx + p.w / 2, y: p.ty + p.h / 2, text: String(d), born: now, color: '#d8c9a0' });
    }
    const live = new Set((this.obs.props ?? []).map((p) => p.id));
    for (const p of this.prev.props ?? []) if (!live.has(p.id)) this.floaters.push({ x: p.tx + p.w / 2, y: p.ty + p.h / 2, text: '擊破', born: now, color: '#ffd166' });
    if (this.floaters.length > 80) this.floaters.splice(0, this.floaters.length - 80);
  }

  // ---------- input ----------
  private bindInput(): void {
    const cv = this.canvas;
    window.addEventListener('resize', () => { if (this.isOpen) this.resize(); });
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen || e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (k === 'escape') {
        if (this.armed) this.armed = null;
        else if (this.helpOpen) { this.helpOpen = false; this.renderHelp(); }
        return;
      }
      if (e.repeat) return;
      // H (or ?) opens and closes this area's own instructions, like 「操作說明」 on top.
      if (k === 'h' || k === '?') {
        this.helpOpen = !this.helpOpen;
        this.renderHelp();
        return;
      }
      this.held.add(k);
      if (this.scene === 'squad' && !this.laneId && k === 'e') { this.interact(); return; }
      // Orders: hold V to speak, Enter to type.
      if (this.scene === 'squad' && this.talk.padKey(k)) { e.preventDefault(); this.held.delete(k); return; }
      if (this.scene === 'squad' && k === 'v') { this.talk.listen(); return; }
      if (this.scene === 'squad' && k === 'enter') { e.preventDefault(); this.held.clear(); this.talk.focus(); return; }
      if (k === 'p') { this.perf.on = !this.perf.on; this.showPerf(performance.now()); return; }
      if (k === 't' && this.obs.hero?.talentChoice) { this.talentOpen = !this.talentOpen; this.renderHud(); return; }
      // The upgrades on show: 1 2 3 take one (v0.61; no reaching for the mouse in a fight).
      if (this.talentOpen && this.obs.hero?.talentChoice && (k === '1' || k === '2' || k === '3')) { this.pickTalent(Number(k) - 1); return; }
      // A lane game: Q E R are the hero's skills (at the mouse), the space bar rolls like Shift.
      if (this.laneId) {
        const i = LANE_KEY_INDEX[k];
        if (i !== undefined) { if (k === ' ') { e.preventDefault(); this.held.delete(k); } this.laneKey(i, k); return; }
        if (k === 'escape' && this.laneAim) { this.laneAim = null; return; }
      }
      if (MANUAL(this.mode)) {
        if (k === 'r') { this.reload(); return; }
        if (k === 'shift') { this.roll(); return; }
        if (k === '1' || k === '2' || k === '3' || k === '4') this.selectWeapon(Number(k) - 1);
        else if (k === 'f') this.followSkill();
        else if (k === 'x' && this.mode === 'follow') this.quickTurn();
        if (k === ' ') e.preventDefault();
        return;
      }
      const slot = KEYS[this.mode].indexOf(k);
      if (slot >= 0 && this.skillUsable(slot)) {
        this.armed = { slot };
        e.preventDefault();
      }
      if (this.mode === 'moba' && k === 's') this.queue.push({ type: 'stop', unitIds: [this.heroId()] });
    });
    window.addEventListener('keyup', (e) => {
      if (!this.isOpen) return;
      const k = e.key.toLowerCase();
      this.held.delete(k);
      // A lane game: letting go of a skill's key casts it where the mouse is.
      if (this.laneAim?.key === k) { const slot = this.laneAim.slot; this.laneAim = null; this.castSlot(slot); return; }
      if (this.scene === 'squad' && k === 'v' && this.talk.listening) void this.talk.stopListening();
      const slot = KEYS[this.mode].indexOf(k);
      if (slot >= 0 && this.armed?.slot === slot && !this.armed.touch) {
        this.cast(slot);
        this.armed = null;
      }
    });
    window.addEventListener('blur', () => this.held.clear());
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointermove', (e) => {
      const r = cv.getBoundingClientRect();
      // Only a mouse (or pen) aims by pointing; a finger on the field is the stick, not an aim.
      if (e.pointerType !== 'touch') this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top, in: true };
      if (this.stick?.id === e.pointerId) { this.stick.x = e.clientX; this.stick.y = e.clientY; }
      if (this.armed?.touch?.id === e.pointerId) { this.armed.touch.x = e.clientX; this.armed.touch.y = e.clientY; }
    });
    cv.addEventListener('pointerleave', () => { this.mouse.in = false; });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.cam.zoom = Math.max(18, Math.min(64, this.cam.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    }, { passive: false });
    // Sound may only start after the player touches or presses something.
    this.root.addEventListener('pointerdown', () => unlockAudio(), true);
    window.addEventListener('keydown', () => { if (this.isOpen) unlockAudio(); });
    cv.addEventListener('pointerdown', (e) => {
      if (this.scene === 'squad') this.talk.dismiss();
      const r = cv.getBoundingClientRect();
      if (e.pointerType !== 'touch') this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top, in: true };
      else if (this.mode === 'moba') this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top, in: false };
      if (this.helpOpen) { this.helpOpen = false; this.renderHelp(); }
      if (this.mode === 'twin') {
        // Left half (touch): the move stick. Right half (touch): the aim stick (aims, fires while pushed).
        // Mouse: aims by pointing; left button fires.
        cv.setPointerCapture(e.pointerId);
        if (e.pointerType === 'touch') {
          this.touch = true;
          if (e.clientX - r.left < r.width * 0.5 && !this.stick) this.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now() };
          else if (!this.aimStick) this.aimStick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now() };
        } else if (e.button === 0) { this.firing = { id: e.pointerId }; this.shotUntil = performance.now() + 300; }
        else if (e.button === 2 && this.laneId) this.lockAt(e.clientX - r.left, e.clientY - r.top); // a lane game: the right button picks the target
        else if (e.button === 2) this.lobbing = e.pointerId; // the right button: a grenade, thrown on letting go
        this.dlog.input('down', e, e.clientX - r.left < r.width * 0.5 ? 'field-left' : 'field-right', this.stick?.id ?? null, this.aimStick?.id ?? null);
        return;
      }
      if (this.mode === 'follow') {
        // Left half (touch): the stick. Right half (touch) or the right mouse button: drag to turn.
        // Left mouse button: fire.
        cv.setPointerCapture(e.pointerId);
        if (e.pointerType === 'touch') {
          this.touch = true;
          if (e.clientX - r.left < r.width * 0.5 && !this.stick) this.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
          else if (!this.turnDrag) this.turnDrag = { id: e.pointerId, x: e.clientX, y0: e.clientY, turned: false };
        } else if (e.button === 2) this.turnDrag = { id: e.pointerId, x: e.clientX, y0: e.clientY, turned: false };
        else if (e.button === 0) { this.firing = { id: e.pointerId }; this.shotUntil = performance.now() + 300; }
        return;
      }
      if (e.pointerType === 'touch') {
        this.touch = true;
        cv.setPointerCapture(e.pointerId);
        if (this.mode === 'arpg' && e.clientX - r.left < r.width * 0.55 && !this.stick) {
          this.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
        } else if (this.mode === 'moba') this.moveOrAttack();
        return;
      }
      if (this.armed && e.button === 2) { this.armed = null; return; }
      if (this.armed && e.button === 0) { this.cast(this.armed.slot); this.armed = null; return; }
      if (this.mode === 'arpg') {
        if (e.button === 0) this.cast(0);
        else if (e.button === 2) this.cast(1);
      } else if (e.button === 2) this.moveOrAttack();
    });
    const up = (e: PointerEvent) => {
      this.dlog.input(e.type === 'pointercancel' ? 'cancel' : 'up', e, 'field', this.stick?.id ?? null, this.aimStick?.id ?? null);
      if (this.stick?.id === e.pointerId) {
        // A lane game: a quick tap on the walking side of the screen picks (or lets go of) the target too.
        const st = this.stick;
        if (this.laneId && e.type === 'pointerup' && st.t0 !== undefined && performance.now() - st.t0 < 250 && Math.hypot(st.x - st.x0, st.y - st.y0) < 10) { const r = cv.getBoundingClientRect(); this.lockAt(st.x0 - r.left, st.y0 - r.top); }
        this.stick = null;
      }
      if (this.turnDrag?.id === e.pointerId) this.turnDrag = null;
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('lostpointercapture', (e) => this.dlog.input('lost', e, 'field', this.stick?.id ?? null, this.aimStick?.id ?? null));
    // Squad mission: the button for the job at hand (a mission spot the hero stands at).
    (this.root.querySelector('#hlAct') as HTMLElement).addEventListener('pointerdown', (e) => { e.preventDefault(); this.interact(); });
    // Phone skill buttons: press, drag to aim, let go to use; a tap uses it straight ahead.
    const hud = this.root.querySelector('#hlHud') as HTMLElement;
    hud.addEventListener('pointerup', (e) => {
      const r = this.reloadTap;
      if (r && r.id === e.pointerId && Math.hypot(e.clientX - r.x, e.clientY - r.y) < 14) this.reload();
      if (r?.id === e.pointerId) this.reloadTap = null;
    });
    hud.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-roll]')) { e.preventDefault(); this.roll(); return; }
      // Reload on a tap (let go where it went down), so a thumb that rests on it and pushes only aims.
      const rl = t.closest('[data-reload]');
      if (rl) { e.preventDefault(); this.reloadTap = { id: e.pointerId, x: e.clientX, y: e.clientY }; if (this.mode !== 'twin') return; }
      if (this.mode === 'twin') {
        // Two sticks: every button is also a stick, so a thumb that lands on one still aims.
        // A weapon button takes that weapon (a tap only takes it); the skill button aims the
        // skill and uses it on letting go (a tap: where the hero faces).
        // (The reload button too: a thumb resting on it still aims and fires when pushed.)
        const w = t.closest('[data-weapon]') as HTMLElement | null;
        const sk = rl ? null : t.closest('[data-slot]');
        if (!w && !sk && !rl) return;
        e.preventDefault();
        this.touch ||= e.pointerType === 'touch';
        if (w) this.selectWeapon(Number(w.dataset.weapon));
        if (!this.aimStick) this.aimStick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), from: w || rl ? 'button' : 'skill', ...(sk ? { slot: Number((sk as HTMLElement).dataset.slot) } : {}) };
        this.dlog.input('down', e, w ? 'weapon' : 'skill', this.stick?.id ?? null, this.aimStick?.id ?? null);
        return;
      }
      if (MANUAL(this.mode)) {
        const fire = t.closest('[data-fire]');
        const w = t.closest('[data-weapon]') as HTMLElement | null;
        const sk = t.closest('[data-slot]');
        if (fire) {
          // The fire button is also the turning control: hold to fire, slide the same thumb to
          // turn. Two thumbs then cover all three: left moves, right fires and turns.
          e.preventDefault();
          this.firing = { id: e.pointerId };
          this.shotUntil = performance.now() + 300;
          this.turnDrag = { id: e.pointerId, x: e.clientX, y0: e.clientY, turned: false };
          (fire as HTMLElement).classList.add('held');
        }
        else if (w) {
          // A weapon button is also a trigger: hold it to fire that weapon (and slide to turn),
          // so changing weapons does not mean letting go of the fire button first.
          e.preventDefault();
          this.selectWeapon(Number(w.dataset.weapon));
          this.firing = { id: e.pointerId, t0: performance.now(), moved: false };
          this.turnDrag = { id: e.pointerId, x: e.clientX, y0: e.clientY, turned: false };
        }
        else if (t.closest('[data-next]')) { e.preventDefault(); this.selectWeapon(this.weapon + 1); }
        else if (sk) { e.preventDefault(); this.followSkill(); }
        return;
      }
      const b = t.closest('[data-slot]') as HTMLElement | null;
      if (!b) return;
      e.preventDefault();
      const slot = Number(b.dataset.slot);
      if (e.pointerType !== 'touch') {
        // Mouse on a skill button: aim with the mouse, click the field to use it.
        if (this.skillUsable(slot)) this.armed = { slot };
        return;
      }
      if (!this.skillUsable(slot)) return;
      b.setPointerCapture(e.pointerId);
      this.armed = { slot, touch: { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY } };
    });
    // The finger may leave the button while aiming: follow it and let go anywhere on the screen.
    window.addEventListener('pointermove', (e) => {
      if (this.armed?.touch?.id === e.pointerId) { this.armed.touch.x = e.clientX; this.armed.touch.y = e.clientY; }
      if (this.aimStick?.id === e.pointerId) { this.aimStick.x = e.clientX; this.aimStick.y = e.clientY; }
      // Turning: a drag on the right side of the field, the right mouse button, or the fire button.
      if (this.turnDrag?.id === e.pointerId) {
        const dx = e.clientX - this.turnDrag.x;
        if (this.firing?.id === e.pointerId && (Math.abs(dx) > 2 || Math.abs(e.clientY - this.turnDrag.y0) > 8)) this.firing.moved = true;
        this.heading += dx * TURN_DRAG * (1 + Math.min(TURN_ACCEL_MAX, Math.abs(dx) * TURN_ACCEL));
        this.turnDrag.x = e.clientX;
        // A slide down on a touch screen: turn round (once per press; slide back up to arm it again).
        if (e.pointerType === 'touch') {
          const down = e.clientY - this.turnDrag.y0;
          if (!this.turnDrag.turned && down > QUICK_TURN_PX) { this.turnDrag.turned = true; this.quickTurn(); }
          else if (this.turnDrag.turned && down < QUICK_TURN_PX / 3) { this.turnDrag.turned = false; this.turnDrag.y0 = e.clientY; }
        }
      }
    });
    const releaseFire = () => this.root.querySelector('[data-fire]')?.classList.remove('held');
    window.addEventListener('pointerup', (e) => {
      if (this.isOpen) this.dlog.input('up', e, 'page', this.stick?.id ?? null, this.aimStick?.id ?? null);
      if (this.lobbing === e.pointerId) { this.lobbing = null; this.lobAtMouse(); }
      if (this.aimStick?.id === e.pointerId) this.releaseAim();
      if (this.firing?.id === e.pointerId) {
        // A thrown weapon goes when the trigger is let go: press, turn (even right round), let go.
        // (A quick tap on a weapon button only takes that weapon.)
        const f = this.firing;
        const tapped = f.t0 !== undefined && !f.moved && performance.now() - f.t0 < 250;
        if (this.throwing() && !tapped) this.shotUntil = performance.now() + 300;
        this.firing = null;
        releaseFire();
      }
      if (this.turnDrag?.id === e.pointerId) this.turnDrag = null;
      if (this.armed?.touch?.id !== e.pointerId) return;
      this.cast(this.armed.slot);
      this.armed = null;
    });
    window.addEventListener('pointercancel', (e) => {
      if (this.isOpen) this.dlog.input('cancel', e, 'page', this.stick?.id ?? null, this.aimStick?.id ?? null);
      if (this.armed?.touch?.id === e.pointerId) this.armed = null;
      if (this.firing?.id === e.pointerId) { this.firing = null; releaseFire(); }
      if (this.turnDrag?.id === e.pointerId) this.turnDrag = null;
      if (this.aimStick?.id === e.pointerId) this.aimStick = null;
    });
  }

  /** Direct control: walk where WASD (or the stick) points; tell the game only when it changes. */
  private updateSteer(): void {
    if (this.mode === 'follow') return this.followSteer();
    if (this.mode === 'twin') return this.twinSteer();
    if (this.mode !== 'arpg') return;
    let dx = 0, dy = 0;
    if (this.stick) {
      const vx = this.stick.x - this.stick.x0, vy = this.stick.y - this.stick.y0;
      const l = Math.hypot(vx, vy);
      if (l > 9) {
        // Screen down is squashed ground: undo it so the stick's angle is the walking angle.
        dx = vx / l;
        dy = vy / l / this.cam.tilt;
        const m = Math.hypot(dx, dy);
        dx /= m; dy /= m;
        // Round to 5° steps so a wobbling thumb does not flood the game with orders.
        const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 36)) * (Math.PI / 36);
        dx = Math.round(Math.cos(a) * 1000) / 1000;
        dy = Math.round(Math.sin(a) * 1000) / 1000;
      }
    } else {
      if (this.held.has('w')) dy -= 1;
      if (this.held.has('s')) dy += 1;
      if (this.held.has('a')) dx -= 1;
      if (this.held.has('d')) dx += 1;
    }
    if (dx !== this.steerSent.dx || dy !== this.steerSent.dy) {
      this.steerSent = { dx, dy };
      if (this.heroId() >= 0) this.queue.push({ type: 'steer', unitIds: [this.heroId()], dx, dy });
    }
  }

  private moveOrAttack(): void {
    const w = this.cam.toWorld(this.mouse.x, this.mouse.y);
    const enemy = this.enemyNear(w.x, w.y);
    const id = this.heroId();
    if (enemy) this.queue.push({ type: 'attack', unitIds: [id], targetId: enemy.id });
    else {
      this.queue.push({ type: 'move', unitIds: [id], x: w.x, y: w.y });
      this.renderer.addMarker('moveMark', w.x, w.y, performance.now());
    }
  }

  /** An enemy under the cursor: its feet or its standing body. */
  private enemyNear(x: number, y: number): ObsUnit | undefined {
    let best: ObsUnit | undefined, bd = Infinity;
    const lift = this.el >= 89.9 ? 0 : 1 / Math.tan((this.el * Math.PI) / 180);
    for (const u of this.obs.units) {
      if (this.obs.allies.includes(u.owner)) continue;
      const up = this.h3d.heightOf(u) * lift * 0.5;
      const d = Math.min(Math.hypot(u.x - x, u.y - y), Math.hypot(u.x - x, u.y - up - y));
      if (d < 0.9 && d < bd) { best = u; bd = d; }
    }
    return best;
  }

  /** Where the hero aims: the cursor, or the phone's skill button drag. */
  private aimPoint(): { x: number; y: number } | null {
    const h = this.hero();
    if (!h) return null;
    const t = this.armed?.touch;
    if (t) {
      const sk = this.skill(this.armed!.slot);
      const vx = t.x - t.x0, vy = t.y - t.y0;
      const l = Math.hypot(vx, vy);
      if (l < 12) {
        // A tap: straight ahead, where the hero faces (a thrown skill lands most of the way out).
        const f = this.h3d.faceOf(h.id) ?? 0;
        const def = sk ? this.obs.content.skills[sk.id] : undefined;
        const d = def?.target === 'point' ? (sk?.range ?? 8) * 0.7 : (sk?.range ?? 8);
        return { x: h.x + Math.sin(f) * d, y: h.y + Math.cos(f) * d };
      }
      const reach = Math.min(1, l / 110) * (sk?.range ?? 8);
      const dx = vx / l, dy = vy / l / this.cam.tilt;
      const m = Math.hypot(dx, dy);
      return { x: h.x + (dx / m) * Math.max(reach, 0.5), y: h.y + (dy / m) * Math.max(reach, 0.5) };
    }
    if (this.touch && !this.mouse.in) return null;
    return this.cam.toWorld(this.mouse.x, this.mouse.y);
  }

  private skill(slot: number) {
    return this.obs.hero?.skills[slot];
  }

  private skillUsable(slot: number): boolean {
    const s = this.skill(slot);
    return !!s && s.unlocked && !!this.hero();
  }

  private cast(slot: number): void {
    const h = this.hero();
    const s = this.skill(slot);
    if (!h || !s) return;
    let at = this.aimPoint();
    if (!at) {
      // A tap with nothing to aim at: straight ahead of where it walks.
      at = { x: h.x + (this.steerSent.dx || 1) * 3, y: h.y + this.steerSent.dy * 3 };
    }
    this.queue.push({ type: 'useSkill', slot, x: at.x, y: at.y });
  }

  // ---------- follow view ----------
  /** The hero's weapons (skills marked as weapons), as skill slots. */
  private weapons(): number[] {
    const H = this.obs.hero;
    if (!H) return [];
    return H.skills.map((s, i) => (this.obs.content.skills[s.id]?.weapon ? i : -1)).filter((i) => i >= 0);
  }

  /** Reload the weapon in hand (R, or the 「裝填」 button; it also reloads by itself when empty). */
  private reload(): void {
    const slot = this.weapons()[this.weapon];
    const sk = slot !== undefined ? this.obs.hero?.skills[slot] : undefined;
    if (!sk?.mag || sk.reloadIn || (sk.ammo ?? 0) >= sk.mag) return;
    this.queue.push({ type: 'reload', slot: slot! });
  }

  private selectWeapon(i: number): void {
    const w = this.weapons();
    if (!w.length) return;
    const to = ((i % w.length) + w.length) % w.length;
    // Taking out something to use once: the gun in hand is remembered, and comes back after the use.
    if (this.isItem(w[to]!) && !this.isItem(w[this.weapon] ?? -1)) this.gunBefore = this.weapon;
    this.weapon = to;
  }

  /** Is the skill in this slot a thing to use (not a gun)? */
  private isItem(slot: number): boolean {
    const s = this.obs.hero?.skills[slot];
    return !!s && !!this.obs.content.skills[s.id]?.item;
  }
  private gunBefore = 0;
  private itemLeft = 0;

  /** The point a shot or throw goes to: straight ahead, a thrown one most of the way out. */
  private ahead(slot: number): { x: number; y: number } | null {
    const h = this.hero();
    const sk = this.obs.hero?.skills[slot];
    if (!h || !sk) return null;
    const def = this.obs.content.skills[sk.id];
    const d = def?.target === 'point' ? (this.mode === 'twin' && this.aimDist > 0 ? Math.min(sk.range, this.aimDist) : 0.75 * sk.range) : sk.range;
    return { x: h.x + Math.cos(this.heading) * d, y: h.y + Math.sin(this.heading) * d };
  }

  /** Turn round fast (classic quick turn): the view swings 180° in about a quarter second. */
  private quickTurn(): void {
    if (this.turnLeft === 0) this.turnLeft = Math.PI;
  }

  /** The skill that is not a weapon (震盪衝擊): straight ahead. */
  private followSkill(): void {
    const H = this.obs.hero;
    if (!H) return;
    const slot = H.skills.findIndex((s) => !this.obs.content.skills[s.id]?.weapon);
    const at = slot >= 0 ? this.ahead(slot) : null;
    if (at) this.queue.push({ type: 'useSkill', slot, x: at.x, y: at.y });
  }

  /**
   * A lane game's skill key going down (Q, E, Shift or space, R: the hero's skills that are not
   * its basic attack, in order). Its own way of moving goes off at once, the way it walks; the
   * others are aimed while the key is held (the mark on the ground) and cast when it is let go.
   */
  private laneKey(i: number, key: string): void {
    const H = this.obs.hero;
    const slot = kitSlots(this.obs)[i];
    const sk = slot === undefined ? undefined : H?.skills[slot];
    if (!H || !sk || slot === undefined || !this.hero()) return;
    if (!sk.unlocked) { this.toast(`${sk.name}要 ${this.obs.content.skills[sk.id]?.unlock ?? 2} 級才能用`); return; }
    if (sk.readyIn > 0) { this.toast(`${sk.name}還要等 ${Math.ceil(sk.readyIn / TICK_RATE)} 秒`); return; }
    if (i === 2 || aimShape(this.obs, slot)?.shape === 'dash') this.castMove(slot);
    else this.laneAim = { slot, key };
  }

  /** A lane hero's skill cast where the mouse is (a phone: the way it aims). */
  private castSlot(slot: number): void {
    const h = this.hero();
    if (!h || !this.obs.hero?.skills[slot]) return;
    const from = this.aheadOn ? this.lead.pos() : h;
    const at = this.obs.content.skills[this.obs.hero.skills[slot]!.id]?.target === 'self' ? { x: from.x, y: from.y } : this.mouse.in && !this.touch ? this.cam.toWorld(this.mouse.x, this.mouse.y) : this.ahead(slot);
    if (at) { this.queue.push({ type: 'useSkill', slot, x: at.x, y: at.y }); this.actNow(slot, at); }
  }

  /**
   * A lane hero's own way of moving (Shift or space): the way it walks; standing, the way it
   * aims. A dash is drawn from the press (aheadFrame), like everything the own hero does.
   */
  private castMove(slot: number): void {
    const h = this.hero(), sk = this.obs.hero?.skills[slot];
    if (!h || !sk || !inHand(this.obs, h) || this.localRoll) return;
    const from = this.aheadOn ? this.lead.pos() : h;
    const aim = this.mouse.in && !this.touch ? this.cam.toWorld(this.mouse.x, this.mouse.y) : null;
    const al = aim ? Math.hypot(aim.x - from.x, aim.y - from.y) || 1 : 1;
    const d = this.inDir.x || this.inDir.y ? this.inDir : aim ? { x: (aim.x - from.x) / al, y: (aim.y - from.y) / al } : { x: Math.cos(this.heading), y: Math.sin(this.heading) };
    const at = { x: from.x + d.x * sk.range, y: from.y + d.y * sk.range };
    this.queue.push({ type: 'useSkill', slot, x: at.x, y: at.y });
    this.actNow(slot, at);
    const dash = (this.obs.content.skills[sk.id]?.effects ?? []).find((e) => e.do === 'dash');
    const shape = aimShape(this.obs, slot);
    if (dash && dash.do === 'dash' && shape) {
      const speed = typeof dash.speed === 'number' ? dash.speed : 20;
      this.localRoll = { x: d.x, y: d.y, at: performance.now(), seen: false, speed, dist: shape.radius, dash: true };
      this.castHold = 0;
    }
  }

  /** A skill button let go (two sticks): that skill, the way it was aimed. */
  private castAhead(slot: number): void {
    const at = this.ahead(slot);
    if (at) { this.queue.push({ type: 'useSkill', slot, x: at.x, y: at.y }); this.actNow(slot, at); }
  }

  /**
   * A lane game: the enemy (a unit, or a building) under this point of the field becomes the
   * hero's target, which it keeps firing at; a point with no enemy under it lets the target go.
   */
  private lockAt(sx: number, sy: number): void {
    const w = this.cam.toWorld(sx, sy);
    const lift = this.el >= 89.9 ? 0 : 1 / Math.tan((this.el * Math.PI) / 180);
    const unit = this.enemyNear(w.x, w.y);
    // A building: its footprint, or its body standing up from it.
    const building = unit ? undefined : this.obs.buildings.find((b) => b.visible && !this.obs.allies.includes(b.owner) && w.x >= b.tx - 0.3 && w.x <= b.tx + b.w + 0.3 && w.y <= b.ty + b.h + 0.3 && w.y >= b.ty - 0.3 - this.h3d.buildingHeight(b.id) * lift);
    const id = unit?.id ?? building?.id ?? null;
    if (id === null && !this.hero()?.lock) return;
    this.queue.push({ type: 'target', targetId: id });
    this.root.dataset.locked = id === null ? '' : String(id);
  }

  /** Each frame: turning, the view, and where the hero stands on screen. */
  private followFrame(dt: number, alpha: number, now: number): void {
    const turn = (this.held.has('d') || this.held.has('arrowright') ? 1 : 0) - (this.held.has('a') || this.held.has('arrowleft') ? 1 : 0);
    this.heading += turn * TURN_KEYS * (dt / 1000);
    if (this.turnLeft !== 0) {
      const step = Math.sign(this.turnLeft) * Math.min(Math.abs(this.turnLeft), QUICK_TURN_SPEED * (dt / 1000));
      this.heading += step;
      this.turnLeft -= step;
    }
    const h = this.hero();
    if (h) {
      const p = this.prev?.units.find((u) => u.id === h.id);
      this.pivot.hx = p ? p.x + (h.x - p.x) * alpha : h.x;
      this.pivot.hy = p ? p.y + (h.y - p.y) * alpha : h.y;
    }
    // The hero a little below the middle: more room to see ahead.
    this.pivot.x = this.cam.viewW / 2;
    this.pivot.y = this.cam.viewH * 0.66;
    this.pivot.angle = -Math.PI / 2 - this.heading;
    this.root.dataset.heading = this.heading.toFixed(3);
    void now;
  }

  /** Walking (relative to the way it faces), facing, and the trigger; orders only when they change. */
  private followSteer(): void {
    const id = this.heroId();
    if (id < 0) return;
    let fwd = (this.held.has('w') || this.held.has('arrowup') ? 1 : 0) - (this.held.has('s') || this.held.has('arrowdown') ? 1 : 0);
    let side = (this.held.has('e') ? 1 : 0) - (this.held.has('q') ? 1 : 0);
    if (this.stick) {
      const vx = this.stick.x - this.stick.x0, vy = this.stick.y - this.stick.y0;
      const l = Math.hypot(vx, vy);
      if (l > 9) {
        fwd = -vy / l;
        side = vx / l;
      }
    }
    // Working a mission spot: only walking away stops it (looking round does not); no firing.
    if (this.working() && fwd === 0 && side === 0) return;
    const fx = Math.cos(this.heading), fy = Math.sin(this.heading);
    let dx = fwd * fx - side * fy;
    let dy = fwd * fy + side * fx;
    const m = Math.hypot(dx, dy);
    if (m > 1e-6) { dx /= m; dy /= m; } else { dx = 0; dy = 0; }
    // Round so small wobbles do not flood the game with orders (about half a degree).
    const q = (v: number) => Math.round(v * 200) / 200;
    const key = [q(dx), q(dy), q(fx), q(fy)].join(',');
    if (key !== this.steerKey) {
      this.steerKey = key;
      this.queue.push({ type: 'steer', unitIds: [id], dx: q(dx), dy: q(dy), ax: q(fx), ay: q(fy), autoFire: false });
    }
    // Holding the trigger: fire the weapon in hand each time it is ready (once per game step).
    const H = this.obs.hero;
    const slot = this.weapons()[this.weapon];
    const wants = (this.firing && !this.throwing()) || this.held.has(' ') || performance.now() < this.shotUntil;
    if (wants && H && slot !== undefined && H.skills[slot]!.readyIn === 0 && this.firedTick !== this.obs.tick) {
      const at = this.ahead(slot);
      if (at) {
        this.queue.push({ type: 'useSkill', slot, x: at.x, y: at.y });
        this.firedTick = this.obs.tick;
        this.shotUntil = 0;
      }
    }
  }

  /** Two sticks: the aim stick's push as a ground direction (undoing the tilt) and its length (px), or null. */
  private aimVector(): { x: number; y: number; len: number } | null {
    const a = this.aimStick;
    if (!a) return null;
    const vx = a.x - a.x0, vy = a.y - a.y0;
    const len = Math.hypot(vx, vy);
    if (len < AIM_DEAD) return null;
    const gx = vx, gy = vy / this.cam.tilt;
    const m = Math.hypot(gx, gy);
    return { x: gx / m, y: gy / m, len };
  }

  /** The weapon in hand is thrown (lands on a point) rather than fired. */
  private throwing(): boolean {
    const slot = this.weapons()[this.weapon];
    const sk = slot !== undefined ? this.obs.hero?.skills[slot] : undefined;
    return !!sk && this.obs.content.skills[sk.id]?.target === 'point';
  }

  /** The thrown weapon (a grenade), whatever is in hand: its slot. */
  private throwSlot(): number | undefined {
    const H = this.obs.hero;
    return this.weapons().find((s) => this.obs.content.skills[H?.skills[s]?.id ?? '']?.target === 'point');
  }

  /** Right button let go: a grenade to where the mouse is (as far as it reaches), if it is ready. */
  private lobAtMouse(): void {
    const slot = this.throwSlot();
    const sk = slot !== undefined ? this.obs.hero?.skills[slot] : undefined;
    if (slot === undefined || !sk || !this.mouse.in) return;
    if (sk.readyIn > 0) { this.toast(`手榴彈還要 ${Math.ceil(sk.readyIn / TICK_RATE)} 秒`); return; }
    const w = this.lobPoint(sk.range);
    if (w) this.queue.push({ type: 'useSkill', slot, x: w.x, y: w.y });
  }

  /** Where a right-button grenade lands: at the mouse, pulled in to the throw's reach. */
  private lobPoint(range: number): { x: number; y: number } | null {
    const h = this.hero();
    if (!h) return null;
    const w = this.cam.toWorld(this.mouse.x, this.mouse.y);
    const dx = w.x - h.x, dy = w.y - h.y, d = Math.sqrt(dx * dx + dy * dy);
    return d <= range || d === 0 ? w : { x: h.x + (dx / d) * range, y: h.y + (dy / d) * range };
  }

  /** Let go of the aim stick: a throw goes now; a quick tap fires once straight ahead. */
  private releaseAim(): void {
    const a = this.aimStick;
    if (!a) return;
    const v = this.aimVector();
    const tap = !v && performance.now() - a.t0 < 250;
    this.aimStick = null;
    // The skill button: used on letting go, where it was aimed (a tap: where the hero faces).
    if (a.from === 'skill') { if (a.slot !== undefined && this.laneId) this.castAhead(a.slot); else this.followSkill(); return; }
    // A lane game: a tap on the field picks the enemy under the finger as the target (or lets go of it).
    if (tap && a.from !== 'button' && this.laneId) { const r = this.canvas.getBoundingClientRect(); this.lockAt(a.x0 - r.left, a.y0 - r.top); return; }
    // A weapon button tapped only takes that weapon; a tap on the field fires once.
    if ((v && this.throwing()) || (tap && a.from !== 'button')) this.shotUntil = performance.now() + 300;
  }

  /**
   * Two sticks (fixed view): walk with WASD or the left stick (screen directions), aim with the
   * mouse or the right stick; the hero faces the aim, and the aim stick fires while pushed
   * (a throw goes when it is let go, as far as it was pushed).
   */
  private twinSteer(): void {
    const id = this.heroId();
    const h = this.hero();
    if (id < 0 || !h) return;
    let dx = 0, dy = 0;
    if (this.stick) {
      const vx = this.stick.x - this.stick.x0, vy = this.stick.y - this.stick.y0;
      const l = Math.hypot(vx, vy);
      if (l > 9) { dx = vx / l; dy = vy / l / this.cam.tilt; }
    } else {
      if (this.held.has('w')) dy -= 1;
      if (this.held.has('s')) dy += 1;
      if (this.held.has('a')) dx -= 1;
      if (this.held.has('d')) dx += 1;
    }
    const m = Math.hypot(dx, dy);
    if (m > 1e-6) { dx /= m; dy /= m; }
    // Aim: the right stick, else the mouse.
    let ax = 0, ay = 0;
    this.aiming = false;
    const v = this.aimVector();
    const slot = this.weapons()[this.weapon];
    const range = slot !== undefined ? this.obs.hero?.skills[slot]?.range ?? 8 : 8;
    if (v) {
      ax = v.x; ay = v.y; this.aiming = true;
      // A phone thumb is not a mouse: the aim settles onto a bug close to where it points.
      if (this.touch && !this.throwing()) ({ x: ax, y: ay } = aimAssist(this.obs, h, ax, ay, range));
      this.aimDist = Math.max(1.5, Math.min(1, v.len / AIM_FULL) * range);
    } else if (!this.touch && this.mouse.in) {
      const w = this.cam.toWorld(this.mouse.x, this.mouse.y);
      const l = Math.hypot(w.x - h.x, w.y - h.y);
      if (l > 0.3) { ax = (w.x - h.x) / l; ay = (w.y - h.y) / l; this.aiming = true; this.aimDist = l; }
    }
    if (this.aiming) this.heading = Math.atan2(ay, ax);
    const q = (n: number) => Math.round(n * 200) / 200;
    // Working a mission spot: only walking away stops it (looking round or aiming does not); no firing.
    if (this.working() && dx === 0 && dy === 0) return;
    const key = [q(dx), q(dy), this.aiming ? q(ax) : '-', this.aiming ? q(ay) : '-'].join(',');
    // A lane game: the hero is drawn ahead and the walk is asked for at each game step (aheadStep).
    this.inDir = { x: dx, y: dy };
    this.inAim = this.aiming ? { x: ax, y: ay } : null;
    if (this.laneId) this.steerKey = key;
    else if (key !== this.steerKey) {
      this.steerKey = key;
      this.queue.push({ type: 'steer', unitIds: [id], dx: q(dx), dy: q(dy), ...(this.aiming ? { ax: q(ax), ay: q(ay) } : {}), autoFire: false });
    }
    // Fire: holding the mouse button or space, or the aim stick pushed (not for throws: they go on release).
    const H = this.obs.hero;
    const wants = (this.firing && !this.throwing()) || this.held.has(' ') || performance.now() < this.shotUntil || (!!v && this.aimStick?.from !== 'skill' && !this.throwing());
    if (wants && H && slot !== undefined && H.skills[slot]!.readyIn === 0 && this.firedTick !== this.obs.tick) {
      const at = this.ahead(slot);
      if (at) {
        this.queue.push({ type: 'useSkill', slot, x: at.x, y: at.y });
        this.actNow(slot, at);
        this.firedTick = this.obs.tick;
        this.shotUntil = 0;
      }
    }
  }

  /**
   * Where the own hero is drawn this frame, for the tools that measure how soon the screen
   * answers (`data-hero-at`: drawn x, drawn y, game step, the game's x, the hero's shot events
   * this step, the heading, and when the clip its body plays began; the first six as the lead's
   * measuring tool reads them).
   */
  private heroAt(alpha: number): void {
    const h = this.hero();
    if (!h) return;
    const p = this.prev?.units.find((u) => u.id === h.id);
    const at = this.aheadOn ? this.lead.pos() : { x: p ? p.x + (h.x - p.x) * alpha : h.x, y: p ? p.y + (h.y - p.y) * alpha : h.y };
    this.root.dataset.heroAt = [at.x.toFixed(4), at.y.toFixed(4), this.obs.tick, h.x.toFixed(4), this.obs.events.filter((e) => e.shooterId === h.id).length, this.heading.toFixed(3), Math.round(this.h3d.actionOf(h.id)?.at ?? 0)].join(',');
  }

  /**
   * For measuring how soon the screen answers a press (`npm run feel`; on when the page's
   * `data-probe` is set): where the own hero is drawn this frame, where the game's last two states
   * alone would put it, the way its body faces, and the clip it plays with the moment it began.
   */
  private probe(alpha: number): void {
    const h = this.hero();
    if (!h) { this.root.dataset.feel = ''; this.root.dataset.foe = ''; this.root.dataset.hero = [this.obs.hero?.level ?? 0, 0, ''].join(','); return; }
    const p = this.prev?.units.find((u) => u.id === h.id);
    const sim = { x: p ? p.x + (h.x - p.x) * alpha : h.x, y: p ? p.y + (h.y - p.y) * alpha : h.y };
    const at = this.aheadOn ? this.lead.pos() : sim;
    const a = this.h3d.actionOf(h.id);
    this.root.dataset.feel = [at.x.toFixed(4), at.y.toFixed(4), sim.x.toFixed(4), sim.y.toFixed(4), (this.h3d.faceOf(h.id) ?? 0).toFixed(3), a ? `${a.clip}@${Math.round(a.at)}` : '', this.obs.missiles.length].join(',');
    // The nearest enemy in sight and where it is on the page (for a tool or a test to click on it).
    let foe: ObsUnit | undefined;
    for (const u of this.obs.units) if (!this.obs.allies.includes(u.owner) && (!foe || Math.hypot(u.x - h.x, u.y - h.y) < Math.hypot(foe.x - h.x, foe.y - h.y))) foe = u;
    const r = this.canvas.getBoundingClientRect();
    const fs = foe ? this.cam.toScreen(foe.x, foe.y) : null;
    this.root.dataset.foe = foe && fs ? [foe.id, Math.round(r.left + fs.x), Math.round(r.top + fs.y), Math.hypot(foe.x - h.x, foe.y - h.y).toFixed(1), Math.round(foe.hp), (foe.x - h.x).toFixed(1), (foe.y - h.y).toFixed(1)].join(',') : '';
    this.root.dataset.hero = [this.obs.hero?.level ?? 0, Math.round(h.hp), h.lock?.id ?? '', (this.obs.hero?.skills ?? []).map((k) => (k.unlocked && k.readyIn === 0 ? 1 : 0)).join(''), Math.round(h.maxHp)].join(',');
    const L = this.obs.lanes;
    if (L) this.root.dataset.lane = [L.wave, L.structures.filter((x) => x.side === L.side && !x.standing).length, L.structures.filter((x) => x.side !== L.side && !x.standing).length, L.winner === undefined ? '' : String(L.winner)].join(',');
    if (L) this.root.dataset.view = laneView(this.obs, (x, y) => { const s = this.cam.toScreen(x, y); return { x: r.left + s.x, y: r.top + s.y }; });
  }

  // ---------- the player's own hero drawn ahead of the game (a lane game; hero-ahead.ts) ----------
  /** A skill asked for now: its clip starts at the press (not a game step later), when the game will take it. */
  private actNow(slot: number, at: { x: number; y: number }): void {
    const h = this.hero(), sk = this.obs.hero?.skills[slot];
    if (!this.laneId || !h || !sk || !sk.unlocked || sk.readyIn > 0 || !inHand(this.obs, h)) return;
    const from = this.aheadOn ? this.lead.pos() : h;
    this.h3d.act(h.id, sk.id, this.obs, performance.now(), Math.atan2(at.x - from.x, at.y - from.y));
    // The view recoils a touch from each shot, away from where it goes (more for the heavy ones).
    const dl = Math.hypot(at.x - from.x, at.y - from.y) || 1;
    const k = this.obs.content.skills[sk.id]?.weapon ? 1.6 : 5;
    this.kick.x -= ((at.x - from.x) / dl) * k;
    this.kick.y -= ((at.y - from.y) / dl) * k * this.cam.tilt;
    // Winding it up it stands still: so does the picture, from the press.
    const wind = this.obs.content.skills[sk.id]?.windup ?? 0;
    if (wind > 0) this.castHold = performance.now() + wind * 1000 + TICK_MS;
  }

  /** Each drawn frame while the game runs: the own hero moves by the input now. */
  private aheadFrame(dt: number, now: number): void {
    const h = this.hero();
    if (!this.laneId || !h) { this.aheadOn = false; this.h3d.own = null; return; }
    if (!this.aheadOn) { this.lead.reset(h); this.aheadOn = true; this.aheadKey = ''; }
    const r = (this.obs.content.units[h.type]?.radius ?? 0.45) * 0.9;
    const fits = (x: number, y: number) => bodyFits(this.obs, x, y, r);
    const roll = this.localRoll;
    if (roll) {
      // A roll begun at the press: the picture dives now; the game's own roll starts at its next step and ends at the same spot.
      const left = roll.dist / roll.speed * 1000 - (now - roll.at);
      if (left > 0) this.lead.frame(Math.min(dt, left), roll, roll.speed, fits);
      else this.lead.frame(dt, { x: 0, y: 0 }, 0, fits);
      if (h.rolling || (roll.dash && h.pushed)) roll.seen = true;
      // Over once the game's roll has come and gone (or never came: it was refused).
      if ((roll.seen && !h.rolling && !h.pushed) || now - roll.at > 600 || (!roll.seen && now - roll.at > 180)) { this.localRoll = null; this.lead.afterStep(h, this.lead.pos()); this.aheadKey = ''; }
    } else if (!inHand(this.obs, h)) {
      // Thrown back, held, stunned: the game moves it; the picture follows the game.
      const p = this.prev?.units.find((u) => u.id === h.id);
      const k = Math.min(1, this.acc / TICK_MS);
      this.lead.follow(p ? { x: p.x + (h.x - p.x) * k, y: p.y + (h.y - p.y) * k } : h, dt);
      this.aheadKey = '';
    } else {
      const still = now < this.castHold || !!h.casting;
      this.lead.frame(dt, still ? { x: 0, y: 0 } : this.inDir, still ? 0 : heroSpeed(this.obs, h), fits);
    }
    const at = this.lead.pos();
    this.h3d.own = { id: h.id, x: at.x, y: at.y, moving: !roll && inHand(this.obs, h) && (this.inDir.x !== 0 || this.inDir.y !== 0) && now >= this.castHold, ...(roll && !roll.dash ? { rollAt: roll.at } : {}) };
    // Walking and not aiming (a phone with the right thumb up): it faces the way it walks, at once.
    if (!this.inAim && (this.inDir.x || this.inDir.y)) this.heading = Math.atan2(this.inDir.y, this.inDir.x);
  }

  /** A game step is about to run: ask it for the move the picture has made since the last one (and the aim). */
  private aheadStep(): void {
    const h = this.hero();
    this.aheadWant = null;
    if (!this.aheadOn || !h || this.localRoll || !inHand(this.obs, h)) return;
    const st = this.lead.beforeStep(this.acc, h, heroSpeed(this.obs, h) / TICK_RATE);
    this.aheadWant = st.want;
    const q = (v: number) => Math.round(v * 1e4) / 1e4;
    const a = this.inAim;
    const steer = st.steer ?? { dx: 0, dy: 0, pace: 1 };
    const key = [q(steer.dx), q(steer.dy), q(steer.pace), a ? q(a.x) : '-', a ? q(a.y) : '-'].join(',');
    if (key === this.aheadKey) return;
    this.aheadKey = key;
    this.queue.push({ type: 'steer', unitIds: [h.id], dx: q(steer.dx), dy: q(steer.dy), ...(steer.pace < 1 ? { pace: q(steer.pace) } : {}), ...(a ? { ax: q(a.x), ay: q(a.y) } : {}), autoFire: false });
  }

  /** The step ran: where the game put the hero against where the picture expected it. */
  private aheadSettle(): void {
    const h = this.hero();
    if (!this.aheadOn) return;
    if (!h) { this.aheadOn = false; this.h3d.own = null; return; }
    if (this.aheadWant && !this.localRoll && inHand(this.obs, h)) this.lead.afterStep(h, this.aheadWant);
  }

  /** A ground point on screen in the follow view (turned and squashed about the hero). */
  private followScreen(x: number, y: number): { x: number; y: number } {
    const pv = this.pivot;
    const a = this.cam.toScreen(x, y), b = this.cam.toScreen(pv.hx, pv.hy);
    const vx = a.x - b.x, vy = a.y - b.y;
    const c = Math.cos(pv.angle), sn = Math.sin(pv.angle);
    return { x: pv.x + vx * c - vy * sn, y: pv.y + (vx * sn + vy * c) * this.tilt() };
  }

  /** A ground point on screen, in any view. */
  private toScreen(x: number, y: number): { x: number; y: number } {
    return this.mode === 'follow' ? this.followScreen(x, y) : this.cam.toScreen(x, y);
  }


  /** The frame meter: frames a second, and the average time a frame spends on each part. */
  private showPerf(t: number): void {
    const pf = this.perf;
    const el = this.root.querySelector('#hlPerf') as HTMLElement;
    el.hidden = !pf.on;
    (this.root.querySelector('#hlPerfOff') as HTMLElement).hidden = !pf.on;
    if (pf.on && pf.frames) {
      const secs = Math.max(0.001, (t - pf.since) / 1000);
      const per = (v: number) => (v / pf.frames).toFixed(1);
      const w = pf.worstParts;
      const ours = w.sim + w.draw + w.gl + w.other;
      const fogs = this.renderer.fogBuilds;
      // Fixed spans, only their text changes (no rebuilding the page's layout each second).
      const put = (k: string, v: string) => { const e = el.querySelector(`[data-p="${k}"]`); if (e && e.textContent !== v) e.textContent = v; };
      put('fps', String(Math.round(pf.frames / secs)));
      put('avg', `遊戲 ${per(pf.sim)}・畫面 ${per(pf.draw - pf.gl)}・3D ${per(pf.gl)}・其他 ${per(pf.other)} ms`);
      put('calls', String(Math.round(pf.calls / pf.frames)));
      put('fog', String(Math.round((fogs - pf.fog) / secs)));
      put('hitch', String(pf.hitches));
      put('worst', `${Math.round(pf.worst)} ms：遊戲 ${w.sim.toFixed(1)}・畫面 ${w.draw.toFixed(1)}・3D ${w.gl.toFixed(1)}・其他 ${w.other.toFixed(1)}・未歸類 ${Math.max(0, pf.worst - ours).toFixed(0)}`);
      this.root.dataset.fps = String(Math.round(pf.frames / secs));
      this.root.dataset.calls = String(Math.round(pf.calls / pf.frames));
      pf.fog = fogs;
    }
    Object.assign(pf, { frames: 0, worst: 0, sim: 0, draw: 0, gl: 0, other: 0, since: t, hitches: 0, calls: 0 });
  }


  // ---------- squad mission ----------
  /** What changed this step, said by teammates (scripted lines for now) or shown as a message. */
  private squadNews(now: number): void {
    const m = this.obs.mission, pm = this.prev?.mission;
    if (!m) return;
    // A bug this chapter brings in, seen for the first time: what it does, in a line.
    const foe = this.camp.watch(this.obs);
    if (foe) radio(this.root, foe, true);
    if (pm && pm.step.at !== m.step.at && m.phase !== 'won' && m.phase !== 'lost') {
      const was = pm.phase === 'door' ? '閘門打開了！' : pm.phase === 'bomb' ? '炸彈裝好了！' : pm.phase === 'survive' ? '撐過一波！' : '這一步完成了！';
      // What to do next: command's words stay long enough to read; without any, a short note.
      this.toast(was + (m.step.text ? '' : STEP_TOAST[m.phase]?.(m) || ''));
      radio(this.root, m.step.text);
    }
    const say = (u: ObsUnit, key: string, every = 8000) => {
      const k = `${u.owner}:${key}`;
      if (now - (this.spoke.get(k) ?? -1e9) < every) return;
      const text = lineFor(key, SQUAD_NAMES.find((n) => n.seat === u.owner)?.name ?? '');
      if (!text) return;
      this.spoke.set(k, now);
      this.bubbles = this.bubbles.filter((b) => b.id !== u.id);
      this.bubbles.push({ id: u.id, text, until: now + 2600 });
    };
    const mates = this.obs.units.filter((u) => u.owner !== 0 && this.obs.allies.includes(u.owner) && this.obs.content.units[u.type]?.hero);
    for (const u of mates) {
      const p = this.prev?.units.find((v) => v.id === u.id);
      const o = u.order?.type === 'interact' ? m.objectives.find((x) => x.id === (u.order as { objectiveId: number }).objectiveId) : undefined;
      const po = p?.order?.type === 'interact' ? (p.order as { objectiveId: number }).objectiveId : -1;
      if (o && po !== o.id) say(u, o.kind === 'bomb' ? 'job_bomb' : 'job_switch', 4000);
      if (p && p.hp / p.maxHp >= 0.35 && u.hp / u.maxHp < 0.35) say(u, 'hurt');
      if (u.order?.type === 'dodge' && p && p.order?.type !== 'dodge') say(u, 'dodge', 10000);
    }
    // Something everyone notices: the nearest teammate to you says it.
    const me = this.obs.units.find((u) => u.owner === 0 && this.obs.content.units[u.type]?.hero);
    const anyone = (key: string) => {
      if (!mates.length) return;
      let near = mates[0]!;
      if (me) for (const u of mates) if (Math.hypot(u.x - me.x, u.y - me.y) < Math.hypot(near.x - me.x, near.y - me.y)) near = u;
      say(near, key, 3000);
    };
    if (pm && m.nests && pm.nests && m.nests.left < pm.nests.left) anyone('hive_down');
    // Your feet are held (a web): said, with the way out (unsaid, it read as the controls failing).
    const held = !!me?.buffs?.includes('status:root') && !me.downed;
    if (held && !this.feetHeld) this.toast(this.touch ? '被黏網纏住了，走不動：按「翻滾」掙脫' : '被黏網纏住了，走不動：按 Shift 翻滾掙脫');
    this.feetHeld = held;
    // Teammates going down and getting up.
    if (pm) {
      const was = new Map(this.prev?.units.map((u) => [u.id, !!u.downed] as const) ?? []);
      for (const u of this.obs.units) {
        if (!this.obs.allies.includes(u.owner) || !this.obs.content.units[u.type]?.hero) continue;
        const name = u.owner === 0 ? '你' : SQUAD_NAMES.find((n) => n.seat === u.owner)?.name ?? '隊友';
        if (u.downed && was.get(u.id) === false) this.toast(u.owner === 0 ? '你倒下了：等隊友過來救' : `${name}倒下了：過去站在他旁邊就能救起來`);
        else if (!u.downed && was.get(u.id) === true) this.toast(`${name}被救起來了`);
      }
    }
    if (m.taken && m.taken.tick !== pm?.taken?.tick) {
      const d = this.obs.content.props[m.taken.kind]?.drop;
      const who = m.taken.by === 0 ? '你' : SQUAD_NAMES.find((n) => n.seat === m.taken!.by)?.name ?? '隊友';
      const sp = m.taken.by === 0 ? this.obs.hero?.skills.find((x) => x.special) : undefined;
      // Picked up a special weapon: it is in hand straight away. Something to use later (v0.61) is kept, not put in hand.
      const kept = !!sp && !!this.obs.content.skills[sp.id]?.item;
      const at = sp ? this.weapons().indexOf(this.obs.hero!.skills.indexOf(sp)) : -1;
      if (sp && !kept) this.selectWeapon(at);
      if (d) this.toast(`${who}撿到${sp && kept ? `${sp.name}（${sp.special} 次）：留著等蟲多的時候用。${this.touch ? '點它的按鈕' : `按 ${at + 1} `}選它，對準要放的地方開火` : sp ? `${sp.name}（${sp.special} 發）：已經拿在手上，直接開火就是它；打完自動換回原本的槍` : d.name}${d.upgrade && m.growth ? '：多一個強化可以選' : ''}${d.heal ? '，補了血' : ''}`);
    }
    if (pm && pm.phase !== m.phase && m.phase === 'extract') anyone('extract');
    if (m.hunter && pm?.hunter && pm.hunter.comesIn !== null && m.hunter.comesIn === null) anyone('hunter');
    if (pm && m.returning.length > pm.returning.length) anyone('ally_down');
    // The hunter: it comes, it falls, it comes back stronger.
    const hu = m.hunter, ph = pm?.hunter;
    if (hu && ph) {
      if (ph.comesIn !== null && hu.comesIn === null) this.toast(hu.falls ? `獵殺者回來了，比上次更強！` : '獵殺者來了！它知道你們在哪裡');
      if (hu.falls > ph.falls) this.toast(`獵殺者倒下了，但 ${Math.ceil(hu.comesIn ?? 0)} 秒後會更強地回來`);
    }
    // A teammate falls.
    for (const r of m.returning) if (!pm?.returning.some((x) => x.player === r.player)) this.toast(`隊友倒下了，${Math.ceil(r.inSeconds)} 秒後回來`);
    // Enemies come into sight: the nearest teammate calls it.
    const foes = (o: Observation | null) => (o ? o.units.filter((u) => !o.allies.includes(u.owner)).length : 0);
    if (foes(this.obs) > 0 && foes(this.prev) === 0 && mates.length) {
      const e = this.obs.units.find((u) => !this.obs.allies.includes(u.owner))!;
      let near = mates[0]!;
      for (const u of mates) if (Math.hypot(u.x - e.x, u.y - e.y) < Math.hypot(near.x - e.x, near.y - e.y)) near = u;
      say(near, 'foe', 6000);
    }
    this.bubbles = this.bubbles.filter((b) => b.until > now);
    if ((m.phase === 'won' || m.phase === 'lost') && !this.endShown) this.showEnd(m.phase === 'won');
  }

  /** A one-round game: your kills counted, and what a big hit does to the screen. */
  private arcadeStep(now: number, me: ObsUnit | undefined): void {
    const on = this.scene === 'squad' && !this.laneId && !!this.level().level.arcade;
    if (on) {
      const fb = this.arc.update(this.obs, now);
      if (fb.hold) this.holdUntil = now + fb.hold;
      if (fb.shake) this.shake = Math.max(this.shake, fb.shake);
      if (fb.say && me) this.floaters.push({ x: me.x, y: me.y - 1.2, text: fb.say, born: now, color: '#ffd166' });
    }
    this.arc.render(this.root, on, now);
  }

  /** Straight into the one-round game (from the main menu). */
  openArcade(id = 'arcade'): void {
    this.open('squad', squadLevel(id) ? id : undefined);
  }

  /** Straight into a lane game (英雄對抗 on the main menu). */
  openLanes(id = LANE_LEVELS[0]!.id): void {
    this.open('squad', undefined, laneLevel(id) ? id : LANE_LEVELS[0]!.id);
  }

  private level(): { id: string; level: Level } {
    return squadLevel(this.levelId) ?? SQUAD_LEVELS[0]!;
  }

  private showEnd(won: boolean): void {
    this.endShown = true;
    const el = this.root.querySelector('#hlEnd') as HTMLElement;
    if (this.level().level.arcade) {
      const r = arcadeResult(this.obs, won, this.arc.best);
      const place = saveBest(r);
      el.innerHTML = arcadeEndHtml(r, place, loadBest());
      el.hidden = false;
      return;
    }
    const why = won ? (this.obs.mission?.bombIn != null ? '全員撤離，炸彈炸掉了目標。' : '全員撤離，任務完成。') : this.obs.mission?.bombIn === 0 ? '炸彈爆炸時還有人沒撤出。' : '全員同時倒下了。';
    if (won) markCleared(this.levelId);
    radio(this.root, '');
    this.camp.finish(won, this.obs);
    const i = SQUAD_LEVELS.findIndex((l) => l.id === this.levelId);
    const next = won ? SQUAD_LEVELS[i + 1] : undefined;
    el.innerHTML = this.camp.endHtml(won, why) ?? `<h3>${won ? '任務成功！' : '任務失敗'}</h3><p>${why}</p><p>${next ? `<button data-hl="pick:${next.id}">下一關：${next.level.name.replace(/（.*）/, '')}</button> ` : ''}<button data-hl="restart">再玩一次</button> <button data-hl="export">匯出這一局</button> <button data-hl="close">返回</button></p>`;
    el.hidden = false;
  }

  /** The mission spot the hero stands at that it could work now (not the way out: just walk in). */
  private jobHere(): ObsObjective | undefined {
    const h = this.hero(), m = this.obs.mission;
    if (!h || !m) return undefined;
    const held = m.objectives.find((o) => o.kind === 'cargo' && o.carrier === h.id);
    if (held) return held;
    return m.objectives.find((o) => o.active && HAND_JOB.has(o.kind) && !o.carrier && (o.kind !== 'sample' || o.timed) && Math.hypot(h.x - o.x, h.y - o.y) <= o.radius + 0.4);
  }

  private working(): boolean {
    const h = this.hero();
    return h?.order?.type === 'interact';
  }

  private interact(): void {
    const o = this.jobHere();
    if (o) this.queue.push({ type: 'interact', objectiveId: o.id });
  }

  /** The mission panel (what to do now) and the button for the job at hand. */
  private renderMission(): void {
    const panel = this.root.querySelector('#hlMission') as HTMLElement;
    const act = this.root.querySelector('#hlAct') as HTMLButtonElement;
    const m = this.obs.mission;
    panel.hidden = !m;
    if (!m) { act.hidden = true; return; }
    const sw = m.objectives.filter((o) => o.kind === 'switch');
    const bomb = m.objectives.find((o) => o.kind === 'bomb');
    const bar = (v: number) => `<i class="bar"><b style="width:${Math.round(v * 100)}%"></b></i>`;
    const line = STEP_LINE[m.phase]?.(m, bar) ?? (m.phase === 'door'
      ? `<b>同時</b>按住${sw.length > 1 ? `${sw.length}個` : ''}開關開門 ${bar(Math.min(...sw.map((o) => o.progress)))}<br><span class="dim">全部同時有人按住，閘門才會打開・按住的人：${sw.filter((o) => o.by).length} / ${sw.length}${sw.some((o) => o.slowed) ? '・<b>被攻擊，變慢了</b>' : ''}</span>`
      : m.phase === 'bomb'
        ? `裝炸彈 ${bar(bomb?.progress ?? 0)}<br><span class="dim">${bomb?.slowed ? '<b>被攻擊，變慢了</b>' : '到炸彈點按住「裝炸彈」，被打會變慢'}</span>`
        : m.phase === 'extract'
          ? (m.bombIn !== null ? `<b>${Math.ceil(m.bombIn)} 秒</b>後爆炸！全員回到撤離點` : '全員回到撤離點<br><span class="dim">四個人都要站進撤離點的圈裡</span>')
          : m.phase === 'won' ? '任務成功' : '任務失敗');
    const back = m.returning.length ? `<br><span class="dim">倒下的隊友：${m.returning.map((r) => `${Math.ceil(r.inSeconds)} 秒後回來`).join('、')}</span>` : '';
    // Nests: how many still stand (each one broken means fewer bugs coming).
    const nests = m.nests && m.phase !== 'won' && m.phase !== 'lost'
      ? `<br><span class="dim">${m.nests.left ? `蟲巢還剩 ${m.nests.left} / ${m.nests.total} 個（打掉就不會再從那裡出蟲）` : '蟲巢都打掉了，不會再有成群的蟲'}</span>`
      : '';
    const hunt = m.phase !== 'won' && m.phase !== 'lost' && m.hunter && m.hunter.comesIn !== null && m.hunter.falls > 0 ? `<br><span class="dim">獵殺者 ${Math.ceil(m.hunter.comesIn)} 秒後回來（第 ${m.hunter.falls + 1} 次）</span>` : '';
    const wait = !m.begun && m.phase !== 'won' && m.phase !== 'lost'
      ? `<br><span class="wait">${this.touch ? '隊員等你下令（點右上的「📣 下令」），第一個命令下去才開始計時' : '隊員等你下令：點「📣 下令」、按住 <b>V</b> 說話，或按 <b>Enter</b> 打字。第一個命令下去，任務才開始計時'}</span>`
      : '';
    const spot = (id: number) => {
      const o = m.objectives.find((x) => x.id === id);
      if (!o) return '任務點';
      if (o.kind !== 'switch') return SPOT_NAME[o.kind];
      const sws = m.objectives.filter((x) => x.kind === 'switch');
      return sws.length > 1 ? `${o.x < Math.max(...sws.map((x) => x.x)) ? '左邊' : '右邊'}的開關` : '開關';
    };
    const roster = rosterHtml((seat) => {
      const b = this.squadBot(seat);
      const o = b?.order;
      const ret = m.returning.find((r) => r.player === seat);
      return (o ? orderText(this.obs, o, spot) : '—') + (b?.action ? (b.action.kind === 'attack' ? '・集中火力' : '・丟手榴彈') : '') + (ret ? `（倒下，${Math.ceil(ret.inSeconds)} 秒後回來）` : '');
    }, (seat) => SQUAD_COLORS[seat]!);
    const gr = m.growth && m.phase !== 'won' && m.phase !== 'lost'
      ? `<br><span class="dim">小隊等級 ${m.growth.level}${m.growth.next !== null ? ` ${bar((m.growth.xp - m.growth.from) / Math.max(1, m.growth.next - m.growth.from))}` : '（最高）'}</span>`
      : '';
    // Folded (the default): just what to do now, on one line; tap 「任務」 for the rest.
    const open = this.missionOpen;
    const short = line.split('<br>')[0]!;
    const html = open
      ? `${line}${m.step.text && m.phase !== 'won' && m.phase !== 'lost' ? `<br><span class="dim">${esc(m.step.text)}</span>` : ''}${gr}${back}${nests}${hunt}${wait}<div class="roster">${roster}</div>`
      : `${short}${m.begun || m.phase === 'won' || m.phase === 'lost' ? '' : `<br><span class="wait">${this.touch ? '隊員等你下令：點「📣 下令」' : '隊員等你下令：點「📣 下令」或按 V／Enter'}</span>`}`;
    this.fillPanel(panel, html, open, '任務');
    const job = this.jobHere();
    const show = !!job && (!this.working() || !!job.carrier);
    act.hidden = !show;
    if (show) {
      const t = job!.kind === 'bomb' ? '裝炸彈' : job!.kind === 'cargo' ? (job!.carrier ? '放下' : '搬起來') : job!.kind === 'sample' ? '採集' : '按住開關';
      if (act.textContent !== t) act.textContent = t;
    }
  }

  /** Marks on the ground: a big bug's hard front, teammates down, supplies to pick up. */
  private drawMarks(g: CanvasRenderingContext2D, z: number, pulse: number): void {
    // A hard-fronted creature: a pale wedge where its armour faces, a glowing spot on its back.
    for (const u of this.obs.units) {
      const a = this.obs.content.units[u.type]?.creature?.armor;
      if (!a || u.hp <= 0) continue;
      const c = this.cam.toScreen(u.x, u.y);
      const ang = Math.atan2(u.fy, u.fx);
      const r = 2.2 * z;
      g.fillStyle = 'rgba(230,225,200,0.18)';
      g.strokeStyle = 'rgba(230,225,200,0.6)';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(c.x, c.y); g.arc(c.x, c.y, r, ang - Math.PI / 3, ang + Math.PI / 3); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = `rgba(255,106,58,${0.45 + 0.35 * pulse})`;
      g.beginPath(); g.arc(c.x - u.fx * 1.4 * z, c.y - u.fy * 1.4 * z, 0.35 * z, 0, Math.PI * 2); g.fill();
    }
    // Burning bugs: little flames dancing on them.
    for (const u of this.obs.units) {
      if (!u.buffs?.includes('status:burning') || u.hp <= 0) continue;
      const c = this.cam.toScreen(u.x, u.y);
      const r = (this.obs.content.units[u.type]?.radius ?? 0.35) * z;
      for (let i = 0; i < 3; i++) {
        const f = (performance.now() / 120 + i * 2.1 + u.id) % 6.283;
        const fx = c.x + Math.cos(i * 2.1 + u.id) * r * 0.6, fy = c.y - r * (0.4 + 0.35 * Math.abs(Math.sin(f)));
        g.fillStyle = `rgba(255,${120 + i * 40},40,${0.55 + 0.3 * Math.sin(f)})`;
        g.beginPath(); g.ellipse(fx, fy, r * 0.28, r * (0.45 + 0.2 * Math.sin(f)), 0, 0, Math.PI * 2); g.fill();
      }
    }
    // A teammate down: a red ring to stand in (it fills as they get up) and the time left.
    for (const u of this.obs.units) {
      if (!u.downed) continue;
      const c = this.cam.toScreen(u.x, u.y);
      const r = REVIVE_REACH * z;
      g.strokeStyle = `rgba(255,90,70,${0.55 + 0.35 * pulse})`;
      g.lineWidth = 3;
      g.setLineDash([6, 5]);
      g.beginPath(); g.arc(c.x, c.y, r, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
      if (u.downed.revive > 0) {
        g.strokeStyle = 'rgba(120,255,140,0.95)';
        g.lineWidth = 5;
        g.beginPath(); g.arc(c.x, c.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * u.downed.revive); g.stroke();
      }
      g.fillStyle = '#fff';
      g.font = `bold ${Math.max(12, Math.round(z * 0.38))}px sans-serif`;
      g.textAlign = 'center';
      g.fillText(u.downed.revive > 0 ? '救援中' : `倒下 ${Math.ceil(u.downed.in / TICK_RATE)} 秒`, c.x, c.y - r - 4);
    }
    // Supplies on the ground (walk over one to take it).
    for (const k of this.obs.mission?.pickups ?? []) {
      const w = this.obs.content.props[k.kind]?.drop?.weapons;
      drawPickup(g, this.cam.toScreen(k.x, k.y), 0.35 * z, pulse, !!w?.length, !!w?.length && w.every((x) => this.obs.content.skills[x.skill]?.item));
    }
  }

  /** Mission spots on the field, and what teammates say. */
  private drawMission(alpha: number, now: number): void {
    const m = this.obs.mission;
    if (!m) return;
    const ctx = this.renderer.ctx;
    const z = this.cam.zoom;
    const pulse = 0.5 + 0.5 * Math.sin(now / 260);
    this.ground((g) => {
      this.drawMarks(g, z, pulse);
      for (const o of m.objectives) {
        if (o.kind === 'survive') continue; // nothing to stand on
        if (o.kind === 'extract' && m.phase !== 'extract' && !o.done) {
          // The way out: shown faintly from the start.
          const c = this.cam.toScreen(o.x, o.y);
          g.strokeStyle = 'rgba(140,220,255,0.35)';
          g.setLineDash([6, 6]); g.lineWidth = 2;
          g.beginPath(); g.arc(c.x, c.y, o.radius * z, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
          continue;
        }
        const c = this.cam.toScreen(o.x, o.y);
        const col = o.done ? '120,220,120' : o.active ? '255,214,90' : '170,170,170';
        g.fillStyle = `rgba(${col},${o.active ? 0.12 + 0.1 * pulse : 0.08})`;
        g.strokeStyle = `rgba(${col},${o.active ? 0.9 : 0.5})`;
        g.lineWidth = 2;
        g.beginPath(); g.arc(c.x, c.y, o.radius * z, 0, Math.PI * 2); g.fill(); g.stroke();
        if (o.progress > 0 && !o.done) {
          g.strokeStyle = 'rgba(255,255,255,0.95)';
          g.lineWidth = 4;
          g.beginPath(); g.arc(c.x, c.y, o.radius * z + 4, -Math.PI / 2, -Math.PI / 2 + o.progress * Math.PI * 2); g.stroke();
        }
      }
    });
    const dpr = window.devicePixelRatio || 1;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const W = this.cam.viewW, H = this.cam.viewH;
    for (const o of m.objectives) {
      if (o.kind === 'survive' || (!o.active && !(o.kind === 'extract' && !o.done))) continue;
      const p = this.toScreen(o.x, o.y);
      const label = SPOT_NAME[o.kind];
      const inside = p.x > 30 && p.x < W - 30 && p.y > 30 && p.y < H - 30;
      if (inside) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        const w = ctx.measureText(label).width + 10;
        ctx.fillRect(p.x - w / 2, p.y - o.radius * z * this.cam.tilt - 24, w, 18);
        ctx.fillStyle = o.kind === 'extract' && m.phase !== 'extract' ? '#9fd8ff' : '#ffd65a';
        ctx.fillText(label, p.x, p.y - o.radius * z * this.cam.tilt - 11);
      } else if (o.active) {
        // Off screen: an arrow at the edge pointing to it.
        const cx = W / 2, cy = H / 2;
        const dx = p.x - cx, dy = p.y - cy;
        const k = Math.min((W / 2 - 34) / Math.abs(dx || 1), (H / 2 - 34) / Math.abs(dy || 1));
        const ex = cx + dx * k, ey = cy + dy * k;
        const a = Math.atan2(dy, dx);
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(a);
        ctx.fillStyle = 'rgba(255,214,90,0.9)';
        ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-6, -9); ctx.lineTo(-6, 9); ctx.closePath(); ctx.fill();
        ctx.restore();
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        const w = ctx.measureText(label).width + 10;
        ctx.fillRect(ex - Math.cos(a) * 26 - w / 2, ey - Math.sin(a) * 26 - 9, w, 18);
        ctx.fillStyle = '#ffd65a';
        ctx.fillText(label, ex - Math.cos(a) * 26, ey - Math.sin(a) * 26 + 4);
      }
    }
    const cosE = this.el >= 89.9 ? 0 : Math.cos((this.el * Math.PI) / 180);
    // Teammates' call signs over their heads (so the captain knows whom to name).
    ctx.font = 'bold 12px system-ui, sans-serif';
    for (const n of SQUAD_NAMES) {
      const u = this.obs.units.find((v) => v.owner === n.seat && this.obs.content.units[v.type]?.hero);
      if (!u) continue;
      const pu = this.prev?.units.find((v) => v.id === u.id);
      const x = pu ? pu.x + (u.x - pu.x) * alpha : u.x, y = pu ? pu.y + (u.y - pu.y) * alpha : u.y;
      const p = this.toScreen(x, y);
      const top = p.y - this.h3d.heightOf(u) * z * cosE - z * 0.35 - 10;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.strokeText(n.name, p.x, top);
      ctx.fillStyle = SQUAD_COLORS[n.seat]!;
      ctx.fillText(n.name, p.x, top);
    }
    this.drawBubbles(ctx, alpha, z, cosE);
    ctx.restore();
  }

  /** Speech bubbles over teammates (the screen's transform is the caller's: CSS pixels). */
  private drawBubbles(ctx: CanvasRenderingContext2D, alpha: number, z: number, cosE: number): void {
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const b of this.bubbles) {
      const u = this.obs.units.find((v) => v.id === b.id);
      if (!u) continue;
      const pu = this.prev?.units.find((v) => v.id === u.id);
      const x = pu ? pu.x + (u.x - pu.x) * alpha : u.x, y = pu ? pu.y + (u.y - pu.y) * alpha : u.y;
      const p = this.toScreen(x, y);
      const top = p.y - this.h3d.heightOf(u) * z * cosE - z * 0.35 - 30;
      // Long answers wrap (at most ~13 characters a line) instead of running across the screen.
      const lines: string[] = [];
      let cur = '';
      for (const ch of b.text) {
        if (cur && ctx.measureText(cur + ch).width > 190) { lines.push(cur); cur = ''; }
        cur += ch;
      }
      if (cur) lines.push(cur);
      const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 16;
      const lh = 17, hgt = 8 + lines.length * lh;
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.beginPath();
      ctx.roundRect(p.x - w / 2, top + 8 - hgt, w, hgt, 8);
      ctx.fill();
      ctx.beginPath(); ctx.moveTo(p.x - 5, top + 8); ctx.lineTo(p.x + 5, top + 8); ctx.lineTo(p.x, top + 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#1d2230';
      lines.forEach((l, i) => ctx.fillText(l, p.x, top + 8 - hgt + 4 + lh * (i + 1) - 4));
    }
  }

  // ---------- a lane game (英雄對抗, v0.63): its own panel, messages and marks (lanes-ui.ts) ----------
  /** The units the player's hero hit this step (its shots that landed, whoever stood in its blasts), and itself. */
  private ownHits(me: ObsUnit | undefined): Set<number> {
    const out = new Set<number>();
    if (!me) return out;
    out.add(me.id);
    for (const e of this.obs.events) {
      if (e.shooterId !== me.id) continue;
      if (e.fx === 'impact' && e.targetId) out.add(e.targetId);
      if (e.fx === 'area') for (const u of this.obs.units) if (Math.hypot(u.x - e.x1, u.y - e.y1) <= (e.r ?? 0) + 1) out.add(u.id);
    }
    return out;
  }

  /** After each game step: what to tell the player, and the end card. */
  private lanesStep(now: number): void {
    // A picture tool's staging (developer tools only): every scripted hero, both sides, given this one order.
    if (this.root.dataset.probe && this.root.dataset.stage) {
      const order = JSON.parse(this.root.dataset.stage) as LaneOrder;
      for (const a of this.agents?.agents ?? []) (a.bot as LaneBot).order = order;
    }
    for (const line of this.laneNews.update(this.obs, this.prev, now, this.touch)) this.toast(line);
    // Hits felt: a blink of stillness and a shake for the heavy ones, red at the edges for the ones taken.
    const fb = laneFeedback(this.obs, this.prev);
    if (fb.hold) this.holdUntil = Math.max(this.holdUntil, now + fb.hold);
    if (fb.shake) this.shake = Math.max(this.shake, fb.shake);
    if (fb.hurt) this.hurt = Math.max(this.hurt, fb.hurt);
    for (const f of fb.says) this.floaters.push({ ...f, born: now });
    this.laneShots.add(this.obs, this.prev, now, (id) => this.h3d.buildingHeight(id));
    // An enemy troop down near the hero: what it was worth floats up from where it fell.
    for (const k of laneXpFor(this.obs, this.prev)) this.floaters.push({ x: k.x, y: k.y - 0.2, text: `+${k.xp} 經驗`, born: now, color: '#9fe8ff' });
    // A building the player's hero hits shows what it takes too (the numbers over units are the screen's own).
    const hit = this.ownHits(this.hero());
    const hpWas = new Map((this.prev?.buildings ?? []).map((b) => [b.id, b.hp]));
    for (const b of this.obs.buildings) {
      const d = Math.round((hpWas.get(b.id) ?? b.hp ?? 0) - (b.hp ?? 0));
      if (d >= 3 && hit.has(b.id)) this.floaters.push({ x: b.tx + b.w / 2, y: b.ty + b.h / 2 - 0.5, text: String(d), born: now, color: '#fff1c2' });
    }
    this.bubbles = this.bubbles.filter((b) => b.until > now);
    if (this.obs.over && !this.endShown) {
      this.endShown = true;
      const el = this.root.querySelector('#hlEnd') as HTMLElement;
      el.innerHTML = laneEndHtml(this.obs);
      el.hidden = false;
    }
  }

  /** Damage numbers (and other words) floating up from where they happened; `lift`: tiles above the ground they start at. */
  private drawFloaters(ctx: CanvasRenderingContext2D, z: number, cosE: number, now: number, lift: number): void {
    this.floaters = this.floaters.filter((f) => now - f.born < 900);
    for (const f of this.floaters) {
      const a = (now - f.born) / 900;
      const s = this.toScreen(f.x, f.y);
      ctx.globalAlpha = 1 - a * a;
      ctx.font = `800 ${Math.round(z * 0.48 + (a < 0.15 ? (0.15 - a) * 40 : 0))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      const y = s.y - z * (lift * cosE + 0.6) - a * z * 1.1;
      ctx.strokeText(f.text, s.x, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, s.x, y);
    }
    ctx.globalAlpha = 1;
  }

  private mapAt = 0;
  /** Each frame: marks on the field, bars and names over it, the panel, and (a few times a second) the small map. */
  private drawLanes(alpha: number, now: number): void {
    if (!this.obs.lanes) return;
    const z = this.cam.zoom;
    const cosE = this.el >= 89.9 ? 0 : Math.cos((this.el * Math.PI) / 180);
    const view = {
      zoom: z, viewW: this.cam.viewW, viewH: this.cam.viewH,
      toScreen: (x: number, y: number) => this.toScreen(x, y),
      rise: (h: number) => h * z * cosE,
      unitHeight: (u: ObsUnit) => this.h3d.heightOf(u),
      buildingHeight: (id: number) => this.h3d.buildingHeight(id),
      own: this.h3d.own,
    };
    const pulse = 0.5 + 0.5 * Math.sin(now / 260);
    this.ground((g) => {
      drawLaneGround(g, this.obs, { ...view, toScreen: (x, y) => this.cam.toScreen(x, y) }, pulse);
      this.drawLaneAim(g, pulse);
    });
    const dpr = window.devicePixelRatio || 1;
    // Everything over the bodies goes on its own layer above the 3D one.
    const over = this.over;
    if (over.width !== this.canvas.width || over.height !== this.canvas.height) { over.width = this.canvas.width; over.height = this.canvas.height; }
    const oc = over.getContext('2d');
    if (oc) {
      oc.setTransform(1, 0, 0, 1, 0, 0);
      oc.clearRect(0, 0, over.width, over.height);
      oc.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawLaneGlows(oc, this.obs, view, now);
      this.laneShots.draw(oc, this.obs, view, now);
      drawLaneOver(oc, this.obs, this.prev, alpha, view);
      this.drawBubbles(oc, alpha, z, cosE);
      this.drawFloaters(oc, z, cosE, now, 2.6);
    }
    const score = laneScoreHtml(this.obs);
    if (score !== this.scoreHtml) { this.scoreHtml = score; (this.root.querySelector('#hlScore') as HTMLElement).innerHTML = score; }
    const panel = this.root.querySelector('#hlMission') as HTMLElement;
    panel.hidden = false;
    (this.root.querySelector('#hlAct') as HTMLElement).hidden = true;
    this.fillPanel(panel, lanePanelHtml(this.obs, this.missionOpen, (seat) => laneOrderText(this.obs.lanes, this.laneBot(seat)?.order ?? { kind: 'free' }), this.touch), this.missionOpen, '戰況');
    if (now - this.mapAt > 200) {
      this.mapAt = now;
      drawLaneMap(this.root.querySelector('#hlMini') as HTMLCanvasElement, this.obs, { x: this.cam.x, y: this.cam.y, w: this.cam.viewW / z, h: this.cam.viewH / (z * this.cam.tilt) });
    }
  }

  /** The mark on the ground of the skill being aimed (its key held down; on a phone, its button dragged). */
  private drawLaneAim(g: CanvasRenderingContext2D, pulse: number): void {
    const h = this.hero();
    const slot = this.laneAim?.slot ?? (this.aimStick?.from === 'skill' ? this.aimStick.slot : undefined);
    if (!h || slot === undefined) return;
    const shape = aimShape(this.obs, slot);
    if (!shape) return;
    const from = this.aheadOn ? this.lead.pos() : h;
    const to = this.laneAim && this.mouse.in && !this.touch ? this.cam.toWorld(this.mouse.x, this.mouse.y) : this.ahead(slot) ?? from;
    drawAim(g, this.cam, shape, from, to, pulse);
  }

  /**
   * The panel's text beside its fold button. The button is made once and stays: the text is
   * rewritten many times a second (timers, bars), and a button replaced between finger down and
   * finger up never gets its tap (v0.60.2: on a phone the panel opened, then could not be folded again).
   */
  private fillPanel(panel: HTMLElement, html: string, open: boolean, title: string): void {
    panel.classList.toggle('folded', !open);
    let tog = panel.querySelector('.hl-mtog') as HTMLButtonElement | null;
    let body = panel.querySelector('.hl-mbody') as HTMLElement | null;
    if (!tog || !body) {
      panel.innerHTML = '<button class="hl-mtog" data-hl="mission"></button> <span class="hl-mbody"></span>';
      tog = panel.querySelector('.hl-mtog') as HTMLButtonElement;
      body = panel.querySelector('.hl-mbody') as HTMLElement;
      panel.dataset.html = '';
    }
    const label = `${title} ${open ? '▾' : '▸'}`;
    if (tog.textContent !== label) { tog.textContent = label; tog.setAttribute('aria-expanded', String(open)); }
    if (panel.dataset.html !== html) { body.innerHTML = html; panel.dataset.html = html; }
  }

  // ---------- drawing ----------
  private resize(): void {
    this.renderer.resize();
  }

  /** On the ground (squashed like the field in the tilted view). */
  private ground(fn: (ctx: CanvasRenderingContext2D) => void): void {
    const ctx = this.renderer.ctx;
    const dpr = window.devicePixelRatio || 1;
    if (this.mode === 'follow') {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.renderer.viewXform?.(ctx);
      try { fn(ctx); } finally { ctx.restore(); }
      return;
    }
    const k = this.cam.tilt;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr * k, 0, 0);
    this.cam.tilt = 1;
    try { fn(ctx); } finally { this.cam.tilt = k; ctx.restore(); }
  }

  private overlay(alpha: number, now: number): void {
    const ctx = this.renderer.ctx;
    const dpr = window.devicePixelRatio || 1;
    const z = this.cam.zoom;
    const h = this.hero();
    const aim = MANUAL(this.mode) ? null : this.aimPoint() ?? (h && this.stick && (this.steerSent.dx || this.steerSent.dy) ? { x: h.x + this.steerSent.dx * 3, y: h.y + this.steerSent.dy * 3 } : null);
    const lerp = (u: ObsUnit) => {
      if (this.aheadOn && u.id === h?.id) return this.lead.pos();
      const p = this.prev?.units.find((v) => v.id === u.id);
      return p ? { x: p.x + (u.x - p.x) * alpha, y: p.y + (u.y - p.y) * alpha } : { x: u.x, y: u.y };
    };
    // Right button held (two sticks, computer): where the grenade will land.
    if (this.lobbing !== null && h) {
      const slot = this.throwSlot();
      const sk = slot !== undefined ? this.obs.hero?.skills[slot] : undefined;
      const def = sk ? this.obs.content.skills[sk.id] : undefined;
      const at = sk ? this.lobPoint(sk.range) : null;
      if (sk && def && at) {
        const pv = previewOf(def, this.skillParams(slot!));
        this.ground((g) => {
          shapePath(g, this.cam, 'circle', at.x, at.y, 1, 0, pv.radius);
          g.fillStyle = sk.readyIn > 0 ? 'rgba(255,255,255,0.06)' : 'rgba(255,120,80,0.16)';
          g.strokeStyle = sk.readyIn > 0 ? 'rgba(255,255,255,0.25)' : 'rgba(255,200,150,0.7)';
          g.lineWidth = 2;
          g.fill(); g.stroke();
        });
      }
    }
    // Follow view: a sight line ahead to the weapon's reach, and where a throw would land.
    if (MANUAL(this.mode) && h && (this.mode === 'follow' || this.aiming)) {
      const slot = this.weapons()[this.weapon];
      const sk = slot !== undefined ? this.obs.hero?.skills[slot] : undefined;
      const def = sk ? this.obs.content.skills[sk.id] : undefined;
      if (sk && def) {
        const hp0 = this.mode === 'follow' ? { x: this.pivot.hx, y: this.pivot.hy } : lerp(h);
        const hx = hp0.x, hy = hp0.y;
        const fx = Math.cos(this.heading), fy = Math.sin(this.heading);
        const pv = previewOf(def, this.skillParams(slot!));
        this.ground((g) => {
          const a = this.cam.toScreen(hx + fx * 0.8, hy + fy * 0.8);
          const reach = def.target === 'point' ? (this.mode === 'twin' ? Math.min(sk.range, this.aimDist) : sk.range * 0.75) : pv.kind === 'cone' ? pv.radius : sk.range;
          const b = this.cam.toScreen(hx + fx * reach, hy + fy * reach);
          g.strokeStyle = sk.readyIn > 0 ? 'rgba(255,255,255,0.18)' : 'rgba(255,240,200,0.45)';
          g.lineWidth = 2;
          g.setLineDash([6, 8]);
          if (pv.kind === 'cone') shapePath(g, this.cam, 'cone', hx, hy, fx, fy, pv.radius, pv.angle);
          else { g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); }
          g.stroke();
          g.setLineDash([]);
          if (def.target === 'point') {
            shapePath(g, this.cam, 'circle', hx + fx * reach, hy + fy * reach, fx, fy, pv.radius);
            g.fillStyle = 'rgba(255,120,80,0.12)';
            g.fill();
            g.stroke();
          } else if (pv.kind !== 'cone') {
            g.beginPath(); g.arc(b.x, b.y, z * 0.3, 0, Math.PI * 2); g.stroke();
          }
        });
      }
    }
    // Aim guide and the armed skill's shape.
    if (h && aim) {
      const hp = lerp(h);
      const len = Math.hypot(aim.x - hp.x, aim.y - hp.y) || 1;
      const dx = (aim.x - hp.x) / len, dy = (aim.y - hp.y) / len;
      this.ground((g) => {
        if (this.armed) {
          const def = this.obs.content.skills[this.obs.hero!.skills[this.armed.slot]!.id]!;
          const pv = previewOf(def, this.skillParams(this.armed.slot));
          const c = this.cam.toScreen(hp.x, hp.y);
          g.strokeStyle = 'rgba(255,255,255,0.35)';
          g.lineWidth = 1.5;
          g.setLineDash([6, 6]);
          g.beginPath(); g.arc(c.x, c.y, pv.range * z, 0, Math.PI * 2); g.stroke();
          g.setLineDash([]);
          g.fillStyle = 'rgba(120,200,255,0.18)';
          g.strokeStyle = 'rgba(150,215,255,0.9)';
          g.lineWidth = 2;
          if (pv.kind === 'cone') shapePath(g, this.cam, 'cone', hp.x, hp.y, dx, dy, pv.radius, pv.angle);
          else if (pv.kind === 'line') shapePath(g, this.cam, 'line', hp.x, hp.y, dx, dy, pv.radius, 60, pv.width);
          else if (pv.kind === 'shot') shapePath(g, this.cam, 'line', hp.x, hp.y, dx, dy, pv.range, 60, Math.max(0.25, pv.width * 2));
          else if (pv.kind === 'circle') {
            const d = Math.min(len, pv.range);
            const e = this.cam.toScreen(hp.x + dx * d, hp.y + dy * d);
            g.save(); g.setLineDash([4, 6]); g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(e.x, e.y); g.stroke(); g.restore();
            shapePath(g, this.cam, 'circle', hp.x + dx * d, hp.y + dy * d, dx, dy, pv.radius);
          } else shapePath(g, this.cam, 'circle', hp.x, hp.y, dx, dy, pv.radius);
          g.fill(); g.stroke();
        } else if (this.stick && (this.steerSent.dx || this.steerSent.dy)) {
          const sx = this.steerSent.dx, sy = this.steerSent.dy;
          const a = this.cam.toScreen(hp.x + sx * 0.7, hp.y + sy * 0.7);
          const b = this.cam.toScreen(hp.x + sx * 1.6, hp.y + sy * 1.6);
          const nx = -sy, ny = sx;
          const w1 = this.cam.toScreen(hp.x + sx * 1.25 + nx * 0.3, hp.y + sy * 1.25 + ny * 0.3);
          const w2 = this.cam.toScreen(hp.x + sx * 1.25 - nx * 0.3, hp.y + sy * 1.25 - ny * 0.3);
          g.fillStyle = 'rgba(255,255,255,0.75)';
          g.strokeStyle = 'rgba(255,255,255,0.75)';
          g.lineWidth = 3;
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
          g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(w1.x, w1.y); g.lineTo(w2.x, w2.y); g.closePath(); g.fill();
        } else if (this.mode === 'arpg' && !this.touch) {
          const c = this.cam.toScreen(hp.x + dx * 0.8, hp.y + dy * 0.8);
          const e = this.cam.toScreen(hp.x + dx * 2.2, hp.y + dy * 2.2);
          g.strokeStyle = 'rgba(255,255,255,0.4)';
          g.lineWidth = 2;
          g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(e.x, e.y); g.stroke();
        }
      });
    }
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Health bars over heads.
    const cosE = this.el >= 89.9 ? 0 : Math.cos((this.el * Math.PI) / 180);
    // (A lane game draws its own bars, on the layer above the bodies: lane-draw.ts.)
    for (const u of this.laneId ? [] : this.obs.units) {
      const p = lerp(u);
      const s = this.toScreen(p.x, p.y);
      const top = s.y - this.h3d.heightOf(u) * z * cosE - z * 0.35;
      // (A lane game: every hero's bar is always shown, each in its own colour; yours stays green.)
      const hero = u.id === h?.id || (!!this.laneId && !!this.obs.content.units[u.type]?.hero);
      if (!hero && u.hp >= u.maxHp) continue;
      const w = hero ? z * 1.4 : z * 0.9;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(s.x - w / 2 - 1, top - 1, w + 2, hero ? 7 : 5);
      ctx.fillStyle = u.id === h?.id ? '#7be05c' : playerColor(u.owner);
      ctx.fillRect(s.x - w / 2, top, w * Math.max(0, u.hp / u.maxHp), hero ? 5 : 3);
      if (u.casting) {
        ctx.fillStyle = '#fff2b0';
        ctx.fillRect(s.x - w / 2, top + (hero ? 8 : 6), w * Math.min(1, u.casting / 4), 2);
      }
    }
    // Obstacles: a health bar over the damaged ones.
    for (const p of this.obs.props ?? []) {
      if (p.hp >= p.maxHp) continue;
      const s = this.toScreen(p.tx + p.w / 2, p.ty + p.h / 2);
      const top = s.y - this.h3d.propHeight(p.type) * z * cosE - z * 0.3;
      const w = Math.max(z * 0.8, p.w * z * 0.8);
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(s.x - w / 2 - 1, top - 1, w + 2, 5);
      ctx.fillStyle = '#d8c9a0';
      ctx.fillRect(s.x - w / 2, top, w * Math.max(0, p.hp / p.maxHp), 3);
    }
    if (!this.laneId) this.drawFloaters(ctx, z, cosE, now, 1.6);
    ctx.globalAlpha = 1;
    if (this.aimStick) {
      const r = this.canvas.getBoundingClientRect();
      ctx.strokeStyle = 'rgba(255,200,150,0.28)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(this.aimStick.x0 - r.left, this.aimStick.y0 - r.top, AIM_FULL, 0, Math.PI * 2); ctx.stroke();
    }
    // Phone stick: only a faint ring where the thumb started (the thumb covers it anyway);
    // the direction shows at the hero's feet, where the eyes are.
    if (this.stick) {
      const r = this.canvas.getBoundingClientRect();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(this.stick.x0 - r.left, this.stick.y0 - r.top, 44, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  private skillParams(slot: number): Record<string, number | undefined> {
    const s = this.obs.hero!.skills[slot]!;
    const def = this.obs.content.skills[s.id]!;
    // The talents change numbers; the observation gives the range with talents, the rest from the definition.
    const p: Record<string, number | undefined> = { ...(def.p as Record<string, number | undefined>), range: s.range };
    for (const t of this.obs.hero!.talents) for (const m of this.obs.content.talents[t]?.mods ?? []) {
      if (m.on !== s.id) continue;
      if (m.add !== undefined) p[m.key] = (p[m.key] ?? 0) + m.add;
      if (m.mul !== undefined) p[m.key] = (p[m.key] ?? 0) * m.mul;
    }
    return p;
  }

  private hudShape = '';
  private talentKey = '';
  /**
   * Take upgrade `i` of the ones on show. The chooser stays open: if more are owed the next three
   * appear in its place (so a stock of them goes 1, 2, 1, 3… without opening it again each time).
   */
  private pickTalent(i: number): void {
    const c = this.obs.hero?.talentChoice;
    if (!c || i < 0 || i >= c.length) return;
    // One pick at a time (the cards on screen are the ones it applies to), and a double press does not take the next card unseen.
    if (this.queue.some((q) => q.type === 'chooseTalent') || performance.now() - this.talentPickedAt < 250) return;
    this.talentPickedAt = performance.now();
    this.queue.push({ type: 'chooseTalent', option: i });
  }

  /** The special weapon's place and the roll button: filled or emptied without touching the rest. */
  private renderExtra(hud: HTMLElement): void {
    const H = this.obs.hero!;
    const slot = H.skills.findIndex((s) => s.special !== undefined);
    const key = slot >= 0 ? H.skills[slot]!.id : '';
    if (key !== this.spKey) {
      this.spKey = key;
      const w = this.weapons();
      const el = hud.querySelector('[data-h="sp"]') as HTMLElement | null;
      if (el) el.innerHTML = slot >= 0 && MANUAL(this.mode) ? specialButton(this.obs, slot, w.indexOf(slot), this.touch ? '' : String(w.indexOf(slot) + 1)) : '';
    }
    const r = hud.querySelector('[data-roll] .hl-cdn') as HTMLElement | null;
    if (r) {
      const t = H.rollIn > 0 ? String(Math.ceil(H.rollIn / TICK_RATE)) : '';
      if (r.textContent !== t) r.textContent = t;
      (r.parentElement as HTMLElement).classList.toggle('cooling', H.rollIn > 0);
    }
  }

  /** A dodge roll the way the hero is walking (standing: the way it faces). */
  private roll(): void {
    const H = this.obs.hero;
    if (!H || H.rollIn > 0 || this.heroId() < 0) return;
    // (A lane hero has no shared roll: its own way of moving is one of its skills, castMove.)
    if (this.laneId) return;
    this.queue.push({ type: 'roll', dx: this.steerSent.dx, dy: this.steerSent.dy });
  }

  /**
   * The HUD is built once (per hero, control style and device) and then updated in place: a
   * button that is rebuilt while a finger is on it loses that finger, and the release never comes.
   */
  private renderHud(): void {
    const hud = this.root.querySelector('#hlHud') as HTMLElement;
    const H = this.obs.hero;
    if (!H) return;
    const u = this.hero();
    const C = this.obs.content;
    // A special weapon is not part of the shape: it comes and goes in its own place (v0.59), so
    // picking one up mid-fight never rebuilds (and moves) the weapon buttons under a thumb.
    const own = H.skills.filter((s) => s.special === undefined);
    const shape = JSON.stringify([H.id, own.map((s) => s.id), this.mode, this.touch, !!this.laneId]);
    if (shape !== this.hudShape) {
      this.hudShape = shape;
      const follow = MANUAL(this.mode);
      const weapons = follow ? this.weapons() : [];
      // A special weapon gone: back to the first weapon if that was the one in hand.
      if (this.weapon >= Math.max(1, this.weapons().length)) this.weapon = 0;
      // Something to use was used once: the gun that was in hand comes back.
      const item = H.skills.find((x) => x.special !== undefined && this.obs.content.skills[x.id]?.item);
      const left = item?.special ?? 0;
      if (left > 0 && left < this.itemLeft && this.isItem(this.weapons()[this.weapon] ?? -1)) this.weapon = Math.min(this.gunBefore, this.weapons().length - 1);
      this.itemLeft = left;
      const keys = this.touch ? H.skills.map(() => '') : this.laneId ? H.skills.map((_, i) => keyOf(this.obs, i)) : follow ? H.skills.map((_, i) => (weapons.includes(i) ? String(weapons.indexOf(i) + 1) : 'F')) : this.mode === 'arpg' ? ['左鍵 1', '右鍵 2', '3', '4'] : ['Q', 'W', 'E', 'R'];
      hud.innerHTML = `
        <div class="hl-hero">
          <div class="hl-name"><span data-h="name"></span> <span data-h="lv"></span> <span class="hl-st" data-h="st"></span></div>
          <div class="hl-bar"><i data-h="hp"></i><b data-h="hpt"></b></div>
          <div class="hl-xp"><i data-h="xp"></i></div>
        </div>
        <div class="hl-skills">${own.map((s, i) => `
          <button class="hl-skill${follow && weapons.includes(i) ? ' weapon' : ''}${this.laneId && keyOf(this.obs, i) === 'R' ? ' ult' : ''}" ${this.laneId ? `style="--sk:${skillColor(this.obs, s.id)}" ` : ''}data-slot="${i}"${follow && weapons.includes(i) ? ` data-weapon="${weapons.indexOf(i)}"` : ''} title="${esc(C.skills[s.id]?.name ?? '')}">
            <span class="hl-k">${keys[i] ?? ''}</span><span class="hl-n">${esc(C.skills[s.id]?.name ?? s.id)}</span>
            <span class="hl-cd"></span><span class="hl-cdn"></span>${s.mag || s.special !== undefined ? '<span class="hl-ammo"></span>' : ''}
          </button>`).join('')}${this.mode === 'follow' && this.touch ? '<button class="hl-fire" data-fire="1">開火</button>' : ''}${MANUAL(this.mode) && this.touch && H.skills.some((s) => s.mag) ? '<button class="hl-reload" data-reload="1">裝填</button>' : ''}<div class="hl-extra"><span data-h="sp"></span>${MANUAL(this.mode) && !this.laneId ? rollButton(this.touch) : ''}</div></div>`;
      this.spKey = '';
    }
    this.renderExtra(hud);
    const q = (k: string) => hud.querySelector(`[data-h="${k}"]`) as HTMLElement;
    const set = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
    const width = (el: HTMLElement, k: number) => { const w = `${(Math.max(0, Math.min(1, k)) * 100).toFixed(1)}%`; if (el.style.width !== w) el.style.width = w; };
    set(q('name'), C.units[H.id]?.name ?? '');
    set(q('lv'), `等級 ${H.level}`);
    set(q('st'), (u?.buffs ?? []).filter((b) => b.startsWith('status:')).map((b) => C.statuses[b.slice(7)]?.name ?? '').filter(Boolean).join('、'));
    width(q('hp'), u ? u.hp / u.maxHp : 0);
    set(q('hpt'), u?.downed ? `倒下了：隊友站到你旁邊就能救起來（${Math.ceil(u.downed.in / TICK_RATE)} 秒）` : u ? `${Math.ceil(u.hp)} / ${Math.round(u.maxHp)}` : `倒下了，${Math.ceil((H.respawnIn ?? 0) / TICK_RATE)} 秒後回來`);
    const base = C.heroRules.levels[H.level - 1] ?? 0;
    width(q('xp'), H.nextXp ? (H.xp - base) / Math.max(1, H.nextXp - base) : 1);
    H.skills.forEach((s, i) => {
      const b = hud.querySelector(`[data-slot="${i}"]`) as HTMLElement | null;
      if (!b) return;
      const def = C.skills[s.id]!;
      const k = s.readyIn > 0 && def.cooldown > 0 ? Math.min(1, s.readyIn / def.cooldown) : 0;
      b.classList.toggle('on', MANUAL(this.mode) ? this.weapons()[this.weapon] === i : this.armed?.slot === i);
      b.classList.toggle('locked', !s.unlocked);
      b.classList.toggle('aiming', this.laneAim?.slot === i);
      b.classList.toggle('cooling', k > 0);
      const cd = b.querySelector('.hl-cd') as HTMLElement;
      // Scaled rather than resized: a change of size makes the browser lay the page out again.
      const h = `scaleY(${k.toFixed(2)})`;
      if (cd.style.transform !== h) cd.style.transform = h;
      // (A lane game: no count on a wait of a second or less; on a gun that fires four times a second it only flickers.)
      set(b.querySelector('.hl-cdn') as HTMLElement, s.readyIn > 0 && !s.reloadIn && !(this.laneId && def.cooldown <= TICK_RATE) ? String(Math.ceil(s.readyIn / TICK_RATE)) : '');
      // A magazine: shots left, or reloading (v0.58).
      const am = b.querySelector('.hl-ammo') as HTMLElement | null;
      if (am && s.special !== undefined) { set(am, `剩 ${s.special} 發`); am.classList.toggle('low', s.special <= 3); }
      else if (am && s.mag) {
        set(am, s.reloadIn ? '裝填…' : `${s.ammo} / ${s.mag}`);
        am.classList.toggle('low', !s.reloadIn && (s.ammo ?? 0) <= s.mag / 4);
      }
    });
    const tal = this.root.querySelector('#hlTalent') as HTMLElement;
    const c = H.talentChoice;
    // An upgrade waiting does not pop up over the fight (v0.58.3): a small button says so, and the
    // choice opens only when the player taps it (or presses T), whenever there is a quiet moment.
    // How many upgrades are taken (for problem reports and the walk-through checks).
    if (this.root.dataset.taken !== String(H.talents.length)) this.root.dataset.taken = String(H.talents.length);
    const tk = JSON.stringify([c, this.talentOpen]);
    if (tk !== this.talentKey) {
      this.talentKey = tk;
      tal.hidden = !c;
      if (!c) tal.innerHTML = '';
      tal.classList.toggle('open', !!c && this.talentOpen);
      const g = this.obs.mission?.growth;
      if (c && !this.talentOpen) tal.innerHTML = `<button class="hl-tpill" data-hl="talentopen">⬆ ${g ? '可以選強化' : '可以選天賦'}${this.touch ? '' : '（T）'}</button>`;
      else if (c) tal.innerHTML = `<b>${g ? `小隊 ${g.level} 級：選一個強化（只在這一關有效）` : '升級了！選一個天賦'}</b>${c.map((t, i) => `<button data-hl="talent:${i}">${this.touch ? '' : `<kbd>${i + 1}</kbd> `}<b>${esc(C.talents[t]?.name ?? t)}</b><small>${esc(talentText(this.obs, t))}</small></button>`).join('')}<button class="hl-tlater" data-hl="talentopen">稍後再選</button>`;
    }
  }

  private renderTop(): void {
    const mute = this.root.querySelector('[data-hl="mute"]');
    if (mute) mute.textContent = isMuted() ? '聲音：關' : '聲音：開';
    const bodies = this.root.querySelector('[data-hl="bodies"]');
    if (bodies) bodies.textContent = this.h3d.hardware ? '角色畫法：精細' : '角色畫法：簡化';
    const music = this.root.querySelector('[data-hl="music"]');
    if (music) music.textContent = isMusicOff() ? '音樂：關' : '音樂：開';
    this.root.querySelectorAll<HTMLButtonElement>('[data-hl]').forEach((b) => {
      const [k, v] = (b.dataset.hl ?? '').split(':');
      // (Only the switches this bar owns: a chosen chapter or level keeps its own mark.)
      if (k !== 'mode' && k !== 'waves' && k !== 'el' && k !== 'perfoff') return;
      b.classList.toggle('on', (k === 'mode' && v === this.mode) || (k === 'waves' && Number(v) === this.settings.wavesEvery) || (k === 'el' && Number(v) === this.el) || (k === 'perfoff' && this.diagOff(v!)));
    });
  }

  private renderHelp(): void {
    const el = this.root.querySelector('#hlHelp') as HTMLElement;
    el.hidden = !this.helpOpen;
    if (!this.helpOpen) {
      // The briefing closes: what to do now, in command's words (again each time the help is closed).
      const m = this.obs?.mission;
      if (this.helpWas && this.scene === 'squad' && m && m.phase !== 'won' && m.phase !== 'lost') radio(this.root, m.step.text);
      this.helpWas = false;
      return;
    }
    this.helpWas = true;
    if (this.laneId) {
      const roster = [...new Set(laneRoster(this.laneLevel().level))];
      const html = laneHelpHtml(this.obs, this.touch, { roster, chosen: this.obs.lanes?.roster[0] ?? roster[0]!, portrait: (id) => (LANE_HEROES[id] ? heroPortrait(id, LANE_HEROES[id]!, [LANE_COLORS[0]!, '#2f6299']) : '') });
      // (Rewritten only when it changed: the card is long, and a button replaced under a finger loses its tap.)
      if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
      el.classList.add('lk-card');
      return;
    }
    el.classList.remove('lk-card');
    delete el.dataset.html;
    if (this.scene === 'squad') {
      const ctl = this.mode === 'twin'
        ? (this.touch ? '左半邊螢幕移動、右半邊瞄準並開火；武器按鈕也能直接推出去瞄準；「翻滾」閃開攻擊' : '<b>W A S D</b> 走路、<b>滑鼠</b>瞄準、按住<b>左鍵</b>或<b>空白鍵</b>開火、<b>1 2 3</b> 換武器、<b>R</b> 裝填、<b>Shift</b> 翻滾、<b>右鍵</b>放開丟手榴彈')
        : (this.touch ? '左半邊螢幕移動，按住「開火」射擊、按著滑動轉身' : '<b>W S</b> 前後、<b>A D</b> 轉身、<b>左鍵</b>開火');
      const cleared = loadCleared();
      const lv = this.level();
      if (lv.level.arcade) { el.innerHTML = arcadeHelpHtml(lv.level.name, this.touch, loadBest()[0]?.score ?? null); return; }
      el.innerHTML = `<h3>小隊闖關（測試中）</h3>
      ${this.camp.pickerHtml(lv.id, cleared)}
      <div class="hl-arcade">${ARCADE_LEVELS.map((l) => `<button data-hl="pick:${l.id}">${l.level.name.replace(/（.*）/, '')}：爽玩一局</button>`).join('')}</div>
      <details class="hl-rules"${this.camp.tab === 'free' ? ' open' : ''}><summary>操作與規則說明</summary>
      <p>你是隊長，帶 3 名 AI 隊員（<b style="color:${SQUAD_COLORS[1]}">獵鷹</b>、<b style="color:${SQUAD_COLORS[2]}">山貓</b>、<b style="color:${SQUAD_COLORS[3]}">烏鴉</b>）闖進被佔據的基地。每個人只看得到自己前方的扇形，但看得到隊友看到的東西。</p>
      <p><b>下令</b>：點「📣 下令」，上下左右是你的四個常用指令，點一下就送出${this.touch ? '' : '（不用打開，直接按方向鍵也可以）'}；中間的 💬 點一下是打字${this.touch ? '' : '，也可以直接按 <b>Enter</b> 打字、按住 <b>V</b> 說話'}，可以說話的地方按住它說話。常用指令在「⚙ 我的常用指令」新增、修改，挑四句放上去，只存在這個瀏覽器。叫名字（或顏色）只對那個人說，不叫名字就是對全部人說，例如「獵鷹去左邊的開關，山貓去右邊的開關，烏鴉跟著我」「大家守在這裡」「去我指的地方」「自由行動」。隊員一開始會原地等你下令，第一個命令下去任務才開始計時。目前隊員會<b>完全照命令做</b>（測試聽懂命令用）。要在 Claude 裡打開才能下令。</p>
      <ul><li>每一關要做的事不一樣，照順序一步一步來；左上的「任務」一直會寫現在要做什麼，換下一步時畫面上方會出現指揮部的說明（點一下就收起來）</li>
      <li><b>開門</b>：有開關的關卡，兩個開關要<b>同時</b>有人按住，閘門才會打開。開關離很遠，隊伍得分頭行動</li>
      <li><b>裝炸彈</b>：到炸彈點站著裝；被打到不會中斷，但會慢下來一下子。裝好就開始倒數，時間內全員回到撤離點才算成功</li>
      <li><b>撤離</b>：最後一步都是全員回到撤離點</li>
      <li><b>武器箱與強化</b>：地上的武器箱（綠色箱子）走過去就拿到一把特殊武器（火焰噴射器或磁軌砲），放在武器列最後一格，打完就沒了。有些強化會改變武器的效果：子彈穿透、打中的地方燒起來、標記蟲讓大家打得更痛、霰彈和手榴彈帶暈眩</li>
      <li><b>倒下與救援</b>：生命歸零先倒下（地上有紅色圓圈和秒數），這時不會再受傷、蟲也不理他；隊友站進圈裡幾秒就能救起來，時間到沒人救才會真的倒下、晚一點才回來。全隊同時倒下就失敗。隊員會自己去救人</li>
      <li><b>掩體</b>：石堆、掩體、木箱是矮的。貼著它開槍會從上面打過去；遠處的刺針、子彈會被它擋下，另一邊炸開的酸液和砲彈也炸不到你</li>
      <li><b>其他任務</b>：守住一個區域（圈裡要有人、不能有蟲）、搬東西（搬的人不能開火、走得慢）、打倒指定的大怪、採集樣本（站在旁邊按「採集」）</li>
      <li><b>升級</b>：全隊共用經驗，打倒蟲、打掉蟲巢、完成任務都算；升級時畫面上方出現三個強化，點一個（只在這一關有效；戰役過關時可以挑一個當隨身裝備帶到後面的關卡）。打掉蟲巢會留下綠色補給箱，走過去多一個強化、補血</li>
      <li>走到任務點旁邊，會出現「按住開關」或「裝炸彈」按鈕${this.touch ? '' : '（或按 <b>E</b>）'}；走開就停止</li>
      <li>${ctl}</li>
      <li>不管命令是什麼，隊員都會自己還擊、看你沒在看的方向、掩護正在做任務的人；叫他們「自由行動」就會自己去做任務</li></ul>
      <p><b>蟲群</b>：突擊蟲落單時會先退，湊成一群才一起衝；吐酸蟲躲遠遠的丟酸液（地上出現圈就快閃）；<b>刺針蟲</b>會先瞄準（出現紅線）再射出一根直直飛的刺，<b>躲到障礙物後面</b>就打不到你；鑽地蟲埋在地下，要走近才看得到土堆，沒發現就會突然鑽出來；過一陣子<b>獵殺者</b>會直接找上你們，重擊前地上會出現紅圈（快離開），打倒後過一會兒會變得更強再回來。</p>
      <p><b>後面關卡的蟲</b>：<b>爆囊蟲</b>（圓滾滾、肚子透橘光）衝到身邊會停下膨脹，地上出現圈就快跑；牠炸開敵我都傷，在牠靠近蟲群或燃氣瓶時打爆最划算。<b>縛網蟲</b>把黏網拋到你腳下，踩在網裡走不動（還能轉身開槍），被黏住就叫隊友幫忙打。<b>重鎚獸</b>守在自己的房間，只打進去的人；舉鎚時前方出現扇形就往旁邊閃，有人貼在身邊牠會重踏。<b>腐炮蟲</b>不會動，一輪連發三枚砲彈，每枚都瞄準你當下的位置，一直移動或躲出牠的視線。</p>
      <p><b>燃氣瓶</b>（紅色的罐子）：打破就爆炸，敵我都會受傷，也會炸掉旁邊的障礙物。可以引蟲過去再打它。</p>
      <p><b>蟲巢</b>（地上的紫色大肉塊）：成群的蟲從這裡出來，打掉一個就少一個來源，全部打掉就不會再有成群的蟲（獵殺者照樣會來）。可以叫隊員「集中火力打那個蟲巢」。蟲巢出來的蟲會先守在旁邊，<b>發現你們</b>（看到、聽到槍聲、被打到）之後才成群去你們最後出現的地方找，找不到就回去。地上發著紫光的<b>裂縫</b>偶爾會爬出幾隻在附近遊蕩，裂縫封不住；蟲巢清乾淨之後，就只剩這些少量的蟲。獵殺者出現時，會帶著最近蟲巢的守衛一起來。</p>
      </details>
      <p class="dim">說明打開時遊戲會暫停；隨時可以按上方「操作說明」${this.touch ? '' : '（或 H）'}再看一次。${this.touch ? '' : '按 P 顯示畫面順暢度。'}</p>`;
      return;
    }
    const arpg = this.touch
      ? '<li>左半邊螢幕按住拖曳：走路（英雄腳下的箭頭是方向；放開就停下）。走路時只會自動射擊前方的敵人，站著時任何方向都會</li><li>右下技能按鈕：按住拖曳瞄準（手指可以拖到按鈕外），放開施放；只點一下就往英雄面向的方向施放</li>'
      : '<li><b>W A S D</b> 走路，<b>滑鼠</b>瞄準</li><li><b>左鍵</b> 精準步槍、<b>右鍵</b> 散彈槍</li><li><b>1 2 3 4</b>：按住看範圍，放開施放</li><li>站著或走路時，會自動射擊射程內的敵人</li>';
    const moba = this.touch
      ? '<li>點地面：走過去；點敵人：攻擊</li><li>右下技能按鈕：按住拖曳瞄準，放開施放</li>'
      : '<li><b>右鍵</b>點地面走過去，點敵人攻擊；<b>S</b> 停下</li><li><b>Q W E R</b>：按住看範圍，放開往滑鼠方向施放</li>';
    const follow = this.touch
      ? '<li>左半邊螢幕：搖桿。往上推前進、往下後退、左右是側移</li><li>按住「開火」連續射擊，<b>按著不放左右滑動就能邊打邊轉身</b>，滑得快轉得多；<b>往下一滑就向後轉</b>（180°）。不想開火時，在右半邊空地拖曳也一樣</li><li>武器按鈕也是開火鈕：按住就用那把武器射擊（一樣可以滑動轉身），不用先放開「開火」；點一下只換武器</li><li>手榴彈放開才丟：按住、往下一滑向後轉、放開，就丟到身後</li><li>震盪衝擊點一下就往前施放</li><li>步槍和霰彈槍有彈匣：按鈕下方是剩幾發，打完會自己裝填；「裝填」按鈕可以提早換彈匣</li><li>「翻滾」按鈕：往搖桿推的方向翻滾一段，翻滾中不會受傷、不會被擊退或暈眩；用來閃開地上的預警範圍和衝過來的大傢伙，用完要等兩秒多</li><li>撿到的特殊武器（火焰噴射器、磁軌砲）放在武器按鈕上方的發亮按鈕，撿到就已經拿在手上，直接開火就是它；打完自動換回原本的槍</li>'
      : '<li><b>W S</b> 前進後退、<b>A D</b> 轉身、<b>Q E</b> 側移；也可以按住<b>右鍵</b>左右拖曳轉身</li><li>按住<b>左鍵</b>或<b>空白鍵</b>開火，<b>1 2 3</b> 換武器，<b>R</b> 裝填，<b>F</b> 震盪衝擊，<b>X</b> 向後轉；手榴彈放開左鍵才丟</li><li>步槍和霰彈槍有彈匣：按鈕下方是剩幾發，打完會自己裝填</li><li><b>Shift</b> 翻滾：往走的方向翻滾一段，翻滾中不會受傷；撿到的特殊武器是最後一個數字鍵，撿到就已經拿在手上</li>';
    const twin = this.touch
      ? '<li>左半邊螢幕：移動搖桿（往哪推就往哪走）</li><li>右半邊螢幕：瞄準搖桿。往哪推英雄就看哪裡，推著就連續開火；手榴彈推多遠丟多遠，放開才丟。只點一下就朝面向開一槍</li><li>武器按鈕本身也是瞄準搖桿：從按鈕上直接推出去，就換成那把武器並朝那個方向開火；點一下只換武器</li><li>震盪衝擊按鈕也一樣：推出去瞄準、放開施放；點一下就朝面向施放</li><li>步槍和霰彈槍有彈匣：按鈕下方是剩幾發，打完會自己裝填；「裝填」按鈕可以提早換彈匣</li><li>瞄準會自動稍微對準搖桿方向附近的蟲</li><li>「翻滾」按鈕：往搖桿推的方向翻滾一段，翻滾中不會受傷、不會被擊退或暈眩；用來閃開地上的預警範圍和衝過來的大傢伙，用完要等兩秒多</li><li>撿到的特殊武器（火焰噴射器、磁軌砲）放在武器按鈕上方的發亮按鈕，撿到就已經拿在手上，直接開火就是它；打完自動換回原本的槍</li>'
      : '<li><b>W A S D</b> 走路，<b>滑鼠</b>瞄準（英雄看向滑鼠）</li><li>按住<b>左鍵</b>或<b>空白鍵</b>用手上的武器開火，<b>1 2 3</b> 換武器，<b>R</b> 裝填（打完會自己裝填），<b>F</b> 震盪衝擊</li><li>按住<b>右鍵</b>、放開就把手榴彈丟到滑鼠的位置（不用換武器）</li><li><b>Shift</b> 翻滾：往走的方向翻滾一段，翻滾中不會受傷；撿到的特殊武器是最後一個數字鍵，撿到就已經拿在手上</li>';
    if (this.mode === 'twin') {
      el.innerHTML = `<h3>雙搖桿（測試中）</h3>
      <p>畫面不轉、北方永遠朝上。英雄只看得到瞄準方向的扇形和身邊一小圈，岩石會擋住視線；沒在瞄準時看向走路的方向。</p>
      <p>不會自動攻擊：右手瞄準就開火，往後推就能馬上朝後打，不用轉畫面。三種武器的射擊間隔不同。</p>
      <ul>${twin}</ul>
      <p class="dim">和「跟隨視角」比比看：同一個英雄、同樣只看得到前方，差別只在畫面轉不轉、怎麼轉身。</p>
      ${this.touch ? '' : '<p class="dim">按 <b>H</b> 或上方「操作說明」可以再打開這份說明。</p>'}${this.touch ? '' : '<p class="dim">按 <b>H</b> 或上方「操作說明」可以再打開這份說明。</p>'}<p><button data-hl="help">開始</button></p>`;
      return;
    }
    el.innerHTML = this.mode === 'follow'
      ? `<h3>跟隨視角（測試中）</h3>
      <p>畫面跟著英雄轉：英雄面向的方向永遠朝上。英雄只看得到前方一個扇形和身邊一小圈，岩石會擋住視線；背後和牆後的敵人看不到，要轉身才看得到。</p>
      <p>不會自動攻擊，要自己開火。三種武器的射擊間隔不同：突擊步槍連射、霰彈槍要上膛、手榴彈冷卻最長。</p>
      <ul>${follow}</ul>
      <p class="dim">敵人可以從上方「現在派一波」叫出來，試試從背後被偷襲的感覺。</p>
      ${this.touch ? '' : '<p class="dim">按 <b>H</b> 或上方「操作說明」可以再打開這份說明。</p>'}<p><button data-hl="help">開始</button></p>`
      : `<h3>英雄測試區</h3>
      <p>試試看操作一個英雄的手感。地上有石堆、掩體和木箱：會擋路，也會擋住遠處打來的子彈和另一邊的爆炸；你貼著它開槍會從上面打過去。打久了會壞；手榴彈可以丟過牆。</p>
      <p><b>現在的操作：${this.mode === 'arpg' ? '直接操控' : '點地移動'}</b>（上方可以切換；「跟隨視角」是另一種玩法）</p>
      <ul>${this.mode === 'arpg' ? arpg : moba}</ul>
      <p class="dim">技能：精準步槍（打到第一個擋路的東西）、散彈槍（前方扇形、會擊退和緩速）、手榴彈（拋過障礙、延遲爆炸）、震盪衝擊（短暫蓄力，把前方敵人推遠並暈眩）。</p>
      ${this.touch ? '' : '<p class="dim">按 <b>H</b> 或上方「操作說明」可以再打開這份說明。</p>'}${this.touch ? '' : '<p class="dim">按 <b>H</b> 或上方「操作說明」可以再打開這份說明。</p>'}<p><button data-hl="help">開始</button></p>`;
  }

  /** The level picker and the campaign's buttons: another tab, another level, the upgrade carried on. */
  private campClick(k: string, v: string | undefined): void {
    if (this.scene !== 'squad') return;
    if (k === 'pick') {
      // A one-round level is picked on its own: no tab, no lock, and it is not "the level last played".
      const round = ARCADE_LEVELS.some((l) => l.id === v);
      if (!round && (!SQUAD_LEVELS.some((l) => l.id === v) || !this.camp.canPick(v!))) return;
      this.levelId = v!;
      if (!round && this.camp.tab === 'free') saveKey(LEVEL_KEY, v!);
    } else if (k === 'levels') {
      // Back from a one-round level to the list: the campaign's next chapter, or the level last played.
      this.levelId = this.camp.startLevel(loadKey(LEVEL_KEY));
    } else {
      const ask = this.camp.click(k, v);
      if (ask === 'end') (this.root.querySelector('#hlEnd') as HTMLElement).innerHTML = this.camp.endHtml(true, '') ?? '';
      if (ask !== 'field') return;
      // The other tab: the campaign plays its next chapter (with the kit), free play the level last picked.
      this.levelId = this.camp.startLevel(loadKey(LEVEL_KEY));
    }
    this.newField();
    this.helpOpen = true;
    this.renderTop();
    this.renderHelp();
  }

  private onClick(e: Event): void {
    const b = (e.target as HTMLElement).closest('[data-hl]') as HTMLElement | null;
    if (!b) return;
    const [k, v] = (b.dataset.hl ?? '').split(':');
    // Phones: the bar is folded into 「選單」; picking anything in it folds it back.
    if (k === 'menu') {
      const open = this.root.classList.toggle('menu-open');
      b.setAttribute('aria-expanded', String(open));
      return;
    }
    if (this.root.classList.contains('menu-open') && b.closest('.hl-top')) {
      this.root.classList.remove('menu-open');
      this.root.querySelector('.hl-menu')?.setAttribute('aria-expanded', 'false');
    }
    switch (k) {
      case 'mission':
        this.missionOpen = !this.missionOpen;
        try { localStorage.setItem(MISSION_OPEN_KEY, this.missionOpen ? '1' : '0'); } catch { /* not kept: fine */ }
        if (!this.laneId) this.renderMission();
        return;
      case 'close': this.close(); return;
      case 'restart': this.newField(); this.renderTop(); if (this.scene === 'squad' && !this.laneId) radio(this.root, this.obs.mission?.step.text ?? ''); return;
      case 'tab': case 'keep': case 'drop': case 'pick': case 'levels': this.campClick(k, v); return;
      case 'export': void this.exportMatch(); return;
      case 'mute': setMuted(!isMuted()); unlockAudio(); this.renderTop(); return;
      case 'bodies': {
        // Fine ↔ plain. Asking for fine when the browser has no 3D surface asks the browser again.
        const plain = this.h3d.hardware;
        this.h3d.plain = plain;
        try { localStorage.setItem(PLAIN_KEY, plain ? '1' : '0'); } catch { /* not kept: fine */ }
        if (!plain && !this.h3d.retry()) this.toast('這個瀏覽器現在沒辦法用顯示卡畫角色，先維持簡化畫法');
        this.renderTop();
        return;
      }
      case 'music': setMusicOff(!isMusicOff()); unlockAudio(); this.renderTop(); return;
      case 'help': this.helpOpen = !this.helpOpen; this.renderHelp(); return;
      case 'hero': {
        // A lane game's card, before the game starts: another hero. The game is set up again with it in the player's seat.
        if (!this.laneId || this.state.tick > 0 || !v || v === this.state.lanes?.roster[0]) return;
        this.lanePick = v;
        try { localStorage.setItem('proxy-war:lane-hero', v); } catch { /* not kept: fine */ }
        this.newField();
        this.helpOpen = true;
        this.renderHelp();
        this.renderTop();
        return;
      }
      case 'perfoff': {
        if (v === 'fog' || v === 'fx') this.renderer.off[v] = !this.renderer.off[v];
        else if (v === 'gl' || v === 'glhide' || v === 'aa') this.diag[v] = !this.diag[v];
        if (v === 'aa') this.h3d.setAntialias(!this.diag.aa);
        b.classList.toggle('on', this.diagOff(v!));
        const names: Record<string, string> = { gl: '3D 英雄', glhide: '3D 照算不顯示', aa: '3D 抗鋸齒', fog: '戰霧', fx: '特效' };
        b.textContent = `${names[v!]}${b.classList.contains('on') ? (v === 'glhide' ? '：開' : '：已關') : ''}`;
        return;
      }
      case 'mode': {
        const was = this.mode;
        this.mode = v as Mode;
        this.armed = null;
        this.stick = null;
        this.steerSent = { dx: NaN, dy: NaN };
        // The follow view has its own hero (sees only ahead): a fresh field when going in or out.
        if (HERO[was] !== HERO[this.mode] || (was === 'follow') !== (this.mode === 'follow')) this.newField();
        else if (this.mode === 'moba') this.queue.push({ type: 'stop', unitIds: [this.heroId()] });
        this.helpOpen = MANUAL(this.mode) && was !== this.mode;
        this.renderTop();
        this.renderHelp();
        this.toast(this.mode === 'arpg' ? '直接操控：WASD 走路、滑鼠瞄準' : this.mode === 'moba' ? '點地移動：右鍵走路或攻擊、QWER 放技能' : this.mode === 'follow' ? '跟隨視角：畫面跟著英雄轉，只看得到前方' : '雙搖桿：畫面不轉，只看得到瞄準的方向');
        return;
      }
      case 'waves':
        this.settings.wavesEvery = Number(v);
        this.renderTop();
        return;
      case 'wave':
        sendWave(this.state);
        return;
      case 'el':
        this.setEl(Number(v));
        this.h3d.el = this.el >= 89.9 ? 89.9 : this.el;
        this.renderTop();
        return;
      case 'reset':
        resetTargets(this.state);
        resetProps(this.state);
        this.obs = observe(this.state, 0);
        return;
      case 'level':
        if (levelUp(this.state)) this.obs = observe(this.state, 0);
        else this.toast('已經是最高等級了');
        return;
      case 'talent':
        this.pickTalent(Number(v));
        return;
      case 'glnote':
        if (v === 'retry') { this.toast(this.h3d.retry() ? '精細畫法回來了' : '還是沒辦法：重新整理頁面，或把瀏覽器整個關掉再開'); this.renderTop(); }
        else this.glNote.close(this.h3d.report().state);
        return;
      case 'talentopen':
        this.talentOpen = !this.talentOpen;
        this.renderHud();
        return;
    }
  }
}

/** Whether the mission panel is unfolded (kept between visits; folded unless the player opened it). */
const MISSION_OPEN_KEY = 'proxy-war:mission-open';
const PLAIN_KEY = 'proxy-war:plain-bodies';

/** About where shots fly (tiles up): a hit flashes there, not on the ground. */
const GUN_HEIGHT = 0.9;

/** What each mission spot is called on the field. */
const SPOT_NAME: Record<ObsObjective['kind'], string> = { switch: '開關', bomb: '炸彈點', extract: '撤離點', hold: '守住這裡', cargo: '貨物', drop: '送到這裡', sample: '樣本', hunt: '目標', survive: '' };

/** Spots the hero works with the action button (samples are picked up by walking over them). */
const HAND_JOB = new Set<ObsObjective['kind']>(['switch', 'bomb', 'cargo', 'sample']);

/** The mission panel's line for the newer kinds of step (v0.55). */
const STEP_LINE: Partial<Record<ObsMission['phase'], (m: ObsMission, bar: (v: number) => string) => string>> = {
  hold: (m, bar) => {
    const z = m.objectives.find((o) => o.kind === 'hold' && o.active);
    return `守住標記的區域 ${bar(z?.progress ?? 0)}<br><span class="dim">有人站在裡面、裡面沒有蟲，進度才會走</span>`;
  },
  carry: (m) => {
    const c = m.objectives.filter((o) => o.kind === 'cargo');
    return `把貨物搬到標記的地方 ${c.filter((o) => o.done).length} / ${c.length}${c.some((o) => o.carrier) ? '・搬運中' : ''}<br><span class="dim">搬的人不能開火、走比較慢，隊友要掩護</span>`;
  },
  hunt: () => '打倒標記的目標',
  survive: (m) => {
    const all = m.objectives.filter((x) => x.kind === 'survive');
    const o = all.find((x) => x.active);
    const left = Math.ceil(o?.left ?? 0);
    return `撐住！還有 <b>${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</b>${all.length > 1 && o ? `（第 ${all.indexOf(o) + 1}／${all.length} 波）` : ''}<br><span class="dim">${m.step.text || '時間到就進下一步'}</span>`;
  },
  collect: (m, bar) => {
    const q = m.objectives.filter((o) => o.kind === 'sample' && o.step === m.step.at);
    const w = q.find((o) => o.by && !o.done);
    return `收集樣本 ${q.filter((o) => o.done).length} / ${q.length}${w ? ` ${bar(w.progress)}` : ''}<br><span class="dim">${q.some((o) => o.timed) ? '站在旁邊按「採集」，被打會變慢' : '走過去就撿起來'}</span>`;
  },
};

/** What a new step tells the squad when the level gives no words of its own. */
const STEP_TOAST: Partial<Record<ObsMission['phase'], (m: ObsMission) => string>> = {
  bomb: () => '到炸彈點裝炸彈',
  extract: (m) => (m.bombIn !== null ? `${Math.round(m.bombIn)} 秒內全員到撤離點` : '全員到撤離點'),
  hold: () => '守住標記的區域',
  carry: () => '把貨物搬到標記的地方',
  hunt: () => '打倒標記的目標',
  collect: () => '撿起所有樣本',
};

/** A lane game's skill keys: which of the hero's skills that are not its basic attack each one is (lane-kit.ts LANE_KEYS). */
const LANE_KEY_INDEX: Record<string, number> = { q: 0, e: 1, shift: 2, ' ': 2, r: 3 };

const SKILL_NO: Record<string, string> = {
  ON_COOLDOWN: '技能還在冷卻',
  STUNNED: '被暈眩了，暫時不能行動',
  BUSY: '正在施放另一個技能',
  HERO_DEAD: '英雄倒下了',
  SKILL_LOCKED: '這個技能還沒解鎖',
};

const KEY_NAMES: Record<string, string> = {
  damage: '傷害', radius: '範圍', angle: '角度', stun: '暈眩秒數', slow: '緩速秒數', distance: '擊退距離',
  range: '射程', cooldown: '冷卻時間', taken: '受到的傷害', hp: '生命', fuse: '引信秒數', speed: '速度', duration: '持續秒數', length: '長度', width: '寬度',
  mag: '彈匣發數', reload: '裝填時間',
};
/** Numbers counted in tiles: said so (a bare "+0.7" means nothing to a player). */
const IN_TILES = new Set(['radius', 'range', 'distance', 'length', 'width']);

function talentText(obs: Observation, id: string): string {
  const t = obs.content.talents[id];
  if (!t) return '';
  const nums = t.mods.map((m) => {
    // The hero is the player ("你"); a weapon's cooldown is how often it fires.
    const what = m.on === 'hero' ? '你的' : obs.content.skills[m.on]?.name ?? m.on;
    const weapon = m.on !== 'hero' && !!obs.content.skills[m.on]?.weapon;
    const name = m.key === 'cooldown' && weapon ? '開火間隔' : KEY_NAMES[m.key] ?? m.key;
    // A switch (a number that is 0 or 1): just says it now does it.
    if (m.key === 'pierce') return `${what}的子彈會穿過蟲，打到後面的`;
    const pct = m.mul !== undefined ? Math.round((m.mul - 1) * 100) : 0;
    return `${what}${name} ${m.add !== undefined ? `${m.add > 0 ? `+${m.add}` : m.add}${IN_TILES.has(m.key) ? ' 格' : ''}` : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`}`;
  });
  // What its hits now also do, in plain words.
  for (const h of t.hits ?? []) {
    const what = obs.content.skills[h.on]?.name ?? h.on;
    const parts = h.effects.map((e) => {
      if (e.do === 'area' && e.repeat) return '打中的地方燒起來';
      if (e.do === 'status') {
        const st = obs.content.statuses[e.id];
        const how = st?.dot ? `（每秒 ${st.dot} 傷害，一直打就一直燒）` : st?.damageTakenMult ? `（受到的傷害 +${Math.round((st.damageTakenMult - 1) * 100)}%）` : '';
        return `被打中的蟲${st?.name ?? e.id}${typeof e.duration === 'number' ? ` ${e.duration} 秒` : ''}${how}`;
      }
      if (e.do === 'knockback') return '擊退更遠';
      if (e.do === 'damage') return '多一些傷害';
      return '';
    }).filter(Boolean);
    if (parts.length) nums.push(`${what}：${parts.join('、')}`);
  }
  return nums.join('，');
}


const LEVEL_KEY = 'proxy-war:squad-level';
const CLEARED_KEY = 'proxy-war:squad-cleared';
function loadKey(k: string): string | null {
  try { return localStorage.getItem(k); } catch { return null; }
}
function saveKey(k: string, v: string): void {
  try { localStorage.setItem(k, v); } catch { /* not kept */ }
}
/** Levels this browser has won (shown with a tick in the list). */
function loadCleared(): string[] {
  try { const v = JSON.parse(loadKey(CLEARED_KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}
function markCleared(id: string): void {
  const c = loadCleared();
  if (!c.includes(id)) saveKey(CLEARED_KEY, JSON.stringify([...c, id]));
}

/** The creature types a level can field: placed ones, waves, crevices and its hunter. */
function levelCreatures(level: Level, state: GameState): string[] {
  const out = new Set<string>(Object.values(level.creatures ?? {}));
  for (const k of level.waves?.kinds ?? []) out.add(k);
  for (const k of level.crevices?.kinds ?? []) out.add(k);
  for (const st of level.steps ?? []) for (const k of st.waves?.kinds ?? []) out.add(k);
  if (level.boss) out.add(level.boss.type);
  for (const u of state.units) if (u.owner === state.mission?.creatures) out.add(u.type);
  return [...out].sort();
}
