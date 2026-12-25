// The one-round game (v0.60; a level with `arcade: true`): what the squad screen shows on top of
// an ordinary mission — your kills and kill streak as you play, a short "how to", and at the end
// a score, the best rounds on this device, and "again". Everything here is worked out from the
// observation (the kills are the mission's tally); nothing here changes the game.
import type { Observation, ObsMission } from '../sim/index';
import { scaled } from '../audio/recipe';
import { isMuted, soundFor } from '../audio/store';
import { play } from '../audio/synth';

/** A streak ends this long after the last kill (ms). */
const STREAK_MS = 2000;
/** Kills in one game step that are worth a held breath (a blast into a crowd). */
const BIG_HIT = 4;
const HITSTOP_MS = 40;
/** Best rounds kept on this device. */
const BEST_KEY = 'pw-arcade-best';
const BEST_KEEP = 5;

export interface ArcadeResult { score: number; mine: number; squad: number; streak: number; seconds: number; won: boolean; at: number }

/** What a step's kills ask of the screen: a moment's hold, a shake, a few words to float up. */
export interface KillFeedback { hold: number; shake: number; say: string | null }

/** Your kills and streak during a round. */
export class ArcadeHud {
  kills = 0;
  streak = 0;
  best = 0;
  private lastKill = -Infinity;
  private shown = '';

  reset(): void {
    this.kills = 0;
    this.streak = 0;
    this.best = 0;
    this.lastKill = -Infinity;
    this.shown = '';
  }

  /** After each game step: count your new kills, keep the streak, and say what the screen should do. */
  update(obs: Observation, now: number): KillFeedback {
    const out: KillFeedback = { hold: 0, shake: 0, say: null };
    const mine = myKills(obs);
    const got = mine - this.kills;
    this.kills = mine;
    if (now - this.lastKill > STREAK_MS) this.streak = 0;
    if (got <= 0) return out;
    const before = this.streak;
    this.streak += got;
    this.lastKill = now;
    if (this.streak > this.best) this.best = this.streak;
    if (got >= BIG_HIT) { out.hold = HITSTOP_MS; out.shake = 6; }
    // Every fifth kill of a streak: a chime a note higher each time, and the count floats up.
    const tier = Math.floor(this.streak / 5);
    if (tier > Math.floor(before / 5)) {
      out.say = `連殺 ×${tier * 5}`;
      const r = typeof window === 'undefined' ? undefined : soundFor('streak');
      if (r && !isMuted()) play(scaled(r, { pitch: Math.pow(2, Math.min(12, tier - 1) / 12) }), { key: 'streak', gap: 0.05 });
    }
    return out;
  }

  /** The small counter under the top bar (made the first time; hidden outside a one-round game). */
  render(root: HTMLElement, on: boolean, now: number): void {
    let el = root.querySelector('#hlKills') as HTMLElement | null;
    if (!el) {
      el = document.createElement('div');
      el.id = 'hlKills';
      el.className = 'hl-kills';
      // Under the mission line (before it in the page, so the unfolded mission panel covers it).
      const panel = root.querySelector('#hlMission');
      if (panel?.parentElement) panel.parentElement.insertBefore(el, panel);
      else root.appendChild(el);
    }
    const live = now - this.lastKill <= STREAK_MS && this.streak >= 3;
    const html = on ? `擊殺 <b>${this.kills}</b>${live ? ` <span class="streak">連殺 ×${this.streak}</span>` : ''}` : '';
    el.hidden = !on; // (also when nothing changed: a new round's counter starts empty while the last one's is still on the page)
    if (html === this.shown) return;
    this.shown = html;
    el.innerHTML = html;
  }
}

function myKills(obs: Observation): number {
  const m = obs.mission;
  if (!m) return 0;
  return m.kills[m.squad.indexOf(obs.playerId)] ?? 0;
}

/** The round's result: squad XP is the base of the score; getting out, and each one out on their feet, add to it. */
export function arcadeResult(obs: Observation, won: boolean, streak: number, now = Date.now()): ArcadeResult {
  const m = obs.mission as ObsMission;
  const up = obs.units.filter((u) => m.squad.includes(u.owner) && u.hp > 0 && !u.downed && obs.content.units[u.type]?.hero).length;
  const squad = m.kills.reduce((a, b) => a + b, 0);
  const score = Math.round((m.growth?.xp ?? squad) + (won ? 500 + 100 * up : 0));
  return { score, mine: myKills(obs), squad, streak, seconds: Math.round(obs.tick / 20), won, at: now };
}

/** The best rounds on this device (highest score first). Unreadable or missing: none yet. */
export function loadBest(): ArcadeResult[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(BEST_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((r): r is ArcadeResult => !!r && typeof r === 'object' && Number.isFinite((r as ArcadeResult).score) && Number.isFinite((r as ArcadeResult).seconds))
      .sort((a, b) => b.score - a.score).slice(0, BEST_KEEP);
  } catch {
    return [];
  }
}

/** Keep a round if it is among the best; returns its place (1 = the best ever), or 0 if it is not kept. */
export function saveBest(r: ArcadeResult): number {
  const list = [...loadBest(), r].sort((a, b) => b.score - a.score).slice(0, BEST_KEEP);
  try { localStorage.setItem(BEST_KEY, JSON.stringify(list)); } catch { /* not kept: the round still counts on screen */ }
  return list.indexOf(r) + 1;
}

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const num = (n: number): string => n.toLocaleString('en-US');

/** The end card: how it went, the best rounds here, and "again" first. */
export function arcadeEndHtml(r: ArcadeResult, place: number, best: ArcadeResult[]): string {
  const rows = best.length
    ? `<ol class="hl-best">${best.map((b) => `<li${b.at === r.at ? ' class="now"' : ''}><b>${num(b.score)}</b> 分・擊殺 ${num(b.mine)}・${b.won ? '撤離成功' : `撐了 ${clock(b.seconds)}`}</li>`).join('')}</ol>`
    : '<p class="dim">這台裝置還沒有紀錄。</p>';
  return `<h3>${r.won ? '撤離成功！' : '全隊倒下'}</h3>
    <p class="hl-score"><b>${num(r.score)}</b> 分${place === 1 ? ' <span class="streak">新紀錄！</span>' : ''}</p>
    <p>你打倒 <b>${num(r.mine)}</b> 隻／全隊 ${num(r.squad)} 隻・最高連殺 ×${r.streak}・${r.won ? `用了 ${clock(r.seconds)}` : `撐了 ${clock(r.seconds)}`}</p>
    <p class="dim">最好的幾局（只存在這台裝置的這個瀏覽器）</p>${rows}
    <p><button data-hl="restart" class="hl-again">再來一局</button> <button data-hl="export">匯出這一局</button> <button data-hl="close">返回</button></p>`;
}

/** The first screen of a one-round game: three lines, then go. */
export function arcadeHelpHtml(name: string, touch: boolean, bestScore: number | null): string {
  const move = touch
    ? '左半邊螢幕移動、右半邊瞄準就開火；「翻滾」閃開攻擊，還會順便把彈匣裝滿'
    : '<b>W A S D</b> 走路、<b>滑鼠</b>瞄準、按住<b>左鍵</b>開火、<b>1 2 3</b> 換武器、<b>右鍵</b>丟手榴彈、<b>Shift</b> 翻滾（順便把彈匣裝滿，被黏網纏住也靠它掙脫）、<b>方向鍵</b>直接下四個常用指令';
  return `<h3>${name.replace(/（.*）/, '')}</h3>
    <p>蟲從四面八方來。<b>撐過六波，再殺到運輸機撤離</b>；一局大約六分鐘，輸贏都算分數。</p>
    <ul><li>${move}</li>
    <li>打倒蟲就升級，升級時上方出現「可以選強化」，${touch ? '點開挑一個' : '按 <b>T</b> 打開、按 <b>1 2 3</b> 挑一個，存了好幾個可以連著按'}（選的時候遊戲會停下來等你）</li>
    <li>遠處的蟲留給你打，隊員顧你的兩側和背後、倒下會來救你</li>
    <li>地上的<b>綠色十字</b>是急救包：受傷時走過去補血。<b>橘色閃電</b>是武器箱、<b>藍色圓圈</b>是靜滯電場（丟出去，一大片範圍裡的蟲慢下來 8 秒，能用 2 次，留到蟲多的時候），這兩種只有你能撿</li></ul>
    <p class="dim">${bestScore !== null ? `這台裝置的最高分：${num(bestScore)}` : '這台裝置還沒有紀錄'}。</p>
    <p><button data-hl="help" class="hl-again">開始</button> <button data-hl="levels">其他關卡</button></p>`;
}
