// Supplies on the ground (v0.60.2): a level says which layout marks lay which kind; a first-aid
// kit heals whoever is hurt and is left alone by whoever is not.
import { describe, expect, it } from 'vitest';
import { createMission, step, CREATURE_SEAT, type GameState, type Level, type Unit } from '../src/sim/index';
import { SQUAD_CONTENT, squadLevel } from '../src/content/squad';

const YARD: Level = {
  name: 'yard', hero: 'trooper_follow', creatures: {}, respawn: 5, switchHold: 2, bombHold: 2, bombTimer: 60,
  reach: { switch: 1.3, bomb: 1.6, extract: 3 },
  steps: [{ do: 'extract' }],
  supplies: { W: 'arms', A: 'aid' },
  layout: [
    '##############################',
    '#12..........................#',
    '#34.......A.........W........#',
    '#............................#',
    '#...........................X#',
    '##############################',
  ],
};
const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const fresh = (level = YARD) => {
  const s = createMission(level, SQUAD_CONTENT, 1, [0]);
  s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
  return s;
};

describe('supplies a level lays out', () => {
  it('each mark lays its kind; a level that says nothing still has weapon crates on W', () => {
    const s = fresh();
    expect(s.mission!.pickups!.map((k) => k.kind).sort()).toEqual(['aid', 'arms']);
    const { supplies: _none, ...plain } = YARD;
    const old = fresh({ ...plain, layout: YARD.layout.map((r) => r.replace('A', '.')) });
    expect(old.mission!.pickups!.map((k) => k.kind)).toEqual(['arms']);
  });

  it('a first-aid kit: someone unhurt walks over it and it stays; someone hurt takes it and gets life back', () => {
    const s = fresh();
    const kit = s.mission!.pickups!.find((k) => k.kind === 'aid')!;
    const h = hero(s, 0);
    h.x = kit.x; h.y = kit.y;
    step(s);
    expect(s.mission!.pickups!.some((k) => k.id === kit.id)).toBe(true);
    const full = h.hp;
    h.hp = full * 0.3;
    step(s);
    expect(s.mission!.pickups!.some((k) => k.id === kit.id)).toBe(false);
    expect(h.hp).toBeCloseTo(full * 0.7, 0);
    expect(s.mission!.taken).toMatchObject({ by: 0, kind: 'aid' });
  });

  it('the one-round level has first-aid kits', () => {
    const s = createMission(squadLevel('arcade')!.level, SQUAD_CONTENT, 3, [0]);
    expect(s.mission!.pickups!.filter((k) => k.kind === 'aid').length).toBeGreaterThanOrEqual(5);
    expect(s.mission!.pickups!.filter((k) => k.kind === 'arms').length).toBeGreaterThanOrEqual(3);
  });
});

describe('supplies: a level that asks for something that is not there', () => {
  it('is refused with what is wrong', () => {
    expect(() => createMission({ ...YARD, supplies: { A: 'rocks' } }, SQUAD_CONTENT, 1, [0])).toThrow(/not a prop with a drop/);
    expect(() => createMission({ ...YARD, supplies: { AB: 'aid' } }, SQUAD_CONTENT, 1, [0])).toThrow(/one character/);
  });
});
