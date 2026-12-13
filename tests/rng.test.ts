import { describe, expect, it } from 'vitest';
import { nextRandom } from '../src/sim/rng';

describe('rng', () => {
  it('is deterministic for the same seed', () => {
    const a = { rngState: 42 };
    const b = { rngState: 42 };
    const sa = Array.from({ length: 5 }, () => nextRandom(a));
    const sb = Array.from({ length: 5 }, () => nextRandom(b));
    expect(sa).toEqual(sb);
    for (const v of sa) expect(v >= 0 && v < 1).toBe(true);
  });
});
