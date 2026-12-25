// Lane games' content and levels (v0.63, docs/hero-lanes.md): content/lanes.json laid over the
// squad missions' content (so the hero's weapons, statuses and grounds are the same things),
// with its own hero rules (more levels, respawn that grows with level), and the lane levels.
import lanesOverlay from '../../content/lanes.json';
import twinpass from '../../levels/lane-twinpass.json';
import type { LaneLevel } from '../sim/types';
import { compileContent } from './compile';
import { overlaySource } from './lab';
import { SQUAD_SOURCE } from './squad';
import type { Content, ContentSource, HeroRules } from './types';

function lanesSource(): ContentSource {
  const s = overlaySource(SQUAD_SOURCE, lanesOverlay as unknown as Record<string, Record<string, unknown>>);
  s.id = 'lanes';
  s.name = '英雄對抗（推線）';
  s.heroRules = JSON.parse(JSON.stringify((lanesOverlay as unknown as { heroRules: HeroRules }).heroRules)) as HeroRules;
  return s;
}

/** Lane games' content: squad content plus content/lanes.json. */
export const LANES_SOURCE: ContentSource = lanesSource();
export const LANES_CONTENT: Content = compileContent(LANES_SOURCE);

/** The lane levels (levels/lane-*.json); the first is the one the title screen starts. */
export const LANE_LEVELS: { id: string; level: LaneLevel }[] = [{ id: 'twinpass', level: twinpass as unknown as LaneLevel }];

/** A lane level by id. */
export function laneLevel(id: string): { id: string; level: LaneLevel } | undefined {
  return LANE_LEVELS.find((l) => l.id === id);
}
