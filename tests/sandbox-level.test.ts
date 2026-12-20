import { describe, expect, it } from 'vitest';
import { LAB_CONTENT } from '../src/content/lab';
import { maxHp } from '../src/sim/heroes';
import { createSandbox, levelUp } from '../src/sim/sandbox';

// #72: the test area's 「英雄升一級」 must level up like real experience does — the hp the
// level adds comes with it (a full-health hero stays at full health).

describe('test area level up', () => {
  it('adds the hp of the new level, like gaining experience', () => {
    const s = createSandbox('trooper', { content: LAB_CONTENT });
    const h = s.players[0]!.hero!;
    const u = s.units.find((x) => x.id === h.unitId)!;
    const lv0 = h.level;
    const max0 = maxHp(s, u);
    expect(u.hp).toBe(max0);
    expect(levelUp(s)).toBe(true);
    expect(h.level).toBe(lv0 + 1);
    expect(h.xp).toBeGreaterThanOrEqual(s.content.heroRules.levels[h.level - 1]!);
    expect(maxHp(s, u)).toBeGreaterThan(max0);
    expect(u.hp).toBeCloseTo(maxHp(s, u));
  });

  it('stops at the top level', () => {
    const s = createSandbox('trooper', { content: LAB_CONTENT });
    const top = s.content.heroRules.levels.length;
    for (let i = 0; i < top + 3; i++) levelUp(s);
    expect(s.players[0]!.hero!.level).toBe(top);
    expect(levelUp(s)).toBe(false);
  });

  it('a hero waiting to come back still levels up', () => {
    const s = createSandbox('trooper', { content: LAB_CONTENT });
    const h = s.players[0]!.hero!;
    h.unitId = null;
    const lv0 = h.level;
    expect(levelUp(s)).toBe(true);
    expect(h.level).toBe(lv0 + 1);
  });
});
