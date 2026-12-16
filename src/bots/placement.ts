import { buildingDef, UNEXPLORED, type BuildingType, type Observation, type Vec } from '../sim/index';

const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * A free spot (top-left tile) for a building, worked out from an observation
 * only: footprint on explored open ground, building center within `radius` of
 * `anchor`, one free tile kept around every known building so units can get
 * out. Closest to `aim` wins; ties by y then x. Used by the scripted bots and
 * by the MCP bridge (so an agent can say "build a tower at point C").
 * The server still validates the order (canPlaceBuilding).
 */
export function findSpot(obs: Observation, type: BuildingType, anchor: Vec, radius: number, aim: Vec): { tx: number; ty: number } | null {
  const def = buildingDef(obs, type);
  const { width, height, terrain } = obs.map;
  let best: { tx: number; ty: number; score: number } | null = null;
  for (let ty = Math.floor(anchor.y - radius - def.h); ty <= anchor.y + radius; ty++)
    for (let tx = Math.floor(anchor.x - radius - def.w); tx <= anchor.x + radius; tx++) {
      if (tx < 0 || ty < 0 || tx + def.w > width || ty + def.h > height) continue;
      const c = { x: tx + def.w / 2, y: ty + def.h / 2 };
      if (dist(c, anchor) > radius) continue;
      let ok = true;
      for (let y = ty; y < ty + def.h && ok; y++)
        for (let x = tx; x < tx + def.w && ok; x++) {
          const i = y * width + x;
          if (terrain[i] !== 0 || obs.vision[i] === UNEXPLORED) ok = false;
        }
      if (!ok) continue;
      if (obs.buildings.some((b) => tx < b.tx + b.w + 1 && tx + def.w > b.tx - 1 && ty < b.ty + b.h + 1 && ty + def.h > b.ty - 1)) continue;
      const score = dist(c, aim);
      if (!best || score < best.score || (score === best.score && (ty < best.ty || (ty === best.ty && tx < best.tx)))) best = { tx, ty, score };
    }
  return best ? { tx: best.tx, ty: best.ty } : null;
}

/** A point `by` tiles from `from` in the direction of `to`. */
export function toward(from: Vec, to: Vec, by: number): Vec {
  const len = dist(from, to) || 1;
  return { x: from.x + ((to.x - from.x) / len) * by, y: from.y + ((to.y - from.y) / len) * by };
}
