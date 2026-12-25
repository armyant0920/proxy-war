// Small helpers for how the hero screen feels in the hand (v0.59): a touch of aim help on a
// phone, which shots are heavy enough to shake the view, and the buttons that sit apart from the
// weapon buttons (the special weapon picked up, the dodge roll) so those never move.
import type { Observation } from '../sim/index';
import { esc } from './html';

/** On a phone, the aim swings onto an enemy this close to where the thumb points (cos of the angle: about 13°). */
const ASSIST_COS = 0.974;

/**
 * The thumb's aim (unit vector), turned onto the enemy nearest that line if one is close to it
 * and in reach; otherwise as it was. Only what the player can see (it is the observation).
 */
export function aimAssist(obs: Observation, from: { x: number; y: number }, ax: number, ay: number, range: number): { x: number; y: number } {
  let best: { x: number; y: number } | null = null;
  let bestCos = ASSIST_COS;
  for (const u of obs.units) {
    if (obs.allies.includes(u.owner) || u.hp <= 0 || u.burrowed) continue;
    const vx = u.x - from.x, vy = u.y - from.y;
    const d = Math.hypot(vx, vy);
    if (d < 0.3 || d > range + 0.5) continue;
    const c = (vx * ax + vy * ay) / d;
    if (c > bestCos) { bestCos = c; best = { x: vx / d, y: vy / d }; }
  }
  return best ?? { x: ax, y: ay };
}

/** A shot heavy enough to shake the view and draw as a beam: a wide projectile (the railgun). */
export function heavyShot(obs: Observation, skill: string | undefined): boolean {
  const fx = skill ? obs.content?.skills[skill]?.effects : undefined;
  return !!fx?.some((e) => e.do === 'projectile' && Number(e.width ?? 0) >= 0.3);
}

/** The special weapon's own button (its slot and weapon number), apart from the regular ones. */
export function specialButton(obs: Observation, slot: number, weapon: number, key: string): string {
  const s = obs.hero?.skills[slot];
  if (!s) return '';
  const name = obs.content.skills[s.id]?.name ?? s.id;
  return `<button class="hl-skill weapon hl-special" data-slot="${slot}" data-weapon="${weapon}" data-hl="special" title="${esc(name)}">
    <span class="hl-k">${esc(key)}</span><span class="hl-n">${esc(name)}</span><span class="hl-cd"></span><span class="hl-cdn"></span><span class="hl-ammo"></span></button>`;
}

/** The dodge roll's button (phone), or nothing on a computer (Shift there). */
export function rollButton(touch: boolean): string {
  return touch ? '<button class="hl-roll" data-roll="1" data-hl="roll">翻滾<span class="hl-cdn"></span></button>' : '';
}
