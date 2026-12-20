// The player's own sounds (made in the sound editor), kept in this browser and laid over the
// built-in ones. Also whether sound is on.
import { DEFAULT_SOUNDS } from './sounds';
import type { Recipe } from './recipe';

const KEY = 'proxy-war:sounds';
const MUTE = 'proxy-war:muted';

function load(): Record<string, Recipe> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Recipe>; } catch { return {}; }
}

export function soundFor(id: string): Recipe | undefined {
  return load()[id] ?? DEFAULT_SOUNDS[id];
}

export function isCustom(id: string): boolean {
  return id in load();
}

export function saveSound(id: string, r: Recipe | null): void {
  const all = load();
  if (r) all[id] = r; else delete all[id];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* not kept */ }
}

/** Every slot's current recipe (for exporting a whole set). */
export function allSounds(): Record<string, Recipe> {
  return { ...DEFAULT_SOUNDS, ...load() };
}

export function isMuted(): boolean {
  try { return localStorage.getItem(MUTE) === '1'; } catch { return false; }
}
export function setMuted(m: boolean): void {
  try { localStorage.setItem(MUTE, m ? '1' : '0'); } catch { /* not kept */ }
}
