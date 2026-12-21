// Checks what came back from an outsourced work package (docs/briefs/) before it goes into the game:
//   npm run pack:check -- <kind> <file>
// kind: level | lines | grounds | music | sounds. The file may be the AI's whole reply: the first
// JSON code block (or the first {...}) in it is taken. Problems are listed in plain words.
import { readFileSync } from 'node:fs';
import { createMission, step, type Level } from '../src/sim/index';
import { SQUAD_CONTENT, SQUAD_SOURCE } from '../src/content/squad';
import { overlaySource } from '../src/content/lab';
import { validateContent, compileContent } from '../src/content/compile';
import { checkSong } from '../src/audio/music';
import { MUSIC_SLOTS } from '../src/audio/songs';
import { check as checkRecipe } from '../src/audio/recipe';
import { SLOTS } from '../src/audio/sounds';
import { checkLines } from '../src/client/lines';
import { SQUAD_NAMES } from '../src/bots/squad-talk';

export function jsonIn(text: string): unknown {
  const block = /```(?:json)?\s*\n([\s\S]*?)```/.exec(text);
  const body = block ? block[1]! : text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  return JSON.parse(body);
}

/** A level's problems: shape, required pieces, things reachable from the start (doors count as open). */
export function checkLevel(x: unknown): string[] {
  const out: string[] = [];
  const l = x as Level;
  if (!l || typeof l !== 'object' || !Array.isArray(l.layout)) return ['不是關卡（要有 layout 字元圖）'];
  const w = l.layout[0]?.length ?? 0;
  if (l.layout.some((r) => typeof r !== 'string' || r.length !== w)) out.push(`layout 每一行要一樣長（第一行 ${w} 個字）`);
  if (w < 20 || w > 120 || l.layout.length < 15 || l.layout.length > 80) out.push('layout 要在 20～120 寬、15～80 高之間');
  const known = new Set('#.1234SBXDrcxgHnv'.split(''));
  for (const [ch, t] of Object.entries(l.creatures ?? {})) {
    if (known.has(ch)) out.push(`creatures 的「${ch}」和地圖元件的字重複了`);
    if (!SQUAD_CONTENT.units[t]?.creature) out.push(`creatures 的「${ch}」是「${t}」，遊戲裡沒有這種蟲`);
  }
  const bad = new Set<string>();
  for (const r of l.layout) for (const ch of r) if (!known.has(ch) && !l.creatures?.[ch]) bad.add(ch);
  if (bad.size) out.push(`layout 裡看不懂的字：${[...bad].join(' ')}`);
  const count = (ch: string) => l.layout.reduce((n, r) => n + [...r].filter((c) => c === ch).length, 0);
  for (const ch of '1234') if (count(ch) !== 1) out.push(`起點 ${ch} 要剛好一個（現在 ${count(ch)} 個）`);
  if (count('D') && count('S') < 1) out.push('有門 D 就要有開關 S（開關全部同時有人按住，門才會打開）');
  if (count('S') > 4) out.push('開關 S 最多 4 個（全部要同時有人按住，小隊只有 4 人）');
  if (count('B') !== 1) out.push('炸彈點 B 要剛好一個');
  if (count('X') !== 1) out.push('撤離點 X 要剛好一個');
  if (l.ground) {
    for (const g of [l.ground.default, ...Object.values(l.ground.key ?? {})]) if (!SQUAD_CONTENT.grounds[g]) out.push(`地表「${g}」不在內容的 grounds 裡`);
    if (l.ground.layout && (l.ground.layout.length !== l.layout.length || l.ground.layout.some((r) => r.length !== w))) out.push('ground.layout 要和 layout 一樣大');
  }
  if (out.length) return out;
  let s;
  try { s = createMission(l, SQUAD_CONTENT, 1, [0, 1, 2, 3]); } catch (e) { return [`遊戲開不起這張圖：${(e as Error).message}`]; }
  // Everything that matters must be reachable from the start, walking, with every door open.
  for (const p of s.props) if (p.type === 'door') s.props = s.props.filter((q) => q !== p);
  const W = s.map.width, H = s.map.height, seen = new Uint8Array(W * H);
  const st = s.map.starts[0]!;
  const q = [Math.floor(st.y) * W + Math.floor(st.x)];
  seen[q[0]!] = 1;
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && s.map.terrain[y * W + x] === 0;
  for (let i = 0; i < q.length; i++) {
    const c = q[i]!, x = c % W, y = (c - x) / W;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const j = (y + dy) * W + x + dx;
      if (open(x + dx, y + dy) && !seen[j]) { seen[j] = 1; q.push(j); }
    }
  }
  const at = (p: { x: number; y: number }) => seen[Math.floor(p.y) * W + Math.floor(p.x)] === 1;
  s.map.starts.slice(0, 4).forEach((p, i) => { if (!at(p)) out.push(`起點 ${i + 1} 走不到其他起點`); });
  for (const o of s.mission!.objectives) if (!at(o)) out.push(`${o.kind === 'switch' ? '開關' : o.kind === 'bomb' ? '炸彈點' : '撤離點'}（${Math.floor(o.x)},${Math.floor(o.y)}）從起點走不到`);
  if (!out.length) {
    // A short run with nobody playing must not break.
    try { for (let i = 0; i < 20 * 30; i++) step(s); } catch (e) { out.push(`跑 30 秒時出錯：${(e as Error).message}`); }
  }
  return out;
}

export function checkPack(kind: string, x: unknown): string[] {
  switch (kind) {
    case 'level': return checkLevel(x);
    case 'lines': return checkLines(x, SQUAD_NAMES.map((n) => n.name));
    case 'grounds': {
      if (!x || typeof x !== 'object') return ['不是地表包（要是一個物件：id → 地表配方）'];
      const src = overlaySource(SQUAD_SOURCE, { grounds: x as Record<string, unknown> });
      const errs = validateContent(src).map((e) => `${e.path}：${e.message}`);
      if (!errs.length) compileContent(src);
      return errs;
    }
    case 'music': {
      if (!x || typeof x !== 'object') return ['不是音樂包（要是一個物件：用途 id → 曲譜）'];
      const out: string[] = [];
      for (const [id, song] of Object.entries(x as Record<string, unknown>)) {
        if (!MUSIC_SLOTS.some((m) => m.id === id)) out.push(`不認得的用途「${id}」（可以用：${MUSIC_SLOTS.map((m) => m.id).join('、')}）`);
        for (const e of checkSong(song)) out.push(`${id}：${e}`);
      }
      return out;
    }
    case 'sounds': {
      if (!x || typeof x !== 'object') return ['不是音效包（要是一個物件：音效 id → 配方）'];
      const out: string[] = [];
      for (const [id, r] of Object.entries(x as Record<string, unknown>)) {
        if (!SLOTS.some((s) => s.id === id)) out.push(`不認得的音效「${id}」`);
        for (const e of checkRecipe(r)) out.push(`${id}：${e}`);
      }
      return out;
    }
  }
  return [`不認得的種類「${kind}」（level、lines、grounds、music、sounds）`];
}

if (process.argv[1]?.endsWith('pack-check.ts')) {
  const [kind, file] = process.argv.slice(2);
  if (!kind || !file) {
    console.error('usage: npm run pack:check -- <level|lines|grounds|music|sounds> <file>');
    process.exit(1);
  }
  let x: unknown;
  try { x = jsonIn(readFileSync(file, 'utf8')); } catch (e) { console.log(`✗ 讀不出 JSON：${(e as Error).message}`); process.exit(1); }
  const errs = checkPack(kind, x);
  if (errs.length) { console.log(`✗ ${errs.length} 個問題：`); for (const e of errs) console.log(`  - ${e}`); process.exit(1); }
  console.log('✓ 格式沒問題，可以套進遊戲');
}
