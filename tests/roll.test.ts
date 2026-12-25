// v0.59: a dodge roll (nothing hurts the hero mid-roll), blows called off when their caster is
// knocked back or stunned, and bugs that no longer stand still while they are being shot.
import { describe, expect, it } from 'vitest';
import { applyCommand, createMission, observe, step, CREATURE_SEAT, ROLL, ROLL_TICKS, type GameState, type Level, type Unit } from '../src/sim/index';
import { SQUAD_CONTENT } from '../src/content/squad';
import { createUnit } from '../src/sim/entities';
import { applyDamage, useSkill } from '../src/sim/heroes';
import { clearShot, runEffects } from '../src/sim/effects';

const YARD: Level = {
  name: 'yard', hero: 'trooper_follow', creatures: {}, respawn: 5, switchHold: 2, bombHold: 2, bombTimer: 60,
  reach: { switch: 1.3, bomb: 1.6, extract: 3 },
  steps: [{ do: 'extract' }],
  layout: [
    '########################################',
    '#12....................................#',
    '#34....................................#',
    '#......................................#',
    '#......................................#',
    '#......................................#',
    '#......................................#',
    '#.....................................X#',
    '########################################',
  ],
};
const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const run = (s: GameState, n: number) => { for (let i = 0; i < n; i++) step(s); };
const fresh = () => {
  const s = createMission(YARD, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
  s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
  for (const p of [1, 2, 3]) { const h = hero(s, p); h.x = 2; h.y = 1.5; }
  return s;
};

describe('dodge roll', () => {
  it('dives the way asked, nothing hurts it on the way, then waits for its cooldown', () => {
    const s = fresh();
    const h = hero(s, 0);
    h.x = 10; h.y = 4;
    const bug = createUnit(s, CREATURE_SEAT, 'swarmer', 30, 4);
    expect(applyCommand(s, 0, { type: 'roll', dx: 1, dy: 0 })).toEqual({ ok: true });
    expect(observe(s, 0).units.find((u) => u.id === h.id)!.rolling).toBe(true);
    const hp = h.hp;
    applyDamage(s, h, 300, bug);
    expect(h.hp).toBe(hp);
    run(s, ROLL_TICKS + 1);
    expect(h.x).toBeCloseTo(10 + ROLL.distance, 1);
    expect(applyCommand(s, 0, { type: 'roll', dx: 1, dy: 0 })).toEqual({ ok: false, reason: 'ON_COOLDOWN' });
    expect(observe(s, 0).hero!.rollIn).toBeGreaterThan(0);
    run(s, Math.round(ROLL.cooldown * 20));
    applyDamage(s, h, 100, bug);
    expect(h.hp).toBeLessThan(hp);
    expect(applyCommand(s, 0, { type: 'roll', dx: 0, dy: 0 })).toEqual({ ok: true }); // no way given: the way it faces
  });

  it('not while stunned, down or carrying', () => {
    const s = fresh();
    const h = hero(s, 0);
    h.buffs.push({ skill: 'status:stun', until: s.tick + 20, p: { stun: 1 } });
    expect(applyCommand(s, 0, { type: 'roll', dx: 1, dy: 0 })).toEqual({ ok: false, reason: 'STUNNED' });
    h.buffs = [];
    h.carrying = 1;
    expect(applyCommand(s, 0, { type: 'roll', dx: 1, dy: 0 })).toEqual({ ok: false, reason: 'CARRYING' });
  });

  it('held fast in a web: walking does nothing, a roll tears free and carries it out (v0.60.4)', () => {
    const s = fresh();
    const h = hero(s, 0);
    const web = () => { if (!h.buffs.some((b) => b.p.root) && (h.guardUntil ?? 0) <= s.tick && Math.abs(h.x - x0) < 1.4) h.buffs.push({ skill: 'status:root', until: s.tick + 12, p: { root: 1 } }); };
    const x0 = h.x;
    h.buffs.push({ skill: 'status:root', until: s.tick + 12, p: { root: 1 } });
    applyCommand(s, 0, { type: 'steer', unitIds: [h.id], dx: 1, dy: 0 });
    for (let i = 0; i < 30; i++) { web(); step(s); } // the web keeps holding while it stands in it
    expect(Math.abs(h.x - x0)).toBeLessThan(0.05);
    expect(applyCommand(s, 0, { type: 'roll', dx: 1, dy: 0 })).toEqual({ ok: true });
    expect(h.buffs.some((b) => b.p.root)).toBe(false);
    for (let i = 0; i < ROLL_TICKS + 4; i++) { web(); step(s); }
    expect(h.x - x0).toBeGreaterThan(1.4); // past the web's edge
    expect(h.buffs.some((b) => b.p.root)).toBe(false);
  });
});

describe('a blow called off', () => {
  it("knocked back while winding up its slam: the slam and its warning are gone (it lingered before)", () => {
    const s = fresh();
    const h = hero(s, 0);
    h.x = 10; h.y = 4;
    const brute = createUnit(s, CREATURE_SEAT, 'brute', 12, 4);
    brute.post = { x: 12, y: 4 };
    let tries = 0;
    while (!s.pending.some((p) => p.casterId === brute.id) && tries++ < 200) step(s);
    expect(s.pending.some((p) => p.casterId === brute.id)).toBe(true);
    expect(observe(s, 0).pending.some((p) => p.skill === 'maul_slam')).toBe(true);
    runEffects(s, { owner: 0, casterId: h.id, skill: 'test', x: h.x, y: h.y, dx: 1, dy: 0, px: brute.x, py: brute.y, range: 5, target: brute }, [{ do: 'knockback', distance: 2, time: 0.2 }]);
    expect(s.pending.some((p) => p.casterId === brute.id)).toBe(false);
    const hp = h.hp;
    run(s, 25);
    expect(h.hp).toBeGreaterThan(hp - 100); // no slam (120); a bite at most
  });

  it('a lob already in the air still lands', () => {
    const s = fresh();
    const spit = createUnit(s, CREATURE_SEAT, 'spitter', 12, 4);
    s.pending.push({ id: 999, kind: 'lob', owner: CREATURE_SEAT, casterId: spit.id, skill: 'acid_spit', at: s.tick + 10, x: 8, y: 4, dx: -1, dy: 0, px: 8, py: 4, range: 9, born: s.tick, effects: [] });
    runEffects(s, { owner: 0, casterId: hero(s, 0).id, skill: 'test', x: 10, y: 4, dx: 1, dy: 0, px: 12, py: 4, range: 5, target: spit }, [{ do: 'knockback', distance: 2, time: 0.2 }]);
    expect(s.pending.some((p) => p.id === 999)).toBe(true);
  });
});

describe('bugs being shot do not stand there', () => {
  it('a lone swarmer that sees who is shooting it charges instead of backing into a corner', () => {
    const s = fresh();
    const h = hero(s, 0);
    h.x = 20; h.y = 4;
    const bug = createUnit(s, CREATURE_SEAT, 'swarmer', 27, 4);
    bug.hp = 1e5;
    run(s, 12);
    applyDamage(s, bug, 10, h);
    run(s, 15);
    expect(bug.x).toBeLessThan(25);
  });

  it('a brute shot from far beyond its room keeps coming while the shots keep coming (it stopped at twice its room)', () => {
    const s = fresh();
    const h = hero(s, 0);
    h.x = 4; h.y = 4;
    const brute = createUnit(s, CREATURE_SEAT, 'brute', 34, 4);
    brute.post = { x: 34, y: 4 };
    brute.hp = 1e6;
    const R = SQUAD_CONTENT.units.brute!.creature!.guard!;
    for (let i = 0; i < 8 * 20; i++) { if (i % 20 === 0) applyDamage(s, brute, 1, h); step(s); }
    expect(brute.x).toBeLessThan(34 - 2 * R - 2);
  });
});
describe('a stinger with no line to whoever shoots it', () => {
  it('goes round the cover for an angle instead of standing there', () => {
    const lvl: Level = { ...YARD, layout: YARD.layout.map((r, y) => (y === 4 ? r.slice(0, 18) + 'cc' + r.slice(20) : r)) };
    const s = createMission(lvl, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
    s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
    for (const p of [1, 2, 3]) { const h = hero(s, p); h.x = 2; h.y = 1.5; }
    const h = hero(s, 0);
    h.x = 19; h.y = 6.6; // behind the cover (not leaning over it)
    const st = createUnit(s, CREATURE_SEAT, 'stinger', 19, 1.5);
    st.hp = 1e5;
    for (let i = 0; i < 60; i++) { if (i % 10 === 0) applyDamage(s, st, 1, h); step(s); }
    expect(clearShot(s, st.x, st.y, h.x, h.y, undefined, true)).toBe(true);
  });
});
void useSkill;
