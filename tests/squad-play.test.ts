import { describe, expect, it } from 'vitest';
import { createMission, step, type GameState } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT, SQUAD_LEVELS } from '../src/content/squad';
import { LocalAgents } from '../src/bots/local';

/** Four seats on the scripted plan (nobody playing), through the gateway like any agents. */
function playOut(seed: number, maxSeconds = 300): GameState {
  const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, seed, []);
  const agents = new LocalAgents(s, ['squad', 'squad', 'squad', 'squad', null]);
  for (let t = 0; t < maxSeconds * 20 && !s.over; t++) step(s, agents.commands());
  return s;
}

describe('a squad on its own', () => {
  it('plays the first level through: door, bomb, out', () => {
    const s = playOut(1);
    expect({ phase: s.mission!.phase }).toEqual({ phase: 'won' });
  }, 60_000);
});

describe('every level can be played through by the squad on its own', () => {
  for (const { id, level } of SQUAD_LEVELS) {
    it(id, () => {
      const s = createMission(level, SQUAD_CONTENT, 1, []);
      const agents = new LocalAgents(s, ['squad', 'squad', 'squad', 'squad', null]);
      // The open demo level is meant to take a while (v0.56: 5 minutes and more with a person leading).
      const cap = level.steps ? 900 : 300;
      for (let t = 0; t < cap * 20 && !s.over; t++) step(s, agents.commands());
      expect({ id, phase: s.mission!.phase }).toEqual({ id, phase: 'won' });
      if (id === 'outpost') expect(s.tick / 20).toBeGreaterThan(180);
    }, 180_000);
  }
});
