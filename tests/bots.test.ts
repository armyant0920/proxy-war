import { describe, expect, it } from 'vitest';
import { runMatch } from '../src/bots/match';
import { ScriptedBot, STYLES } from '../src/bots/scripted';
import { TICK_RATE } from '../src/sim/index';

const MAX = TICK_RATE * 60 * 20; // 20 game minutes

describe('scripted bots', () => {
  it.each([1, 2, 3])('two bots play a full match to a result (seed %i)', (seed) => {
    const r = runMatch([new ScriptedBot(STYLES.balanced), new ScriptedBot(STYLES.rush)], { seed, maxTicks: MAX });
    expect(r.state.over).toBe(true);
    expect(r.winner).not.toBeNull();
    for (let p = 0; p < 2; p++) expect(r.rejected[p]! / Math.max(1, r.sent[p]!)).toBeLessThan(0.05);
  });

  it('mirror match also finishes', () => {
    const r = runMatch([new ScriptedBot(STYLES.balanced), new ScriptedBot(STYLES.balanced)], { seed: 4, maxTicks: MAX });
    expect(r.state.over).toBe(true);
  });

  it('same seed and same bots → identical match (ticks, winner, state hash)', () => {
    const play = () => runMatch([new ScriptedBot(STYLES.balanced), new ScriptedBot(STYLES.balanced)], { seed: 9, maxTicks: MAX });
    const a = play();
    const b = play();
    expect([a.ticks, a.winner, a.hash]).toEqual([b.ticks, b.winner, b.hash]);
  });

  it('beats a passive opponent', () => {
    const r = runMatch([null, new ScriptedBot(STYLES.balanced)], { seed: 5, maxTicks: MAX });
    expect(r.winner).toBe(1);
  });
});

describe('bot regressions', () => {
  it('seed 384307412 mirror match no longer stalls with armies stuck at home', () => {
    const r = runMatch([new ScriptedBot(STYLES.balanced), new ScriptedBot(STYLES.balanced)], { seed: 384307412, maxTicks: MAX });
    expect(r.state.over).toBe(true);
  });
});
