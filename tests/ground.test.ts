import { describe, expect, it } from 'vitest';
import { createMission, observe } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT, SQUAD_SOURCE } from '../src/content/squad';
import { validateContent } from '../src/content/compile';

describe('grounds (v0.45)', () => {
  it('a level lays its grounds per tile, and the observation carries them', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0]);
    const g = s.map.ground!;
    expect(g.names).toEqual(['sand', 'metal', 'grate', 'cracked_concrete', 'light_infestation']);
    const at = (x: number, y: number) => g.names[g.tiles[y * s.map.width + x]!];
    expect(at(5, 5)).toBe('sand');
    expect(at(16, 5)).toBe('cracked_concrete');
    expect(at(24, 15)).toBe('metal');
    expect(at(30, 5)).toBe('light_infestation');
    expect(at(40, 5)).toBe('grate');
    expect(observe(s, 0).map.ground).toBe(g);
  });

  it('a level naming a ground the content lacks is refused', () => {
    expect(() => createMission({ ...HIVE_LEVEL, ground: { default: 'lava' } }, SQUAD_CONTENT)).toThrow(/unknown ground lava/);
  });

  it('bad ground recipes are reported in plain paths', () => {
    const bad = JSON.parse(JSON.stringify(SQUAD_SOURCE));
    bad.grounds.metal.base = 'grey';
    bad.grounds.metal.marks.push({ kind: 'sparkle', color: '#ffffff', density: 9 });
    bad.props.hive.creep.ground = 'nothing';
    const paths = validateContent(bad).map((e) => e.path);
    expect(paths).toEqual(expect.arrayContaining(['grounds.metal.base', 'grounds.metal.marks[2].kind', 'grounds.metal.marks[2].density', 'props.hive.creep.ground']));
  });
});
