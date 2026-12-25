import { describe, expect, it } from 'vitest';
import { generateMap } from '../src/sim/map';
import { createGame, observe } from '../src/sim/index';
import { BATTLEFIELD, checkBattlefield, dress, GROUND_LOOKS, mapSeed } from '../src/client/battlefield';
import { SCENERY, sceneryModels } from '../src/art/scenery';
import { factionModels } from '../src/art/faction-models';
import { defaultModels } from '../src/art/bake';
import { check, type ModelDef } from '../src/art/rig';
import { checkDelivery } from '../scripts/pack-check';

const lum = (hex: string) => 0.299 * parseInt(hex.slice(1, 3), 16) + 0.587 * parseInt(hex.slice(3, 5), 16) + 0.114 * parseInt(hex.slice(5, 7), 16);

describe('the battlefield\'s dressing (v0.62.2)', () => {
  it('content/battlefield.json names only grounds and scenery that exist', () => {
    expect(checkBattlefield(BATTLEFIELD, Object.keys(GROUND_LOOKS), Object.keys(SCENERY))).toEqual([]);
    const bad = JSON.parse(JSON.stringify(BATTLEFIELD)) as typeof BATTLEFIELD;
    bad.themes[0]!.base = 'lava';
    bad.scenery.rock.inner.push('palm');
    bad.factions.human!.footing!.edge = 'moat' as 'slab';
    const said = checkBattlefield(bad, Object.keys(GROUND_LOOKS), Object.keys(SCENERY)).join('|');
    expect(said).toContain('沒有「lava」這種地表');
    expect(said).toContain('沒有「palm」這個場景物件');
    expect(said).toContain('factions.human.footing.edge');
  });

  it('no accent ground darkens its base much: a dark patch on the field reads as fog of war', () => {
    for (const t of BATTLEFIELD.themes) {
      for (const a of t.accents) {
        const darker = (lum(GROUND_LOOKS[t.base]!.base) - lum(GROUND_LOOKS[a]!.base)) * BATTLEFIELD.accentStrength;
        expect(darker, `${t.id}: ${a}`).toBeLessThan(40);
      }
    }
  });

  it('the same map is dressed the same way every time, and the map itself is left alone', () => {
    const map = generateMap(7);
    const before = Uint8Array.from(map.terrain);
    const a = dress(map, map.points, 2, mapSeed(map)), b = dress(map, map.points, 2, mapSeed(map));
    expect(a).toEqual(b);
    expect(map.terrain).toEqual(before);
    expect(dress(generateMap(8), map.points, 2, mapSeed(generateMap(8))).items).not.toEqual(a.items);
  });

  it('both halves of the map get the same ground and the same scenery (mirrored through the middle)', () => {
    for (const seed of [7, 8, 9, 12345]) {
      const map = generateMap(seed);
      const N = map.width * map.height;
      const d = dress(map, map.points, 2, mapSeed(map));
      for (const l of d.layers) for (let i = 0; i < N; i++) expect(l.alpha[i]).toBe(l.alpha[N - 1 - i]);
      for (let i = 0; i < N; i++) expect(d.scrap[i]).toBe(d.scrap[N - 1 - i]);
      const key = (kind: string, x: number, y: number) => `${kind}@${x.toFixed(3)},${y.toFixed(3)}`;
      const all = new Set(d.items.map((it) => key(it.kind, it.x, it.y)));
      for (const it of d.items) expect(all.has(key(it.kind, map.width - it.x, map.height - it.y)), `seed ${seed}: ${it.kind} at ${it.x},${it.y}`).toBe(true);
    }
  });

  it('scenery stands only on blocked tiles; every point has its pad; themes differ by map', () => {
    const themes = new Set<string>();
    for (const seed of [1, 2, 3, 7, 8, 9, 10, 11]) {
      const map = generateMap(seed);
      const d = dress(map, map.points, 2, mapSeed(map));
      themes.add(d.theme.id);
      expect(d.items.length).toBeGreaterThan(40);
      for (const it of d.items) {
        expect(map.terrain[Math.floor(it.y) * map.width + Math.floor(it.x)]).toBe(1);
        expect(SCENERY[it.kind]).toBeTruthy();
      }
      const pad = d.layers.at(-1)!;
      expect(pad.ground).toBe(d.theme.point);
      for (const p of map.points) expect(pad.alpha[Math.floor(p.y) * map.width + Math.floor(p.x)]).toBeGreaterThan(200);
      // Small clusters are rubble with a wreck or the like in the middle; big ones are rock.
      expect(d.scrap.some((v) => v === 1)).toBe(true);
    }
    expect(themes.size).toBeGreaterThan(1);
  });

  it('dressing reads nothing but what a player is shown (the observation\'s map and points)', () => {
    const state = createGame({ seed: 7 });
    const obs = observe(state, 0);
    const d = dress(obs.map, obs.points, obs.content.capture.radius, mapSeed(obs.map));
    expect(d.layers.length).toBeGreaterThan(1);
  });
});

describe('faction models (v0.62.2)', () => {
  const swarm = factionModels('swarm'), human = factionModels('human');
  const bugs = defaultModels('bugs'), grim = defaultModels('grim');

  it('the swarm\'s buildings are its own, not the human shapes in another skin; the grenadier is no longer a borrowed rifleman', () => {
    expect(Object.keys(swarm.buildings).sort()).toEqual(['biomass_node', 'spine_tower', 'swarm_hive']);
    for (const m of Object.values(swarm.buildings)) {
      expect(Object.values(bugs.buildings)).not.toContain(m);
      // Grown: nothing box-shaped in it.
      expect(m.parts.some((p) => p.shape === 'box')).toBe(false);
    }
    expect(human.units.grenadier).not.toBe(defaultModels('waste').units.rifleman);
    expect(human.units.grenadier).not.toBe(grim.units.rifleman);
  });

  it('each new model builds, shows its side\'s colour, has the clips its job needs, and is signed', () => {
    const made: [string, ModelDef, string[]][] = [
      ['swarm_hive', swarm.buildings.swarm_hive!, ['idle', 'attack']],
      ['biomass_node', swarm.buildings.biomass_node!, ['idle']],
      ['spine_tower', swarm.buildings.spine_tower!, ['idle', 'attack']],
      ['grenadier', human.units.grenadier!, ['idle', 'walk', 'attack', 'death']],
    ];
    for (const [id, m, clips] of made) {
      expect(check(m), id).toEqual([]);
      expect(checkDelivery('model', m), id).toEqual([]);
      expect(m.parts.filter((p) => p.color === 'team' || p.color === 'teamDark').length, id).toBeGreaterThanOrEqual(3);
      for (const c of clips) expect(m.anims?.[c], `${id}.${c}`).toBeTruthy();
    }
    // (The grenadier keeps the rifleman's bones, so it walks and falls the same way.)
    expect(human.units.grenadier!.bones!.map((b) => b.id)).toEqual(grim.units.rifleman!.bones!.map((b) => b.id));
  });

  it('scenery models build and the ones made for it are signed; an unsigned model is turned back', () => {
    for (const [id, m] of Object.entries(SCENERY)) expect(check(m), id).toEqual([]);
    for (const id of ['boulder', 'spire', 'slab', 'wreck', 'barrels', 'ruin']) expect(checkDelivery('model', SCENERY[id]), id).toEqual([]);
    expect(checkDelivery('model', { parts: [{ shape: 'box', color: 'team' }] })[0]).toContain('署名 "by" 是空的');
    expect(checkDelivery('model', { by: 'x', date: 'y', parts: [{ shape: 'box', color: 'mauve' }] }).join('|')).toContain('不在調色盤裡');
    // In a battlefield's colours: the rock slots change, the model is otherwise the same, and it is the same object next time.
    const t = BATTLEFIELD.themes[0]!;
    const tinted = sceneryModels({ ...t.stone });
    expect(tinted.boulder!.palette!.rock).toBe(t.stone.rock);
    expect(tinted.boulder!.parts).toBe(SCENERY.boulder!.parts);
    expect(sceneryModels({ ...t.stone }).boulder).toBe(tinted.boulder);
  });
});
