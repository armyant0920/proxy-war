// A lane hero's kit on the screen (英雄對抗, v0.64; docs/hero-lanes.md): which key each skill is
// on, where a skill will land (the mark on the ground while it is aimed: exactly the shape the
// game will hit), each skill's colour, and the words the start card says about each hero and
// skill. Everything is read from the content (a skill's effects and the hero's talents), so a
// new hero in the content needs nothing here but its words.
import { resolveEffects } from '../sim/effects';
import type { Effect } from '../content/types';
import type { Observation } from '../sim/index';
import { Camera } from './view';
import { shapePath } from './skill-fx';

/** The keys of a lane hero's skills that are not its basic attack, in the content's order: two abilities, its own way of moving or guarding, the ultimate. */
export const LANE_KEYS = ['Q', 'E', 'Shift', 'R'] as const;
/** The key of the basic attack. */
export const ATTACK_KEY = '左鍵';

/** The slots of the hero's skills that are not its basic attack, in order (Q, E, Shift, R). */
export function kitSlots(obs: Observation): number[] {
  return (obs.hero?.skills ?? []).map((s, k) => (obs.content.skills[s.id]?.weapon ? -1 : k)).filter((k) => k >= 0);
}

/** The key a slot is on (the basic attack: the left button), for the bar and the card. */
export function keyOf(obs: Observation, slot: number): string {
  const i = kitSlots(obs).indexOf(slot);
  return i < 0 ? ATTACK_KEY : LANE_KEYS[i] ?? '';
}

/** A skill's colour (content `color`), or a plain pale one. */
export function skillColor(obs: Observation, id: string | undefined): string {
  return (id ? obs.content.skills[id]?.color : undefined) ?? '#fff2b0';
}

/** `#rrggbb` with an opacity, for a canvas. */
export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** A skill's numbers for the player's hero with its talents applied (as the game does: adds, then multiplies). */
export function kitNumbers(obs: Observation, id: string): Record<string, number> {
  const def = obs.content.skills[id];
  if (!def) return {};
  const base: Record<string, number> = { ...(def.p as Record<string, number>), range: def.range };
  const add: Record<string, number> = {}, mul: Record<string, number> = {};
  for (const t of obs.hero?.talents ?? [])
    for (const m of obs.content.talents[t]?.mods ?? []) {
      if (m.on !== id) continue;
      add[m.key] = (add[m.key] ?? 0) + (m.add ?? 0);
      mul[m.key] = (mul[m.key] ?? 1) * (m.mul ?? 1);
    }
  const out: Record<string, number> = {};
  for (const k of new Set([...Object.keys(base), ...Object.keys(add), ...Object.keys(mul)])) out[k] = ((base[k] ?? 0) + (add[k] ?? 0)) * (mul[k] ?? 1);
  return out;
}

/** Where a skill lands, as a shape on the ground. */
export interface AimShape {
  /** `dash`: the hero itself moves this far (drawn as a path with an arrow head). */
  shape: 'circle' | 'cone' | 'line' | 'dash';
  /** Radius of a circle, length of the others. */
  radius: number;
  angle?: number;
  width?: number;
  /** From the hero toward the aim, or round the point aimed at (within `range` of the hero). */
  at: 'caster' | 'point';
  range: number;
  color: string;
}

/** The shape skill `slot` of the player's hero will hit, read from its effects (null: nothing to show). */
export function aimShape(obs: Observation, slot: number): AimShape | null {
  const sk = obs.hero?.skills[slot];
  const def = sk ? obs.content.skills[sk.id] : undefined;
  if (!sk || !def?.effects) return null;
  const n = kitNumbers(obs, sk.id);
  const fx = resolveEffects(def.effects, n);
  const color = skillColor(obs, sk.id);
  const range = n.range ?? sk.range;
  const num = (v: unknown, d: number): number => (typeof v === 'number' ? v : d);
  const area = (e: Effect | undefined, at: 'caster' | 'point'): AimShape | null =>
    e && e.do === 'area' ? { shape: e.shape, radius: num(e.radius, 1), angle: num(e.angle, 60), width: num(e.width, 1), at, range, color } : null;
  for (const e of fx) {
    if (e.do === 'dash') return { shape: 'dash', radius: num(e.distance, range), width: 0.9, at: 'caster', range, color };
    if (e.do === 'area') return area(e, def.target === 'point' ? 'point' : 'caster');
    if (e.do === 'lob') return area(e.onLand.find((x) => x.do === 'area'), 'point');
    if (e.do === 'projectile') return { shape: 'line', radius: num(e.range, range), width: Math.max(0.4, num(e.width, 0.15) * 2.4), at: 'caster', range, color };
  }
  return null;
}

/**
 * The mark on the ground while a skill is aimed (inside the ground's squash): how far it
 * reaches, and the shape it will hit, toward (or at) the point aimed at.
 */
export function drawAim(g: CanvasRenderingContext2D, cam: Camera, s: AimShape, from: { x: number; y: number }, to: { x: number; y: number }, pulse: number): void {
  const z = cam.zoom;
  let dx = to.x - from.x, dy = to.y - from.y;
  const l = Math.hypot(dx, dy) || 1;
  dx /= l; dy /= l;
  g.save();
  // How far it reaches: a faint ring round the hero.
  if (s.at === 'point' || s.shape === 'line') {
    const c = cam.toScreen(from.x, from.y);
    g.strokeStyle = rgba(s.color, 0.28);
    g.lineWidth = 2;
    g.setLineDash([z * 0.3, z * 0.22]);
    g.beginPath(); g.arc(c.x, c.y, s.range * z, 0, Math.PI * 2); g.stroke();
    g.setLineDash([]);
  }
  const k = Math.min(l, s.range);
  const at = s.at === 'point' ? { x: from.x + dx * k, y: from.y + dy * k } : from;
  if (s.shape === 'dash') {
    const end = { x: from.x + dx * s.radius, y: from.y + dy * s.radius };
    shapePath(g, cam, 'line', from.x, from.y, dx, dy, s.radius, 0, s.width ?? 0.9);
    g.fillStyle = rgba(s.color, 0.16);
    g.fill();
    const e = cam.toScreen(end.x, end.y), a = Math.atan2(dy, dx);
    g.fillStyle = rgba(s.color, 0.85);
    g.beginPath();
    g.moveTo(e.x + Math.cos(a) * z * 0.5, e.y + Math.sin(a) * z * 0.5);
    g.lineTo(e.x + Math.cos(a + 2.4) * z * 0.5, e.y + Math.sin(a + 2.4) * z * 0.5);
    g.lineTo(e.x + Math.cos(a - 2.4) * z * 0.5, e.y + Math.sin(a - 2.4) * z * 0.5);
    g.closePath(); g.fill();
    g.restore();
    return;
  }
  shapePath(g, cam, s.shape, at.x, at.y, dx, dy, s.radius, s.angle, s.width);
  g.fillStyle = rgba(s.color, 0.16 + 0.06 * pulse);
  g.fill();
  g.lineWidth = Math.max(2, z * 0.07);
  g.strokeStyle = rgba(s.color, 0.95);
  g.stroke();
  if (s.at === 'point') {
    // The middle of a thrown skill: a small cross.
    const c = cam.toScreen(at.x, at.y);
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(c.x - z * 0.2, c.y); g.lineTo(c.x + z * 0.2, c.y); g.moveTo(c.x, c.y - z * 0.2); g.lineTo(c.x, c.y + z * 0.2); g.stroke();
  }
  g.restore();
}

/** One line on how each hero plays, for the card where one is picked (by hero id). */
export const HERO_HELP: Record<string, { role: string; how: string }> = {
  bulwark: { role: '近戰・耐打', how: '站在最前面：重鎚一揮打一片，衝進去暈住敵人，讓隊友輸出。血最厚、走得最慢' },
  longshot: { role: '遠程・射手', how: '躲在小兵後面，一槍一槍點掉敵人；被貼身就滑步拉開距離。射程最遠、血薄' },
  emberseer: { role: '法師・範圍', how: '技能都是打一片的：火球清小兵、霜環緩速、星墜砸一大片。技能強、普攻弱、血薄' },
};

/** What each skill does, in the player's words (by skill id). */
export const SKILL_HELP: Record<string, string> = {
  bw_hammer: '重鎚橫掃前方一片，每一下都把敵人往後推一點',
  bw_rend: '一道沿著地面直直往前的震波：打到的敵人受傷並變慢',
  bw_quake: '重踏地面：身邊一圈的敵人全部暈住',
  bw_charge: '往前衝一段，撞開終點的敵人；衝完幾秒內受到的傷害減半',
  bw_meteor: '指定一塊地方，蓄力後重鎚砸下：大範圍重傷並暈很久',
  ls_rifle: '一槍一槍瞄準射擊，打到第一個擋路的敵人',
  ls_pierce: '一發貫穿整排敵人的重彈',
  ls_snare: '丟到指定位置，一下子後把那裡的敵人定在原地',
  ls_slide: '往走路的方向（站著就往滑鼠的方向）滑一段，拉開距離',
  ls_snipe: '蓄力後一槍打穿整條路，傷害非常高',
  es_bolt: '光球射出一發火焰，打中的地方會小爆炸',
  es_fireball: '把火球丟到指定位置，一下子後爆炸，傷一圈敵人',
  es_frost: '前方一片扇形的寒氣：受傷並大幅變慢',
  es_blink: '瞬間移動一小段（往走路的方向，站著就往滑鼠的方向）',
  es_starfall: '指定一塊地方，星火連續落下好幾秒，待在裡面的敵人一直受傷',
};
