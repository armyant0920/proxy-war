import { describe, expect, it } from 'vitest';
import { applyCommand, createMission, step, CREATURE_SEAT, type GameState, type Unit } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';
import { createUnit } from '../src/sim/entities';
import { tileWalkable } from '../src/sim/map';

/** The first level, creatures removed, seat 0 played by a person. */
function quiet(): GameState {
  const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0]);
  s.units = s.units.filter((u) => u.owner !== CREATURE_SEAT);
  return s;
}
const hero = (s: GameState, pid: number): Unit => s.units.find((u) => u.id === s.players[pid]!.hero!.unitId)!;
const run = (s: GameState, ticks: number) => { for (let i = 0; i < ticks; i++) step(s); };
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('squad instincts', () => {
  it('teammates keep up with the person leading; the person\'s hero is left alone', () => {
    const s = quiet();
    const lead = hero(s, 0);
    applyCommand(s, 0, { type: 'steer', unitIds: [lead.id], dx: 1, dy: 0, autoFire: false });
    run(s, 20 * 4); // about 13 tiles east
    applyCommand(s, 0, { type: 'steer', unitIds: [lead.id], dx: 0, dy: 0, autoFire: false });
    run(s, 20 * 3);
    expect(lead.order.type).toBe('steer');
    for (const p of [1, 2, 3]) expect(dist(hero(s, p), lead)).toBeLessThan(4.5);
  });

  it('on watch, they look different ways from each other', () => {
    const s = quiet();
    run(s, 20 * 3);
    const f = [1, 2, 3].map((p) => hero(s, p));
    const lead = hero(s, 0);
    // Every pair (leader included) looks at least ~60° apart.
    const all = [lead, ...f];
    for (let i = 0; i < all.length; i++)
      for (let j = i + 1; j < all.length; j++) expect(all[i]!.fx * all[j]!.fx + all[i]!.fy * all[j]!.fy).toBeLessThan(0.55);
  });

  it('use their weapons on what they can see', () => {
    const s = quiet();
    const mate = hero(s, 1);
    const ready0 = [...s.players[1]!.hero!.readyAt];
    const e = createUnit(s, CREATURE_SEAT, 'rifleman', mate.x + 5, mate.y);
    e.stance = 'hold';
    run(s, 10);
    expect(s.players[1]!.hero!.readyAt.some((t, i) => t > ready0[i]!)).toBe(true);
  });

  it('shoot first at what attacks a teammate working a mission spot', () => {
    const s = quiet();
    const sw = s.mission!.objectives.find((o) => o.kind === 'switch')!;
    const worker = hero(s, 0);
    worker.x = sw.x; worker.y = sw.y;
    worker.fx = -1; worker.fy = 0; // looking at where the attacker comes from
    applyCommand(s, 0, { type: 'interact', objectiveId: sw.id });
    const mate = hero(s, 2);
    mate.x = sw.x + 4; mate.y = sw.y + 1;
    // One enemy goes for the worker, a nearer one for nobody.
    const attacker = createUnit(s, CREATURE_SEAT, 'rifleman', sw.x - 4, sw.y + 1);
    attacker.stance = 'aggressive';
    attacker.hp = 5000; // tough, so the test sees the choice rather than a quick kill
    attacker.order = { type: 'attack', targetId: worker.id };
    attacker.targetId = worker.id;
    const idle = createUnit(s, CREATURE_SEAT, 'rifleman', mate.x + 2.5, mate.y);
    idle.stance = 'hold';
    idle.hp = 5000;
    idle.order = { type: 'idle' };
    const hp0 = attacker.hp;
    run(s, 15);
    // Only the rifle reaches it from there: the teammate chose it over the nearer one.
    expect(attacker.hp).toBeLessThan(hp0);
  });

  it('badly hurt with an enemy near: falls back behind the healthiest teammate', () => {
    const s = quiet();
    run(s, 20 * 3);
    const hurt = hero(s, 3);
    hurt.hp = 120;
    const e = createUnit(s, CREATURE_SEAT, 'rifleman', hurt.x + 2, hurt.y); // close enough to be seen all round
    e.stance = 'hold';
    e.hp = 5000;
    run(s, 6);
    expect(hurt.order.type).toBe('guard');
    const o = hurt.order as { x: number; y: number };
    expect(dist(o, e)).toBeGreaterThan(dist(hurt, e));
  });

  // v0.42.3: obeying is not standing still in harm's way.
  function blast(s: GameState, at: { x: number; y: number }, inTicks: number, r = 2, repeat = 1): void {
    s.pending.push({
      id: s.nextId++, kind: 'area', owner: CREATURE_SEAT, casterId: 0, skill: 'acid_spit', at: s.tick + inTicks,
      x: at.x, y: at.y, dx: 1, dy: 0, px: at.x, py: at.y, range: 9, born: s.tick,
      shape: { shape: 'circle', radius: r },
      effects: [{ do: 'area', shape: 'circle', radius: r, at: 'here', repeat, every: 0.75, onHit: [{ do: 'damage', amount: 60 }] } as never],
    });
  }

  it('a warned blast under a teammate holding a post: it steps out, waits, then goes back to its post', () => {
    const s = quiet();
    run(s, 2);
    const u = hero(s, 1);
    const post = { x: u.x, y: u.y };
    u.order = { type: 'guard', x: post.x, y: post.y, radius: 3 };
    // About what a spitter gives: the lob in the air, then the warning on the ground (~2 s).
    const hp = u.hp;
    blast(s, post, 38);
    run(s, 2);
    expect(u.order.type).toBe('dodge');
    run(s, 38);
    expect(dist(u, post)).toBeGreaterThan(2);
    expect(u.hp).toBe(hp); // out of it in time
    run(s, 60);
    expect(u.order).toMatchObject({ type: 'guard', x: post.x, y: post.y });
    expect(dist(u, post)).toBeLessThan(1);
  });

  it('a pool on the ground: a teammate working a switch steps out until it is gone, then works on', () => {
    const s = quiet();
    run(s, 2);
    const u = hero(s, 2);
    const sw = s.mission!.objectives.find((o) => o.kind === 'switch')!;
    u.x = sw.x; u.y = sw.y;
    applyCommand(s, 2, { type: 'interact', objectiveId: sw.id });
    run(s, 4);
    const hp = u.hp;
    blast(s, sw, 38, 1.5, 4);
    run(s, 3);
    expect(u.order.type).toBe('dodge');
    run(s, 40);
    expect(dist(u, sw)).toBeGreaterThan(1.5);
    expect(u.hp).toBe(hp);
    run(s, 80);
    expect(u.hp).toBe(hp);
    expect(u.order.type).toBe('interact');
  });

  it('shelled from out of sight while holding a post: it turns to the thrower and kills it, instead of stepping out and back forever', () => {
    const s = quiet();
    run(s, 2);
    const u = hero(s, 1);
    for (const p of [0, 2, 3]) { const h = hero(s, p); h.x = 3.5; h.y = 25.5; } // the others far away
    // An open stretch: a post, and 8.5 tiles west of it (in reach of the lobs and of the rifle).
    let post = { x: 0, y: 0 };
    find: for (let y = 3; y < s.map.height - 3; y++) for (let x = 14; x < s.map.width - 3; x++) {
      let open = true;
      for (let k = 0; k <= 10 && open; k++) for (let dy = -1; dy <= 1; dy++) open = open && tileWalkable(s, x - k, y + dy);
      if (open) { post = { x: x + 0.5, y: y + 0.5 }; break find; }
    }
    u.x = post.x; u.y = post.y;
    u.order = { type: 'guard', x: post.x, y: post.y, radius: 3 };
    u.fx = 1; u.fy = 0; // looking away from it
    const sp = createUnit(s, CREATURE_SEAT, 'spitter', post.x - 8.5, post.y);
    sp.hp = 600; // tough enough that the test sees what the teammate does about it
    let dodges = 0, was: string = u.order.type;
    for (let i = 0; i < 20 * 25 && sp.hp > 0; i++) {
      step(s);
      const now = (u.order as { type: string }).type;
      if (now === 'dodge' && was !== 'dodge') dodges++;
      was = now;
    }
    console.log(`spitter ${sp.hp > 0 ? 'still alive' : 'killed'} at ${(s.tick / 20).toFixed(1)} s, ${dodges} dodges, hero hp ${u.hp}`);
    expect(sp.hp).toBeLessThanOrEqual(0);
    expect(dodges).toBeLessThanOrEqual(3);
  });

  it('walking to a post under lobs: it does not flick back and forth, and it deals with the thrower', () => {
    const s = quiet();
    run(s, 2);
    const u = hero(s, 1);
    for (const p of [0, 2, 3]) { const h = hero(s, p); h.x = 3.5; h.y = 25.5; }
    let post = { x: 0, y: 0 };
    find: for (let y = 4; y < s.map.height - 4; y++) for (let x = 20; x < s.map.width - 3; x++) {
      let open = true;
      for (let k = 0; k <= 16 && open; k++) for (let dy = -3; dy <= 3; dy++) open = open && tileWalkable(s, x - k, y + dy);
      if (open) { post = { x: x + 0.5, y: y + 0.5 }; break find; }
    }
    u.x = post.x - 15; u.y = post.y;
    u.order = { type: 'guard', x: post.x, y: post.y, radius: 3 };
    u.fx = 1; u.fy = 0;
    // A spitter off to the side of the way, ahead.
    const sp = createUnit(s, CREATURE_SEAT, 'spitter', post.x - 6, post.y - 3);
    sp.hp = 900;
    let flips = 0, was: string = u.order.type;
    const log: string[] = [];
    for (let i = 0; i < 20 * 25; i++) {
      step(s);
      if (u.order.type !== was) { flips++; log.push(`${(s.tick / 20).toFixed(1)} ${u.order.type}`); }
      was = u.order.type;
      if (sp.hp <= 0 && dist(u, post) < 3) break;
    }
    console.log(`walk under lobs: spitter ${sp.hp > 0 ? 'alive' : 'dead'}, ${flips} order changes, at post ${dist(u, post) < 3} after ${(s.tick / 20).toFixed(1)} s, hp ${u.hp}: ${log.join(', ')}`);
    expect(sp.hp).toBeLessThanOrEqual(0);
    expect(dist(u, post)).toBeLessThan(3);
    // Never a dodge that ends and starts again within half a second.
    for (let k = 1; k + 1 < log.length; k++) {
      const [t0, o0] = log[k - 1]!.split(' '), [t1, o1] = log[k]!.split(' ');
      if (o0 === 'dodge' && o1 !== 'dodge') {
        const next = log[k + 1]!.split(' ');
        if (next[1] === 'dodge') expect(Number(next[0]) - Number(t1)).toBeGreaterThan(0.5);
      }
      void t0; void o1;
    }
  });

  it('hurt by something out of sight: it turns toward where the hit came from', () => {
    const s = quiet();
    run(s, 2);
    const u = hero(s, 3);
    u.fx = 1; u.fy = 0;
    u.hurtBy = { x: u.x - 8, y: u.y, tick: s.tick };
    run(s, 6);
    expect(u.fx).toBeLessThan(-0.5);
  });

  it('a blast seen coming far off (not about to go off) is not worth leaving the post for yet', () => {
    const s = quiet();
    run(s, 2);
    const u = hero(s, 1);
    u.order = { type: 'guard', x: u.x, y: u.y, radius: 3 };
    blast(s, u, 200);
    run(s, 3);
    expect(u.order.type).toBe('guard');
  });
});
