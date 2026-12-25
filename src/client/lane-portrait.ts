// A small picture of a lane hero for the card where one is picked (英雄對抗, v0.64): its own
// model, standing, seen from the front and a little above. Painted without the graphics card
// (art/soft-3d.ts), so the card looks the same on every device; made once for each hero and colour.
import { build, dispose, pose, THREE, type ModelDef } from '../art/rig';
import { Soft3D } from '../art/soft-3d';

const made = new Map<string, string>();

/** The hero's picture as an image address (`size` pixels square), in its side's two colours. */
export function heroPortrait(id: string, def: ModelDef, team: [string, string], size = 168): string {
  const key = `${id}|${team[0]}|${size}`;
  const have = made.get(key);
  if (have) return have;
  const scene = new THREE.Scene();
  const model = build(def, team, 'lowpoly', false);
  pose(model, def, 'idle', 0.4);
  scene.add(model);
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const mid = box.getCenter(new THREE.Vector3());
  // A square that holds the whole body with its weapon, whichever is larger: its height or its width.
  const half = Math.max(box.max.y - box.min.y, box.max.x - box.min.x, (box.max.z - box.min.z) * 0.8) * 0.56;
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 100);
  cam.position.set(mid.x + 4, mid.y + 4.2, mid.z + 9);
  cam.lookAt(mid);
  cam.updateProjectionMatrix();
  const soft = new Soft3D();
  soft.render(scene, cam, size, size, new THREE.Vector3(-4, 10, 6).normalize());
  let url = '';
  try { url = soft.canvas.toDataURL('image/png'); } catch { /* no picture: the card still has the words */ }
  dispose(model);
  made.set(key, url);
  return url;
}
