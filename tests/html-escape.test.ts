import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { esc } from '../src/client/html';

// Issue #58: content packs (from a room, a replay or a file), AI replies and room names reach the
// page through innerHTML. A name like `<img src=x onerror=…>` must show as text, never run.

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

/** Every `${…}` expression in a piece of source (nested braces and template literals followed). */
function interpolations(src: string): string[] {
  const out: string[] = [];
  for (let i = src.indexOf('${'); i >= 0; i = src.indexOf('${', i + 2)) {
    let depth = 1;
    let j = i + 2;
    for (; j < src.length && depth; j++) {
      if (src[j] === '{') depth++;
      else if (src[j] === '}') depth--;
    }
    out.push(src.slice(i + 2, j - 1).trim());
  }
  return out;
}

/** The body of a class method in main.ts or one of the files split from it (two-space indent, ends at the first `  }` line). */
function method(src: string, name: string): string {
  const start = src.search(new RegExp(`\\n  (private |async )*${name}\\(`));
  expect(start, `method ${name} not found`).toBeGreaterThan(0);
  const end = src.indexOf('\n  }\n', start);
  return src.slice(start, end);
}

describe('HTML escaping (#58)', () => {
  it('escapes & < > " and \'', () => {
    expect(esc(`<img src=x onerror="a('b')">&`)).toBe('&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
    expect(esc('一般名稱')).toBe('一般名稱');
  });

  it('the client has one escaper (no local copies that can drift)', () => {
    const files = [...readdirSync(join(root, 'src/client')).map((f) => `src/client/${f}`), ...readdirSync(join(root, 'src/editor')).map((f) => `src/editor/${f}`)];
    const copies = files.filter((f) => f.endsWith('.ts') && f !== 'src/client/html.ts' && /function (esc|escapeHtml)\s*\(/.test(read(f)));
    expect(copies).toEqual([]);
  });

  it('HUD, lobby and art-bar HTML escapes names from content packs and the server', () => {
    const main = read('src/client/main.ts') + read('src/client/hud.ts') + read('src/client/app-online.ts');
    const methods = ['updateHud', 'infoHtml', 'heroButtons', 'commandsHtml', 'renderArtBar', 'openOnlineDialog', 'onlineLabel', 'showLobby', 'showExport'];
    const raw = methods.flatMap((m) =>
      interpolations(method(main, m))
        .filter((e) => /\.(name|code|style|build|text|mission)$/.test(e))
        .map((e) => `${m}: \${${e}}`),
    );
    expect(raw).toEqual([]);
  });

  it('the art test menu escapes custom set names', () => {
    const menu = read('src/client/menu.ts');
    const raw = interpolations(menu.slice(menu.indexOf('export function artTestHtml'))).filter((e) => /^m\.(name|id)$/.test(e));
    expect(raw).toEqual([]);
  });
});
