// Hero versus (v0.60): the player drives only the hero in a normal battle, the way a squad
// mission is played (walk with W A S D or a thumb stick, roll, aim skills), while a commander
// (src/bots/commander.ts) runs the base and the army. This file is the hand on the hero: keys,
// mouse, touch, the camera following it, and the few buttons the mode needs. It sends the same
// commands as anything else (steer, roll, useSkill, capture); the one thing that is not a
// command is the mark ("the army comes here"), which the commander reads like a shouted order.
import { TICK_RATE, type HeroId, type ObsUnit } from '../sim/index';
import { MARK_SECONDS } from '../bots/commander';
import { canvas } from './dom';
import { esc } from './html';
import type { App } from './main';

/** Steering is sent as one of this many ways (a thumb wobbles: no command per wobble). */
const WAYS = 16;
/** A thumb must move this far from where it landed before the hero walks (px), and is full speed's reach. */
const STICK_DEAD = 12;
const STICK_REACH = 56;
/** The left part of the screen is the stick. */
const STICK_SIDE = 0.45;
/** The hero pick is sent again this long after an unanswered one (ms). */
const PICK_AGAIN_MS = 1500;

const KEY_WAY: Record<string, [number, number]> = {
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0],
};

export class HeroDrive {
  private held = new Set<string>();
  private sent = { dx: 0, dy: 0 };
  private stick: { id: number; ox: number; oy: number; dx: number; dy: number } | null = null;
  private stickEl: HTMLElement | null = null;
  private pickAskedAt = -Infinity;

  constructor(private app: App, readonly heroId: HeroId) {}

  /** Our hero's unit (null while it is dead or not picked yet). */
  hero(): ObsUnit | null {
    const id = this.app.obs.hero?.unitId;
    return id === null || id === undefined ? null : (this.app.obs.units.find((u) => u.id === id) ?? null);
  }

  /** Once a frame: pick the hero, keep it selected and in the middle of the view, and steer it. */
  frame(): void {
    const { app } = this;
    // In a room (hero versus with Claude) the view on screen is the title screen's until the room's first one arrives.
    if (app.remote && (!app.remote.started || app.obs !== app.remote.obs)) return;
    // The pick is asked again while the game still offers it (a room that had not started yet, a restart).
    if (app.obs.heroPick && performance.now() - this.pickAskedAt > PICK_AGAIN_MS) {
      this.pickAskedAt = performance.now();
      app.send({ type: 'pickHero', hero: this.heroId });
    }
    const me = this.hero();
    if (!me) {
      this.sent = { dx: 0, dy: 0 };
      return;
    }
    if (!(app.selection.size === 1 && app.selection.has(me.id))) app.selection = new Set([me.id]);
    // Between two steps the hero is drawn part of the way: the view goes with it.
    const before = app.paused ? undefined : app.prev?.units.find((u) => u.id === me.id);
    const k = before ? Math.min(1, app.acc / (1000 / TICK_RATE)) : 1;
    app.camera.centerOn((before?.x ?? me.x) + (me.x - (before?.x ?? me.x)) * k, (before?.y ?? me.y) + (me.y - (before?.y ?? me.y)) * k);
    const way = this.way();
    const steering = me.order?.type === 'steer';
    const changed = way.dx !== this.sent.dx || way.dy !== this.sent.dy;
    // Walking: say so when the way changes, or when something else took the hero's order (it
    // was taking a point, it came back to life). Standing: said once, so an order such as
    // "take this point" given since is left alone.
    if ((way.dx !== 0 || way.dy !== 0) ? changed || !steering : changed) {
      this.sent = way;
      app.send({ type: 'steer', unitIds: [me.id], dx: way.dx, dy: way.dy });
    }
  }

  /** Where the keys or the thumb point, as one of WAYS directions (0,0: stand). */
  private way(): { dx: number; dy: number } {
    let x = 0, y = 0;
    if (this.stick) {
      const l = Math.hypot(this.stick.dx, this.stick.dy);
      if (l >= STICK_DEAD) { x = this.stick.dx / l; y = this.stick.dy / l; }
    } else {
      for (const k of this.held) { const w = KEY_WAY[k]; if (w) { x += w[0]; y += w[1]; } }
    }
    if (x === 0 && y === 0) return { dx: 0, dy: 0 };
    const step = (Math.PI * 2) / WAYS;
    const a = Math.round(Math.atan2(y, x) / step) * step;
    return { dx: Math.round(Math.cos(a) * 1000) / 1000, dy: Math.round(Math.sin(a) * 1000) / 1000 };
  }

  /** A key went down. True: it was the hero's (the battle's own keys do not get it). */
  onKey(e: KeyboardEvent): boolean {
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (KEY_WAY[k]) { this.held.add(k); e.preventDefault(); return true; }
    if (e.repeat) return k.length === 1 || k === 'escape';
    switch (k) {
      case ' ': e.preventDefault(); this.roll(); return true;
      case 'e': case '1': this.cast(0); return true;
      case 'r': case '2': this.cast(1); return true;
      case 'c': this.capture(); return true;
      case 'g': this.gatherHere(); return true;
      case 'escape': this.app.openGameMenu(); return true;
      case 'p': case 'h': case '?': case 'v': return false;
    }
    // Every other letter is an order for an army the player does not command here.
    return k.length === 1;
  }

  onKeyUp(e: KeyboardEvent): void {
    this.held.delete(e.key.toLowerCase());
  }

  /** The page lost the keyboard: nothing is held any more. */
  letGo(): void {
    this.held.clear();
    this.endStick();
  }

  /** A mouse button on the battlefield. Always the hero's: nothing is boxed or ordered by clicking. */
  onMouseDown(e: MouseEvent): boolean {
    if (e.button === 2) {
      const r = canvas.getBoundingClientRect();
      const w = this.app.camera.toWorld(e.clientX - r.left, e.clientY - r.top);
      this.gatherAt(w.x, w.y);
    }
    return true;
  }

  /** Fingers on the battlefield: the left part is the stick. True: handled. */
  onTouch(e: TouchEvent, phase: 'start' | 'move' | 'end'): boolean {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (phase === 'start' && !this.stick && t.clientX < window.innerWidth * STICK_SIDE) {
        this.stick = { id: t.identifier, ox: t.clientX, oy: t.clientY, dx: 0, dy: 0 };
        this.drawStick();
      } else if (this.stick && t.identifier === this.stick.id) {
        if (phase === 'end') this.endStick();
        else {
          this.stick.dx = t.clientX - this.stick.ox;
          this.stick.dy = t.clientY - this.stick.oy;
          this.drawStick();
        }
      }
    }
    return true;
  }

  private drawStick(): void {
    const s = this.stick;
    if (!s) return;
    if (!this.stickEl) {
      this.stickEl = document.createElement('div');
      this.stickEl.className = 'hv-stick';
      this.stickEl.innerHTML = '<i></i>';
      document.body.appendChild(this.stickEl);
    }
    const l = Math.hypot(s.dx, s.dy);
    const f = l > STICK_REACH ? STICK_REACH / l : 1;
    this.stickEl.style.left = `${s.ox}px`;
    this.stickEl.style.top = `${s.oy}px`;
    (this.stickEl.firstElementChild as HTMLElement).style.transform = `translate(${s.dx * f}px, ${s.dy * f}px)`;
    this.stickEl.hidden = false;
  }

  private endStick(): void {
    this.stick = null;
    if (this.stickEl) this.stickEl.hidden = true;
  }

  /** Leaving the mode: nothing of it stays on the page. */
  dispose(): void {
    this.stickEl?.remove();
    this.stickEl = null;
  }

  roll(): void {
    const h = this.app.obs.hero;
    if (!h || h.unitId === null) return;
    if (h.rollIn > 0) return this.app.toast(`翻滾還要 ${Math.ceil(h.rollIn / TICK_RATE)} 秒`);
    const w = this.way();
    this.app.send({ type: 'roll', dx: w.dx, dy: w.dy });
  }

  /** Where the player points: the mouse on the battlefield (a phone has none). */
  private aim(): { x: number; y: number } | null {
    const m = this.app.mouse;
    return this.app.touch || !m.inside ? null : this.app.camera.toWorld(m.x, m.y);
  }

  /**
   * A skill, cast at once (no second click): on yourself, at the enemy nearest where you point
   * (on a phone: nearest the hero), or at the point itself, pulled in to the skill's reach.
   */
  cast(slot: number): void {
    const { app } = this;
    const h = app.obs.hero;
    const sk = h?.skills[slot];
    const me = this.hero();
    if (!h || !sk || !me || sk.target === 'self' || !sk.unlocked || sk.readyIn > 0) return app.castSkill(slot);
    const aim = this.aim();
    const from = aim ?? me;
    const d2 = (a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);
    const foes = app.obs.units.filter((u) => !app.obs.allies.includes(u.owner) && d2(u, me) <= sk.range * sk.range);
    const foe = foes.sort((a, b) => d2(a, from) - d2(b, from) || a.id - b.id)[0];
    if (sk.target === 'unit') {
      if (!foe) return app.toast(`${sk.name}：射程內沒有敵人`);
      return app.send({ type: 'useSkill', slot, targetId: foe.id });
    }
    let at: { x: number; y: number } | null = aim ?? foe ?? null;
    if (!at) return app.toast(`${sk.name}：射程內沒有敵人`);
    const l = Math.sqrt(d2(at, me));
    if (l > sk.range) at = { x: me.x + ((at.x - me.x) / l) * sk.range, y: me.y + ((at.y - me.y) / l) * sk.range };
    app.send({ type: 'useSkill', slot, x: at.x, y: at.y });
  }

  /** The point the hero stands on that it could take (not ours, no enemy buildings on it). */
  private pointHere(): { id: number } | null {
    const me = this.hero();
    if (!me) return null;
    const r = this.app.obs.content.capture.radius;
    return this.app.obs.points.find((p) => p.owner !== this.app.pid && !(p.fortified && p.owner !== null) && (p.x - me.x) * (p.x - me.x) + (p.y - me.y) * (p.y - me.y) <= r * r) ?? null;
  }

  capture(): void {
    const me = this.hero();
    const p = this.pointHere();
    if (!me) return;
    if (!p) return this.app.toast('走進一個還不是我方的據點圈，才能佔領');
    this.app.send({ type: 'capture', unitIds: [me.id], pointId: p.id });
    this.app.toast('佔領中：站著別動，走開就中斷。佔下後副官會來蓋採集點');
  }

  private commander() {
    return this.app.heroAide();
  }

  /** "by" whoever runs the player's base and army, as the hints say it. */
  private byAide(): string {
    return this.commander()?.claude ? '由 Claude 副官' : '由電腦副官';
  }

  gatherHere(): void {
    const me = this.hero();
    if (me) this.gatherAt(me.x, me.y);
  }

  gatherAt(x: number, y: number): void {
    const c = this.commander();
    if (!c) return;
    c.gather(x, y, this.app.obs.tick);
    this.app.toast(c.claude ? '已告訴 Claude 副官：部隊往那裡集合（它下一次調整戰略時照做）' : `已通知副官：部隊往那裡集合（${MARK_SECONDS} 秒後回到他自己的判斷）`, 3200);
  }

  release(): void {
    this.commander()?.release();
    this.app.toast('副官回到自己的判斷');
  }

  /**
   * A button of the mode's own (data-action hv…), or a skill button: here a skill is cast at
   * once (the battle's way, "press, then click a target", has no click to give it: clicks on
   * the field are the hero's). True: it was one of these.
   */
  action(el: HTMLElement): boolean {
    const a = el.dataset.action;
    if (a === 'skill') this.cast(Number(el.dataset.v));
    else if (a === 'hvRoll') this.roll();
    else if (a === 'hvCapture') this.capture();
    else if (a === 'hvGather') this.gatherHere();
    else if (a === 'hvRelease') this.release();
    else return false;
    return true;
  }

  /** The command card in this mode: the hero's own buttons, then roll, take the point, call the army. */
  buttonsHtml(heroButtons: string[]): string {
    const { app } = this;
    const h = app.obs.hero;
    // Skills keep their place: a talent on offer goes after everything else, not before them.
    const talents = heroButtons.filter((b) => b.includes('data-action="talent"'));
    const out = heroButtons.filter((b) => !talents.includes(b)).map((b) => (app.touch ? b.replace(/ <small>\([A-Z]\)<\/small>/, '') : b));
    const key = (k: string) => (app.touch ? '' : ` <small>(${k})</small>`);
    if (h && h.unitId !== null) {
      const cd = h.rollIn > 0 ? `${Math.ceil(h.rollIn / TICK_RATE)} 秒` : '可用';
      out.push(`<button data-action="hvRoll" class="hero" ${h.rollIn > 0 ? 'disabled' : ''} title="往走的方向翻滾，翻滾中不會受傷">翻滾${key('空白鍵')}<br><small>${cd}</small></button>`);
      out.push(`<button data-action="hvCapture" class="${this.pointHere() ? 'on' : 'hv-off'}" title="站在還不是我方的據點圈裡才能按">佔領據點${key('C')}</button>`);
    }
    const left = this.commander()?.markLeft(app.obs.tick) ?? 0;
    out.push(`<button data-action="hvGather" title="通知副官把部隊帶到英雄這裡；在戰場上按右鍵可以指定別的地點">部隊來我這裡${key('G')}${left ? `<br><small>集合中，還有 ${left} 秒</small>` : ''}</button>`);
    if (left) out.push('<button data-action="hvRelease">取消集合<br><small>讓副官自己判斷</small></button>');
    out.push(...talents);
    out.push(`<span class="hv-note">${esc(this.note())}</span>`);
    return out.join('');
  }

  private note(): string {
    const h = this.app.obs.hero;
    if (!h) return '正在選英雄…';
    const by = this.byAide();
    if (h.unitId === null) return `英雄倒下了，${Math.ceil((h.respawnIn ?? 0) / TICK_RATE)} 秒後在主堡回來。基地和部隊${by}照常運作`;
    const talk = this.commander()?.claude ? (this.app.touch ? '；要它做什麼，在 Claude 面板打字告訴它' : '；要它做什麼，按住 V 說，或在右邊面板打字') : '';
    return (this.app.touch ? `左半邊螢幕拖曳走路；基地和部隊${by}負責` : `W A S D 走路、E R 技能（朝滑鼠）、右鍵指定部隊集合點；基地和部隊${by}負責`) + talk;
  }
}
