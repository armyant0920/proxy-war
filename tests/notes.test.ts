import { describe, expect, it } from 'vitest';
import { LocalAgents } from '../src/bots/local';
import { Gateway } from '../src/gateway/gateway';
import { BUDGETS, NOTES, TICK_RATE, createGame, hashState, step } from '../src/sim/index';
import { addUnit, cmd, testGame } from './helpers';

describe('decision log', () => {
  it('records the reason of an accepted order, with what the order was', () => {
    const s = testGame();
    const gw = new Gateway(s, ['agent', 'agent']);
    const u = addUnit(s, 0, 'rifleman', 10, 5);
    gw.submit(0, { type: 'attackMove', unitIds: [u.id], x: 30, y: 10, note: 'probe the center before committing' });
    gw.submit(0, { type: 'stop', unitIds: [u.id] }); // no note → nothing logged
    expect(gw.notes).toEqual([
      { tick: 0, pid: 0, role: 'lead', detachment: null, kind: 'order', text: 'probe the center before committing', order: '攻擊移動 1 單位 → (30,10)' },
    ]);
  });

  it('logs nothing for refused orders (budget or permission)', () => {
    const s = testGame();
    const gw = new Gateway(s, ['agent', 'agent']);
    for (let i = 0; i < BUDGETS.agent.commands.capacity; i++) gw.submit(0, { type: 'stop', unitIds: [] });
    expect(gw.submit(0, { type: 'stop', unitIds: [], note: 'x' }).ok).toBe(false);
    cmd(s, 0, { type: 'createDetachment', name: 'north', unitIds: [], share: 30 });
    const sub = gw.addSub(0, s.detachments[0]!.id);
    if (!sub.ok) throw new Error('sub');
    const hq = s.buildings.find((b) => b.owner === 0)!;
    expect(gw.submit(sub.id, { type: 'produce', buildingId: hq.id, unitType: 'rifleman', note: 'y' }).ok).toBe(false);
    expect(gw.notes).toEqual([]);
  });

  it('reports are capped in length and rate, and carry the sub-agent’s detachment', () => {
    const s = testGame();
    const gw = new Gateway(s, ['agent', 'agent']);
    cmd(s, 0, { type: 'createDetachment', name: 'north', unitIds: [], share: 30 });
    const sub = gw.addSub(0, s.detachments[0]!.id);
    if (!sub.ok) throw new Error('sub');
    expect(gw.report(sub.id, 'x'.repeat(NOTES.maxReport + 50)).ok).toBe(true);
    expect(gw.report(sub.id, 'again')).toEqual({ ok: false, reason: 'TOO_FREQUENT' });
    for (let i = 0; i < NOTES.minReportGapSeconds * TICK_RATE; i++) step(s);
    expect(gw.report(sub.id, 'later').ok).toBe(true);
    expect(gw.notes.map((n) => [n.role, n.detachment, n.text.length])).toEqual([
      ['sub', 'north', NOTES.maxReport],
      ['sub', 'north', 5],
    ]);
  });

  it('each side gets only its own entries; "all" is for debug and spectators', () => {
    const s = testGame();
    const gw = new Gateway(s, ['agent', 'agent']);
    gw.report(0, 'blue plan');
    gw.report(1, 'red plan');
    expect(gw.notesFor(0, 0).entries.map((e) => e.text)).toEqual(['blue plan']);
    expect(gw.notesFor(1, 0).entries.map((e) => e.text)).toEqual(['red plan']);
    expect(gw.notesFor('all', 0)).toMatchObject({ next: 2 });
    expect(gw.notesFor(0, 1).entries).toEqual([]); // nothing new for blue since entry 1
  });

  it('reasons never change the game', () => {
    const play = (withNotes: boolean) => {
      const s = createGame({ seed: 3 });
      const ids = s.units.filter((u) => u.owner === 0).map((u) => u.id);
      step(s, [{ player: 0, command: { type: 'attackMove', unitIds: ids, x: 40, y: 22, ...(withNotes ? { note: 'go' } : {}) } }]);
      for (let i = 0; i < 400; i++) step(s);
      return hashState(s);
    };
    expect(play(true)).toBe(play(false));
  });

  it('lead + detachments: the lead and both sub-agents each leave their own trail', () => {
    const s = createGame({ seed: 7 });
    const local = new LocalAgents(s, ['lead', 'balanced']);
    while (!s.over && s.tick < 20 * 120) step(s, local.commands());
    const mine = local.gw.notesFor(0, 0).entries;
    const who = new Set(mine.map((n) => `${n.role}:${n.detachment ?? '-'}`));
    expect(who).toEqual(new Set(['lead:-', 'sub:north', 'sub:south']));
    expect(mine.some((n) => n.kind === 'report' && n.role === 'sub')).toBe(true);
    expect(mine.every((n) => n.pid === 0)).toBe(true);
  });
});

describe('lead bot regression', () => {
  it('after splitting, the lead never gives unit orders to detached units (only economy + assignments)', async () => {
    const s = createGame({ seed: 7 });
    const local = new LocalAgents(s, ['lead', 'balanced']);
    let split = false;
    const leadUnitOrders: string[] = [];
    while (!s.over && s.tick < 20 * 150) {
      const cmds = local.commands();
      if (s.detachments.some((d) => d.owner === 0)) split = true;
      // Commands queued this tick by side 0's lead are logged with role "lead".
      step(s, cmds);
    }
    for (const n of local.gw.notesFor(0, 0).entries)
      if (n.role === 'lead' && n.kind === 'order' && /佔領|攻擊|移動/.test(n.order ?? '') && n.tick > 20 * 31) leadUnitOrders.push(`${n.tick}: ${n.order}`);
    expect(split).toBe(true);
    expect(leadUnitOrders).toEqual([]);
  });
});
