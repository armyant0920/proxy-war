// A step that brings the bugs (v0.56.2): while it runs (holding a zone, carrying cargo...), every
// so often a pack comes out of the level's hidden spots and cracks (`n`, `v`) and charges the
// step's spot — whether or not the hives still stand. Which spot: in turn, skipping any a hero
// stands near or can see (they come from out of sight).
import { TICK_RATE } from './config';
import { createUnit } from './entities';
import { pointVisibleTo } from './fog';
import { nearestFreeSpot } from './map';
import { randomInt } from './rng';
import type { GameState, Unit, Vec } from './types';

/** Tiles: a pack does not come out this close to a hero. */
const CLEAR = 10;

export function updateStepWaves(state: GameState): void {
  const m = state.mission;
  const w = m && m.begun && m.phase !== 'won' && m.phase !== 'lost' ? m.steps[m.step]?.waves : undefined;
  if (!m || !w) return;
  const every = Math.max(1, Math.round(w.every * TICK_RATE));
  // The first pack comes `every` after the step starts.
  if (m.stepAt === undefined || m.stepAt.step !== m.step) m.stepAt = { step: m.step, tick: state.tick, sent: 0 };
  if (state.tick - m.stepAt.tick < every * (m.stepAt.sent + 1)) return;
  m.stepAt.sent++;
  // The cap counts every step's bugs still out (v0.60: it counted only this step's, so step after step they piled up).
  const alive = state.units.filter((u) => u.hp > 0 && u.owner === m.creatures && u.stepWave !== undefined).length;
  const n = Math.min(w.size, (w.cap ?? w.size * 3) - alive);
  if (n <= 0 || !w.kinds.length) return;
  const heroes = m.squad.map((p) => state.players[p]?.hero?.unitId).map((id) => state.units.find((u) => u.id === id && u.hp > 0)).filter((u): u is Unit => !!u);
  const spots = [...m.nests, ...m.crevices].filter((p) => !heroes.some((h) => (h.x - p.x) * (h.x - p.x) + (h.y - p.y) * (h.y - p.y) < CLEAR * CLEAR) && !pointVisibleTo(state, p.x, p.y, m.squad[0]!));
  if (!spots.length) return;
  const from = spots[m.stepAt.sent % spots.length]!;
  // Where they charge: the step's spot; with none to stand on (survive), the hero nearest where
  // they come out (v0.60: it was the first seat's, whoever that was).
  const spot = m.objectives.find((o) => o.step === m.step && !o.done && o.kind !== 'drop' && o.kind !== 'survive');
  const to = spot ?? nearestTo(heroes.filter((h) => !h.downed), from) ?? heroes[0];
  for (let i = 0; i < n; i++) {
    const u = put(state, m.creatures, w.kinds[randomInt(state, w.kinds.length)]!, from, i);
    if (!u) continue;
    u.stepWave = m.step;
    u.mode = 'rush';
    if (to) u.order = { type: 'attackMove', x: to.x, y: to.y };
  }
}

function nearestTo(heroes: Unit[], p: Vec): Unit | undefined {
  let best: Unit | undefined, bd = Infinity;
  for (const h of heroes) { const d = (h.x - p.x) * (h.x - p.x) + (h.y - p.y) * (h.y - p.y); if (d < bd - 1e-9) { best = h; bd = d; } }
  return best;
}

function put(state: GameState, owner: number, type: string, at: Vec, i: number): Unit | null {
  if (!state.content.units[type]) return null;
  const p = nearestFreeSpot(state, at.x + (i % 3) * 0.8 - 0.8, at.y + Math.floor(i / 3) * 0.8 - 0.4);
  if (!p) return null;
  const u = createUnit(state, owner, type, p.x, p.y);
  u.stance = 'aggressive';
  return u;
}
