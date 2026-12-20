import { describe, expect, it } from 'vitest';
import { applyCommand, createMission, observe, step, type GameState } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';
import { squadCommands } from '../src/bots/squad';

/** Four seats on the scripted plan (nobody playing), checking in once a second. Returns the game. */
function playOut(seed: number, maxSeconds = 300): GameState {
  const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, seed, []);
  for (let t = 0; t < maxSeconds * 20 && !s.over; t++) {
    if (t % 20 === 0)
      for (const seat of s.mission!.squad) for (const c of squadCommands(observe(s, seat), seat)) applyCommand(s, seat, c);
    step(s);
  }
  return s;
}

describe('a squad on its own', () => {
  it('plays the first level through: door, bomb, out', () => {
    const s = playOut(1);
    expect({ phase: s.mission!.phase, seconds: Math.round(s.tick / 20) }).toMatchObject({ phase: 'won' });
  }, 60_000);
});
