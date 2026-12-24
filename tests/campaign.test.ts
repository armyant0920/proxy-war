// The squad campaign (v0.60): what a browser keeps of it survives anything it finds in storage,
// chapters open in order, stars, the kit carried from chapter to chapter (all four heroes start
// with it, the same game again from the same seed, and an exported match rebuilds with it).
import { describe, expect, it } from 'vitest';
import { KIT_MAX, campaignErrors, emptySave, keep, levelFoes, nextChapter, parseSave, record, starsFor, unlocked, type Campaign } from '../src/content/campaign';
import { SQUAD_CAMPAIGN, SQUAD_CONTENT, SQUAD_LEVELS } from '../src/content/squad';
import { createMission, hashState, observe, step, type GameState } from '../src/sim/index';
import { maxHp } from '../src/sim/heroes';
import { squadCommands } from '../src/bots/squad';
import { makeReplay, parseReplay, runReplay } from '../src/bots/replay';
import type { LoggedCommand } from '../src/bots/replay';

const LEVELS = SQUAD_LEVELS.map((l) => l.id);
const TALENTS = Object.keys(SQUAD_CONTENT.talents);
const load = (text: string | null, legacy: string | null = null) => parseSave(text, LEVELS, TALENTS, legacy);

describe('the campaign save', () => {
  it('nothing, rubbish, another shape, or an older version: a fresh save, never an error', () => {
    for (const text of [null, '', 'not json', '42', '[]', '{}', '{"v":2,"done":{"hive":{"stars":3}}}', '{"v":1}', '{"v":1,"done":7,"kit":"x"}'])
      expect(load(text)).toEqual(emptySave());
  });

  it('keeps what it understands and drops the rest (levels and upgrades that are gone, numbers out of range)', () => {
    const s = load(JSON.stringify({ v: 1, done: { hive: { stars: 9, seconds: 200.4, downs: 2 }, nowhere: { stars: 3 }, depot: { stars: 0 }, webs: 'x' }, kit: ['up_pierce', 'no_such', 'up_pierce', 'up_mag', 'up_burn', 'up_slug', 5] }));
    expect(s.done).toEqual({ hive: { stars: 3, seconds: 200, downs: 2 } });
    expect(s.kit).toEqual(['up_pierce', 'up_mag', 'up_burn']);
    expect(s.kit.length).toBeLessThanOrEqual(KIT_MAX);
  });

  it('levels won before there was a campaign count as one star each (only when there is no save yet)', () => {
    expect(load(null, '["hive","gone","depot",3]').done).toEqual({ hive: { stars: 1, seconds: 0, downs: 0 }, depot: { stars: 1, seconds: 0, downs: 0 } });
    expect(load(null, 'rubbish')).toEqual(emptySave());
    expect(load('{"v":1,"done":{},"kit":[]}', '["hive"]').done).toEqual({});
  });
});

describe('chapters, stars and the kit', () => {
  const c = SQUAD_CAMPAIGN;
  const first = c.chapters[0]!, second = c.chapters[1]!;

  it('the first chapter is open; each next one opens when the one before it is won', () => {
    let s = emptySave();
    expect(c.chapters.map((_, i) => unlocked(c, s, i))).toEqual(c.chapters.map((_, i) => i === 0));
    expect(nextChapter(c, s)).toBe(0);
    s = record(s, first, { won: false, seconds: 10, downs: 0 });
    expect(unlocked(c, s, 1)).toBe(false); // a loss opens nothing
    s = record(s, first, { won: true, seconds: 1e5, downs: 99 });
    expect(s.done[first.level]!.stars).toBe(1);
    expect(unlocked(c, s, 1)).toBe(true);
    expect(unlocked(c, s, 2)).toBe(false);
    expect(nextChapter(c, s)).toBe(1);
    expect(unlocked(c, s, 99)).toBe(false);
  });

  it('stars: one for winning, one for the time, one for how few went down; the best run is the one kept', () => {
    const par = { seconds: 100, downs: 1 };
    expect(starsFor(par, { won: false, seconds: 1, downs: 0 })).toBe(0);
    expect(starsFor(par, { won: true, seconds: 101, downs: 2 })).toBe(1);
    expect(starsFor(par, { won: true, seconds: 100, downs: 2 })).toBe(2);
    expect(starsFor(par, { won: true, seconds: 100, downs: 1 })).toBe(3);
    let s = record(emptySave(), second, { won: true, seconds: second.par.seconds, downs: second.par.downs });
    expect(s.done[second.level]!.stars).toBe(3);
    const worse = record(s, second, { won: true, seconds: 1e5, downs: 99 });
    expect(worse).toBe(s);
    s = record(s, second, { won: true, seconds: 5, downs: 0 });
    expect(s.done[second.level]!.seconds).toBe(5); // as many stars, quicker
  });

  it('the kit holds three at most; a fourth needs one of them left behind; nothing twice', () => {
    let s = emptySave();
    for (const t of ['up_pierce', 'up_mag', 'up_burn']) s = keep(s, t);
    expect(s.kit).toEqual(['up_pierce', 'up_mag', 'up_burn']);
    expect(keep(s, 'up_mag')).toBe(s);
    expect(keep(s, 'up_slug')).toBe(s); // full: nothing happens without a pick to drop
    expect(keep(s, 'up_slug', 'up_mag').kit).toEqual(['up_pierce', 'up_burn', 'up_slug']);
  });

  it('the campaign file: every chapter is a real level, each bug is introduced when (or before) it first shows up, with a tip to show', () => {
    const levels = Object.fromEntries(SQUAD_LEVELS.map((l) => [l.id, { creatures: levelFoes(l.level) }]));
    expect(campaignErrors(c, levels, SQUAD_CONTENT.units)).toEqual([]);
    expect(c.chapters.map((ch) => ch.level)).toEqual(LEVELS); // free play lists them in the same order
    const bad: Campaign = { chapters: [{ ...second, intro: [] }, { ...first, level: 'nowhere' }] };
    const errs = campaignErrors(bad, levels, SQUAD_CONTENT.units);
    expect(errs.some((e) => e.includes('nowhere'))).toBe(true);
    expect(errs.some((e) => e.includes('no chapter up to here introduces'))).toBe(true);
  });

  it('a new bug gets room to be met: none of the levels sends its first wave before 40 seconds', () => {
    for (const { id, level } of SQUAD_LEVELS) if (level.waves && id !== 'outpost') expect(level.waves.first, id).toBeGreaterThanOrEqual(40);
  });
});

/** The scripted squad plays `seconds` of a level; every command it gave is in `log`. */
function play(s: GameState, seconds: number, log: LoggedCommand[] = []): LoggedCommand[] {
  for (let t = 0; t < seconds * 20 && !s.over; t++) {
    const cmds = t % 10 === 0 ? s.mission!.squad.flatMap((seat) => squadCommands(observe(s, seat), seat).map((command) => ({ player: seat, command }))) : [];
    for (const c of cmds) log.push([s.tick, c.player, c.command]);
    step(s, cmds);
  }
  return log;
}

describe('upgrades carried into a mission', () => {
  const level = SQUAD_LEVELS.find((l) => l.id === 'hive')!.level;

  it('all four heroes start with them (ids the content does not have are left out); without any, nothing changes', () => {
    const plain = createMission(level, SQUAD_CONTENT, 7, []);
    const same = createMission(level, SQUAD_CONTENT, 7, [], {});
    expect(hashState(same)).toBe(hashState(plain));
    const s = createMission(level, SQUAD_CONTENT, 7, [], { talents: ['up_armor', 'no_such_upgrade', 'up_pierce'] });
    for (const seat of s.mission!.squad) expect(s.players[seat]!.hero!.talents).toEqual(['up_armor', 'up_pierce']);
    // The armour's extra life is there from the first moment, the same for every seat.
    const hp = (g: GameState) => g.mission!.squad.map((seat) => { const u = g.units.find((x) => x.id === g.players[seat]!.hero!.unitId)!; return [u.hp, maxHp(g, u)]; });
    expect(new Set(hp(s).map((x) => x.join())).size).toBe(1);
    expect(hp(s)[0]![0]).toBeGreaterThan(hp(plain)[0]![0]!);
    expect(hp(s)[0]![0]).toBe(hp(s)[0]![1]);
    // Upgrades taken in the level come after the carried ones (the end screen offers only those).
    expect(observe(s, 0).hero!.talents).toEqual(['up_armor', 'up_pierce']);
  });

  it('the same seed and kit play out the same; an exported match rebuilds the game with its kit', () => {
    const start = { talents: ['up_pierce', 'up_burn'] };
    const a = createMission(level, SQUAD_CONTENT, 11, [], start);
    const log = play(a, 20);
    const b = createMission(level, SQUAD_CONTENT, 11, [], start);
    play(b, 20);
    expect(hashState(b)).toBe(hashState(a));
    const file = JSON.stringify(makeReplay(a, log, { mission: { level, humans: [], start } }));
    const back = runReplay(parseReplay(file));
    expect(hashState(back)).toBe(hashState(a));
    expect(back.players[2]!.hero!.talents.slice(0, 2)).toEqual(['up_pierce', 'up_burn']);
    // Without the kit the same commands lead somewhere else: the file has to carry it.
    const without = JSON.parse(file) as { mission: { start?: unknown } };
    delete without.mission.start;
    expect(hashState(runReplay(parseReplay(JSON.stringify(without))))).not.toBe(hashState(a));
  }, 60_000);
});

