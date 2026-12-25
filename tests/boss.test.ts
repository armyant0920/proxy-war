import { describe, expect, it } from 'vitest';
import { applyCommand, createMission, observe, step, CREATURE_SEAT, type GameState, type Level, type Unit } from '../src/sim/index';
import { SQUAD_CONTENT } from '../src/content/squad';
import { createUnit } from '../src/sim/entities';
import { applyDamage } from '../src/sim/heroes';
import { squadCommands } from '../src/bots/squad';

// An empty arena: four heroes and the titan (v0.55.2).
const ARENA: Level = {
  name: 'arena', hero: 'trooper_follow', creatures: { T: 'titan' }, respawn: 5, switchHold: 2, bombHold: 2, bombTimer: 60,
  reach: { switch: 1.3, bomb: 1.6, extract: 3 },
  steps: [{ do: 'hunt', target: 'T' }],
  layout: [
    '####################',
    '#12................#',
    '#34................#',
    '#..................#',
    '#.........T........#',
    '#..................#',
    '#..................#',
    '####################',
  ],
};

const titan = (s: GameState): Unit => s.units.find((u) => u.type === 'titan')!;
const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const run = (s: GameState, n: number) => { for (let i = 0; i < n; i++) step(s); };

describe('the titan: a hard front, a soft back', () => {
  it('a hit from in front counts for little, one in the back for more, from the side as it is', () => {
    const s = createMission(ARENA, SQUAD_CONTENT);
    const t = titan(s);
    t.face = { x: 1, y: 0 };
    const at = (dx: number, dy: number) => { const h = hero(s, 0); h.x = t.x + dx; h.y = t.y + dy; return h; };
    const hit = (h: Unit) => { const before = t.hp; applyDamage(s, t, 100, h); return before - t.hp; };
    expect(hit(at(3, 0))).toBeCloseTo(15);
    expect(hit(at(-3, 0))).toBeCloseTo(175);
    expect(hit(at(0, 3))).toBeCloseTo(100);
  });

  it('turns toward its target slowly, and not at all while stunned', () => {
    const s = createMission(ARENA, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
    s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT || u.type === 'titan');
    const t = titan(s);
    t.face = { x: 1, y: 0 };
    const h = hero(s, 0);
    h.x = t.x - 8; h.y = t.y; // out of its reach: it walks over, turning as it goes
    t.targetId = h.id;
    run(s, 5);
    expect(t.face.x).toBeGreaterThan(0); // a quarter second: still mostly the other way
    run(s, 50);
    // About its turn time (2.5 s): round to face the hero.
    const l = Math.hypot(h.x - t.x, h.y - t.y);
    expect((t.face.x * (h.x - t.x) + t.face.y * (h.y - t.y)) / l).toBeGreaterThan(0.95);
    t.face = { x: 1, y: 0 };
    t.buffs.push({ skill: 'test', until: s.tick + 40, p: { stun: 1 } } as unknown as Unit['buffs'][number]);
    run(s, 20);
    expect(t.face.x).toBeCloseTo(1);
  });

  it('as its hp falls it calls others round it, once per mark', () => {
    const s = createMission(ARENA, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
    const t = titan(s);
    const count = () => s.units.filter((u) => u.owner === CREATURE_SEAT && u.type !== 'titan').length;
    const full = SQUAD_CONTENT.units.titan!.hp;
    t.hp = full * 0.6;
    run(s, 1);
    expect(count()).toBe(6);
    run(s, 1);
    expect(count()).toBeLessThanOrEqual(6);
    t.hp = full * 0.3;
    run(s, 1);
    expect(s.units.filter((u) => u.type === 'spitter').length).toBe(3);
  });

  it('the scripted squad brings it down by going round it', () => {
    const s = createMission(ARENA, SQUAD_CONTENT, 2, []);
    // Four first-level heroes (no upgrades, magazines to reload) against its 20000 hp: a long fight.
    for (let t = 0; t < 20 * 480 && !s.over; t++) {
      if (t % 10 === 0) for (const seat of [0, 1, 2, 3]) for (const c of squadCommands(observe(s, seat), seat)) applyCommand(s, seat, c);
      step(s);
    }
    expect(s.mission!.phase).toBe('won');
    expect(s.tick).toBeGreaterThan(20 * 30); // a real fight, not a walk-over
  }, 20000);
});
