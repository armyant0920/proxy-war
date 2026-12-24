import squadOverlay from '../../content/squad.json';
import campaign from '../../content/campaign.json';
import landing from '../../levels/landing.json';
import hive from '../../levels/hive.json';
import depot from '../../levels/depot.json';
import webs from '../../levels/webs.json';
import maul from '../../levels/maul.json';
import corridors from '../../levels/corridors.json';
import corners from '../../levels/corners.json';
import gasfield from '../../levels/gasfield.json';
import outpost from '../../levels/outpost.json';
import arcade from '../../levels/arcade.json';
import type { Level } from '../sim/types';
import type { Campaign } from './campaign';
import { compileContent } from './compile';
import { LAB_SOURCE, overlaySource } from './lab';
import type { Content, ContentSource } from './types';

/** Squad missions' content: the hero test area's content plus content/squad.json. */
export const SQUAD_SOURCE: ContentSource = overlaySource(LAB_SOURCE, squadOverlay as unknown as Record<string, Record<string, unknown>>);
export const SQUAD_CONTENT: Content = compileContent(SQUAD_SOURCE);

/** The first level (levels/hive.json). */
export const HIVE_LEVEL = hive as unknown as Level;

/** The squad levels, in the campaign's order (levels/*.json). */
export const SQUAD_LEVELS: { id: string; level: Level }[] = [
  // 1: the landing zone (v0.60): walking, firing, rolling, giving orders.
  { id: 'landing', level: landing as unknown as Level },
  { id: 'hive', level: HIVE_LEVEL },
  { id: 'depot', level: depot as unknown as Level },
  { id: 'webs', level: webs as unknown as Level },
  // corridors, gasfield, corners: outsourced maps (Grok 4.5, docs/briefs/integration.md「第五批」), fixed to be playable.
  { id: 'corridors', level: corridors as unknown as Level },
  { id: 'gasfield', level: gasfield as unknown as Level },
  { id: 'corners', level: corners as unknown as Level },
  { id: 'maul', level: maul as unknown as Level },
  // 9: the open level (v0.56): every kind of step, growth, supplies and the titan.
  { id: 'outpost', level: outpost as unknown as Level },
];

/** The campaign (content/campaign.json): those levels as chapters, each with its briefing (v0.60). */
export const SQUAD_CAMPAIGN = campaign as unknown as Campaign;
/** One-round levels (v0.60; `arcade: true`): not part of the order above, picked on their own. */
export const ARCADE_LEVELS: { id: string; level: Level }[] = [{ id: 'arcade', level: arcade as unknown as Level }];

/** Any squad level by id (the ordered ones, then the one-round ones). */
export function squadLevel(id: string): { id: string; level: Level } | undefined {
  return SQUAD_LEVELS.find((l) => l.id === id) ?? ARCADE_LEVELS.find((l) => l.id === id);
}
