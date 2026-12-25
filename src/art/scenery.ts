// Scenery for the command modes' battlefield (v0.62.2): things that stand where nothing walks or
// builds (the map's blocked tiles). Models are data like every other; the squad missions' plain
// obstacles (rock pile, sandbags, crate) are among them. Painted once into the ground picture,
// so they cost nothing per frame and no memory after that.
import type { ModelDef } from './rig';
import { PROP_MODELS } from './props';
import boulder from './models/scenery/boulder.json';
import spire from './models/scenery/spire.json';
import slab from './models/scenery/slab.json';
import wreck from './models/scenery/wreck.json';
import barrels from './models/scenery/barrels.json';
import ruin from './models/scenery/ruin.json';

const OWN = { boulder, spire, slab, wreck, barrels, ruin } as unknown as Record<string, ModelDef>;

/** Every scenery model by id (the ids `content/battlefield.json` uses). */
export const SCENERY: Record<string, ModelDef> = { ...OWN, rocks: PROP_MODELS.rocks!, cover: PROP_MODELS.cover!, crate: PROP_MODELS.crate! };

/** A thinner ink line than a unit's: scenery is drawn small and should sit back. */
const INK = 0.014;
const tinted = new Map<string, Record<string, ModelDef>>();

/**
 * The scenery with its rock in a battlefield's own colours: palette slots named in `tint`
 * (rock, rockDark, rockLight…) take its colours.
 * The same objects every time for the same colours, so their sprites are baked once.
 */
export function sceneryModels(tint: Record<string, string> = {}): Record<string, ModelDef> {
  const key = JSON.stringify(tint);
  let set = tinted.get(key);
  if (!set) {
    set = {};
    for (const [id, def] of Object.entries(SCENERY)) {
      const mine = Object.fromEntries(Object.keys(def.palette ?? {}).filter((slot) => tint[slot]).map((slot) => [slot, tint[slot]!]));
      set[id] = { ...def, palette: { ...def.palette, ...mine }, style: { ...def.style, outline: INK } };
    }
    tinted.set(key, set);
  }
  return set;
}
