製作：設計代理 C（蟲族規格）｜2026-12-24

# RTS 蟲族陣營：定案規格（人族 vs 蟲族）

結論：第一版蟲族**全用現有欄位**，程式只做陣營管線和建築的 `income`。Grok 稿照抄明顯偏弱（收入少 17%、兵又差），數值已改；鑽地、進化室、減速、擊退延後。

## 1. 內容包怎麼表達陣營

```jsonc
"factions": {
  "human": { "name": "人類", "hq": "hq", "buildings": ["collector","tower","barracks"],
             "heroes": ["commander","vanguard"], "startUnits": ["rifleman","rifleman","rifleman"] },
  "swarm": { "name": "蟲族", "hq": "hive", "buildings": ["biomass_node","spine_tower","brood_den"],
             "heroes": ["broodmother","hunter_hero"], "startUnits": ["grub","grub","grub","grub","grub"] }
},
"buildings": {
  "hive": { "main": true, "income": 4, "produces": ["grub","acid_spitter"] },
  "biomass_node": { "collector": true, "income": 5, "heal": { "radius": 5, "perSecond": 2, "calm": 0 } }
}
```

- 兵種不用列，由 `produces` 推出。收入寫在建築的 `income`（選填，沒寫用 `economy`），不需要經濟覆寫。
- 相容：舊包沒有 `factions`，`compile.ts` 自動補一個陣營（唯一的 `main`、全部 `buildable`、全部英雄、頂層 `startUnits`）。`createGame({ factions })` 沒給就全員第一個陣營，鏡像不變。各陣營主堡寬高必須相同。
- id 不可和 `squad.json` 撞名（疊加是整筆取代），所以用 `tunneler`、`hunter_hero`、`acid_spitter`。

- 要動（內容）：`types.ts`（`FactionDef`、`income`）、`compile.ts:196`（`main` 改成每陣營一個）、`content.schema.json`。
- 模擬：`defs.ts` 加 `factionOf`、`isMain`；`game.ts:73,76,152`；`commands.ts:300,455` 與選英雄；`economy.ts:52`；`heroes.ts:130,318`；`units.ts:113`；`observe.ts:347` 加雙方陣營。
- 其他：`scripted.ts`、`command.ts:116`、`situation.ts`（收入與主堡四處）、`bridge.ts:563`、`hud.ts:220`（建造鈕寫死三種）、`main.ts:458` 選單、`room.ts:113`、重播檔。內容編輯器第一版只原樣保留 `factions`。

## 2. 蟲族數值（生命／傷害／射程／速度／價格／生產秒數／人口）

Grok 稿沒寫攻擊間隔，這裡補上（算它的效率時假設 0.8 與 1）。視野／半徑：幼蟲 5／0.26、酸噴 7／0.3、甲殼 6／0.45、鑽地 6／0.3。

| 兵種 | 數值 | 其他欄位 | 對 Grok 稿 |
|---|---|---|---|
| 幼蟲兵 `grub` | 60／8／0.5／3.4／35／5／1 | 間隔 0.7 | 修改：45 太貴 |
| 酸噴蟲 `acid_spitter` | 90／12／5.5／2.3／65／9／1 | 間隔 1 | 採用；減速延後 |
| 甲殼蟲 `shellbug` | 320／20／0.8／2.2／130／13／2 | 間隔 1、`fromTowers` 0.5、`vsBuildings` 1.5 | 修改：要能拆塔 |
| 鑽地蟲 `tunneler` | 110／16／0.6／3.8／80／10／1 | 間隔 0.9、`vsBuildings` 2 | 修改：先當快速拆家兵 |

| 建築 | 數值 | 對 Grok 稿 |
|---|---|---|
| 主巢 `hive` | 同主堡，收入 4 | 採用 |
| 育成巢 `brood_den` | 同兵營，產甲殼蟲、鑽地蟲 | 採用，改名 |
| 生物質節點 `biomass_node` | 耐久 300、2×2、120／20 秒，資料見上 | 修改：收入 3.5 → 5 |
| 刺塔 `spine_tower` | 同防禦塔，改成 12 傷害／0.6 秒 | 採用；擊退延後 |

| 英雄 | 技能（全用現有積木；括號是冷卻秒） |
|---|---|
| 母蟲 `broodmother` 500／14／5.5／2.4 | `mend_pulse`：buff，半徑 6、6 秒、`regen` 10（30）；`bile_burst`：lob → 範圍友軍 heal 60 ＋ 敵軍 damage 40（25，3 級） |
| 獵殺者 `hunter_hero` 600／32／0.6／3.5 | `pounce`：dash，傷害 70（14）；`roar`：自身範圍 4 → 狀態 `cowed`（`damageMult` 0.7、5 秒）（30，3 級） |

| Grok 的機制 | 表態 | 成本 |
|---|---|---|
| 節點回血光環 | 採用 | 零：`BuildingDef.heal` 已有，`calm: 0` 就是戰鬥中回血 |
| 甲殼正面減傷 | P1（小） | `armourMult` 只讀 `creature.armor`；加 `UnitDef.armor`，面向用 `fx/fy` |
| 幼蟲死亡爆炸 | P1（小） | `creatureFell` 限闖關，通用化成 `UnitDef.onDeath` |
| 酸液減速、刺塔擊退 | P1（小） | 一般攻擊與塔只會扣血，要加 `onHit: Effect[]` |
| 鑽地 | 先不做（中～大） | `burrowed` 是整隻不動、行為只在闖關；要新指令、視野規則、手機按鈕 |
| 進化室 | 先不做（中） | 沒有研究指令與全軍加成 |
| 加速生產、母蟲復活較慢、殘留 8 秒 | 不做 | 都要新規則 |

## 3. 算術

成本效率＝生命×每秒傷害×(100÷價格)²÷1000；人口效率把價格換成人口×100。

| 兵種 | 每秒傷害 | 成本效率 | 人口效率 |
|---|---|---|---|
| 步槍兵／突擊兵／重裝兵 | 10／22.5／16 | 2.8／6.4／2.3 | 1.0／3.2／1.1 |
| Grok：幼蟲／甲殼 | 11.3／14 | 3.9／2.5 | 0.8／0.9 |
| 定案：幼蟲／酸噴／甲殼／鑽地 | 11.4／12／20／17.8 | 5.6／2.6／3.8／3.1 | 0.7／1.1／1.6／2.0 |

5 分鐘累計資源（據點於 60／100／150／220 秒起付錢，扣建築費）：

| 據點數 | 人類 | 蟲族（主巢 4、節點 5） |
|---|---|---|
| 0／1／2／4 | 1800／2660／3360／4080 | 1500／2555／3410／4270 |

回本：採集點 25 秒，節點 24 秒（多蓋 5 秒、耐久少 100）。

稿子的失衡與修正：
1. 收入（4、3.5）不管幾點都少約 17% → 改成 0～1 點落後、2 點起領先，逼蟲族擴張。
2. 幼蟲兵 45 只是比較差的突擊兵 → 35：同價兩隻仍小輸一隻突擊兵、吃兩倍人口，但贏步槍兵。
3. 減速加散兵後退：突擊兵 3.5×0.55＝1.9 追不上 2.3，近戰全滅 → 拿掉。
4. 沒有拆塔兵；平衡紀錄裡不出重裝兵的一方對塔只贏 5～13% → 甲殼蟲兩隻 20 秒拆一座塔。
5. 鑽地蟲 2.8 比突擊兵慢，繞不了 → 3.8。
6. 滿人口：8 甲殼＋8 酸噴＋6 幼蟲＝生命 3640、每秒傷害 325；10 重裝＋10 步槍＝3800、260，接近。

## 4. 平衡驗證

- `impact.ts` 的 `MATCHUPS` 加 2 種人族風格 × 3 種蟲族風格 × 座位互換，各 20 個種子。
- 目標：蟲族整體勝率 45～55%；「蟲族挑最好的風格、人族挑最剋它的」那格 40～60%；無結果 5% 以下；時長中位數 5～9 分。鏡像的穩健對速攻本來就 87%，不要求每格都進區間。
- 蟲族腳本風格：**蟲海**（幼蟲＋酸噴，不蓋育成巢，10 隻就推）、**擴張**（同時佔 3 點、每點補刺塔、母蟲）、**甲殼推進**（30 秒育成巢、甲殼＋酸噴）。
- `scripted.ts`：`planIds` 只看自己陣營；寫死的 `heavy` 改成挑人口最大的；`heroOrders` 補 effects 技能。
- 新測試 `tests/faction-duel.test.ts`：等價兩群空地對打 12 組，沒有兵種全勝或全敗。

## 5. 給 AI 的文字

單位、建築加選填的 `text`（英文一句，`rulesText` 印出來）。範例：

- `FACTION: you are swarm, enemy is human. Hive pays 4/s, each biomass_node 5/s (human: 5 and 4): below 2 paying points you are behind; expand first.`
- `biomass_node: point income; heals your units within 5 tiles 2 hp/s even in combat; fragile. Versus swarm: attack the node first.`

工具說明：`build` 的建築 id 改成「自己陣營的」，開局工具加 `faction`。

## 6. 畫面與手機

- 向量畫面：`lookOf` 依能力自動畫，不用改；P1 再加蟲族輪廓。
- 模型畫面：不用新模型。`src/art/models/creatures/`（swarmer、spitter、burrower、hunter）與 `models/bugs/`（heavy、commander、四個建築）剛好對上十個 id；`bake.ts` 的 `set()` 寫死九個人族 id，要改成查表（P1）。
- 手機：人口上限同為 30；選單加「你的陣營／對手陣營」，預設人類對人類。

## 優先順序

- **P0（約 4.5 小時）**：陣營管線與 `income`；蟲族資料與天賦；腳本 bot；選單、建造鈕、戰況文字；對打測試與一次 `npm run balance`。
- **P1**：`UnitDef.armor`、`onHit`、`onDeath`、蟲族輪廓與模型對應、編輯器陣營頁。
- **先不要做**：鑽地、進化室、陣營專屬人口上限。
- 要問使用者：「主巢少 1、節點多 1」當種族的經濟差異可以嗎。

## 最可能出錯的 3 件事

1. **漏改 `content.hq`**（17 處）：開局即敗或英雄無法復活。驗證：人對蟲、蟲對蟲各跑 3 個種子到結束；`symmetry.test.ts` 加蟲族鏡像。
2. **節點回血讓蟲族據點推不動**（腳本不會先打節點）。驗證：`balance` 的無結果比例與時長；超標就把 `perSecond` 降到 1.5。
3. **幼蟲海前 3 分鐘淹死人族**。驗證：蟲海對兩種人族風格的勝率與時長；超過 60% 就調成 40 元或 6 秒。
