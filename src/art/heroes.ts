// The squad mode's live-3D looks: heroes and creatures, the shipped models with this browser's
// edits from the character editor on top (drawn live, so they have a budget: BUDGETS in rig.ts).
import trooper from './models/heroes/trooper.json';
import dummy from './models/heroes/dummy.json';
import swarmer from './models/creatures/swarmer.json';
import swarmling from './models/creatures/swarmling.json';
import spitter from './models/creatures/spitter.json';
import burrower from './models/creatures/burrower.json';
import stinger from './models/creatures/stinger.json';
import hunter from './models/creatures/hunter.json';
import bloater from './models/creatures/bloater.json';
import webber from './models/creatures/webber.json';
import brute from './models/creatures/brute.json';
import mortar from './models/creatures/mortar.json';
import titan from './models/creatures/titan.json';
import { check, type ModelDef } from './rig';

/** The game's names for the hero models. */
export const HERO_NAMES: Record<string, string> = { trooper: '突擊隊長', dummy: '訓練假人' };
/** The game's names for the creature models (by unit type). */
export const CREATURE_NAMES: Record<string, string> = {
  swarmer: '突擊蟲', spitter: '吐酸蟲', burrower: '鑽地蟲', stinger: '刺針蟲', hunter: '獵殺者',
  bloater: '爆囊蟲', webber: '縛網蟲', brute: '重鎚獸', mortar: '腐炮蟲', titan: '甲殼巨獸', swarmling: '突擊幼蟲',
};

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
export const defaultHeroes = (): Record<string, ModelDef> => clone({ trooper, dummy }) as unknown as Record<string, ModelDef>;
export const defaultCreatures = (): Record<string, ModelDef> =>
  clone({ swarmer, swarmling, spitter, burrower, stinger, hunter, bloater, webber, brute, mortar, titan }) as unknown as Record<string, ModelDef>;

const STORE = { heroes: 'pw-art-heroes-v1', creatures: 'pw-art-creatures-v1' } as const;
type Group = keyof typeof STORE;

function saved(g: Group): Record<string, ModelDef> {
  try { return JSON.parse(localStorage.getItem(STORE[g]) ?? '{}') as Record<string, ModelDef>; } catch { return {}; }
}

function withEdits(g: Group, out: Record<string, ModelDef>): Record<string, ModelDef> {
  for (const [id, d] of Object.entries(saved(g))) if (out[id] && !check(d).length) out[id] = d;
  return out;
}

/** Hero models as the game draws them: defaults, with edits that still build. */
export const heroModels = (): Record<string, ModelDef> => withEdits('heroes', defaultHeroes());
/** Creature models as the game draws them (by unit type). */
export const creatureModels = (): Record<string, ModelDef> => withEdits('creatures', defaultCreatures());

function keep(g: Group, id: string, def: ModelDef | null): void {
  const s = saved(g);
  if (def) s[id] = def;
  else delete s[id];
  try { localStorage.setItem(STORE[g], JSON.stringify(s)); } catch { /* not kept */ }
}

/** Keep an edit (null: back to the default). */
export const saveHero = (id: string, def: ModelDef | null): void => keep('heroes', id, def);
export const saveCreature = (id: string, def: ModelDef | null): void => keep('creatures', id, def);
