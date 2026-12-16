// Content editor model: pure helpers over a content source and its JSON Schema.
// The form is generated from content/content.schema.json, so a field added to
// the schema shows up in the editor without code changes.

export type Path = (string | number)[];
export interface Schema {
  type?: string;
  $ref?: string;
  description?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: Schema | boolean;
  patternProperties?: Record<string, Schema>;
  items?: Schema;
  enum?: (string | number)[];
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  definitions?: Record<string, Schema>;
}
type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Follow a local $ref ("#/definitions/unit"). */
export function deref(s: Schema | undefined, root: Schema): Schema | undefined {
  let n = s;
  for (let i = 0; n?.$ref && i < 10; i++) {
    const parts = n.$ref.replace(/^#\//, '').split('/');
    n = parts.reduce<unknown>((o, k) => (isObj(o) ? o[k] : undefined), root) as Schema | undefined;
  }
  return n;
}

/** Schema of a child key: named property, then pattern, then additionalProperties. */
export function child(s: Schema | undefined, key: string | number, root: Schema): Schema | undefined {
  if (!s) return undefined;
  if (s.type === 'array') return deref(s.items, root);
  const k = String(key);
  if (s.properties && Object.hasOwn(s.properties, k)) return deref(s.properties[k], root);
  for (const [re, sub] of Object.entries(s.patternProperties ?? {})) if (new RegExp(re).test(k)) return deref(sub, root);
  return typeof s.additionalProperties === 'object' ? deref(s.additionalProperties, root) : undefined;
}

export function schemaAt(root: Schema, path: Path): Schema | undefined {
  let s: Schema | undefined = deref(root, root);
  for (const k of path) s = child(s, k, root);
  return s;
}

export function getAt(o: unknown, path: Path): unknown {
  return path.reduce<unknown>((v, k) => (v !== null && typeof v === 'object' ? (v as Obj)[k as string] : undefined), o);
}

/** Set (or delete with undefined) a value, creating objects on the way. Mutates. */
export function setAt(o: Obj, path: Path, value: unknown): void {
  let cur: Obj = o;
  for (let i = 0; i < path.length - 1; i++) {
    const k = path[i]!;
    if (cur[k] === null || typeof cur[k] !== 'object') cur[k] = typeof path[i + 1] === 'number' ? [] : {};
    cur = cur[k] as Obj;
  }
  const last = path[path.length - 1]!;
  if (value === undefined) {
    if (Array.isArray(cur)) cur.splice(Number(last), 1);
    else delete cur[last];
  } else cur[last] = value;
}

export const pathKey = (p: Path) => p.join('.');

/** Leaf paths (dot-joined) where `cur` differs from `base`. Arrays count as one leaf. */
export function changedPaths(cur: unknown, base: unknown, prefix: Path = [], out = new Set<string>()): Set<string> {
  if (isObj(cur) && isObj(base)) {
    for (const k of new Set([...Object.keys(cur), ...Object.keys(base)])) {
      if (k === '$schema') continue;
      changedPaths(cur[k], base[k], [...prefix, k], out);
    }
  } else if (JSON.stringify(cur) !== JSON.stringify(base)) out.add(pathKey(prefix));
  return out;
}

/** How many entries of a set lie under a path (the path itself included). */
export function countUnder(set: Iterable<string>, prefix: Path): number {
  const p = pathKey(prefix);
  let n = 0;
  for (const k of set) if (k === p || k.startsWith(p + '.') || p === '') n++;
  return n;
}

// ---------- the sections shown in the editor's list ----------

export interface Section {
  /** Stable key for selection. */
  key: string;
  title: string;
  /** Where the form starts. */
  path: Path;
  /** For grouped top-level fields: only these keys at `path`. */
  fields?: string[];
  /** Entries of a collection get the collection name here. */
  collection?: string;
}
export interface SectionGroup {
  title: string;
  collection?: string;
  sections: Section[];
}

const PACK_FIELDS = ['id', 'name', 'version', 'notes'];
const GROUP_TITLES: Record<string, string> = { units: '單位', buildings: '建築', skills: '技能', talents: '天賦', heroes: '英雄' };
const SHORT_TITLES: Record<string, string> = { economy: '經濟', capture: '佔領', heroRules: '英雄規則', pointHeal: '據點回血' };

/** Collections are top-level tables whose entries share a definition (units, buildings…). */
export function collections(root: Schema): string[] {
  return Object.entries(root.properties ?? {})
    .filter(([, s]) => s.type === 'object' && typeof s.additionalProperties === 'object' && !s.properties)
    .map(([k]) => k);
}

/** The editor's list: the pack, the rules objects, the leftover top-level fields, then every collection's entries. */
export function sections(root: Schema, src: Obj): SectionGroup[] {
  const props = root.properties ?? {};
  const cols = collections(root);
  const general: Section[] = [{ key: 'pack', title: '內容包', path: [], fields: PACK_FIELDS.filter((k) => k in props) }];
  const loose: string[] = [];
  for (const [k, s] of Object.entries(props)) {
    if (k === '$schema' || PACK_FIELDS.includes(k) || cols.includes(k)) continue;
    const d = deref(s, root)!;
    if (d.type === 'object' && d.properties) general.push({ key: k, title: SHORT_TITLES[k] ?? d.description?.split(/[：:；;，,]/)[0] ?? k, path: [k] });
    else loose.push(k);
  }
  if (loose.length) general.splice(1, 0, { key: 'rules', title: '開局與建造', path: [], fields: loose });
  const groups: SectionGroup[] = [{ title: '規則', sections: general }];
  for (const c of cols) {
    const table = isObj(src[c]) ? (src[c] as Obj) : {};
    groups.push({
      title: GROUP_TITLES[c] ?? props[c]?.description ?? c,
      collection: c,
      sections: Object.keys(table).map((id) => {
        const e = table[id];
        // Entries without a name (heroes) borrow it from a same-id entry elsewhere (the hero's unit).
        const other = cols.map((o) => (isObj(src[o]) ? (src[o] as Obj)[id] : undefined)).find((x) => isObj(x) && typeof x.name === 'string') as Obj | undefined;
        const name = isObj(e) && typeof e.name === 'string' ? e.name : typeof other?.name === 'string' ? other.name : '';
        return { key: `${c}.${id}`, title: name ? `${name} ${id}` : id, path: [c, id], collection: c };
      }),
    });
  }
  return groups;
}

/** Which section owns a dotted path (for error and change badges). */
export function sectionOf(groups: SectionGroup[], dotted: string): string | null {
  const parts = dotted.split('.');
  for (const g of groups)
    for (const s of g.sections) {
      if (s.fields) {
        if (s.path.length === 0 && s.fields.includes(parts[0]!)) return s.key;
      } else if (s.path.every((k, i) => String(k) === parts[i])) return s.key;
    }
  return null;
}

// ---------- entries ----------

/** Places that mention an entry id outside the entry itself (string values, or keys in another table). */
export function references(src: Obj, collection: string, id: string): string[] {
  const out: string[] = [];
  const walk = (v: unknown, p: Path) => {
    if (p[0] === collection && p[1] === id) return;
    if (typeof v === 'string' && v === id && p[p.length - 1] !== 'name' && p[p.length - 1] !== 'text') out.push(pathKey(p));
    else if (Array.isArray(v)) v.forEach((x, i) => walk(x, [...p, i]));
    else if (isObj(v))
      for (const [k, x] of Object.entries(v)) {
        if (p.length === 1 && k === id && p[0] !== collection) out.push(pathKey([...p, k]));
        walk(x, [...p, k]);
      }
  };
  walk(src, []);
  return out;
}

export const ID_RE = /^[a-z][a-z0-9_]*$/;

/** Copy an entry under a new id. Returns an error message, or null when done. Mutates. */
export function duplicateEntry(src: Obj, collection: string, id: string, newId: string): string | null {
  const table = src[collection];
  if (!isObj(table) || !Object.hasOwn(table, id)) return `找不到 ${collection}.${id}`;
  if (!ID_RE.test(newId)) return 'id 只能用小寫英文、數字和 _，而且要英文開頭';
  if (Object.hasOwn(table, newId)) return `${newId} 已經存在`;
  const copy = clone(table[id]);
  if (isObj(copy) && typeof copy.name === 'string') copy.name = `${copy.name}（複製）`;
  table[newId] = copy;
  return null;
}

/** Remove an entry. References elsewhere are left for validation to point out. Mutates. */
export function removeEntry(src: Obj, collection: string, id: string): void {
  const table = src[collection];
  if (isObj(table)) delete table[id];
}

// ---------- form values ----------

/** Text shown in an input for a value of this schema. */
export function toText(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (Array.isArray(v)) return v.map((x) => String(x)).join(', ');
  return String(v);
}

/** Parse an input's text by schema. undefined = remove the key. Never throws: bad numbers stay as text for validation to flag. */
export function fromText(text: string, s: Schema | undefined, root: Schema): unknown {
  const t = text.trim();
  if (t === '') return undefined;
  if (s?.type === 'array') {
    const item = deref(s.items, root);
    const parts = t.split(/[,，\s]+/).filter(Boolean);
    return parts.map((x) => (item?.type === 'number' || item?.type === 'integer' ? numOr(x) : x));
  }
  if (s?.type === 'number' || s?.type === 'integer') return numOr(t);
  return text;
}
const numOr = (x: string): number | string => {
  const n = Number(x);
  return Number.isFinite(n) ? n : x;
};
