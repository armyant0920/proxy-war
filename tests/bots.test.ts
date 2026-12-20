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
  }, 30_000); // two whole matches: slow when the machine is busy (as issue #97)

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

describe('local agents (offline client path)', () => {
  it('lead + two sub-agents through the in-process gateway: they split, join, and the game ends', async () => {
    const { LocalAgents } = await import('../src/bots/local');
    const { createGame, step } = await import('../src/sim/index');
    const s = createGame({ seed: 7 });
    const local = new LocalAgents(s, ['lead', 'balanced']);
    let maxDetachments = 0;
    while (!s.over && s.tick < MAX) {
      step(s, local.commands());
      maxDetachments = Math.max(maxDetachments, s.detachments.filter((d) => d.owner === 0).length);
    }
    expect(maxDetachments).toBe(2);
    expect(local.agents.filter((a) => a.pid === 0).map((a) => a.role).sort()).toEqual(['lead', 'sub', 'sub']);
    expect(s.over).toBe(true);
  });
});
