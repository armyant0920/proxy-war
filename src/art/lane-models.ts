// The lane game's own looks (英雄對抗, v0.64; made by prototypes/character-lab/gen_lanes.py):
// three heroes, three troops, three buildings, and how tall each kind stands on the field. A
// hero lane game is read by size before anything else: a hero is the biggest body, a troop a
// little over half of one, a tower two and a half heroes tall, the base the biggest thing on
// the map (docs/hero-lanes.md, "外觀").
import tower from './models/lanes/tower.json';
import fort from './models/lanes/fort.json';
import base from './models/lanes/base.json';
import blade from './models/lanes/lane_blade.json';
import gunner from './models/lanes/lane_gunner.json';
import siege from './models/lanes/lane_siege.json';
import bulwark from './models/lanes/bulwark.json';
import longshot from './models/lanes/longshot.json';
import emberseer from './models/lanes/emberseer.json';
import type { ModelDef } from './rig';

const M = (x: unknown): ModelDef => x as ModelDef;

/** Building models by content id; made in tiles (1 unit = 1 tile), so they are drawn as they are. */
export const LANE_BUILDINGS: Record<string, ModelDef> = { lane_tower: M(tower), lane_fort: M(fort), lane_base: M(base) };

/** Hero models by content id: each drawn live, bone by bone (a clip for its basic attack and for each ability). */
export const LANE_HEROES: Record<string, ModelDef> = { bulwark: M(bulwark), longshot: M(longshot), emberseer: M(emberseer) };

/** Troop models by content id: drawn in batches, every one of a kind and side alike. */
export const LANE_TROOPS: Record<string, ModelDef> = { lane_blade: M(blade), lane_gunner: M(gunner), lane_siege: M(siege) };

/**
 * How tall a unit's body is drawn, in tiles, by content id (its model is scaled to this, whatever
 * room the unit takes in the game: bodies in a lane game are far bigger than the circle they stand on).
 * Heroes about 3 (the caster's number is the top of its staff: its body is about 3 too); the bulky one a little taller and much wider; troops 55 to 65% of a hero; the
 * siege machine low, but as long as a hero is tall.
 */
export const LANE_TALL: Record<string, number> = { bulwark: 3.1, longshot: 3.0, emberseer: 4.0, lane_blade: 1.65, lane_gunner: 1.7, lane_siege: 1.45 };
