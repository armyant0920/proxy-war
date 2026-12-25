import { describe, expect, it } from 'vitest';
import { BUDGETS, build, check, mergeByBone, modelStats, pose, THREE, type ModelDef } from '../src/art/rig';
import trooper from '../src/art/models/heroes/trooper.json';
import dummy from '../src/art/models/heroes/dummy.json';
import fs from 'fs';
import { SQUAD_CONTENT } from '../src/content/squad';

const TEAM: [string, string] = ['#3f7fd6', '#264c80'];
const parts = (m: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  m.traverse((o) => { if (typeof o.userData.part === 'number') out.push(o as THREE.Mesh); });
  return out.sort((a, b) => (a.userData.part as number) - (b.userData.part as number));
};

const DEF = {
  style: { rim: 0.4 },
  palette: { hi: '#ffffff', lo: '#000000' },
  bones: [{ id: 'body', at: [0, 0.5, 0] }, { id: 'flash', parent: 'body', at: [0, 0, 0.5], scale: 0 }],
  parts: [
    { bone: 'body', shape: 'box', size: [0.4, 1, 0.4], color: 'hi', shade: 'lo' },
    { bone: 'body', shape: 'box', size: [0.1, 0.1, 0.1], at: [0, 0.6, 0], color: 'hi', outline: false },
    { bone: 'flash', shape: 'gem', size: [0.2, 0.2, 0.2], color: 'hi', glow: true },
  ],
  anims: { attack: { length: 0.2, loop: false, tracks: { 'flash.scale.all': [[0, 0, 'linear'], [0.1, 1, 'linear'], [0.2, 0, 'linear']] } } },
} as unknown as ModelDef;

describe('model looks: two-tone parts, ink switch, edge light', () => {
  it('a part with shade runs from the shade colour at its bottom to its colour at its top', () => {
    const [body] = parts(build(DEF, TEAM, 'toon'));
    const pos = body!.geometry.getAttribute('position'), col = body!.geometry.getAttribute('color');
    expect(col).toBeTruthy();
    for (let i = 0; i < pos.count; i++) {
      const k = pos.getY(i) + 0.5; // 0 at the bottom, 1 at the top
      expect(col.getX(i)).toBeCloseTo(k, 5);
    }
    // Joined by bone, the corners keep their colours.
    const m = build(DEF, TEAM, 'toon');
    mergeByBone(m);
    const merged = (m.userData.bones.body as THREE.Object3D).children.find((o) => o.userData.merged && (o as THREE.Mesh).geometry.getAttribute('color')) as THREE.Mesh;
    const c = merged.geometry.getAttribute('color');
    let dark = 0, light = 0;
    for (let i = 0; i < c.count; i++) { if (c.getX(i) < 0.05) dark++; if (c.getX(i) > 0.95) light++; }
    expect(dark).toBeGreaterThan(0);
    expect(light).toBeGreaterThan(0);
  });

  it('outline: false leaves a part without its ink line', () => {
    const [body, small] = parts(build(DEF, TEAM, 'toon'));
    expect(body!.children.length).toBe(1);
    expect(small!.children.length).toBe(0);
  });

  it('the edge light carries over to the joined meshes', () => {
    const m = build(DEF, TEAM, 'toon');
    expect((parts(m)[0]!.material as THREE.Material).userData.rim).toBe(0.4);
    mergeByBone(m);
    const merged = (m.userData.bones.body as THREE.Object3D).children.find((o) => o.userData.merged) as THREE.Mesh;
    expect((merged.material as THREE.Material).userData.rim).toBe(0.4);
  });

  it('a bone shrunk to nothing is not drawn until a clip grows it', () => {
    const m = build(DEF, TEAM, 'toon');
    const flash = m.userData.bones.flash as THREE.Object3D;
    pose(m, DEF, 'idle', 0);
    expect(flash.visible).toBe(false);
    pose(m, DEF, 'attack', 0.1);
    expect(flash.visible).toBe(true);
    pose(m, DEF, 'attack', 0.2);
    expect(flash.visible).toBe(false);
  });

  it('a shade colour that is not in the palette is reported in plain words', () => {
    const bad = { ...DEF, parts: [{ shape: 'box', size: [1, 1, 1], color: 'hi', shade: 'nope' }] } as unknown as ModelDef;
    expect(check(bad).join()).toContain('下半部顏色「nope」');
  });
});

describe('hero models stay within the live-3D budget', () => {
  for (const [name, def] of [['trooper', trooper], ['dummy', dummy]] as const) {
    it(name, () => {
      expect(check(def as unknown as ModelDef)).toEqual([]);
      const s = modelStats(def as unknown as ModelDef);
      expect(s.parts).toBeLessThanOrEqual(BUDGETS.hero.parts);
      expect(s.triangles).toBeLessThanOrEqual(BUDGETS.hero.triangles);
      expect(s.batches).toBeLessThanOrEqual(BUDGETS.hero.batches);
    });
  }
});

describe('creature models (v0.53): every bug has one, within the creature budget', () => {
  const dir = 'src/art/models/creatures';
  const models = Object.fromEntries(fs.readdirSync(dir).map((f) => [f.replace('.json', ''), JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8')) as ModelDef]));
  it('each creature in the squad content has a model (by its unit type)', () => {
    for (const [id, u] of Object.entries(SQUAD_CONTENT.units)) if (u.creature) expect(models[id], id).toBeTruthy();
  });
  for (const [id, def] of Object.entries(models)) {
    it(id, () => {
      expect(check(def)).toEqual([]);
      const s = modelStats(def);
      expect(s.parts).toBeLessThanOrEqual(BUDGETS.creature.parts);
      expect(s.triangles).toBeLessThanOrEqual(BUDGETS.creature.triangles);
      for (const clip of ['idle', 'walk', 'attack']) expect(def.anims?.[clip], `${id} ${clip}`).toBeTruthy();
    });
  }
});
