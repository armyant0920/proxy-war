import { describe, expect, it } from 'vitest';
import { createMission, step, type GameState } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';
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
