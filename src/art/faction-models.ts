// Which models each faction's units and buildings wear on the battlefield (v0.61.2). The human
// side has its own set; the swarm borrows the squad missions' creatures for its units and the
// "bugs" set for its hero and buildings until it has models of its own (a work package:
// docs/briefs). A unit with no model here is drawn as the plain shape, as before.
import type { ModelDef } from './rig';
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
    // (The grenadier has no model yet: the wasteland set's rifleman stands in, so it is told apart from the rifleman.)
    return { units: { ...grim.units, grenadier: defaultModels('waste').units.rifleman! }, buildings: { ...grim.buildings } };
  }
  const bugs = defaultModels('bugs');
  const c = defaultCreatures() as Record<string, ModelDef>;
  return {
    units: {
      grub: c.swarmling!, acid_spitter: c.spitter!, shellbug: c.brute!, tunneler: c.burrower!,
      broodmother: bugs.units.commander!, hunter_hero: c.hunter!,
    },
    buildings: { swarm_hive: bugs.buildings.hq!, biomass_node: bugs.buildings.collector!, spine_tower: bugs.buildings.tower! },
  };
}
