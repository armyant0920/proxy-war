import { describe, expect, it } from 'vitest';
import { LAB_CONTENT, LAB_SOURCE, overlaySource } from '../src/content/lab';
import { compileContent } from '../src/content/index';
import { TICK_RATE } from '../src/sim/config';
import { createUnit } from '../src/sim/entities';
import { skillNumbers } from '../src/sim/heroes';
import { createSandbox, resetProps, resetTargets, sendWave, stepSandbox } from '../src/sim/sandbox';
import type { Command } from '../src/sim/commands';
import type { GameState, Unit } from '../src/sim/types';

// Times in effects skills (docs/skills.md: "時間一律是秒"): talents that change a skill's
// cooldown or wind-up use the same unit as the skill itself (#61); a delayed area cast
// from the caster goes off where its warning was shown (#67); the test area's buttons.

const OFF = { wavesEvery: 0 };
const cast = (s: GameState, slot: number, x?: number, y?: number) =>
  stepSandbox(s, [{ player: 0, command: { type: 'useSkill', slot, x, y } as Command }], OFF)[0]!;

/** Lab content with extra talents and skill changes. */
function lab(talents: Record<string, unknown>, skills: Record<string, unknown> = {}) {
  // The hero's own gun silenced, so only skills do damage.
  const units = { trooper: { ...LAB_SOURCE.units.trooper!, damage: 0 } };
  return compileContent(overlaySource(LAB_SOURCE, { talents, skills, units }));
}

function heroOf(s: GameState): Unit {
  return s.units.find((u) => u.id === s.players[0]!.hero!.unitId)!;
}

describe('effects skill talents keep the right time unit (#61)', () => {
  const content = lab({
    nade_quick: { name: 'q', text: 'q', mods: [{ on: 'grenade', key: 'cooldown', add: -2 }] },
    conc_quick: { name: 'w', text: 'w', mods: [{ on: 'concussion', key: 'windup', mul: 0.5 }] },
    conc_slow: { name: 'e', text: 'e', mods: [{ on: 'concussion', key: 'windup', add: 0.3 }] },
  });

  it('a cooldown talent given in seconds takes seconds off', () => {
    const s = createSandbox('trooper', { content });
    const h = s.players[0]!.hero!;
    const base = skillNumbers(s, h, 'grenade').cooldown;
    expect(base).toBe(9 * TICK_RATE);
    h.talents = ['nade_quick'];
    expect(skillNumbers(s, h, 'grenade').cooldown).toBe(7 * TICK_RATE);
    const t0 = s.tick;
    expect(cast(s, 2, heroOf(s).x + 3, heroOf(s).y)).toEqual({ ok: true });
    expect(h.readyAt[2]! - t0).toBeLessThanOrEqual(7 * TICK_RATE + 1);
    expect(h.readyAt[2]! - t0).toBeGreaterThanOrEqual(7 * TICK_RATE - 1);
  });

  it('a wind-up talent scales the skill wind-up instead of zeroing it', () => {
    const s = createSandbox('trooper', { content });
    const h = s.players[0]!.hero!;
    const u = heroOf(s);
    expect(skillNumbers(s, h, 'concussion').windup).toBeCloseTo(0.2);
    h.talents = ['conc_quick'];
    expect(skillNumbers(s, h, 'concussion').windup).toBeCloseTo(0.1);
    const t0 = s.tick;
    expect(cast(s, 3, u.x + 3, u.y)).toEqual({ ok: true });
    expect(u.busyUntil - t0).toBe(Math.round(0.1 * TICK_RATE));
  });

  it('a wind-up talent adds seconds', () => {
    const s = createSandbox('trooper', { content });
    const h = s.players[0]!.hero!;
    const u = heroOf(s);
    h.talents = ['conc_slow'];
    const t0 = s.tick;
    expect(cast(s, 3, u.x + 3, u.y)).toEqual({ ok: true });
    expect(u.busyUntil - t0).toBe(Math.round(0.5 * TICK_RATE));
  });

  it('shipped content: talents on non-effects skills still count cooldowns in ticks', () => {
    // default.json: arty_fast takes 15 s off artillery (already ticks once compiled).
    const t = LAB_CONTENT.talents.arty_fast!.mods[0]!;
    expect(t.add).toBe(-15 * TICK_RATE);
    // effects skill p keys stay in seconds (they are turned into ticks when cast).
    expect(LAB_CONTENT.talents.conc_long!.mods[0]!.add).toBe(0.8);
  });
});

describe('a delayed area from the caster goes off where it was cast (#67)', () => {
  const content = lab({}, {
    stomp: {
      name: 's', text: 'delayed stomp around the caster', kind: 'effects', target: 'self', range: 0, cooldown: 5, unlock: 1, p: {},
      effects: [{ do: 'area', shape: 'circle', radius: 1.5, at: 'caster', delay: 1, onHit: [{ do: 'damage', amount: 50 }] }],
    },
  });

  it('the warning and the hit are at the same place, even if the caster walks off', () => {
    const s = createSandbox('trooper', { content });
    s.units = s.units.filter((u) => u.owner === 0);
    const u = heroOf(s);
    // Swap the grenade slot for the stomp.
    s.content = { ...s.content, heroes: { ...s.content.heroes, trooper: { ...s.content.heroes.trooper!, skills: ['rifle', 'shotgun', 'stomp', 'concussion'] } } };
    const x0 = u.x;
    const y0 = u.y;
    const left = createUnit(s, 1, 'dummy', x0 + 0.8, y0);
    left.stance = 'hold';
    expect(cast(s, 2)).toEqual({ ok: true });
    const warn = s.pending.find((p) => p.kind === 'area')!;
    expect(warn).toBeDefined();
    expect(warn.x).toBeCloseTo(x0);
    expect(warn.y).toBeCloseTo(y0);
    // Walk away (moved directly, so the test does not depend on pathing).
    u.x = x0 - 6;
    const there = createUnit(s, 1, 'dummy', u.x - 0.8, y0);
    there.stance = 'hold';
    const hp0 = left.hp;
    for (let i = 0; i < TICK_RATE + 2; i++) stepSandbox(s, [], OFF);
    expect(left.hp).toBe(hp0 - 50);
    expect(there.hp).toBe(hp0);
  });
});

describe('test area buttons', () => {
  it('sendWave puts enemies at every gate, heading for the hero start', () => {
    const s = createSandbox('trooper', { content: LAB_CONTENT });
    const before = s.units.filter((u) => u.owner === 1).length;
    sendWave(s, ['dummy']);
    const wave = s.units.filter((u) => u.owner === 1).slice(before);
    expect(wave.length).toBeGreaterThan(0);
    for (const w of wave) {
      expect(w.type).toBe('dummy');
      expect(w.stance).toBe('aggressive');
      expect(w.order).toEqual({ type: 'attackMove', x: s.map.starts[0]!.x, y: s.map.starts[0]!.y });
    }
  });

  it('resetTargets removes waves and puts every target back at full health', () => {
    const s = createSandbox('trooper', { content: LAB_CONTENT });
    const targets = s.units.filter((u) => u.owner === 1).map((u) => ({ x: u.x, y: u.y, hp: u.hp, type: u.type }));
    sendWave(s, ['dummy']);
    for (const u of s.units) if (u.owner === 1) u.hp = 1;
    resetTargets(s);
    const now = s.units.filter((u) => u.owner === 1);
    expect(now.length).toBe(targets.length);
    now.forEach((u, i) => {
      expect(u.hp).toBe(targets[i]!.hp);
      expect(u.type).toBe(targets[i]!.type);
      expect(u.stance).toBe('hold');
      expect(Math.abs(u.x - targets[i]!.x) + Math.abs(u.y - targets[i]!.y)).toBeLessThan(1.5);
    });
    expect(s.units.some((u) => u.owner === 0)).toBe(true);
  });

  it('resetProps puts broken obstacles back, but not on top of someone', () => {
    const s = createSandbox('trooper', { content: LAB_CONTENT });
    const all = s.props.map((p) => ({ type: p.type, tx: p.tx, ty: p.ty }));
    expect(all.length).toBeGreaterThan(1);
    // Two obstacles get destroyed; someone stands where the second one was.
    const [a, b] = s.props;
    const keep = { ...b! };
    s.props = s.props.filter((p) => p !== a && p !== b);
    for (const p of [a!, b!]) for (let ty = p.ty; ty < p.ty + p.h; ty++) for (let tx = p.tx; tx < p.tx + p.w; tx++) s.occupancy[ty * s.map.width + tx] = 0;
    createUnit(s, 1, 'dummy', keep.tx + keep.w / 2, keep.ty + keep.h / 2);
    resetProps(s);
    expect(s.props.some((p) => p.tx === a!.tx && p.ty === a!.ty)).toBe(true);
    expect(s.props.some((p) => p.tx === keep.tx && p.ty === keep.ty)).toBe(false);
    expect(s.props.length).toBe(all.length - 1);
    // Sorted by id, and calling it again adds nothing twice.
    resetProps(s);
    expect(s.props.filter((p) => p.tx === a!.tx && p.ty === a!.ty).length).toBe(1);
    expect(s.props.map((p) => p.id)).toEqual([...s.props.map((p) => p.id)].sort((x, y) => x - y));
  });
});
