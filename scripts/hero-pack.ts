// `npm run hero:pack` → docs/hero-pack.md: everything another AI needs to review or extend the
// hero: the design brief, the skill building blocks, the model format, the hero test area's
// content (skills, statuses, obstacles), the hero's model and the program that makes it.
import { readFileSync, writeFileSync } from 'node:fs';
import { FORMAT, PROMPT_INTRO } from '../src/art/format';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const fence = (lang: string, body: string) => '```' + lang + '\n' + body.trimEnd() + '\n```';

const out = [
  '# 英雄資料包（給其他 AI）',
  '',
  '由 `npm run hero:pack` 產生，不要手改。內容：設計稿、技能積木規範、模型格式、測試區內容、英雄模型與產生程式。',
  '',
  read('docs/hero.md').replace(/^# /m, '## 1. ').replace(/^## (?!1\.)/gm, '### '),
  '',
  read('docs/skills.md').replace(/^# /m, '## 2. ').replace(/^## /gm, (m, i) => (i === 0 ? m : '### ')),
  '',
  '## 3. 模型格式（與角色編輯器送給 Claude 的說明相同）',
  '',
  PROMPT_INTRO,
  '',
  FORMAT,
  '',
  '英雄另外的規範見第 1 節「英雄模型規範」：分層動作（腿的骨頭以 leg/shin/foot/hip 開頭）、每個技能一個同名動作、hit/stun/death、特效骨頭平常 scale 0。',
  '',
  '## 4. 測試區內容（content/hero-lab.json，疊在 content/default.json 上）',
  '',
  fence('json', read('content/hero-lab.json')),
  '',
  '## 5. 英雄模型：突擊隊長（src/art/models/heroes/trooper.json）',
  '',
  fence('json', JSON.stringify(JSON.parse(read('src/art/models/heroes/trooper.json')))),
  '',
  '## 6. 產生模型的程式（prototypes/character-lab/gen_hero.py，共用 gen_grim.py 的零件與動作）',
  '',
  fence('python', read('prototypes/character-lab/gen_hero.py')),
  '',
].join('\n');
writeFileSync(new URL('../docs/hero-pack.md', import.meta.url), out);
console.log(`docs/hero-pack.md: ${Math.round(out.length / 1024)} KB`);
