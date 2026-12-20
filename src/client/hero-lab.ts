// 英雄測試區: one hero on a small field with rock, obstacles, practice targets and optional
// enemy waves, to try how a hero feels to control. Two control styles:
//   直接操控 (ARPG): WASD walks, the mouse aims, left/right click and 1-4 use skills.
//   點地移動 (MOBA): right click walks or attacks, Q W E R use skills at the cursor.
// Phone: a joystick on the left, skill buttons on the right (drag a button to aim).
// The game runs locally (the same simulation as matches); everything here sends commands.
import { LAB_CONTENT } from '../content/lab';
import { observe, TICK_RATE, type Command, type Observation, type ObsUnit, type GameState } from '../sim/index';
import { createSandbox, levelUp, resetProps, resetTargets, sendWave, stepSandbox, type SandboxSettings } from '../sim/sandbox';
import type { Effect, SkillDef } from '../content/types';
import { Renderer } from './render';
import { Camera, playerColor } from './view';
import { Hero3D } from './hero-3d';
import { shapePath } from './skill-fx';
import { esc } from './html';

type Mode = 'arpg' | 'moba' | 'follow' | 'twin';
const TICK_MS = 1000 / TICK_RATE;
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
  private held = new Set<string>();
  private steerSent = { dx: 0, dy: 0 };
  private mouse = { x: 0, y: 0, in: false };
  /** Skill slot being aimed (key or button held), cast when let go. */
  private armed: { slot: number; touch?: { id: number; x0: number; y0: number; x: number; y: number } } | null = null;
  private stick: { id: number; x0: number; y0: number; x: number; y: number } | null = null;
  private floaters: Floater[] = [];
  private shake = 0;
  private touch = false;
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
  private aimStick: { id: number; x0: number; y0: number; x: number; y: number; t0: number; from?: 'button' | 'skill' } | null = null;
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
        <b>英雄測試區</b><span class="ch-test">測試中</span>
        <span class="hl-group">操作
          <button data-hl="mode:arpg" title="WASD 走路，滑鼠瞄準">直接操控</button><button data-hl="mode:moba" title="右鍵點地走路，QWER 放技能">點地移動</button><button data-hl="mode:follow" title="畫面跟著英雄轉，只看得到前方；自己開火">跟隨視角</button><button data-hl="mode:twin" title="畫面不轉，只看得到瞄準的方向；左手移動、右手瞄準開火">雙搖桿</button></span>
        <span class="hl-group">敵人
          <button data-hl="waves:0">不派</button><button data-hl="waves:12">每 12 秒一波</button><button data-hl="wave">現在派一波</button></span>
        <span class="hl-group">視角
          <button data-hl="el:55">斜角</button><button data-hl="el:90">正上方</button></span>
        <button data-hl="reset">重設靶子和障礙</button>
        <button data-hl="level" title="測試用：直接升一級，看天賦">英雄升一級</button>
        <span class="grow"></span>
        <button data-hl="help" title="快捷鍵 H">操作說明</button>
        <button data-hl="close">返回</button>
      </div>
      <div class="hl-stage">
        <canvas id="hlCanvas"></canvas>
        <div class="hl-hud" id="hlHud"></div>
        <div class="hl-talent" id="hlTalent" hidden></div>
        <div class="hl-help" id="hlHelp"></div>
      </div>`;
    document.body.appendChild(this.root);
    this.canvas = this.root.querySelector('#hlCanvas') as HTMLCanvasElement;
    this.renderer = new Renderer(this.canvas, this.cam);
    this.h3d = new Hero3D();
    this.renderer.bodies = (u) => this.h3d.has(u);
    this.renderer.fx.propBodies = this.h3d.failed;
    this.renderer.fx.headLift = (u, z) => this.h3d.headLift(u, z);
    const dpr = () => window.devicePixelRatio || 1;
    this.renderer.midLayer = (ctx, r) => {
      const pv = this.pivot;
      const c = this.h3d.render(r.obs, r.prev, r.alpha, this.cam, r.now, dpr(), this.mode === 'follow'
        ? { hx: pv.hx, hy: pv.hy, fx: Math.cos(this.heading), fy: Math.sin(this.heading), sx: pv.x, sy: pv.y }
        : undefined);
      if (c) ctx.drawImage(c, 0, 0);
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
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.bindInput();
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(): void {
    this.root.hidden = false;
    this.touch = matchMedia('(pointer: coarse)').matches;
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
    cancelAnimationFrame(this.raf);
    this.h3d.reset();
    this.onClose();
  }

  private newField(): void {
    this.state = createSandbox(HERO[this.mode], { content: LAB_CONTENT });
    this.settings.fog = MANUAL(this.mode);
    this.renderer.fogExplored = MANUAL(this.mode) ? 205 : 120;
    this.aimStick = null;
    // The follow view starts in the dark: only what the hero sees from here.
    if (this.settings.fog) this.state.vision[0]!.fill(0);
    this.weapon = 0;
    this.firing = null;
    this.turnDrag = null;
    this.steerKey = '';
    this.obs = observe(this.state, 0);
    this.prev = null;
    this.renderer.reset();
    this.h3d.reset();
    this.steerSent = { dx: 0, dy: 0 };
    this.queue = [{ type: 'steer', unitIds: [this.heroId()], dx: 0, dy: 0 }];
    const hu = this.state.units.find((u) => u.id === this.heroId());
    if (hu) this.heading = Math.atan2(hu.fy, hu.fx);
    this.cam.zoom = this.touch ? 30 : 40;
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
    this.updateSteer();
    if (!this.paused) {
      this.acc += dt;
      while (this.acc >= TICK_MS) {
        this.acc -= TICK_MS;
        this.tick(t);
      }
    }
    const alpha = this.paused ? 1 : this.acc / TICK_MS;
    // Camera follows the hero (a little ahead toward the aim in direct control).
    const h = this.hero();
    if (this.mode === 'follow') this.followFrame(dt, alpha, t);
    else if (h) {
      const p = this.prev?.units.find((u) => u.id === h.id);
      const hx = p ? p.x + (h.x - p.x) * alpha : h.x;
      const hy = p ? p.y + (h.y - p.y) * alpha : h.y;
      let tx = hx, ty = hy;
      if ((this.mode === 'arpg' || this.mode === 'twin') && this.mouse.in && !this.touch) {
        const a = this.cam.toWorld(this.mouse.x, this.mouse.y);
        tx += (a.x - hx) * 0.15;
        ty += (a.y - hy) * 0.15;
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
    const sx = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const sy = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    this.shake *= 0.86;
    this.cam.x += sx / this.cam.zoom;
    this.cam.y += sy / this.cam.zoom;
    this.renderer.render({ obs: this.obs, prev: this.prev, alpha, selection: new Set(), box: null, ghost: null, now: t, debugRevealAll: false, detLabels: new Map() });
    this.cam.x -= sx / this.cam.zoom;
    this.cam.y -= sy / this.cam.zoom;
    this.overlay(alpha, t);
    this.renderHud();
  }

  private tick(now: number): void {
    const cmds = this.queue.splice(0).map((command) => ({ player: 0, command }));
    const res = stepSandbox(this.state, cmds, this.settings);
    res.forEach((r, i) => {
      if (cmds[i]!.command.type !== 'useSkill') return;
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
    this.renderer.addShots(this.obs.events, this.obs, now, this.prev);
    this.h3d.events(this.obs.events, this.obs, now);
    for (const e of this.obs.events) if (e.fx === 'area' && e.shape === 'circle') this.shake = Math.max(this.shake, 9);
    // Damage and healing numbers.
    const before = new Map(this.prev.units.map((u) => [u.id, u.hp]));
    for (const u of this.obs.units) {
      const h0 = before.get(u.id);
      if (h0 === undefined) continue;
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
      if (MANUAL(this.mode)) {
        if (k === '1' || k === '2' || k === '3') this.selectWeapon(Number(k) - 1);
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
    cv.addEventListener('pointerdown', (e) => {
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
          if (e.clientX - r.left < r.width * 0.5 && !this.stick) this.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
          else if (!this.aimStick) this.aimStick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now() };
        } else if (e.button === 0) { this.firing = { id: e.pointerId }; this.shotUntil = performance.now() + 300; }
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
      if (this.stick?.id === e.pointerId) this.stick = null;
      if (this.turnDrag?.id === e.pointerId) this.turnDrag = null;
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    // Phone skill buttons: press, drag to aim, let go to use; a tap uses it straight ahead.
    const hud = this.root.querySelector('#hlHud') as HTMLElement;
    hud.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLElement;
      if (this.mode === 'twin') {
        // Two sticks: every button is also a stick, so a thumb that lands on one still aims.
        // A weapon button takes that weapon (a tap only takes it); the skill button aims the
        // skill and uses it on letting go (a tap: where the hero faces).
        const w = t.closest('[data-weapon]') as HTMLElement | null;
        const sk = t.closest('[data-slot]');
        if (!w && !sk) return;
        e.preventDefault();
        this.touch ||= e.pointerType === 'touch';
        if (w) this.selectWeapon(Number(w.dataset.weapon));
        if (!this.aimStick) this.aimStick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), from: w ? 'button' : 'skill' };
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
      if (u.owner === 0) continue;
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

  private selectWeapon(i: number): void {
    const w = this.weapons();
    if (!w.length) return;
    this.weapon = ((i % w.length) + w.length) % w.length;
  }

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

  /** Let go of the aim stick: a throw goes now; a quick tap fires once straight ahead. */
  private releaseAim(): void {
    const a = this.aimStick;
    if (!a) return;
    const v = this.aimVector();
    const tap = !v && performance.now() - a.t0 < 250;
    this.aimStick = null;
    // The skill button: used on letting go, where it was aimed (a tap: where the hero faces).
    if (a.from === 'skill') { this.followSkill(); return; }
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
      this.aimDist = Math.max(1.5, Math.min(1, v.len / AIM_FULL) * range);
    } else if (!this.touch && this.mouse.in) {
      const w = this.cam.toWorld(this.mouse.x, this.mouse.y);
      const l = Math.hypot(w.x - h.x, w.y - h.y);
      if (l > 0.3) { ax = (w.x - h.x) / l; ay = (w.y - h.y) / l; this.aiming = true; this.aimDist = l; }
    }
    if (this.aiming) this.heading = Math.atan2(ay, ax);
    const q = (n: number) => Math.round(n * 200) / 200;
    const key = [q(dx), q(dy), this.aiming ? q(ax) : '-', this.aiming ? q(ay) : '-'].join(',');
    if (key !== this.steerKey) {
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
        this.firedTick = this.obs.tick;
        this.shotUntil = 0;
      }
    }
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
      const p = this.prev?.units.find((v) => v.id === u.id);
      return p ? { x: p.x + (u.x - p.x) * alpha, y: p.y + (u.y - p.y) * alpha } : { x: u.x, y: u.y };
    };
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
    for (const u of this.obs.units) {
      const p = lerp(u);
      const s = this.toScreen(p.x, p.y);
      const top = s.y - this.h3d.heightOf(u) * z * cosE - z * 0.35;
      const hero = u.id === h?.id;
      if (!hero && u.hp >= u.maxHp) continue;
      const w = hero ? z * 1.4 : z * 0.9;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(s.x - w / 2 - 1, top - 1, w + 2, hero ? 7 : 5);
      ctx.fillStyle = hero ? '#7be05c' : playerColor(u.owner);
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
    // Damage numbers float up.
    this.floaters = this.floaters.filter((f) => now - f.born < 900);
    for (const f of this.floaters) {
      const a = (now - f.born) / 900;
      const s = this.toScreen(f.x, f.y);
      ctx.globalAlpha = 1 - a * a;
      ctx.font = `800 ${Math.round(z * 0.48 + (a < 0.15 ? (0.15 - a) * 40 : 0))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.7)';
      const y = s.y - z * (1.6 * cosE + 0.6) - a * z * 1.1;
      ctx.strokeText(f.text, s.x, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, s.x, y);
    }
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
   * The HUD is built once (per hero, control style and device) and then updated in place: a
   * button that is rebuilt while a finger is on it loses that finger, and the release never comes.
   */
  private renderHud(): void {
    const hud = this.root.querySelector('#hlHud') as HTMLElement;
    const H = this.obs.hero;
    if (!H) return;
    const u = this.hero();
    const C = this.obs.content;
    const shape = JSON.stringify([H.id, H.skills.map((s) => s.id), this.mode, this.touch]);
    if (shape !== this.hudShape) {
      this.hudShape = shape;
      const follow = MANUAL(this.mode);
      const weapons = follow ? this.weapons() : [];
      const keys = this.touch ? ['', '', '', ''] : follow ? H.skills.map((_, i) => (weapons.includes(i) ? String(weapons.indexOf(i) + 1) : 'F')) : this.mode === 'arpg' ? ['左鍵 1', '右鍵 2', '3', '4'] : ['Q', 'W', 'E', 'R'];
      hud.innerHTML = `
        <div class="hl-hero">
          <div class="hl-name"><span data-h="name"></span> <span data-h="lv"></span> <span class="hl-st" data-h="st"></span></div>
          <div class="hl-bar"><i data-h="hp"></i><b data-h="hpt"></b></div>
          <div class="hl-xp"><i data-h="xp"></i></div>
        </div>
        <div class="hl-skills">${H.skills.map((s, i) => `
          <button class="hl-skill${follow && weapons.includes(i) ? ' weapon' : ''}" data-slot="${i}"${follow && weapons.includes(i) ? ` data-weapon="${weapons.indexOf(i)}"` : ''} title="${esc(C.skills[s.id]?.name ?? '')}">
            <span class="hl-k">${keys[i]}</span><span class="hl-n">${esc(C.skills[s.id]?.name ?? s.id)}</span>
            <span class="hl-cd"></span><span class="hl-cdn"></span>
          </button>`).join('')}${this.mode === 'follow' && this.touch ? '<button class="hl-fire" data-fire="1">開火</button>' : ''}</div>`;
    }
    const q = (k: string) => hud.querySelector(`[data-h="${k}"]`) as HTMLElement;
    const set = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
    const width = (el: HTMLElement, k: number) => { const w = `${(Math.max(0, Math.min(1, k)) * 100).toFixed(1)}%`; if (el.style.width !== w) el.style.width = w; };
    set(q('name'), C.units[H.id]?.name ?? '');
    set(q('lv'), `等級 ${H.level}`);
    set(q('st'), (u?.buffs ?? []).filter((b) => b.startsWith('status:')).map((b) => C.statuses[b.slice(7)]?.name ?? '').filter(Boolean).join('、'));
    width(q('hp'), u ? u.hp / u.maxHp : 0);
    set(q('hpt'), u ? `${Math.ceil(u.hp)} / ${Math.round(u.maxHp)}` : `倒下了，${Math.ceil((H.respawnIn ?? 0) / TICK_RATE)} 秒後回來`);
    const base = C.heroRules.levels[H.level - 1] ?? 0;
    width(q('xp'), H.nextXp ? (H.xp - base) / Math.max(1, H.nextXp - base) : 1);
    H.skills.forEach((s, i) => {
      const b = hud.querySelector(`[data-slot="${i}"]`) as HTMLElement | null;
      if (!b) return;
      const def = C.skills[s.id]!;
      const k = s.readyIn > 0 && def.cooldown > 0 ? Math.min(1, s.readyIn / def.cooldown) : 0;
      b.classList.toggle('on', MANUAL(this.mode) ? this.weapons()[this.weapon] === i : this.armed?.slot === i);
      b.classList.toggle('locked', !s.unlocked);
      b.classList.toggle('cooling', k > 0);
      const cd = b.querySelector('.hl-cd') as HTMLElement;
      const h = `${(k * 100).toFixed(0)}%`;
      if (cd.style.height !== h) cd.style.height = h;
      set(b.querySelector('.hl-cdn') as HTMLElement, s.readyIn > 0 ? String(Math.ceil(s.readyIn / TICK_RATE)) : '');
    });
    const tal = this.root.querySelector('#hlTalent') as HTMLElement;
    const c = H.talentChoice;
    const tk = JSON.stringify(c);
    if (tk !== this.talentKey) {
      this.talentKey = tk;
      tal.hidden = !c;
      if (c) tal.innerHTML = `<b>升級了！選一個天賦</b>${c.map((t, i) => `<button data-hl="talent:${i}"><b>${esc(C.talents[t]?.name ?? t)}</b><small>${esc(talentText(this.obs, t))}</small></button>`).join('')}`;
    }
  }

  private renderTop(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-hl]').forEach((b) => {
      const [k, v] = (b.dataset.hl ?? '').split(':');
      b.classList.toggle('on', (k === 'mode' && v === this.mode) || (k === 'waves' && Number(v) === this.settings.wavesEvery) || (k === 'el' && Number(v) === this.el));
    });
  }

  private renderHelp(): void {
    const el = this.root.querySelector('#hlHelp') as HTMLElement;
    el.hidden = !this.helpOpen;
    if (!this.helpOpen) return;
    const arpg = this.touch
      ? '<li>左半邊螢幕按住拖曳：走路（英雄腳下的箭頭是方向；放開就停下）。走路時只會自動射擊前方的敵人，站著時任何方向都會</li><li>右下技能按鈕：按住拖曳瞄準（手指可以拖到按鈕外），放開施放；只點一下就往英雄面向的方向施放</li>'
      : '<li><b>W A S D</b> 走路，<b>滑鼠</b>瞄準</li><li><b>左鍵</b> 精準步槍、<b>右鍵</b> 散彈槍</li><li><b>1 2 3 4</b>：按住看範圍，放開施放</li><li>站著或走路時，會自動射擊射程內的敵人</li>';
    const moba = this.touch
      ? '<li>點地面：走過去；點敵人：攻擊</li><li>右下技能按鈕：按住拖曳瞄準，放開施放</li>'
      : '<li><b>右鍵</b>點地面走過去，點敵人攻擊；<b>S</b> 停下</li><li><b>Q W E R</b>：按住看範圍，放開往滑鼠方向施放</li>';
    const follow = this.touch
      ? '<li>左半邊螢幕：搖桿。往上推前進、往下後退、左右是側移</li><li>按住「開火」連續射擊，<b>按著不放左右滑動就能邊打邊轉身</b>，滑得快轉得多；<b>往下一滑就向後轉</b>（180°）。不想開火時，在右半邊空地拖曳也一樣</li><li>武器按鈕也是開火鈕：按住就用那把武器射擊（一樣可以滑動轉身），不用先放開「開火」；點一下只換武器</li><li>手榴彈放開才丟：按住、往下一滑向後轉、放開，就丟到身後</li><li>震盪衝擊點一下就往前施放</li>'
      : '<li><b>W S</b> 前進後退、<b>A D</b> 轉身、<b>Q E</b> 側移；也可以按住<b>右鍵</b>左右拖曳轉身</li><li>按住<b>左鍵</b>或<b>空白鍵</b>開火，<b>1 2 3</b> 換武器，<b>F</b> 震盪衝擊，<b>X</b> 向後轉；手榴彈放開左鍵才丟</li>';
    const twin = this.touch
      ? '<li>左半邊螢幕：移動搖桿（往哪推就往哪走）</li><li>右半邊螢幕：瞄準搖桿。往哪推英雄就看哪裡，推著就連續開火；手榴彈推多遠丟多遠，放開才丟。只點一下就朝面向開一槍</li><li>武器按鈕本身也是瞄準搖桿：從按鈕上直接推出去，就換成那把武器並朝那個方向開火；點一下只換武器</li><li>震盪衝擊按鈕也一樣：推出去瞄準、放開施放；點一下就朝面向施放</li>'
      : '<li><b>W A S D</b> 走路，<b>滑鼠</b>瞄準（英雄看向滑鼠）</li><li>按住<b>左鍵</b>或<b>空白鍵</b>開火（手榴彈放開左鍵才丟，丟到滑鼠的位置），<b>1 2 3</b> 換武器，<b>F</b> 震盪衝擊</li>';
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
      <p>試試看操作一個英雄的手感。地上有石堆、掩體和木箱：會擋路，也會擋住步槍和散彈，打久了會壞；手榴彈可以丟過牆。</p>
      <p><b>現在的操作：${this.mode === 'arpg' ? '直接操控' : '點地移動'}</b>（上方可以切換；「跟隨視角」是另一種玩法）</p>
      <ul>${this.mode === 'arpg' ? arpg : moba}</ul>
      <p class="dim">技能：精準步槍（打到第一個擋路的東西）、散彈槍（前方扇形、會擊退和緩速）、手榴彈（拋過障礙、延遲爆炸）、震盪衝擊（短暫蓄力，把前方敵人推遠並暈眩）。</p>
      ${this.touch ? '' : '<p class="dim">按 <b>H</b> 或上方「操作說明」可以再打開這份說明。</p>'}${this.touch ? '' : '<p class="dim">按 <b>H</b> 或上方「操作說明」可以再打開這份說明。</p>'}<p><button data-hl="help">開始</button></p>`;
  }

  private onClick(e: Event): void {
    const b = (e.target as HTMLElement).closest('[data-hl]') as HTMLElement | null;
    if (!b) return;
    const [k, v] = (b.dataset.hl ?? '').split(':');
    switch (k) {
      case 'close': this.close(); return;
      case 'help': this.helpOpen = !this.helpOpen; this.renderHelp(); return;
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
        this.queue.push({ type: 'chooseTalent', option: Number(v) });
        return;
    }
  }
}

const SKILL_NO: Record<string, string> = {
  ON_COOLDOWN: '技能還在冷卻',
  STUNNED: '被暈眩了，暫時不能行動',
  BUSY: '正在施放另一個技能',
  HERO_DEAD: '英雄倒下了',
  SKILL_LOCKED: '這個技能還沒解鎖',
};

const KEY_NAMES: Record<string, string> = {
  damage: '傷害', radius: '範圍', angle: '角度', stun: '暈眩秒數', slow: '緩速秒數', distance: '擊退距離',
  range: '射程', cooldown: '冷卻', hp: '生命', fuse: '引信秒數', speed: '速度', duration: '持續秒數', length: '長度', width: '寬度',
};

function talentText(obs: Observation, id: string): string {
  const t = obs.content.talents[id];
  if (!t) return '';
  return t.mods.map((m) => {
    const what = m.on === 'hero' ? '英雄' : obs.content.skills[m.on]?.name ?? m.on;
    return `${what}${KEY_NAMES[m.key] ?? m.key} ${m.add !== undefined ? (m.add > 0 ? `+${m.add}` : m.add) : `×${m.mul}`}`;
  }).join('，');
}

