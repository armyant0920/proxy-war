import { describe, expect, it } from 'vitest';
import schemaJson from '../content/content.schema.json';
import { MATCHUPS, playGame, summarize } from '../src/bots/impact';
import { applyCommand, createGame, step } from '../src/sim/index';
import { compileContent, DEFAULT_SOURCE, validateContent, type ContentSource } from '../src/content';
import {
  changedPaths, clone, countUnder, duplicateEntry, fromText, getAt, references, removeEntry, schemaAt, sectionOf, sections, setAt, type Schema,
} from '../src/editor/content-model';

const ROOT = schemaJson as unknown as Schema;
const src = () => clone(DEFAULT_SOURCE) as unknown as Record<string, unknown>;

describe('content editor model', () => {
  it('every value in the default pack has a schema node, so the form can show it', () => {
    const missing: string[] = [];
    const walk = (v: unknown, path: (string | number)[]) => {
      if (path.length && path[0] !== '$schema' && !schemaAt(ROOT, path)) missing.push(path.join('.'));
      if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...path, i]));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, [...path, k]);
    };
    walk(DEFAULT_SOURCE, []);
    expect(missing).toEqual([]);
  });

  it('lists every top-level field in exactly one section, and every entry of every table', () => {
    const groups = sections(ROOT, src());
    const cols = groups.filter((g) => g.collection).map((g) => g.collection!);
    const top = Object.keys(ROOT.properties!).filter((k) => k !== '$schema' && !cols.includes(k));
    for (const k of top) {
      const owners = groups.flatMap((g) => g.sections).filter((s) => (s.fields ? s.fields.includes(k) : s.path[0] === k));
      expect(owners.length, k).toBeGreaterThan(0);
      expect(sectionOf(groups, k) ?? sectionOf(groups, `${k}.x`), k).not.toBeNull();
    }
    const units = groups.find((g) => g.collection === 'units')!;
    expect(units.sections.map((s) => s.key)).toEqual(Object.keys(DEFAULT_SOURCE.units).map((k) => `units.${k}`));
    // A hero entry has no name of its own; it borrows the hero unit's.
    expect(groups.find((g) => g.collection === 'heroes')!.sections[0]!.title).toBe(`${DEFAULT_SOURCE.units.commander!.name} commander`);
    expect(sectionOf(groups, 'units.heavy.hp')).toBe('units.heavy');
    expect(sectionOf(groups, 'economy.popCap')).toBe('economy');
    expect(sectionOf(groups, 'zoneRadius')).toBe('rules');
  });

  it('edits by path, tracks changes against the default, and parses inputs by schema', () => {
    const s = src();
    setAt(s, ['units', 'heavy', 'hp'], 300);
    setAt(s, ['units', 'heavy', 'fromTowers'], undefined);
    setAt(s, ['buildings', 'barracks', 'produces'], fromText('rifleman, heavy， assault', schemaAt(ROOT, ['buildings', 'barracks', 'produces']), ROOT));
    expect(getAt(s, ['units', 'heavy', 'hp'])).toBe(300);
    expect(getAt(s, ['buildings', 'barracks', 'produces'])).toEqual(['rifleman', 'heavy', 'assault']);
    const ch = changedPaths(s, DEFAULT_SOURCE);
    expect([...ch].sort()).toEqual(['buildings.barracks.produces', 'units.heavy.fromTowers', 'units.heavy.hp']);
    expect(countUnder(ch, ['units', 'heavy'])).toBe(2);
    expect(fromText('1.5', schemaAt(ROOT, ['units', 'heavy', 'range']), ROOT)).toBe(1.5);
    expect(fromText('abc', schemaAt(ROOT, ['units', 'heavy', 'range']), ROOT)).toBe('abc'); // left for validation to flag
    expect(fromText('  ', schemaAt(ROOT, ['units', 'heavy', 'range']), ROOT)).toBeUndefined();
    expect(fromText('0, 100, 250', schemaAt(ROOT, ['heroRules', 'levels']), ROOT)).toEqual([0, 100, 250]);
    expect(validateContent(s)).toEqual([]);
  });

  it('duplicates and removes entries; references point at what still uses an id', () => {
    const s = src();
    expect(duplicateEntry(s, 'units', 'rifleman', 'Bad Id')).toMatch(/id/);
    expect(duplicateEntry(s, 'units', 'rifleman', 'heavy')).toMatch(/已經存在/);
    expect(duplicateEntry(s, 'units', 'rifleman', 'sniper')).toBeNull();
    expect((s.units as Record<string, { name: string }>).sniper!.name).toMatch(/複製/);
    expect(validateContent(s)).toEqual([]);
    expect(references(s, 'units', 'heavy')).toEqual(['buildings.barracks.produces.1']);
    expect(references(s, 'units', 'commander')).toContain('heroes.commander');
    expect(references(s, 'skills', 'rally').sort()).toEqual(['heroes.commander.skills.0', 'talents.rally_mend.mods.0.on', 'talents.rally_shield.mods.0.on', 'talents.rally_wide.mods.0.on']);
    // A copied unit added to the HQ's list can be produced in a game.
    (s.buildings as Record<string, { produces: string[] }>).hq!.produces.push('sniper');
    const g = createGame({ seed: 1, content: compileContent(s as unknown as ContentSource) });
    const hq = g.buildings.find((x) => x.owner === 0 && x.type === 'hq')!;
    expect(applyCommand(g, 0, { type: 'produce', buildingId: hq.id, unitType: 'sniper' })).toMatchObject({ ok: true });
    for (let i = 0; i < 20 * 10; i++) step(g, []);
    expect(g.units.some((u) => u.owner === 0 && u.type === 'sniper')).toBe(true);
    removeEntry(s, 'units', 'heavy');
    expect(validateContent(s).map((e) => e.path)).toContain('buildings.barracks.produces[1]');
  });
});

describe('impact test', () => {
  it('plays the same game for the same seed and content; bots skip what edited content removed instead of crashing', () => {
    const a = playGame('balanced', 'rush', 2);
    const b = playGame('balanced', 'rush', 2);
    expect(a.ticks).toBe(b.ticks);
    expect(a.winner).toBe(b.winner);
    const s = clone(DEFAULT_SOURCE) as ContentSource;
    delete (s.buildings as Record<string, unknown>).tower; // valid content, but the scripted bots build towers
    expect(validateContent(s)).toEqual([]);
    const noTower = playGame('balanced', 'balanced', 1, compileContent(s));
    expect(noTower.error).toBeUndefined();
    expect(noTower.made[0]!.collector).toBeGreaterThan(0);
    // No barracks, a renamed collector and only one hero: still plays.
    const t = clone(DEFAULT_SOURCE) as ContentSource;
    const B = t.buildings as Record<string, unknown>;
    B.mine = B.collector;
    delete B.collector;
    delete B.barracks;
    delete (t.heroes as Record<string, unknown>).vanguard;
    delete (t.units as Record<string, unknown>).vanguard;
    expect(validateContent(t)).toEqual([]);
    const other = playGame('rush', 'balanced', 3, compileContent(t));
    expect(other.error).toBeUndefined();
    expect(other.made[0]!.mine).toBeGreaterThan(0);
    expect(other.made[0]!.commander).toBeGreaterThan(0);
    // A game that throws is counted as failed, not as a draw.
    const failedRow = { ...a, winner: null, error: 'boom' };
    const sum = summarize([a, failedRow], [['balanced', 'rush']]);
    expect(sum[0]).toMatchObject({ games: 2, failed: 1, none: 0 });
    expect(MATCHUPS).toHaveLength(4);
  }, 60_000);
});
