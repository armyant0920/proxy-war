// Hero versus (v0.60): the same battle and content as a normal game, with two rule changes that
// make driving one hero worth it (after Heroes-of-the-Storm-like games: no personal economy,
// leaving the army to take a point costs the hero nothing):
//   - experience is shared by the whole side (a kill anywhere counts for the hero);
//   - every skill is there from level 1 (a game is 5–8 minutes; a skill at level 3 came too late).
// A function of whatever content the game uses (the default, or a custom pack), not a pack of its own.
import { compileContent } from './compile';
import { DEFAULT_SOURCE } from './index';
import type { Content, ContentSource } from './types';

/** Tiles from a death the hero still earns for it: the whole map. */
const SHARED_XP_RADIUS = 9999;

export function heroVersusSource(base: ContentSource): ContentSource {
  const s = JSON.parse(JSON.stringify(base)) as ContentSource;
  s.id = `${s.id}_hero_versus`;
  s.name = `${s.name}（英雄對抗）`;
  s.heroRules.xpRadius = SHARED_XP_RADIUS;
  for (const h of Object.values(s.heroes)) for (const id of h.skills) if (s.skills[id]) s.skills[id]!.unlock = 1;
  return s;
}

export const HERO_VERSUS_CONTENT: Content = compileContent(heroVersusSource(DEFAULT_SOURCE));
