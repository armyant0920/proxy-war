import { describe, expect, it } from 'vitest';
import { MODES, observe } from '../src/sim/index';
import { UNITS } from './defaults';
import { addUnit, cmd, run, testGame } from './helpers';

describe('stances', () => {
  it('rejects unknown stances and other players’ units', () => {
    const s = testGame();
    const a = addUnit(s, 0, 'rifleman', 10, 5);
    const e = addUnit(s, 1, 'rifleman', 30, 5);
    expect(cmd(s, 0, { type: 'setStance', unitIds: [a.id], stance: 'berserk' as never })).toEqual({ ok: false, reason: 'BAD_STANCE' });
    expect(cmd(s, 0, { type: 'setStance', unitIds: [e.id], stance: 'hold' })).toEqual({ ok: false, reason: 'NO_UNITS' });
    expect(cmd(s, 0, { type: 'setStance', unitIds: [a.id], stance: 'hold' }).ok).toBe(true);
    expect(a.stance).toBe('hold');
  });

  it('hold: does not leave its spot to chase; defensive does', () => {
    const s = testGame();
    const held = addUnit(s, 0, 'rifleman', 10.5, 3.5);
    const free = addUnit(s, 0, 'rifleman', 10.5, 15.5);
    cmd(s, 0, { type: 'setStance', unitIds: [held.id], stance: 'hold' });
    // Enemies just outside rifle range but inside the defensive engage radius.
    const e1 = addUnit(s, 1, 'rifleman', 16.6, 3.5);
    const e2 = addUnit(s, 1, 'rifleman', 16.6, 15.5);
    for (const e of [e1, e2]) {
      e.cooldown = 1e9;
      e.stance = 'hold';
    }
    run(s, 40);
    expect(Math.abs(held.x - 10.5) + Math.abs(held.y - 3.5)).toBeLessThan(0.2);
    expect(free.x).toBeGreaterThan(10.8);
  });

  it('aggressive: engages enemies the defensive stance ignores', () => {
    const s = testGame();
    const agg = addUnit(s, 0, 'assault', 10.5, 3.5);
    const def = addUnit(s, 0, 'assault', 10.5, 15.5);
    cmd(s, 0, { type: 'setStance', unitIds: [agg.id], stance: 'aggressive' });
    for (const y of [3.5, 15.5]) {
      const e = addUnit(s, 1, 'rifleman', 16.4, y);
      e.cooldown = 1e9;
      e.stance = 'hold'; // targets stay put so only our stance decides
    }
    run(s, 30);
    expect(agg.x).toBeGreaterThan(11.5);
    expect(Math.abs(def.x - 10.5)).toBeLessThan(0.2);
  });

  it('skirmish: a ranged unit backs off from a melee attacker while reloading', () => {
    const s = testGame();
    const sk = addUnit(s, 0, 'rifleman', 15.5, 3.5);
    const st = addUnit(s, 0, 'rifleman', 15.5, 15.5);
    cmd(s, 0, { type: 'setStance', unitIds: [sk.id], stance: 'skirmish' });
    sk.hp = st.hp = 1e9;
    addUnit(s, 1, 'assault', 17.5, 3.5).hp = 1e9;
    addUnit(s, 1, 'assault', 17.5, 15.5).hp = 1e9;
    run(s, 60);
    expect(sk.x).toBeLessThan(st.x - 0.5);
  });
});

describe('detachments', () => {
  it('create, assign, rename, re-share and disband', () => {
    const s = testGame();
    const [a, b, c] = [0, 1, 2].map((i) => addUnit(s, 0, 'rifleman', 10 + i, 5));
    expect(cmd(s, 0, { type: 'createDetachment', name: ' north ', unitIds: [a!.id, b!.id], share: 40, mission: 'hold A' }).ok).toBe(true);
    const d = s.detachments[0]!;
    expect(d).toMatchObject({ owner: 0, name: 'north', share: 40, mission: 'hold A' });
    expect([a!.detachment, b!.detachment, c!.detachment]).toEqual([d.id, d.id, null]);
    expect(cmd(s, 0, { type: 'assignUnits', unitIds: [c!.id], detachmentId: d.id }).ok).toBe(true);
    expect(cmd(s, 0, { type: 'assignUnits', unitIds: [a!.id], detachmentId: null }).ok).toBe(true);
    expect(a!.detachment).toBeNull();
    expect(cmd(s, 0, { type: 'updateDetachment', detachmentId: d.id, share: 60, name: 'n2' }).ok).toBe(true);
    expect(d).toMatchObject({ share: 60, name: 'n2' });
    expect(cmd(s, 0, { type: 'disbandDetachment', detachmentId: d.id }).ok).toBe(true);
    expect(s.detachments).toHaveLength(0);
    expect([b!.detachment, c!.detachment]).toEqual([null, null]);
  });

  it('enforces names, the 100% total and the mode’s detachment limit', () => {
    const s = testGame();
    expect(cmd(s, 0, { type: 'createDetachment', name: '  ', unitIds: [], share: 10 })).toEqual({ ok: false, reason: 'BAD_NAME' });
    expect(cmd(s, 0, { type: 'createDetachment', name: 'a', unitIds: [], share: 70 }).ok).toBe(true);
    expect(cmd(s, 0, { type: 'createDetachment', name: 'a', unitIds: [], share: 10 })).toEqual({ ok: false, reason: 'NAME_TAKEN' });
    expect(cmd(s, 0, { type: 'createDetachment', name: 'b', unitIds: [], share: 31 })).toEqual({ ok: false, reason: 'SHARE_EXCEEDED' });
    expect(cmd(s, 0, { type: 'createDetachment', name: 'b', unitIds: [], share: 10.5 })).toEqual({ ok: false, reason: 'BAD_ARGS' });
    const limit = MODES[s.mode]!.maxAgentsPerSide - 1;
    for (let i = 1; i < limit; i++) expect(cmd(s, 0, { type: 'createDetachment', name: `d${i}`, unitIds: [], share: 0 }).ok).toBe(true);
    expect(cmd(s, 0, { type: 'createDetachment', name: 'x', unitIds: [], share: 0 })).toEqual({ ok: false, reason: 'TOO_MANY_DETACHMENTS' });
    // The other side has its own limit and total.
    expect(cmd(s, 1, { type: 'createDetachment', name: 'a', unitIds: [], share: 100 }).ok).toBe(true);
  });

  it('a side cannot touch the other side’s detachments, and never sees them', () => {
    const s = testGame();
    cmd(s, 0, { type: 'createDetachment', name: 'north', unitIds: [], share: 30, mission: 'secret plan' });
    const d = s.detachments[0]!;
    expect(cmd(s, 1, { type: 'disbandDetachment', detachmentId: d.id })).toEqual({ ok: false, reason: 'NO_DETACHMENT' });
    expect(cmd(s, 1, { type: 'updateDetachment', detachmentId: d.id, share: 0 })).toEqual({ ok: false, reason: 'NO_DETACHMENT' });
    expect(observe(s, 1).detachments).toEqual([]);
    expect(observe(s, 0).detachments).toEqual([{ id: d.id, name: 'north', mission: 'secret plan', share: 30, unitIds: [] }]);
  });

  it('own units in the observation carry stance and detachment', () => {
    const s = testGame();
    const a = addUnit(s, 0, 'rifleman', 10, 5);
    cmd(s, 0, { type: 'createDetachment', name: 'n', unitIds: [a.id], share: 0 });
    cmd(s, 0, { type: 'setStance', unitIds: [a.id], stance: 'aggressive' });
    const o = observe(s, 0).units.find((u) => u.id === a.id)!;
    expect(o).toMatchObject({ stance: 'aggressive', detachment: s.detachments[0]!.id, maxHp: UNITS.rifleman.hp });
  });
});
