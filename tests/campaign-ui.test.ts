// The campaign's side of the squad screen (v0.60), without a page: a chapter played through by
// the scripted squad, its stars, the upgrade carried on, the next chapter opening, and all of it
// still there when the game is opened again (and simply starting over when storage is rubbish).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CampaignUi } from '../src/client/campaign';
import { SQUAD_CAMPAIGN, SQUAD_CONTENT, SQUAD_LEVELS } from '../src/content/squad';
import { KIT_MAX } from '../src/content/campaign';
import { createMission, observe, step, type GameState, type MissionStart } from '../src/sim/index';
import { squadCommands } from '../src/bots/squad';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  said.length = 0;
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
});
afterEach(() => { delete (globalThis as { localStorage?: unknown }).localStorage; });

/** What command said about the bugs met for the first time, in the runs played so far. */
const said: string[] = [];

/** The scripted squad plays the level; the campaign watches every step like the screen does. */
function playThrough(ui: CampaignUi, levelId: string, start: MissionStart | undefined, cap = 300): GameState {
  const level = SQUAD_LEVELS.find((l) => l.id === levelId)!.level;
  const s = createMission(level, SQUAD_CONTENT, 3, [], start);
  for (let t = 0; t < cap * 20 && !s.over; t++) {
    const cmds = t % 10 === 0 ? s.mission!.squad.flatMap((seat) => squadCommands(observe(s, seat), seat).map((command) => ({ player: seat, command }))) : [];
    step(s, cmds);
    const word = ui.watch(observe(s, 0));
    if (word) said.push(word);
  }
  return s;
}

describe('a campaign run on the squad screen', () => {
  const [first, second] = SQUAD_CAMPAIGN.chapters;

  it('opens on the first chapter; later ones cannot be picked; free play can pick anything', () => {
    const ui = new CampaignUi();
    expect(ui.tab).toBe('campaign');
    expect(ui.startLevel(null)).toBe(first!.level);
    expect(ui.canPick(first!.level)).toBe(true);
    expect(ui.canPick(second!.level)).toBe(false);
    const html = ui.pickerHtml(first!.level, []);
    expect(html.match(/<button disabled/g)?.length).toBe(SQUAD_CAMPAIGN.chapters.length - 1);
    expect(html).toContain('第一次遇到：突擊蟲');
    expect(html).toContain(first!.before[0]);
    expect(ui.click('tab', 'free')).toBe('field');
    expect(ui.canPick('outpost')).toBe(true);
    expect(ui.begin('outpost')).toBeUndefined(); // free play: no kit, not a campaign run
    expect(ui.endHtml(true, '')).toBeNull();
    expect(ui.startLevel('depot')).toBe('depot');
    expect(new CampaignUi().tab).toBe('free'); // the tab is remembered
  });

  it('a chapter won: stars, one upgrade of this run carried on, the next chapter opens, and it is all kept', () => {
    const ui = new CampaignUi();
    const start = ui.begin(first!.level);
    expect(start).toBeUndefined(); // nothing to carry yet
    const s = playThrough(ui, first!.level, start);
    expect(s.mission!.phase).toBe('won');
    // The chapter's new bug was pointed out once, the first time it came into sight.
    expect(said.filter((w) => w.startsWith('那是突擊蟲')).length).toBe(1);
    const obs = observe(s, 0);
    ui.finish(true, obs);
    const end = ui.endHtml(true, '')!;
    expect(end).toContain('★');
    expect(end).toContain(first!.after);
    expect(end).toContain(`pick:${second!.level}`);
    const taken = obs.hero!.talents;
    expect(taken.length).toBeGreaterThan(0);
    expect(end).toContain(`keep:${taken[0]}`);
    // Not something the captain took: nothing happens.
    const other = Object.keys(SQUAD_CONTENT.talents).find((t) => !taken.includes(t))!;
    expect(ui.click('keep', other)).toBeNull();
    expect(ui.click('keep', taken[0])).toBe('end');
    expect(ui.save.kit).toEqual([taken[0]]);
    expect(ui.click('keep', taken[0])).toBeNull(); // one per chapter
    expect(ui.endHtml(true, '')).not.toContain('keep:');
    expect(ui.canPick(second!.level)).toBe(true);
    // Opened again later: the stars, the kit and the next chapter are there.
    const again = new CampaignUi();
    expect(again.save.done[first!.level]!.stars).toBeGreaterThanOrEqual(1);
    expect(again.startLevel(null)).toBe(second!.level);
    expect(again.begin(second!.level)).toEqual({ talents: [taken[0]] });
    expect(again.pickerHtml(second!.level, [])).toContain('隨身裝備');
    // A lost run keeps nothing and offers nothing.
    again.finish(false, obs);
    expect(again.endHtml(false, '全員同時倒下了。')).toContain('任務失敗');
    expect(again.save.done[second!.level]).toBeUndefined();
  }, 60_000);

  it('a full kit: the new upgrade goes in only when one of the three is left behind', () => {
    const kit = ['up_armor', 'up_light', 'up_mag'];
    store.set('proxy-war:campaign', JSON.stringify({ v: 1, done: { [first!.level]: { stars: 1, seconds: 60, downs: 0 } }, kit }));
    const ui = new CampaignUi();
    const start = ui.begin(first!.level);
    expect(start).toEqual({ talents: kit });
    const s = playThrough(ui, first!.level, start);
    const obs = observe(s, 0);
    ui.finish(true, obs);
    const fresh = obs.hero!.talents.slice(KIT_MAX).find((t) => !kit.includes(t));
    if (!fresh) return; // the dice gave only what is already carried: nothing to choose
    expect(ui.click('keep', fresh)).toBe('end');
    expect(ui.save.kit).toEqual(kit); // not yet: which one goes?
    expect(ui.endHtml(true, '')).toContain('drop:up_light');
    expect(ui.click('drop', 'up_light')).toBe('end');
    expect(ui.save.kit).toEqual(['up_armor', 'up_mag', fresh]);
  }, 60_000);

  it('storage that is rubbish, or not there at all: the campaign starts over and still plays', () => {
    store.set('proxy-war:campaign', '{{{ not a save');
    const ui = new CampaignUi();
    expect(ui.startLevel('nowhere')).toBe(first!.level);
    expect(ui.canPick(first!.level)).toBe(true);
    delete (globalThis as { localStorage?: unknown }).localStorage;
    const bare = new CampaignUi();
    expect(bare.startLevel(null)).toBe(first!.level);
    bare.begin(first!.level);
    expect(() => bare.click('tab', 'free')).not.toThrow();
  });
});
