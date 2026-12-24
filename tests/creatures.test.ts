import { describe, expect, it } from 'vitest';
import { applyCommand, createMission, observe, step, CREATURE_SEAT, type GameState, type Level, type Unit } from '../src/sim/index';
import { SQUAD_CONTENT } from '../src/content/squad';
import classicHive from './fixtures/hive-classic.json';

// How creatures behave is tested on a level of its own (the first level as it was before the
// campaign reworked it, v0.60): the campaign's levels can then change without these moving.
const HIVE_LEVEL = classicHive as unknown as Level;
import { createUnit } from '../src/sim/entities';
import { placeProp } from '../src/sim/effects';

/** The first level emptied of creatures, no waves or hunter unless a test turns them on. */
function empty(): GameState {
  const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0, 1, 2, 3]); // nobody on instincts: heroes stand still
  s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
  s.mission!.waves = null;
  s.mission!.boss = null;
  return s;
}
const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const run = (s: GameState, ticks: number) => { for (let i = 0; i < ticks; i++) step(s); };
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** Heroes out of the way (far corner), except seat 0 at `at`, facing `face`. */
function only(s: GameState, at: { x: number; y: number }, face = { x: 1, y: 0 }): Unit {
  for (const p of [1, 2, 3]) { const h = hero(s, p); h.x = 2.5 + p; h.y = 27.5; }
  const h = hero(s, 0);
  h.x = at.x; h.y = at.y; h.fx = face.x; h.fy = face.y;
  h.hp = 100000; // a test dummy that holds its fire
  h.order = { type: 'steer', dx: 0, dy: 0, ax: face.x, ay: face.y, autoFire: false };
  return h;
}
const creature = (s: GameState, type: string, x: number, y: number) => {
  const u = createUnit(s, CREATURE_SEAT, type, x, y);
  u.stance = 'aggressive';
  return u;
};

describe('creatures', () => {
  it('swarm: one alone falls back when it sees a hero; a pack charges together', () => {
    const s = empty();
    const h = only(s, { x: 16.5, y: 8.5 });
    const lone = creature(s, 'swarmer', 23.5, 8.5);
    const d0 = dist(lone, h);
    run(s, 40);
    expect(dist(lone, h)).toBeGreaterThan(d0); // backed off instead of running in alone
    const t = empty();
    const h2 = only(t, { x: 16.5, y: 8.5 });
    const pack = [0, 1, 2, 3].map((i) => creature(t, 'swarmer', 23.5 + (i % 2) * 0.8, 8.2 + Math.floor(i / 2) * 0.8));
    run(t, 40);
    expect(pack.every((u) => u.mode === 'rush')).toBe(true);
    expect(Math.min(...pack.filter((u) => u.hp > 0).map((u) => dist(u, h2)))).toBeLessThan(3);
  });

  it('spitter: keeps its distance and lobs acid that hurts and slows', () => {
    const s = empty();
    const h = only(s, { x: 16.5, y: 8.5 });
    h.hp = 600;
    const sp = creature(s, 'spitter', 19.5, 8.5);
    let spat = false;
    for (let i = 0; i < 200; i++) { step(s); if (s.events.some((e) => e.fx === 'cast' && e.skill === 'acid_spit')) spat = true; }
    expect(spat).toBe(true);
    expect(dist(sp, h)).toBeGreaterThan(4); // backed off from 3 tiles (a cover behind it stops it short of 7)
    expect(h.hp).toBeLessThan(600);
  });

  it('lurker: buried, it shows as a mound in sight but bullets pass over it; a grenade hurts it and it comes out', () => {
    const s = empty();
    const h = only(s, { x: 14.5, y: 8.5 });
    const lk = creature(s, 'burrower', 20.5, 8.5);
    lk.burrowed = true;
    s.units.find((u) => u === lk)!.order = { type: 'idle' };
    // Pinned where it is, a target dummy: otherwise it tunnels toward the hero (its sense
    // reaches as far as a grenade), and whether the grenade lands on it depends on when it thinks.
    const at = { x: lk.x, y: lk.y };
    const pin = (ticks: number) => { for (let i = 0; i < ticks; i++) { if (lk.burrowed) { lk.x = at.x; lk.y = at.y; lk.order = { type: 'idle' }; } step(s); } };
    pin(2);
    expect(observe(s, 0).units.find((u) => u.id === lk.id)?.burrowed).toBe(true);
    const hp0 = lk.hp;
    const slots = s.content.heroes[HIVE_LEVEL.hero]!.skills;
    const rifle = slots.findIndex((id) => s.content.skills[id]!.weapon && s.content.skills[id]!.target !== 'point' && s.content.skills[id]!.range > 6);
    const frag = slots.findIndex((id) => s.content.skills[id]!.weapon && s.content.skills[id]!.target === 'point');
    applyCommand(s, 0, { type: 'useSkill', slot: rifle, x: lk.x, y: lk.y });
    pin(20);
    expect(lk.hp).toBe(hp0);
    applyCommand(s, 0, { type: 'useSkill', slot: frag, x: lk.x, y: lk.y });
    pin(40);
    expect(lk.hp).toBeLessThan(hp0);
    expect(lk.burrowed).toBe(false);
  });

  it('lurker: never comes out where it is seen; with every direction watched it waits', () => {
    const s = empty();
    // Four heroes back to back in the open, looking north, east, south and west.
    const at = { x: 22.5, y: 20.5 };
    const looks = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
    [0, 1, 2, 3].forEach((p, i) => {
      const h = hero(s, p);
      h.x = at.x + looks[i]!.x * 0.6; h.y = at.y + looks[i]!.y * 0.6;
      h.fx = looks[i]!.x; h.fy = looks[i]!.y; h.hp = 100000;
      h.order = { type: 'steer', dx: 0, dy: 0, ax: h.fx, ay: h.fy, autoFire: false };
    });
    const lk = creature(s, 'burrower', 22.5, 26.5);
    lk.burrowed = true;
    let burst = false;
    for (let i = 0; i < 200; i++) { step(s); if (s.events.some((e) => e.fx === 'cast' && e.skill === 'burrow_burst')) burst = true; }
    expect(burst).toBe(false);
    expect(lk.burrowed).toBe(true);
  });

  it('lurker: one hero looking away: it tunnels round to the blind side and lunges, after a warning', () => {
    const s = empty();
    const h = only(s, { x: 22.5, y: 20.5 }, { x: 0, y: -1 }); // looking north
    const hp0 = h.hp;
    const lk = creature(s, 'burrower', 22.5, 26.5); // to the south, unseen
    lk.burrowed = true;
    let castAt = -1, hitAt = -1;
    for (let i = 0; i < 200 && hitAt < 0; i++) {
      step(s);
      if (castAt < 0 && s.events.some((e) => e.fx === 'cast' && e.skill === 'burrow_burst')) castAt = s.tick;
      if (castAt >= 0 && h.hp < hp0) hitAt = s.tick;
    }
    expect(castAt).toBeGreaterThan(0);
    expect(hitAt - castAt).toBeGreaterThanOrEqual(10); // the warning lasts about half a second
    expect(lk.burrowed).toBe(false);
  });

  it('lurker: hurt while buried, it comes out', () => {
    const s = empty();
    only(s, { x: 4.5, y: 4.5 });
    const lk = creature(s, 'burrower', 20.5, 8.5);
    lk.burrowed = true;
    lk.hp -= 10;
    run(s, 1);
    expect(lk.burrowed).toBe(false);
  });

  it('spitter: goes for whoever stands still (working a mission spot) over a nearer one walking', () => {
    const s = empty();
    const walker = only(s, { x: 18.5, y: 8.5 });
    walker.order = { type: 'steer', dx: 0, dy: 1, ax: 1, ay: 0, autoFire: false };
    const worker = hero(s, 1);
    worker.x = 16.5; worker.y = 5.5; worker.hp = 100000;
    worker.order = { type: 'interact', objectiveId: 0, x: worker.x, y: worker.y, reach: 1 };
    creature(s, 'spitter', 24.5, 6.5);
    let aim: { x: number; y: number } | null = null;
    for (let i = 0; i < 120 && !aim; i++) { step(s); const e = s.events.find((x) => x.fx === 'cast' && x.skill === 'acid_spit'); if (e) aim = { x: e.x2, y: e.y2 }; }
    expect(aim).not.toBeNull();
    expect(dist(aim!, worker)).toBeLessThan(dist(aim!, walker));
  });

  it('acid leaves a pool: standing in it keeps hurting after the spitter is gone', () => {
    const s = empty();
    const h = only(s, { x: 16.5, y: 8.5 });
    h.hp = 2000;
    const sp = creature(s, 'spitter', 22.5, 8.5);
    let last = h.hp;
    for (let i = 0; i < 200 && h.hp === 2000; i++) step(s);
    expect(h.hp).toBeLessThan(2000); // the first splash
    sp.hp = 0; // gone: whatever hurts now is the pool
    step(s);
    last = h.hp;
    let hits = 0;
    for (let i = 0; i < 60; i++) { step(s); if (h.hp < last) hits++; last = h.hp; }
    expect(hits).toBeGreaterThanOrEqual(2);
  });

  it('the level waits for the captain: no waves and no hunter until the mission is started', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
    expect(s.mission!.begun).toBe(false);
    expect(observe(s, 0).mission!.begun).toBe(false);
    const before = new Set(s.units.map((u) => u.id));
    const first = s.mission!.waves!.first, after = s.mission!.boss!.at!;
    run(s, Math.max(first, after) + 20);
    expect(s.units.filter((u) => !before.has(u.id)).length).toBe(0);
    // Started by an order: the clock counts from then.
    expect(applyCommand(s, 0, { type: 'startMission' })).toMatchObject({ ok: true });
    expect(s.mission!.begun).toBe(true);
    expect(s.mission!.nextWave).toBe(s.tick + first);
    expect(applyCommand(s, 4, { type: 'startMission' })).toMatchObject({ ok: false });
  });

  it('waves come out of the hives standing on the map; each keeps only so many out; with all of them broken, no more waves', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
    s.mission!.boss = null;
    applyCommand(s, 0, { type: 'startMission' });
    for (const p of [0, 1, 2, 3]) hero(s, p).hp = 100000; // standing still all along: kept alive
    const hives = s.props.filter((p) => s.content.props[p.type]?.nest);
    expect(hives.length).toBe(3);
    expect(observe(s, 0).mission!.nests).toEqual({ left: 3, total: 3 });
    const before = new Set(s.units.map((u) => u.id));
    run(s, s.mission!.waves!.first + 1);
    const fresh = s.units.filter((u) => !before.has(u.id) && u.owner === CREATURE_SEAT);
    expect(fresh.length).toBe(s.mission!.waves!.size);
    // Out of one hive, right next to it.
    const home = hives.find((h) => h.id === fresh[0]!.home)!;
    for (const u of fresh) expect(u.home).toBe(home.id);
    for (const u of fresh) expect(dist(u, { x: home.tx + 1, y: home.ty + 1 })).toBeLessThan(3.5);
    // A hive never has more than perNest of its own out.
    for (let i = 0; i < 6; i++) run(s, s.mission!.waves!.every);
    for (const h of hives) expect(s.units.filter((u) => u.hp > 0 && u.home === h.id).length).toBeLessThanOrEqual(s.mission!.waves!.perNest);
    // All broken: nothing more comes (the hunter is another matter).
    for (const h of hives) h.hp = 0;
    run(s, 2);
    expect(observe(s, 0).mission!.nests).toEqual({ left: 0, total: 3 });
    for (const u of s.units) if (u.owner === CREATURE_SEAT) u.hp = 0;
    run(s, 2);
    const after = new Set(s.units.map((u) => u.id));
    run(s, s.mission!.waves!.every * 3);
    const later = s.units.filter((u) => !after.has(u.id) && u.owner === CREATURE_SEAT);
    expect(later.filter((u) => u.crevice === undefined).length).toBe(0);
    // The crevices still let a few out now and then (v0.47): a cleared map is quiet, not empty.
    run(s, s.mission!.creviceWaves!.every + 1);
    expect(s.units.filter((u) => u.hp > 0 && u.crevice !== undefined).length).toBeGreaterThan(0);
  }, 20000); // a long stretch of play (it ran close to the 5 s default)

  it('a hive does not send anything out while a hero stands next to it', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
    s.mission!.boss = null;
    applyCommand(s, 0, { type: 'startMission' });
    const hives = s.props.filter((p) => s.content.props[p.type]?.nest);
    // A hero beside each hive (the placed bugs out of the way, the heroes not to be killed off).
    s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
    hives.forEach((h, i) => { const u = hero(s, i); u.x = h.tx - 0.6; u.y = h.ty + 1; u.hp = 100000; });
    const before = new Set(s.units.map((u) => u.id));
    run(s, s.mission!.waves!.first + 1);
    expect(s.units.filter((u) => !before.has(u.id) && u.owner === CREATURE_SEAT).length).toBe(0);
  });

  it('a level without built hives: waves come from a hidden nest the squad cannot see, not next to anyone', () => {
    // (its cap counts every creature, the placed ones too: room for a wave)
    const level = { ...HIVE_LEVEL, layout: HIVE_LEVEL.layout.map((r) => r.replace(/H/g, '.')), waves: { ...HIVE_LEVEL.waves!, cap: 40 } };
    const s = createMission(level, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
    s.mission!.boss = null;
    applyCommand(s, 0, { type: 'startMission' });
    const before = new Set(s.units.map((u) => u.id));
    run(s, s.mission!.waves!.first + 1);
    const fresh = s.units.filter((u) => !before.has(u.id) && u.owner === CREATURE_SEAT);
    expect(fresh.length).toBeGreaterThan(0);
    const heroes = [0, 1, 2, 3].map((p) => hero(s, p));
    for (const u of fresh) expect(Math.min(...heroes.map((h) => dist(h, u)))).toBeGreaterThan(9);
  });

  it('the hunter comes, and after it falls it comes back stronger', () => {
    const s = empty();
    applyCommand(s, 0, { type: 'startMission' });
    s.mission!.boss = { type: 'hunter', back: 40, grow: 0.5, unitId: null, at: s.tick + 2, falls: 0 };
    only(s, { x: 4.5, y: 20.5 });
    run(s, 3);
    const b1 = s.units.find((u) => u.type === 'hunter')!;
    expect(b1).toBeDefined();
    const hp1 = b1.hp;
    b1.hp = 0;
    run(s, 2);
    expect(s.units.some((u) => u.type === 'hunter')).toBe(false);
    expect(s.mission!.boss!.falls).toBe(1);
    run(s, 41);
    const b2 = s.units.find((u) => u.type === 'hunter')!;
    expect(b2.hp).toBeCloseTo(hp1 * 1.5, 0);
    expect(observe(s, 0).mission).toBeDefined();
  });

  // v0.43: cover is worth taking.
  it('stinger: does not shoot at a hero behind cover; one in the open it aims at (a warning), then hits', () => {
    const s = empty();
    const h = only(s, { x: 4.5, y: 14.5 });
    const st = creature(s, 'stinger', 11.5, 14.5);
    // A wall of cover between them.
    for (const y of [13, 14, 15]) placeProp(s, 'crate', 7, y);
    run(s, 60);
    expect(s.pending.some((p) => p.skill === 'spine')).toBe(false);
    expect(h.hp).toBe(100000);
    // Out in the open (and still in its sight): it winds up first (a warning), then the spine lands.
    h.x = 4.5; h.y = 19.5;
    st.x = 11.5; st.y = 19.5;
    let warned = false;
    for (let i = 0; i < 80 && h.hp === 100000; i++) { run(s, 1); if (s.pending.some((p) => p.skill === 'spine' && p.kind === 'cast')) warned = true; }
    expect(warned).toBe(true);
    expect(h.hp).toBeLessThan(100000);
  });

  it('gas canister: shooting it sets it off, hurting everyone near (bugs and heroes) and breaking cover; a canister next to it goes off too', () => {
    const s = empty();
    only(s, { x: 2.5, y: 2.5 });
    expect(placeProp(s, 'gas', 6, 2)).toBeTruthy();
    expect(placeProp(s, 'gas', 8, 2)).toBeTruthy();
    expect(placeProp(s, 'crate', 6, 4)).toBeTruthy();
    const bug = creature(s, 'swarmer', 7.5, 3.5);
    const mate = hero(s, 1); mate.x = 9.5; mate.y = 3.5;
    const hp = mate.hp;
    s.props.find((p) => p.type === 'gas' && p.tx === 6)!.hp = 0;
    run(s, 3);
    expect(bug.hp).toBeLessThanOrEqual(0);
    const at = (tx: number, ty: number) => s.props.some((p) => p.tx === tx && p.ty === ty);
    expect(at(6, 4)).toBe(false); // the crate broke
    expect(at(8, 2)).toBe(false); // the second canister went off too
    expect(mate.hp).toBeLessThan(hp);
  });

  it('hunter: turns on a hero clearly closer than the one backing off; its heavy blow comes with a warning', () => {
    const s = empty();
    applyCommand(s, 0, { type: 'startMission' });
    const a = only(s, { x: 20.5, y: 20.5 });
    const b = hero(s, 1); b.x = 26.5; b.y = 20.5; b.hp = 100000;
    b.order = { type: 'steer', dx: 0, dy: 0, autoFire: false };
    const hu = creature(s, 'hunter', 22.5, 20.5);
    hu.targetId = a.id;
    run(s, 12);
    // A backs off far; B is right there.
    a.x = 4.5; a.y = 20.5;
    hu.x = 25.0; hu.y = 20.5;
    run(s, 12);
    expect(hu.targetId).toBe(b.id);
    let warned = false;
    for (let i = 0; i < 80 && !warned; i++) { run(s, 1); warned = s.pending.some((p) => p.skill === 'rend' && p.kind === 'area'); }
    expect(warned).toBe(true);
  });
});

describe('the hunter (v0.44.1)', () => {
  it('never comes out behind the closed doors; with no hidden spot it can walk from, it waits', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 3, []);
    applyCommand(s, 0, { type: 'startMission' });
    s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
    s.mission!.waves = null;
    const heroes = [0, 1, 2, 3].map((p) => s.units.find((u) => u.id === s.players[p]!.hero!.unitId)!);
    // Two by each hidden spot on this side of the doors: the only ones left are behind them.
    const spots = [[22.5, 2.5], [21.5, 2.5], [22.5, 27.5], [21.5, 27.5]];
    heroes.forEach((h, i) => { h.x = spots[i]![0]!; h.y = spots[i]![1]!; h.hp = 100000; h.order = { type: 'idle' }; });
    for (let i = 0; i < 20 * 60; i++) {
      for (const [i2, h] of heroes.entries()) { h.x = spots[i2]![0]!; h.y = spots[i2]![1]!; }
      step(s);
    }
    const boss = s.units.find((u) => u.type === 'hunter');
    expect(s.mission!.phase).toBe('door');
    expect(boss).toBeUndefined();
    // Step away from one: it comes out there, on this side.
    for (const h of heroes) { h.x = 5.5; h.y = 20.5; }
    for (let i = 0; i < 20 * 3 && !s.units.some((u) => u.type === 'hunter'); i++) step(s);
    const b = s.units.find((u) => u.type === 'hunter')!;
    expect(b).toBeTruthy();
    expect(b.x).toBeLessThan(33);
  });
});

describe('the bugs\' ways (v0.47)', () => {
  const center = (p: { tx: number; ty: number; w: number; h: number }) => ({ x: p.tx + p.w / 2, y: p.ty + p.h / 2 });
  function quietStart(): GameState {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
    s.mission!.boss = null;
    s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
    applyCommand(s, 0, { type: 'startMission' });
    return s;
  }

  it('out of a hive, creatures guard it until the squad is noticed; none go hunting on their own', () => {
    const s = quietStart();
    s.mission!.creviceWaves = null;
    run(s, 20 * 90);
    expect(s.mission!.lastSeen).toBeNull();
    const fromHives = s.units.filter((u) => u.home !== undefined);
    expect(fromHives.length).toBeGreaterThan(6);
    for (const u of fromHives) {
      const hv = s.props.find((p) => p.id === u.home)!;
      expect(u.task).toBe('guard');
      expect(dist(u, center(hv))).toBeLessThan(5);
    }
  });

  it('a hero firing within earshot is noticed; enough guards go as a pack to that spot, search it, then go home', () => {
    const s = quietStart();
    s.mission!.creviceWaves = null;
    run(s, 20 * 25); // the first wave is out, guarding its hive
    const hv = s.props.find((p) => s.units.some((u) => u.home === p.id))!;
    const need = s.mission!.waves!.rallyAt;
    expect(s.units.filter((u) => u.home === hv.id && u.task === 'guard').length).toBeGreaterThanOrEqual(need);
    // A hero fires 9 tiles west of that hive, out of the guards' sight.
    const h = hero(s, 0);
    h.x = center(hv).x - 8.5; h.y = center(hv).y; h.fx = -1; h.fy = 0;
    const [r] = step(s, [{ player: 0, command: { type: 'useSkill', slot: 0, x: h.x - 5, y: h.y } }]);
    expect(r!.ok).toBe(true);
    run(s, 1);
    expect(s.mission!.lastSeen).toMatchObject({ x: h.x, y: h.y });
    const spot = { x: h.x, y: h.y };
    // Move the hero well away (unseen), so the pack finds nobody there.
    h.x = 5.5; h.y = 20.5; h.hp = 100000;
    run(s, 20);
    const pack = s.units.filter((u) => u.home === hv.id && u.task === 'pack');
    expect(pack.length).toBeGreaterThanOrEqual(need);
    run(s, 20 * 12);
    for (const u of pack.filter((u) => u.hp > 0)) expect(dist(u, spot)).toBeLessThan(7);
    expect(s.mission!.packs[0]!.searchUntil).not.toBeNull();
    run(s, 20 * 30);
    for (const u of pack.filter((u) => u.hp > 0)) expect(u.task).toBe('guard');
  });

  it('crevices let a few out now and then (never with a hero close by); they wander near it', () => {
    const s = quietStart();
    s.mission!.waves = null;
    const cw = s.mission!.creviceWaves!;
    const c0 = s.mission!.crevices[0]!;
    const h = hero(s, 0);
    h.x = c0.x + 2; h.y = c0.y + 2; h.hp = 100000; h.fx = 1; h.fy = 0;
    run(s, s.mission!.nextCrevice - s.tick + 1);
    expect(s.units.filter((u) => u.crevice === 0).length).toBe(0);
    expect(s.units.filter((u) => u.crevice === 1).length).toBe(cw.size);
    h.x = 5.5; h.y = 20.5;
    for (let k = 0; k < 4; k++) run(s, cw.every);
    for (const i of [0, 1, 2]) expect(s.units.filter((u) => u.crevice === i).length).toBeLessThanOrEqual(cw.cap);
    // (Ones fighting a hero — they saw one, or were shot at (v0.57) — are not wandering any more.)
    for (const u of s.units.filter((u) => u.crevice !== undefined && u.task === 'wander' && u.mode !== 'rush' && !u.hurtBy && u.targetId === null)) {
      const c = s.mission!.crevices[u.crevice!]!;
      expect(dist(u, c)).toBeLessThan(9);
    }
  });

  it('the hunter leads: the guards of the nearest hive come along behind it; when it falls they are on their own', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0, 1, 2, 3]);
    s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
    s.mission!.creviceWaves = null;
    applyCommand(s, 0, { type: 'startMission' });
    for (const p of [0, 1, 2, 3]) hero(s, p).hp = 100000;
    run(s, 20 * 40 + 20);
    const boss = s.units.find((u) => u.type === 'hunter')!;
    expect(boss).toBeTruthy();
    const escort = s.units.filter((u) => u.task === 'escort');
    expect(escort.length).toBeGreaterThan(0);
    for (const u of escort) expect(u.leader).toBe(boss.id);
    const homes = new Map(escort.map((u) => [u.id, { x: u.x, y: u.y }]));
    run(s, 20 * 10);
    // Off after it: each one left its hive and is near the hunter (spitters keep some distance).
    for (const u of escort.filter((u) => u.hp > 0)) { expect(dist(u, homes.get(u.id)!)).toBeGreaterThan(5); expect(dist(u, boss)).toBeLessThan(16); }
    boss.hp = 0;
    run(s, 20);
    // On their own again (home, or straight off as a pack after where the squad was seen).
    for (const u of escort.filter((u) => u.hp > 0)) { expect(u.task).not.toBe('escort'); expect(u.leader).toBeUndefined(); }
  });
});

describe('first batch of new creatures (v0.51)', () => {
  const casts = (s: GameState, skill: string) => s.events.filter((e) => e.fx === 'cast' && e.skill === skill);
  const pendingOf = (s: GameState, skill: string) => s.pending.filter((p) => p.skill === skill && p.kind === 'area');

  it('bloater: runs in, stops and swells (a warning round it), then bursts: the hero and a bug beside it are hurt, and it is gone', () => {
    const s = empty();
    const h = only(s, { x: 16.5, y: 8.5 });
    h.hp = 600;
    const b = creature(s, 'bloater', 23.5, 8.5);
    const bug = creature(s, 'swarmer', 17.5, 9.5);
    bug.hp = 1000;
    let warned = false, at = { x: 0, y: 0 };
    for (let i = 0; i < 160 && b.hp > 0; i++) {
      step(s);
      if (pendingOf(s, 'bloat_pop').length && !warned) { warned = true; at = { x: b.x, y: b.y }; bug.x = b.x; bug.y = b.y + 1; bug.order = { type: 'idle' }; bug.busyUntil = s.tick + 100; }
      if (warned && b.hp > 0) expect(dist(b, at)).toBeLessThan(0.05); // swelling: it stands still
    }
    expect(warned).toBe(true);
    run(s, 3);
    expect(s.units.includes(b)).toBe(false);
    expect(h.hp).toBeLessThan(600);
    expect(bug.hp).toBeLessThan(1000); // it hurts its own kind too
  });

  it('bloater: shot before it swells, it still bursts where it fell (after a short warning) and sets off a gas canister', () => {
    const s = empty();
    only(s, { x: 4.5, y: 4.5 }); // far away
    const b = creature(s, 'bloater', 30.5, 12.5);
    placeProp(s, 'gas', 31, 12);
    const gas = s.props.find((p) => p.type === 'gas' && p.tx === 31 && p.ty === 12)!;
    b.hp = 0;
    step(s);
    expect(pendingOf(s, 'bloat_burst').length).toBe(1);
    run(s, 20);
    expect(gas.hp).toBeLessThanOrEqual(0);
  });

  it('webber: keeps its distance and lobs a web; a hero caught in it cannot walk for a while (still turns and shoots)', () => {
    const s = empty();
    const h = only(s, { x: 16.5, y: 8.5 });
    const w = creature(s, 'webber', 25.5, 8.5);
    let rooted = false;
    for (let i = 0; i < 200 && !rooted; i++) { step(s); rooted = h.buffs.some((b) => b.skill === 'status:root'); }
    expect(rooted).toBe(true);
    expect(dist(w, h)).toBeGreaterThan(6);
    const x0 = h.x;
    h.order = { type: 'steer', dx: -1, dy: 0, ax: 1, ay: 0, autoFire: false };
    run(s, 8);
    expect(Math.abs(h.x - x0)).toBeLessThan(0.05);
  });

  it('brute: stays in its room while the squad is outside; inside, it slams with a warning wedge, and stamps at a hero right by it', () => {
    const s = empty();
    const h = only(s, { x: 4.5, y: 8.5 });
    const b = creature(s, 'brute', 24.5, 8.5);
    b.post = { x: 24.5, y: 8.5 };
    run(s, 60);
    expect(dist(b, b.post)).toBeLessThan(1.6); // a hero far off: it keeps to its room
    h.x = 21.5; h.y = 8.5;
    let slam = false;
    for (let i = 0; i < 120 && !slam; i++) { step(s); slam = pendingOf(s, 'maul_slam').length > 0; }
    expect(slam).toBe(true);
    const t = empty();
    only(t, { x: 25.3, y: 8.5 });
    const b2 = creature(t, 'brute', 24.5, 8.5);
    b2.post = { x: 24.5, y: 8.5 };
    let stomp = false;
    for (let i = 0; i < 60 && !stomp; i++) { step(t); stomp = pendingOf(t, 'maul_stomp').length > 0; }
    expect(stomp).toBe(true);
  });

  it('brute: does not follow a hero who backs out of its room', () => {
    const s = empty();
    const h = only(s, { x: 20.5, y: 8.5 });
    const b = creature(s, 'brute', 25.5, 8.5);
    b.post = { x: 25.5, y: 8.5 };
    run(s, 20);
    h.x = 8.5; // backs well out of its room
    run(s, 200);
    expect(dist(b, b.post)).toBeLessThan(1.6);
  });

  it('mortar: never moves; fires three shells in a row, each at where the hero is by then', () => {
    const s = empty();
    const h = only(s, { x: 16.5, y: 8.5 });
    const m = creature(s, 'mortar', 27.5, 8.5);
    const shots: { x: number; y: number }[] = [];
    for (let i = 0; i < 120 && shots.length < 3; i++) {
      step(s);
      for (const e of casts(s, 'rot_shell')) shots.push({ x: e.x2, y: e.y2 });
      h.y = 8.5 + Math.min(i, 30) * 0.05; // the hero keeps moving
    }
    expect(shots.length).toBe(3);
    expect(shots[2]!.y).toBeGreaterThan(shots[0]!.y + 0.5);
    expect(m.x).toBe(27.5);
    expect(m.y).toBe(8.5);
  });
});
