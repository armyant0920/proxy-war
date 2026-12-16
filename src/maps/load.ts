import { readFileSync } from 'node:fs';
import type { Content } from '../content/types';
import type { GameMap } from '../sim/types';
import { mapFromSource, mapRulesFor, validateMap, type MapError, type MapSource } from './format';

/** Node only: read, validate and load a map file against the game's content. Throws listing every problem. */
export function loadMapFile(path: string, content: Content): GameMap {
  const src = readMapFile(path);
  const errors = validateMap(src, mapRulesFor(content));
  if (errors.length) throw new Error(formatMapErrors(path, errors));
  return mapFromSource(src as MapSource);
}

export function readMapFile(path: string): unknown {
  const text = readFileSync(path, 'utf8');
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${path}: not valid JSON (${(e as Error).message})`);
  }
}

export function formatMapErrors(path: string, errors: MapError[]): string {
  return [`${path}: ${errors.length} problem(s)`, ...errors.map((e) => `  ${e.path || '(root)'}: ${e.message}${e.at ? `  [at ${e.at.x}, ${e.at.y}]` : ''}`)].join('\n');
}
