// Everything another AI needs to help with the art test's models, in one Markdown file:
// the brief and format (the same text the character editor sends Claude), the set's design
// rules, each model's role and stats, and every model's data.
//
//   npm run art:pack                → docs/art-pack.md
import { readFileSync, writeFileSync } from 'node:fs';
import { FORMAT, PROMPT_INTRO } from '../src/art/format';
import { MODEL_SETS } from '../src/art/bake';

const content = JSON.parse(readFileSync('content/default.json', 'utf8')) as {
  units: Record<string, Record<string, unknown> & { name: string }>;
  buildings: Record<string, Record<string, unknown> & { name: string }>;
  heroes: Record<string, { skills: string[] }>;
  skills: Record<string, { name?: string; desc?: string }>;
};

const ROLE: Record<string, string> = {
  rifleman: '基本遠程步兵，數量最多。',
  assault: '快速近戰，打建築加成 1.5 倍。',
  heavy: '慢、耐打、遠程重火力。',
  commander: '英雄：集結（範圍增益）與砲擊（指定區域）。',
  vanguard: '英雄：衝鋒與防護，近戰坦克。',
  hq: '主堡，3×3 格，被摧毀就輸。生產步兵。',
  barracks: '兵營，3×2 格，生產部隊。',
  collector: '採集點，2×2 格，蓋在資源上提高收入。',
  tower: '防禦塔，2×2 格，會自動攻擊範圍內的敵人。',
};

const BRIEF: Record<string, string> = {
  grim: `「未來戰爭」套組（第一版統一風格）：
- 背景：陰暗、工業化的未來戰爭（使用者說先用最初類似戰錘的方向），但全部是原創設計，不使用任何既有作品的徽記、頭盔或角色。
- 共用調色盤：槍鐵灰、深鋼、黃銅鑲邊、橄欖布料、皮革、羊皮紙、淡青色鏡片光、橘色噴口光；建築加混凝土。
- 隊伍色放在大面積：頭盔、肩甲、胸甲（指揮官是整件大衣），戰場上 40px 也看得出是哪一方。其他顏色避開藍、紅、黃、綠。
- 同一副骨架（腰、身體、頭、上下臂、上下腿），同一套走路與呼吸動作；體型用寬度（bulk）與身高變化區分兵種。
- 頭盔家族：步兵防毒面具（兩個圓鏡片＋呼吸器）、重甲的封閉頭盔（一條發光細縫）、軍官的大簷帽。
- 開火時槍口有閃光（骨架 scale 從 0 長出來再縮回）。`,
  waste: `「廢土拾荒」套組：照使用者提供的設定稿「同世界觀 A｜廢土拾荒軍團」逐段做出（和未來戰爭同一副骨架與動作，只換材質語言：鏽蝕鋼板、拼裝零件、布條、單邊隊伍色護肩與斜背帶）。`,
  bugs: `「外星蟲族」套組：照設定稿「異世界 C｜外星蟲族」逐段做出。完全不同的身體：多足昆蟲骨架（兩段式腳、交替步態）、甲殼、骨刺、囊袋與膜；隊伍色在大片甲殼上，酸液青綠只用在發射口與核心。`,
  mixed: `「混搭」套組：第一版，各角色照不同參考圖做（紙紮、哥布林、低多邊形、只有文字），用來測試能做到什麼程度，風格沒有統一。`,
};

const lines: string[] = [];
lines.push('# proxy-war 模型資料包（給其他 AI 參考）', '');
lines.push('這份檔案由 `npm run art:pack` 產生，內容和遊戲裡角色編輯器「請 Claude 做」送出的說明相同。');
lines.push('用法：把「給 AI 的說明」整段貼給 AI，再加上要改的模型資料和你的要求；請它回傳完整的模型 JSON，貼回編輯器的「完整資料」→「套用」。', '');
lines.push('## 給 AI 的說明', '', '```text', PROMPT_INTRO, '', FORMAT, '```', '');
lines.push('## 遊戲裡的大小', '');
lines.push('- 戰場上一格約 34～48 像素；步兵約 1 格高，建築照格數。斜角視角是仰角 50°，地面壓扁成 sin 50°。');
lines.push('- 每個模型會烘成 8 個方向 × 待命 4、走路 6、攻擊 6 格 × 各隊顏色的圖片，風格可以是卡通描邊、低多邊形或像素（同一份資料）。');
lines.push('- 戰場上看得到的是輪廓、比例、隊伍色和一兩個招牌特徵；小細節看不到。', '');
for (const set of MODEL_SETS) {
  lines.push(`## 套組：${set.name}`, '', BRIEF[set.id] ?? '', '');
  for (const [kind, models] of [['units', set.models.units], ['buildings', set.models.buildings]] as const) {
    for (const [id, def] of Object.entries(models)) {
      const c = kind === 'units' ? content.units[id] : content.buildings[id];
      const stats = c ? Object.entries(c).filter(([k]) => ['hp', 'damage', 'range', 'speed', 'radius', 'w', 'h', 'cost'].includes(k)).map(([k, v]) => `${k} ${String(v)}`).join('、') : '';
      const hero = content.heroes[id]?.skills.map((s) => content.skills[s]?.name ?? s).join('、');
      lines.push(`### ${c?.name ?? id}（${id}）：${def.name ?? ''}`, '');
      lines.push(`- 角色：${ROLE[id] ?? ''}${hero ? `技能：${hero}。` : ''}`);
      if (stats) lines.push(`- 數值：${stats}`);
      lines.push(`- 零件 ${def.parts.length} 個；動作：${Object.keys(def.anims ?? {}).join('、')}`, '');
      lines.push('```json', JSON.stringify(def), '```', '');
    }
  }
}
lines.push('## 套組怎麼產生的', '');
lines.push('「未來戰爭」「廢土拾荒」「外星蟲族」各用一支 Python 程式組出來（共用骨架、身體與動作的函式在 gen_grim.py），想整套改風格時改程式最快：', '');
for (const f of ['gen_grim.py', 'gen_waste.py', 'gen_bugs.py']) {
  lines.push(`### ${f}`, '', '```python', readFileSync(`prototypes/character-lab/${f}`, 'utf8').trimEnd(), '```', '');
}
writeFileSync('docs/art-pack.md', lines.join('\n'));
console.log(`docs/art-pack.md: ${lines.length} lines`);
