// The squad campaign on screen (v0.60): the two tabs of the level picker (the campaign's chapters
// in order, or any level freely), a chapter's briefing with the cards of the bugs met for the
// first time, the stars and the upgrade carried along when a chapter is won, and command's
// words over the field. What this browser has got through is kept in its storage; if that is
// gone or unreadable the campaign simply starts over (free play is always all open).
import { SQUAD_CAMPAIGN, SQUAD_CONTENT, SQUAD_LEVELS } from '../content/squad';
import { KIT_MAX, keep, nextChapter, parseSave, record, starsFor, unlocked, type CampaignSave, type Chapter, type RunResult } from '../content/campaign';
import { TICK_RATE, type MissionStart, type Observation } from '../sim/index';
import { esc } from './html';

const SAVE_KEY = 'proxy-war:campaign';
const TAB_KEY = 'proxy-war:squad-tab';
/** Levels won before there was a campaign (v0.52): each counts as one star. */
const LEGACY_KEY = 'proxy-war:squad-cleared';

type Tab = 'campaign' | 'free';

function read(k: string): string | null {
  try { return localStorage.getItem(k); } catch { return null; }
}
function write(k: string, v: string): void {
  try { localStorage.setItem(k, v); } catch { /* not kept: the campaign still plays, from the start next time */ }
}

/** The campaign as this browser left it (a fresh one if nothing usable is stored). */
export function loadCampaign(): CampaignSave {
  return parseSave(read(SAVE_KEY), SQUAD_LEVELS.map((l) => l.id), Object.keys(SQUAD_CONTENT.talents), read(LEGACY_KEY));
}

const stars = (n: number): string => '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
const clock = (s: number): string => `${Math.floor(s / 60)} 分 ${String(Math.round(s) % 60).padStart(2, '0')} 秒`;
const talentName = (id: string): string => SQUAD_CONTENT.talents[id]?.name ?? id;
const levelName = (id: string): string => SQUAD_LEVELS.find((l) => l.id === id)?.level.name ?? id;

/** What a click in the campaign's parts asks the squad screen to do next. */
export type CampaignAsk = 'help' | 'end' | 'field' | null;

/** The campaign's side of the squad screen: which tab is open, this browser's save, and the run going on. */
export class CampaignUi {
  tab: Tab = read(TAB_KEY) === 'free' ? 'free' : 'campaign';
  save: CampaignSave = loadCampaign();
  /** The run going on, when it counts for the campaign. */
  /** `describe`: what an upgrade does, in the player's words (the squad screen's own wording of it). */
  constructor(private describe: (talent: string) => string = () => '') {}

  private run: { chapter: Chapter; kit: string[]; downs: number; from: number | null; down: Set<number>; met: Set<string>; result?: RunResult; offer: string[]; kept?: boolean; pending?: string } | null = null;

  private chapter(levelId: string): Chapter | undefined {
    return SQUAD_CAMPAIGN.chapters.find((c) => c.level === levelId);
  }

  /** The level the squad screen opens on: the next chapter to play, or (free play) the one last picked. */
  startLevel(last: string | null): string {
    this.save = loadCampaign();
    if (this.tab === 'campaign') return SQUAD_CAMPAIGN.chapters[nextChapter(SQUAD_CAMPAIGN, this.save)]?.level ?? SQUAD_LEVELS[0]!.id;
    return SQUAD_LEVELS.some((l) => l.id === last) ? last! : SQUAD_LEVELS[0]!.id;
  }

  /** This level may be picked now (free play: any; the campaign: chapters up to the first not yet won). */
  canPick(levelId: string): boolean {
    if (this.tab === 'free') return true;
    const i = SQUAD_CAMPAIGN.chapters.findIndex((c) => c.level === levelId);
    return i >= 0 && unlocked(SQUAD_CAMPAIGN, this.save, i);
  }

  /** A new field on `levelId`: what the mission starts with (the kit, in a campaign run). */
  begin(levelId: string): MissionStart | undefined {
    const ch = this.tab === 'campaign' && this.canPick(levelId) ? this.chapter(levelId) : undefined;
    this.run = ch ? { chapter: ch, kit: [...this.save.kit], downs: 0, from: null, down: new Set(), met: new Set(), offer: [] } : null;
    return this.start;
  }

  /** What the current run started with (for the exported match). */
  get start(): MissionStart | undefined {
    return this.run?.kit.length ? { talents: [...this.run.kit] } : undefined;
  }

  /**
   * Each step of the game: count the heroes going down, and when the mission's clock started.
   * Returns command's word about a bug of this chapter's that has just been seen for the first
   * time (its tip), if any.
   */
  watch(obs: Observation): string | null {
    const r = this.run, m = obs.mission;
    if (!r || !m || r.result) return null;
    if (r.from === null && m.begun) r.from = obs.tick;
    let said: string | null = null;
    for (const u of obs.units) {
      if (!obs.allies.includes(u.owner)) {
        if (said || r.met.has(u.type) || !r.chapter.intro?.includes(u.type)) continue;
        r.met.add(u.type);
        const d = obs.content.units[u.type];
        if (d?.creature?.tip) said = `那是${d.name}：${d.creature.tip}`;
        continue;
      }
      if (!obs.content.units[u.type]?.hero) continue;
      if (u.downed && !r.down.has(u.id)) { r.down.add(u.id); r.downs++; }
      else if (!u.downed) r.down.delete(u.id);
    }
    return said;
  }

  /** The mission ended: the run's result is kept (a win, if it is the best so far). */
  finish(won: boolean, obs: Observation): void {
    const r = this.run;
    if (!r || r.result) return;
    r.result = { won, seconds: Math.max(0, obs.tick - (r.from ?? 0)) / TICK_RATE, downs: r.downs };
    if (!won) return;
    // What the captain took in this run (not what was carried in) can go into the kit.
    const mine = (obs.hero?.talents ?? []).slice(r.kit.length);
    r.offer = mine.filter((t, i) => mine.indexOf(t) === i && !this.save.kit.includes(t) && !!SQUAD_CONTENT.talents[t]);
    this.save = record(this.save, r.chapter, r.result);
    write(SAVE_KEY, JSON.stringify(this.save));
  }

  /** A click on one of this module's buttons (`data-hl="key:value"`). */
  click(k: string, v: string | undefined): CampaignAsk {
    if (k === 'tab' && (v === 'campaign' || v === 'free')) {
      if (this.tab === v) return null;
      this.tab = v;
      write(TAB_KEY, v);
      return 'field';
    }
    const r = this.run;
    if (!r?.result?.won || r.kept) return null;
    if (k === 'keep') {
      if (!v) r.kept = true; // nothing carried this time
      else if (!r.offer.includes(v)) return null;
      else if (this.save.kit.length >= KIT_MAX) r.pending = v;
      else this.carry(v);
      return 'end';
    }
    if (k === 'drop' && r.pending && v && this.save.kit.includes(v)) {
      this.carry(r.pending, v);
      return 'end';
    }
    return null;
  }

  private carry(talent: string, drop?: string): void {
    this.save = keep(this.save, talent, drop);
    write(SAVE_KEY, JSON.stringify(this.save));
    if (this.run) { this.run.kept = true; this.run.pending = undefined; }
  }

  /** The top of the squad briefing: the two tabs, the chapters or the levels, and the one picked. */
  pickerHtml(levelId: string, cleared: string[]): string {
    const tabs = `<div class="hl-tabs"><button data-hl="tab:campaign" class="${this.tab === 'campaign' ? 'on' : ''}">戰役</button><button data-hl="tab:free" class="${this.tab === 'free' ? 'on' : ''}">自由挑戰</button></div>`;
    if (this.tab === 'free') {
      const lv = SQUAD_LEVELS.find((l) => l.id === levelId) ?? SQUAD_LEVELS[0]!;
      return `${tabs}<p class="dim">每一關都可以直接玩；不帶隨身裝備，也不算戰役的進度。</p>
      <div class="hl-levels">${SQUAD_LEVELS.map((l) => `<button data-hl="pick:${l.id}" class="${l.id === lv.id ? 'on' : ''}">${cleared.includes(l.id) ? '✓ ' : ''}${esc(l.level.name)}</button>`).join('')}</div>
      ${lv.level.brief ? `<p class="hl-brief">${esc(lv.level.brief)}</p>` : ''}
      <p class="hl-gobar"><button data-hl="help" class="hl-go">開始</button></p>`;
    }
    const list = SQUAD_CAMPAIGN.chapters.map((c, i) => {
      const open = unlocked(SQUAD_CAMPAIGN, this.save, i);
      const done = this.save.done[c.level];
      return open
        ? `<button data-hl="pick:${c.level}" class="${c.level === levelId ? 'on' : ''}">${i + 1}　${esc(c.title)}${done ? `　<span class="hl-stars">${stars(done.stars)}</span>` : ''}</button>`
        : `<button disabled title="先完成上一關">${i + 1}　${esc(c.title)}　🔒</button>`;
    }).join('');
    const ch = this.chapter(levelId);
    return `${tabs}<div class="hl-chapters">${list}</div>${ch ? this.briefingHtml(ch) : ''}
      <p class="hl-gobar"><button data-hl="help" class="hl-go">出發</button></p>`;
  }

  private briefingHtml(ch: Chapter): string {
    const i = SQUAD_CAMPAIGN.chapters.indexOf(ch);
    const done = this.save.done[ch.level];
    const foes = (ch.intro ?? []).map((id) => {
      const u = SQUAD_CONTENT.units[id];
      return u ? `<div class="hl-foe"><b>第一次遇到：${esc(u.name)}</b><br>${esc(u.creature?.tip ?? '')}</div>` : '';
    }).join('');
    const kit = this.save.kit.length ? `<p class="hl-kit">隨身裝備（全隊開局就有）：${this.save.kit.map((t) => `<b title="${esc(this.describe(t))}">${esc(talentName(t))}</b>`).join('、')}</p>` : '';
    const best = done ? `最佳紀錄 ${stars(done.stars)}${done.seconds ? `（${clock(done.seconds)}、倒下 ${done.downs} 次）` : ''}。` : '';
    return `<div class="hl-briefing"><h4>第 ${i + 1} 關　${esc(ch.title)}${levelName(ch.level) === ch.title ? '' : `<small>${esc(levelName(ch.level))}</small>`}</h4>
      <p class="hl-brief">${ch.before.map(esc).join('<br>')}</p>${foes}${kit}
      <p class="dim">${best}三顆星：過關、${clock(ch.par.seconds)}內完成、${ch.par.downs > 0 ? `倒下不超過 ${ch.par.downs} 次` : '沒有人倒下'}。</p></div>`;
  }

  /** The end of a campaign run (null: not one, the squad screen shows its own). */
  endHtml(won: boolean, why: string): string | null {
    const r = this.run;
    if (!r?.result) return null;
    const tail = '<button data-hl="restart">再玩一次</button> <button data-hl="export">匯出這一局</button> <button data-hl="close">返回</button>';
    if (!won) return `<h3>任務失敗</h3><p>${esc(why)}</p><p class="dim">強化只在這一關有效；隨身裝備還在，再試一次。</p><p>${tail}</p>`;
    const ch = r.chapter, res = r.result;
    const n = starsFor(ch.par, res);
    const ok = (b: boolean) => (b ? '✓' : '✗');
    const i = SQUAD_CAMPAIGN.chapters.indexOf(ch);
    const next = SQUAD_CAMPAIGN.chapters[i + 1];
    const score = `<p class="hl-stars big">${stars(n)}</p><p>${esc(ch.after)}</p>
      <p class="dim">${clock(res.seconds)}（${clock(ch.par.seconds)}內 ${ok(res.seconds <= ch.par.seconds)}）・倒下 ${res.downs} 次（${ch.par.downs} 次以內 ${ok(res.downs <= ch.par.downs)}）</p>`;
    const go = `<p>${next ? `<button data-hl="pick:${next.level}" class="hl-go">下一關：${esc(next.title)}</button> ` : ''}${tail}</p>`;
    const head = next ? '<h3>任務成功！</h3>' : '<h3>戰役完成！</h3>';
    return `${head}${score}${next ? this.keepHtml() : ''}${go}`;
  }

  /** Choosing the one upgrade to carry on (and which to leave behind when the kit is full). */
  private keepHtml(): string {
    const r = this.run!;
    const kitLine = this.save.kit.length ? `<p class="dim">隨身裝備：${this.save.kit.map((t) => esc(talentName(t))).join('、')}</p>` : '';
    if (r.kept) return kitLine;
    if (r.pending)
      return `<div class="hl-keep"><b>隨身裝備滿了（最多 ${KIT_MAX} 個）</b>：帶上「${esc(talentName(r.pending))}」要換掉哪一個？<br>
        <span class="hl-keeps">${this.save.kit.map((t) => `<button data-hl="drop:${t}">換掉 ${esc(talentName(t))}<small>${esc(this.describe(t))}</small></button>`).join('')}<button data-hl="keep:">算了，不帶</button></span></div>`;
    const taken = r.offer;
    if (!taken.length) return kitLine;
    return `<div class="hl-keep"><b>挑一個這關拿到的強化帶走</b>：之後每一關，全隊開局就有（最多 ${KIT_MAX} 個）。<br>
      <span class="hl-keeps">${taken.map((t) => `<button data-hl="keep:${t}">${esc(talentName(t))}<small>${esc(this.describe(t))}</small></button>`).join('')}<button data-hl="keep:">不帶</button></span></div>${kitLine}`;
  }
}

/**
 * Command's words over the field for a while (a step's `text`): long enough to read, gone on a
 * tap. `after`: a remark that can wait (a bug met for the first time) is shown once the words on
 * screen are gone, instead of taking their place. Empty text clears everything.
 */
export function radio(root: HTMLElement, text: string, after = false): void {
  let el = root.querySelector('.hl-radio') as RadioEl | null;
  if (!el) {
    const box: RadioEl = Object.assign(document.createElement('div'), { _q: [] as string[] });
    el = box;
    el.className = 'hl-radio';
    el.hidden = true;
    el.addEventListener('pointerdown', () => radioNext(box));
    (root.querySelector('#hlHelp')?.parentElement ?? root).appendChild(el);
  }
  if (after && text && !el.hidden) { el._q.push(text); return; }
  if (!after) el._q = [];
  radioShow(el, text);
}

type RadioEl = HTMLElement & { _t?: number; _q: string[] };

function radioShow(el: RadioEl, text: string): void {
  window.clearTimeout(el._t);
  el.hidden = !text;
  if (!text) return;
  el.innerHTML = `<b>指揮部</b>${esc(text)}`;
  el._t = window.setTimeout(() => radioNext(el), Math.min(16000, 4000 + text.length * 110));
}

function radioNext(el: RadioEl): void {
  radioShow(el, el._q.shift() ?? '');
}
