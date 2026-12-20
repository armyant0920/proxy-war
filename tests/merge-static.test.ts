import { describe, expect, it } from 'vitest';
import { build, mergeStatic, THREE, type ModelDef } from '../src/art/rig';

// An obstacle-like model: plain parts, one mirrored (two meshes for one part).
const DEF: ModelDef = {
  palette: { a: '#8d877b', b: '#6d685f' },
  parts: [
    { shape: 'box', size: [0.7, 0.7, 0.7], at: [0, 0.35, 0], color: 'a' },
    { shape: 'box', size: [0.1, 0.6, 0.1], at: [0.3, 0.3, 0.3], color: 'b', mirror: true },
    { shape: 'sphere', size: [0.3], at: [0, 0.8, 0], color: 'b' },
  ],
} as unknown as ModelDef;

describe('mergeStatic (obstacles as two meshes)', () => {
  it('keeps every part, in order, as one coloured mesh and one ink mesh', () => {
    const plain = build(DEF, ['#888888', '#555555'], 'toon');
    let meshes = 0;
    plain.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes++; });
    expect(meshes).toBe(8); // 4 part meshes (one mirrored), each with an ink line

    const m = mergeStatic(build(DEF, ['#888888', '#555555'], 'toon'));
    const kids = m.group.children as THREE.Mesh[];
    expect(kids.length).toBe(2);
    expect(m.parts).toBe(4);
    const body = kids[0]!.geometry, ink = kids[1]!.geometry;
    const full = body.getAttribute('position').count;
    expect(body.getAttribute('color').count).toBe(full);

    // Fewer parts shown → less of each mesh drawn, never more; all parts → the whole mesh.
    const drawn: number[] = [];
    for (let n = 1; n <= 4; n++) { m.upTo(n); drawn.push(body.drawRange.count); }
    for (let i = 1; i < drawn.length; i++) expect(drawn[i]!).toBeGreaterThan(drawn[i - 1]!);
    expect(drawn[3]).toBe(full);
    m.upTo(4);
    expect(ink.drawRange.count).toBe(ink.getAttribute('position').count);
    m.upTo(1);
    expect(ink.drawRange.count).toBeLessThan(ink.getAttribute('position').count);
  });
});
