import { describe, expect, it } from 'vitest';
import { Gateway } from '../src/gateway/gateway';
import { runMatch } from '../src/bots/match';
import { ScriptedBot, STYLES } from '../src/bots/scripted';
import { BUDGETS, TICK_RATE, step } from '../src/sim/index';
import { addUnit, testGame } from './helpers';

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
  });
});
