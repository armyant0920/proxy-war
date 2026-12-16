// Plays the impact test's bot matches off the main thread.
import { MATCHUPS, playGame } from '../bots/impact';
import { compileContent, type ContentSource } from '../content';
import { mapFromSource, type MapSource } from '../maps/format';

export interface ImpactJob { source: ContentSource | null; mapSource?: MapSource; seeds: number }

self.onmessage = (e: MessageEvent<ImpactJob>) => {
  const { source, mapSource, seeds } = e.data;
  const content = source ? compileContent(source) : undefined;
  const map = mapSource ? mapFromSource(mapSource) : undefined;
  for (const [a, b] of MATCHUPS)
    for (let seed = 1; seed <= seeds; seed++) self.postMessage({ t: 'row', row: playGame(a, b, seed, content, map) });
  self.postMessage({ t: 'done' });
};
