// Drawing the battlefield's dressing (v0.62.1): the scenery, painted once into the ground
// picture, and the ground each faction's buildings stand on (a paved slab under human ones,
// creep round the swarm's), kept as small pictures and drawn under the buildings each frame.
import type { Sprite } from '../art/bake';
import type { GroundDef } from '../content/types';
import type { Footing, GroundLayer, SceneryItem } from './battlefield';
import { paintGroundLook, seeded } from './ground';

/**
 * The battlefield's floor: the base ground everywhere, then each layer where it lies, as strongly
 * as its tile values say (one value per tile, scaled up smoothly: soft patches, no tile steps).
 * One spare picture is used for all the layers in turn.
 */
export function paintBattlefield(g: CanvasRenderingContext2D, base: GroundDef, layers: GroundLayer[], look: (id: string) => GroundDef, width: number, height: number, S: number, seed: number): void {
  paintGroundLook(g, base, width, height, S, seeded(seed * 7 + 1));
  if (!layers.length) return;
  const layer = document.createElement('canvas');
  layer.width = width * S; layer.height = height * S;
  const lg = layer.getContext('2d')!;
  const mask = document.createElement('canvas');
  mask.width = width; mask.height = height;
  const mg = mask.getContext('2d')!;
  const img = mg.createImageData(width, height);
  layers.forEach((l, li) => {
    for (let i = 0; i < l.alpha.length; i++) img.data[i * 4 + 3] = l.alpha[i]!;
    mg.putImageData(img, 0, 0);
    lg.globalCompositeOperation = 'source-over';
    paintGroundLook(lg, look(l.ground), width, height, S, seeded(seed * 7 + (li + 1) * 977 + 1));
    lg.globalCompositeOperation = 'destination-in';
    lg.imageSmoothingEnabled = true;
    lg.imageSmoothingQuality = 'high';
    lg.drawImage(mask, 0, 0, layer.width, layer.height);
    g.drawImage(layer, 0, 0);
  });
  // (Let go of the spare pictures' memory now rather than whenever the browser gets round to it.)
  layer.width = layer.height = mask.width = mask.height = 0;
}

/** A scenery model's picture, once it has been prepared (null: not there, leave it out). */
export type SceneSprite = (kind: string) => { s: Sprite; tiles: number } | null;

/** Stand the scenery on the ground picture (S pixels per tile), each with a soft shadow under it. */
export function paintScenery(g: CanvasRenderingContext2D, items: SceneryItem[], sprite: SceneSprite, S: number): void {
  g.save();
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  for (const it of items) {
    const sp = sprite(it.kind);
    if (!sp) continue;
    const f = (S * sp.tiles * it.size) / sp.s.ppu;
    const x = it.x * S, y = it.y * S;
    const w = sp.s.img.width * f;
    g.fillStyle = 'rgba(20,16,10,0.22)';
    g.beginPath(); g.ellipse(x + w * 0.05, y + w * 0.05, w * 0.27, w * 0.17, 0, 0, Math.PI * 2); g.fill();
    g.save();
    g.translate(x, y);
    if (it.flip) g.scale(-1, 1);
    g.drawImage(sp.s.img, -sp.s.ax * f, -sp.s.ay * f, w, sp.s.img.height * f);
    g.restore();
  }
  g.restore();
}

/** A footing's picture and how many tiles it reaches beyond the building on every side. */
interface Pad { cv: HTMLCanvasElement; pad: number }

const S = 24;
/** Footings already painted, by ground, edge and size. */
const pads = new Map<string, Pad>();

/** The picture of the ground under a w × h building (kept: the same for every building of that size and faction). */
export function footing(def: GroundDef, look: Footing, w: number, h: number, main: boolean): Pad {
  const reach = main ? look.mainReach : look.reach;
  const key = `${look.ground}|${look.edge}|${w}x${h}|${reach}`;
  const had = pads.get(key);
  if (had) return had;
  const pad = Math.ceil(reach) + 1;
  const tw = w + pad * 2, th = h + pad * 2;
  const cv = document.createElement('canvas');
  cv.width = tw * S; cv.height = th * S;
  const g = cv.getContext('2d')!;
  const r = seeded(w * 97 + h * 31 + Math.round(reach * 10));
  paintGroundLook(g, def, tw, th, S, r);
  g.globalCompositeOperation = 'destination-in';
  if (look.edge === 'slab') {
    // A paved slab: square, with rounded corners.
    g.beginPath();
    g.roundRect((pad - reach) * S, (pad - reach) * S, (w + reach * 2) * S, (h + reach * 2) * S, S * 0.3);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.lineWidth = Math.max(1, S * 0.08);
    g.strokeStyle = 'rgba(20,18,14,0.45)';
    g.stroke();
  } else {
    // Creep: it reaches unevenly, and thins out at its edge (a small mask scaled up smoothly).
    const Q = 4;
    const mask = document.createElement('canvas');
    mask.width = tw * Q; mask.height = th * Q;
    const mg = mask.getContext('2d')!;
    const img = mg.createImageData(mask.width, mask.height);
    const lobes = [r() * 6.28, r() * 6.28, r() * 6.28];
    for (let y = 0; y < mask.height; y++) for (let x = 0; x < mask.width; x++) {
      const tx = (x + 0.5) / Q - pad, ty = (y + 0.5) / Q - pad;
      // How far outside the building's sides this spot is, and in which direction from its middle.
      const dx = Math.max(-tx, 0, tx - w), dy = Math.max(-ty, 0, ty - h);
      const a = Math.atan2(ty - h / 2, tx - w / 2);
      const far = reach * (0.78 + 0.14 * Math.sin(a * 3 + lobes[0]!) + 0.1 * Math.sin(a * 5 + lobes[1]!) + 0.06 * Math.sin(a * 9 + lobes[2]!));
      const k = (far - Math.hypot(dx, dy)) / 0.45;
      img.data[(y * mask.width + x) * 4 + 3] = Math.max(0, Math.min(1, k)) * 255;
    }
    mg.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(mask, 0, 0, cv.width, cv.height);
    g.globalCompositeOperation = 'source-over';
  }
  const out = { cv, pad };
  pads.set(key, out);
  return out;
}
