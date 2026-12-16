# 內容包（content pack）

v0.12 起，單位、建築、英雄、技能、天賦和經濟規則都不在程式碼裡，而是一個 JSON 檔：`content/default.json`。之後的資料編輯器、AI 修改內容、自訂對局，都是在讀寫這個格式。

## 原則

- **檔案裡的時間一律用秒，距離用格。** 引擎內部用 tick（每秒 20 個），載入時才換算，寫內容的人和 AI 不用管 tick。
- **id 是小寫英文、數字、底線**（例如 `rifleman`、`arty_fast`），顯示名稱放在 `name`。
- **互相引用一定會被檢查**：兵營生產的單位要存在、英雄的技能要存在、天賦要改的是英雄或它的技能……錯誤會列出 JSON 路徑（例如 `buildings.barracks.produces[1]: unknown unit "scout"`），人和 AI 都能照著改。
- **同一份內容＝同一個雜湊**（不受排版、`$schema` 影響）。重播檔記下雜湊；用的不是預設內容時，整份內容也存進重播檔，任何人都能重現那一局。內容被改過、雜湊對不上，重播會拒絕播放，不會默默播出另一局。
- 內容只能用引擎已有的機制組合。例如技能只有三種效果（`buff` 範圍增益、`strike` 延遲範圍打擊、`dash` 衝向單位），加新的技能種類仍要寫程式。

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
| `buildings` | 建築：尺寸（整數格）、血量、視野、價格、建造時間、`produces`、`buildable`；恰好一棟 `main: true`（主堡）；可選 `attack`（防禦塔）、`heal`（治療型建築，`calm`＝多久沒受傷才開始治療；預設內容沒有） |
| `skills` | 技能：`kind`、`target`、施放距離、冷卻、幾級解鎖、數值 `p` |
| `talents` | 天賦：一組 `mods`，每個是 `{ on: "hero" 或技能 id, key, add 或 mul }` |
| `heroes` | 英雄：技能（依欄位順序）、各等級的二選一天賦；key 必須是一個 `hero: true` 的單位 |
| `heroRules` | 等級經驗表、成長率、經驗規則、復活時間、自動選英雄時間 |

逐欄說明與範圍在 `content/content.schema.json`。VS Code 開 `content/*.json` 時會依它提示欄位和說明。

## 工具

```bash
npm run content:validate                     # 檢查 content/default.json
npm run content:validate -- my-pack.json     # 檢查自己的內容包，列出所有問題與路徑
npm run server -- --content my-pack.json     # 用自訂內容開伺服器（先檢查，有錯就不啟動）
```

## 誰怎麼拿到內容

- 模擬：`createGame({ seed, content })`；每局的內容在 `state.content`，全部規則都從這裡查。
- 客戶端與代理：`observe()` 帶著 `content`；網路上只在 `welcome.map.content` 送一次，之後的觀察不重送。
- MCP：`get_rules` 依這一局的內容產生規則文字；工具描述不寫死數字。
- 腳本 bot 仍假設預設內容的 id（`barracks`、`collector`、`heavy`…）。換成完全不同的兵種時，bot 會少做事但不會壞掉；之後的 bot 要改成依能力（會生產、會收入、會攻擊）判斷。

## 還沒做

- 地圖（地形、據點位置）仍由種子產生，還不是內容的一部分。地圖編輯器會把地圖也變成資料。
- 外觀（每個單位長什麼樣）還不在內容包裡，等美術方向決定後加入。
- 觸發器（事件 → 條件 → 動作的腳本，用來做任務、自訂勝利條件）尚未規劃。
