// The lane game's own looks (英雄對抗, v0.64; made by prototypes/character-lab/gen_lanes.py):
// buildings, and how tall each kind of thing stands on the field. A hero lane game is read by
// size before anything else: a hero is the biggest body, a troop a little over half of one, a
// tower two and a half heroes tall, the base the biggest thing on the map (docs/hero-lanes.md).
import tower from './models/lanes/tower.json';
import fort from './models/lanes/fort.json';
import base from './models/lanes/base.json';
import type { ModelDef } from './rig';

const M = (x: unknown): ModelDef => x as ModelDef;

/** Building models by content id; made in tiles (1 unit = 1 tile), so they are drawn as they are. */
export const LANE_BUILDINGS: Record<string, ModelDef> = { lane_tower: M(tower), lane_fort: M(fort), lane_base: M(base) };

/**
 * How tall a unit's body is drawn, in tiles, by content id (its model is scaled to this, whatever
 * room the unit takes in the game: bodies in a lane game are far bigger than the circle they stand on).
 */
export const LANE_TALL: Record<string, number> = { striker: 3.0, lane_blade: 1.8, lane_gunner: 1.8, lane_siege: 2.0 };
