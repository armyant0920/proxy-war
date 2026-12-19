// 英雄測試區: one hero on a small field with rock, obstacles, practice targets and optional
// enemy waves, to try how a hero feels to control. Two control styles:
//   直接操控 (ARPG): WASD walks, the mouse aims, left/right click and 1-4 use skills.
//   點地移動 (MOBA): right click walks or attacks, Q W E R use skills at the cursor.
// Phone: a joystick on the left, skill buttons on the right (drag a button to aim).
// The game runs locally (the same simulation as matches); everything here sends commands.
import { LAB_CONTENT } from '../content/lab';
import { observe, TICK_RATE, type Command, type Observation, type ObsUnit, type GameState } from '../sim/index';
import { createSandbox, resetProps, resetTargets, sendWave, stepSandbox, type SandboxSettings } from '../sim/sandbox';
import type { Effect, SkillDef } from '../content/types';
import { Renderer } from './render';
import { Camera, playerColor } from './view';
import { Hero3D } from './hero-3d';
import { shapePath } from './skill-fx';

type Mode = 'arpg' | 'moba';
const TICK_MS = 1000 / TICK_RATE;
const KEYS: Record<Mode, string[]> = { arpg: ['1', '2', '3', '4'], moba: ['q', 'w', 'e', 'r'] };
const HERO = 'trooper';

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

  constructor(private onClose: () => void, private toast: (msg: string) => void) {
    this.root = document.createElement('div');
    this.root.id = 'herolab';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="hl-top">
        <b>英雄測試區</b><span class="ch-test">測試中</span>
        <span class="hl-group">操作
          <button data-hl="mode:arpg" title="WASD 走路，滑鼠瞄準">直接操控</button><button data-hl="mode:moba" title="右鍵點地走路，QWER 放技能">點地移動</button></span>
        <span class="hl-group">敵人
          <button data-hl="waves:0">不派</button><button data-hl="waves:12">每 12 秒一波</button><button data-hl="wave">現在派一波</button></span>
        <span class="hl-group">視角
          <button data-hl="el:55">斜角</button><button data-hl="el:90">正上方</button></span>
        <button data-hl="reset">重設靶子和障礙</button>
        <button data-hl="level" title="測試用：直接升一級，看天賦">英雄升一級</button>
        <span class="grow"></span>
        <button data-hl="help">操作說明</button>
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
      const c = this.h3d.render(r.obs, r.prev, r.alpha, this.cam, r.now, dpr());
      if (c) ctx.drawImage(c, 0, 0);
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
    this.state = createSandbox(HERO, { content: LAB_CONTENT });
    this.obs = observe(this.state, 0);
    this.prev = null;
    this.renderer.reset();
    this.h3d.reset();
    this.steerSent = { dx: 0, dy: 0 };
    this.queue = [{ type: 'steer', unitIds: [this.heroId()], dx: 0, dy: 0 }];
    this.cam.zoom = this.touch ? 30 : 40;
    this.setEl(this.el);
  }

  private setEl(el: number): void {
    this.el = el;
    this.cam.tilt = el >= 89.9 ? 1 : Math.sin((el * Math.PI) / 180);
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
    if (h) {
      const p = this.prev?.units.find((u) => u.id === h.id);
      const hx = p ? p.x + (h.x - p.x) * alpha : h.x;
      const hy = p ? p.y + (h.y - p.y) * alpha : h.y;
      let tx = hx, ty = hy;
      if (this.mode === 'arpg' && this.mouse.in && !this.touch) {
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
      if (!r.ok && cmds[i]!.command.type === 'useSkill') this.toast(SKILL_NO[r.reason] ?? '現在不能用這個技能');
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
      this.held.add(k);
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
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    // Phone skill buttons: press, drag to aim, let go to use; a tap uses it straight ahead.
    const hud = this.root.querySelector('#hlHud') as HTMLElement;
    hud.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest('[data-slot]') as HTMLElement | null;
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
    });
    window.addEventListener('pointerup', (e) => {
      if (this.armed?.touch?.id !== e.pointerId) return;
      this.cast(this.armed.slot);
      this.armed = null;
    });
    window.addEventListener('pointercancel', (e) => { if (this.armed?.touch?.id === e.pointerId) this.armed = null; });
  }

  /** Direct control: walk where WASD (or the stick) points; tell the game only when it changes. */
  private updateSteer(): void {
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

  // ---------- drawing ----------
  private resize(): void {
    this.renderer.resize();
  }

  /** On the ground (squashed like the field in the tilted view). */
  private ground(fn: (ctx: CanvasRenderingContext2D) => void): void {
    const ctx = this.renderer.ctx;
    const dpr = window.devicePixelRatio || 1;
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
    const aim = this.aimPoint() ?? (h && this.stick && (this.steerSent.dx || this.steerSent.dy) ? { x: h.x + this.steerSent.dx * 3, y: h.y + this.steerSent.dy * 3 } : null);
    const lerp = (u: ObsUnit) => {
      const p = this.prev?.units.find((v) => v.id === u.id);
      return p ? { x: p.x + (u.x - p.x) * alpha, y: p.y + (u.y - p.y) * alpha } : { x: u.x, y: u.y };
    };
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
      const s = this.cam.toScreen(p.x, p.y);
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
      const s = this.cam.toScreen(p.tx + p.w / 2, p.ty + p.h / 2);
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
      const s = this.cam.toScreen(f.x, f.y);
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
      const keys = this.touch ? ['', '', '', ''] : this.mode === 'arpg' ? ['左鍵 1', '右鍵 2', '3', '4'] : ['Q', 'W', 'E', 'R'];
      hud.innerHTML = `
        <div class="hl-hero">
          <div class="hl-name"><span data-h="name"></span> <span data-h="lv"></span> <span class="hl-st" data-h="st"></span></div>
          <div class="hl-bar"><i data-h="hp"></i><b data-h="hpt"></b></div>
          <div class="hl-xp"><i data-h="xp"></i></div>
        </div>
        <div class="hl-skills">${H.skills.map((s, i) => `
          <button class="hl-skill" data-slot="${i}" title="${esc(C.skills[s.id]?.name ?? '')}">
            <span class="hl-k">${keys[i]}</span><span class="hl-n">${esc(C.skills[s.id]?.name ?? s.id)}</span>
            <span class="hl-cd"></span><span class="hl-cdn"></span>
          </button>`).join('')}</div>`;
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
      b.classList.toggle('on', this.armed?.slot === i);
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
    el.innerHTML = `<h3>英雄測試區</h3>
      <p>試試看操作一個英雄的手感。地上有石堆、掩體和木箱：會擋路，也會擋住步槍和散彈，打久了會壞；手榴彈可以丟過牆。</p>
      <p><b>現在的操作：${this.mode === 'arpg' ? '直接操控' : '點地移動'}</b>（上方可以切換）</p>
      <ul>${this.mode === 'arpg' ? arpg : moba}</ul>
      <p class="dim">技能：精準步槍（打到第一個擋路的東西）、散彈槍（前方扇形、會擊退和緩速）、手榴彈（拋過障礙、延遲爆炸）、震盪衝擊（短暫蓄力，把前方敵人推遠並暈眩）。</p>
      <p><button data-hl="help">開始</button></p>`;
  }

  private onClick(e: Event): void {
    const b = (e.target as HTMLElement).closest('[data-hl]') as HTMLElement | null;
    if (!b) return;
    const [k, v] = (b.dataset.hl ?? '').split(':');
    switch (k) {
      case 'close': this.close(); return;
      case 'help': this.helpOpen = !this.helpOpen; this.renderHelp(); return;
      case 'mode':
        this.mode = v as Mode;
        this.armed = null;
        this.stick = null;
        this.steerSent = { dx: NaN, dy: NaN };
        if (this.mode === 'moba') this.queue.push({ type: 'stop', unitIds: [this.heroId()] });
        this.renderTop();
        this.renderHelp();
        this.toast(this.mode === 'arpg' ? '直接操控：WASD 走路、滑鼠瞄準' : '點地移動：右鍵走路或攻擊、QWER 放技能');
        return;
      case 'waves':
        this.settings.wavesEvery = Number(v);
        this.renderTop();
        return;
      case 'wave':
        sendWave(this.state);
        return;
      case 'el':
        this.setEl(Number(v));
        this.renderTop();
        return;
      case 'reset':
        resetTargets(this.state);
        resetProps(this.state);
        this.obs = observe(this.state, 0);
        return;
      case 'level': {
        const h = this.state.players[0]!.hero;
        const lv = this.state.content.heroRules.levels;
        if (h && h.level < lv.length) {
          h.level++;
          h.xp = Math.max(h.xp, lv[h.level - 1]!);
          this.obs = observe(this.state, 0);
        } else this.toast('已經是最高等級了');
        return;
      }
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

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
