import { readFileSync } from 'node:fs';
import { compileContent, validateContent, type ContentError } from './compile';
import type { Content, ContentSource } from './types';

/** Node only: read, validate and compile a content pack file. Throws with every problem listed. */
export function loadContentFile(path: string): Content {
  const src = readContentFile(path);
  const errors = validateContent(src);
  if (errors.length) throw new Error(formatErrors(path, errors));
  return compileContent(src as ContentSource);
}

export function readContentFile(path: string): unknown {
  const text = readFileSync(path, 'utf8');
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`${path}: not valid JSON (${(e as Error).message})`);
  }
}

export function formatErrors(path: string, errors: ContentError[]): string {
  return [`${path}: ${errors.length} problem(s)`, ...errors.map((e) => `  ${e.path || '(root)'}: ${e.message}`)].join('\n');
}
