import { describe, expect, it } from 'vitest';
import { TACTICS } from '../src/sim/config';
import { unitStats } from '../src/sim/heroes';
import { addUnit, cmd, own, run, testGame } from './helpers';

// Built-in unit tactics (v0.22): focus fire, wounded fall back and return, guard posts.
// Every side gets them; orders stay at the level of the battle plan.

describe('focus fire', () => {
  it('an idle unit shoots the weakest enemy in range, not the nearest', () => {
    const s = testGame();
    const me = addUnit(s, 0, 'rifleman', 10, 10);
    me.stance = 'hold'; // no moving: just choose
    const near = addUnit(s, 1, 'rifleman', 13, 10);
    const weak = addUnit(s, 1, 'rifleman', 14, 11);
    near.stance = weak.stance = 'hold';
    weak.hp = unitStats(s, weak).maxHp * 0.4;
    run(s, 2); // the first tick computes what each side sees
    expect(me.targetId).toBe(weak.id);
  });

  it('switches to a weaker unit in range when it is about to shoot; an explicit attack order is kept', () => {
    const s = testGame();
    const me = addUnit(s, 0, 'rifleman', 10, 10);
    const other = addUnit(s, 0, 'rifleman', 10, 12);
    me.stance = other.stance = 'hold';
    const a = addUnit(s, 1, 'rifleman', 14, 10);
    const b = addUnit(s, 1, 'rifleman', 14, 12);
    a.stance = b.stance = 'hold';
    run(s, 1); // vision
    expect(cmd(s, 0, { type: 'attack', unitIds: [other.id], targetId: a.id }).ok).toBe(true);
    expect(me.targetId).toBe(a.id); // nearest of two at full hp
    b.hp = unitStats(s, b).maxHp * 0.3;
    me.cooldown = 0;
    other.cooldown = 0;
    run(s, 1);
    expect(me.targetId).toBe(b.id);
    expect(other.targetId).toBe(a.id);
  });
});

describe('wounded fall back', () => {
  it('a defensive unit low on hp in a fight walks to the nearest owned point, heals, and goes back to its order', () => {
    const s = testGame([], [{ x: 6, y: 10 }, { x: 30, y: 10 }]);
    own(s, 0, s.points[0]!);
    const me = addUnit(s, 0, 'rifleman', 24, 10);
    cmd(s, 0, { type: 'guard', unitIds: [me.id], x: 24, y: 10 });
    const max = unitStats(s, me).maxHp;
    me.hp = max * (TACTICS.retreatAt - 0.05);
    me.lastCombat = s.tick;
    run(s, 1);
    expect(me.order.type).toBe('retreat');
    // It does not fight on the way: an enemy next to the path is ignored.
    const e = addUnit(s, 1, 'rifleman', 20, 12);
    e.stance = 'hold';
    run(s, 3);
    expect(me.targetId).toBeNull();
    s.units = s.units.filter((u) => u !== e);
    run(s, 20 * 60, () => me.order.type === 'guard');
    expect(me.order.type).toBe('guard'); // healed and back on its post
    expect(me.hp).toBeGreaterThanOrEqual(max * TACTICS.resumeAt);
  });

  it('aggressive and hold units never fall back; explicit move and attack orders are not interrupted', () => {
    const s = testGame([], [{ x: 6, y: 10 }]);
    own(s, 0, s.points[0]!);
    const agg = addUnit(s, 0, 'rifleman', 24, 6);
    agg.stance = 'aggressive';
    const hold = addUnit(s, 0, 'rifleman', 24, 8);
    hold.stance = 'hold';
    const mover = addUnit(s, 0, 'rifleman', 24, 12);
    cmd(s, 0, { type: 'move', unitIds: [mover.id], x: 34, y: 12 });
    for (const u of [agg, hold, mover]) {
      u.hp = unitStats(s, u).maxHp * 0.1;
      u.lastCombat = s.tick + 1;
    }
    run(s, 1);
    expect(agg.order.type).not.toBe('retreat');
    expect(hold.order.type).not.toBe('retreat');
    expect(mover.order.type).toBe('move');
  });

  it('with no owned point it goes to the hq and stays there idle (nothing heals it to resume)', () => {
    const s = testGame();
    const me = addUnit(s, 0, 'rifleman', 24, 10);
    cmd(s, 0, { type: 'attackMove', unitIds: [me.id], x: 34, y: 10 });
    me.hp = unitStats(s, me).maxHp * 0.2;
    me.lastCombat = s.tick + 1;
    run(s, 1);
    expect(me.order.type).toBe('retreat');
    expect(me.order.type === 'retreat' && me.order.resume).toBeNull();
    run(s, 20 * 30, () => me.order.type === 'idle');
    expect(me.order.type).toBe('idle');
    expect(me.x).toBeLessThan(10);
  });
});

describe('guard', () => {
  it('fights an enemy that comes near the post, does not chase it far, and returns', () => {
    const s = testGame();
    const g = addUnit(s, 0, 'rifleman', 15, 10);
    cmd(s, 0, { type: 'guard', unitIds: [g.id], x: 15, y: 10 });
    const e = addUnit(s, 1, 'assault', 22, 10);
    cmd(s, 1, { type: 'move', unitIds: [e.id], x: 19, y: 10 });
    run(s, 20 * 3, () => g.targetId === e.id);
    expect(g.targetId).toBe(e.id);
    // The enemy runs far away: the guard lets it go and walks back.
    cmd(s, 1, { type: 'move', unitIds: [e.id], x: 38, y: 10 });
    run(s, 20 * 15);
    expect(g.targetId).toBeNull();
    expect(Math.abs(g.x - 15) + Math.abs(g.y - 10)).toBeLessThan(1.5);
  });

  it('can guard a capture point; bad arguments are refused', () => {
    const s = testGame();
    const g = addUnit(s, 0, 'rifleman', 15, 10);
    expect(cmd(s, 0, { type: 'guard', unitIds: [g.id], pointId: s.points[0]!.id }).ok).toBe(true);
    expect(g.order.type).toBe('guard');
    expect(cmd(s, 0, { type: 'guard', unitIds: [g.id], pointId: 9999 })).toMatchObject({ ok: false, reason: 'TARGET_INVALID' });
    expect(cmd(s, 0, { type: 'guard', unitIds: [g.id] })).toMatchObject({ ok: false, reason: 'BAD_ARGS' });
  });
});
