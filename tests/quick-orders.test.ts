import { describe, expect, it } from 'vitest';
import { DEFAULT_ORDERS, MAX_PHRASE, MAX_PHRASES, removePhrase, tidy } from '../src/client/quick-orders';

describe("the captain's quick orders (v0.48)", () => {
  it('whatever was stored comes back sane: trimmed, no repeats, capped, places pointing at real phrases', () => {
    expect(tidy(null)).toEqual(DEFAULT_ORDERS);
    expect(tidy({ list: [] })).toEqual(DEFAULT_ORDERS);
    const q = tidy({ list: ['  跟我來 ', '跟我來', 'x'.repeat(60), 7, ...Array.from({ length: 30 }, (_, i) => `句${i}`)], slots: [0, 99, -3, 1.5] });
    expect(q.list[0]).toBe('跟我來');
    expect(q.list[1]).toHaveLength(MAX_PHRASE);
    expect(q.list).toHaveLength(MAX_PHRASES);
    expect(q.slots).toEqual([0, -1, -1, -1]);
  });

  it('removing a phrase empties its places; places after it follow it down', () => {
    const q = removePhrase({ list: ['a', 'b', 'c', 'd'], slots: [3, 1, 0, 2] }, 1);
    expect(q).toEqual({ list: ['a', 'c', 'd'], slots: [2, -1, 0, 1] });
  });
});
