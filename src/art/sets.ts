// Model sets the player made in the character editor from a design brief, kept in this browser.
// No 3D code here, so the menus can list them without loading the 3D engine.

export interface SavedSet {
  id: string;
  name: string;
  /** Same shape as a built-in set: { units: {id: model}, buildings: {id: model} }. */
  models: { units: Record<string, unknown>; buildings: Record<string, unknown> };
}

const KEY = 'pw-art-custom-sets';

export function customSets(): SavedSet[] {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]') as SavedSet[];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function saveCustomSet(set: SavedSet): void {
  const all = customSets().filter((s) => s.id !== set.id);
  all.push(set);
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(all)); } catch { /* not kept: browser storage full or off */ }
}

export function deleteCustomSet(id: string): void {
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(customSets().filter((s) => s.id !== id))); } catch { /* ignore */ }
}

/** Built-in sets, as the menus show them (ids as in bake.ts MODEL_SETS). */
export const BUILTIN_SETS = [
  { id: 'grim', name: '未來戰爭（統一風格）', short: '未來戰爭' },
  { id: 'waste', name: '廢土拾荒（設定稿）', short: '廢土拾荒' },
  { id: 'bugs', name: '外星蟲族（設定稿）', short: '外星蟲族' },
  { id: 'mixed', name: '混搭（第一版）', short: '混搭' },
];

/** Every set the player can pick: built-in first, then their own. */
export function allSets(): { id: string; name: string; short: string }[] {
  return [...BUILTIN_SETS, ...customSets().map((s) => ({ id: s.id, name: `自訂：${s.name}`, short: s.name }))];
}
