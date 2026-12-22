import { describe, expect, it } from 'vitest';
import { check, length, scaled } from '../src/audio/recipe';
import { DEFAULT_SOUNDS, SLOTS } from '../src/audio/sounds';

describe('sound recipes', () => {
  it('every slot has a built-in sound, and every built-in sound is valid', () => {
    for (const s of SLOTS) {
      expect(DEFAULT_SOUNDS[s.id], s.id).toBeDefined();
      expect(check(DEFAULT_SOUNDS[s.id]), s.id).toEqual([]);
    }
  });
  it('bad recipes are refused with reasons a player can read', () => {
    expect(check({ layers: [] })).toContain('至少要有一層聲音');
    expect(check({ layers: [{ wave: 'kazoo', duration: 0.1 }] })[0]).toContain('wave');
    expect(check({ layers: [{ wave: 'sine', duration: 3, start: 2 }] })).toContain('整個音效最長 4 秒');
  });
  it('the sliders scale time and pitch', () => {
    const r = DEFAULT_SOUNDS.frag_boom!;
    expect(length(scaled(r, { time: 2 }))).toBeCloseTo(length(r) * 2);
    const i = r.layers.findIndex((l) => l.freq !== undefined);
    expect(scaled(r, { pitch: 2 }).layers[i]!.freq).toBeCloseTo(r.layers[i]!.freq! * 2);
  });
});
