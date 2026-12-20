import squadOverlay from '../../content/squad.json';
import hive from '../../levels/hive.json';
import type { Level } from '../sim/types';
import { compileContent } from './compile';
import { LAB_SOURCE, overlaySource } from './lab';
import type { Content, ContentSource } from './types';

/** Squad missions' content: the hero test area's content plus content/squad.json. */
export const SQUAD_SOURCE: ContentSource = overlaySource(LAB_SOURCE, squadOverlay as unknown as Record<string, Record<string, unknown>>);
export const SQUAD_CONTENT: Content = compileContent(SQUAD_SOURCE);

/** The first level (levels/hive.json). */
export const HIVE_LEVEL = hive as unknown as Level;
