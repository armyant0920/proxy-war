// What the lane game's picture tools read from the page (developer tools: scripts/lane-shots.mjs,
// scripts/feel.mjs; on only while the page's `data-probe` is set). Everything here comes from the
// player's own observation, like the rest of the screen.
import type { Observation } from '../sim/index';

/** One thing in sight, for a tool: what it is, whose, where on the map and on the page. */
export interface ProbeThing { id: number; type: string; kind: 'hero' | 'troop' | 'tower' | 'fort' | 'base'; mine: boolean; x: number; y: number; hp: number; sx: number; sy: number; me?: boolean }

/** Every unit and standing lane building in sight, as JSON (`data-view`). */
export function laneView(obs: Observation, toPage: (x: number, y: number) => { x: number; y: number }): string {
  const out: ProbeThing[] = [];
  const L = obs.lanes;
  for (const u of obs.units) {
    if (u.hp <= 0) continue;
    const s = toPage(u.x, u.y);
    const hero = !!obs.content.units[u.type]?.hero;
    out.push({ id: u.id, type: u.type, kind: hero ? 'hero' : 'troop', mine: obs.allies.includes(u.owner), x: Math.round(u.x * 10) / 10, y: Math.round(u.y * 10) / 10, hp: Math.round(u.hp), sx: Math.round(s.x), sy: Math.round(s.y), ...(u.id === obs.hero?.unitId ? { me: true } : {}) });
  }
  for (const b of L?.structures ?? []) {
    if (!b.standing) continue;
    const s = toPage(b.x, b.y);
    out.push({ id: b.id, type: b.type, kind: b.role, mine: b.side === L!.side, x: b.x, y: b.y, hp: Math.round(obs.buildings.find((x) => x.id === b.id)?.hp ?? 0), sx: Math.round(s.x), sy: Math.round(s.y) });
  }
  return JSON.stringify(out);
}
