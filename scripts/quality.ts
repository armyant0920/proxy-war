// Code-quality report for the patrol (docs/quality-patrol.md「程式碼品質」): file and function
// size, which folders may use which, import cycles, the simulation's forbidden calls, loose
// types, comments. Report only (always exits 0) unless --strict, where a NEW problem (one not in
// docs/quality-baseline.json, the state when the rules were set) fails it.
// Usage: npm run quality [-- --strict] [-- --json] [-- --baseline: write the current state as the baseline]
import fs from 'fs';
import path from 'path';

const LIMITS = { fileWarn: 600, fileMax: 1000, fnWarn: 80, fnMax: 150 };

/** Which top folders under src/ each one may import at run time (type-only imports are free). */
const ALLOWED: Record<string, string[]> = {
  sim: ['content'],
  content: [],
  maps: ['sim', 'content'],
  art: [],
  audio: ['sim'],
  bots: ['sim', 'content', 'maps', 'gateway'],
  gateway: ['sim', 'bots'],
  net: ['gateway'],
  server: ['sim', 'content', 'maps', 'bots', 'gateway', 'net'],
  agents: ['sim', 'bots', 'gateway', 'net'],
  mcp: ['sim', 'content', 'bots', 'gateway', 'net', 'server'],
  llm: ['sim', 'net', 'mcp', 'bots'],
  ui: [],
  editor: ['sim', 'content', 'maps', 'bots', 'ui', 'art'],
  client: ['*'],
};

/**
 * Known problems (docs/quality-baseline.json): written when the rules were set (v0.53), reported
 * but they do not fail --strict. Each is patrol work to bring down; the baseline is rewritten only
 * when problems are fixed (it may shrink), never to let a new problem pass.
 */
const BASELINE_FILE = 'docs/quality-baseline.json';
const baseline: Record<string, number> = fs.existsSync(BASELINE_FILE) ? (JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8')) as Record<string, number>) : {};
const SELF = 'scripts/quality.ts';

/** These fail --strict when new; the rest (files or functions only getting long, comments) are reported. */
const BLOCKING = ['檔案太長', '函式太長', '資料夾依賴', '循環引用', '模擬核心', '型別寬鬆'];

const ROOTS = ['src', 'scripts'];
const files = ROOTS.flatMap((r) => walk(r)).filter((f) => f.endsWith('.ts')).sort();

function walk(d: string): string[] {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
}

const top = (f: string) => (f.startsWith('src/') ? f.split('/')[1]! : 'scripts');
const src = new Map(files.map((f) => [f, fs.readFileSync(f, 'utf8')]));
/** The code with comments and strings blanked (same lines), for pattern checks. */
const bare = new Map([...src].map(([f, s]) => [f, s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/\/\/.*$/gm, '').replace(/`(?:\\.|[^`\\])*`|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, (m) => m.replace(/[^\n]/g, ' '))]));

interface Finding { rule: string; where: string; detail: string; key: string; known: boolean }
const out: Finding[] = [];
const seen = new Map<string, number>();
/** `key` stays the same when lines move (file and function name, not line numbers). */
const add = (rule: string, where: string, detail: string, key: string) => {
  const k = `${rule}|${key}`;
  const n = (seen.get(k) ?? 0) + 1;
  seen.set(k, n);
  out.push({ rule, where, detail, key: k, known: n <= (baseline[k] ?? 0) });
};

// 1. Size: files, then functions (from a line that opens a function body to its closing brace).
for (const [f, s] of src) {
  const n = s.split('\n').length;
  if (n > LIMITS.fileWarn) add(n > LIMITS.fileMax ? '檔案太長' : '檔案偏長', f, `${n} 行`, f);
  const lines = bare.get(f)!.split('\n');
  const head = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s*\*?\s*(\w+)|(?:(?:private|public|protected|static|readonly|async|get|set)\s+)*(\w+)\s*(?:<[^>]*>)?\s*\([^;]*\)\s*(?::\s*[^=;]+)?\{\s*$|(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?\([^;]*\)\s*(?::\s*[^=;]+)?=>\s*\{\s*$)/;
  for (let i = 0; i < lines.length; i++) {
    const m = head.exec(lines[i]!);
    const name = m && (m[1] ?? m[2] ?? m[3]);
    if (!name || ['if', 'for', 'while', 'switch', 'catch', 'with'].includes(name)) continue;
    let depth = 0, j = i;
    for (; j < lines.length; j++) {
      for (const ch of lines[j]!) depth += ch === '{' ? 1 : ch === '}' ? -1 : 0;
      if (depth <= 0 && j > i) break;
    }
    const len = j - i + 1;
    if (len > LIMITS.fnWarn) add(len > LIMITS.fnMax ? '函式太長' : '函式偏長', `${f}:${i + 1}`, `${name}() ${len} 行`, `${f} ${name}()`);
  }
}

// 2. Which folders use which, and import cycles (run-time imports only).
const graph = new Map<string, string[]>();
for (const [f, s] of src) {
  const deps: string[] = [];
  for (const m of s.matchAll(/^import\s+(type\s+)?[^'";]*?from\s+'(\.[^']+)'/gm)) {
    if (m[1]) continue;
    let p = path.normalize(path.join(path.dirname(f), m[2]!));
    if (p.endsWith('.json')) continue;
    if (!p.endsWith('.ts')) p = fs.existsSync(`${p}.ts`) ? `${p}.ts` : `${p}/index.ts`;
    if (!src.has(p)) continue;
    deps.push(p);
    const a = top(f), b = top(p);
    if (a === b || a === 'scripts' || b === 'scripts') continue;
    const ok = ALLOWED[a]?.includes('*') || ALLOWED[a]?.includes(b);
    if (!ok) {
      const key = `${f} -> ${b}`;
      if (!out.some((x) => x.rule === '資料夾依賴' && x.where === key)) add('資料夾依賴', key, `${a} 不該用 ${b}（${p}）`, key);
    }
  }
  graph.set(f, deps);
}
for (const comp of cycles(graph)) {
  const where = comp.length > 4 ? `${comp.slice(0, 4).join(', ')} … 共 ${comp.length} 個檔` : comp.join(', ');
  add('循環引用', where, '這些檔案互相引用', [...new Set(comp.map((c) => path.dirname(c)))].join('+'));
}

// 3. The simulation: deterministic only (CLAUDE.md rule 2), no browser or clock.
for (const [f, s] of bare) {
  if (!f.startsWith('src/sim/')) continue;
  s.split('\n').forEach((l, i) => {
    const bad = /Math\.(random|sin|cos|tan|atan2?|asin|acos|pow|exp|log\w*|hypot|cbrt)\b|\bDate\b|performance\.now|\bdocument\.|\bwindow\.|setTimeout|setInterval|localStorage/.exec(l);
    if (bad) add('模擬核心', `${f}:${i + 1}`, `用了 ${bad[0]}`, f);
  });
}

// 4. Loose types, notes without an issue, commented-out code, exports without a comment.
for (const [f, s] of src) {
  if (f === SELF) continue;
  const b = bare.get(f)!.split('\n');
  b.forEach((l, i) => {
    if (/:\s*any\b|\bas any\b|<any>/.test(l)) add('型別寬鬆', `${f}:${i + 1}`, '用了 any', f);
  });
  const lines = s.split('\n');
  lines.forEach((l, i) => {
    if (/\b(TODO|FIXME|XXX|HACK)\b/.test(l) && !/#\d+/.test(l)) add('註解', `${f}:${i + 1}`, '待辦沒有寫 issue 編號', `${f} todo`);
    if (/^\s*\/\/\s*(const|let|if|for|return|await|this\.)\b.*[;{]\s*$/.test(l)) add('註解', `${f}:${i + 1}`, '像是註解掉的程式碼', `${f} dead`);
  });
  lines.forEach((l, i) => {
    const m = /^export\s+(?:async\s+)?(?:function\s+(\w+)|class\s+(\w+)|const\s+(\w+)\s*=\s*(?:async\s*)?\()/.exec(l);
    if (!m) return;
    const prev = lines[i - 1] ?? '';
    if (!/\*\/\s*$|^\s*\/\//.test(prev)) add('註解', `${f}:${i + 1}`, `公開的 ${m[1] ?? m[2] ?? m[3]} 上面沒有說明`, `${f} doc`);
  });
}

function cycles(g: Map<string, string[]>): string[][] {
  let i = 0;
  const idx = new Map<string, number>(), low = new Map<string, number>(), stack: string[] = [], on = new Set<string>(), res: string[][] = [];
  const visit = (v: string) => {
    idx.set(v, i); low.set(v, i); i++; stack.push(v); on.add(v);
    for (const w of g.get(v) ?? []) {
      if (!idx.has(w)) { visit(w); low.set(v, Math.min(low.get(v)!, low.get(w)!)); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v)!, idx.get(w)!));
    }
    if (low.get(v) === idx.get(v)) {
      const c: string[] = [];
      for (;;) { const w = stack.pop()!; on.delete(w); c.push(w); if (w === v) break; }
      if (c.length > 1) res.push(c.sort());
    }
  };
  for (const v of g.keys()) if (!idx.has(v)) visit(v);
  return res;
}

// Report.
const args = process.argv.slice(2);
if (args.includes('--baseline')) {
  const b: Record<string, number> = {};
  for (const x of out) b[x.key] = (b[x.key] ?? 0) + 1;
  fs.writeFileSync(BASELINE_FILE, `${JSON.stringify(b, Object.keys(b).sort(), 2)}\n`);
  console.log(`寫入 ${BASELINE_FILE}：${out.length} 項`);
}
const strict = args.includes('--strict');
if (args.includes('--json')) {
  console.log(JSON.stringify(out, null, 2));
} else if (strict) {
  // Inside npm run check: one line, and only what is new.
  const blocking = out.filter((x) => !x.known && BLOCKING.includes(x.rule));
  console.log(`程式碼品質：${blocking.length ? `${blocking.length} 個新的問題` : '沒有新的問題'}（已知 ${out.filter((x) => x.known).length} 項，npm run quality 看全部）`);
  for (const x of blocking) console.log(`- ${x.rule}：${x.where}：${x.detail}`);
} else {
  const total = [...src.values()].reduce((a, s) => a + s.split('\n').length, 0);
  console.log(`程式碼品質報告：${files.length} 個檔、${total} 行（上限：檔 ${LIMITS.fileMax}、函式 ${LIMITS.fnMax} 行）\n`);
  const rules = [...new Set(out.map((x) => x.rule))];
  for (const r of rules) {
    const xs = out.filter((x) => x.rule === r);
    const fresh = xs.filter((x) => !x.known);
    console.log(`## ${r}：${xs.length} 項（新的 ${fresh.length}）`);
    for (const x of [...fresh, ...xs.filter((x) => x.known)].slice(0, 15)) console.log(`- ${x.known ? '（已知）' : '【新】'}${x.where}：${x.detail}`);
    if (xs.length > 15) console.log(`- …還有 ${xs.length - 15} 項（--json 看全部）`);
    console.log('');
  }
}
const fresh = out.filter((x) => !x.known && BLOCKING.includes(x.rule));
if (strict && fresh.length) {
  console.error('這些問題不在 docs/quality-baseline.json 裡：請修好再提交（規範：docs/quality-patrol.md「程式碼品質」）。');
  process.exit(1);
}
