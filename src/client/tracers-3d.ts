// Shots in flight drawn in the 3D layer (v0.56.3): a bright streak at the height of the gun that
// fired it, leaving from the gun's side, instead of a line on the ground at the shooter's feet.
import { THREE } from '../art/rig';
import type { Observation } from '../sim/index';
import { heavyShot } from './hero-feel';

type ObsMissile = Observation['missiles'][number];

/** Streaks at once (more are simply not drawn). */
const MAX = 96;
/** Length of a streak behind the bullet (tiles). */
const TAIL = 1.1;
/** A heavy shot (the railgun; v0.59): a thick beam back to the gun in its own colour, not a streak like any bullet. */
const HEAVY = { width: 0.2, tail: 30, color: 0x8fe8ff };
/** A beam is fattest the moment it leaves the gun and thins to a line while its shot flies on (ms);
 *  once the shot is spent, what is left thins to nothing over `AFTER` ms: a flash, not a bar lying there. */
const SWELL = { ms: 260, from: 1.7, to: 0.3 };
const AFTER = 160;
/** The flash of a heavy shot: the whole line it will fly, lit at once the moment it leaves the gun, gone in `ms`. */
const FLASH = { ms: 200, width: 1.0 };

/** How far a shot from (x, y) along (dx, dy) can fly before rock or a building, up to `max` tiles (for the flash only). */
function reach(obs: Observation, x: number, y: number, dx: number, dy: number, max: number): number {
  const { width, height, terrain } = obs.map;
  for (let d = 0.5; d < max; d += 0.25) {
    const tx = Math.floor(x + dx * d), ty = Math.floor(y + dy * d);
    if (tx < 0 || ty < 0 || tx >= width || ty >= height || terrain[ty * width + tx] !== 0) return d;
    for (const b of obs.buildings) if (tx >= b.tx && tx < b.tx + b.w && ty >= b.ty && ty < b.ty + b.h) return d;
  }
  return max;
}
const PLAIN = 0xfff2b0;

/** How thick a skill's bolt is drawn: the width of its first projectile (tiles). */
function boltWidth(obs: Observation, skill: string): number {
  const e = (obs.content?.skills[skill]?.effects ?? []).find((x) => x.do === 'projectile');
  return e && e.do === 'projectile' && typeof e.width === 'number' ? e.width * 0.9 : 0.09;
}

export interface Muzzle {
  /** Height of the gun's mouth (tiles), and how far to the right of the body's middle it is (tiles, signed). */
  h: number;
  side: number;
  /** Where the gun's mouth was on the ground when it fired (the streak never reaches back past it). */
  x: number;
  y: number;
}

export class Tracers {
  private mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private z = new THREE.Vector3(0, 0, 1);
  /** Where each bullet's streak is drawn from (kept from the moment it was first seen). */
  private from = new Map<number, Muzzle>();
  private col = new THREE.Color();
  /** Heavy shots: when each was first seen, and the last place of the ones now spent (fading out). */
  private born = new Map<number, number>();
  private last = new Map<number, ObsMissile>();
  private spent: { b: ObsMissile; f: Muzzle; at: number; w: number }[] = [];
  private flashes: { b: ObsMissile; f: Muzzle; at: number }[] = [];

  constructor(scene: THREE.Scene) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0, -0.5); // its front end at the bullet, the streak trailing behind
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  /** This frame's bullets; `muzzleOf(owner)` gives the firing gun (null: a default height, centred). */
  draw(obs: Observation, prev: Observation | null, alpha: number, muzzleOf: (owner: number) => Muzzle | null): void {
    const before = new Map((prev?.missiles ?? []).map((x) => [x.id, x]));
    const live = new Set<number>();
    const now = performance.now();
    let n = 0;
    for (const b of obs.missiles ?? []) {
      if (n >= MAX) break;
      live.add(b.id);
      let f = this.from.get(b.id);
      // A fast bullet is already well clear of the gun when first seen: its first streak runs back to the gun.
      const first = !f;
      if (!f) { f = muzzleOf(b.owner) ?? { h: 0.9, side: 0, x: b.x - b.dx, y: b.y - b.dy }; this.from.set(b.id, f); }
      const heavy = heavyShot(obs, b.skill);
      let w = 0.07;
      if (heavy) {
        if (!this.born.has(b.id)) {
          this.born.set(b.id, now);
          const d = Math.hypot(b.dx, b.dy) || 1;
          const far = reach(obs, f.x, f.y, b.dx / d, b.dy / d, obs.content.skills[b.skill]?.range ?? 12);
          // (`place` moves a shot to the gun's side: the gun's mouth is already there.)
          this.flashes.push({ b: { ...b, x: f.x + (b.dx / d) * far - b.dy * f.side, y: f.y + (b.dy / d) * far + b.dx * f.side }, f, at: now });
        }
        const age = Math.min(1, (now - this.born.get(b.id)!) / SWELL.ms);
        w = HEAVY.width * (SWELL.from + (SWELL.to - SWELL.from) * age);
        this.last.set(b.id, b);
      }
      // A skill with a colour of its own (a lane hero's) flies in it; a slow, fat bolt is drawn fatter.
      const own = obs.content?.skills[b.skill]?.color;
      if (own && !heavy) w = Math.max(0.09, boltWidth(obs, b.skill));
      if (own) this.mesh.setColorAt(n, this.col.set(own));
      else this.mesh.setColorAt(n, this.col.setHex(heavy ? HEAVY.color : PLAIN));
      this.place(n++, b, before.get(b.id), alpha, f, first, heavy, w);
    }
    for (const [id, b] of this.last) {
      if (live.has(id)) continue;
      const f = this.from.get(id);
      if (f) this.spent.push({ b, f, at: now, w: HEAVY.width * SWELL.to });
      this.last.delete(id);
      this.born.delete(id);
    }
    this.flashes = this.flashes.filter((g) => now - g.at < FLASH.ms);
    for (const g of this.flashes) {
      if (n >= MAX) break;
      this.mesh.setColorAt(n, this.col.setHex(0xffffff));
      const k = 1 - (now - g.at) / FLASH.ms;
      this.place(n++, g.b, undefined, 1, g.f, false, true, HEAVY.width * FLASH.width * k * k);
    }
    this.spent = this.spent.filter((g) => now - g.at < AFTER);
    for (const g of this.spent) {
      if (n >= MAX) break;
      this.mesh.setColorAt(n, this.col.setHex(HEAVY.color));
      this.place(n++, g.b, undefined, 1, g.f, false, true, g.w * (1 - (now - g.at) / AFTER));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    for (const id of this.from.keys()) if (!live.has(id)) this.from.delete(id);
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private place(i: number, b: ObsMissile, p: ObsMissile | undefined, alpha: number, f: Muzzle, first: boolean, heavy: boolean, w: number): void {
    const x = p ? p.x + (b.x - p.x) * alpha : b.x;
    const y = p ? p.y + (b.y - p.y) * alpha : b.y;
    // To the right of the way it flies: a body's right (its model's +x) faces (dy, -dx) on the ground.
    this.v.set(x + b.dy * f.side, f.h, y - b.dx * f.side);
    this.q.setFromUnitVectors(this.z, this.s.set(b.dx, 0, b.dy).normalize());
    // Only what has left the gun is drawn: a long barrel's mouth is well ahead of where the game
    // starts the shot (at the body), and a streak from there would trail out behind the shooter.
    const dl = Math.hypot(b.dx, b.dy) || 1;
    const past = ((this.v.x - f.x) * b.dx + (this.v.z - f.y) * b.dy) / dl;
    this.s.set(w, w, past <= 0 ? 1e-4 : Math.max(0.05, Math.min(heavy ? HEAVY.tail : first ? 3 : TAIL, past)));
    this.m.compose(this.v, this.q, this.s);
    this.mesh.setMatrixAt(i, this.m);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
