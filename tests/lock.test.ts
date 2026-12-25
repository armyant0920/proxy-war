// A hero's attack target (v0.63): the `target` command keeps the main weapon firing at an enemy
// in reach (standing or walking), leads a moving one, lets go on null; a person's hero hit while
// standing still fights back by itself until it walks.
import { describe, expect, it } from 'vitest';
import { applyCommand, createLanes, observe, step, TICK_RATE, type GameState, type Unit } from '../src/sim/index';
import { createUnit } from '../src/sim/entities';
import { maxHp } from '../src/sim/heroes';
import { LANES_CONTENT, LANE_LEVELS } from '../src/content/lanes';

const RANGE = LANES_CONTENT.skills.ls_rifle!.range;
const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const run = (s: GameState, ticks: number): void => { for (let i = 0; i < ticks; i++) step(s); };

/** Our hero in the middle pass (away from every building), standing still on the controls; no waves. */
function field(humans: number[] = [0]) {
  const s = createLanes(LANE_LEVELS[0]!.level, LANES_CONTENT, 1, humans);
  s.lanes!.nextWave = 1e9;
  const h = hero(s, 0);
  h.x = 36;
  h.y = 16;
  applyCommand(s, 0, { type: 'steer', unitIds: [h.id], dx: 0, dy: 0, autoFire: false });
  /** An enemy troop that stands where it is put and does not hit back. */
  const dummy = (x: number, y: number, type = 'lane_siege'): Unit => {
    const u = createUnit(s, s.lanes!.sides[1].army, type, x, y);
    u.stance = 'hold';
    u.cooldown = 1e9;
    step(s); // (seen from the next step on)
    return u;
  };
  return { s, h, dummy };
}

describe('the target command', () => {
  it('keeps the rifle firing at the target while it is in reach, with no more input', () => {
    const { s, h, dummy } = field();
    const foe = dummy(36, 16 + RANGE - 1);
    expect(applyCommand(s, 0, { type: 'target', targetId: foe.id }).ok).toBe(true);
    expect(observe(s, 0).units.find((u) => u.id === h.id)!.lock).toEqual({ id: foe.id, own: true });
    run(s, 2 * TICK_RATE);
    const shots = (maxHp(s, foe) - foe.hp) / LANES_CONTENT.skills.ls_rifle!.p.damage!;
    expect(shots).toBeGreaterThanOrEqual(2); // one aimed shot about once a second (v0.64)
    // The other side does not see whom it is locked on.
    expect(observe(s, 3).units.find((u) => u.id === h.id)?.lock).toBeUndefined();
  });

  it('waits while the target is out of reach, fires again when the hero walks into reach, and goes on firing while it walks', () => {
    const { s, h, dummy } = field();
    const foe = dummy(36, 16 + RANGE + 2);
    applyCommand(s, 0, { type: 'target', targetId: foe.id });
    run(s, TICK_RATE);
    expect(foe.hp).toBe(maxHp(s, foe));
    expect(h.lock?.id).toBe(foe.id);
    applyCommand(s, 0, { type: 'steer', unitIds: [h.id], dx: 0, dy: 1, autoFire: false });
    run(s, 2 * TICK_RATE);
    expect(foe.hp).toBeLessThan(maxHp(s, foe));
    expect(h.lock?.own).toBe(true);
  });

  it('lets go on null, when the target falls, and refuses a friend or something out of sight', () => {
    const { s, h, dummy } = field();
    const foe = dummy(36, 20);
    applyCommand(s, 0, { type: 'target', targetId: foe.id });
    expect(applyCommand(s, 0, { type: 'target', targetId: null }).ok).toBe(true);
    expect(h.lock).toBeUndefined();
    run(s, TICK_RATE);
    expect(foe.hp).toBe(maxHp(s, foe));
    applyCommand(s, 0, { type: 'target', targetId: foe.id });
    foe.hp = 0;
    run(s, 2);
    expect(h.lock).toBeUndefined();
    expect(applyCommand(s, 0, { type: 'target', targetId: hero(s, 1).id })).toEqual({ ok: false, reason: 'TARGET_INVALID' });
    const hidden = dummy(60, 36.5);
    expect(applyCommand(s, 0, { type: 'target', targetId: hidden.id })).toEqual({ ok: false, reason: 'TARGET_INVALID' });
    expect(applyCommand(s, 0, { type: 'target', targetId: 'x' as unknown as number })).toEqual({ ok: false, reason: 'BAD_ARGS' });
  });

  it('leads a target walking across its line of fire', () => {
    const { s, h, dummy } = field();
    // On the north lane, a troop crossing in front a good way out: shots aimed at where it is would fall behind it.
    h.x = 35;
    h.y = 4.5;
    const foe = dummy(31, 9.5, 'lane_blade');
    foe.order = { type: 'move', x: 40, y: 9.5 };
    applyCommand(s, 0, { type: 'target', targetId: foe.id });
    run(s, 2 * TICK_RATE);
    expect(maxHp(s, foe) - foe.hp).toBeGreaterThanOrEqual(2 * LANES_CONTENT.skills.ls_rifle!.p.damage!);
  });

  it('works on a building: the rifle fires at an enemy tower in reach', () => {
    const { s, h } = field();
    const st = s.lanes!.structures.find((x) => x.side === 1 && x.role === 'tower' && x.lane === 0)!;
    const tower = s.buildings.find((b) => b.id === st.id)!;
    h.x = tower.tx - (RANGE - 1);
    h.y = tower.ty - 1;
    step(s);
    expect(applyCommand(s, 0, { type: 'target', targetId: tower.id }).ok).toBe(true);
    const full = tower.hp;
    run(s, TICK_RATE);
    expect(tower.hp).toBeLessThan(full);
  });
});

describe('fighting back with no input', () => {
  it('a person\'s hero hit while standing still takes its attacker as target by itself, and drops it when it walks', () => {
    const { s, h } = field();
    const foe = createUnit(s, s.lanes!.sides[1].army, 'lane_gunner', 36, 20);
    foe.stance = 'hold';
    run(s, TICK_RATE);
    expect(h.lock).toMatchObject({ id: foe.id, own: false });
    expect(foe.hp).toBeLessThan(maxHp(s, foe));
    applyCommand(s, 0, { type: 'steer', unitIds: [h.id], dx: 0, dy: -1, autoFire: false });
    step(s);
    expect(h.lock).toBeUndefined();
  });

  it('a target the player chose is kept when the hero is hit by something else, and while it walks', () => {
    const { s, h, dummy } = field();
    const chosen = dummy(33, 20);
    const other = createUnit(s, s.lanes!.sides[1].army, 'lane_gunner', 37, 20);
    other.stance = 'hold';
    applyCommand(s, 0, { type: 'target', targetId: chosen.id });
    run(s, 2 * TICK_RATE);
    expect(h.lock).toMatchObject({ id: chosen.id, own: true });
    expect(other.hp).toBe(maxHp(s, other));
  });
});
