# 內容包（content pack）

v0.12 起，單位、建築、英雄、技能、天賦和經濟規則都不在程式碼裡，而是一個 JSON 檔：`content/default.json`。之後的資料編輯器、AI 修改內容、自訂對局，都是在讀寫這個格式。

## 原則

- **檔案裡的時間一律用秒，距離用格。** 引擎內部用 tick（每秒 20 個），載入時才換算，寫內容的人和 AI 不用管 tick。
- **id 是小寫英文、數字、底線**（例如 `rifleman`、`arty_fast`），顯示名稱放在 `name`。
- **互相引用一定會被檢查**：兵營生產的單位要存在、英雄的技能要存在、天賦要改的是英雄或它的技能……錯誤會列出 JSON 路徑（例如 `buildings.barracks.produces[1]: unknown unit "scout"`），人和 AI 都能照著改。
- **同一份內容＝同一個雜湊**（不受排版、`$schema` 影響）。重播檔記下雜湊；用的不是預設內容時，整份內容也存進重播檔，任何人都能重現那一局。內容被改過、雜湊對不上，重播會拒絕播放，不會默默播出另一局。
- 內容只能用引擎已有的機制組合。技能有四種 `kind`：三種寫死的（`buff` 範圍增益、`strike` 延遲範圍打擊、`dash` 衝向單位），和 `effects`（用效果積木自由組合子彈、拋物、範圍、傷害、補血、擊退、狀態、衝刺，見 `docs/skills.md`）。積木以外的新效果仍要寫程式。

## 結構

| 欄位 | 說明 |
|---|---|
| `id`、`name`、`version`、`notes` | 內容包本身的資訊 |
| `economy` | 開局資源、主堡收入、每座採集點收入、人口上限、佇列上限 |
| `capture` | 佔領圈半徑、一個單位佔領要幾秒、最多幾個單位的速度可疊加 |
| `buildRadius`、`zoneRadius` | 主堡周圍、已佔領據點周圍可以蓋建築的半徑 |
| `pointHeal` | 可選：己方據點範圍內，離開戰鬥 `calm` 秒的單位每秒回 `perSecond` 點血 |
| `startUnits` | 開局送的單位 |
| `units` | 單位：血量、傷害、射程、攻擊間隔、速度、視野、碰撞半徑、價格、生產時間、人口；可選 `vsBuildings`（對建築倍率）、`fromTowers`（受塔傷害倍率）、`hero`（英雄的身體） |
| `buildings` | 建築：尺寸（整數格）、血量、視野、價格、建造時間、`produces`、`buildable`；恰好一棟 `main: true`（主堡；有陣營時每個陣營一棟）；可選 `attack`（防禦塔）、`heal`（治療型建築，`calm`＝多久沒受傷才開始治療；預設內容沒有） |
| `skills` | 技能：`kind`、`target`、施放距離、冷卻、幾級解鎖、數值 `p`；`kind: "effects"` 的技能用效果積木組成（`effects`、選填 `windup`；`p` 裡的時間保持秒數，其他種類的 `duration`、`delay` 載入時換成 tick），見 `docs/skills.md`；`content.schema.json` 依積木種類 `do` 列出各自的欄位 |
| `units.*.cone` | 選填（v0.33）：`{ angle, range, near }`，只看得到面向的扇形（角度、距離）和身邊 `near` 格，岩石擋視線；沒有就是半徑 `sight` 的圓 |
| `skills.*.weapon` | 選填（v0.33）：`true` 表示是武器（跟隨視角按住開火、和其他武器切換）；模擬裡和一般技能一樣 |
| `statuses` | 選填（v0.31）：狀態，例如暈眩、緩速；effects 技能用 `status` 積木給 |
| `props` | 選填（v0.31）：障礙物，例如石堆、掩體；擋路也擋技能子彈，打得壞（v0.36 `unbreakable: true` 打不壞，例如任務的閘門；v0.43 `onBreak`：打破時在中間執行的效果積木，例如燃氣瓶的爆炸，範圍用 `who: "all"` 敵我都傷；v0.44 `nest: true`：小隊任務的蟲巢，波次從它出來，打掉就停） |
| `grounds` | 選填（v0.45）：地表外觀，只影響畫面。見下方「地表」。障礙物的 `creep: { ground, radius }`：站著時周圍這麼多格變成那種地表（蟲巢的肉質），打掉就消失 |
| 單位的 `creature` | 選填（v0.39）：小隊闖關的怪物行為（`kind`：`swarm`、`spitter`、`lurker`、`hunter`，與各自的參數），見 `docs/squad.md`「蟲群」（v0.40：`lurker` 的參數改為 `trigger`、`sense`）。`tip`（v0.60）：第一次遇到時給玩家看的一句話，顯示在戰役簡報的卡片上（`content/campaign.json`，見 `docs/squad.md`「戰役」） |
| `talents` | 天賦：一組 `mods`，每個是 `{ on: "hero" 或技能 id, key, add 或 mul }` |
| `heroes` | 英雄：技能（依欄位順序）、各等級的天賦（二選一；v0.63 起也可以三選一）；key 必須是一個 `hero: true` 的單位 |
| 技能的 `anim` | 選填（v0.63）：只影響畫面，施放時播放施放者模型的哪一段動作（沒寫就用和技能同名的那一段） |
| 技能的 `color` | 選填（v0.64）：只影響畫面，這個技能的子彈、爆炸、瞄準標記的顏色（`#rrggbb`）。推線的英雄每個技能一種顏色；避開紅色（紅色留給「敵人的危險範圍」） |
| 技能的 `look` | 選填（v0.64.1）：只影響畫面。`beam`＝這一發畫成沿著整條彈道的光束，寬度就是打得到的寬度（子彈寬 0.3 以上本來就這樣畫）；`flame`＝扇形畫成一道翻滾的火焰（火焰噴射器）。 |
| `heroRules` | 等級經驗表、成長率、經驗規則、復活時間、自動選英雄時間；`noRoll: true`（v0.64，推線）：沒有共用的翻滾，`roll` 指令回 `SKILL_LOCKED` |
| `factions` | 選填（v0.60）：陣營。見下方「陣營」 |
| `units.*.splash` | 選填（v0.60）：`{ radius, mult }`，濺射：打中目標時，目標周圍 `radius` 格內的其他敵方單位也受 `mult` 倍傷害（建築不受影響） |
| `buildings.*.income` | 選填（v0.60）：每秒收入。主堡寫了就取代 `economy.baseIncomePerSec`；採集點寫了就取代 `economy.pointIncomePerSec` |
| `buildings.*.hatch` | 選填（v0.60）：`{ every, max, perPoint?, start? }`，幼體池。見下方「幼體池」 |
| `units.*.text`、`buildings.*.text`、`factions.*.text` | 選填（v0.60）：給 AI 看的一句英文說明，印在規則文字裡；不影響遊戲 |

### 陣營（`factions`，v0.60）

```jsonc
"factions": {
  "human": { "name": "人類", "text": "…" },
  "swarm": { "name": "蟲族", "startUnits": ["grub", "grub", "grub", "grub"], "text": "…" }
},
"buildings": { "swarm_hive": { "main": true, "faction": "swarm", … }, "biomass_node": { "collector": true, "faction": "swarm", … } },
"heroes": { "broodmother": { "faction": "swarm", … } }
```

- `factions` 只列陣營本身：名稱、開局單位（沒寫就用最外層的 `startUnits`）、給 AI 的一句說明。第一個是預設陣營。
- **建築和英雄自己標明屬於哪個陣營**（`faction`，沒寫就是第一個陣營）。這樣複製、改名、刪除一筆內容時不會留下過期的清單。陣營的兵種不用列：就是它的建築 `produces` 的那些。
- 每個陣營要剛好有一座自己的主堡（`main: true`），所有主堡的寬高要一樣（地圖的起點是照主堡大小留的）。
- 玩家只能蓋自己陣營的建築（別的回 `NOT_BUILDABLE`）、選自己陣營的英雄（別的回 `BAD_HERO`）；沒選英雄時給的是自己陣營的第一位。
- 沒有 `factions` 的內容包：自動當成一個陣營，包含全部建築和英雄，和以前完全一樣。
- 一局裡每個座位的陣營在開局決定（`createGame({ factions: ["human", "swarm"] })`，沒給就全部是第一個陣營）；重播檔、房間、協定都帶著（`docs/protocol.md`）。
- 預設內容的兩個陣營、數值與平衡量測見 `docs/factions.md`。

### 幼體池（`buildings.*.hatch`，v0.60）

有 `hatch` 的建築（預設內容：蟲族的主巢）不排隊生產，而是花幼體成批孵化：

- 玩家有一個幼體池，開局 `start` 隻。這座建築和每個有收入的據點，每 `every` 秒各補 1 隻；上限是 `max` ＋ 每個有收入的據點 `perPoint`。
- 下令生產時扣幼體（單位的人口數，至少 1），不夠回 `NO_LARVAE`；不受生產佇列上限限制。
- 每顆卵各算各的時間、同時孵化：池裡有 6 隻幼體就能 6 隻一起出來。取消會退還資源和幼體。
- 沒有 `hatch` 的建築就是原本的排隊生產。


### 隊員台詞（`content/lines.json`，v0.47.3）

小隊闖關裡隊友自己開口時（頭上的對話泡泡）說的話：情況 id → 隊員名稱（`獵鷹`、`山貓`、`烏鴉`，或 `*` 任何人）→ 台詞列表，遊戲隨機挑一句；某人沒有自己的那組就用 `*`。每句最多 16 個字。情況的意思寫在 `src/client/lines.ts` 的 `SITUATIONS`。檢查：`npm run pack:check -- lines content/lines.json`。

### 地表（`grounds`，v0.45）

遊戲用配方即時畫出地面，沒有圖檔。關卡用 `ground`（`docs/squad.md`「關卡檔」）決定哪裡是哪一種；沒有指定的地圖都是內建沙地。

```json
"metal": {
  "name": "金屬地板",
  "base": "#737880",
  "patches": ["#6a6f77", "#7e838a"],
  "pattern": { "kind": "plates", "size": 2, "color": "#50555c", "light": "#8f959c" },
  "marks": [{ "kind": "scratch", "color": "#a3a9b0", "density": 0.3, "size": 0.15 }]
}
```

- `base`：底色。`patches`：最多 4 種顏色的大塊柔和斑塊（磨損、髒污）。
- `pattern`（選填，一種）：`plates` 金屬板（`size` 格一塊，有 `light` 時加亮邊與四角鉚釘）、`grate` 格柵、`cells` 有機細胞紋、`stripes` 斜條紋（警示區）。
- `marks`（最多 8 種）：散落的痕跡，`density` 是每格幾個（0～3），`size` 是格數。種類：`speck` 小點、`tuft` 草叢、`pebble` 小石、`crack` 裂縫、`stain` 汙漬、`rivet` 鉚釘、`bubble` 氣泡、`vein` 血管紋、`scratch` 刮痕。
- 顏色一律 `#rrggbb`；不要用接近隊伍色（藍、紅、黃、綠）的鮮豔顏色當大面積底色。

逐欄說明與範圍在 `content/content.schema.json`。VS Code 開 `content/*.json` 時會依它提示欄位和說明。

## 工具

```bash
npm run content:validate                     # 檢查 content/default.json
npm run content:validate -- my-pack.json     # 檢查自己的內容包，列出所有問題與路徑
npm run server -- --content my-pack.json     # 用自訂內容開伺服器（先檢查，有錯就不啟動）
```

## 內容編輯器

主選單「內容編輯器」：

- 左邊是規則（內容包、開局與建造、經濟、佔領、英雄規則、據點回血）和每張表的每一筆（單位、建築、技能、天賦、英雄）。徽章：黃色＝和預設不同的欄位數，紅色＝錯誤數，「新」＝預設沒有的項目。
- 表單是從 `content/content.schema.json` 產生的：欄位名稱、說明、上下限都來自 schema。內容加新欄位時，只要 schema 寫好說明，編輯器就會出現，不用改編輯器。
- 和預設不同的欄位會標黃、顯示預設值，可以一鍵改回。右側列出所有改動（`units.heavy.hp 280 → 320`）。
- 即時驗證（和 `content:validate` 同一套），錯誤顯示在對應欄位，右側可以跳過去。
- 複製一筆成新 id、刪除（會顯示還有哪裡引用它）、復原與重做。
- 「JSON…」：整份內容的 JSON，可以直接改或貼上別人、AI 給的內容包。匯入、匯出（複製或下載檔案）。
- 「試玩這份內容」：用目前的地圖開一局。之後的「重新開始」「新地圖」都沿用這份內容，直到回到預設。
- 「影響測試…」：腳本 bot（均衡、速攻，兩種座位順序）用預設內容和目前內容各打一組，種子相同，比較勝負、中位時長、每方做了什麼、花在建築的比例。在背景執行緒跑，每種對戰 5 場時大約 20 秒。bot 很簡單，這是方向參考，不是平衡結論。
- 草稿存在瀏覽器裡，關掉再開還在。

AI 改內容仍然是改檔＋驗證：

```bash
npm run content:validate -- my-pack.json
npm run balance -- 10 --content my-pack.json   # 和影響測試一樣的對戰，命令列版
```

## 誰怎麼拿到內容

- 模擬：`createGame({ seed, content })`；每局的內容在 `state.content`，全部規則都從這裡查。
- 客戶端與代理：`observe()` 帶著 `content`；網路上只在 `welcome.map.content` 送一次，之後的觀察不重送。
- MCP：`get_rules` 依這一局的內容產生規則文字；工具描述不寫死數字。
- 腳本 bot 的打法寫的是預設內容的 id（`barracks`、`tower`、`heavy`…）。id 不存在時，改用內容的標記找替代（`collector: true` 的建築、會攻擊的建築、會生產的建築、第一個英雄），找不到就跳過那一步：內容改了 bot 會少做事，不會壞掉。新增的單位 bot 不會主動用；之後的 bot 要改成依能力判斷。

## 還沒做

- 外觀（每個單位長什麼樣）還不在內容包裡，等美術方向決定後加入。
- 觸發器（事件 → 條件 → 動作的腳本，用來做任務、自訂勝利條件）尚未規劃。
