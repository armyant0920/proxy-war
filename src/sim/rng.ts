/**
 * Deterministic seeded RNG (mulberry32). The only source of randomness
 * allowed inside the simulation. State is a plain number so it can be
 * stored in GameState and hashed.
 */
export function nextRandom(state: { rngState: number }): number {
  let t = (state.rngState = (state.rngState + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Integer in [0, n). */
export function randomInt(state: { rngState: number }, n: number): number {
  return Math.floor(nextRandom(state) * n);
}
