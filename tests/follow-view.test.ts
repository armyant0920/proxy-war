import { describe, expect, it } from 'vitest';
import { LAB_CONTENT } from '../src/content/lab';
import { createUnit } from '../src/sim/entities';
import { observe } from '../src/sim/observe';
import { createSandbox, stepSandbox } from '../src/sim/sandbox';
import type { Command } from '../src/sim/commands';
import type { GameState, Unit } from '../src/sim/types';

// Follow view (方案 A): a hero that sees only ahead (content `cone`), turns with `steer`'s aim,
// and fires only when told to (autoFire: false).

const FOG = { wavesEvery: 0, fog: true };

function field(): { s: GameState; hero: Unit } {
  const s = createSandbox('trooper_follow', { content: LAB_CONTENT });
  s.units = s.units.filter((u) => u.owner === 0);
  for (let ty = 1; ty < s.map.height - 1; ty++) for (let tx = 1; tx < s.map.width - 1; tx++) s.map.terrain[ty * s.map.width + tx] = 0;
  for (const p of s.props) for (let ty = p.ty; ty < p.ty + p.h; ty++) for (let tx = p.tx; tx < p.tx + p.w; tx++) s.occupancy[ty * s.map.width + tx] = 0;
  s.props = [];
  const hero = s.units[0]!;
  hero.x = 20.5;
  hero.y = 15.5;
  return { s, hero };
}
const target = (s: GameState, x: number, y: number) => createUnit(s, 1, 'dummy', x, y);
const step = (s: GameState, cmds: Command[] = [], n = 1) => {
  for (let i = 0; i < n; i++) stepSandbox(s, i === 0 ? cmds.map((command) => ({ player: 0, command })) : [], FOG);
};
const seen = (s: GameState, u: Unit) => observe(s, 0).units.some((v) => v.id === u.id);

describe('follow view', () => {
  it('sees ahead and close by, not behind; rock hides what is past it', () => {
    const { s, hero } = field();
    const ahead = target(s, 30.5, 15.5);
    const behind = target(s, 14.5, 15.5);
    const close = target(s, 18.8, 15.5);
    const side = target(s, 20.5, 22.5);
    step(s, [{ type: 'steer', unitIds: [hero.id], dx: 0, dy: 0, ax: 1, ay: 0, autoFire: false }]);
    expect(seen(s, ahead)).toBe(true);
    expect(seen(s, behind)).toBe(false);
    expect(seen(s, close)).toBe(true);
    expect(seen(s, side)).toBe(false);
    // Turn round: now behind is ahead.
    step(s, [{ type: 'steer', unitIds: [hero.id], dx: 0, dy: 0, ax: -1, ay: 0, autoFire: false }]);
    expect(seen(s, behind)).toBe(true);
    expect(seen(s, ahead)).toBe(false);
    // A rock wall in between.
    for (let y = 10; y < 21; y++) s.map.terrain[y * s.map.width + 17] = 1;
    step(s);
    expect(seen(s, behind)).toBe(false);
  });

  it('faces its aim while walking another way; fires only when told', () => {
    const { s, hero } = field();
    const t = target(s, 23.5, 15.5);
    step(s, [{ type: 'steer', unitIds: [hero.id], dx: 0, dy: 1, ax: 1, ay: 0, autoFire: false }], 40);
    expect(hero.fx).toBeCloseTo(1, 9);
    expect(hero.fy).toBeCloseTo(0, 9);
    expect(hero.y).toBeGreaterThan(16.5);
    expect(t.hp).toBe(600);
    // Trigger: the rifle, again and again as it comes ready.
    for (let i = 0; i < 20; i++) step(s, [{ type: 'useSkill', slot: 0, x: t.x, y: t.y }]);
    expect(t.hp).toBeLessThan(600);
  });

  it('the other heroes still see all round', () => {
    const s = createSandbox('trooper', { content: LAB_CONTENT });
    const hero = s.units.find((u) => u.owner === 0)!;
    const behind = createUnit(s, 1, 'dummy', hero.x, hero.y + 6);
    stepSandbox(s, [], FOG);
    expect(observe(s, 0).units.some((v) => v.id === behind.id)).toBe(true);
  });
});
