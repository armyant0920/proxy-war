import { describe, expect, it } from 'vitest';
import schemaJson from '../content/content.schema.json';
import { LAB_SOURCE } from '../src/content/lab';
import { validateContent } from '../src/content/index';

// Patrol #69: the JSON schema described effect blocks by `do` only, so editors
// could not hint the other fields; switches were not type-checked.

type Node = { properties?: Record<string, unknown>; allOf?: { if: { properties: { do?: { const: string } } }; then: { properties?: Record<string, unknown>; required?: string[] } }[] };
const effect = (schemaJson as unknown as { definitions: Record<string, Node> }).definitions.effect!;

/** Fields the schema allows for one kind of block. */
function fieldsOf(kind: string): Set<string> {
  const rule = effect.allOf?.find((r) => r.if.properties.do?.const === kind && r.then.properties);
  return new Set([...Object.keys(effect.properties ?? {}), ...Object.keys(rule?.then.properties ?? {})]);
}

function* blocks(list: unknown): Generator<Record<string, unknown>> {
  if (!Array.isArray(list)) return;
  for (const e of list as Record<string, unknown>[]) {
    yield e;
    for (const k of ['onHit', 'onEnd', 'onLand']) yield* blocks(e[k]);
  }
}

describe('content schema for effect blocks', () => {
  it('every block kind has its fields described, and every field used in the lab content is among them', () => {
    const kinds = (effect.properties!.do as { enum: string[] }).enum;
    for (const k of kinds) expect(fieldsOf(k).size, k).toBeGreaterThan(1);
    const missing: string[] = [];
    for (const [id, sk] of Object.entries(LAB_SOURCE.skills))
      for (const e of blocks(sk.effects)) for (const key of Object.keys(e)) if (!fieldsOf(String(e.do)).has(key)) missing.push(`${id}: ${String(e.do)}.${key}`);
    expect(missing).toEqual([]);
  });

  it('pierce and blocked must be true or false (the text "false" would switch them on)', () => {
    const bad = JSON.parse(JSON.stringify(LAB_SOURCE));
    bad.skills.rifle.effects[0].pierce = 'false';
    bad.skills.shotgun.effects[0].blocked = 'no';
    const errs = validateContent(bad).map((e) => e.path);
    expect(errs).toContain('skills.rifle.effects[0].pierce');
    expect(errs).toContain('skills.shotgun.effects[0].blocked');
    const ok = JSON.parse(JSON.stringify(LAB_SOURCE));
    ok.skills.rifle.effects[0].pierce = true;
    expect(validateContent(ok)).toEqual([]);
  });
});
