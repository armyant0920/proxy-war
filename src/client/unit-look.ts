// Models on the battlefield (v0.61.2). The command modes drew every unit as a flat shape; the
// model sprites existed only in the art test area. Now a match puts them on by itself: each
// seat's faction in its own models, seen from a slant while the ground stays as it was (so
// nothing about the camera or where a click lands changes). The player can go back to the
// shapes in the menu; the art test area, while it is on, keeps its own choice.
import type { Observation } from '../sim/index';
import type { Renderer } from './render';
import { playerColor } from './view';

const KEY = 'proxy-war:unit-look';
/** The slant the models are seen from (degrees above the ground). */
const ELEVATION = 55;
/** Sprite size against the art test area's: units are small on the field, and every seat's models are kept in memory. */
const DETAIL = 0.67;
/** The scenery's: it is painted into the ground picture at a couple of dozen pixels a tile, once. */
const SCENERY_DETAIL = 0.4;

export class UnitLook {
  private applied = '';
  private job = 0;
  /** The battlefield theme whose scenery was last asked for ('': none). */
  private scene = '';

  constructor(private renderer: Renderer) {}

  get models(): boolean {
    try { return localStorage.getItem(KEY) !== 'shapes'; } catch { return true; }
  }

  toggle(): void {
    try { localStorage.setItem(KEY, this.models ? 'shapes' : 'models'); } catch { /* not kept: fine */ }
  }

  /** Each frame: when the match (its factions, its content) or the choice changed, put the right look on. */
  sync(obs: Observation, artTest: boolean): void {
    this.scenery(obs);
    if (artTest) { this.applied = 'art-test'; return; }
    const want = this.models ? `models|${obs.factions.join(',')}|${obs.content.hash}` : 'shapes';
    if (want === this.applied) return;
    this.applied = want;
    const job = ++this.job;
    if (want === 'shapes') { this.put(null); return; }
    void (async () => {
      try {
        const [{ ArtSkin }, { factionModels }] = await Promise.all([import('../art/bake'), import('../art/faction-models')]);
        const skin = new ArtSkin('toon', ELEVATION, obs.factions.map((_, i) => playerColor(i)), obs.factions.map((f) => factionModels(f)), DETAIL);
        const t0 = performance.now();
        await skin.bake((t) => obs.content.units[t]?.radius ?? 0.35);
        // (How long the models took to prepare, for problem reports.)
        document.body.dataset.unitLookMs = String(Math.round(performance.now() - t0));
        if (job === this.job) this.put(skin);
      } catch (e) {
        console.warn('unit models', e);
        if (job === this.job) this.put(null);
      }
    })();
  }

  /**
   * The battlefield's scenery (v0.62.2), in the colours of this map's theme: prepared once per
   * theme (with or without a graphics card, like the units), then painted into the ground. It
   * does not depend on the units' look: it stands still and costs nothing once painted.
   */
  private scenery(obs: Observation): void {
    const theme = this.renderer.dressingOf(obs)?.theme;
    const want = theme?.id ?? '';
    if (want === this.scene) return;
    this.scene = want;
    if (!theme) { this.renderer.setScenery(null); return; }
    void (async () => {
      try {
        const [{ ArtSkin }, { sceneryModels }] = await Promise.all([import('../art/bake'), import('../art/scenery')]);
        const skin = new ArtSkin('toon', ELEVATION, ['#888888'], [{ units: {}, buildings: sceneryModels({ ...theme.stone }) }], SCENERY_DETAIL);
        await skin.bake(() => 0);
        if (this.scene === want) this.renderer.setScenery({ theme: want, sprite: (kind) => skin.building(kind, 0, 'idle', 0) });
      } catch (e) {
        // (The ground and the rock still read without it.)
        console.warn('scenery', e);
      }
    })();
  }

  private put(skin: Renderer['skin']): void {
    this.renderer.skin = skin;
    document.body.dataset.unitLook = skin ? 'models' : 'shapes';
  }
}
