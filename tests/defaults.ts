// The default content's tables under their old names, typed with the ids the
// tests use (the engine itself reads state.content).
import { DEFAULT_CONTENT } from '../src/content';
import type { BuildingDef, HeroDef, SkillDef, TalentDef, UnitDef } from '../src/content/types';

const C = DEFAULT_CONTENT;
export const UNITS = C.units as Record<'rifleman' | 'assault' | 'heavy' | 'commander' | 'vanguard', UnitDef>;
export const BUILDINGS = C.buildings as Record<'hq' | 'barracks' | 'collector' | 'tower' | 'medic', BuildingDef>;
export const SKILLS = C.skills as Record<'rally' | 'artillery' | 'charge' | 'guard', SkillDef>;
export const TALENTS = C.talents as Record<string, TalentDef> & { guard_thorns: TalentDef };
export const HEROES = C.heroes as Record<'commander' | 'vanguard', HeroDef>;
export const HERO_RULES = C.heroRules;
export const ECONOMY = C.economy;
export const CAPTURE = C.capture;
export const ZONE_RADIUS = C.zoneRadius;
