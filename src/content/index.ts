import defaultSource from '../../content/default.json';
import { compileContent } from './compile';
import type { Content, ContentSource } from './types';

export * from './types';
export { compileContent, validateContent, hashSource, TICK_RATE, type ContentError } from './compile';

/** The built-in content source (content/default.json) and its compiled form. */
export const DEFAULT_SOURCE = defaultSource as unknown as ContentSource;
export const DEFAULT_CONTENT: Content = compileContent(DEFAULT_SOURCE);
