// v0.56.3: bullets in the 3D view fly at the height of the gun that fired them, from its side.
import { describe, expect, it } from 'vitest';
import { THREE } from '../src/art/rig';
import { Tracers } from '../src/client/tracers-3d';
import type { Observation } from '../src/sim/index';

const obs = (x: number) => ({ missiles: [{ id: 7, owner: 2, skill: 'assault_rifle', x, y: 5, dx: 1, dy: 0 }] }) as unknown as Observation;

describe('bullets drawn from the gun', () => {
  it('a bullet flies at the gun height and on the gun side, its first streak reaching back to the gun', () => {
    const scene = new THREE.Scene();
    const t = new Tracers(scene);
    t.draw(obs(10), null, 1, (owner) => (owner === 2 ? { h: 1.1, side: 0.25, x: 7.2, y: 5.25 } : null));
    const mesh = scene.children.find((c) => c instanceof THREE.InstancedMesh) as THREE.InstancedMesh;
    expect(mesh.count).toBe(1);
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(0, m);
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    m.decompose(p, q, s);
    expect(p.y).toBeCloseTo(1.1); // not on the ground
    expect(p.x).toBeCloseTo(10);
    // Flying along +x, the gun's side (a body's right, +x of its model) is (dy, -dx) = (0, -1) on the ground.
    expect(p.z).toBeCloseTo(5 - 0.25);
    expect(s.z).toBeCloseTo(2.8, 1); // back to the gun's mouth
    t.draw(obs(11.8), obs(10), 1, () => null);
    mesh.getMatrixAt(0, m);
    m.decompose(p, q, s);
    expect(p.y).toBeCloseTo(1.1); // the same gun as when it was fired
    expect(s.z).toBeCloseTo(1.1); // then a short streak
    t.draw({ missiles: [] } as unknown as Observation, obs(11.8), 1, () => null);
    expect(mesh.count).toBe(0);
  });
});
