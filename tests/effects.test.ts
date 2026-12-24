import { describe, expect, it } from 'vitest';
import { LAB_CONTENT, LAB_SOURCE, overlaySource } from '../src/content/lab';
import { compileContent, validateContent, DEFAULT_SOURCE } from '../src/content/index';
import { cosDeg, placeProp } from '../src/sim/effects';
import { createUnit } from '../src/sim/entities';
import { hashState } from '../src/sim/hash';
import { observe } from '../src/sim/observe';
import { createSandbox, stepSandbox } from '../src/sim/sandbox';
import type { Command } from '../src/sim/commands';
import type { GameState, Unit } from '../src/sim/types';

// Effects skills (docs/skills.md): projectile, lob, area, damage, knockback, status, dash,
// obstacles that block shots and break, statuses, and steering.

const OFF = { wavesEvery: 0 };
/** The lab content with the hero's own gun silenced, so only skills do damage. */
const QUIET = compileContent(overlaySource(LAB_SOURCE, { units: { trooper: { ...LAB_SOURCE.units.trooper!, damage: 0 } } }));

/** The test area with everything but the hero cleared away, hero at (x, y). */
function field(x = 10.5, y = 15.5, content = QUIET): { s: GameState; hero: Unit } {
  const s = createSandbox('trooper', { content });
  s.units = s.units.filter((u) => u.owner === 0);
  for (const p of s.props) for (let ty = p.ty; ty < p.ty + p.h; ty++) for (let tx = p.tx; tx < p.tx + p.w; tx++) s.occupancy[ty * s.map.width + tx] = 0;
  s.props = [];
  // Open ground: clear the inner rock blocks too, so each test places what it needs.
  for (let ty = 1; ty < s.map.height - 1; ty++) for (let tx = 1; tx < s.map.width - 1; tx++) s.map.terrain[ty * s.map.width + tx] = 0;
  const hero = s.units[0]!;
  hero.x = x;
  hero.y = y;
  return { s, hero };
}

const dummy = (s: GameState, x: number, y: number, owner = 1): Unit => {
  const u = createUnit(s, owner, 'dummy', x, y);
  u.stance = 'hold';
  return u;
};
const cast = (s: GameState, slot: number, x?: number, y?: number) =>
  stepSandbox(s, [{ player: 0, command: { type: 'useSkill', slot, x, y } as Command }], OFF)[0]!;
const run = (s: GameState, ticks: number, cmds: Command[] = []) => {
  for (let i = 0; i < ticks; i++) stepSandbox(s, i === 0 ? cmds.map((command) => ({ player: 0, command })) : [], OFF);
};
const full = 600;

describe('effects skills', () => {
  it('cosDeg matches Math.cos everywhere', () => {
    for (let d = -720; d <= 720; d += 7.5) expect(Math.abs(cosDeg(d) - Math.cos((d * Math.PI) / 180))).toBeLessThan(1e-9);
  });

  it('the lab content is valid and default content is unchanged by it', () => {
    expect(validateContent(LAB_SOURCE)).toEqual([]);
    expect(compileContent(DEFAULT_SOURCE).heroIds).toEqual(Object.keys(DEFAULT_SOURCE.heroes));
    expect(LAB_CONTENT.heroIds).toContain('trooper');
  });

  it('rifle: the shot stops at the first enemy in line', () => {
    const { s, hero } = field();
    const near = dummy(s, 15.5, 15.5);
    const far = dummy(s, 19.5, 15.5);
    expect(cast(s, 0, 30, 15.5)).toEqual({ ok: true });
    run(s, 30);
    expect(near.hp).toBe(full - 80);
    expect(far.hp).toBe(full);
    expect(s.missiles).toEqual([]);
    expect(hero.hp).toBeGreaterThan(0);
  });

  it('rifle: rock and cover block it; the obstacle takes the hit instead', () => {
    const { s } = field();
    const rocks = placeProp(s, 'rocks', 13, 15)!;
    const behind = dummy(s, 16.5, 15.5);
    cast(s, 0, 30, 15.5);
    run(s, 30);
    expect(behind.hp).toBe(full);
    expect(rocks.hp).toBe(260 - 80);
    // Rock terrain stops it too, and nothing is hit.
    const { s: s2 } = field();
    s2.map.terrain[15 * s2.map.width + 13] = 1;
    const b2 = dummy(s2, 16.5, 15.5);
    cast(s2, 0, 30, 15.5);
    run(s2, 30);
    expect(b2.hp).toBe(full);
    expect(s2.missiles).toEqual([]);
  });

  it('shotgun: hits the cone in front, not beside or behind, not past cover; slows', () => {
    const { s } = field();
    const front = dummy(s, 13.5, 15.5);
    const edge = dummy(s, 13.5, 16.8); // ~27° off the aim: inside a 70° cone
    const side = dummy(s, 10.5, 18.5); // straight beside
    const back = dummy(s, 7.5, 15.5);
    const far = dummy(s, 16.5, 15.5); // beyond 4.5 + body
    expect(cast(s, 1, 20, 15.5)).toEqual({ ok: true });
    expect(front.hp).toBe(full - 95);
    expect(edge.hp).toBe(full - 95);
    expect(side.hp).toBe(full);
    expect(back.hp).toBe(full);
    expect(far.hp).toBe(full);
    expect(front.buffs.map((b) => b.skill)).toContain('status:slow');
    // Knocked back a little.
    run(s, 5);
    expect(front.x).toBeGreaterThan(13.5 + 0.5);

    const { s: s2 } = field();
    placeProp(s2, 'cover', 12, 15);
    const hidden = dummy(s2, 13.5, 15.5);
    cast(s2, 1, 20, 15.5);
    expect(hidden.hp).toBe(full);
  });

  it('grenade: flies over walls, waits for its fuse, hurts around it and breaks obstacles', () => {
    const { s } = field();
    for (let y = 10; y < 21; y++) s.map.terrain[y * s.map.width + 13] = 1; // a wall between
    const crate = placeProp(s, 'crate', 16, 15)!;
    const t = dummy(s, 17.5, 16.5);
    const ally = dummy(s, 17.5, 14.5, 0);
    expect(cast(s, 2, 17, 15.5)).toEqual({ ok: true });
    expect(s.pending.map((p) => p.kind)).toEqual(['lob']);
    const landsAt = s.pending[0]!.at;
    run(s, landsAt - s.tick);
    // Landed: now an area waiting for its fuse.
    expect(s.pending.map((p) => p.kind)).toEqual(['area']);
    expect(t.hp).toBe(full);
    run(s, 16);
    expect(t.hp).toBe(full - 130);
    expect(ally.hp).toBe(full);
    expect(crate.hp).toBeLessThanOrEqual(0);
    expect(s.props).toEqual([]);
    expect(s.occupancy[15 * s.map.width + 16]).toBe(0);
  });

  it('grenade: a point too far is pulled in to its range', () => {
    const { s, hero } = field();
    cast(s, 2, hero.x + 30, hero.y);
    expect(s.pending[0]!.x).toBeCloseTo(hero.x + 9, 6);
  });

  it('concussion: wind-up, then pushes enemies back and stuns them; stunned heroes cannot cast', () => {
    const { s, hero } = field();
    const t = dummy(s, 12.5, 15.5);
    expect(cast(s, 3, 20, 15.5)).toEqual({ ok: true });
    expect(t.hp).toBe(full); // still winding up
    expect(cast(s, 0, 20, 15.5)).toEqual({ ok: false, reason: 'BUSY' });
    run(s, 4);
    expect(t.hp).toBe(full - 40);
    expect(t.buffs.map((b) => b.skill)).toContain('status:stun');
    run(s, 8);
    expect(t.x).toBeGreaterThan(12.5 + 3.5);
    expect(t.x).toBeLessThan(12.5 + 4.5);

    // A stunned hero: skills refused, does not move.
    hero.buffs.push({ skill: 'status:stun', until: s.tick + 20, p: { stun: 1 } });
    const at = { x: hero.x, y: hero.y };
    expect(cast(s, 0, 20, 15.5)).toEqual({ ok: false, reason: 'STUNNED' });
    run(s, 10, [{ type: 'steer', unitIds: [hero.id], dx: 0, dy: 1 }]);
    expect(hero.x).toBe(at.x);
    expect(hero.y).toBe(at.y);
    run(s, 15);
    expect(hero.y).toBeGreaterThan(at.y + 0.5); // stun over: walks on
  });

  it('knockback stops at walls', () => {
    const { s } = field();
    for (let y = 10; y < 21; y++) s.map.terrain[y * s.map.width + 15] = 1;
    const t = dummy(s, 12.5, 15.5);
    cast(s, 3, 20, 15.5);
    run(s, 20);
    expect(t.x).toBeLessThan(15);
  });

  it('steer: walks straight, slides along walls, slowed and rooted units walk slower or not at all', () => {
    const { s, hero } = field(10.5, 15.5);
    run(s, 20, [{ type: 'steer', unitIds: [hero.id], dx: 1, dy: 0 }]);
    expect(hero.x).toBeCloseTo(10.5 + 3.3, 5);
    expect(hero.y).toBe(15.5);
    // Diagonal into a wall below: slides along it.
    for (let x = 5; x < 30; x++) s.map.terrain[17 * s.map.width + x] = 1;
    hero.y = 16.4;
    const x0 = hero.x;
    run(s, 20, [{ type: 'steer', unitIds: [hero.id], dx: 1, dy: 1 }]);
    expect(hero.x).toBeGreaterThan(x0 + 1.5);
    expect(hero.y).toBeLessThan(17);
    // Slowed.
    const x1 = hero.x;
    hero.buffs.push({ skill: 'status:slow', until: s.tick + 100, p: { speedMult: 0.5 } });
    hero.y = 15.5;
    run(s, 20, [{ type: 'steer', unitIds: [hero.id], dx: -1, dy: 0 }]);
    expect(hero.x).toBeCloseTo(x1 - 3.3 * 0.5, 5);
    hero.buffs = [{ skill: 'status:root', until: s.tick + 100, p: { root: 1 } }];
    const x2 = hero.x;
    run(s, 10);
    expect(hero.x).toBe(x2);
  });

  it('steer: shoots enemies in range without chasing them', () => {
    const { s, hero } = field(10.5, 15.5, LAB_CONTENT);
    const t = dummy(s, 14.5, 15.5);
    run(s, 40, [{ type: 'steer', unitIds: [hero.id], dx: 0, dy: 0 }]);
    expect(t.hp).toBeLessThan(full);
    expect(hero.x).toBe(10.5);
    const far = dummy(s, 22.5, 15.5);
    run(s, 40);
    expect(far.hp).toBe(full);
    expect(hero.x).toBe(10.5);
  });

  it('steer: while walking, shoots only what is ahead; standing still, any direction', () => {
    const { s, hero } = field(10.5, 15.5, LAB_CONTENT);
    const behind = dummy(s, 7.5, 15.5);
    run(s, 30, [{ type: 'steer', unitIds: [hero.id], dx: 1, dy: 0 }]);
    expect(behind.hp).toBe(full);
    const ahead = dummy(s, hero.x + 3.5, 15.5);
    run(s, 20);
    expect(ahead.hp).toBeLessThan(full);
    run(s, 30, [{ type: 'steer', unitIds: [hero.id], dx: 0, dy: 0 }]);
    expect(behind.hp + ahead.hp).toBeLessThan(full * 2);
  });

  it('talents change effect numbers through "$key"', () => {
    const { s } = field();
    s.players[0]!.hero!.talents = ['nade_wide'];
    const t = dummy(s, 17.5, 15.5 + 2.3 + 0.4 + 0.5); // outside 2.3 + body, inside 3.2 + body
    cast(s, 2, 17.5, 15.5);
    run(s, 60);
    expect(t.hp).toBe(full - 130);
  });

  it('obstacles block walking and paths go around them', () => {
    const { s, hero } = field(10.5, 15.5);
    for (let y = 1; y < 29; y++) if (y !== 15) placeProp(s, 'rocks', 13, y);
    placeProp(s, 'rocks', 13, 15);
    run(s, 40, [{ type: 'steer', unitIds: [hero.id], dx: 1, dy: 0 }]);
    expect(hero.x).toBeLessThan(13);
  });

  it('observation shows obstacles, shots and what is about to happen', () => {
    const { s } = field();
    placeProp(s, 'cover', 20, 10);
    cast(s, 0, 30, 15.5);
    let o = observe(s, 0);
    expect(o.props).toHaveLength(1);
    expect(o.missiles).toHaveLength(1);
    run(s, 40);
    cast(s, 2, 15, 15.5);
    o = observe(s, 0);
    expect(o.pending[0]).toMatchObject({ kind: 'lob', skill: 'grenade' });
    expect(o.events.some((e) => e.fx === 'cast')).toBe(true);
  });

  it('is deterministic', () => {
    const play = () => {
      const s = createSandbox('trooper', { content: LAB_CONTENT });
      const h = s.units.find((u) => u.owner === 0)!.id;
      const script: Record<number, Command> = {
        1: { type: 'steer', unitIds: [h], dx: 1, dy: 0.3 },
        30: { type: 'useSkill', slot: 2, x: 20, y: 10 },
        50: { type: 'useSkill', slot: 0, x: 40, y: 8 },
        70: { type: 'useSkill', slot: 1, x: 40, y: 8 },
        90: { type: 'useSkill', slot: 3, x: 40, y: 8 },
        110: { type: 'steer', unitIds: [h], dx: 0, dy: -1 },
      };
      for (let t = 0; t < 600; t++) stepSandbox(s, script[t] ? [{ player: 0, command: script[t]! }] : [], { wavesEvery: 10 });
      return hashState(s);
    };
    expect(play()).toBe(play());
  });

  it('mirrored casts give mirrored results (no side or direction is favoured)', () => {
    // Two heroes facing each other's targets through mirrored obstacles.
    const content = compileContent(overlaySource(LAB_SOURCE, {}));
    const { s } = field(10.5, 15.5, content);
    const W = s.map.width;
    const H = s.map.height;
    const h1 = createUnit(s, 1, 'trooper', W - 10.5, H - 15.5);
    s.players[1]!.hero = { id: 'trooper', level: 1, xp: 0, talents: [], unitId: h1.id, respawnAt: null, readyAt: [0, 0, 0, 0] };
    const a = [dummy(s, 15.5, 15.2, 1), dummy(s, 14.5, 17.1, 1)];
    const b = [dummy(s, W - 15.5, H - 15.2, 0), dummy(s, W - 14.5, H - 17.1, 0)];
    placeProp(s, 'rocks', 13, 13);
    placeProp(s, 'rocks', W - 14, H - 14);
    for (const slot of [0, 1, 2, 3]) {
      const tx = 16 + slot;
      const ty = 14.7 + slot * 0.4;
      stepSandbox(s, [
        { player: 0, command: { type: 'useSkill', slot, x: tx, y: ty } },
        { player: 1, command: { type: 'useSkill', slot, x: W - tx, y: H - ty } },
      ], OFF);
      for (let i = 0; i < 40; i++) stepSandbox(s, [], OFF);
      a.forEach((u, i) => {
        expect(u.hp, `slot ${slot}`).toBeCloseTo(b[i]!.hp, 6);
        expect(u.x + b[i]!.x).toBeCloseTo(W, 6);
        expect(u.y + b[i]!.y).toBeCloseTo(H, 6);
      });
    }
  });

  it('validation explains mistakes in effects', () => {
    const bad = JSON.parse(JSON.stringify(LAB_SOURCE));
    bad.skills.rifle.effects[0].onHit[0].amount = '$nope';
    bad.skills.shotgun.effects[0].onHit[2].id = 'frozen';
    bad.skills.grenade.effects[0].do = 'teleport';
    bad.skills.concussion.target = 'unit';
    const errs = validateContent(bad).map((e) => e.path);
    expect(errs).toContain('skills.rifle.effects[0].onHit[0].amount');
    expect(errs).toContain('skills.shotgun.effects[0].onHit[2].id');
    expect(errs).toContain('skills.grenade.effects[0].do');
    expect(errs).toContain('skills.concussion.target');
  });
});
