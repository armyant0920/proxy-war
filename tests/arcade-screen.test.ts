// v0.60: the one-round game's screen side — the score, the best rounds kept on the device (and
// what happens when that store is missing or broken), the kill streak.
import { afterEach, describe, expect, it } from 'vitest';
import { createMission, observe, step, CREATURE_SEAT } from '../src/sim/index';
import { applyDamage } from '../src/sim/heroes';
import { createUnit } from '../src/sim/entities';
import { ARCADE_LEVELS, SQUAD_CONTENT } from '../src/content/squad';
import { ArcadeHud, arcadeEndHtml, arcadeHelpHtml, arcadeResult, loadBest, saveBest, type ArcadeResult } from '../src/client/arcade';

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  return m;
};
afterEach(() => { delete (globalThis as { localStorage?: unknown }).localStorage; });
/** Words a player should never see (the e2e walk-through scans the live screens with the full list). */
const JARGON = /undefined|null|NaN|\[object|\btick\b|\bseat\b|\bbot\b|JSON/i;
const round = (score: number, at: number): ArcadeResult => ({ score, mine: 10, squad: 30, streak: 4, seconds: 100, won: false, at });

describe('the best rounds on this device', () => {
  it('keeps the five best, highest first, and says where a new round lands', () => {
    store();
    expect(loadBest()).toEqual([]);
    [300, 100, 500, 200, 400].forEach((s, i) => saveBest(round(s, i)));
    expect(loadBest().map((r) => r.score)).toEqual([500, 400, 300, 200, 100]);
    expect(saveBest(round(50, 9))).toBe(0); // not among the best: not kept
    expect(saveBest(round(450, 10))).toBe(2);
    expect(saveBest(round(900, 11))).toBe(1);
    expect(loadBest().map((r) => r.score)).toEqual([900, 500, 450, 400, 300]);
  });

  it('no store, a broken one, or junk in it: no records yet, and the round still counts on screen', () => {
    expect(loadBest()).toEqual([]); // no localStorage at all
    expect(saveBest(round(100, 1))).toBe(1);
    store({ 'pw-arcade-best': '{not json' });
    expect(loadBest()).toEqual([]);
    store({ 'pw-arcade-best': JSON.stringify([{ score: 'x' }, null, 7, round(120, 2)]) });
    expect(loadBest().map((r) => r.score)).toEqual([120]);
    store({ 'pw-arcade-best': '{"a":1}' });
    expect(loadBest()).toEqual([]);
  });
});

describe('the round on screen', () => {
  const level = ARCADE_LEVELS[0]!.level;

  it('score: squad XP, plus 500 and 100 a head for getting out; your kills and the squad\'s from the tally', () => {
    const s = createMission(level, SQUAD_CONTENT, 1, [0]);
    const me = s.units.find((u) => u.id === s.players[0]!.hero!.unitId)!;
    const mate = s.units.find((u) => u.id === s.players[1]!.hero!.unitId)!;
    for (let i = 0; i < 3; i++) applyDamage(s, createUnit(s, CREATURE_SEAT, 'swarmling', 5, 5 + i), 1e4, me);
    applyDamage(s, createUnit(s, CREATURE_SEAT, 'swarmling', 6, 5), 1e4, mate);
    step(s);
    const obs = observe(s, 0);
    const lost = arcadeResult(obs, false, 3, 1);
    expect(lost).toMatchObject({ mine: 3, squad: 4, streak: 3, won: false, score: 20 });
    expect(arcadeResult(obs, true, 3, 1).score).toBe(20 + 500 + 4 * 100);
    const html = arcadeEndHtml(lost, 1, [lost]);
    expect(html).toContain('再來一局');
    expect(html).toContain('新紀錄');
    expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(JARGON);
    expect(arcadeHelpHtml(level.name, true, null).replace(/<[^>]+>/g, ' ')).not.toMatch(JARGON);
    expect(arcadeHelpHtml(level.name, false, 1234)).toContain('1,234');
  });

  it('streak: kills within two seconds of each other; a blast that takes four at once asks for a held breath', () => {
    const s = createMission(level, SQUAD_CONTENT, 1, [0]);
    const me = s.units.find((u) => u.id === s.players[0]!.hero!.unitId)!;
    const hud = new ArcadeHud();
    const kill = (n: number, now: number) => {
      for (let i = 0; i < n; i++) applyDamage(s, createUnit(s, CREATURE_SEAT, 'swarmling', 5, 5 + i), 1e4, me);
      step(s);
      return hud.update(observe(s, 0), now);
    };
    expect(kill(1, 0)).toEqual({ hold: 0, shake: 0, say: null });
    expect(kill(2, 1000).say).toBeNull();
    expect(hud.streak).toBe(3);
    const big = kill(4, 2500);
    expect(big.hold).toBeGreaterThan(0);
    expect(big.say).toBe('連殺 ×5');
    expect(hud.streak).toBe(7);
    kill(1, 5000); // more than two seconds later: a new streak
    expect(hud.streak).toBe(1);
    expect(hud.best).toBe(7);
    expect(hud.kills).toBe(8);
  });
});
