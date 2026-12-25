import { describe, expect, it } from 'vitest';
import { applyCommand, createMission, observe, step, CREATURE_SEAT, type GameState, type Unit } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';
import { createUnit } from '../src/sim/entities';

/** The first level without its creatures (so only what a test adds can hurt the squad). */
function quiet(): GameState {
  const s = createMission(HIVE_LEVEL, SQUAD_CONTENT);
  s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
  return s;
}
const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const obj = (s: GameState, kind: string) => s.mission!.objectives.filter((o) => o.kind === kind);
const put = (u: Unit, at: { x: number; y: number }) => { u.x = at.x; u.y = at.y; };
const run = (s: GameState, ticks: number) => { for (let i = 0; i < ticks; i++) step(s); };

describe('squad mission', () => {
  it('starts with four heroes on one team, the creatures on another, doors shut', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT);
    expect(s.players.map((p) => p.team)).toEqual([0, 0, 0, 0, 1]);
    expect([0, 1, 2, 3].map((p) => hero(s, p).type)).toEqual(Array(4).fill(HIVE_LEVEL.hero));
    expect(s.mission!.phase).toBe('door');
    expect(obj(s, 'switch')).toHaveLength(2);
    expect(s.props.filter((p) => p.type === 'door').length).toBeGreaterThan(0);
    const o = observe(s, 2);
    expect(o.allies).toEqual([0, 1, 2, 3]);
    expect(o.mission!.objectives.filter((x) => x.active).map((x) => x.kind)).toEqual(['switch', 'switch']);
  });

  it('one switch alone does nothing; both held together open the doors', () => {
    const s = quiet();
    const [a, b] = obj(s, 'switch');
    expect(applyCommand(s, 0, { type: 'interact', objectiveId: a!.id })).toEqual({ ok: true });
    put(hero(s, 0), a!);
    run(s, 80);
    expect(a!.progress).toBe(0);
    expect(s.mission!.phase).toBe('door');
    applyCommand(s, 1, { type: 'interact', objectiveId: b!.id });
    put(hero(s, 1), b!);
    run(s, a!.hold + 2);
    expect(s.mission!.phase).toBe('bomb');
    expect(s.props.some((p) => p.type === 'door')).toBe(false);
  });

  it('the bomb: getting hit slows the work to half speed a moment (v0.48: it used to stop); planting starts the clock; everyone out wins', () => {
    const s = quiet();
    for (const o of obj(s, 'switch')) o.done = true;
    s.mission!.phase = 'bomb';
    s.mission!.step = 1;
    const bomb = obj(s, 'bomb')[0]!;
    // Not yet: the way out only counts after planting.
    expect(applyCommand(s, 2, { type: 'interact', objectiveId: obj(s, 'extract')[0]!.id })).toEqual({ ok: false, reason: 'NOT_NOW' });
    const h = hero(s, 2);
    put(h, bomb);
    applyCommand(s, 2, { type: 'interact', objectiveId: bomb.id });
    run(s, 30);
    const done = bomb.progress;
    expect(done).toBeGreaterThan(20);
    h.hp -= 50; // hit
    run(s, 1);
    expect(observe(s, 0).mission!.objectives.find((o) => o.id === bomb.id)!.slowed).toBe(true);
    const at = bomb.progress;
    run(s, 20);
    expect(h.order.type).toBe('interact'); // still at it
    expect(bomb.progress - at).toBe(10); // half speed
    run(s, 20);
    expect(observe(s, 0).mission!.objectives.find((o) => o.id === bomb.id)!.slowed).toBeUndefined();
    expect(bomb.progress - at).toBe(26); // 1.5 s at half speed (15 of 29 ticks), then full speed (11)
    void done;
    run(s, bomb.hold);
    expect(s.mission!.phase).toBe('extract');
    expect(observe(s, 0).mission!.bombIn).toBeGreaterThan(50);
    const exit = obj(s, 'extract')[0]!;
    for (const p of [0, 1, 2, 3]) put(hero(s, p), { x: exit.x + (p % 2) * 0.9, y: exit.y + Math.floor(p / 2) * 0.9 });
    run(s, 2);
    expect(s.mission!.phase).toBe('won');
    expect(s.over).toBe(true);
  });

  it('too slow getting out: lost when the bomb goes off', () => {
    const s = quiet();
    s.mission!.phase = 'extract';
    s.mission!.step = 2;
    s.mission!.bombAt = s.tick + 10;
    run(s, 12);
    expect(s.mission!.phase).toBe('lost');
  });

  it('a fallen hero comes back next to a teammate; all down at once loses', () => {
    // (No going down first: tests/downed.test.ts has that.)
    const s = quiet();
    s.mission!.downed = undefined;
    const h0 = hero(s, 0);
    h0.hp = 0;
    run(s, 2);
    expect(observe(s, 1).mission!.returning.map((r) => r.player)).toEqual([0]);
    run(s, s.mission!.respawn + 2);
    const back = hero(s, 0);
    expect(back.hp).toBeGreaterThan(0);
    const mates = [1, 2, 3].map((p) => hero(s, p));
    expect(Math.min(...mates.map((m) => Math.hypot(m.x - back.x, m.y - back.y)))).toBeLessThan(3);
    for (const p of [0, 1, 2, 3]) hero(s, p).hp = 0;
    run(s, 2);
    expect(s.mission!.phase).toBe('lost');
  });

  it('creatures fight the squad', () => {
    const s = quiet();
    const h = hero(s, 0);
    const c = createUnit(s, CREATURE_SEAT, HIVE_LEVEL.creatures.m!, h.x + 3, h.y);
    c.stance = 'aggressive';
    c.hp = 400; // lasts long enough to get shots in
    const squadHp = () => [0, 1, 2, 3].reduce((a, p) => a + hero(s, p).hp, 0);
    const hp0 = squadHp();
    run(s, 100);
    expect(squadHp()).toBeLessThan(hp0); // it got shots in
    expect(s.units.some((u) => u.id === c.id)).toBe(false); // and the squad shot back
  });
});
