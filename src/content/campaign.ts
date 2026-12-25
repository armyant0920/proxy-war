// The squad campaign (v0.60): the levels in order, each with its briefing, and what one browser
// has got through so far. Pure data and rules; the screens are in src/client/campaign.ts.

import type { Level } from '../sim/types';

/** Every kind of creature a level can field: placed on its map, in its waves, crevices and steps, its hunter. */
export function levelFoes(level: Level): string[] {
  const out = new Set<string>();
  for (const [ch, type] of Object.entries(level.creatures ?? {})) if (level.layout.some((r) => r.includes(ch))) out.add(type);
  for (const k of [...(level.waves?.kinds ?? []), ...(level.crevices?.kinds ?? []), ...(level.steps ?? []).flatMap((st) => st.waves?.kinds ?? [])]) out.add(k);
  if (level.boss) out.add(level.boss.type);
  return [...out].sort();
}

/** One chapter of the campaign (content/campaign.json). */
export interface Chapter {
  /** The level it is played on (levels/<id>.json, registered in src/content/squad.ts). */
  level: string;
  /** Short title on the chapter list (the level has its own, longer name). */
  title: string;
  /** Creatures met here for the first time (unit ids): each gets a card with its `creature.tip`. */
  intro?: string[];
  /** The briefing before it: two or three sentences from command. */
  before: string[];
  /** One sentence when it is won. */
  after: string;
  /** What the second and third stars ask for: done within `seconds`, with at most `downs` heroes going down. */
  par: { seconds: number; downs: number };
}

export interface Campaign {
  chapters: Chapter[];
}

/** How one run of a chapter went. */
export interface RunResult {
  won: boolean;
  seconds: number;
  /** Times a hero of the squad went down. */
  downs: number;
}

/** What one browser keeps of the campaign. */
export interface CampaignSave {
  v: 1;
  /** Chapters won, by level id: the best stars, and that run's time and downs. */
  done: Record<string, { stars: number; seconds: number; downs: number }>;
  /** Upgrades carried from chapter to chapter (talent ids), at most KIT_MAX. */
  kit: string[];
}

/** How many upgrades the squad carries along at most. */
export const KIT_MAX = 3;

/** A campaign nobody has played yet. */
export function emptySave(): CampaignSave {
  return { v: 1, done: {}, kit: [] };
}

/** Stars for a run: one for winning, one for the time, one for how few went down. None for a loss. */
export function starsFor(par: Chapter['par'], r: RunResult): number {
  if (!r.won) return 0;
  return 1 + (r.seconds <= par.seconds ? 1 : 0) + (r.downs <= par.downs ? 1 : 0);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown, max: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0);

/**
 * A save read back from storage. Anything it cannot make sense of (not JSON, another shape,
 * levels or upgrades that no longer exist) is dropped, down to a fresh save: the campaign can
 * always be played from the start. `legacy` is the older list of levels won (before v0.60): each
 * becomes one star when there is no save yet.
 */
export function parseSave(text: string | null, levels: string[], talents: string[], legacy: string | null = null): CampaignSave {
  const save = emptySave();
  let raw: unknown = null;
  try { raw = text ? JSON.parse(text) : null; } catch { raw = null; }
  if (isObj(raw) && raw.v === 1) {
    if (isObj(raw.done))
      for (const id of levels) {
        const d = raw.done[id];
        if (!isObj(d)) continue;
        const stars = count(d.stars, 3);
        if (stars > 0) save.done[id] = { stars, seconds: count(d.seconds, 1e6), downs: count(d.downs, 1e4) };
      }
    if (Array.isArray(raw.kit)) for (const t of raw.kit) if (typeof t === 'string' && talents.includes(t) && !save.kit.includes(t) && save.kit.length < KIT_MAX) save.kit.push(t);
    return save;
  }
  let old: unknown = null;
  try { old = legacy ? JSON.parse(legacy) : null; } catch { old = null; }
  if (Array.isArray(old)) for (const id of old) if (typeof id === 'string' && levels.includes(id)) save.done[id] = { stars: 1, seconds: 0, downs: 0 };
  return save;
}

/** Chapter `i` can be played: the first one, or the one before it has been won. */
export function unlocked(c: Campaign, save: CampaignSave, i: number): boolean {
  if (i <= 0) return i === 0 && c.chapters.length > 0;
  const before = c.chapters[i - 1];
  return !!c.chapters[i] && !!before && !!save.done[before.level];
}

/** The chapter to play next: the first one open and not yet won (the last one when all are won). */
export function nextChapter(c: Campaign, save: CampaignSave): number {
  const i = c.chapters.findIndex((ch) => !save.done[ch.level]);
  return i < 0 ? Math.max(0, c.chapters.length - 1) : i;
}

/** The save after a run: a win is kept if it is the first or has more stars (or the same in less time). */
export function record(save: CampaignSave, ch: Chapter, r: RunResult): CampaignSave {
  const stars = starsFor(ch.par, r);
  const had = save.done[ch.level];
  if (stars === 0 || (had && (had.stars > stars || (had.stars === stars && had.seconds > 0 && had.seconds <= r.seconds)))) return save;
  return { ...save, done: { ...save.done, [ch.level]: { stars, seconds: Math.round(r.seconds), downs: r.downs } } };
}

/** The save with `talent` carried along; when the kit is full, `drop` (one of the kit) makes room. Unchanged if it cannot be. */
export function keep(save: CampaignSave, talent: string, drop?: string): CampaignSave {
  if (save.kit.includes(talent)) return save;
  const kit = save.kit.filter((t) => t !== drop);
  if (kit.length >= KIT_MAX) return save;
  return { ...save, kit: [...kit, talent] };
}

/** What a campaign file gets wrong, for `npm run content:validate` (empty: fine). */
export function campaignErrors(c: unknown, levels: Record<string, { creatures: string[] }>, units: Record<string, { creature?: { tip?: string } }>): string[] {
  const out: string[] = [];
  if (!isObj(c) || !Array.isArray(c.chapters) || !c.chapters.length) return ['chapters: must be a list with at least one chapter'];
  const seen = new Set<string>();
  const met = new Set<string>();
  c.chapters.forEach((raw: unknown, i: number) => {
    const p = `chapters[${i}]`;
    if (!isObj(raw)) return void out.push(`${p}: must be an object`);
    const lv = typeof raw.level === 'string' ? levels[raw.level] : undefined;
    if (!lv) return void out.push(`${p}.level: no such level (${String(raw.level)})`);
    if (seen.has(raw.level as string)) out.push(`${p}.level: ${String(raw.level)} is already a chapter`);
    seen.add(raw.level as string);
    if (typeof raw.title !== 'string' || !raw.title.trim()) out.push(`${p}.title: must be a short title`);
    if (!Array.isArray(raw.before) || !raw.before.length || raw.before.some((s) => typeof s !== 'string' || !s.trim())) out.push(`${p}.before: must be one or more sentences`);
    if (typeof raw.after !== 'string' || !raw.after.trim()) out.push(`${p}.after: must be a sentence`);
    const par = raw.par;
    if (!isObj(par) || typeof par.seconds !== 'number' || !(par.seconds > 0) || typeof par.downs !== 'number' || par.downs < 0) out.push(`${p}.par: must be { seconds > 0, downs >= 0 }`);
    for (const id of Array.isArray(raw.intro) ? raw.intro : []) {
      if (typeof id !== 'string' || !units[id]) { out.push(`${p}.intro: no such creature (${String(id)})`); continue; }
      if (!lv.creatures.includes(id)) out.push(`${p}.intro: ${id} never shows up in level ${String(raw.level)}`);
      if (!units[id]!.creature?.tip) out.push(`${p}.intro: ${id} has no creature.tip to show on its card`);
      if (met.has(id)) out.push(`${p}.intro: ${id} was already introduced in an earlier chapter`);
      met.add(id);
    }
    // A chapter should not spring a creature nobody has introduced.
    for (const id of lv.creatures) if (!met.has(id)) out.push(`${p}: ${id} is in level ${String(raw.level)} but no chapter up to here introduces it`);
  });
  return out;
}

/**
 * A delivery of the story work package (docs/briefs/story.md): the chapters' titles, briefings
 * and closing lines, checked against the campaign they are for. Problems in plain words.
 */
export function checkStory(x: unknown, c: Campaign): string[] {
  if (!Array.isArray(x)) return ['不是戰役文字（chapters 要是一個清單，每關一筆）'];
  const out: string[] = [];
  if (x.length !== c.chapters.length) out.push(`要剛好 ${c.chapters.length} 關（現在 ${x.length} 關）`);
  c.chapters.forEach((ch, i) => {
    const r: unknown = x[i];
    const n = `第 ${i + 1} 關`;
    if (!isObj(r)) return void (i < x.length && out.push(`${n}：要是一個物件`));
    if (r.level !== ch.level) out.push(`${n}：level 要是「${ch.level}」（順序不能改），現在是「${String(r.level)}」`);
    const len = (v: unknown) => (typeof v === 'string' ? [...v.trim()].length : 0);
    if (len(r.title) < 2 || len(r.title) > 5) out.push(`${n}：title 要 2～5 個字`);
    if (!Array.isArray(r.before) || r.before.length < 2 || r.before.length > 3) out.push(`${n}：before 要 2～3 句`);
    else r.before.forEach((b: unknown, k: number) => { if (len(b) < 1 || len(b) > 45) out.push(`${n}：before 第 ${k + 1} 句要 1～45 個字（現在 ${len(b)}）`); });
    if (len(r.after) < 1 || len(r.after) > 40) out.push(`${n}：after 要一句、1～40 個字（現在 ${len(r.after)}）`);
  });
  return out;
}
