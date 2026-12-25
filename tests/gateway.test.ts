import { describe, expect, it } from 'vitest';
import { Gateway } from '../src/gateway/gateway';
import { runMatch } from '../src/bots/match';
import { ScriptedBot, STYLES } from '../src/bots/scripted';
import { BUDGETS, MODES, TICK_RATE, step } from '../src/sim/index';
import { addUnit, cmd, testGame } from './helpers';

describe('gateway budgets', () => {
  it('agent commands: burst up to capacity, then refused until game time refills', () => {
    const s = testGame();
    const gw = new Gateway(s, ['agent', 'agent']);
    const u = addUnit(s, 0, 'rifleman', 5, 5);
    const cmd = { type: 'stop' as const, unitIds: [u.id] };
    const cap = BUDGETS.agent.commands.capacity;
    for (let i = 0; i < cap; i++) expect(gw.submit(0, cmd).ok).toBe(true);
    const r = gw.submit(0, cmd);
    expect(r).toMatchObject({ ok: false, reason: 'ACTION_BUDGET' });
    expect((r as { retryInTicks: number }).retryInTicks).toBeGreaterThan(0);
    // The other seat has its own budget.
    expect(gw.submit(1, cmd).ok).toBe(true);
    // One second of game time refills perSecond tokens.
    for (let i = 0; i < TICK_RATE; i++) step(s, gw.drain());
    expect(gw.budget(0).commands).toBe(Math.floor(BUDGETS.agent.commands.perSecond));
  });

  it('budgets do not refill while the game is not advancing (paused)', () => {
    const s = testGame();
    const gw = new Gateway(s, ['agent', 'agent']);
    const cap = BUDGETS.agent.observations!.capacity;
    for (let i = 0; i < cap; i++) expect(gw.observe(0).ok).toBe(true);
    expect(gw.observe(0)).toMatchObject({ ok: false, reason: 'OBSERVE_BUDGET' });
    expect(gw.observe(0).ok).toBe(false);
  });

  it('humans only have an anti-macro cap and unlimited views', () => {
    const s = testGame();
    const gw = new Gateway(s, ['human', 'agent']);
    for (let i = 0; i < 100; i++) expect(gw.observe(0).ok).toBe(true);
    const cap = BUDGETS.human.commands.capacity;
    let accepted = 0;
    for (let i = 0; i < cap + 5; i++) if (gw.submit(0, { type: 'stop', unitIds: [] }).ok) accepted++;
    expect(accepted).toBe(cap);
    expect(gw.budget(0).observations).toBeNull();
  });

  it('observations carry the seat budget and are still fog-filtered', () => {
    const s = testGame();
    const gw = new Gateway(s, ['agent', 'agent']);
    const hidden = addUnit(s, 1, 'rifleman', 30, 3);
    step(s);
    const o = gw.observe(0);
    expect(o.ok).toBe(true);
    if (!o.ok) return;
    expect(o.obs.budget.commands).toBe(BUDGETS.agent.commands.capacity);
    expect(o.obs.units.some((u) => u.id === hidden.id)).toBe(false);
  });

  it('rejects seats that do not exist', () => {
    const s = testGame();
    const gw = new Gateway(s, ['agent', 'agent']);
    expect(gw.submit(5, { type: 'stop', unitIds: [] })).toMatchObject({ ok: false, reason: 'NOT_SEATED' });
  });
});

describe('bots under agent budgets', () => {
  it.each([1, 2, 3])('two scripted bots through the gateway still finish (seed %i), rarely over budget', (seed) => {
    const r = runMatch([new ScriptedBot(STYLES.balanced), new ScriptedBot(STYLES.rush)], { seed, maxTicks: 20 * 60 * 20, budgets: true });
    expect(r.state.over).toBe(true);
    for (let p = 0; p < 2; p++) expect(r.overBudget[p]! / Math.max(1, r.sent[p]! + r.overBudget[p]!)).toBeLessThan(0.05);
  });

  it('same seed with budgets is still fully deterministic', () => {
    const play = () => runMatch([new ScriptedBot(STYLES.balanced), new ScriptedBot(STYLES.balanced)], { seed: 4, maxTicks: 20 * 60 * 20, budgets: true });
    expect(play().hash).toBe(play().hash);
  }, 30_000); // two full 20-minute matches: slow when the machine is busy (issue #97)
});

describe('detachments: budget split and permissions', () => {
  const side = MODES.standard!.sideCommands;

  it('the lead keeps what is not given away; shares add up to the side total', () => {
    const s = testGame();
    const gw = new Gateway(s, ['agent', 'agent']);
    expect(gw.budget(0)).toMatchObject({ commandsPerSecond: side.perSecond, sharePercent: 100 });
    cmd(s, 0, { type: 'createDetachment', name: 'north', unitIds: [], share: 40 });
    cmd(s, 0, { type: 'createDetachment', name: 'south', unitIds: [], share: 25 });
    const [n, so] = s.detachments;
    const a = gw.addSub(0, n!.id);
    const b = gw.addSub(0, so!.id);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    const rates = [gw.budget(0), gw.budget(a.id), gw.budget(b.id)].map((x) => x.commandsPerSecond);
    expect(rates[0]).toBeCloseTo(side.perSecond * 0.35, 10);
    expect(rates[1]).toBeCloseTo(side.perSecond * 0.4, 10);
    expect(rates[2]).toBeCloseTo(side.perSecond * 0.25, 10);
    expect(rates.reduce((x, y) => x + y, 0)).toBeCloseTo(side.perSecond, 10);
    // Re-split takes effect at once.
    cmd(s, 0, { type: 'updateDetachment', detachmentId: n!.id, share: 10 });
    expect(gw.budget(a.id).commandsPerSecond).toBeCloseTo(side.perSecond * 0.1, 10);
    expect(gw.budget(0).commandsPerSecond).toBeCloseTo(side.perSecond * 0.65, 10);
  });

  it('a sub-agent commands only its own detachment, and only unit orders', () => {
    const s = testGame();
    const gw = new Gateway(s, ['agent', 'agent']);
    const mine = addUnit(s, 0, 'rifleman', 10, 5);
    const other = addUnit(s, 0, 'rifleman', 12, 5);
    const enemy = addUnit(s, 1, 'rifleman', 30, 5);
    cmd(s, 0, { type: 'createDetachment', name: 'north', unitIds: [mine.id], share: 50 });
    const sub = gw.addSub(0, s.detachments[0]!.id);
    if (!sub.ok) throw new Error('sub');
    expect(gw.submit(sub.id, { type: 'move', unitIds: [mine.id], x: 5, y: 5 }).ok).toBe(true);
    expect(gw.submit(sub.id, { type: 'move', unitIds: [mine.id, other.id], x: 5, y: 5 })).toMatchObject({ reason: 'NOT_YOUR_UNITS' });
    expect(gw.submit(sub.id, { type: 'move', unitIds: [enemy.id], x: 5, y: 5 })).toMatchObject({ reason: 'NOT_YOUR_UNITS' });
    const hq = s.buildings.find((b) => b.owner === 0)!;
    expect(gw.submit(sub.id, { type: 'produce', buildingId: hq.id, unitType: 'rifleman' })).toMatchObject({ reason: 'LEAD_ONLY' });
    expect(gw.submit(sub.id, { type: 'assignUnits', unitIds: [other.id], detachmentId: s.detachments[0]!.id })).toMatchObject({ reason: 'LEAD_ONLY' });
    // The lead may command anything on its side.
    expect(gw.submit(0, { type: 'move', unitIds: [mine.id, other.id], x: 5, y: 5 }).ok).toBe(true);
    // The sub-agent sees the whole side (shared vision) and knows its role.
    const o = gw.observe(sub.id);
    expect(o.ok && o.obs.you).toEqual({ role: 'sub', detachment: s.detachments[0]!.id });
  });

  it('one agent per detachment; a disbanded detachment leaves its agent without orders', () => {
    const s = testGame();
    const gw = new Gateway(s, ['human', 'agent']);
    cmd(s, 0, { type: 'createDetachment', name: 'north', unitIds: [], share: 30 });
    const d = s.detachments[0]!;
    const a = gw.addSub(0, d.id);
    expect(a.ok).toBe(true);
    expect(gw.addSub(0, d.id)).toMatchObject({ ok: false, reason: 'DETACHMENT_TAKEN' });
    expect(gw.addSub(1, d.id)).toMatchObject({ ok: false, reason: 'NO_DETACHMENT' }); // not that side's
    if (!a.ok) return;
    cmd(s, 0, { type: 'disbandDetachment', detachmentId: d.id });
    expect(gw.submit(a.id, { type: 'stop', unitIds: [] })).toMatchObject({ reason: 'NO_DETACHMENT' });
    gw.remove(a.id);
    expect(gw.agentsOn(0)).toBe(0); // human seats are not agents
  });

  it('a 0% detachment cannot spend orders (its units still follow their stance)', () => {
    const s = testGame();
    const gw = new Gateway(s, ['agent', 'agent']);
    const u = addUnit(s, 0, 'rifleman', 10, 5);
    cmd(s, 0, { type: 'createDetachment', name: 'idle', unitIds: [u.id], share: 0 });
    const sub = gw.addSub(0, s.detachments[0]!.id);
    if (!sub.ok) throw new Error('sub');
    const r = gw.submit(sub.id, { type: 'stop', unitIds: [u.id] });
    expect(r).toMatchObject({ ok: false, reason: 'ACTION_BUDGET' });
    expect((r as { retryInTicks?: number }).retryInTicks).toBeUndefined();
  });
});
