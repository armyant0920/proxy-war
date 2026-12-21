// The squad heroes' looks: the shipped models with this browser's edits from the character
// editor on top (drawn live in 3D up close, so they have a budget: BUDGETS.hero in rig.ts).
import trooper from './models/heroes/trooper.json';
import dummy from './models/heroes/dummy.json';
import { check, type ModelDef } from './rig';

const STORE = 'pw-art-heroes-v1';

/** The game's names for the hero models. */
export const HERO_NAMES: Record<string, string> = { trooper: '突擊隊長', dummy: '訓練假人' };

export const defaultHeroes = (): Record<string, ModelDef> =>
  JSON.parse(JSON.stringify({ trooper, dummy })) as Record<string, ModelDef>;

function saved(): Record<string, ModelDef> {
  try { return JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, ModelDef>; } catch { return {}; }
}

/** Hero models as the game draws them: defaults, with edits that still build. */
export function heroModels(): Record<string, ModelDef> {
  const out = defaultHeroes();
  for (const [id, d] of Object.entries(saved())) if (out[id] && !check(d).length) out[id] = d;
  return out;
}

/** Keep an edit (null: back to the default). */
export function saveHero(id: string, def: ModelDef | null): void {
  const s = saved();
  if (def) s[id] = def;
  else delete s[id];
  try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* not kept */ }
}
