import { saveFile } from '../client/save-file';
import { generateMap, MAP_H, MAP_W } from '../sim/map';
import type { Content, GameMap, Vec } from '../sim/index';
import { formatMap, mapFromSource, mapRulesFor, mapToSource, validateMap, type MapError, type MapSource } from '../maps/format';
import { Camera, PLAYER_COLORS } from '../client/view';
import twinRidges from '../../maps/twin-ridges.json';
import seed1 from '../../maps/seed-1.json';

/** Example maps shipped with the game (maps/*.json). */
/** Hand-made maps shipped with the game (also offered in the main menu's 開始遊戲). */
export const EXAMPLES: MapSource[] = [twinRidges as MapSource, seed1 as MapSource];

// Map editor: paint rock/ground, place capture points, move HQs, mirror
// edits for point symmetry, live validation, undo, import/export, play.
// It edits a MapSource (the same JSON the AI edits by hand).

type Tool = 'rock' | 'ground' | 'point' | 'hq';
const TOOLS: { id: Tool; name: string; key: string; tip: string }[] = [
  { id: 'rock', name: '岩石', key: 'R', tip: '左鍵拖曳畫岩石' },
  { id: 'ground', name: '地面', key: 'G', tip: '左鍵拖曳清成地面' },
  { id: 'point', name: '據點', key: 'P', tip: '左鍵點空地新增、拖曳移動；右鍵或 Delete 刪除' },
  { id: 'hq', name: '主堡', key: 'H', tip: '拖曳主堡；對稱時另一方跟著鏡像' },
];
const STORE = 'pw-map-editor-draft';
const C = { ground: '#cbbb91', rock: '#7d7463', bg: '#14120e', zone: 'rgba(255,255,255,0.35)', err: '#ff3b2f', center: 'rgba(255,255,255,0.5)' };

export class MapEditor {
  private root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private cam = new Camera();
  private src!: MapSource;
  private undo: string[] = [];
  private redo: string[] = [];
  private tool: Tool = 'rock';
  private brush = 2;
  private mirrorEdits = true;
  private errors: MapError[] = [];
  private terrainImg = document.createElement('canvas');
  private dirtyTerrain = true;
  private drag: { kind: 'paint' | 'pan' | 'point' | 'hq'; idx?: number; sx: number; sy: number; cx: number; cy: number } | null = null;
  /** Fingers on the canvas (touch screens): two of them pan and pinch-zoom instead of painting. */
  private touches = new Map<number, { x: number; y: number }>();
  private pinch: { d: number; mx: number; my: number } | null = null;
  private selPoint: number | null = null;
  private hover: Vec | null = null;
  private raf = 0;

  constructor(private content: () => Content, private onPlay: (map: GameMap) => void, private onClose: () => void, private toast: (msg: string) => void) {
    this.root = document.createElement('div');
    this.root.id = 'mapeditor';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="me-top">
        <b>地圖編輯器</b>
        <label>名稱 <input id="meName" maxlength="40"></label>
        <label>id <input id="meId" maxlength="40" size="12"></label>
        <span class="grow"></span>
        <button data-me="new">新地圖…</button>
        <button data-me="import">匯入…</button>
        <button data-me="export">匯出…</button>
        <button data-me="play" class="me-play">試玩這張地圖</button>
        <button data-me="close">返回</button>
      </div>
      <div class="me-body">
        <div class="me-tools">
          ${TOOLS.map((t) => `<button data-tool="${t.id}" title="${t.tip}（${t.key}）">${t.name} <small>${t.key}</small></button>`).join('')}
          <label class="me-brush">筆刷 <input id="meBrush" type="range" min="0" max="6" value="2"><span id="meBrushV"></span></label>
          <label class="me-check"><input id="meMirror" type="checkbox" checked> 對稱編輯</label>
          <button data-me="undo" title="Ctrl+Z">復原</button>
          <button data-me="redo" title="Ctrl+Y">重做</button>
          <p class="dim me-hint">滾輪縮放，右鍵或中鍵拖曳移動畫面。觸控：單指編輯，雙指移動與縮放。</p>
        </div>
        <div class="me-stage"><canvas id="meCanvas"></canvas></div>
        <div class="me-side">
          <div id="meStatus"></div>
          <div id="meErrors"></div>
        </div>
      </div>
      <div class="me-dialog" id="meDialog" hidden><div class="card"></div></div>`;
    document.body.appendChild(this.root);
    this.canvas = this.root.querySelector('#meCanvas') as HTMLCanvasElement;
    this.bind();
  }

  // ---------- open / load ----------
  open(src?: MapSource): void {
    let draft: MapSource | null = null;
    if (!src) try { const t = localStorage.getItem(STORE); if (t) draft = JSON.parse(t) as MapSource; } catch { /* no storage */ }
    this.load(src ?? draft ?? this.fromSeed(1), false);
    this.root.hidden = false;
    this.resize();
    this.fit();
    cancelAnimationFrame(this.raf);
    const loop = () => { if (!this.root.hidden) { this.draw(); this.raf = requestAnimationFrame(loop); } };
    this.raf = requestAnimationFrame(loop);
  }
  close(): void {
    this.root.hidden = true;
    cancelAnimationFrame(this.raf);
    this.onClose();
  }
  get isOpen(): boolean { return !this.root.hidden; }

  private fromSeed(seed: number, w = MAP_W, h = MAP_H): MapSource {
    const c = this.content(), hq = c.buildings[c.hq]!;
    return mapToSource(generateMap(seed, w, h, hq), { id: `my-map`, name: `我的地圖`, notes: `started from seed ${seed}` });
  }
  private blank(w: number, h: number): MapSource {
    const hq = this.content().buildings[this.content().hq]!;
    const s0 = { x: 4, y: Math.floor(h / 2) - 1 };
    return {
      $schema: './map.schema.json', format: 'proxy-war-map', version: 1, id: 'my-map', name: '我的地圖', symmetry: w % 2 && h % 2 ? 'point' : 'none',
      width: w, height: h, terrain: Array.from({ length: h }, () => '.'.repeat(w)),
      starts: [s0, { x: w - s0.x - hq.w, y: h - s0.y - hq.h }],
      points: [{ x: Math.floor(w / 2) + 0.5, y: Math.floor(h / 2) + 0.5 }],
    };
  }
  private load(src: MapSource, keepHistory: boolean): void {
    if (keepHistory) this.snapshot();
    else { this.undo = []; this.redo = []; }
    this.src = JSON.parse(JSON.stringify(src));
    this.mirrorEdits = this.src.symmetry === 'point';
    (this.root.querySelector('#meMirror') as HTMLInputElement).checked = this.mirrorEdits;
    this.selPoint = null;
    this.changed(true);
  }
  private snapshot(): void {
    this.undo.push(JSON.stringify(this.src));
    if (this.undo.length > 200) this.undo.shift();
    this.redo = [];
  }
  private changed(terrain: boolean): void {
    if (terrain) this.dirtyTerrain = true;
    this.errors = validateMap(this.src, mapRulesFor(this.content()));
    try { localStorage.setItem(STORE, JSON.stringify(this.src)); } catch { /* no storage */ }
    this.renderSide();
  }

  // ---------- editing ----------
  private get W() { return this.src.width; }
  private get H() { return this.src.height; }
  private sym(): boolean { return this.mirrorEdits && this.src.symmetry === 'point'; }
  private setTile(x: number, y: number, rock: boolean): void {
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return;
    const row = this.src.terrain[y]!;
    const ch = rock ? '#' : '.';
    if (row[x] !== ch) this.src.terrain[y] = row.slice(0, x) + ch + row.slice(x + 1);
  }
  private paint(wx: number, wy: number): void {
    const rock = this.tool === 'rock', r = this.brush;
    const cx = Math.floor(wx), cy = Math.floor(wy);
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > r * r + r) continue;
      this.setTile(x, y, rock);
      if (this.sym()) this.setTile(this.W - 1 - x, this.H - 1 - y, rock);
    }
  }
  private mirrorPt(p: Vec): Vec { return { x: this.W - p.x, y: this.H - p.y }; }
  private pointAt(wx: number, wy: number): number {
    let best = -1, bd = 1.6;
    this.src.points.forEach((p, i) => { const d = Math.hypot(p.x - wx, p.y - wy); if (d < bd) { bd = d; best = i; } });
    return best;
  }
  private mirrorIndex(i: number): number {
    const m = this.mirrorPt(this.src.points[i]!);
    return this.src.points.findIndex((q, j) => j !== i && Math.abs(q.x - m.x) < 1e-9 && Math.abs(q.y - m.y) < 1e-9);
  }
  private addPoint(wx: number, wy: number): void {
    const p = { x: Math.floor(wx) + 0.5, y: Math.floor(wy) + 0.5 };
    this.snapshot();
    this.src.points.push(p);
    const m = this.mirrorPt(p);
    if (this.sym() && (m.x !== p.x || m.y !== p.y)) this.src.points.push(m);
    this.selPoint = this.src.points.length - (this.sym() && (m.x !== p.x || m.y !== p.y) ? 2 : 1);
    this.changed(false);
  }
  private removePoint(i: number): void {
    this.snapshot();
    const mi = this.sym() ? this.mirrorIndex(i) : -1;
    this.src.points = this.src.points.filter((_, j) => j !== i && j !== mi);
    this.selPoint = null;
    this.changed(false);
  }
  private movePoint(i: number, wx: number, wy: number): void {
    const mi = this.sym() ? this.mirrorIndex(i) : -1;
    const p = { x: Math.floor(wx) + 0.5, y: Math.floor(wy) + 0.5 };
    this.src.points[i] = p;
    if (mi >= 0) this.src.points[mi] = this.mirrorPt(p);
  }
  private moveHq(i: number, wx: number, wy: number): void {
    const hq = this.content().buildings[this.content().hq]!;
    const s = { x: Math.round(wx - hq.w / 2), y: Math.round(wy - hq.h / 2) };
    s.x = Math.max(0, Math.min(this.W - hq.w, s.x)); s.y = Math.max(0, Math.min(this.H - hq.h, s.y));
    this.src.starts[i] = s;
    if (this.sym()) this.src.starts[1 - i] = { x: this.W - s.x - hq.w, y: this.H - s.y - hq.h };
  }
  /** Copy the left half (and the upper half of the middle column) onto the rest. */
  private mirrorFromLeft(): void {
    this.snapshot();
    const W = this.W, H = this.H;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const mx = W - 1 - x, my = H - 1 - y;
      if (x < mx || (x === mx && y <= my)) this.setTile(mx, my, this.src.terrain[y]![x] === '#');
    }
    const hq = this.content().buildings[this.content().hq]!;
    const s0 = this.src.starts[0]!;
    this.src.starts[1] = { x: W - s0.x - hq.w, y: H - s0.y - hq.h };
    const left = this.src.points.filter((p) => p.x < W / 2 || (p.x === W / 2 && p.y <= H / 2));
    const out = [...left];
    for (const p of left) { const m = this.mirrorPt(p); if (!out.some((q) => q.x === m.x && q.y === m.y)) out.push(m); }
    this.src.points = out;
    this.changed(true);
  }

  // ---------- input ----------
  private world(e: MouseEvent): Vec {
    const r = this.canvas.getBoundingClientRect();
    return this.cam.toWorld(e.clientX - r.left, e.clientY - r.top);
  }
  private pinchOf(): { d: number; mx: number; my: number } | null {
    const [a, b] = [...this.touches.values()];
    if (!a || !b) return null;
    return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }
  private bind(): void {
    const c = this.canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => { e.preventDefault(); const r = c.getBoundingClientRect(); this.cam.zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      if (e.pointerType === 'touch') {
        this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.touches.size >= 2) {
          // A second finger: stop editing, move the view instead (one stroke may already be painted; Undo takes it back).
          if (this.drag && this.drag.kind !== 'pan') this.changed(this.drag.kind === 'paint');
          this.drag = null;
          this.pinch = this.pinchOf();
          return;
        }
      }
      const w = this.world(e);
      if (e.button === 1 || e.button === 2) {
        if (e.button === 2 && this.tool === 'point') { const i = this.pointAt(w.x, w.y); if (i >= 0) { this.removePoint(i); return; } }
        this.drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, cx: this.cam.x, cy: this.cam.y };
        return;
      }
      if (this.tool === 'rock' || this.tool === 'ground') {
        this.snapshot();
        this.drag = { kind: 'paint', sx: 0, sy: 0, cx: 0, cy: 0 };
        this.paint(w.x, w.y);
        this.changed(true);
      } else if (this.tool === 'point') {
        const i = this.pointAt(w.x, w.y);
        if (i >= 0) { this.snapshot(); this.selPoint = i; this.drag = { kind: 'point', idx: i, sx: 0, sy: 0, cx: 0, cy: 0 }; }
        else if (w.x >= 0 && w.y >= 0 && w.x < this.W && w.y < this.H) this.addPoint(w.x, w.y);
      } else if (this.tool === 'hq') {
        const hq = this.content().buildings[this.content().hq]!;
        const d = this.src.starts.map((s) => Math.hypot(s.x + hq.w / 2 - w.x, s.y + hq.h / 2 - w.y));
        const i = d[0]! <= d[1]! ? 0 : 1;
        this.snapshot();
        this.drag = { kind: 'hq', idx: i, sx: 0, sy: 0, cx: 0, cy: 0 };
        this.moveHq(i, w.x, w.y);
        this.changed(false);
      }
    });
    c.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' && this.touches.has(e.pointerId)) {
        this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pinch) {
          const p = this.pinchOf();
          if (p) {
            const r = c.getBoundingClientRect();
            this.cam.x -= (p.mx - this.pinch.mx) / this.cam.zoom;
            this.cam.y -= (p.my - this.pinch.my) / this.cam.zoom;
            if (this.pinch.d > 0 && p.d > 0) this.cam.zoomAt(p.mx - r.left, p.my - r.top, p.d / this.pinch.d);
            this.pinch = p;
          }
          return;
        }
      }
      const w = this.world(e);
      this.hover = w;
      const d = this.drag;
      if (!d) return;
      if (d.kind === 'pan') { this.cam.x = d.cx - (e.clientX - d.sx) / this.cam.zoom; this.cam.y = d.cy - (e.clientY - d.sy) / this.cam.zoom; }
      else if (d.kind === 'paint') { this.paint(w.x, w.y); this.dirtyTerrain = true; }
      else if (d.kind === 'point') this.movePoint(d.idx!, w.x, w.y);
      else if (d.kind === 'hq') this.moveHq(d.idx!, w.x, w.y);
    });
    const lift = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        this.touches.delete(e.pointerId);
        if (this.pinch) {
          if (!this.touches.size) this.pinch = null;
          return; // the other finger lifting later does not start painting
        }
      }
      if (this.drag && this.drag.kind !== 'pan') this.changed(this.drag.kind === 'paint');
      this.drag = null;
    };
    c.addEventListener('pointerup', lift);
    c.addEventListener('pointercancel', lift);
    c.addEventListener('pointerleave', () => { this.hover = null; });
    window.addEventListener('resize', () => { if (this.isOpen) this.resize(); });
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      e.stopPropagation(); // nothing typed here reaches the game's hotkeys
      if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? this.doRedo() : this.doUndo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); this.doRedo(); return; }
      const t = TOOLS.find((x) => x.key.toLowerCase() === k);
      if (t) this.setTool(t.id);
      if ((k === 'delete' || k === 'backspace') && this.selPoint !== null) this.removePoint(this.selPoint);
      if (k === 'escape') { if (!(this.root.querySelector('#meDialog') as HTMLElement).hidden) this.dialog(null); }
    }, true);
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b) return;
      if (b.dataset.tool) return this.setTool(b.dataset.tool as Tool);
      const a = b.dataset.me;
      if (a === 'undo') this.doUndo();
      else if (a === 'redo') this.doRedo();
      else if (a === 'close') this.close();
      else if (a === 'play') this.play();
      else if (a === 'export') this.exportDialog();
      else if (a === 'import') this.importDialog();
      else if (a === 'new') this.newDialog();
      else if (a === 'mirrorLeft') this.mirrorFromLeft();
      else if (a === 'goto') { const x = Number(b.dataset.x), y = Number(b.dataset.y); this.cam.zoom = Math.max(this.cam.zoom, 14); this.cam.centerOn(x, y); }
      else if (a === 'dlgClose') this.dialog(null);
      else if (a === 'copyOut') { const ta = this.root.querySelector('#meOut') as HTMLTextAreaElement; ta.select(); navigator.clipboard?.writeText(ta.value).then(() => this.toast('已複製地圖'), () => this.toast('已選取，按 Ctrl+C 複製')); }
      else if (a === 'saveOut') void saveFile(`${this.src.id || 'map'}.json`, formatMap(this.src)).then((m) => m && this.toast(m));
      else if (a === 'doImport') this.doImport();
      else if (a === 'doNew') this.doNew();
    });
    const brush = this.root.querySelector('#meBrush') as HTMLInputElement;
    const bv = this.root.querySelector('#meBrushV') as HTMLElement;
    const showBrush = () => { this.brush = Number(brush.value); bv.textContent = String(this.brush * 2 + 1); };
    brush.oninput = showBrush; showBrush();
    (this.root.querySelector('#meMirror') as HTMLInputElement).onchange = (e) => {
      const on = (e.target as HTMLInputElement).checked;
      if (on && (this.W % 2 === 0 || this.H % 2 === 0)) { (e.target as HTMLInputElement).checked = false; this.toast('對稱需要奇數寬高'); return; }
      this.mirrorEdits = on;
      if (on && this.src.symmetry !== 'point') { this.snapshot(); this.src.symmetry = 'point'; this.changed(false); }
      if (!on && this.src.symmetry === 'point') { this.snapshot(); this.src.symmetry = 'none'; this.changed(false); }
    };
    const name = this.root.querySelector('#meName') as HTMLInputElement, id = this.root.querySelector('#meId') as HTMLInputElement;
    name.onchange = () => { this.snapshot(); this.src.name = name.value; this.changed(false); };
    id.onchange = () => { this.snapshot(); this.src.id = id.value; this.changed(false); };
    this.setTool('rock');
  }
  private setTool(t: Tool): void {
    this.tool = t;
    this.root.querySelectorAll<HTMLElement>('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  }
  private doUndo(): void { const s = this.undo.pop(); if (!s) return; this.redo.push(JSON.stringify(this.src)); this.src = JSON.parse(s); this.selPoint = null; this.syncMirror(); this.changed(true); }
  private doRedo(): void { const s = this.redo.pop(); if (!s) return; this.undo.push(JSON.stringify(this.src)); this.src = JSON.parse(s); this.selPoint = null; this.syncMirror(); this.changed(true); }
  private syncMirror(): void { this.mirrorEdits = this.src.symmetry === 'point'; (this.root.querySelector('#meMirror') as HTMLInputElement).checked = this.mirrorEdits; }

  private play(): void {
    if (this.errors.length) { this.toast(`地圖還有 ${this.errors.length} 個問題，修好才能試玩`); return; }
    this.root.hidden = true;
    cancelAnimationFrame(this.raf);
    this.onPlay(mapFromSource(this.src));
  }

  // ---------- dialogs ----------
  private dialog(html: string | null): void {
    const d = this.root.querySelector('#meDialog') as HTMLElement;
    if (html === null) { d.hidden = true; return; }
    (d.querySelector('.card') as HTMLElement).innerHTML = html;
    d.hidden = false;
  }
  private exportDialog(): void {
    this.dialog(`<h3>匯出地圖</h3><p class="dim">存成 <code>maps/${esc(this.src.id)}.json</code>；AI 可以直接改這個檔，再用 <code>npm run map:validate</code> 檢查。</p>
      <textarea id="meOut" readonly></textarea>
      <p><button data-me="copyOut">複製</button> <button data-me="saveOut">存成檔案</button> <button data-me="dlgClose">關閉</button></p>`);
    (this.root.querySelector('#meOut') as HTMLTextAreaElement).value = formatMap(this.src);
  }
  private importDialog(): void {
    this.dialog(`<h3>匯入地圖</h3><p class="dim">貼上地圖 JSON，或選擇檔案。</p>
      <textarea id="meIn" placeholder='{ "format": "proxy-war-map", ... }'></textarea>
      <p><input type="file" id="meFile" accept=".json,application/json"></p>
      <p><button data-me="doImport">匯入</button> <button data-me="dlgClose">取消</button></p>`);
    (this.root.querySelector('#meFile') as HTMLInputElement).onchange = async (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) (this.root.querySelector('#meIn') as HTMLTextAreaElement).value = await f.text();
    };
  }
  private doImport(): void {
    const text = (this.root.querySelector('#meIn') as HTMLTextAreaElement).value;
    let src: unknown;
    try { src = JSON.parse(text); } catch (e) { this.toast(`不是有效的 JSON：${(e as Error).message}`); return; }
    const s = src as MapSource;
    if (!s || s.format !== 'proxy-war-map' || !Array.isArray(s.terrain) || typeof s.width !== 'number') { this.toast('不是 proxy-war 地圖檔'); return; }
    if (s.terrain.length !== s.height || s.terrain.some((r) => typeof r !== 'string' || r.length !== s.width)) { this.toast('地形列數或長度和寬高不符'); return; }
    if (!Array.isArray(s.starts) || s.starts.length !== 2 || !Array.isArray(s.points)) { this.toast('缺少主堡或據點'); return; }
    this.load(s, true);
    this.fit();
    this.dialog(null);
    this.toast(this.errors.length ? `已匯入，有 ${this.errors.length} 個問題` : '已匯入');
  }
  private newDialog(): void {
    this.dialog(`<h3>新地圖</h3>
      <p><label>寬 <input id="meW" type="number" min="15" max="255" value="${this.W}"></label>
      <label>高 <input id="meH" type="number" min="15" max="255" value="${this.H}"></label></p>
      <p><label><input type="radio" name="meStart" value="seed" checked> 從種子產生 <input id="meSeed" type="number" value="1"></label><br>
      <label><input type="radio" name="meStart" value="blank"> 空白地圖</label><br>
      <label><input type="radio" name="meStart" value="example"> 範例地圖 <select id="meEx">${EXAMPLES.map((m, i) => `<option value="${i}">${esc(m.name)}</option>`).join('')}</select></label></p>
      <p class="dim">寬高只用在種子與空白地圖；對稱地圖需要奇數寬高。目前的地圖可以用「復原」找回來。</p>
      <p><button data-me="doNew">建立</button> <button data-me="dlgClose">取消</button></p>`);
  }
  private doNew(): void {
    const w = Number((this.root.querySelector('#meW') as HTMLInputElement).value), h = Number((this.root.querySelector('#meH') as HTMLInputElement).value);
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 15 || h < 15 || w > 255 || h > 255) { this.toast('寬高要是 15～255 的整數'); return; }
    const kind = (this.root.querySelector('input[name=meStart]:checked') as HTMLInputElement).value;
    const seed = Number((this.root.querySelector('#meSeed') as HTMLInputElement).value) | 0;
    const ex = EXAMPLES[Number((this.root.querySelector('#meEx') as HTMLSelectElement).value)]!;
    this.load(kind === 'example' ? ex : kind === 'seed' ? this.fromSeed(seed, w, h) : this.blank(w, h), true);
    this.fit();
    this.dialog(null);
  }

  // ---------- side panel ----------
  private renderSide(): void {
    (this.root.querySelector('#meName') as HTMLInputElement).value = this.src.name;
    (this.root.querySelector('#meId') as HTMLInputElement).value = this.src.id;
    const rocks = this.src.terrain.reduce((n, r) => n + (r.match(/#/g)?.length ?? 0), 0);
    (this.root.querySelector('#meStatus') as HTMLElement).innerHTML = `
      <div class="${this.errors.length ? 'me-bad' : 'me-ok'}">${this.errors.length ? `${this.errors.length} 個問題` : '驗證通過，可以試玩'}</div>
      <div class="dim">${this.W}×${this.H}・據點 ${this.src.points.length}・岩石 ${Math.round((rocks / (this.W * this.H)) * 100)}%・${this.src.symmetry === 'point' ? '點對稱' : '不對稱'}</div>`;
    const asym = this.errors.some((e) => e.message.startsWith('not symmetric') || e.message.startsWith('must mirror') || e.message.startsWith('no mirror'));
    (this.root.querySelector('#meErrors') as HTMLElement).innerHTML =
      (asym ? `<p><button data-me="mirrorLeft" title="右半邊改成左半邊的鏡像">用左半邊鏡像整張地圖</button></p>` : '') +
      this.errors.map((e) => `<div class="me-err">${e.at ? `<button data-me="goto" data-x="${e.at.x}" data-y="${e.at.y}" title="移到這裡">看</button> ` : ''}<b>${esc(e.path || '地圖')}</b> ${esc(explain(e.message))}</div>`).join('');
  }

  // ---------- drawing ----------
  private resize(): void {
    const r = this.canvas.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(r.width * d); this.canvas.height = Math.round(r.height * d);
    this.cam.viewW = r.width; this.cam.viewH = r.height;
  }
  private fit(): void {
    this.resize();
    this.cam.zoom = Math.max(4, Math.min(48, Math.min(this.cam.viewW / (this.W + 4), this.cam.viewH / (this.H + 4))));
    this.cam.centerOn(this.W / 2, this.H / 2);
  }
  private draw(): void {
    const g = this.canvas.getContext('2d')!, d = window.devicePixelRatio || 1, cam = this.cam, z = cam.zoom;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.fillStyle = C.bg; g.fillRect(0, 0, cam.viewW, cam.viewH);
    if (this.dirtyTerrain) {
      const t = this.terrainImg; t.width = this.W; t.height = this.H;
      const tg = t.getContext('2d')!, img = tg.createImageData(this.W, this.H);
      const gr = [203, 187, 145], rk = [125, 116, 99];
      for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) {
        const c = this.src.terrain[y]![x] === '#' ? rk : gr, k = (y * this.W + x) * 4;
        img.data[k] = c[0]!; img.data[k + 1] = c[1]!; img.data[k + 2] = c[2]!; img.data[k + 3] = 255;
      }
      tg.putImageData(img, 0, 0);
      this.dirtyTerrain = false;
    }
    const o = cam.toScreen(0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.terrainImg, o.x, o.y, this.W * z, this.H * z);
    if (z >= 10) {
      g.strokeStyle = 'rgba(0,0,0,0.08)'; g.lineWidth = 1; g.beginPath();
      for (let x = 0; x <= this.W; x++) { g.moveTo(o.x + x * z, o.y); g.lineTo(o.x + x * z, o.y + this.H * z); }
      for (let y = 0; y <= this.H; y++) { g.moveTo(o.x, o.y + y * z); g.lineTo(o.x + this.W * z, o.y + y * z); }
      g.stroke();
    }
    // center (symmetry pivot)
    if (this.src.symmetry === 'point') {
      const c = cam.toScreen(this.W / 2, this.H / 2);
      g.strokeStyle = C.center; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(c.x - 8, c.y); g.lineTo(c.x + 8, c.y); g.moveTo(c.x, c.y - 8); g.lineTo(c.x, c.y + 8); g.stroke();
    }
    const content = this.content(), R = content.capture.radius, Z = content.zoneRadius;
    this.src.points.forEach((p, i) => {
      const s = cam.toScreen(p.x, p.y);
      g.setLineDash([5, 5]); g.strokeStyle = C.zone; g.lineWidth = 1;
      g.beginPath(); g.arc(s.x, s.y, Z * z, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      g.strokeStyle = i === this.selPoint ? '#8dff7a' : '#ffffff'; g.lineWidth = i === this.selPoint ? 3 : 2;
      g.beginPath(); g.arc(s.x, s.y, R * z, 0, Math.PI * 2); g.stroke();
      g.fillStyle = g.strokeStyle; const q = Math.max(4, z * 0.4);
      g.beginPath(); g.moveTo(s.x, s.y - q); g.lineTo(s.x + q, s.y); g.lineTo(s.x, s.y + q); g.lineTo(s.x - q, s.y); g.fill();
    });
    const hq = content.buildings[content.hq]!;
    this.src.starts.forEach((st, i) => {
      const s = cam.toScreen(st.x, st.y);
      g.fillStyle = PLAYER_COLORS[i]!; g.globalAlpha = 0.85;
      g.fillRect(s.x, s.y, hq.w * z, hq.h * z); g.globalAlpha = 1;
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(s.x, s.y, hq.w * z, hq.h * z);
      g.fillStyle = '#fff'; g.font = `bold ${Math.max(10, z * 0.9)}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(i + 1), s.x + (hq.w * z) / 2, s.y + (hq.h * z) / 2);
    });
    for (const e of this.errors) if (e.at) {
      const s = cam.toScreen(e.at.x + (Number.isInteger(e.at.x) ? 0.5 : 0), e.at.y + (Number.isInteger(e.at.y) ? 0.5 : 0));
      g.strokeStyle = C.err; g.lineWidth = 2.5;
      g.beginPath(); g.arc(s.x, s.y, Math.max(8, z * 0.9), 0, Math.PI * 2); g.stroke();
    }
    // brush preview
    if (this.hover && (this.tool === 'rock' || this.tool === 'ground')) {
      const r = this.brush, cx = Math.floor(this.hover.x), cy = Math.floor(this.hover.y);
      g.fillStyle = this.tool === 'rock' ? 'rgba(60,50,40,0.35)' : 'rgba(255,255,255,0.3)';
      const mark = (bx: number, by: number) => { for (let y = by - r; y <= by + r; y++) for (let x = bx - r; x <= bx + r; x++) if ((x - bx) ** 2 + (y - by) ** 2 <= r * r + r) { const s = cam.toScreen(x, y); g.fillRect(s.x, s.y, z, z); } };
      mark(cx, cy);
      if (this.sym()) mark(this.W - 1 - cx, this.H - 1 - cy);
    }
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Validation messages are English (shared with the CLI and AI); show a Chinese gloss for the common ones. */
function explain(m: string): string {
  const table: [RegExp, string][] = [
    [/^not symmetric/, '不對稱：這格和它的鏡像格不同'],
    [/^must mirror starts\[0\]/, '主堡 2 要是主堡 1 的鏡像位置'],
    [/^no mirror point/, '這個據點沒有對應的鏡像據點'],
    [/^rock or map edge inside the capture circle/, '據點圈內有岩石或超出地圖'],
    [/^capture circle overlaps an HQ/, '據點圈和主堡重疊'],
    [/^cannot be reached/, '這個據點從主堡走不到'],
    [/^no ground path between the two HQs/, '兩個主堡之間沒有通路'],
    [/^rock under the HQ/, '主堡底下有岩石'],
    [/does not fit on the map/, '主堡超出地圖'],
    [/^HQ is walled in/, '主堡被岩石圍死'],
    [/^point symmetry needs odd/, '點對稱需要奇數寬高'],
    [/^must sit on a tile center/, '據點要在格子中心'],
    [/^1–32 capture points/, '據點數量要 1～32 個'],
    [/^lowercase letters/, 'id 只能用小寫英文、數字、_ 和 -'],
  ];
  const hit = table.find(([re]) => re.test(m));
  return hit ? `${hit[1]}（${m}）` : m;
}
