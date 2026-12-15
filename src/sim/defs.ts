import type { BuildingDef, Content, HeroDef, SkillDef, UnitDef } from '../content/types';

// Lookups into the game's content that fail loudly: content is validated when
// compiled, so a missing id here is a bug (or a command naming a bad id, which
// commands.ts checks before it gets here).

type HasContent = { content: Content };

const missing = (what: string, id: string): never => {
  throw new Error(`content has no ${what} "${id}"`);
};

export const unitDef = (s: HasContent, t: string): UnitDef => s.content.units[t] ?? missing('unit', t);
export const buildingDef = (s: HasContent, t: string): BuildingDef => s.content.buildings[t] ?? missing('building', t);
export const skillDef = (s: HasContent, id: string): SkillDef => s.content.skills[id] ?? missing('skill', id);
export const heroDef = (s: HasContent, id: string): HeroDef => s.content.heroes[id] ?? missing('hero', id);

/** For validating ids that arrive in commands: own keys only, so "toString" or "__proto__" never match. */
export const hasDef = (table: Record<string, unknown>, id: unknown): id is string =>
  typeof id === 'string' && Object.hasOwn(table, id);
