// Character editor (test): models for the art test, edited by hand or by asking Claude.
// The model is data (src/art/rig.ts); this screen previews it live, edits parts and colours,
// and saves changes in this browser so the art test battlefield uses them.
import { BUDGETS, build, check, dispose, modelStats, pose, THREE, type Look, type ModelDef, type PartDef } from '../art/rig';
import { CREATURE_NAMES, creatureModels, defaultCreatures, defaultHeroes, HERO_NAMES, heroModels, saveCreature, saveHero } from '../art/heroes';
import { defaultModels, MODEL_SETS } from '../art/bake';
import { allSets, BUILTIN_SETS, customSets, deleteCustomSet, saveCustomSet } from '../art/sets';
import { parseSpec, type ParsedSpec } from '../art/spec';
import { claudeApp, isSampleError, sampleErrorText } from '../llm/claude-app';
import { CREATURE_INTRO, FORMAT, HERO_INTRO, PROMPT_INTRO } from '../art/format';
import { esc } from './html';
import { Soft3D } from '../art/soft-3d';

const SUN = new THREE.Vector3(-4, 10, 6).normalize();

const STORE = 'pw-art-models-v2';
type ArtKind = 'units' | 'buildings';
/** heroes: the squad heroes (drawn live in 3D, with a budget), the same in every set. */
type Kind = ArtKind | 'heroes' | 'creatures';
export type Models = { units: Record<string, ModelDef>; buildings: Record<string, ModelDef> };

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

type Saved = Record<string, Partial<Models>>;
function readSaved(): Saved {
  try { return JSON.parse(localStorage.getItem(STORE) ?? '{}') as Saved; } catch { return {}; }
}

/** One test set's models: the defaults with this browser's edits on top. */
export function loadArtModels(set: string): Models {
  const out = clone(defaultModels(set));
  const saved = readSaved()[set] ?? {};
  for (const k of ['units', 'buildings'] as ArtKind[]) for (const [id, d] of Object.entries(saved[k] ?? {})) if (!check(d).length) out[k][id] = d;
  return out;
}

function saveModel(set: string, kind: ArtKind, id: string, def: ModelDef | null): void {
  const saved = readSaved();
  const bucket = ((saved[set] ??= {})[kind] ??= {});
  if (def) bucket[id] = def;
  else delete bucket[id];
  try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* not kept */ }
}

/** Everything in black, for the silhouette check. */
const SIL = new THREE.MeshBasicMaterial({ color: 0x000000 });

const SHAPES: { id: PartDef['shape']; name: string; size: string[] }[] = [
  { id: 'box', name: '方塊', size: ['寬', '高', '深'] },
  { id: 'sphere', name: '球', size: ['寬', '高', '深'] },
  { id: 'cyl', name: '圓柱', size: ['上半徑', '高', '下半徑'] },
  { id: 'cone', name: '圓錐', size: ['半徑', '高'] },
  { id: 'capsule', name: '膠囊', size: ['半徑', '長'] },
  { id: 'torus', name: '圓環', size: ['半徑', '粗細'] },
  { id: 'rock', name: '多面體', size: ['寬', '高', '深'] },
  { id: 'gem', name: '寶石', size: ['寬', '高', '深'] },
  { id: 'lathe', name: '旋轉體', size: [] },
  { id: 'extrude', name: '平面擠出', size: [] },
];
/** Display names for the ids the default models use (any other id shows as written). */
const NAMES: Record<string, string> = {
  hip: '腰', torso: '身體', head: '頭', body: '身體', armR: '右上臂', foreR: '右前臂', armL: '左上臂', foreL: '左前臂', legR: '右大腿', shinR: '右小腿',
  legL: '左大腿', shinL: '左小腿', arm: '投擲臂', turret: '砲台', hammer: '錘子', banner: '旗幟', flag: '旗子', core: '晶核', orb: '寶珠', wheel: '輪子',
  l1: '左前腳', l2: '左中腳', l3: '左後腳', r1: '右前腳', r2: '右中腳', r3: '右後腳',
  bamboo: '竹', beam: '木樑', belly: '腹部', blade: '刀刃', bone: '骨', boot: '靴子', brass: '黃銅', bronze: '青銅', chitin: '甲殼', cloth: '布', copper: '銅',
  crystal: '水晶', door: '門', drumSkin: '鼓皮', emblem: '徽記', eye: '眼睛', face: '臉', fox: '狐面', foxDark: '狐面（深）', glove: '手套', gold: '金',
  ink: '墨', iron: '鐵', ironDark: '鐵（深）', leather: '皮革', leg: '腳', metal: '金屬', paper: '紙', paperDark: '紙（深）', red: '紅', rope: '繩子',
  skin: '皮膚', skinDark: '皮膚（深）', sock: '襪子', stone: '石頭', stoneDark: '石頭（深）', straw: '稻草', suit: '衣服', suitDark: '衣服（深）',
  wall: '牆', wood: '木頭', woodDark: '木頭（深）', wrap: '綁帶',
  // more parts the shipped models use
  abd: '腹部', abd2: '腹部（後段）', antenna: '天線', barrel: '砲管', barrels: '砲管組', beacon: '信標', blast: '爆炸火光', bulb: '球囊', burn: '火焰',
  cannon: '大砲', cape: '披風', chest: '胸口', cloak: '斗篷', coil: '線圈', drill: '鑽頭', egg: '卵', fire: '火焰', foot: '腳掌', gun: '槍', hand: '手',
  heart: '心臟', jaw: '顎', light: '燈', muzzle: '槍口', nade: '手榴彈', neck: '脖子', pack: '背包', post: '柱子', pump: '幫浦', s: '鐮刃', sac: '囊袋',
  sail: '帆', shield: '盾', shin: '小腿', shock: '衝擊波', sword: '劍', tip: '尖端', tube: '管子', fore: '前臂',
  // more colours the shipped models use
  acid: '酸液', coal: '煤', coat: '外套', concrete: '水泥', dust: '塵土', flash: '火光', flesh: '肉', ground: '地面', gunmetal: '槍鐵', lens: '鏡片',
  oil: '油', ore: '礦石', paint: '油漆', parchment: '羊皮紙', pouch: '小包', rust: '鏽', sack: '麻袋', scrap: '廢鐵', steel: '鋼', strap: '揹帶',
  vent: '通風口', visor: '面罩',
};
/**
 * A part or colour id in plain words: the table, or built from it (armR → 右 + 臂, ironDark → 鐵（深）,
 * egg3 → 卵 3). Anything else (a model Claude made with its own ids) gets `fallback`; the ids
 * themselves stay in 「完整資料」.
 */
function plainName(id: string, fallback: string): string {
  const known = NAMES[id];
  if (known) return known;
  // A name the player typed (新增顏色) is already in their words.
  if (/[^\x00-\x7f]/.test(id)) return id;
  let m = /^(.+?)(Dark|Light)$/.exec(id);
  if (m && NAMES[m[1]!]) return `${NAMES[m[1]!]}（${m[2] === 'Dark' ? '深' : '淺'}）`;
  m = /^(.+?)([LR])$/.exec(id);
  if (m && NAMES[m[1]!]) return `${m[2] === 'L' ? '左' : '右'}${NAMES[m[1]!]}`;
  m = /^(.+?)(\d+)$/.exec(id);
  if (m && NAMES[m[1]!]) return `${NAMES[m[1]!]} ${m[2]}`;
  return fallback;
}
const CLIPS: [string, string][] = [['idle', '待命'], ['walk', '走路'], ['attack', '攻擊']];
const LOOK_NAMES: [Look, string][] = [['toon', '卡通描邊'], ['lowpoly', '低多邊形'], ['pixel', '像素']];
const TEAM: [string, string][] = [['#4da3ff', '#2e6299'], ['#ff6b57', '#994034']];


export class CharEditor {
  private root: HTMLElement;
  /** Which test set is open (MODEL_SETS id). */
  set = MODEL_SETS[0]!.id;
  private kind: Kind = 'units';
  private id = '';
  private def!: ModelDef;
  private models!: Models;
  private heroes: Record<string, ModelDef> = {};
  private creatures: Record<string, ModelDef> = {};
  /** Show the model as a black shape: does it read at a glance? */
  private sil = false;
  private sel = -1;
  private tab: 'parts' | 'colors' | 'claude' | 'data' | 'spec' = 'parts';
  // ---- 依設定稿做一套 ----
  private specText = '';
  private spec: ParsedSpec | null = null;
  private specPick = 0;
  private specBase = 'grim';
  private specName = '';
  private specRun: { abort: AbortController; status: Record<string, string>; id: string } | null = null;
  private clip = 'idle';
  private team = 0;
  private look: Look = 'toon';
  private az = 35;
  private el = 30;
  private zoom = 1;
  private gl: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private model: THREE.Group | null = null;
  private helper: THREE.BoxHelper | null = null;
  private raf = 0;
  private t0 = performance.now();
  private undo: string[] = [];
  private busy: AbortController | null = null;
  private ref: Blob | null = null;
  private refUrl = '';
  private canSee = false;
  private status = '';

  constructor(
    private artNames: (kind: ArtKind, id: string) => string,
    private onApply: () => void,
    private onClose: () => void,
    private toast: (msg: string) => void,
  ) {
    this.root = document.createElement('div');
    this.root.id = 'chareditor';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="me-top">
        <b>角色編輯器</b><span class="ch-test">測試中</span>
        <span id="chTitle" class="dim"></span>
        <span class="grow"></span>
        <button data-ch="undo" title="Ctrl+Z">復原</button>
        <button data-ch="reset" title="丟掉這個模型的改動">回到預設</button>
        <button data-ch="apply" class="me-play">用在美術測試區</button>
        <button data-ch="close">返回</button>
      </div>
      <div class="me-body">
        <div class="ce-list" id="chList"></div>
        <div class="me-stage" id="chStage">
          <canvas id="chCanvas"></canvas>
          <div id="chNoGl" class="ch-nogl" hidden></div>
          <div class="ch-bar">
            <span>動作 ${CLIPS.map(([c, n]) => `<button data-clip="${c}">${n}</button>`).join('')}</span>
            <span>隊伍 <button data-team="0">藍</button><button data-team="1">紅</button></span>
            <span>外觀 ${LOOK_NAMES.map(([l, n]) => `<button data-look="${l}">${n}</button>`).join('')}</span>
            <span>角度 <button data-view="0,8">正面</button><button data-view="35,30">斜前</button><button data-view="0,50">遊戲斜角</button><button data-view="0,90">正上方</button></span>
            <span><button data-ch="sil" title="整個模型塗成黑色：遠遠看還認得出來嗎？">剪影</button></span>
          </div>
          <div class="ch-budget" id="chBudget"></div>
          <div class="ch-hint dim">拖曳旋轉、滾輪縮放。右下是戰場上的實際大小。</div>
          <canvas id="chSmall" width="96" height="96"></canvas>
        </div>
        <div class="me-side" id="chSide"></div>
      </div>`;
    document.body.appendChild(this.root);
    this.root.addEventListener('click', (e) => this.onClick(e));
    this.root.addEventListener('change', (e) => this.onChange(e));
    this.root.addEventListener('input', (e) => this.onInput(e));
    // Drag to turn, wheel or two fingers to zoom. touch-action: none (CSS) keeps the phone from
    // scrolling the page instead.
    const cv = this.q<HTMLCanvasElement>('chCanvas');
    const pts = new Map<number, { x: number; y: number }>();
    let drag: { x: number; y: number; az: number; el: number } | null = null;
    let pinch: { d: number; zoom: number } | null = null;
    const spread = () => { const [a, b] = [...pts.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) { drag = null; pinch = { d: spread(), zoom: this.zoom }; }
      else drag = { x: e.clientX, y: e.clientY, az: this.az, el: this.el };
    });
    cv.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) { this.zoom = Math.max(0.4, Math.min(4, (pinch.zoom * spread()) / (pinch.d || 1))); return; }
      if (!drag) return;
      this.az = drag.az - (e.clientX - drag.x) * 0.5;
      this.el = Math.max(-10, Math.min(90, drag.el + (e.clientY - drag.y) * 0.4));
    });
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) drag = null; };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom = Math.max(0.4, Math.min(4, this.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12))); }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if (this.root.hidden) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); this.doUndo(); }
    });
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-3, 6, 4);
    this.scene.add(sun);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(set = this.set): void {
    if (set !== this.set || !this.id) this.id = '';
    this.set = set;
    this.models = loadArtModels(set);
    this.heroes = heroModels();
    this.creatures = creatureModels();
    if (!this.id) this.pick('units', Object.keys(this.models.units)[0] ?? '');
    this.root.hidden = false;
    // The preview needs a 3D surface. None given, or taken away later: said where the preview
    // would be (a note in the side panel was wiped by the next thing that wrote there).
    const cv = this.q<HTMLCanvasElement>('chCanvas');
    const note = (text: string) => { const el = this.q('chNoGl'); el.textContent = text; el.hidden = !text; };
    try {
      if (!this.gl) {
        this.gl = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
        cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); note('3D 預覽被瀏覽器暫時收走了，通常幾秒內會自己回來。沒有回來的話，重新整理頁面，或把瀏覽器整個關掉再開。'); });
        cv.addEventListener('webglcontextrestored', () => note(''));
      }
      note('');
    } catch {
      note('這個瀏覽器現在不讓遊戲用顯示卡畫 3D，預覽改用簡化畫法（比較粗）。重新整理頁面，或把瀏覽器整個關掉再開，通常就會回來；一直這樣的話，看看瀏覽器設定裡的「硬體加速」有沒有打開。');
    }
    void claudeApp().then(async (s) => {
      this.canSee = !!s && !!(await s.limits().catch(() => null))?.images;
      if (this.tab === 'claude') this.renderSide();
    });
    this.renderList();
    this.renderSide();
    this.rebuild();
    const loop = () => {
      if (this.root.hidden) return;
      this.draw();
      this.raf = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(loop);
  }

  close(): void {
    this.root.hidden = true;
    this.busy?.abort();
    cancelAnimationFrame(this.raf);
    this.onClose();
  }

  private q<T extends HTMLElement>(id: string): T {
    return this.root.querySelector('#' + id) as T;
  }

  private pick(kind: Kind, id: string): void {
    this.kind = kind;
    this.id = id;
    this.def = clone(this.source(kind)[id]!);
    this.sel = -1;
    this.undo = [];
    this.clip = 'idle';
    this.zoom = 1;
    this.renderList();
    this.renderSide();
    this.rebuild();
  }

  private source(kind: Kind): Record<string, ModelDef> {
    return kind === 'heroes' ? this.heroes : kind === 'creatures' ? this.creatures : this.models[kind];
  }

  private names(kind: Kind, id: string): string {
    return kind === 'heroes' ? (HERO_NAMES[id] ?? id) : kind === 'creatures' ? (CREATURE_NAMES[id] ?? id) : this.artNames(kind, id);
  }

  private defaultOf(kind: Kind, id: string): ModelDef {
    return clone(kind === 'heroes' ? defaultHeroes()[id]! : kind === 'creatures' ? defaultCreatures()[id]! : defaultModels(this.set)[kind][id]!);
  }

  /** What the model is, for Claude. */
  private what(): string {
    if (this.kind === 'units') return 'a unit';
    if (this.kind === 'buildings') return 'a building';
    if (this.kind === 'creatures') {
      const c = BUDGETS.creature;
      return `a creature of the squad mode, drawn live in 3D in batches with every other one of its kind (dozens on screen); keep its bone names and its idle, walk and attack clips, and stay within ${c.parts} parts (a mirrored part counts twice) and ${c.triangles} triangles`;
    }
    const b = BUDGETS.hero;
    return `a squad hero the player controls, drawn live in 3D; stay within ${b.parts} parts (a mirrored part counts twice), ${b.triangles} triangles and ${b.batches} draw calls`;
  }

  private intro(): string {
    return this.kind === 'heroes' ? HERO_INTRO : this.kind === 'creatures' ? CREATURE_INTRO : PROMPT_INTRO;
  }

  /** Record the current model so 復原 can come back to it, then change it. */
  private edit(fn: (d: ModelDef) => void): void {
    this.undo.push(JSON.stringify(this.def));
    if (this.undo.length > 100) this.undo.shift();
    fn(this.def);
    this.changed();
  }

  private changed(): void {
    const errs = check(this.def);
    if (!errs.length) {
      this.source(this.kind)[this.id] = clone(this.def);
      if (this.kind === 'heroes') saveHero(this.id, this.def);
      else if (this.kind === 'creatures') saveCreature(this.id, this.def);
      else saveModel(this.set, this.kind, this.id, this.def);
    }
    this.rebuild();
    this.renderList();
  }

  private doUndo(): void {
    const s = this.undo.pop();
    if (!s) return;
    this.def = JSON.parse(s) as ModelDef;
    if (this.sel >= this.def.parts.length) this.sel = -1;
    this.changed();
    this.renderSide();
  }

  private rebuild(): void {
    if (this.model) { this.scene.remove(this.model); dispose(this.model); this.model = null; }
    if (this.helper) { this.scene.remove(this.helper); this.helper = null; }
    const errs = check(this.def);
    if (errs.length) { this.status = errs.join('；'); this.renderStatus(); return; }
    try {
      this.model = build(this.def, TEAM[this.team]!, this.look);
      pose(this.model, this.def, 'idle', 0);
      this.box = new THREE.Box3().setFromObject(this.model);
      this.lastSmall = 0;
      this.scene.add(this.model);
      if (this.sel >= 0) {
        let target: THREE.Object3D | null = null;
        this.model.traverse((o) => { if (!target && o.userData.part === this.sel) target = o; });
        if (target) { this.helper = new THREE.BoxHelper(target, 0x8dff7a); this.scene.add(this.helper); }
      }
      this.status = '';
    } catch (e) {
      this.status = e instanceof Error ? e.message : String(e);
    }
    this.renderStatus();
    this.renderBudget();
  }

  /** What the model costs to draw: against the budget for heroes (live 3D), just the count otherwise (baked to pictures). */
  private renderBudget(): void {
    const el = this.root.querySelector('#chBudget');
    if (!el) return;
    let st;
    try { st = modelStats(this.def); } catch { el.innerHTML = ''; return; }
    const n = (v: number) => v.toLocaleString('en-US');
    if (this.kind === 'creatures') {
      const c = BUDGETS.creature;
      const over = st.parts > c.parts || st.triangles > c.triangles;
      el.innerHTML = `<span class="${st.parts > c.parts ? 'me-bad' : ''}" title="左右對稱的零件算兩個">零件 ${n(st.parts)}／${n(c.parts)}</span>・<span class="${st.triangles > c.triangles ? 'me-bad' : ''}" title="同種的蟲一起畫，一隻的面數越少，一大群越順">三角形 ${n(st.triangles)}／${n(c.triangles)}</span>
        ${over ? '<b class="me-bad">超過小怪的預算，蟲一多手機可能會卡</b>' : '<span class="dim">在小怪的預算內</span>'}`;
      return;
    }
    if (this.kind !== 'heroes') {
      el.innerHTML = `零件 ${n(st.parts)}・三角形 ${n(st.triangles)}<span class="dim">（戰場上先畫成圖片，不限制）</span>`;
      return;
    }
    const b = BUDGETS.hero;
    const item = (name: string, v: number, max: number, tip: string) =>
      `<span class="${v > max ? 'me-bad' : ''}" title="${tip}">${name} ${n(v)}／${n(max)}</span>`;
    const over = st.parts > b.parts || st.triangles > b.triangles || st.batches > b.batches;
    el.innerHTML = `${item('零件', st.parts, b.parts, '左右對稱的零件算兩個')}・${item('三角形', st.triangles, b.triangles, '模型的面數，越少手機越省力')}・${item('繪製次數', st.batches, b.batches, '顯示卡每一格畫面要分開畫幾次，越少越順')}
      ${over ? '<b class="me-bad">超過英雄的預算，手機可能會卡</b>' : '<span class="dim">在英雄的預算內</span>'}`;
  }

  /** The model's size at rest, measured once per rebuild (not every frame: phones felt it). */
  private box = new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
  private lastSmall = 0;

  /** No 3D surface: the same model painted the plain way (coarser; the small battlefield-size view is left out). */
  private drawPlain(cv: HTMLCanvasElement, w: number, h: number): void {
    const g = cv.getContext('2d');
    if (!g) return;
    const t = (performance.now() - this.t0) / 1000;
    const len = this.def.anims?.[this.clip]?.length ?? 1;
    pose(this.model!, this.def, this.clip, this.def.anims?.[this.clip]?.loop === false ? t % (len + 0.6) : t);
    this.soft ??= new Soft3D();
    const size = Soft3D.size(w, h);
    this.soft.render(this.scene, this.camera(w, h, this.az, this.el, this.zoom), size.w, size.h, SUN);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    g.fillStyle = '#2a3022';
    g.fillRect(0, 0, w, h);
    g.drawImage(this.soft.canvas, 0, 0, w, h);
  }
  private soft: Soft3D | null = null;

  private camera(w: number, h: number, az: number, el: number, zoom: number): THREE.OrthographicCamera {
    const box = this.box;
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const half = (Math.max(size.x, size.y, size.z) * 0.75) / zoom;
    const asp = w / h;
    const cam = new THREE.OrthographicCamera(-half * asp, half * asp, half, -half, 0.01, 100);
    const r = Math.PI / 180;
    cam.position.set(c.x + 20 * Math.sin(az * r) * Math.cos(el * r), c.y + 20 * Math.sin(el * r), c.z + 20 * Math.cos(az * r) * Math.cos(el * r));
    cam.up.set(0, 1, 0);
    if (el > 89) cam.up.set(-Math.sin(az * r), 0, -Math.cos(az * r));
    cam.lookAt(c);
    return cam;
  }

  private draw(): void {
    const gl = this.gl;
    if (!this.model) return;
    const cv = this.q<HTMLCanvasElement>('chCanvas');
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (!gl) { this.drawPlain(cv, w, h); return; }
    // Phones report 3x pixels; 2x looks the same here and draws less than half as much.
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) gl.setSize(w * dpr, h * dpr, false);
    const now = performance.now();
    const t = (now - this.t0) / 1000;
    const len = this.def.anims?.[this.clip]?.length ?? 1;
    const once = this.def.anims?.[this.clip]?.loop === false;
    pose(this.model, this.def, this.clip, once ? t % (len + 0.6) : t);
    this.helper?.update();
    // Battlefield size, a few times a second: drawn in a corner, copied out, then the big view.
    if (now - this.lastSmall > 250) {
      this.lastSmall = now;
      const small = this.q<HTMLCanvasElement>('chSmall');
      const g = small.getContext('2d')!;
      g.fillStyle = this.sil ? '#e8e4da' : '#6d7a4c';
      g.fillRect(0, 0, 96, 96);
      if (this.helper) this.helper.visible = false;
      // Heroes are drawn much bigger, from the squad camera's angle.
      const px = this.kind === 'heroes' ? 90 : this.kind === 'units' || this.kind === 'creatures' ? 40 : 72;
      gl.setViewport(0, 0, px, px);
      gl.setScissor(0, 0, px, px);
      gl.setScissorTest(true);
      gl.setClearColor(0x000000, 0);
      gl.clear();
      this.scene.overrideMaterial = this.sil ? SIL : null;
      gl.render(this.scene, this.camera(px, px, 0, this.kind === 'heroes' || this.kind === 'creatures' ? 55 : 50, 1.1));
      gl.setScissorTest(false);
      if (this.helper) this.helper.visible = true;
      g.imageSmoothingEnabled = this.look !== 'pixel';
      g.drawImage(gl.domElement, 0, gl.domElement.height - px, px, px, (96 - px) / 2, (96 - px) / 2, px, px);
    }
    gl.setViewport(0, 0, w * dpr, h * dpr);
    gl.setClearColor(this.sil ? 0xe8e4da : 0x2a3022, 1);
    this.scene.overrideMaterial = this.sil ? SIL : null;
    if (this.helper) this.helper.visible = !this.sil;
    gl.render(this.scene, this.camera(w, h, this.az, this.el, this.zoom));
    this.scene.overrideMaterial = null;
  }

  /** Pictures of the model for Claude: front, side and the battlefield angle. */
  private async snapshot(): Promise<Blob | null> {
    const gl = this.gl;
    if (!gl || !this.model) return null;
    if (this.helper) this.helper.visible = false;
    this.scene.overrideMaterial = null;
    pose(this.model, this.def, 'idle', 0);
    const out = document.createElement('canvas');
    out.width = 768; out.height = 256;
    const g = out.getContext('2d')!;
    g.fillStyle = '#e9e6de'; g.fillRect(0, 0, 768, 256);
    const views: [number, number][] = [[0, 8], [90, 8], [0, 50]];
    gl.setSize(256, 256, false);
    for (let i = 0; i < 3; i++) {
      gl.setViewport(0, 0, 256, 256);
      gl.setClearColor(0x000000, 0);
      gl.render(this.scene, this.camera(256, 256, views[i]![0], views[i]![1], 1));
      g.drawImage(gl.domElement, 0, 0, 256, 256, i * 256, 0, 256, 256);
    }
    if (this.helper) this.helper.visible = true;
    const cv = this.q<HTMLCanvasElement>('chCanvas');
    gl.setSize(cv.clientWidth * Math.min(2, window.devicePixelRatio || 1), cv.clientHeight * Math.min(2, window.devicePixelRatio || 1), false);
    this.lastSmall = 0;
    return new Promise((ok) => out.toBlob((b) => ok(b), 'image/png'));
  }

  // ---------- panels ----------

  private renderList(): void {
    const row = (k: Kind, id: string) => {
      const d = this.source(k)[id]!;
      const edited = JSON.stringify(d) !== JSON.stringify(this.defaultOf(k, id));
      return `<button data-pick="${k}:${id}" class="${k === this.kind && id === this.id ? 'on' : ''}">${esc(this.names(k, id))}<br><small class="dim">${esc(d.name ?? '')}${edited ? '・已修改' : ''}</small></button>`;
    };
    const custom = customSets().some((c) => c.id === this.set);
    this.q('chList').innerHTML = `<label class="ce-group">套組 <select id="chSet">${allSets().map((m) => `<option value="${esc(m.id)}"${m.id === this.set ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
      <button data-tab="spec" class="ch-new">＋ 依設定稿做一套</button>
      ${custom ? '<button data-ch="delSet" class="ch-new">刪除這一套</button>' : ''}
      <div class="ce-group">單位</div>${Object.keys(this.models.units).map((id) => row('units', id)).join('')}
      <div class="ce-group">建築</div>${Object.keys(this.models.buildings).map((id) => row('buildings', id)).join('')}
      <div class="ce-group">小隊英雄</div>${Object.keys(this.heroes).map((id) => row('heroes', id)).join('')}
      <div class="ce-group">小隊的蟲</div>${Object.keys(this.creatures).map((id) => row('creatures', id)).join('')}
      <p class="dim ch-note">兵種和建築是現有遊戲內容；外觀只是測試用，世界觀還沒決定。</p>`;
    this.q('chTitle').textContent = `${this.names(this.kind, this.id)}：${this.def?.name ?? ''}`;
    this.root.querySelectorAll<HTMLButtonElement>('[data-clip]').forEach((b) => b.classList.toggle('on', b.dataset.clip === this.clip));
    this.root.querySelectorAll<HTMLButtonElement>('[data-team]').forEach((b) => b.classList.toggle('on', Number(b.dataset.team) === this.team));
    this.root.querySelectorAll<HTMLButtonElement>('[data-look]').forEach((b) => b.classList.toggle('on', b.dataset.look === this.look));
    this.root.querySelector('[data-ch="sil"]')?.classList.toggle('on', this.sil);
  }

  private renderStatus(): void {
    const el = this.root.querySelector('#chStatus');
    if (el) el.textContent = this.status;
  }

  private renderSide(): void {
    const tabs = ([['parts', '零件'], ['colors', '顏色'], ['claude', '請 Claude 做'], ['data', '完整資料'], ...(this.tab === 'spec' ? [['spec', '設定稿做一套']] : [])] as const)
      .map(([t, n]) => `<button data-tab="${t}" class="${t === this.tab ? 'on' : ''}">${n}</button>`).join('');
    let body = '';
    if (this.tab === 'parts') body = this.partsHtml();
    else if (this.tab === 'colors') body = this.colorsHtml();
    else if (this.tab === 'claude') body = this.claudeHtml();
    else if (this.tab === 'spec') body = this.specHtml();
    else body = `<p class="dim">整個模型的資料。可以直接修改，或貼上別人（或 AI）給的模型。</p>
      <textarea id="chJson" spellcheck="false">${esc(JSON.stringify(this.def, null, 1))}</textarea>
      <p><button data-ch="json">套用</button> <button data-ch="copy">複製</button> <button data-ch="copyAi" title="格式說明加上這個模型，貼給任何 AI 請它幫忙改">複製給其他 AI</button></p>`;
    this.q('chSide').innerHTML = `<div class="ch-tabs">${tabs}</div><p id="chStatus" class="me-bad"></p>${body}`;
    this.renderStatus();
  }

  /** A part's bone in plain words; one with an id we cannot name is numbered (the id is in 「完整資料」). */
  private boneName(id: string): string {
    return plainName(id, `其他部位 ${(this.def.bones ?? []).findIndex((b) => b.id === id) + 1}`);
  }

  private slotName(c: string): string {
    return c === 'team' ? '隊伍色' : c === 'teamDark' ? '隊伍色（深）' : esc(this.colorName(c));
  }

  private colorName(id: string): string {
    return plainName(id, `其他顏色 ${Object.keys(this.def.palette ?? {}).indexOf(id) + 1}`);
  }

  private partsHtml(): string {
    const list = this.def.parts.map((p, i) => {
      const sh = SHAPES.find((s) => s.id === p.shape)?.name ?? p.shape;
      return `<button data-part="${i}" class="${i === this.sel ? 'on' : ''}"><span class="ch-sw" style="background:${esc(this.colorHex(p.color ?? 'team'))}"></span>${i + 1}. ${esc(sh)} <small class="dim">${esc(p.bone ? this.boneName(p.bone) : '本體')}${p.mirror ? '・左右對稱' : ''}</small></button>`;
    }).join('');
    const p = this.def.parts[this.sel];
    let form = '<p class="dim">點一個零件來修改。預覽裡選中的零件會有綠框。</p>';
    if (p) {
      const sh = SHAPES.find((s) => s.id === p.shape);
      const bones = ['', ...(this.def.bones ?? []).map((b) => b.id)];
      const colors = ['team', 'teamDark', ...Object.keys(this.def.palette ?? {})];
      const num = (field: string, i: number, label: string, v: number | undefined, step = 0.02) =>
        `<label>${label}<input type="number" step="${step}" data-f="${field}" data-i="${i}" value="${v ?? 0}"></label>`;
      form = `<div class="ch-form">
        <label>形狀<select data-f="shape">${SHAPES.map((s) => `<option value="${s.id}"${s.id === p.shape ? ' selected' : ''}>${s.name}</option>`).join('')}</select></label>
        <label>掛在<select data-f="bone">${bones.map((b) => `<option value="${esc(b)}"${(p.bone ?? '') === b ? ' selected' : ''}>${b ? esc(this.boneName(b)) : '本體'}</option>`).join('')}</select></label>
        <label>顏色<select data-f="color">${colors.map((c) => `<option value="${esc(c)}"${(p.color ?? 'team') === c ? ' selected' : ''}>${this.slotName(c)}</option>`).join('')}</select></label>
        <label title="下半部漸漸變成這個顏色，看起來比較有厚度">下半部<select data-f="shade"><option value="">同一個顏色</option>${colors.map((c) => `<option value="${esc(c)}"${p.shade === c ? ' selected' : ''}>${this.slotName(c)}</option>`).join('')}</select></label>
        ${sh?.size.length ? `<div class="ch-row"><b>大小</b>${sh.size.map((n, i) => num('size', i, n, p.size?.[i])).join('')}</div>` : '<p class="dim">這種形狀的輪廓點在「完整資料」裡改。</p>'}
        <div class="ch-row"><b>位置</b>${['左右', '上下', '前後'].map((n, i) => num('at', i, n, p.at?.[i])).join('')}</div>
        <div class="ch-row"><b>旋轉</b>${['前後傾', '左右轉', '側傾'].map((n, i) => num('rot', i, n, p.rot?.[i], 5)).join('')}</div>
        <label class="ch-check"><input type="checkbox" data-f="mirror"${p.mirror ? ' checked' : ''}> 左右對稱（另一邊自動補一個）</label>
        <label class="ch-check"><input type="checkbox" data-f="glow"${p.glow ? ' checked' : ''}> 發光（不受光影影響）</label>
        <label class="ch-check"><input type="checkbox" data-f="outline"${p.outline !== false ? ' checked' : ''}> 黑色描邊（很小或很細的零件關掉比較乾淨）</label>
        <p><button data-ch="dup">複製這個零件</button> <button data-ch="del">刪除</button></p>
      </div>`;
    }
    return `<div class="ch-parts">${list}</div><p><button data-ch="add">新增零件</button></p>${form}`;
  }

  private colorsHtml(): string {
    const rows = Object.entries(this.def.palette ?? {}).map(([k, v]) =>
      `<label class="ch-color"><input type="color" data-pal="${esc(k)}" value="${esc(v)}"> ${esc(this.colorName(k))}</label>`).join('');
    return `<p class="dim">「隊伍色」由遊戲依玩家自動換成藍、紅等顏色，不在這裡設定。</p>${rows}
      <p><input id="chNewColor" placeholder="新顏色的名字，例如 金屬" size="16"> <button data-ch="addColor">新增</button></p>`;
  }

  private claudeHtml(): string {
    return `<p>用一句話描述要怎麼改，或描述一個全新的角色。${this.canSee ? '可以附上一張參考圖。' : ''}Claude 會改好整個模型，用的是你的 Claude 訂閱。</p>
      <textarea id="chAsk" rows="4" placeholder="例如：把盾牌換成雙手大斧，頭盔加一對角；或：做一個騎著野豬的長槍兵"></textarea>
      ${this.canSee ? `<p><label class="btn">選參考圖<input type="file" id="chRef" accept="image/*" hidden></label> ${this.refUrl ? `<img src="${this.refUrl}" class="ch-ref"> <button data-ch="noRef">移除</button>` : '<span class="dim">（選填）</span>'}</p>` : ''}
      <p><button data-ch="ask" class="me-play">${this.busy ? '正在做…' : '請 Claude 改'}</button>
      ${this.canSee ? '<button data-ch="review" title="Claude 看目前的樣子（和參考圖）再修一輪">看成果再修一次</button>' : ''}
      ${this.busy ? '<button data-ch="stop">停止</button>' : ''}</p>
      <p id="chSaid" class="dim"></p>
      <p class="dim">Claude 改完可以按「復原」回到前一版。</p>`;
  }

  /** Game names for every key, so headings may use either. */
  private keyNames(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const k of Object.keys(this.models.units)) out[k] = this.artNames('units', k);
    for (const k of Object.keys(this.models.buildings)) out[k] = this.artNames('buildings', k);
    return out;
  }

  private specHtml(): string {
    const names = this.keyNames();
    const sets = this.spec?.sets ?? [];
    const pick = sets[this.specPick];
    const found = pick ? pick.sections.map((x) => x.key) : [];
    const missing = Object.keys(names).filter((k) => !found.includes(k));
    const run = this.specRun;
    const rows = Object.keys(names).map((k) => {
      const st = run?.status[k] ?? (found.includes(k) ? '等待' : '設定稿裡沒有，沿用參考套組');
      return `<li><b>${esc(names[k]!)}</b> <span class="dim">${esc(st)}</span></li>`;
    }).join('');
    return `<p>把設定稿貼進來：每個兵種和建築一段，段落標題寫出它是哪一個（例如「步槍兵」）。Claude 會照每一段做出模型，存成一個新的套組，用你的 Claude 訂閱；九個模型大約要幾分鐘。</p>
      <textarea id="chSpec" rows="7" placeholder="貼上設定稿">${esc(this.specText)}</textarea>
      ${sets.length > 1 ? `<p>這份設定稿有 ${sets.length} 套，先做哪一套？<select id="chSpecSet">${sets.map((x, i) => `<option value="${i}"${i === this.specPick ? ' selected' : ''}>${esc(x.title)}（${x.sections.length} 段）</option>`).join('')}</select></p>` : ''}
      ${this.specText && !sets.length ? '<p class="me-bad">沒找到兵種或建築的段落：段落標題要寫出是哪一個，例如「步槍兵」。</p>' : ''}
      ${pick ? `<p class="dim">找到 ${found.length} 段${missing.length ? `，少了 ${missing.map((k) => names[k]).join('、')}（沿用參考套組）` : ''}。</p>` : ''}
      <p><label>參考 <select id="chSpecBase">${BUILTIN_SETS.map((b) => `<option value="${b.id}"${b.id === this.specBase ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
      <span class="dim">只借骨架、比例和動作的做法，不借外觀。</span></p>
      <p><label>新套組名稱 <input id="chSpecName" value="${esc(this.specName || pick?.title || '')}" size="18"></label></p>
      <p><button data-ch="specGo" class="me-play"${!pick || run ? ' disabled' : ''}>${run ? '正在做…' : '開始做這一套'}</button> ${run ? '<button data-ch="specStop">停止</button>' : ''}</p>
      <ol class="ch-spec">${rows}</ol>`;
  }

  private readSpec(): void {
    this.spec = this.specText.trim() ? parseSpec(this.specText, this.keyNames()) : null;
    if (this.specPick >= (this.spec?.sets.length ?? 0)) this.specPick = 0;
  }

  /** Make every model of the chosen set, a few at a time, saving the set as each one lands. */
  private async runSpec(): Promise<void> {
    const pick = this.spec?.sets[this.specPick];
    if (!pick || this.specRun) return;
    const sample = await claudeApp();
    if (!sample) { this.toast('要在 Claude 裡打開遊戲，才能請 Claude 照設定稿做'); return; }
    const name = (this.root.querySelector('#chSpecName') as HTMLInputElement | null)?.value.trim() || pick.title;
    this.specName = name;
    const base = defaultModels(this.specBase);
    const models: Models = clone(base);
    const id = `c${Date.now().toString(36)}`;
    const status: Record<string, string> = {};
    for (const k of Object.keys(this.keyNames())) status[k] = pick.sections.some((x) => x.key === k) ? '等待' : '設定稿裡沒有，沿用參考套組';
    const abort = new AbortController();
    this.specRun = { abort, status, id };
    const save = () => saveCustomSet({ id, name, models });
    save();
    this.renderSide();
    const names = this.keyNames();
    const shared = [this.spec!.common, pick.brief].filter(Boolean).join('\n\n');
    const queue = [...pick.sections];
    let made = 0;
    const work = async () => {
      for (let sec = queue.shift(); sec && !abort.signal.aborted; sec = queue.shift()) {
        const kind: Kind = sec.key in base.units ? 'units' : 'buildings';
        status[sec.key] = '做中…';
        this.renderSide();
        const prompt = `${PROMPT_INTRO}

${FORMAT}

The player is making a whole set of models from a design brief. The game's setting is not decided: follow the brief, not any genre, and keep the set consistent (shared palette, proportions and shapes).
Brief for the whole set, and rules for every model:
${shared}

Make this model: the game's "${names[sec.key]}" (${kind === 'units' ? 'a unit' : 'a building'}, id ${sec.key}).
Its part of the brief:
${sec.title}
${sec.text}

Reference model for the same role from another set: borrow only its structure (scale, footprint, bone layout, how the animations are built), never its look:
${JSON.stringify(base[kind][sec.key])}

Reply with ONLY one JSON object: {"say": "one short sentence in Traditional Chinese saying what you made", "model": { ...the complete model... }}.`;
        try {
          const r = await sample(prompt, { signal: abort.signal, modelTier: 'complex', cache: false });
          const a = r.text.indexOf('{'), b = r.text.lastIndexOf('}');
          const parsed = JSON.parse(r.text.slice(a, b + 1)) as { model?: ModelDef };
          const errs = parsed.model ? check(parsed.model) : ['回覆裡沒有模型'];
          if (errs.length) throw new Error(errs.join('；'));
          parsed.model!.name ??= sec.title;
          models[kind][sec.key] = parsed.model!;
          save();
          made++;
          status[sec.key] = '完成';
        } catch (e) {
          status[sec.key] = abort.signal.aborted ? '已停止，沿用參考套組'
            : isSampleError(e) ? `沒做成：${sampleErrorText(e)}`
            : e instanceof SyntaxError ? '沒做成：Claude 的回覆不完整，沿用參考套組'
            : `沒做成（${e instanceof Error ? e.message : String(e)}），沿用參考套組`;
          if (isSampleError(e) && (e.code === 'not_granted' || e.code === 'rate_limited')) abort.abort();
        }
        if (this.tab === 'spec') this.renderSide();
      }
    };
    await Promise.all([work(), work()]);
    this.specRun = null;
    this.toast(`「${name}」做好了 ${made} 個模型，其他沿用參考套組。可以在美術測試區選它。`);
    this.tab = 'parts';
    this.open(id);
  }

  private colorHex(c: string): string {
    if (c === 'team') return TEAM[this.team]![0];
    if (c === 'teamDark') return TEAM[this.team]![1];
    return this.def.palette?.[c] ?? c;
  }

  // ---------- events ----------

  private onClick(e: Event): void {
    const el = (e.target as HTMLElement).closest('button, [data-part]') as HTMLElement | null;
    if (!el) return;
    const d = el.dataset;
    if (d.pick) { const [k, id] = d.pick.split(':'); this.pick(k as Kind, id!); return; }
    if (d.clip) { this.clip = d.clip; this.t0 = performance.now(); this.renderList(); return; }
    if (d.team) { this.team = Number(d.team); this.rebuild(); this.renderList(); return; }
    if (d.look) { this.look = d.look as Look; this.rebuild(); this.renderList(); return; }
    if (d.view) { const [a, b] = d.view.split(',').map(Number); this.az = a!; this.el = b!; return; }
    if (d.tab) { this.tab = d.tab as typeof this.tab; this.renderSide(); return; }
    if (d.part !== undefined) { this.sel = Number(d.part); this.rebuild(); this.renderSide(); return; }
    switch (d.ch) {
      case 'close': this.close(); return;
      case 'undo': this.doUndo(); return;
      case 'reset':
        if (!confirm(`把「${this.names(this.kind, this.id)}」的外觀換回預設？`)) return;
        this.edit((m) => { for (const k of Object.keys(m)) delete (m as unknown as Record<string, unknown>)[k]; Object.assign(m, this.defaultOf(this.kind, this.id)); });
        if (this.kind === 'heroes') saveHero(this.id, null);
        else if (this.kind === 'creatures') saveCreature(this.id, null);
        else saveModel(this.set, this.kind, this.id, null);
        this.sel = -1;
        this.renderSide();
        return;
      case 'apply': this.onApply(); return;
      case 'sil': this.sil = !this.sil; this.lastSmall = 0; this.renderList(); return;
      case 'add':
        this.edit((m) => m.parts.push({ shape: 'box', size: [0.2, 0.2, 0.2], at: [0, 1, 0], color: 'team' }));
        this.sel = this.def.parts.length - 1;
        this.rebuild();
        this.renderSide();
        return;
      case 'dup': {
        const p = this.def.parts[this.sel];
        if (!p) return;
        this.edit((m) => m.parts.splice(this.sel + 1, 0, { ...clone(p), at: [(p.at?.[0] ?? 0) + 0.1, p.at?.[1] ?? 0, p.at?.[2] ?? 0] }));
        this.sel++;
        this.rebuild();
        this.renderSide();
        return;
      }
      case 'del':
        if (this.sel < 0) return;
        this.edit((m) => m.parts.splice(this.sel, 1));
        this.sel = -1;
        this.rebuild();
        this.renderSide();
        return;
      case 'addColor': {
        const name = this.q<HTMLInputElement>('chNewColor').value.trim();
        if (!name || name === 'team' || name === 'teamDark') return;
        this.edit((m) => ((m.palette ??= {})[name] = '#888888'));
        this.renderSide();
        return;
      }
      case 'json': {
        try {
          const next = JSON.parse(this.q<HTMLTextAreaElement>('chJson').value) as ModelDef;
          const errs = check(next);
          if (errs.length) { this.status = errs.join('；'); this.renderStatus(); return; }
          this.edit((m) => { for (const k of Object.keys(m)) delete (m as unknown as Record<string, unknown>)[k]; Object.assign(m, next); });
          this.sel = -1;
          this.toast('已套用');
        } catch {
          this.status = '資料格式不對：可能少了括號或逗號。';
          this.renderStatus();
        }
        return;
      }
      case 'copyAi': {
        const text = `${this.intro()}\n\n${FORMAT}\n\nThis is the game's "${this.names(this.kind, this.id)}" (${this.what()}). Current model:\n${JSON.stringify(this.def)}\n\n（在這裡寫你想怎麼改）\n\nReply with the complete new model as one JSON object.`;
        void navigator.clipboard?.writeText(text).then(() => this.toast('已複製：貼給任何 AI，寫上想怎麼改，再把它回的資料貼回「完整資料」'), () => this.toast('沒辦法複製，請改用「複製」'));
        return;
      }
      case 'copy': void navigator.clipboard?.writeText(JSON.stringify(this.def, null, 1)).then(() => this.toast('已複製'), () => this.toast('沒辦法複製，請自己選取文字複製')); return;
      case 'noRef': this.ref = null; if (this.refUrl) URL.revokeObjectURL(this.refUrl); this.refUrl = ''; this.renderSide(); return;
      case 'ask': void this.askClaude(this.q<HTMLTextAreaElement>('chAsk').value.trim(), false); return;
      case 'review': void this.askClaude(this.q<HTMLTextAreaElement>('chAsk')?.value.trim() ?? '', true); return;
      case 'stop': this.busy?.abort(); return;
      case 'specGo': void this.runSpec(); return;
      case 'specStop': this.specRun?.abort.abort(); return;
      case 'delSet': {
        const name = customSets().find((c) => c.id === this.set)?.name ?? '';
        if (!confirm(`刪除自訂套組「${name}」？刪除後找不回來。`)) return;
        deleteCustomSet(this.set);
        this.open(MODEL_SETS[0]!.id);
        return;
      }
    }
  }

  private onChange(e: Event): void {
    const t = e.target as HTMLInputElement;
    if (t.id === 'chSet') { this.open(t.value); return; }
    if (t.id === 'chSpecSet') { this.specPick = Number(t.value); this.specName = ''; this.renderSide(); return; }
    if (t.id === 'chSpecBase') { this.specBase = t.value; return; }
    if (t.id === 'chRef' && t.files?.[0]) {
      this.ref = t.files[0];
      if (this.refUrl) URL.revokeObjectURL(this.refUrl);
      this.refUrl = URL.createObjectURL(t.files[0]);
      this.renderSide();
      return;
    }
    const f = t.dataset.f;
    if (!f || this.sel < 0) return;
    this.edit((m) => {
      const p = m.parts[this.sel]!;
      if (f === 'shape') p.shape = t.value as PartDef['shape'];
      else if (f === 'bone') { if (t.value) p.bone = t.value; else delete p.bone; }
      else if (f === 'color') p.color = t.value;
      else if (f === 'mirror') { if (t.checked) p.mirror = true; else delete p.mirror; }
      else if (f === 'glow') { if (t.checked) p.glow = true; else delete p.glow; }
      else if (f === 'shade') { if (t.value) p.shade = t.value; else delete p.shade; }
      else if (f === 'outline') { if (t.checked) delete p.outline; else p.outline = false; }
    });
    if (f === 'shape') this.renderSide();
  }

  private onInput(e: Event): void {
    const t = e.target as HTMLInputElement;
    if (t.id === 'chSpec') {
      this.specText = t.value;
      clearTimeout(this.specTimer);
      this.specTimer = window.setTimeout(() => {
        this.readSpec();
        const ta = this.root.querySelector('#chSpec') as HTMLTextAreaElement | null;
        const pos = ta?.selectionStart ?? 0;
        this.renderSide();
        const nt = this.root.querySelector('#chSpec') as HTMLTextAreaElement | null;
        nt?.focus();
        nt?.setSelectionRange(pos, pos);
      }, 400);
      return;
    }
    if (t.id === 'chSpecName') { this.specName = t.value; return; }
    if (t.dataset.pal) {
      const k = t.dataset.pal;
      this.def.palette![k] = t.value;
      this.changed();
      return;
    }
    const f = t.dataset.f as 'size' | 'at' | 'rot' | undefined;
    if (!f || !['size', 'at', 'rot'].includes(f) || this.sel < 0) return;
    const v = Number(t.value);
    if (!Number.isFinite(v)) return;
    const i = Number(t.dataset.i);
    // Typing a number: one undo step per field, not per keystroke.
    const key = `${this.sel}:${f}:${i}`;
    if (this.lastField !== key) { this.undo.push(JSON.stringify(this.def)); this.lastField = key; }
    const p = this.def.parts[this.sel]!;
    const arr = (p[f] ??= (f === 'size' ? [] : [0, 0, 0]) as never) as number[];
    arr[i] = v;
    this.changed();
  }
  private lastField = '';
  private specTimer = 0;

  // ---------- Claude ----------

  private async askClaude(ask: string, review: boolean): Promise<void> {
    if (this.busy) return;
    const said = () => this.root.querySelector('#chSaid');
    const sample = await claudeApp();
    if (!sample) {
      this.toast('要在 Claude 裡打開遊戲，才能請 Claude 幫忙');
      return;
    }
    if (!ask && !review) { this.toast('先寫下要怎麼改'); return; }
    this.busy = new AbortController();
    this.renderSide();
    const role = this.names(this.kind, this.id);
    const images: Blob[] = [];
    if (this.canSee) {
      const shot = await this.snapshot();
      if (shot) images.push(shot);
      if (this.ref) images.push(this.ref);
    }
    const prompt = `${this.intro()}

${FORMAT}

This model is the look of the game's "${role}" (${this.what()}). The game's setting is not decided yet: follow the request, not any genre.
Current model:
${JSON.stringify(this.def)}

${images.length ? `Pictures: the first shows the current model from the front, the side and the game's camera angle${this.ref ? '; the second is the reference the player wants it to look like' : ''}.\n` : ''}${review ? `Look at how it turned out${this.ref ? ' against the reference' : ''} and fix what reads wrong (silhouette, proportions, colours, parts in the wrong place or pointing the wrong way).${ask ? ' The player also asked: ' + ask : ''}` : `The player asks (in Chinese, maybe): ${ask}`}

Reply with ONLY one JSON object: {"say": "one short sentence in Traditional Chinese saying what you changed", "model": { ...the complete new model... }}. Keep bone ids the animations use, or update the animations to match.`;
    const el = said();
    if (el) el.textContent = 'Claude 正在做，通常要半分鐘到一分鐘…';
    try {
      const r = await sample(prompt, { signal: this.busy.signal, modelTier: 'complex', cache: false, ...(images.length ? { images } : {}) });
      const text = r.text;
      const a = text.indexOf('{'), b = text.lastIndexOf('}');
      const parsed = JSON.parse(text.slice(a, b + 1)) as { say?: string; model?: ModelDef };
      const next = parsed.model;
      const errs = next ? check(next) : ['回覆裡沒有模型'];
      if (errs.length) throw new Error(errs.join('；'));
      this.edit((m) => { for (const k of Object.keys(m)) delete (m as unknown as Record<string, unknown>)[k]; Object.assign(m, next); });
      this.sel = -1;
      this.busy = null;
      this.renderSide();
      const s2 = said();
      if (s2) s2.textContent = `Claude：${parsed.say ?? '改好了'}`;
    } catch (e) {
      this.busy = null;
      this.renderSide();
      const s2 = said();
      const msg = isSampleError(e) ? sampleErrorText(e) : e instanceof SyntaxError ? 'Claude 的回覆不完整，再試一次。' : e instanceof Error && e.name === 'AbortError' ? '已停止。' : `Claude 做出來的模型有問題（${e instanceof Error ? e.message : String(e)}），再試一次或換個說法。`;
      if (s2) s2.textContent = msg;
    }
  }
}

