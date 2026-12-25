// Which models each faction's units and buildings wear on the battlefield (v0.61.2). The human
// side has its own set. The swarm's three buildings are its own (v0.62.2: grown, not built), as
// is the human grenadier; the swarm's units still borrow the squad missions' creatures and its
// broodmother the "bugs" set's commander (a work package: docs/briefs). A unit with no model
// here is drawn as the plain shape, as before.
import type { ModelDef } from './rig';
import grenadier from './models/grim/grenadier.json';
import hive from './models/swarm/hive.json';
import node from './models/swarm/node.json';
import spine from './models/swarm/spine.json';
import { defaultModels, type ModelSet } from './bake';
import { defaultCreatures } from './heroes';

const made = new Map<string, ModelSet>();

/** (The same objects every time for a faction: sprites baked from them are kept between matches.) */
export function factionModels(faction: string | undefined): ModelSet {
  const id = faction === 'swarm' ? 'swarm' : 'human';
  let set = made.get(id);
  if (!set) made.set(id, (set = make(id)));
  return set;
}

function make(faction: string): ModelSet {
  const grim = defaultModels('grim');
  if (faction !== 'swarm') {
    return { units: { ...grim.units, grenadier: grenadier as unknown as ModelDef }, buildings: { ...grim.buildings } };
  }
  const bugs = defaultModels('bugs');
  const c = defaultCreatures() as Record<string, ModelDef>;
  return {
    units: {
      grub: c.swarmling!, acid_spitter: c.spitter!, shellbug: c.brute!, tunneler: c.burrower!,
      broodmother: bugs.units.commander!, hunter_hero: c.hunter!,
    },
    buildings: { swarm_hive: hive as unknown as ModelDef, biomass_node: node as unknown as ModelDef, spine_tower: spine as unknown as ModelDef },
  };
}
