// The lane game as a hero lane game (v0.64, docs/hero-lanes.md): three heroes a side with the
// player's pick in the first seat, waves of three in front and three behind in rows across the
// lane with a siege machine every third, each hero's own basic attack and way of moving, the
// scripted heroes using the new kits, and what the screen reads from the content (which key a
// skill is on, the shape it will hit, whose shots it draws as bolts, the scoreboard).
import { describe, expect, it } from 'vitest';
import { alongLane, applyCommand, createLanes, laneRoster, observe, step, TICK_RATE, type GameState, type Unit } from '../src/sim/index';
import { createUnit } from '../src/sim/entities';
import { maxHp } from '../src/sim/heroes';
import { LANES_CONTENT as C, LANE_LEVELS } from '../src/content/lanes';
import { LocalAgents } from '../src/bots/local';
import { heroReach, type LaneBot } from '../src/bots/lane-orders';
import { aimShape, keyOf, kitNumbers, kitSlots, HERO_HELP, SKILL_HELP } from '../src/client/lane-kit';
import { LaneShots, laneScoreHtml, laneXpFor } from '../src/client/lane-draw';
import { LANE_BUILDINGS, LANE_HEROES, LANE_TALL, LANE_TROOPS } from '../src/art/lane-models';
import { BUDGETS, build, check, modelStats, THREE } from '../src/art/rig';

const LEVEL = LANE_LEVELS[0]!.level;
const game = (pick?: string, humans: number[] = [0], seed = 1): GameState => createLanes(LEVEL, C, seed, humans, pick);
const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const run = (s: GameState, ticks: number) => { for (let i = 0; i < ticks; i++) step(s); };
/** A quiet spot in the middle pass with one hero standing in it, hands off. */
function arena(pick: string): { s: GameState; h: Unit; foe: (x: number, y: number, type?: string) => Unit } {
  const s = game(pick);
  s.lanes!.nextWave = 1e9;
  const h = hero(s, 0);
  h.x = 36; h.y = 20;
  applyCommand(s, 0, { type: 'steer', unitIds: [h.id], dx: 0, dy: 0, autoFire: false });
  const foe = (x: number, y: number, type = 'lane_siege') => { const u = createUnit(s, s.lanes!.sides[1].army, type, x, y); u.stance = 'hold'; u.cooldown = 1e9; return u; };
  return { s, h, foe };
}

describe('who plays what', () => {
  it('each side has the level\'s three heroes, the same in the same places; the pick goes to the first seat', () => {
    expect(laneRoster(LEVEL)).toEqual(['longshot', 'bulwark', 'emberseer']);
    expect(laneRoster(LEVEL, 'emberseer')).toEqual(['emberseer', 'bulwark', 'longshot']);
    expect(laneRoster(LEVEL, 'nobody')).toEqual(['longshot', 'bulwark', 'emberseer']);
    const s = game('bulwark');
    expect([0, 1, 2].map((p) => hero(s, p).type)).toEqual(['bulwark', 'longshot', 'emberseer']);
    expect([3, 4, 5].map((p) => hero(s, p).type)).toEqual(['bulwark', 'longshot', 'emberseer']);
    expect(observe(s, 0).lanes!.roster).toEqual(['bulwark', 'longshot', 'emberseer']);
    // Three different bodies: the bulky one has the most health and is the slowest.
    expect(C.units.bulwark!.hp).toBeGreaterThan(C.units.longshot!.hp * 1.5);
    expect(C.units.bulwark!.speed).toBeLessThan(C.units.longshot!.speed);
    // Each has a basic attack, three abilities and an ultimate that comes at level 4, and three talents at each of five levels.
    for (const id of laneRoster(LEVEL)) {
      const h = C.heroes[id]!;
      expect(h.skills.length, id).toBe(5);
      expect(h.skills.filter((k) => C.skills[k]!.weapon).length, id).toBe(1);
      expect(C.skills[h.skills[4]!]!.unlock, id).toBe(4);
      expect(Object.values(h.talents).map((t) => t.length), id).toEqual([3, 3, 3, 3, 3]);
      expect(HERO_HELP[id], id).toBeTruthy();
      for (const k of h.skills) { expect(SKILL_HELP[k], k).toBeTruthy(); expect(C.skills[k]!.color, k).toMatch(/^#[0-9a-f]{6}$/); }
    }
  });
});

describe('a wave', () => {
  it('is three hand-to-hand troops in front and three shooters behind, on every lane for both sides; every third brings one siege machine', () => {
    const s = game(undefined, []);
    const l = s.lanes!;
    while (l.wave < 1) step(s);
    for (const side of [0, 1])
      for (let lane = 0; lane < l.lanes.length; lane++) {
        const mine = s.units.filter((u) => u.owner === l.sides[side]!.army && u.lane === lane);
        expect(mine.filter((u) => u.type === 'lane_blade').length).toBe(3);
        expect(mine.filter((u) => u.type === 'lane_gunner').length).toBe(3);
        expect(mine.length).toBe(6);
      }
    // Front row ahead of the back row, measured along the lane they walk.
    const path = l.lanes[0]!.path;
    const at = (u: Unit) => alongLane(path, u).at;
    const ours = s.units.filter((u) => u.owner === l.sides[0].army && u.lane === 0);
    const front = ours.filter((u) => u.type === 'lane_blade').map(at), back = ours.filter((u) => u.type === 'lane_gunner').map(at);
    run(s, 4 * TICK_RATE);
    expect(Math.min(...ours.filter((u) => u.type === 'lane_blade').map(at))).toBeGreaterThan(Math.max(...ours.filter((u) => u.type === 'lane_gunner').map(at)) + 0.5);
    expect(front.length + back.length).toBe(6);
    while (l.wave < 3) step(s);
    const third = s.units.filter((u) => u.owner === l.sides[0].army && u.lane === 0 && u.type === 'lane_siege');
    expect(third.length).toBe(1);
    expect(C.units.lane_siege!.fromTowers).toBeLessThan(1);
    expect(C.units.lane_blade!.hp).toBeGreaterThan(C.units.lane_gunner!.hp);
    expect(C.units.lane_blade!.damage / C.units.lane_blade!.cooldown).toBeLessThan(C.units.lane_gunner!.damage / C.units.lane_gunner!.cooldown);
  });

  it('marches as a line: on the long leg of the lane the three in front are abreast across it, not in a file', () => {
    const s = game(undefined, []);
    const l = s.lanes!;
    while (l.wave < 1) step(s);
    const front = s.units.filter((u) => u.owner === l.sides[0].army && u.lane === 0 && u.type === 'lane_blade');
    // (Until they are well onto the leg that runs east, before the waves meet.)
    for (let i = 0; i < 40 * TICK_RATE && Math.min(...front.map((u) => u.x)) < 24; i++) step(s);
    const xs = front.map((u) => u.x), ys = front.map((u) => u.y);
    expect(Math.max(...ys) - Math.min(...ys), 'spread across the lane').toBeGreaterThan(1.8);
    expect(Math.max(...xs) - Math.min(...xs), 'level with each other along it').toBeLessThan(1.6);
  });
});

describe('each hero\'s own kit', () => {
  it('a basic attack is one action about once a second, not a stream', () => {
    for (const id of laneRoster(LEVEL)) {
      const w = C.skills[C.heroes[id]!.skills[0]!]!;
      expect(w.cooldown / TICK_RATE, id).toBeGreaterThanOrEqual(0.9);
      expect(w.cooldown / TICK_RATE, id).toBeLessThanOrEqual(1.2);
    }
  });

  it('the hammer hits everything in its arc and shoves it back; nothing behind the hero is touched', () => {
    const { s, h, foe } = arena('bulwark');
    const a = foe(36.6, 21.6), b = foe(35.3, 21.5), behind = foe(36, 18.3);
    const ay = a.y;
    expect(applyCommand(s, 0, { type: 'useSkill', slot: 0, x: 36, y: 26 }).ok).toBe(true);
    run(s, 8);
    expect(maxHp(s, a) - a.hp).toBeCloseTo(C.skills.bw_hammer!.p.damage!, 6);
    expect(maxHp(s, b) - b.hp).toBeCloseTo(C.skills.bw_hammer!.p.damage!, 6);
    expect(behind.hp).toBe(maxHp(s, behind));
    expect(a.y).toBeGreaterThan(ay + 0.1);
    expect(h.hp).toBe(maxHp(s, h));
  });

  it('the bolt bursts: the one it hits takes the bolt and the burst, one standing by it the burst alone', () => {
    const { s, foe } = arena('emberseer');
    const a = foe(36, 24), near = foe(36.8, 24.4);
    applyCommand(s, 0, { type: 'useSkill', slot: 0, x: 36, y: 24 });
    run(s, 14);
    const p = C.skills.es_bolt!.p;
    expect(maxHp(s, a) - a.hp).toBeCloseTo(p.damage! + (p as unknown as { splash: number }).splash, 6);
    expect(maxHp(s, near) - near.hp).toBeCloseTo((p as unknown as { splash: number }).splash, 6);
  });

  it('its own way of moving: the slide and the blink carry the hero; the charge throws back what it runs into and halves what it takes after', () => {
    for (const [id, min] of [['longshot', 3.8], ['emberseer', 4.2]] as const) {
      const { s, h } = arena(id);
      expect(applyCommand(s, 0, { type: 'useSkill', slot: 3, x: 36, y: 10 }).ok, id).toBe(true);
      run(s, 10);
      expect(20 - h.y, id).toBeGreaterThan(min);
    }
    const { s, h, foe } = arena('bulwark');
    const a = foe(36, 25.6);
    applyCommand(s, 0, { type: 'useSkill', slot: 3, x: 36, y: 30 });
    run(s, 12);
    expect(h.y).toBeGreaterThan(24);
    expect(a.hp).toBeLessThan(maxHp(s, a));
    expect(a.y).toBeGreaterThan(25.7);
    expect(observe(s, 0).units.find((u) => u.id === h.id)!.buffs).toContain('status:ward');
    expect(C.statuses.ward!.damageTakenMult).toBe(0.5);
  });

  it('abilities that land after a moment are announced to the other side (a danger area it can walk out of)', () => {
    const { s, foe } = arena('emberseer');
    foe(36, 27);
    applyCommand(s, 0, { type: 'useSkill', slot: 1, x: 36, y: 27 });
    let seen = false;
    for (let i = 0; i < 30 && !seen; i++) { step(s); seen = observe(s, 3).pending.some((p) => p.skill === 'es_fireball' && (p.kind === 'lob' || p.kind === 'area')); }
    expect(seen).toBe(true);
  });
});

describe('scripted heroes with the new kits', () => {
  it('the bulky one fights in its side\'s front row; the ones that shoot stay behind it', () => {
    const s = game(undefined, []);
    const agents = new LocalAgents(s, ['lane', 'lane', 'lane', 'lane', 'lane', 'lane', null, null]);
    for (const a of agents.agents) (a.bot as LaneBot).order = { kind: 'push', lane: 0 };
    let swings = 0, shots = 0;
    for (let i = 0; i < 60 * TICK_RATE; i++) {
      step(s, agents.commands());
      for (const e of s.events) { if (e.fx === 'cast' && e.skill === 'bw_hammer') swings++; if (e.fx === 'cast' && e.skill === 'ls_rifle') shots++; }
    }
    expect(swings, 'hammer swings in the first minute').toBeGreaterThan(4);
    expect(shots, 'rifle shots in the first minute').toBeGreaterThan(4);
    expect(heroReach(observe(s, 1))).toBeLessThan(4);
    expect(heroReach(observe(s, 0))).toBeGreaterThan(6);
  });

  it('use every kind of ability over a game: thrown ones, cones and lines, the stun around itself, their own way of moving, the ultimates', () => {
    const s = game(undefined, [], 2);
    const agents = new LocalAgents(s, ['lane', 'lane', 'lane', 'lane', 'lane', 'lane', null, null]);
    const used = new Set<string>();
    for (let i = 0; i < 9 * 60 * TICK_RATE && !s.over; i++) {
      step(s, agents.commands());
      for (const e of s.events) if (e.fx === 'cast' && e.skill) used.add(e.skill);
    }
    for (const k of ['bw_hammer', 'bw_rend', 'bw_quake', 'ls_rifle', 'ls_pierce', 'ls_snare', 'es_bolt', 'es_fireball', 'es_frost']) expect([...used], k).toContain(k);
    expect(['bw_meteor', 'ls_snipe', 'es_starfall'].some((k) => used.has(k)), 'an ultimate was used').toBe(true);
    expect(['bw_charge', 'ls_slide', 'es_blink'].some((k) => used.has(k)), 'a hero used its own way of moving').toBe(true);
  }, 120_000);
});

describe('what the screen reads from the content', () => {
  it('keys: the basic attack on the left button, then Q, E, Shift and R in the content\'s order', () => {
    const obs = observe(game('longshot'), 0);
    expect(kitSlots(obs)).toEqual([1, 2, 3, 4]);
    expect([0, 1, 2, 3, 4].map((i) => keyOf(obs, i))).toEqual(['左鍵', 'Q', 'E', 'Shift', 'R']);
  });

  it('the mark on the ground is the shape the game hits: an arc, a line, a circle at a point, a circle round the hero, a path', () => {
    const b = observe(game('bulwark'), 0), l = observe(game('longshot'), 0), e = observe(game('emberseer'), 0);
    expect(aimShape(b, 0)).toMatchObject({ shape: 'cone', radius: C.skills.bw_hammer!.p.reach, angle: C.skills.bw_hammer!.p.angle, at: 'caster' });
    expect(aimShape(b, 1)).toMatchObject({ shape: 'line', radius: 6.5, width: 1.7, at: 'caster' });
    expect(aimShape(b, 2)).toMatchObject({ shape: 'circle', radius: 3.2, at: 'caster' });
    expect(aimShape(b, 3)).toMatchObject({ shape: 'dash', radius: 5 });
    expect(aimShape(b, 4)).toMatchObject({ shape: 'circle', radius: 3.6, at: 'point', range: 6 });
    expect(aimShape(l, 1)).toMatchObject({ shape: 'line', radius: 11, at: 'caster' });
    expect(aimShape(l, 2)).toMatchObject({ shape: 'circle', radius: 2.2, at: 'point' });
    expect(aimShape(e, 2)).toMatchObject({ shape: 'cone', radius: 5.2, angle: 80 });
    expect(aimShape(e, 4)).toMatchObject({ shape: 'circle', radius: 3.3, at: 'point' });
    // Every skill has a colour of its own within its hero's kit.
    for (const id of laneRoster(LEVEL)) expect(new Set(C.heroes[id]!.skills.map((k) => C.skills[k]!.color)).size, id).toBe(5);
  });

  it('a talent changes the mark with the skill (the same numbers the game uses)', () => {
    const s = game('emberseer');
    s.players[0]!.hero!.talents.push('es_t_frost_wide', 'es_t_ball_big');
    const obs = observe(s, 0);
    expect(kitNumbers(obs, 'es_frost').length).toBeCloseTo(6.7, 6);
    expect(aimShape(obs, 2)).toMatchObject({ shape: 'cone', radius: 6.7, angle: 100 });
    expect(aimShape(obs, 1)!.radius).toBeCloseTo(C.skills.es_fireball!.p.radius! + 0.7, 6);
  });

  it('bolts: a ranged troop\'s and a tower\'s shots are the lane screen\'s to draw; a hero\'s skills and hand-to-hand blows are not', () => {
    const s = game(undefined, []);
    while (s.lanes!.wave < 1) step(s);
    const obs = observe(s, 0);
    const gunner = obs.units.find((u) => u.type === 'lane_gunner')!, blade = obs.units.find((u) => u.type === 'lane_blade')!;
    const tower = obs.lanes!.structures.find((x) => x.role === 'tower')!;
    const ev = (shooterId: number, more: object = {}) => ({ shooterId, targetId: 1, x1: 0, y1: 0, x2: 1, y2: 1, melee: false, ...more });
    expect(LaneShots.owns(ev(gunner.id), obs)).toBe(true);
    expect(LaneShots.owns(ev(tower.id), obs)).toBe(true);
    expect(LaneShots.owns(ev(blade.id, { melee: true }), obs)).toBe(false);
    expect(LaneShots.owns(ev(hero(s, 0).id), obs)).toBe(false);
    expect(LaneShots.owns(ev(gunner.id, { fx: 'impact' }), obs)).toBe(false);
  });

  it('the scoreboard says each side\'s hero kills, its buildings still standing, and the time; a troop that falls by the hero shows what it was worth', () => {
    const s = game('longshot');
    s.lanes!.nextWave = 1e9;
    run(s, 65 * TICK_RATE);
    s.lanes!.tally.heroes[0] = 2;
    const html = laneScoreHtml(observe(s, 0)).replace(/<[^>]+>/g, '');
    expect(html).toBe('我方 擊倒 2・建築 51:05建築 5・擊倒 0 敵方');
    const h = hero(s, 0);
    h.x = 36; h.y = 20;
    const foe = createUnit(s, s.lanes!.sides[1].army, 'lane_blade', 36, 23);
    foe.stance = 'hold';
    step(s);
    const before = observe(s, 0);
    foe.hp = 0;
    step(s);
    const got = laneXpFor(observe(s, 0), before);
    expect(got.length).toBe(1);
    expect(got[0]!.xp).toBe(Math.round(C.units.lane_blade!.cost * C.heroRules.xpPerCost));
  });
});

describe('the lane game\'s own models', () => {
  it('are sound, signed, and within what a body may cost to draw; every skill\'s clip is there', () => {
    for (const [id, def] of Object.entries({ ...LANE_HEROES, ...LANE_TROOPS, ...LANE_BUILDINGS })) {
      expect(check(def), id).toEqual([]);
      const signed = def as unknown as { by?: string; date?: string };
      expect(signed.by, id).toBeTruthy();
      expect(signed.date, id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    for (const [id, def] of Object.entries(LANE_HEROES)) {
      const st = modelStats(def);
      expect(st.parts, `${id} parts`).toBeLessThanOrEqual(BUDGETS.hero.parts);
      expect(st.triangles, `${id} triangles`).toBeLessThanOrEqual(BUDGETS.hero.triangles);
      for (const k of C.heroes[id]!.skills) expect(Object.keys(def.anims ?? {}), `${id}: the clip for ${k}`).toContain(C.skills[k]!.anim);
      for (const clip of ['idle', 'walk', 'hit', 'stun', 'death']) expect(Object.keys(def.anims ?? {}), `${id}: ${clip}`).toContain(clip);
    }
    for (const [id, def] of Object.entries(LANE_TROOPS)) {
      const st = modelStats(def);
      expect(st.parts, `${id} parts`).toBeLessThanOrEqual(BUDGETS.creature.parts);
      expect(st.triangles, `${id} triangles`).toBeLessThanOrEqual(BUDGETS.creature.triangles);
    }
  });

  it('sizes: a troop stands 50 to 65% of a hero, a tower two and a half heroes or more, the fort taller, the base the tallest', () => {
    const tall = (id: string) => new THREE.Box3().setFromObject(build(LANE_BUILDINGS[id]!, ['#888888', '#555555'], 'toon')).max.y;
    const heroTop = 3.0;
    for (const t of ['lane_blade', 'lane_gunner']) { expect(LANE_TALL[t]! / heroTop, t).toBeGreaterThanOrEqual(0.5); expect(LANE_TALL[t]! / heroTop, t).toBeLessThanOrEqual(0.65); }
    expect(tall('lane_tower') / heroTop).toBeGreaterThanOrEqual(2.49);
    expect(tall('lane_fort')).toBeGreaterThan(tall('lane_tower'));
    expect(tall('lane_base')).toBeGreaterThan(tall('lane_fort'));
  });
});
