// Content data editor: forms generated from content/content.schema.json, a
// running comparison with the default pack, live validation, whole-pack JSON
// for pasting (people and AI), import/export, play, and an "impact test" that
// plays bot matches with the default and the edited content side by side.
import schemaJson from '../../content/content.schema.json';
import { compileContent, DEFAULT_SOURCE, validateContent, type Content, type ContentError, type ContentSource } from '../content';
import type { GameMap } from '../sim/types';
import type { MapSource } from '../maps/format';
import {
  changedPaths, child, clone, countUnder, deref, duplicateEntry, fromText, getAt, ID_RE, pathKey, references, removeEntry,
  sectionOf, sections, setAt, toText, type Path, type Schema, type Section, type SectionGroup,
} from './content-model';
import { runImpact, type ImpactRun } from './impact-runner';
import type { MatchupSummary } from '../bots/impact';

const ROOT = schemaJson as unknown as Schema;
const STORE = 'pw-content-draft';
type Obj = Record<string, unknown>;

export class ContentEditor {
  private root: HTMLElement;
  private src!: Obj;
  private undo: string[] = [];
  private redo: string[] = [];
  private sel = 'pack';
  private groups: SectionGroup[] = [];
  private errors: ContentError[] = [];
  private changed = new Set<string>();
  private impact: ImpactRun | null = null;

  constructor(
    private current: () => Content,
    private currentMap: () => GameMap | undefined,
    private onPlay: (content: Content) => void,
    private onClose: () => void,
    private toast: (msg: string) => void,
  ) {
    this.root = document.createElement('div');
    this.root.id = 'contenteditor';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="me-top">
        <b>內容編輯器</b>
        <span id="ceTitle" class="dim"></span>
        <span class="grow"></span>
        <button data-ce="undo" title="Ctrl+Z">復原</button>
        <button data-ce="redo" title="Ctrl+Y">重做</button>
        <button data-ce="json" title="整份內容的 JSON：可以直接改，或貼上別人（或 AI）給的內容">JSON…</button>
        <button data-ce="import">匯入…</button>
        <button data-ce="export">匯出…</button>
        <button data-ce="reset" title="丟掉所有改動，回到預設內容">回到預設</button>
        <button data-ce="impact" title="讓腳本 bot 用預設內容和目前內容各打幾場，比較勝率、時長與產量">影響測試…</button>
        <button data-ce="play" class="me-play">試玩這份內容</button>
        <button data-ce="close">返回遊戲</button>
      </div>
      <div class="me-body">
        <div class="ce-list" id="ceList"></div>
        <div class="ce-form" id="ceForm"></div>
        <div class="me-side" id="ceSide"></div>
      </div>
      <div class="me-dialog" id="ceDialog" hidden><div class="card"></div></div>`;
    document.body.appendChild(this.root);
    this.bind();
  }

  // ---------- open / load ----------
  open(): void {
    const cur = this.current().source as unknown as Obj;
    let src: Obj = cur;
    if (this.current().hash === compileContent(DEFAULT_SOURCE).hash) {
      try { const t = localStorage.getItem(STORE); if (t) src = JSON.parse(t) as Obj; } catch { /* no storage */ }
    }
    this.load(src, false);
    this.root.hidden = false;
  }
  close(): void {
    this.impact?.cancel();
    this.impact = null;
    this.root.hidden = true;
    this.onClose();
  }
  get isOpen(): boolean { return !this.root.hidden; }

  private load(src: Obj, keepHistory: boolean): void {
    if (keepHistory) this.snapshot();
    else { this.undo = []; this.redo = []; }
    this.src = clone(src);
    this.refresh();
  }
  private snapshot(): void {
    this.undo.push(JSON.stringify(this.src));
    if (this.undo.length > 200) this.undo.shift();
    this.redo = [];
  }
  private edit(fn: (s: Obj) => void): void {
    this.snapshot();
    fn(this.src);
    this.refresh();
  }
  private doUndo(): void {
    const s = this.undo.pop();
    if (!s) return;
    this.redo.push(JSON.stringify(this.src));
    this.src = JSON.parse(s) as Obj;
    this.refresh();
  }
  private doRedo(): void {
    const s = this.redo.pop();
    if (!s) return;
    this.undo.push(JSON.stringify(this.src));
    this.src = JSON.parse(s) as Obj;
    this.refresh();
  }

  /** Recompute validation, changes and the list; redraw. */
  private refresh(): void {
    // Validation writes list indices as [n]; the editor's paths use .n
    this.errors = validateContent(this.src).map((e) => ({ ...e, path: e.path.replace(/\[(\d+)\]/g, '.$1') }));
    this.changed = changedPaths(this.src, DEFAULT_SOURCE);
    this.groups = sections(ROOT, this.src);
    if (!this.findSection(this.sel)) this.sel = 'pack';
    try { localStorage.setItem(STORE, JSON.stringify(this.src)); } catch { /* no storage */ }
    this.renderAll();
  }
  private findSection(key: string): Section | undefined {
    for (const g of this.groups) for (const s of g.sections) if (s.key === key) return s;
    return undefined;
  }

  // ---------- rendering ----------
  private renderAll(): void {
    const name = typeof this.src.name === 'string' ? this.src.name : '';
    (this.root.querySelector('#ceTitle') as HTMLElement).textContent = `${name}（${String(this.src.id ?? '')}）`;
    (this.root.querySelector('[data-ce=undo]') as HTMLButtonElement).disabled = !this.undo.length;
    (this.root.querySelector('[data-ce=redo]') as HTMLButtonElement).disabled = !this.redo.length;
    this.renderList();
    this.renderForm();
    this.renderSide();
  }

  private badgeCounts(): { err: Map<string, number>; chg: Map<string, number> } {
    const err = new Map<string, number>();
    const chg = new Map<string, number>();
    for (const e of this.errors) {
      const k = sectionOf(this.groups, e.path) ?? 'pack';
      err.set(k, (err.get(k) ?? 0) + 1);
    }
    for (const p of this.changed) {
      const k = sectionOf(this.groups, p);
      if (k) chg.set(k, (chg.get(k) ?? 0) + 1);
    }
    return { err, chg };
  }

  private renderList(): void {
    const { err, chg } = this.badgeCounts();
    const item = (s: Section) => {
      const e = err.get(s.key) ?? 0, c = chg.get(s.key) ?? 0;
      const isNew = s.collection && !Object.hasOwn((DEFAULT_SOURCE as unknown as Obj)[s.collection] as Obj, String(s.path[1]));
      return `<button data-sec="${esc(s.key)}" class="${s.key === this.sel ? 'on' : ''}">${esc(s.title)}${isNew ? ' <span class="ce-new">新</span>' : ''}${c ? ` <span class="ce-chg" title="和預設不同的欄位數">${c}</span>` : ''}${e ? ` <span class="ce-bad" title="錯誤數">${e}</span>` : ''}</button>`;
    };
    (this.root.querySelector('#ceList') as HTMLElement).innerHTML = this.groups
      .map((g) => `<div class="ce-group">${esc(g.title)}</div>${g.sections.map(item).join('')}`)
      .join('');
  }

  private renderForm(): void {
    const sec = this.findSection(this.sel)!;
    const form = this.root.querySelector('#ceForm') as HTMLElement;
    const scroll = form.scrollTop;
    const errs = this.errors.filter((e) => (sectionOf(this.groups, e.path) ?? 'pack') === sec.key);
    let head = `<h3>${esc(sec.title)}</h3>`;
    if (sec.collection) {
      const id = String(sec.path[1]);
      const refs = references(this.src, sec.collection, id);
      head += `<div class="ce-entry">
        <span class="dim">id <code>${esc(id)}</code>${refs.length ? `・被 ${refs.length} 處引用` : ''}</span>
        <span class="grow"></span>
        <input id="ceNewId" placeholder="新 id，例如 ${esc(id)}_2" size="16"> <button data-ce="dup">複製成新的</button>
        <button data-ce="del" title="${esc(refs.length ? `引用它的地方：${refs.join('、')}` : '')}">刪除</button>
      </div>`;
      const desc = deref(ROOT.properties?.[sec.collection], ROOT)?.description;
      if (desc) head += `<p class="dim">${esc(desc)}</p>`;
    }
    const s = deref(ROOT, ROOT)!;
    let body = '';
    if (sec.fields) body = sec.fields.map((k) => this.field([k], child(s, k, ROOT), (ROOT.required ?? []).includes(k))).join('');
    else {
      const node = sec.path.reduce<Schema | undefined>((n, k) => child(n, k, ROOT), s);
      const parent = sec.path.length === 1 ? s : undefined;
      body = this.objectBody(sec.path, node, parent ? (parent.required ?? []).includes(String(sec.path[0])) : true);
    }
    // Errors without their own row in this form are listed at the top.
    const rows = [...body.matchAll(/data-p="([^"]*)"/g)].map((m) => m[1]!);
    const blocks = new Set([...body.matchAll(/data-fp="([^"]*)"/g)].map((m) => m[1]!));
    const loose = errs.filter((e) => !blocks.has(e.path) && !rows.some((p) => e.path === p || e.path.startsWith(p + '.')));
    form.innerHTML = head + (loose.length ? `<div class="ce-errbox">${loose.map((e) => `<div>✕ <code>${esc(e.path || '(整份)')}</code> ${esc(explain(e.message))}</div>`).join('')}</div>` : '') + body;
    form.scrollTop = scroll;
  }

  /** The fields of an object node (properties, then free keys). */
  private objectBody(path: Path, s: Schema | undefined, required: boolean): string {
    if (!s) return '';
    const v = getAt(this.src, path);
    if (v === undefined && !required) return `<div class="ce-absent">這一項目前沒有設定。<button data-ce="addobj" data-path="${attr(path)}">加上</button></div>`;
    let out = '';
    if (s.properties)
      for (const [k] of Object.entries(s.properties)) out += this.field([...path, k], child(s, k, ROOT), (s.required ?? []).includes(k));
    const free = s.patternProperties ? 'pattern' : typeof s.additionalProperties === 'object' ? 'additional' : null;
    if (free) out += this.freeKeys(path, s, v as Obj | undefined, free);
    if (!required && path.length > 0) out += `<p><button data-ce="rmobj" data-path="${attr(path)}">移除這一項</button></p>`;
    return out;
  }

  /** Objects whose keys are data: skill numbers (additionalProperties) and level → talents (patternProperties). */
  private freeKeys(path: Path, s: Schema, v: Obj | undefined, kind: 'pattern' | 'additional'): string {
    const keys = Object.keys(v ?? {}).filter((k) => !s.properties || !Object.hasOwn(s.properties, k));
    const rows = keys.map((k) => this.field([...path, k], child(s, k, ROOT), true, `<button data-ce="rmkey" data-path="${attr([...path, k])}" title="移除">✕</button>`)).join('');
    const ph = kind === 'pattern' ? '等級，例如 8' : '數值名稱，例如 radius';
    return `${rows}<div class="ce-addkey"><input data-addkey="${attr(path)}" placeholder="${ph}" size="16"> <button data-ce="addkey" data-path="${attr(path)}">加上</button></div>`;
  }

  /** One field row (or a nested block for objects and lists of objects). */
  private field(path: Path, s: Schema | undefined, required: boolean, extra = ''): string {
    const key = String(path[path.length - 1]);
    const v = getAt(this.src, path);
    const def = getAt(DEFAULT_SOURCE, path);
    const levelKey = /^[0-9]+$/.test(key);
    const label = levelKey ? `<label class="ce-label">等級 <code>${esc(key)}</code></label>` : `<label class="ce-label">${esc(s?.description?.split(/[；;]/)[0] ?? '')} <code>${esc(key)}</code>${required ? '' : '<span class="dim">（可省略）</span>'}</label>`;
    // A list typed into one box (ids, levels) owns the errors of its items too.
    const scalarList = s?.type === 'array' && deref(s.items, ROOT)?.type !== 'object';
    const errs = this.errors.filter((e) => e.path === pathKey(path) || (scalarList && e.path.startsWith(pathKey(path) + '.')));
    const errHtml = errs.map((e) => `<div class="ce-err">✕ ${esc(explain(e.message))}</div>`).join('');
    if (s?.type === 'object') {
      const note = s.description && s.description.split(/[；;]/).length > 1 ? `<p class="dim">${esc(s.description)}</p>` : '';
      return `<fieldset class="ce-obj${errs.length ? ' bad' : ''}" data-fp="${esc(pathKey(path))}"><legend>${esc(s.description?.split(/[：:；;]/)[0] ?? key)} <code>${esc(key)}</code>${extra}</legend>${note}${errHtml}${this.objectBody(path, s, required)}</fieldset>`;
    }
    if (s?.type === 'array' && deref(s.items, ROOT)?.type === 'object') {
      const item = deref(s.items, ROOT)!;
      const list = Array.isArray(v) ? v : [];
      const rows = list.map((_, i) => `<div class="ce-item" data-fp="${esc(pathKey([...path, i]))}"><div class="ce-item-head">#${i + 1} <button data-ce="rmkey" data-path="${attr([...path, i])}">✕</button></div>${this.objectBody([...path, i], item, true)}</div>`).join('');
      return `<fieldset class="ce-obj${errs.length ? ' bad' : ''}" data-fp="${esc(pathKey(path))}"><legend>${esc(s.description ?? key)} <code>${esc(key)}</code></legend>${errHtml}${rows}<button data-ce="additem" data-path="${attr(path)}">加一條</button></fieldset>`;
    }
    const isChanged = this.changed.has(pathKey(path));
    let input: string;
    const p = attr(path);
    if (s?.enum) input = `<select data-path="${p}">${v === undefined ? '<option value=""></option>' : ''}${s.enum.map((o) => `<option ${o === v ? 'selected' : ''}>${esc(String(o))}</option>`).join('')}</select>`;
    else if (s?.type === 'boolean') input = `<input type="checkbox" data-path="${p}" data-bool="${required ? 'keep' : 'drop'}" ${v === true ? 'checked' : ''}>`;
    else if (s?.type === 'number' || s?.type === 'integer') {
      const lim = [s.minimum !== undefined ? `最小 ${s.minimum}` : '', s.maximum !== undefined ? `最大 ${s.maximum}` : ''].filter(Boolean).join('，');
      input = `<input type="text" inputmode="decimal" data-path="${p}" value="${esc(toText(v))}" size="9" ${lim ? `title="${lim}"` : ''} placeholder="${required ? '' : esc(hint(s.description))}">${lim ? `<span class="dim ce-lim">${lim}</span>` : ''}`;
    } else {
      const wide = s?.type === 'array' || (typeof v === 'string' && v.length > 20) || key === 'text' || key === 'notes';
      input = `<input type="text" data-path="${p}" value="${esc(toText(v))}" size="${wide ? 50 : 20}" ${s?.type === 'array' ? 'placeholder="用逗號分隔"' : ''}>`;
    }
    const defHtml = isChanged ? `<span class="ce-def">預設 ${def === undefined ? '（無）' : esc(toText(def) || '""')} <button data-ce="revert" data-path="${p}" title="改回預設值">↺</button></span>` : '';
    return `<div class="ce-row${isChanged ? ' changed' : ''}${errs.length ? ' bad' : ''}" data-p="${esc(pathKey(path))}">${label}<div class="ce-in">${input}${extra}${defHtml}</div>${errHtml}</div>`;
  }

  private renderSide(): void {
    const side = this.root.querySelector('#ceSide') as HTMLElement;
    const ok = !this.errors.length;
    const ids = this.groups.filter((g) => g.collection).map((g) => `<div><b>${esc(g.title)}</b> ${g.sections.map((s) => `<code>${esc(String(s.path[1]))}</code>`).join(' ')}</div>`).join('');
    const changes = [...this.changed].sort();
    side.innerHTML = `
      <div class="${ok ? 'me-ok' : 'me-bad'}">${ok ? '✓ 內容有效，可以試玩' : `✕ ${this.errors.length} 個問題`}</div>
      ${this.errors.slice(0, 60).map((e) => {
        const k = sectionOf(this.groups, e.path) ?? 'pack';
        return `<div class="me-err"><button data-sec="${esc(k)}">看</button> <code>${esc(e.path || '(整份)')}</code> ${esc(explain(e.message))}</div>`;
      }).join('')}
      <h4>和預設不同（${changes.length} 處）</h4>
      <div class="ce-changes">${changes.slice(0, 80).map((p) => {
        const k = sectionOf(this.groups, p) ?? 'pack';
        const a = getAt(DEFAULT_SOURCE, p.split('.')), b = getAt(this.src, p.split('.'));
        return `<div><a data-sec="${esc(k)}"><code>${esc(p)}</code></a> ${esc(short(a))} → ${esc(short(b))}</div>`;
      }).join('') || '<span class="dim">沒有改動</span>'}</div>
      <h4>可用的 id</h4><div class="ce-ids">${ids}</div>
      <p class="dim">腳本 bot 只認得預設內容的單位與建築 id：新增的單位人和 LLM 會用，bot 不會；刪掉 bot 需要的 id，影響測試會告訴你。</p>`;
  }

  // ---------- events ----------
  private bind(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      e.stopPropagation(); // nothing typed here reaches the game's hotkeys
      const k = e.key.toLowerCase();
      if (k === 'escape') { if (!this.dialogEl.hidden) this.dialog(null); return; }
      const t = (e.target as HTMLElement).tagName;
      if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? this.doRedo() : this.doUndo(); }
      if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); this.doRedo(); }
    }, true);
    this.root.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const sec = t.closest('[data-sec]') as HTMLElement | null;
      if (sec) { this.sel = sec.dataset.sec!; this.renderAll(); (this.root.querySelector('#ceForm') as HTMLElement).scrollTop = 0; return; }
      const b = t.closest('button') as HTMLButtonElement | null;
      if (!b) return;
      const a = b.dataset.ce;
      const path = b.dataset.path ? dec(b.dataset.path) : [];
      if (a === 'close') this.close();
      else if (a === 'undo') this.doUndo();
      else if (a === 'redo') this.doRedo();
      else if (a === 'revert') {
        const d = getAt(DEFAULT_SOURCE, path);
        this.edit((s) => setAt(s, path, d === undefined ? undefined : clone(d)));
      } else if (a === 'addobj') this.edit((s) => setAt(s, path, this.blank(path)));
      else if (a === 'rmobj' || a === 'rmkey') this.edit((s) => setAt(s, path, undefined));
      else if (a === 'additem') this.edit((s) => {
        const list = (getAt(s, path) as unknown[] | undefined) ?? [];
        setAt(s, path, [...list, this.blank([...path, list.length])]);
      });
      else if (a === 'addkey') this.addKey(path);
      else if (a === 'dup') this.duplicate();
      else if (a === 'del') this.remove();
      else if (a === 'reset') this.load(DEFAULT_SOURCE as unknown as Obj, true);
      else if (a === 'json') this.jsonDialog();
      else if (a === 'import') this.importDialog();
      else if (a === 'export') this.exportDialog();
      else if (a === 'impact') this.impactDialog();
      else if (a === 'play') this.play();
      else if (a === 'applyJson') this.applyJson();
      else if (a === 'copyOut') { const ta = this.dialogEl.querySelector('textarea') as HTMLTextAreaElement; ta.select(); void navigator.clipboard?.writeText(ta.value).then(() => this.toast('已複製'), () => this.toast('請手動複製（Ctrl+C）')); }
      else if (a === 'download') this.download();
      else if (a === 'runImpact') this.startImpact();
      else if (a === 'stopImpact') { this.impact?.cancel(); this.impact = null; this.dialog(null); }
      else if (a === 'closeDialog') this.dialog(null);
    });
    this.root.addEventListener('change', (e) => {
      const el = e.target as HTMLInputElement | HTMLSelectElement;
      if (el.id === 'ceFile') return this.readFile(el as HTMLInputElement);
      if (!el.dataset.path) return;
      const path = dec(el.dataset.path);
      let v: unknown;
      if (el instanceof HTMLInputElement && el.type === 'checkbox') v = el.checked ? true : el.dataset.bool === 'keep' ? false : undefined;
      else v = fromText(el.value, this.schemaFor(path), ROOT);
      if (JSON.stringify(v) === JSON.stringify(getAt(this.src, path))) return;
      this.edit((s) => setAt(s, path, v));
    });
    this.root.addEventListener('keydown', (e) => {
      const el = e.target as HTMLInputElement;
      if (e.key === 'Enter' && el.dataset.addkey) this.addKey(dec(el.dataset.addkey));
      if (e.key === 'Enter' && el.id === 'ceNewId') this.duplicate();
    });
  }

  private schemaFor(path: Path): Schema | undefined {
    return path.reduce<Schema | undefined>((n, k) => child(n, k, ROOT), deref(ROOT, ROOT));
  }

  /** A starting value for a new object or list item: required numbers 0, strings empty, lists empty. */
  private blank(path: Path): unknown {
    const s = this.schemaFor(path);
    if (!s) return 0;
    if (s.type === 'object') {
      const o: Obj = {};
      for (const k of s.required ?? []) o[k] = this.blank([...path, k]);
      return o;
    }
    if (s.type === 'array') return [];
    if (s.type === 'string') return s.enum?.[0] ?? '';
    if (s.type === 'boolean') return false;
    return s.minimum !== undefined && s.minimum > 0 ? s.minimum : 0;
  }

  private addKey(path: Path): void {
    const inp = this.root.querySelector(`[data-addkey="${CSS.escape(enc(path))}"]`) as HTMLInputElement | null;
    const k = inp?.value.trim() ?? '';
    if (!k) return this.toast('先填名稱');
    if (getAt(this.src, [...path, k]) !== undefined) return this.toast(`${k} 已經有了`);
    const s = this.schemaFor(path);
    if (s?.patternProperties && !Object.keys(s.patternProperties).some((re) => new RegExp(re).test(k))) return this.toast('這裡的名稱要是數字（等級）');
    this.edit((src) => setAt(src, [...path, k], this.blank([...path, k])));
  }

  private duplicate(): void {
    const sec = this.findSection(this.sel);
    if (!sec?.collection) return;
    const newId = (this.root.querySelector('#ceNewId') as HTMLInputElement).value.trim();
    const probe = clone(this.src);
    const err = duplicateEntry(probe, sec.collection, String(sec.path[1]), newId);
    if (err) return this.toast(err);
    this.edit((s) => { duplicateEntry(s, sec.collection!, String(sec.path[1]), newId); });
    this.sel = `${sec.collection}.${newId}`;
    this.renderAll();
    this.toast(sec.collection === 'units' ? `已複製成 ${newId}。要能生產，記得加進某棟建築的「可生產的單位」` : `已複製成 ${newId}`);
  }

  private remove(): void {
    const sec = this.findSection(this.sel);
    if (!sec?.collection) return;
    const id = String(sec.path[1]);
    const refs = references(this.src, sec.collection, id);
    this.edit((s) => removeEntry(s, sec.collection!, id));
    this.toast(refs.length ? `已刪除 ${id}；還有 ${refs.length} 處引用它，見右側的問題（可以按「復原」）` : `已刪除 ${id}`);
  }

  private play(): void {
    if (this.errors.length) return this.toast(`還有 ${this.errors.length} 個問題，先修好才能試玩`);
    let c: Content;
    try { c = compileContent(this.src as unknown as ContentSource); } catch (e) { return this.toast((e as Error).message); }
    this.root.hidden = true;
    this.onPlay(c);
  }

  // ---------- dialogs ----------
  private get dialogEl(): HTMLElement { return this.root.querySelector('#ceDialog') as HTMLElement; }
  private dialog(html: string | null): void {
    const d = this.dialogEl;
    if (html === null) { d.hidden = true; return; }
    (d.querySelector('.card') as HTMLElement).innerHTML = html;
    d.hidden = false;
  }
  private jsonDialog(): void {
    this.dialog(`<h3>整份內容（JSON）</h3>
      <p class="dim">可以直接改，或貼上別人、或 AI 給的內容包；按套用後會檢查，有問題會列在右側。格式見 docs/content.md，欄位說明在 content/content.schema.json。</p>
      <textarea id="ceJson" spellcheck="false">${esc(JSON.stringify(this.src, null, 2))}</textarea>
      <p><button data-ce="applyJson">套用</button> <button data-ce="closeDialog">取消</button></p>`);
  }
  private importDialog(): void {
    this.dialog(`<h3>匯入內容包</h3>
      <p><input type="file" id="ceFile" accept=".json,application/json"></p>
      <p class="dim">或貼上 JSON：</p>
      <textarea id="ceJson" spellcheck="false" placeholder="{ &quot;id&quot;: …, &quot;units&quot;: … }"></textarea>
      <p><button data-ce="applyJson">匯入</button> <button data-ce="closeDialog">取消</button></p>`);
  }
  private applyJson(): void {
    const t = (this.dialogEl.querySelector('#ceJson') as HTMLTextAreaElement).value;
    let v: unknown;
    try { v = JSON.parse(t); } catch (e) { return this.toast(`不是有效的 JSON：${(e as Error).message}`); }
    if (!v || typeof v !== 'object' || Array.isArray(v)) return this.toast('內容包要是一個 JSON 物件 {…}');
    this.dialog(null);
    this.load(v as Obj, true);
    this.toast(this.errors.length ? `已載入，有 ${this.errors.length} 個問題` : '已載入');
  }
  private readFile(inp: HTMLInputElement): void {
    const f = inp.files?.[0];
    if (!f) return;
    void f.text().then((t) => { (this.dialogEl.querySelector('#ceJson') as HTMLTextAreaElement).value = t; this.applyJson(); });
  }
  private exportDialog(): void {
    const out = { $schema: './content.schema.json', ...this.src };
    this.dialog(`<h3>匯出內容包</h3>
      <p class="dim">存成 <code>content/${esc(String(this.src.id ?? 'my-pack'))}.json</code>，伺服器用 <code>npm run server -- --content content/${esc(String(this.src.id ?? 'my-pack'))}.json</code> 開；檢查用 <code>npm run content:validate -- 檔案</code>。也可以直接交給 AI 修改。</p>
      ${this.errors.length ? `<p class="me-bad">注意：還有 ${this.errors.length} 個問題</p>` : ''}
      <textarea readonly spellcheck="false">${esc(JSON.stringify(out, null, 2))}</textarea>
      <p><button data-ce="copyOut">複製</button> <button data-ce="download">下載檔案</button> <button data-ce="closeDialog">關閉</button></p>`);
  }
  private download(): void {
    const out = JSON.stringify({ $schema: './content.schema.json', ...this.src }, null, 2) + '\n';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out], { type: 'application/json' }));
    a.download = `${String(this.src.id ?? 'content')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- impact test ----------
  private impactDialog(): void {
    if (this.errors.length) return this.toast(`還有 ${this.errors.length} 個問題，先修好才能測試`);
    const map = this.currentMap();
    const mapLabel = map?.file ? `目前的地圖「${esc(map.file.name)}」` : '每個種子各自產生的地圖';
    this.dialog(`<h3>影響測試</h3>
      <p class="dim">腳本 bot（均衡、速攻，兩種座位順序）用<b>預設內容</b>和<b>目前內容</b>各打一組，種子相同，比較勝負、時長與產量。地圖：${mapLabel}。</p>
      <p>每種對戰 <select id="ceSeeds"><option>3</option><option selected>5</option><option>10</option><option>20</option></select> 場（共 4 種對戰 × 2 組）</p>
      <p><button data-ce="runImpact">開始</button> <button data-ce="closeDialog">取消</button></p>
      <p class="dim">bot 很簡單，只認得預設的 id；這是方向參考，不是平衡結論。</p>`);
  }
  private startImpact(): void {
    const seeds = Number((this.dialogEl.querySelector('#ceSeeds') as HTMLSelectElement).value) || 5;
    const map = this.currentMap();
    const mapSource = map?.file?.source as MapSource | undefined;
    const started = performance.now();
    this.dialog(`<h3>影響測試</h3><div id="ceProg"></div><p><button data-ce="stopImpact">停止</button></p>`);
    const prog = this.dialogEl.querySelector('#ceProg') as HTMLElement;
    this.impact?.cancel();
    this.impact = runImpact({ edited: clone(this.src), seeds, mapSource }, (p) => {
      const sec = Math.round((performance.now() - started) / 1000);
      prog.innerHTML = `<p>預設 ${p.done[0]}／${p.total}　目前 ${p.done[1]}／${p.total}　${sec} 秒${p.mode === 'main' ? '（這個環境不能開背景執行緒，畫面可能有點卡）' : ''}</p>
        <div class="ce-bar"><i style="width:${Math.round(((p.done[0] + p.done[1]) / (2 * p.total)) * 100)}%"></i></div>`;
    }, (res) => {
      this.impact = null;
      const sec = Math.round((performance.now() - started) / 1000);
      const units = (this.src.units ?? {}) as Obj;
      const fresh = Object.keys(units).filter((k) => !Object.hasOwn(DEFAULT_SOURCE.units, k) && !(units[k] as Obj).hero);
      const note = fresh.length ? `<p class="me-bad">新增的單位（${fresh.map(esc).join('、')}）腳本 bot 不會生產，這裡看不出它們的影響；要試它們請自己試玩，或讓 LLM 下場。</p>` : '';
      this.dialog(`<h3>影響測試結果</h3><p class="dim">每種對戰 ${seeds} 場，共 ${seeds * 8} 場，${sec} 秒。藍＝座位 0，紅＝座位 1。</p>${impactTable(res.base, res.edited)}${note}
        <p><button data-ce="impact">再測一次</button> <button data-ce="closeDialog">關閉</button></p>`);
    });
  }
}

// ---------- results ----------
const SIDE: Record<string, string> = { balanced: '均衡', rush: '速攻' };
function impactTable(base: MatchupSummary[], edited: MatchupSummary[]): string {
  const min = (x: number) => (Number.isFinite(x) ? `${x.toFixed(1)} 分` : '—');
  const res = (m: MatchupSummary) => `藍 ${m.w0}・紅 ${m.w1}${m.none ? `・未分 ${m.none}` : ''}${m.failed ? `・無法進行 ${m.failed}` : ''}`;
  let h = `<table class="ce-table"><tr><th>對戰（藍 vs 紅）</th><th>預設</th><th>中位時長</th><th>目前</th><th>中位時長</th></tr>`;
  base.forEach((b, i) => {
    const e = edited[i]!;
    const diff = (b.w0 !== e.w0 || b.w1 !== e.w1) ? ' class="ce-diff"' : '';
    h += `<tr><td>${SIDE[String(b.a)] ?? b.a} vs ${SIDE[String(b.b)] ?? b.b}</td><td>${res(b)}</td><td>${min(b.medianMin)}</td><td${diff}>${res(e)}</td><td>${min(e.medianMin)}</td></tr>`;
  });
  h += `</table>`;
  const errs = [...new Set(edited.flatMap((m) => m.errors))];
  if (errs.length) h += `<p class="me-bad">有對局無法進行：${errs.map(esc).join('；')}</p>`;
  const avg = (ms: MatchupSummary[]) => {
    const out: Record<string, number> = {};
    for (const m of ms) for (const [k, v] of Object.entries(m.made)) out[k] = (out[k] ?? 0) + v / ms.length;
    return out;
  };
  const a = avg(base), b = avg(edited);
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  const share = (ms: MatchupSummary[]) => Math.round((ms.reduce((s, m) => s + m.buildingShare, 0) / ms.length) * 100);
  h += `<h4>每場每方平均做了幾個</h4><table class="ce-table"><tr><th></th><th>預設</th><th>目前</th></tr>`;
  for (const k of keys) {
    const x = a[k] ?? 0, y = b[k] ?? 0;
    const big = Math.abs(y - x) > Math.max(0.5, x * 0.2);
    h += `<tr><td>${esc(k)}</td><td>${x.toFixed(1)}</td><td${big ? ' class="ce-diff"' : ''}>${y.toFixed(1)}</td></tr>`;
  }
  h += `<tr><td>花在建築的比例</td><td>${share(base)}%</td><td>${share(edited)}%</td></tr></table>`;
  return h;
}

// ---------- helpers ----------
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
const enc = (p: Path) => JSON.stringify(p);
/** A path for an HTML attribute (JSON has quotes). */
const attr = (p: Path) => esc(enc(p));
const dec = (s: string) => JSON.parse(s) as Path;
const short = (v: unknown) => (v === undefined ? '（無）' : (s => (s.length > 40 ? s.slice(0, 40) + '…' : s))(typeof v === 'string' ? v : JSON.stringify(v)));
/** "(預設 1)" style hints from a description. */
const hint = (d?: string) => /預設[^）)]*/.exec(d ?? '')?.[0] ?? '';

/** Validation messages are English (shared with the CLI and AI); show a Chinese gloss for the common ones. */
function explain(m: string): string {
  const table: [RegExp, string][] = [
    [/^must be a number/, '要填數字'],
    [/^must be between (\S+) and (\S+)/, '要在 $1 到 $2 之間'],
    [/^must be a non-empty string/, '不能空白'],
    [/^must be true or false/, '要是是／否'],
    [/^must be a whole number/, '要是整數格數'],
    [/^ids are lowercase/, 'id 只能用小寫英文、數字和 _，而且要英文開頭'],
    [/^unknown unit "(.*)"/, '沒有單位 "$1"'],
    [/^unknown skill "(.*)"/, '沒有技能 "$1"'],
    [/^unknown talent "(.*)"/, '沒有天賦 "$1"'],
    [/^heroes are not produced/, '英雄不能由建築生產'],
    [/^exactly one building must have "main": true/, '要恰好一棟建築是主堡（main）'],
    [/^needs a unit "(.*)" with "hero": true/, '需要一個 hero 為 true 的單位 "$1" 當英雄的身體'],
    [/^no entry heroes\.(\S+)/, '這個英雄身體在「英雄」裡沒有對應的 $1'],
    [/^a strike needs target "point"/, 'strike 技能的目標要是 point'],
    [/^a dash needs target "unit"/, 'dash 技能的目標要是 unit'],
    [/^needs "add" or "mul"/, '要填加上（add）或乘上（mul）'],
    [/^must be two talent ids/, '要是兩個天賦 id'],
    [/^must grow/, '要逐級變大'],
    [/^must be a list of XP totals starting with 0/, '要是從 0 開始的累計經驗值'],
    [/^must be "hero" or a skill id/, '要是 hero 或某個技能 id'],
    [/^must be one of/, '只能是指定的幾個值之一'],
    [/^must be a non-empty list/, '至少要一個'],
    [/^keys are levels/, '名稱要是等級數字'],
  ];
  const hit = table.find(([re]) => re.test(m));
  return hit ? `${m.replace(hit[0], hit[1])}（${m}）` : m;
}
