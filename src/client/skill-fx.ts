// Pictures for effects skills (docs/skills.md): obstacles, shots in flight, grenades in
// the air, warnings of what is about to go off, wind-ups, flashes of cones and blasts,
// hit sparks and status marks on units. Reads observations only.
import type { Observation, ObsUnit, ShotEvent } from '../sim/index';
import { Camera, playerColor } from './view';
import { BEAM_MS, FLAME_MS, beamShot, drawBeam, drawFlame, reach, shotWidth, tint } from './beam-fx';

interface Flash {
  kind: 'area' | 'impact' | 'muzzle' | 'crumble' | 'splat' | 'beam';
  /** area: a jet of fire (the skill's `look`), not a flash of the shape. */
  flame?: boolean;
  /** impact: it hit a bug (ichor sprays out, not sparks). */
  bug?: boolean;
  x: number;
  y: number;
  dx: number;
  dy: number;
  shape?: 'circle' | 'cone' | 'line';
  r: number;
  angle?: number;
  width?: number;
  owner: number;
  born: number;
  life: number;
  seed: number;
  /** The skill's own colour (content `color`), when it has one. */
  color?: string;
}

const TAU = Math.PI * 2;


/** One outline of a skill's shape: a circle, a cone (full angle in degrees) or a line (width). */
export function shapePath(ctx: CanvasRenderingContext2D, cam: Camera, shape: 'circle' | 'cone' | 'line', x: number, y: number, dx: number, dy: number, r: number, angle = 60, width = 1): void {
  const z = cam.zoom;
  const c = cam.toScreen(x, y);
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(c.x, c.y, r * z, 0, TAU);
  } else if (shape === 'cone') {
    const a = Math.atan2(dy, dx);
    const h = (angle * Math.PI) / 360;
    ctx.moveTo(c.x, c.y);
    ctx.arc(c.x, c.y, r * z, a - h, a + h);
    ctx.closePath();
  } else {
    const nx = -dy * (width / 2), ny = dx * (width / 2);
    const p = [
      cam.toScreen(x + nx, y + ny), cam.toScreen(x + dx * r + nx, y + dy * r + ny),
      cam.toScreen(x + dx * r - nx, y + dy * r - ny), cam.toScreen(x - nx, y - ny),
    ];
    ctx.moveTo(p[0]!.x, p[0]!.y);
    for (const q of p.slice(1)) ctx.lineTo(q.x, q.y);
    ctx.closePath();
  }
}

export class SkillFx {
  private flashes: Flash[] = [];
  /** Hit flash per unit id (ms), for the white blink. */
  readonly hitAt = new Map<number, number>();
  /** The way the last shot that hit each unit was flying (a 3D body flinches with it). */
  readonly hitDir = new Map<number, { dx: number; dy: number }>();
  /** Obstacles drawn by something else (3D): only their cracks' health bar is drawn here. */
  propBodies = true;
  /** Pixels from a unit's feet up to where marks over its head go. */
  headLift: (u: ObsUnit, zoom: number) => number = (_u, z) => z * 0.75;
  /** Draw bullets in flight here (false: a 3D layer draws them at gun height). */
  drawShots: () => boolean = () => true;
  /** How far up from the ground a hit's flash goes (where the shot was flying, in the 3D view). */
  impactLift: (zoom: number) => number = () => 0;
  /** Enemies that are hit and killed spray ichor (they are bugs); false: sparks and no stain (a lane game's soldiers). */
  ichor = true;
  /** Draw the flash where a shooter fires (false: its 3D model flashes at its own gun). */
  flashFor: (shooterId: number) => boolean = () => true;

  /** Heavy shots already given their beam (by missile id). */
  private beamed = new Set<number>();

  /** A heavy shot seen for the first time: a beam along the whole line it will fly, from its shooter to the first rock or building. */
  private beams(obs: Observation, now: number): void {
    const live = new Set<number>();
    for (const m of obs.missiles ?? []) {
      if (!beamShot(obs, m.skill)) continue;
      live.add(m.id);
      if (this.beamed.has(m.id)) continue;
      const d = Math.hypot(m.dx, m.dy) || 1, dx = m.dx / d, dy = m.dy / d;
      // From the one who fired it (the shot is already tiles away when first seen), if that one is in sight behind it.
      const range = obs.content.skills[m.skill]?.range ?? 12;
      const by = obs.units.find((u) => u.owner === m.owner && !!obs.content.units[u.type]?.hero && Math.abs((m.x - u.x) * dy - (m.y - u.y) * dx) < 1 && (m.x - u.x) * dx + (m.y - u.y) * dy > -0.5 && Math.hypot(m.x - u.x, m.y - u.y) < range);
      const x = by ? by.x + dx * 0.6 : m.x, y = by ? by.y + dy * 0.6 : m.y;
      this.flashes.push({ kind: 'beam', x, y, dx, dy, r: reach(obs, x, y, dx, dy, range), width: Math.max(0.3, shotWidth(obs, m.skill) * 2), owner: m.owner, born: now, life: BEAM_MS, seed: m.id, color: obs.content.skills[m.skill]?.color });
    }
    this.beamed = live;
  }

  reset(): void {
    this.beamed.clear();
    this.flashes = [];
    this.hitAt.clear();
    this.hitDir.clear();
  }

  /** Events of one tick: the ones with `fx` are ours (returns true if this event was handled). */
  add(e: ShotEvent, obs: Observation, now: number, seed: number): boolean {
    if (!e.fx) return false;
    const len = Math.hypot(e.x2 - e.x1, e.y2 - e.y1) || 1;
    const dx = (e.x2 - e.x1) / len, dy = (e.y2 - e.y1) / len;
    const owner = obs.units.find((u) => u.id === e.shooterId)?.owner ?? 0;
    if (e.fx === 'area') {
      // A field that stands and works quietly (a thing thrown down to use, e.g. stasis): no blast each time it acts.
      if (obs.content.skills[e.skill ?? '']?.item) return true;
      const flame = e.shape === 'cone' && obs.content.skills[e.skill ?? '']?.look === 'flame';
      this.flashes.push({ kind: 'area', flame, x: e.x1, y: e.y1, dx, dy, shape: e.shape, r: e.r ?? 1, angle: e.angle, width: e.width, owner, born: now, life: flame ? FLAME_MS : e.shape === 'circle' ? 650 : 380, seed, color: obs.content.skills[e.skill ?? '']?.color });
    } else if (e.fx === 'impact') {
      const t = e.targetId ? obs.units.find((u) => u.id === e.targetId) : undefined;
      const bug = this.ichor && !!t && !obs.allies.includes(t.owner);
      this.flashes.push({ kind: 'impact', x: e.x2, y: e.y2, dx, dy, r: 0.5, owner, born: now, life: bug ? 420 : 320, seed, bug });
      if (e.targetId) { this.hitAt.set(e.targetId, now); this.hitDir.set(e.targetId, { dx, dy }); }
    } else if (e.fx === 'cast' && this.flashFor(e.shooterId)) {
      this.flashes.push({ kind: 'muzzle', x: e.x1, y: e.y1, dx, dy, r: 0.6, owner, born: now, life: 160, seed });
    }
    return true;
  }

  /** Obstacles that were there last tick and are gone now: they crumble. */
  diffProps(prev: Observation, obs: Observation, now: number): void {
    const live = new Set((obs.props ?? []).map((p) => p.id));
    for (const p of prev.props ?? []) {
      if (live.has(p.id)) continue;
      this.flashes.push({ kind: 'crumble', x: p.tx + p.w / 2, y: p.ty + p.h / 2, dx: p.w, dy: p.h, r: Math.max(p.w, p.h) * 0.7, owner: 0, born: now, life: 900, seed: p.id });
    }
    // Obstacles chipped: dust and splinters where they were hit.
    const was = new Map((prev.props ?? []).map((p) => [p.id, p.hp]));
    for (const p of obs.props ?? []) {
      const h = was.get(p.id);
      if (h !== undefined && p.hp < h) this.flashes.push({ kind: 'crumble', x: p.tx + p.w / 2, y: p.ty + p.h / 2, dx: p.w, dy: p.h, r: Math.max(p.w, p.h) * 0.35, owner: 0, born: now, life: 450, seed: p.id + now });
    }
    // Bugs killed where you can see them: a burst of ichor.
    const live2 = new Set(obs.units.map((u) => u.id));
    const w = obs.map.width;
    for (const u of prev.units) {
      if (!this.ichor || live2.has(u.id) || obs.allies.includes(u.owner) || obs.vision[Math.floor(u.y) * w + Math.floor(u.x)] !== 2) continue;
      const big = Math.max(0.5, (obs.content.units[u.type]?.radius ?? 0.35) * 2.2);
      this.flashes.push({ kind: 'splat', x: u.x, y: u.y, dx: 0, dy: 0, r: big, owner: u.owner, born: now, life: 650, seed: u.id });
    }
    // Hit flashes for units whose hp dropped (skills hurt without a shot event of their own).
    const before = new Map(prev.units.map((u) => [u.id, u.hp]));
    for (const u of obs.units) {
      const h = before.get(u.id);
      if (h !== undefined && u.hp < h - 0.5 && !this.hitAt.has(u.id)) this.hitAt.set(u.id, now);
    }
  }

  /** Ground layer, under the units: obstacles, warnings, wind-ups. */
  drawGround(ctx: CanvasRenderingContext2D, cam: Camera, obs: Observation, now: number): void {
    const z = cam.zoom;
    for (const p of obs.props ?? []) drawProp(ctx, cam, p, now, this.propBodies);
    for (const p of obs.pending ?? []) {
      const k = p.totalTicks > 0 ? 1 - p.inTicks / p.totalTicks : 1;
      const col = playerColor(p.owner);
      if (p.kind === 'area' && p.shape && obs.content.skills[p.skill]?.item) {
        // A helpful field standing on the ground: calm blue, slowly breathing (not a warning).
        ctx.save();
        shapePath(ctx, cam, p.shape.shape, p.x, p.y, p.dx, p.dy, p.shape.radius, p.shape.angle, p.shape.width);
        ctx.fillStyle = `rgba(80,160,255,${0.1 + 0.04 * Math.sin(now / 260)})`;
        ctx.fill();
        ctx.lineWidth = Math.max(1.5, z * 0.06);
        ctx.strokeStyle = 'rgba(140,200,255,0.75)';
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'area' && p.shape) {
        // A warning: the shape, filling up until it goes off.
        ctx.save();
        shapePath(ctx, cam, p.shape.shape, p.x, p.y, p.dx, p.dy, p.shape.radius, p.shape.angle, p.shape.width);
        // (An enemy's is a danger: red. One of your own side's with a colour of its own (a lane hero's skill) is shown in that colour.)
        const own = obs.allies.includes(p.owner) ? obs.content.skills[p.skill]?.color : undefined;
        ctx.fillStyle = own ? tint(own, 0.12) : 'rgba(255,70,40,0.14)';
        ctx.fill();
        ctx.lineWidth = Math.max(1.5, z * 0.07);
        ctx.strokeStyle = own ? tint(own, 0.85) : 'rgba(255,80,50,0.9)';
        ctx.setLineDash([z * 0.25, z * 0.18]);
        ctx.lineDashOffset = -now / 40;
        ctx.stroke();
        ctx.setLineDash([]);
        if (p.shape.shape === 'circle') {
          const c = cam.toScreen(p.x, p.y);
          ctx.fillStyle = own ? tint(own, 0.22) : 'rgba(255,70,40,0.28)';
          ctx.beginPath(); ctx.arc(c.x, c.y, p.shape.radius * z * k, 0, TAU); ctx.fill();
        }
        ctx.restore();
      } else if (p.kind === 'lob') {
        // Where it will land.
        const c = cam.toScreen(p.x, p.y);
        ctx.save();
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.55 + 0.35 * Math.sin(now / 90);
        ctx.lineWidth = Math.max(1.2, z * 0.05);
        ctx.beginPath(); ctx.arc(c.x, c.y, z * 0.45, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(c.x - z * 0.25, c.y); ctx.lineTo(c.x + z * 0.25, c.y); ctx.moveTo(c.x, c.y - z * 0.25); ctx.lineTo(c.x, c.y + z * 0.25); ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'cast') {
        // Winding up: a ring closing in on the caster and the aim.
        const u = obs.units.find((v) => v.owner === p.owner && v.casting !== undefined) ?? null;
        const at = u ? { x: u.x, y: u.y } : { x: p.x, y: p.y };
        const c = cam.toScreen(at.x, at.y);
        ctx.save();
        // An enemy's wind-up is a warning (where its shot will go): red.
        ctx.strokeStyle = obs.allies?.includes(p.owner) === false ? '#ff6a4a' : '#fff2b0';
        ctx.lineWidth = Math.max(2, z * 0.09);
        ctx.globalAlpha = 0.9;
        ctx.beginPath(); ctx.arc(c.x, c.y, z * (1.2 - 0.6 * k), 0, TAU); ctx.stroke();
        const sk = obs.content.skills[p.skill];
        const reach = sk?.range ?? 3;
        const e = cam.toScreen(at.x + p.dx * reach, at.y + p.dy * reach);
        ctx.globalAlpha = 0.5;
        ctx.setLineDash([z * 0.2, z * 0.15]);
        ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(e.x, e.y); ctx.stroke();
        ctx.restore();
      }
    }
  }

  /** Over the units: shots, grenades in the air, flashes, status marks. */
  drawOver(ctx: CanvasRenderingContext2D, cam: Camera, obs: Observation, prev: Observation | null, alpha: number, now: number): void {
    const z = cam.zoom;
    this.beams(obs, now);
    if (this.drawShots()) drawMissiles(ctx, cam, obs, prev, alpha);
    // Grenades: an arc through the air, with a shadow on the ground.
    for (const p of obs.pending ?? []) {
      if (p.kind !== 'lob' || p.fromX === undefined) continue;
      const k = Math.max(0, Math.min(1, 1 - (p.inTicks - alpha) / Math.max(1, p.totalTicks)));
      const gx = p.fromX + (p.x - p.fromX) * k;
      const gy = p.fromY! + (p.y - p.fromY!) * k;
      const dist = Math.hypot(p.x - p.fromX, p.y - p.fromY!);
      const h = 4 * k * (1 - k) * Math.min(3, 0.6 + dist * 0.25);
      const s = cam.toScreen(gx, gy);
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(s.x, s.y, z * 0.18, z * 0.09, 0, 0, TAU); ctx.fill();
      const b = { x: s.x, y: s.y - h * z };
      const lc = obs.content.skills[p.skill]?.color;
      ctx.fillStyle = lc ?? '#3d4a2c';
      ctx.strokeStyle = '#11150d';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(b.x, b.y, Math.max(3, z * (lc ? 0.22 : 0.16)), 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = lc ? '#ffffff' : '#ffcf5a';
      ctx.beginPath(); ctx.arc(b.x + z * 0.08, b.y - z * 0.1, Math.max(1.2, z * 0.05), 0, TAU); ctx.fill();
      ctx.restore();
    }
    // Flashes.
    this.flashes = this.flashes.filter((f) => now - f.born < f.life);
    for (const f of this.flashes) {
      const a = (now - f.born) / f.life;
      if (a < 0) continue;
      const k = 1 - a;
      ctx.save();
      if (f.kind === 'beam') {
        drawBeam(ctx, cam, { x: f.x, y: f.y, dx: f.dx, dy: f.dy, len: f.r, width: f.width ?? 0.3, color: f.color, seed: f.seed, lift: this.impactLift(z) }, a, now);
      } else if (f.kind === 'area' && f.flame) {
        drawFlame(ctx, cam, f, a);
      } else if (f.kind === 'area') {
        if (f.shape === 'circle') {
          // An explosion: bright core, fire ring, smoke.
          const c = cam.toScreen(f.x, f.y);
          const R = f.r * z;
          const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, R * (0.4 + a * 0.8));
          g.addColorStop(0, `rgba(255,250,220,${0.95 * k})`);
          g.addColorStop(0.35, f.color ? tint(f.color, 0.85 * k) : `rgba(255,170,60,${0.85 * k})`);
          g.addColorStop(1, 'rgba(120,40,10,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(c.x, c.y, R * (0.4 + a * 0.8), 0, TAU); ctx.fill();
          ctx.strokeStyle = f.color ? tint(f.color, 0.9 * k) : `rgba(255,230,180,${0.8 * k})`;
          ctx.lineWidth = Math.max(2, z * 0.12 * k);
          ctx.beginPath(); ctx.arc(c.x, c.y, R * (0.6 + a * 0.7), 0, TAU); ctx.stroke();
          for (let i = 0; i < 10; i++) {
            const ang = ((f.seed * 7 + i * 37) % 360) * (Math.PI / 180);
            const d = R * (0.3 + a * 1.1) * (0.7 + ((i * 13) % 5) / 10);
            ctx.fillStyle = `rgba(255,${180 + ((i * 29) % 60)},90,${k})`;
            ctx.beginPath(); ctx.arc(c.x + Math.cos(ang) * d, c.y + Math.sin(ang) * d, Math.max(1, z * 0.06 * k), 0, TAU); ctx.fill();
          }
        } else {
          // A cone of pellets or a shock line: the shape flashes, then streaks fly out.
          shapePath(ctx, cam, f.shape ?? 'cone', f.x, f.y, f.dx, f.dy, f.r * (0.6 + 0.4 * Math.min(1, a * 3)), f.angle, f.width);
          ctx.fillStyle = f.color ? tint(f.color, 0.55 * k) : f.shape === 'line' ? `rgba(160,220,255,${0.6 * k})` : `rgba(255,214,120,${0.6 * k})`;
          ctx.fill();
          ctx.strokeStyle = f.color ? tint(f.color, k) : f.shape === 'line' ? `rgba(220,245,255,${k})` : `rgba(255,246,210,${k})`;
          ctx.lineWidth = Math.max(2, z * 0.08);
          ctx.stroke();
          const base = Math.atan2(f.dy, f.dx);
          const spread = f.shape === 'cone' ? ((f.angle ?? 60) * Math.PI) / 360 : 0.08;
          const o = cam.toScreen(f.x, f.y);
          for (let i = 0; i < 9; i++) {
            const t = (i / 8) * 2 - 1;
            const ang = base + spread * t * 0.9;
            const off = f.shape === 'line' ? t * (f.width ?? 1) * 0.45 : 0;
            const sx = o.x + -Math.sin(base) * off * z, sy = o.y + Math.cos(base) * off * z;
            const d0 = f.r * z * Math.max(0, a * 1.6 - 0.25), d1 = f.r * z * Math.min(1, a * 1.6 + 0.1);
            ctx.strokeStyle = `rgba(255,250,220,${k})`;
            ctx.lineWidth = Math.max(1, z * 0.05);
            ctx.beginPath();
            ctx.moveTo(sx + Math.cos(ang) * d0, sy + Math.sin(ang) * d0);
            ctx.lineTo(sx + Math.cos(ang) * d1, sy + Math.sin(ang) * d1);
            ctx.stroke();
          }
        }
      } else if (f.kind === 'impact' && f.bug) {
        // Into a bug: a white pop, and ichor spraying out the far side.
        const c = cam.toScreen(f.x, f.y);
        c.y -= this.impactLift(z) * 0.8;
        if (a < 0.35) { ctx.fillStyle = `rgba(255,255,240,${1 - a / 0.35})`; ctx.beginPath(); ctx.arc(c.x, c.y, z * 0.22 * (1 + a * 2), 0, TAU); ctx.fill(); }
        const base = Math.atan2(f.dy, f.dx);
        for (let i = 0; i < 7; i++) {
          const ang = base + (((f.seed * 7 + i * 13) % 11) / 11 - 0.5) * 1.6;
          const d = z * (0.15 + a * (0.5 + ((i * 5 + f.seed) % 4) * 0.12));
          ctx.fillStyle = `rgba(${150 + (i % 3) * 20},${215 - (i % 2) * 30},70,${k})`;
          const s = Math.max(1.5, z * 0.07 * (1 - a * 0.5));
          ctx.beginPath(); ctx.arc(c.x + Math.cos(ang) * d, c.y + Math.sin(ang) * d + z * a * a * 0.4, s, 0, TAU); ctx.fill();
        }
      } else if (f.kind === 'splat') {
        // A bug killed: a wet burst and a stain that fades.
        const c = cam.toScreen(f.x, f.y);
        ctx.fillStyle = `rgba(110,160,50,${0.35 * k})`;
        ctx.beginPath(); ctx.ellipse(c.x, c.y, z * f.r * (0.6 + a * 0.4), z * f.r * (0.45 + a * 0.3), 0, 0, TAU); ctx.fill();
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * TAU + f.seed;
          const d = z * f.r * (0.3 + a * (0.9 + (i % 3) * 0.25));
          ctx.fillStyle = `rgba(${160 + (i % 3) * 25},220,80,${k})`;
          ctx.beginPath(); ctx.arc(c.x + Math.cos(ang) * d, c.y + Math.sin(ang) * d - z * a * (1 - a) * 1.2, Math.max(1.5, z * 0.09 * (1 - a * 0.6)), 0, TAU); ctx.fill();
        }
      } else if (f.kind === 'impact') {
        const c = cam.toScreen(f.x, f.y);
        c.y -= this.impactLift(z);
        ctx.fillStyle = `rgba(255,245,200,${k})`;
        ctx.beginPath(); ctx.arc(c.x, c.y, z * 0.25 * (1 + a), 0, TAU); ctx.fill();
        ctx.strokeStyle = `rgba(255,200,90,${k})`;
        ctx.lineWidth = Math.max(1, z * 0.05);
        for (let i = 0; i < 6; i++) {
          const ang = Math.atan2(-f.dy, -f.dx) + (i - 2.5) * 0.45;
          const d = z * (0.2 + a * 0.6);
          ctx.beginPath(); ctx.moveTo(c.x + Math.cos(ang) * d * 0.4, c.y + Math.sin(ang) * d * 0.4); ctx.lineTo(c.x + Math.cos(ang) * d, c.y + Math.sin(ang) * d); ctx.stroke();
        }
      } else if (f.kind === 'muzzle') {
        const c = cam.toScreen(f.x + f.dx * 0.55, f.y + f.dy * 0.55);
        ctx.fillStyle = `rgba(255,240,170,${k})`;
        ctx.beginPath(); ctx.arc(c.x, c.y, z * 0.28 * k + 2, 0, TAU); ctx.fill();
      } else if (f.kind === 'crumble') {
        const c = cam.toScreen(f.x, f.y);
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * TAU + f.seed;
          const d = z * f.r * (0.2 + a * 1.2);
          ctx.fillStyle = `rgba(${120 + (i % 3) * 20},${110 + (i % 3) * 15},${95},${k})`;
          ctx.fillRect(c.x + Math.cos(ang) * d, c.y + Math.sin(ang) * d - z * a * (1 - a) * 1.5, z * 0.16, z * 0.16);
        }
        ctx.fillStyle = `rgba(160,150,130,${0.4 * k})`;
        ctx.beginPath(); ctx.arc(c.x, c.y, z * f.r * (0.5 + a), 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    // Status marks on units.
    for (const u of obs.units) this.drawStatus(ctx, cam, u, prev, alpha, now);
  }

  private drawStatus(ctx: CanvasRenderingContext2D, cam: Camera, u: ObsUnit, prev: Observation | null, alpha: number, now: number): void {
    const z = cam.zoom;
    const p = prev?.units.find((v) => v.id === u.id);
    const x = p ? p.x + (u.x - p.x) * alpha : u.x;
    const y = p ? p.y + (u.y - p.y) * alpha : u.y;
    const c = cam.toScreen(x, y);
    const hit = this.hitAt.get(u.id);
    if (hit !== undefined) {
      const a = (now - hit) / 140;
      if (a >= 1) this.hitAt.delete(u.id);
      else {
        ctx.save();
        ctx.fillStyle = `rgba(255,255,255,${0.55 * (1 - a)})`;
        ctx.beginPath(); ctx.arc(c.x, c.y, z * 0.5, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
    const st = (u.buffs ?? []).filter((b) => b.startsWith('status:')).map((b) => b.slice(7));
    if (!st.length && !u.pushed) return;
    ctx.save();
    if (st.includes('stun')) {
      // Little stars circling the head.
      for (let i = 0; i < 3; i++) {
        const a = now / 260 + (i * TAU) / 3;
        const sx = c.x + Math.cos(a) * z * 0.4, sy = c.y - this.headLift(u, z) + Math.sin(a) * z * 0.14;
        star(ctx, sx, sy, Math.max(3, z * 0.13), '#ffe066');
      }
    }
    if (st.includes('slow') || st.includes('stasis') || st.includes('chill')) {
      ctx.strokeStyle = 'rgba(120,200,255,0.85)';
      ctx.lineWidth = Math.max(1.5, z * 0.06);
      ctx.setLineDash([z * 0.12, z * 0.1]);
      ctx.beginPath(); ctx.ellipse(c.x, c.y + z * 0.3, z * 0.55, z * 0.2, 0, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (st.includes('root')) {
      ctx.strokeStyle = '#7fd36a';
      ctx.lineWidth = Math.max(1.5, z * 0.07);
      for (let i = 0; i < 4; i++) {
        const a = (i * TAU) / 4 + 0.4;
        ctx.beginPath(); ctx.moveTo(c.x + Math.cos(a) * z * 0.55, c.y + Math.sin(a) * z * 0.3 + z * 0.3); ctx.quadraticCurveTo(c.x, c.y + z * 0.1, c.x + Math.cos(a) * z * 0.2, c.y + Math.sin(a) * z * 0.1); ctx.stroke();
      }
    }
    if (st.includes('ward')) {
      // Guarded: a pale shell round the body.
      ctx.strokeStyle = `rgba(190,230,255,${0.6 + 0.3 * Math.sin(now / 110)})`;
      ctx.lineWidth = Math.max(2, z * 0.08);
      ctx.beginPath(); ctx.ellipse(c.x, c.y - this.headLift(u, z) * 0.45, z * 0.75, this.headLift(u, z) * 0.62, 0, 0, TAU); ctx.stroke();
    }
    if (st.includes('exposed')) {
      ctx.strokeStyle = 'rgba(255,90,70,0.9)';
      ctx.lineWidth = Math.max(1.2, z * 0.05);
      ctx.beginPath(); ctx.arc(c.x, c.y, z * 0.62, 0, TAU); ctx.stroke();
    }
    if (st.includes('adrenaline')) {
      ctx.strokeStyle = `rgba(255,150,60,${0.5 + 0.4 * Math.sin(now / 80)})`;
      ctx.lineWidth = Math.max(1.5, z * 0.07);
      ctx.beginPath(); ctx.arc(c.x, c.y, z * 0.58, 0, TAU); ctx.stroke();
    }
    if (u.pushed && p) {
      // Being thrown: speed lines behind it.
      const dx = u.x - p.x, dy = u.y - p.y;
      const l = Math.hypot(dx, dy);
      if (l > 0.02) {
        ctx.strokeStyle = 'rgba(230,240,255,0.7)';
        ctx.lineWidth = Math.max(1, z * 0.04);
        for (let i = -1; i <= 1; i++) {
          const ox = (-dy / l) * i * z * 0.25, oy = (dx / l) * i * z * 0.25;
          ctx.beginPath(); ctx.moveTo(c.x + ox - (dx / l) * z * 0.5, c.y + oy - (dy / l) * z * 0.5); ctx.lineTo(c.x + ox - (dx / l) * z * 1.3, c.y + oy - (dy / l) * z * 1.3); ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
}

/** Shots in flight: a bright tracer (in the skill's own colour when it has one, with a white head). */
function drawMissiles(ctx: CanvasRenderingContext2D, cam: Camera, obs: Observation, prev: Observation | null, alpha: number): void {
  const z = cam.zoom;
  const before = new Map((prev?.missiles ?? []).map((m) => [m.id, m]));
  for (const m of obs.missiles ?? []) {
    if (beamShot(obs, m.skill)) continue; // drawn as a beam
    const p = before.get(m.id);
    const x = p ? p.x + (m.x - p.x) * alpha : m.x;
    const y = p ? p.y + (m.y - p.y) * alpha : m.y;
    const head = cam.toScreen(x, y);
    const tail = cam.toScreen(x - m.dx * 1.1, y - m.dy * 1.1);
    ctx.save();
    const g = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
    const col = obs.content.skills[m.skill]?.color;
    g.addColorStop(0, col ? tint(col, 0) : 'rgba(255,220,120,0)');
    g.addColorStop(1, col ?? '#fff6c8');
    ctx.strokeStyle = g;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, z * 0.12);
    ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(head.x, head.y); ctx.stroke();
    if (col) { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(head.x, head.y, Math.max(2, z * 0.09), 0, TAU); ctx.fill(); }
    ctx.restore();
  }
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string): void {
  ctx.fillStyle = col;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    if (i) ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

/** An obstacle: rock pile, sandbag cover, wooden crate (anything else: a plain block). Cracks as it takes damage. */
function drawProp(ctx: CanvasRenderingContext2D, cam: Camera, p: NonNullable<Observation['props']>[number], now: number, body: boolean): void {
  const z = cam.zoom;
  const s = cam.toScreen(p.tx, p.ty);
  const w = p.w * z, h = p.h * z;
  const hp = p.maxHp > 0 ? p.hp / p.maxHp : 1;
  ctx.save();
  if (!body) {
    // Standing in 3D: a soft shadow under it here (its health bar is drawn over it by the 3D view).
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(s.x + z * 0.06, s.y + z * 0.08, w, h);
    ctx.restore();
    return;
  }
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(s.x + z * 0.08, s.y + z * 0.12, w, h);
  if (p.type === 'rocks') {
    const stones = [[0.3, 0.38, 0.3], [0.68, 0.34, 0.26], [0.5, 0.7, 0.33], [0.2, 0.74, 0.2], [0.82, 0.72, 0.19]];
    for (const [i, st] of stones.entries()) {
      if (hp < 0.35 && i > 2) continue;
      const [fx, fy, fr] = st as [number, number, number];
      const cx = s.x + fx * w, cy = s.y + fy * h, r = fr * z;
      const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.1, cx, cy, r);
      g.addColorStop(0, '#a49e92'); g.addColorStop(1, '#5c574f');
      ctx.fillStyle = g;
      ctx.beginPath();
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU + i;
        const rr = r * (0.8 + ((k * 7 + i * 3) % 5) * 0.06);
        if (k) ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); else ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#3c3933'; ctx.lineWidth = 1; ctx.stroke();
    }
  } else if (p.type === 'cover') {
    // Sandbags in two rows.
    const rows = 2, per = Math.max(2, Math.round(p.w * 2));
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < per + (r % 2 ? 0 : 0); i++) {
        if (hp < 0.4 && r === 0 && i % 2) continue;
        const bw = w / per, bh = h / rows;
        const x = s.x + i * bw + (r % 2) * bw * 0.5 - (r % 2 ? bw * 0.25 : 0);
        const y = s.y + r * bh;
        ctx.fillStyle = r ? '#9c8a62' : '#b39d6e';
        ctx.strokeStyle = '#5e5238';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(x + bw / 2, y + bh / 2, bw * 0.5, bh * 0.44, 0, 0, TAU);
        ctx.fill(); ctx.stroke();
      }
  } else if (p.type === 'crate') {
    ctx.fillStyle = '#9a6a3a';
    ctx.strokeStyle = '#4a2f16';
    ctx.lineWidth = Math.max(1, z * 0.05);
    ctx.fillRect(s.x + z * 0.08, s.y + z * 0.08, w - z * 0.16, h - z * 0.16);
    ctx.strokeRect(s.x + z * 0.08, s.y + z * 0.08, w - z * 0.16, h - z * 0.16);
    ctx.beginPath(); ctx.moveTo(s.x + z * 0.1, s.y + z * 0.1); ctx.lineTo(s.x + w - z * 0.1, s.y + h - z * 0.1);
    ctx.moveTo(s.x + w - z * 0.1, s.y + z * 0.1); ctx.lineTo(s.x + z * 0.1, s.y + h - z * 0.1); ctx.stroke();
  } else if (p.type === 'hive') {
    // A purple mound with glowing openings.
    const cx = s.x + w / 2, cy = s.y + h / 2;
    ctx.fillStyle = '#5a2a4a'; ctx.strokeStyle = '#2a1020'; ctx.lineWidth = Math.max(1, z * 0.06);
    ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.46, h * 0.42, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#7a3a62';
    ctx.beginPath(); ctx.ellipse(cx + w * 0.05, cy - h * 0.06, w * 0.28, h * 0.24, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c8ff5a';
    for (const [fx, fy] of [[0.3, 0.6], [0.68, 0.66], [0.52, 0.35]]) { ctx.beginPath(); ctx.arc(s.x + fx! * w, s.y + fy! * h, z * 0.12, 0, TAU); ctx.fill(); }
  } else if (p.type === 'gas') {
    // A red canister with a yellow hazard band (it goes off when shot).
    const cx = s.x + w / 2, cy = s.y + h / 2, r = Math.min(w, h) * 0.34;
    ctx.fillStyle = '#b8382a'; ctx.strokeStyle = '#4a120c'; ctx.lineWidth = Math.max(1, z * 0.05);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#f2c230'; ctx.lineWidth = Math.max(1.5, z * 0.08);
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.62, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#d8d2c4'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.25, 0, TAU); ctx.fill();
  } else {
    ctx.fillStyle = '#7d776c';
    ctx.fillRect(s.x, s.y, w, h);
  }
  // Cracks as it wears down.
  if (hp < 0.75) {
    ctx.strokeStyle = 'rgba(20,18,14,0.8)';
    ctx.lineWidth = Math.max(1, z * 0.04);
    const n = hp < 0.4 ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const x0 = s.x + w * (0.25 + i * 0.25), y0 = s.y + h * 0.15;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + z * 0.12, y0 + h * 0.3); ctx.lineTo(x0 - z * 0.06, y0 + h * 0.55); ctx.lineTo(x0 + z * 0.1, y0 + h * 0.8); ctx.stroke();
    }
  }
  if (hp < 1) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(s.x, s.y - z * 0.18, w, Math.max(3, z * 0.1));
    ctx.fillStyle = '#d8c9a0';
    ctx.fillRect(s.x, s.y - z * 0.18, w * hp, Math.max(3, z * 0.1));
  }
  void now;
  ctx.restore();
}
