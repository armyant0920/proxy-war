// What a lane game draws over its bodies (英雄對抗, v0.64; docs/hero-lanes.md "畫面"): a wide
// health bar with the level over every hero (the player's own in a colour of its own), thin
// small ones over troops, a big one over each building; the bolts of ranged troops, siege
// machines and towers in their side's colour; a line from a tower to what it is aiming at; the
// glow at the top of a tower; a pop where an enemy troop falls; and the scoreboard's words.
// Reads observations only. Drawn on the layer above the 3D bodies, so a tower never hides a bar.
import { TICK_RATE, type Observation, type ObsUnit, type ShotEvent } from '../sim/index';
import { laneMates } from '../bots/lane-talk';
import { rgba } from './lane-kit';
import type { LaneView } from './lanes-ui';

/** Bars: the player's own hero, its side, the other side; and a building that cannot be hurt yet. */
const BAR = { me: '#ffd24a', ours: '#5fd16a', theirs: '#ff5a4a', locked: '#8d93a0' };
/** Bolts and glows by side: ours, theirs. */
const GLOW = { ours: '#8fc8ff', theirs: '#ff8a6a' };
const ROLE = { tower: '防禦塔', fort: '堡壘', base: '主堡' } as const;

/** Tiles: bars sit no higher than this over the feet (a staff or a raised hammer does not carry the bar away). */
const BAR_AT = 3.25;

function bar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, share: number, color: string): void {
  ctx.fillStyle = 'rgba(8,10,8,0.82)';
  ctx.fillRect(x - w / 2 - 1.5, y - 1.5, w + 3, h + 3);
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, share)), h);
  // A lighter band along the top edge: the bar reads as a solid thing, not a flat strip.
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, share)), Math.max(1, h * 0.3));
}

/** Bars and names over everything in sight. */
export function drawLaneBars(ctx: CanvasRenderingContext2D, obs: Observation, prev: Observation | null, alpha: number, v: LaneView): void {
  const L = obs.lanes!;
  const z = v.zoom;
  const before = new Map((prev?.units ?? []).map((u) => [u.id, u]));
  const mates = laneMates(L, obs.playerId);
  ctx.textAlign = 'center';
  // Buildings: a big bar, its name, a lock while it cannot be hurt.
  for (const b of obs.buildings) {
    const s = L.structures.find((x) => x.id === b.id);
    if (!s || !b.visible || b.hp === undefined) continue;
    const p = v.toScreen(b.tx + b.w / 2, b.ty + b.h / 2);
    const top = p.y - v.rise(v.buildingHeight(b.id)) - 16;
    const mine = s.side === L.side;
    bar(ctx, p.x, top, s.role === 'tower' ? 96 : 124, 9, b.hp / b.maxHp, s.shielded ? BAR.locked : mine ? BAR.ours : BAR.theirs);
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    const label = `${s.shielded ? '🔒 ' : ''}${mine ? '我方' : '敵方'}${ROLE[s.role]}`;
    ctx.strokeText(label, p.x, top - 6);
    ctx.fillStyle = mine ? '#d9f5dc' : '#ffd6cf';
    ctx.fillText(label, p.x, top - 6);
  }
  // Troops first (thin), then heroes on top of them (wide, with the level).
  const at = (u: ObsUnit) => {
    const pu = before.get(u.id);
    const mine = v.own && v.own.id === u.id ? v.own : null;
    return v.toScreen(mine ? mine.x : pu ? pu.x + (u.x - pu.x) * alpha : u.x, mine ? mine.y : pu ? pu.y + (u.y - pu.y) * alpha : u.y);
  };
  for (const u of obs.units) {
    if (obs.content.units[u.type]?.hero) continue;
    const p = at(u);
    const top = p.y - v.rise(Math.min(BAR_AT, v.unitHeight(u))) - z * 0.3;
    bar(ctx, p.x, top, 30, 3, u.hp / u.maxHp, obs.allies.includes(u.owner) ? BAR.ours : BAR.theirs);
  }
  for (const u of obs.units) {
    if (!obs.content.units[u.type]?.hero) continue;
    const p = at(u);
    const top = p.y - v.rise(Math.min(BAR_AT, v.unitHeight(u))) - z * 0.42;
    const ally = obs.allies.includes(u.owner);
    const me = u.owner === obs.playerId;
    const w = 78, h = 9;
    bar(ctx, p.x + 8, top, w, h, u.hp / u.maxHp, me ? BAR.me : ally ? BAR.ours : BAR.theirs);
    // Winding a skill up: a thin pale bar under the health.
    if (u.casting) { ctx.fillStyle = '#fff2b0'; ctx.fillRect(p.x + 8 - w / 2, top + h + 2, w * Math.min(1, u.casting / 14), 2); }
    // The level, in a dark disc at the bar's left end.
    const lx = p.x + 8 - w / 2 - 9, ly = top + h / 2;
    ctx.fillStyle = 'rgba(8,10,8,0.9)';
    ctx.beginPath(); ctx.arc(lx, ly, 10, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = me ? BAR.me : ally ? BAR.ours : BAR.theirs;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(String(u.heroLevel ?? L.levels[u.owner] ?? 1), lx, ly + 4);
    const name = me ? '你' : ally ? mates.find((n) => n.seat === u.owner)?.name ?? '隊友' : obs.content.units[u.type]?.name ?? '敵方英雄';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.8)';
    ctx.strokeText(name, p.x + 8, top - 5);
    ctx.fillStyle = me ? '#fff0b8' : ally ? '#d9f5dc' : '#ffd6cf';
    ctx.fillText(name, p.x + 8, top - 5);
  }
}

interface Bolt { x1: number; y1: number; h1: number; x2: number; y2: number; h2: number; arc: number; born: number; life: number; size: number; color: string }
interface Pop { x: number; y: number; born: number; color: string }

/**
 * The shots of troops and buildings in a lane game: small glowing bolts in their side's colour
 * (a siege machine's lobbed, a tower's bigger and from its top), a line from each tower to what
 * it last shot at, and a pop where an enemy troop falls.
 */
export class LaneShots {
  private bolts: Bolt[] = [];
  private pops: Pop[] = [];
  /** What each building last shot at, and until when the line to it is shown (ms). */
  private aims = new Map<number, { target: number; until: number }>();

  reset(): void {
    this.bolts = [];
    this.pops = [];
    this.aims.clear();
  }

  /** Is this event one of ours to draw (a troop's or a building's ranged shot)? The screen then leaves its plain tracer out. */
  static owns(e: ShotEvent, obs: Observation): boolean {
    if (e.fx || e.blast || e.melee) return false;
    if (obs.lanes?.structures.some((s) => s.id === e.shooterId)) return true;
    const u = obs.units.find((x) => x.id === e.shooterId);
    return !!u && !obs.content.units[u.type]?.hero;
  }

  /** A game step's events, and who fell in it. */
  add(obs: Observation, prev: Observation | null, now: number, heightOf: (buildingId: number) => number): void {
    const L = obs.lanes;
    if (!L) return;
    for (const e of obs.events) {
      if (!LaneShots.owns(e, obs)) continue;
      const st = L.structures.find((s) => s.id === e.shooterId);
      const d = Math.hypot(e.x2 - e.x1, e.y2 - e.y1);
      if (st) {
        const color = st.side === L.side ? GLOW.ours : GLOW.theirs;
        this.bolts.push({ x1: e.x1, y1: e.y1, h1: heightOf(st.id) * 0.86, x2: e.x2, y2: e.y2, h2: 1, arc: 0, born: now, life: 150 + d * 12, size: 0.3, color });
        this.aims.set(st.id, { target: e.targetId, until: now + 1300 });
        continue;
      }
      const u = obs.units.find((x) => x.id === e.shooterId)!;
      const color = obs.allies.includes(u.owner) ? GLOW.ours : GLOW.theirs;
      // (A machine lobs its shell high; a soldier's bolt flies flat.)
      const lob = (obs.content.units[u.type]?.vsBuildings ?? 1) >= 3;
      this.bolts.push({ x1: e.x1, y1: e.y1, h1: lob ? 1.2 : 0.9, x2: e.x2, y2: e.y2, h2: 0.7, arc: lob ? 1.6 : 0.15, born: now, life: lob ? 420 : 120 + d * 22, size: lob ? 0.28 : 0.15, color });
    }
    // An enemy troop gone from a place still in sight: it fell.
    if (!prev) return;
    const live = new Set(obs.units.map((u) => u.id));
    const W = obs.map.width;
    for (const u of prev.units) {
      if (live.has(u.id) || obs.content.units[u.type]?.hero) continue;
      if (obs.vision[Math.floor(u.y) * W + Math.floor(u.x)] !== 2) continue;
      this.pops.push({ x: u.x, y: u.y, born: now, color: obs.allies.includes(u.owner) ? GLOW.ours : GLOW.theirs });
    }
  }

  /** Over the bodies: aim lines, bolts in flight, their small bursts, pops. */
  draw(ctx: CanvasRenderingContext2D, obs: Observation, v: LaneView, now: number): void {
    const L = obs.lanes;
    if (!L) return;
    const z = v.zoom;
    const me = obs.hero?.unitId;
    // A tower's aim: a line from its top to what it shot last (thick and pulsing when that is the player's hero).
    for (const [id, a] of this.aims) {
      const s = L.structures.find((x) => x.id === id);
      const t = obs.units.find((u) => u.id === a.target);
      if (!s || !s.standing || !t || now > a.until) { if (now > a.until || !s?.standing) this.aims.delete(id); continue; }
      const from = v.toScreen(s.x, s.y), to = v.toScreen(t.x, t.y);
      const fy = from.y - v.rise(v.buildingHeight(id) * 0.86), ty = to.y - v.rise(1);
      const mine = t.id === me;
      const col = s.side === L.side ? GLOW.ours : GLOW.theirs;
      ctx.save();
      ctx.strokeStyle = rgba(col, mine ? 0.75 + 0.25 * Math.sin(now / 70) : 0.45);
      ctx.lineWidth = mine ? 3.5 : 1.8;
      ctx.setLineDash(mine ? [] : [7, 6]);
      ctx.beginPath(); ctx.moveTo(from.x, fy); ctx.lineTo(to.x, ty); ctx.stroke();
      ctx.restore();
    }
    this.bolts = this.bolts.filter((b) => now - b.born < b.life + 140);
    for (const b of this.bolts) {
      const t = (now - b.born) / b.life;
      const at = (k: number) => {
        const p = v.toScreen(b.x1 + (b.x2 - b.x1) * k, b.y1 + (b.y2 - b.y1) * k);
        return { x: p.x, y: p.y - v.rise(b.h1 + (b.h2 - b.h1) * k + b.arc * 4 * k * (1 - k)) };
      };
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (t < 1) {
        const head = at(t), tail = at(Math.max(0, t - 0.22));
        ctx.strokeStyle = rgba(b.color, 0.7);
        ctx.lineCap = 'round';
        ctx.lineWidth = b.size * z * 0.7;
        ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(head.x, head.y); ctx.stroke();
        const g = ctx.createRadialGradient(head.x, head.y, 0, head.x, head.y, b.size * z * 1.6);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.35, b.color);
        g.addColorStop(1, rgba(b.color, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(head.x, head.y, b.size * z * 1.6, 0, Math.PI * 2); ctx.fill();
      } else {
        // Landed: a small ring that opens and fades.
        const k = Math.min(1, (now - b.born - b.life) / 140);
        const p = at(1);
        ctx.strokeStyle = rgba(b.color, 0.9 * (1 - k));
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, b.size * z * (1 + 2.2 * k), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
    this.pops = this.pops.filter((p) => now - p.born < 360);
    for (const p of this.pops) {
      const k = (now - p.born) / 360;
      const c = v.toScreen(p.x, p.y);
      const cy = c.y - v.rise(0.8);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = rgba(p.color, 1 - k);
      ctx.lineWidth = 3 * (1 - k) + 1;
      ctx.beginPath(); ctx.arc(c.x, cy, z * (0.25 + 0.75 * k), 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = rgba('#ffffff', 0.9 * (1 - k));
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + p.x * 3;
        const d = z * (0.2 + 0.9 * k);
        ctx.beginPath(); ctx.arc(c.x + Math.cos(a) * d, cy + Math.sin(a) * d * 0.7 - z * 0.5 * k * (1 - k), Math.max(1, 3.5 * (1 - k)), 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }
}

/** The glow at the top of every standing building in sight: its side's colour, breathing slowly. */
export function drawLaneGlows(ctx: CanvasRenderingContext2D, obs: Observation, v: LaneView, now: number): void {
  const L = obs.lanes!;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const s of L.structures) {
    if (!s.standing) continue;
    const p = v.toScreen(s.x, s.y);
    const h = v.buildingHeight(s.id);
    const y = p.y - v.rise(h * 0.85);
    if (p.x < -200 || p.x > v.viewW + 200 || y < -200 || y > v.viewH + 200) continue;
    const r = v.zoom * (s.role === 'tower' ? 1.3 : s.role === 'fort' ? 1.7 : 2.3) * (1 + 0.06 * Math.sin(now / 420 + s.id));
    const col = s.side === L.side ? GLOW.ours : GLOW.theirs;
    const g = ctx.createRadialGradient(p.x, y, 0, p.x, y, r);
    g.addColorStop(0, rgba(col, 0.55));
    g.addColorStop(0.4, rgba(col, 0.2));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

/** The scoreboard at the top: each side's hero kills and buildings still standing, and the time. */
export function laneScoreHtml(obs: Observation): string {
  const L = obs.lanes!;
  const secs = Math.floor(obs.tick / TICK_RATE);
  const left = (side: number) => L.structures.filter((s) => s.side === side && s.standing).length;
  const me = L.side, them = 1 - L.side;
  return `<span class="us"><b>我方</b> 擊倒 <b>${L.tally.heroes[me]}</b>・建築 <b>${left(me)}</b></span><span class="t">${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</span><span class="them">建築 <b>${left(them)}</b>・擊倒 <b>${L.tally.heroes[them]}</b> <b>敵方</b></span>`;
}

/** Experience an enemy troop that just fell near the player's hero gave it (for the number that floats up), or 0. */
export function laneXpFor(obs: Observation, prev: Observation | null): { x: number; y: number; xp: number }[] {
  const out: { x: number; y: number; xp: number }[] = [];
  const me = obs.units.find((u) => u.id === obs.hero?.unitId);
  if (!prev || !me || !obs.lanes) return out;
  const live = new Set(obs.units.map((u) => u.id));
  const r = obs.content.heroRules;
  for (const u of prev.units) {
    if (live.has(u.id) || obs.allies.includes(u.owner) || obs.content.units[u.type]?.hero) continue;
    if (Math.hypot(u.x - me.x, u.y - me.y) > r.xpRadius || obs.vision[Math.floor(u.y) * obs.map.width + Math.floor(u.x)] !== 2) continue;
    const xp = Math.round((obs.content.units[u.type]?.cost ?? 0) * r.xpPerCost);
    if (xp > 0) out.push({ x: u.x, y: u.y, xp });
  }
  return out;
}
