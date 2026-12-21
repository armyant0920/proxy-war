import labOverlay from '../../content/hero-lab.json';
import { compileContent } from './compile';
import { DEFAULT_SOURCE } from './index';
import type { Content, ContentSource } from './types';

/** Tables an overlay can add entries to (or replace entries of). */
const TABLES = ['units', 'buildings', 'skills', 'talents', 'heroes', 'statuses', 'props', 'grounds'] as const;

/**
 * A content pack with another pack's entries laid over it, table by table:
 * entries with the same key are replaced, new ones are added, the rest stays.
 */
export function overlaySource(base: ContentSource, overlay: Partial<Record<(typeof TABLES)[number], Record<string, unknown>>> & Record<string, unknown>): ContentSource {
  const out = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
  for (const t of TABLES) {
    const add = overlay[t];
    if (!add) continue;
    out[t] = { ...((out[t] as Record<string, unknown>) ?? {}), ...JSON.parse(JSON.stringify(add)) };
  }
  return out as unknown as ContentSource;
}

/** The hero test area's content overlay (content/hero-lab.json). */
export const LAB_OVERLAY = labOverlay as unknown as Record<string, Record<string, unknown>>;
/** Default content plus the hero test area's statuses, obstacles, hero and skills. */
export const LAB_SOURCE: ContentSource = overlaySource(DEFAULT_SOURCE, LAB_OVERLAY);
export const LAB_CONTENT: Content = compileContent(LAB_SOURCE);
