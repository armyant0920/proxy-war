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
const PLAIN = 0xfff2b0;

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
    let n = 0;
    for (const b of obs.missiles ?? []) {
      if (n >= MAX) break;
      live.add(b.id);
      let f = this.from.get(b.id);
      // A fast bullet is already well clear of the gun when first seen: its first streak runs back to the gun.
      const first = !f;
      if (!f) { f = muzzleOf(b.owner) ?? { h: 0.9, side: 0, x: b.x - b.dx, y: b.y - b.dy }; this.from.set(b.id, f); }
      const heavy = heavyShot(obs, b.skill);
      this.mesh.setColorAt(n, this.col.setHex(heavy ? HEAVY.color : PLAIN));
      this.place(n++, b, before.get(b.id), alpha, f, first, heavy);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    for (const id of this.from.keys()) if (!live.has(id)) this.from.delete(id);
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private place(i: number, b: ObsMissile, p: ObsMissile | undefined, alpha: number, f: Muzzle, first: boolean, heavy: boolean): void {
    const x = p ? p.x + (b.x - p.x) * alpha : b.x;
    const y = p ? p.y + (b.y - p.y) * alpha : b.y;
    // To the right of the way it flies: a body's right (its model's +x) faces (dy, -dx) on the ground.
    this.v.set(x + b.dy * f.side, f.h, y - b.dx * f.side);
    this.q.setFromUnitVectors(this.z, this.s.set(b.dx, 0, b.dy).normalize());
    const back = Math.hypot(this.v.x - f.x, this.v.z - f.y);
    const w = heavy ? HEAVY.width : 0.07;
    this.s.set(w, w, Math.max(0.05, Math.min(heavy ? HEAVY.tail : first ? 3 : TAIL, back)));
    this.m.compose(this.v, this.q, this.s);
    this.mesh.setMatrixAt(i, this.m);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
