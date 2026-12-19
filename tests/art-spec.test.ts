import { describe, expect, it } from 'vitest';
import { parseSpec } from '../src/art/spec';

const NAMES = { rifleman: '步槍兵', assault: '突擊兵', hq: '主堡' };

describe('parseSpec (設定稿)', () => {
  it('splits sets and sections, keeping shared rules and each set brief', () => {
    const text = `# 設計稿
## 共通製作約束
- 人物 1.2–1.8 高

# 世界 A｜廢土
**palette：** 鏽蝕鋼板

#### 拾荒步槍手（對應 \`rifleman\`）
- 造型：防毒面具
---
#### 堡壘（對應 \`hq\`）
- 3×3

# 世界 B｜蟲族
#### 噴射蟲 (rifleman)
- 細長節肢
#### 突擊兵
- 鐮刃

## 檢查清單
1. 不要自行發明欄位`;
    const p = parseSpec(text, NAMES);
    expect(p.sets.map((s) => s.title)).toEqual(['世界 A｜廢土', '世界 B｜蟲族']);
    expect(p.sets[0]!.brief).toContain('鏽蝕鋼板');
    expect(p.sets[0]!.sections.map((s) => s.key)).toEqual(['rifleman', 'hq']);
    expect(p.sets[0]!.sections[0]!.text).toContain('防毒面具');
    expect(p.sets[1]!.sections.map((s) => s.key)).toEqual(['rifleman', 'assault']);
    expect(p.common).toContain('1.2–1.8');
    expect(p.common).toContain('不要自行發明欄位');
    expect(p.common).not.toContain('鐮刃');
  });

  it('treats a brief without set headings as one set', () => {
    const p = parseSpec('#### 步槍兵\n長槍\n#### 主堡\n高塔', NAMES);
    expect(p.sets).toHaveLength(1);
    expect(p.sets[0]!.sections.map((s) => s.key)).toEqual(['rifleman', 'hq']);
  });
});
