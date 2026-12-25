// The HUD around the battlefield: the top bar (resources, sides, controls), the info box and the
// command buttons. Everything shown comes from the player's observation (app.obs), never raw state.
import { buildingDef, heroDef, skillDef, TICK_RATE, unitDef, type UnitType } from '../sim/index';
import { buildMenu, economyHint, eggProgress, larvaeStat, PRODUCE_KEYS, roomFor, unitBlurb } from './faction-ui';
import type { App } from './main';
import { commands, controlsEl, debugBanner, info, moreCue, rbSlider, replayBar, sideBanner, sidesEl, statsEl } from './dom';
import { esc } from './html';
import { isFullscreen } from './screen';
import { pageAiStatus, seatStatus, type SideStatus } from './status';
import { fmtTime, orderText, SKILL_TEXT, STANCE_TEXT, TALENT_TEXT } from './text';
import { PLAYER_NAMES, playerColor } from './view';

/** Builds and refreshes the HUD for one App; remembers what is on screen so it only touches the page when something changed. */
export class Hud {
  constructor(private readonly app: App) {}

  hudParts = { stats: '', controls: '', info: '', commands: '' };
  private sidesShown = '';

  /**
   * Re-render a HUD block only when its structure changes. Progress-bar widths
   * are patched in place so buttons are not replaced every tick (keeps hover/click stable).
   */
  patch(el: HTMLElement, part: keyof Hud['hudParts'], html: string): void {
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

  /** Refresh the top bar, the info box, the command buttons and the replay bar from the latest observation. */
  updateHud(): void {
    const o = this.app.obs;
    // Watching AIs: no "your" resources; time and who holds how many points.
    const watching = !!this.app.remote?.spectator;
    const stats = watching
      ? `<span class="stat">觀戰</span><span class="stat">時間 <b>${fmtTime(o.tick)}</b></span>
      <span class="stat" title="各方占領的據點">據點 ${[0, 1].map((i) => `<span style="color:${playerColor(i)}">${PLAYER_NAMES[i]} <b>${o.points.filter((p) => p.owner === i).length}</b></span>`).join('・')}</span>`
      : `
      <span class="stat" style="color:${playerColor(this.app.pid)}">● ${PLAYER_NAMES[this.app.pid]}</span>
      <span class="stat">資源 <b>${Math.floor(o.resources)}</b> <span class="dim">(+${o.incomePerSec}/秒)</span></span>
      <span class="stat">人口 <b>${o.pop.used}</b>${o.pop.queued ? `<span class="dim">+${o.pop.queued}</span>` : ''}/${o.pop.cap}</span>
      ${larvaeStat(o)}
      <span class="stat">時間 <b>${fmtTime(o.tick)}</b></span>
      ${o.hero ? `<span class="stat hero-stat" title="F 選取英雄">英雄 <b>${esc(unitDef(this.app.obs, o.hero.id).name)} ${o.hero.level} 級</b> <span class="dim">${o.hero.nextXp === null ? '滿級' : `${Math.floor(o.hero.xp)}/${o.hero.nextXp}`}${o.hero.unitId === null ? `・復活 ${Math.ceil((o.hero.respawnIn ?? 0) / TICK_RATE)} 秒` : ''}${o.hero.talentChoice ? '・<b>可選天賦</b>' : ''}</span></span>` : ''}
      <span class="stat" title="有收入的據點（已蓋好採集點）／總數">據點 <b>${o.points.filter((p) => p.owner === this.app.pid && p.paying).length}</b>/${o.points.length}${((n) => (n ? ` <span class="dim">（另有 ${n} 個還沒蓋採集點）</span>` : ''))(o.points.filter((p) => p.owner === this.app.pid && !p.paying).length)}</span>`;
    // In a match the top bar keeps what the battle needs; the rest is behind 選單 (F10).
    const controls = `
      ${this.app.pvp || this.app.lost ? '' : `<button data-action="pause" class="${this.app.paused ? 'on' : ''}" title="${this.app.aiPaused ? '等 Claude 恢復，或按畫面下方的「改由電腦接手」' : 'P'}"${this.app.aiPaused ? ' disabled' : ''}>${this.app.paused ? '▶ 繼續' : '⏸ 暫停'}</button>
      <span class="speeds">${[1, 2, 4].map((s) => `<button data-action="speed" data-v="${s}" class="${this.app.speed === s ? 'on' : ''}">${s}×</button>`).join('')}</span>`}

      ${this.app.llm && !this.app.llm.heroVs?.aideBot ? '' : `<button data-action="notes" class="${this.app.showNotes ? 'on' : ''}" title="電腦（或分隊）下令的理由與判斷">思考紀錄</button>`}
      ${this.app.llm && this.app.remote?.spectator ? `<button data-action="reveal" title="切換全圖／藍軍視野">${this.app.remote.reveal ? '只看藍軍視野' : '看全圖'}</button>` : ''}
      <button data-action="fullscreen" title="放大戰場">${isFullscreen() ? '結束全螢幕' : '全螢幕'}</button>
      <button data-action="gameMenu" class="menu-btn" title="F10，或沒有選取東西時按 Esc">選單</button>`;
    if (stats !== this.hudParts.stats) {
      this.hudParts.stats = stats;
      statsEl.innerHTML = stats;
    }
    this.patch(controlsEl, 'controls', controls);
    if (this.app.lost && sideBanner.innerHTML) sideBanner.innerHTML = '';
    const sides = this.app.lost ? '<span class="dim">這一局已經停止</span>' : this.sidesHtml() || (this.app.remote ? this.app.onlineRooms.onlineLabel() : this.app.spectate ? '<span class="dim">觀戰中</span>' : '');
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
    this.app.updateNotesPanel();
    if (this.app.pendingReveal && this.app.remote?.welcomeSeen()) {
      this.app.pendingReveal = false;
      if (!this.app.remote.reveal) this.app.remote.control('reveal');
    }
    const watchingAis = !!this.app.llm && !!this.app.remote?.spectator;
    debugBanner.textContent = (this.app.remote ? this.app.remote.reveal : this.app.revealAll) ? (watchingAis ? '觀戰：顯示全圖' : '全圖：看得到整張地圖（練習用，對手的位置也會顯示）') : '';
    replayBar.classList.toggle('show', !!this.app.playback);
    if (this.app.playback) {
      const end = this.app.playback.file.tick;
      (replayBar.querySelector('#rbPlay') as HTMLElement).textContent = this.app.paused ? '▶ 播放' : '⏸ 暫停';
      replayBar.querySelectorAll<HTMLElement>('[data-action="speed"]').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === this.app.speed));
      if (!this.app.seeking) rbSlider.value = String(this.app.state.tick);
      (replayBar.querySelector('#rbTime') as HTMLElement).textContent =
        `${fmtTime(this.app.seeking ? Number(rbSlider.value) : this.app.state.tick)} / ${fmtTime(end)}`;
    }
  }

  /** The info box: what is selected, or how to play when nothing is. */
  infoHtml(): string {
    const o = this.app.obs;
    const b = this.app.selectedBuilding();
    if (b) {
      const def = buildingDef(this.app.obs, b.type);
      const own = b.owner === this.app.pid;
      let h = `<h4 style="color:${playerColor(b.owner)}">${esc(def.name)}${own ? '' : `（${PLAYER_NAMES[b.owner]}）`}</h4>`;
      h += `<div class="row">耐久 ${Math.ceil(b.hp ?? 0)} / ${def.hp}</div>`;
      if (b.complete === false) h += `<div class="row">建造中 ${Math.floor((b.buildProgress ?? 0) * 100)}%<span class="bar"><i data-bar style="width:${(b.buildProgress ?? 0) * 100}%"></i></span></div>`;
      if (own && b.queue) {
        if (b.queue.length) {
          h += `<div class="row queue">${def.hatch ? '同時孵化中' : '排隊生產'}：${b.queue.map((t) => `<span>${esc(unitDef(this.app.obs, t).name)}</span>`).join('')}
            <span class="bar"><i data-bar style="width:${(b.produceProgress ?? 0) * 100}%"></i></span></div>`;
        } else if (b.complete) h += `<div class="row dim">${def.hatch ? '目前沒有在孵化。' : '目前沒有排隊生產。'}右鍵點地面可以設定新兵集合的地方。</div>`;
      }
      return h;
    }
    const units = o.units.filter((u) => this.app.selection.has(u.id));
    if (units.length === 1) {
      const u = units[0]!;
      const def = unitDef(this.app.obs, u.type);
      return `<h4 style="color:${playerColor(u.owner)}">${esc(def.name)}${u.owner === this.app.pid ? '' : `（${PLAYER_NAMES[u.owner]}）`}</h4>
        ${u.heroLevel ? `<div class="row">英雄 ${u.heroLevel} 級</div>` : ''}
        <div class="row">生命 ${Math.ceil(u.hp)} / ${Math.ceil(u.maxHp)}　狀態 ${u.owner === this.app.pid ? orderText(u.order, !!u.targetId) : '—'}${u.owner === this.app.pid ? `　姿態 ${esc(STANCE_TEXT[u.stance ?? 'defensive']!.name)}` : ''}${u.detachment ? `　分隊 ${esc(this.app.obs.detachments.find((d) => d.id === u.detachment)?.name ?? '?')}` : ''}</div>
        <div class="row dim">傷害 ${def.damage}／${(def.cooldown / TICK_RATE).toFixed(1)} 秒　射程 ${def.range}　視野 ${def.sight}　速度 ${def.speed}</div>
        ${u.heroLevel ? '' : `<div class="row dim">${esc(unitBlurb(this.app.obs, u.type))}</div>`}`;
    }
    if (units.length > 1) {
      const counts = new Map<UnitType, number>();
      for (const u of units) counts.set(u.type, (counts.get(u.type) ?? 0) + 1);
      return `<h4>已選取 ${units.length} 個單位</h4>${[...counts].map(([t, n]) => `<span class="chip">${esc(unitDef(this.app.obs, t).name)} × ${n}</span>`).join('')}`;
    }
    const dets = this.app.visibleDetachments();
    const detHtml = dets.length
      ? `<div class="row" style="margin-top:4px">分隊${this.app.revealAll ? '（除錯：含敵方）' : ''}：${dets
          .map((d) => `<span class="chip" style="border-color:${playerColor(d.owner)}" title="${esc(d.mission)}">${esc(d.name)}・${d.unitIds.length} 單位・預算 ${d.share}%</span>`)
          .join('')}</div>`
      : '';
    if (this.app.remote?.spectator)
      return `${detHtml}<div class="dim">觀戰中：雙方都由 AI 指揮。點一個單位或建築可以看它的狀態；右邊的面板是雙方 AI 的想法，可以對任一方喊話。${this.app.remote.reveal ? '' : '頂部「看全圖」可以同時看雙方。'}</div>`;
    if (this.app.watchingHere)
      return `${detHtml}<div class="dim">觀戰中：雙方都由電腦指揮。${this.app.touch ? '點一下' : '左鍵點'}單位或建築可以看它的狀態。${this.app.artOn ? '上方「測試」列可以換角色模型、風格和視角。' : ''}${this.app.touch ? '「選單」裡可以改成自己操控。' : '按 H 看觀戰說明，F10 選單裡可以改成自己操控。'}</div>
      <div class="dim" style="margin-top:6px">地圖編號 ${this.app.seed}</div>`;
    const how = this.app.touch
      ? '點一下選取；選了部隊後點地面移動、點敵人攻擊、點據點佔領。單指拖曳移動畫面，雙指縮放，按住再拖曳框選。'
      : '左鍵選取單位或建築。';
    return `${detHtml}<div class="dim">${how}${economyHint(this.app.obs, this.app.touch)}己方據點範圍內，離開戰鬥的單位會慢慢回血；摧毀敵方主堡獲勝。${this.app.touch ? '「選單」裡有完整操作說明。' : '按 H 看完整操作說明。'}</div>
      <div class="dim" style="margin-top:6px">你是${PLAYER_NAMES[this.app.pid]}　地圖編號 ${this.app.seed}</div>`;
  }

  /** Hero pick, talent choice and skill buttons (shown whatever is selected). */
  heroButtons(): string[] {
    const o = this.app.obs;
    const out: string[] = [];
    if (this.app.playback || this.app.spectate) return out;
    if (o.heroPick) {
      const left = Math.max(0, Math.ceil((o.heroPick.until - o.tick) / TICK_RATE));
      for (const id of o.heroPick.options) {
        const skills = esc(heroDef(this.app.obs, id).skills.map((s) => skillDef(this.app.obs, s).name).join('、'));
        out.push(`<button data-action="pickHero" data-t="${esc(id)}" class="hero">選英雄：${esc(unitDef(this.app.obs, id).name)}<br><small>${skills}・${left} 秒內</small></button>`);
      }
      return out;
    }
    const h = o.hero;
    if (!h) return out;
    if (h.talentChoice)
      h.talentChoice.forEach((t, i) => {
        const d = this.app.obs.content.talents[t]!;
        out.push(`<button data-action="talent" data-v="${i}" class="hero" title="${esc(d.text)}">天賦：${esc(d.name)}<br><small>${esc(TALENT_TEXT[t] ?? d.text)}</small></button>`);
      });
    h.skills.forEach((s, i) => {
      const key = i === 0 ? 'E' : 'R';
      const state = h.unitId === null ? `復活 ${Math.ceil((h.respawnIn ?? 0) / TICK_RATE)} 秒` : !s.unlocked ? `${skillDef(this.app.obs, s.id).unlock} 級解鎖` : s.readyIn > 0 ? `冷卻 ${Math.ceil(s.readyIn / TICK_RATE)} 秒` : '可用';
      const able = h.unitId !== null && s.unlocked && s.readyIn === 0;
      out.push(`<button data-action="skill" data-v="${i}" class="hero ${this.app.mode.kind === 'skill' && this.app.mode.slot === i ? 'on' : ''}" title="${esc(SKILL_TEXT[s.id] ?? '')}" ${able ? '' : 'disabled'}>${esc(s.name)} <small>(${key})</small><br><small>${state}</small></button>`);
    });
    return out;
  }

  /** The command buttons for the current selection (production, hero, orders, stances, buildings). */
  commandsHtml(): string {
    // Watching (online, or the computer playing both sides here): no orders, so no order buttons.
    if (this.app.remote?.spectator || this.app.lost || this.app.watchingHere) return '';
    const o = this.app.obs;
    if (this.app.heroDrive && !this.app.playback) return this.app.heroDrive.buttonsHtml(this.heroButtons());
    const b = this.app.selectedBuilding();
    const parts: string[] = [];
    if (b && b.owner === this.app.pid && b.complete) {
      buildingDef(this.app.obs, b.type).produces.forEach((t, i) => {
        const def = unitDef(this.app.obs, t);
        const hatches = !!buildingDef(this.app.obs, b.type).hatch;
        const can = roomFor(o, b, t) > 0;
        const key = PRODUCE_KEYS[i];
        const queued = (b.queue ?? []).filter((q) => q === t).length;
        const egg = hatches ? eggProgress(b, t) : null;
        const making = hatches ? egg !== null : b.queue?.[0] === t;
        parts.push(`<button data-action="produce" data-b="${b.id}" data-t="${esc(t)}" class="produce${queued ? ' queued' : ''}" ${can ? '' : 'disabled'} title="${esc(unitBlurb(this.app.obs, t))}。${hatches ? `用 ${Math.max(1, def.pop)} 隻幼體，所有的卵同時孵化。` : ''}Shift＋點擊（或 Shift＋${key ?? ''}）一次${hatches ? '孵到幼體用完' : '排滿'}">
          ${queued ? `<span class="qn">×${queued}</span>` : ''}${esc(def.name)}${key ? ` <small>(${key})</small>` : ''}<br><small>${def.cost} 資源・${def.buildTime / TICK_RATE} 秒・${def.pop} 人口${hatches ? `・${Math.max(1, def.pop)} 幼體` : ''}</small>
          ${making ? `<span class="qbar"><i style="width:${Math.round((egg ?? b.produceProgress ?? 0) * 100)}%"></i></span>` : ''}</button>`);
      });
      if (b.queue?.length) parts.push(`<button data-action="cancel" data-b="${b.id}">取消最後一個<br><small>退還資源</small></button>`);
      // Out of larvae: the buttons are greyed, and a greyed button cannot say why when pressed.
      if (buildingDef(this.app.obs, b.type).hatch && o.larvae && o.larvae.have < 1) parts.push('<span class="hv-note">幼體用完了：等一下就會長出來；多佔有收入的據點，長得更快、上限更高。</span>');
    }
    parts.push(...this.heroButtons());
    const sel = this.app.selectedUnits();
    if (this.app.touch && !this.app.spectate && !this.app.remote?.spectator && !this.app.playback) {
      parts.push(`<button data-action="selectArmy" title="選取所有部隊">全選部隊</button>`);
      if (this.app.selection.size) parts.push(`<button data-action="deselect">取消選取</button>`);
      if (this.app.mode.kind !== 'normal') parts.push(`<button data-action="cancelMode" class="on">取消（${this.app.mode.kind === 'build' ? '建造' : '指定目標'}）</button>`);
    }
    if (sel.length) {
      parts.push(`<button data-action="attackMove" class="${this.app.mode.kind === 'attackMove' ? 'on' : ''}">攻擊移動 <small>(A)</small></button>`);
      parts.push(`<button data-action="guard" class="${this.app.mode.kind === 'guard' ? 'on' : ''}" title="點一個地點或據點：守在那裡，敵人靠近才打、不追遠，打完走回來；血少時退回據點回血再回來">駐守 <small>(G)</small></button>`);
      parts.push(`<button data-action="stop">停止 <small>(S)</small></button>`);
      if (this.app.canDelegate()) {
        parts.push(`<button data-action="delegate" title="把選取的單位交給一個 AI 分隊（LLM 或腳本 bot），寫準則讓它照著打；遊戲不暫停">委派給 AI…</button>`);
        for (const d of this.app.coop?.delegates ?? [])
          if (sel.some((u) => u.detachment !== d.detId)) parts.push(`<button data-action="assignDet" data-v="${d.detId}" title="把選取的單位加進這個分隊">加入「${esc(d.name)}」</button>`);
        if (sel.some((u) => u.detachment)) parts.push(`<button data-action="assignDet" data-v="" title="選取的單位離開分隊，回到你手上">移出分隊</button>`);
      }
      const cur = new Set(sel.map((u) => u.stance ?? 'defensive'));
      for (const [k, v] of Object.entries(STANCE_TEXT))
        parts.push(`<button data-action="stance" data-v="${k}" title="${esc(v.tip)}" class="${cur.size === 1 && cur.has(k as never) ? 'on' : ''}">姿態：${esc(v.name)}</button>`);
    }
    const ownsPoint = o.points.some((p) => p.owner === this.app.pid);
    for (const { type: t, key, tip } of buildMenu(o)) {
      const d = buildingDef(this.app.obs, t);
      const able = o.resources >= d.cost && (!d.collector || ownsPoint);
      parts.push(`<button data-action="build" data-t="${esc(t)}" title="${esc(tip)}" class="${this.app.mode.kind === 'build' && this.app.mode.type === t ? 'on' : ''}" ${able ? '' : 'disabled'}>
        ${esc(d.name)}${key ? ` <small>(${key})</small>` : ''}<br><small>${d.cost} 資源・${d.buildTime / TICK_RATE} 秒</small></button>`);
    }
    return parts.join('');
  }

  /** Each side's controller and state, when an AI or another player is involved (null otherwise). */
  sideStatuses(): SideStatus[] | null {
    const l = this.app.llm;
    if (l?.heroVs) return this.app.heroVsAi.statuses();
    if (l) {
      return l.room.seats.map((seat, i) => {
        const c = l.commanders.find((x) => x.seat === i);
        if (c) return pageAiStatus({ status: c.status, lastError: c.lastError, windowMode: l.room.windowTicks > 0, retryable: c.retryable });
        if (l.computers?.has(i)) return { who: '電腦', state: '（接手 Claude）', level: 'ok' };
        return seat.kind === 'bot' ? { who: '電腦', state: '', level: 'ok' } : { who: '你', state: '', level: 'ok' };
      });
    }
    const r = this.app.remote;
    if (this.app.lost) return null;
    if (r && r.seats.length && !this.app.coop)
      return r.seats.map((seat, i) => seatStatus(seat, { mine: i === this.app.pid && !r.spectator, sinceMs: r.seatsAt ? performance.now() - r.seatsAt : 0, windowMode: false, over: !!r.over }));
    return null;
  }

  /** The top bar's sides strip; also fills the banner that says what to do when a side needs the player. */
  sidesHtml(): string {
    const st = this.sideStatuses();
    const banner = (st ?? [])
      .map((x, i) => (x.action ? `<div class="sb sb-${x.level}"><b style="color:${playerColor(i)}">${PLAYER_NAMES[i]} ${esc(x.who)}</b>：${esc(x.action)}${this.app.aiPaused && this.app.llm?.room.paused && x.level === 'bad' && !/暫停/.test(x.action) ? '（遊戲先暫停了）' : ''}${x.retry ? ` <button data-action="aiRetry" data-v="${i}">再試一次</button>` : ''}${x.level === 'bad' && this.app.llm ? ` <button data-action="aiToComputer" data-v="${i}">改由電腦接手</button>` : ''}${x.level === 'bad' ? ' <button data-action="report">回報問題</button>' : ''}</div>` : ''))
      .join('');
    if (sideBanner.innerHTML !== banner) sideBanner.innerHTML = banner;
    if (!st) return '';
    // A room code matters only when friends join by it (not in the extension's own game).
    const room = this.app.online && this.app.serverInfo?.kind !== 'extension' && this.app.online.code !== 'MAIN' ? `<span class="dim" title="房號，朋友在主選單「線上對戰」輸入主機位址後加入">房間 <b>${esc(this.app.online.code)}</b></span> ` : '';
    return `${room}${st.map((x, i) => `<span class="side side-${x.level}"><b style="color:${playerColor(i)}">${PLAYER_NAMES[i]}</b> ${esc(x.who)}${x.state ? `<span class="dim">・${esc(x.state)}</span>` : ''}</span>`).join('<span class="dim">vs</span>')}`;
  }
}
