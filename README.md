# proxy-war

一款讓 AI 能輕易接入的即時戰略遊戲。你可以自己玩，也可以把預先調教好的 AI 送上戰場，用它的打法風格替你打代理戰爭。

所有 AI 都只能透過固定上限的觀察與行動介面作戰，再強的算力也不能換成暴力操作，只能換成更好的策略。

> 開發代號，正式名稱待定。目前進度：委派給 AI（v0.17）、內容編輯器（v0.16）、瀏覽器 LLM 對戰（v0.15）、地圖編輯器（v0.14）待驗收。

## 怎麼玩（不用安裝任何東西）

- **在 Claude 裡打開遊戲**：主選單選「開始遊戲」對電腦，「和 Claude 對戰」或「看 AI 對打」讓 Claude 用你的 Claude 訂閱上場。戰場太小時按右上角「全螢幕」。
- **在 Claude 對話裡指揮**：主選單選這一項，照畫面下載擴充套件、拖進 Claude 桌面版，在新對話說「我們來打一局 proxy-war」。
- **遇到問題**：主選單或對局選單（F10）的「回報問題」，複製後貼給任何 AI，它就能判斷原因。

給開發者的內容（命令列伺服器、主機程式、自己設定 MCP、其他 AI 服務）在下面的「開發」和 `docs/`。

## 目前功能（v0.26.0）

- 一般玩家不用終端機、不用改設定：主選單直接開「和 Claude 對戰」「看 AI 對打」（Claude 對 Claude 或對電腦，用 Claude 訂閱）、「在 Claude 對話裡指揮」（擴充套件下載與步驟）；全螢幕；頂部列顯示每一方誰在控制、在做什麼，需要你動作時畫面下方直接說怎麼做（失敗後可「再試一次」）；「回報問題」一鍵複製狀況給 AI 判斷；看 AI 對打預設全圖；畫面上不出現開發用語（瀏覽器走查自動檢查）

- 在 Claude 裡也能存檔：地圖、內容包、重播用「存成檔案」（手機上是分享選單）；重播可以從檔案載入。地圖、內容編輯器有手機版面，地圖可以用手指畫（雙指移動與縮放）
- 手機可玩：觸控操作（點選、點地面下令、單指拖曳移動畫面、雙指縮放、按住拖曳框選、全選部隊），主選單、頂部列、指令卡依螢幕大小與方向調整
- 內建戰術：單位自己集火血最少的敵人、血少退回據點回血再回去；新的「駐守」指令（G）守住地點或據點。指揮者（人、LLM）下戰場層級的指令就好（`docs/design.md`「決策分層」）
- 用 Claude 訂閱對戰（手機也行）：在 Claude 裡開遊戲時，「LLM 對戰」和委派分隊可以選「Claude（你的 Claude 訂閱）」，不用 API key（`docs/mcp.md`）
- Claude 桌面版擴充套件（`proxy-war.mcpb`）：用你的 Claude 訂閱讓 Claude 當紅軍；不用裝 Node、不用開伺服器，說一聲「打一局」就在瀏覽器開好對局（`docs/mcp.md`）
- 主選單：標誌、背景播放一場 bot 對戰；從這裡開始遊戲（選陣營、對手、地圖、內容）、線上對戰、LLM 對戰、看重播、地圖與內容編輯器、設定。對局中頂部只留戰鬥用的資訊，其餘收在選單（F10，或沒選東西時按 Esc）
- 線上對戰：一台主機同時開多個房間；主選單「線上對戰」輸入主機位址，建立房間（選雙方是人、腳本 bot 或 AI 代理，帶上目前的地圖和內容）或用房號加入、觀戰；從硬碟打開的單檔 HTML 也能連。開主機可以用免安裝的主機程式（Windows、macOS、Linux），雙擊就啟動並列出朋友要輸入的位址（見下方「開主機」）
- 向量風格畫面：單位照碰撞半徑畫、依能力決定外形；開火、受擊、陣亡、爆炸特效；柔和的迷霧邊緣
- 瀏覽器裡的 LLM 對戰：不用 Node，填 Anthropic API key 或本機 LLM（Ollama、LM Studio…）網址，LLM 用和 MCP 相同的工具與預算當紅軍，預設不暫停、AI 定期調整戰略（也可選暫停等 AI）；可親自對戰、看腳本 bot 對 LLM，或 LLM 對 LLM；支援思考型模型（`docs/mcp.md`）
- 委派給 AI：選一群單位交給 LLM 或腳本 bot 當分隊，寫準則、隨時修改、喊話、收回；遊戲不暫停，你同時操作英雄和其他部隊。LLM 對戰也能賽前寫戰略、賽中喊話（`docs/design.md`「人類委派」）
- 內容編輯器：表單改單位、建築、英雄、技能、天賦與經濟，和預設比較、即時驗證、複製刪除、JSON 匯入匯出、一鍵試玩；「影響測試」讓 bot 用預設與修改後的內容各打一組比較（`docs/content.md`）
- 地圖檔與地圖編輯器：畫地形、放據點、對稱編輯、即時驗證（連通、鏡像、據點圈）、匯入匯出、一鍵試玩；`npm run map:validate`；伺服器 `--map`；重播帶自訂地圖（`docs/maps.md`）
- 種子產生的點對稱地圖（95×63、9 個據點），岩石地形
- 三種單位：步槍兵（遠程）、突擊兵（近戰）、重裝兵（重型遠程）
- 主堡、兵營；生產佇列、集結點、建造
- 據點經濟：明確下令佔領，再在據點範圍內蓋採集點才有收入；可加蓋防禦塔、兵營保護；己方據點範圍內離開戰鬥的單位會慢慢回血；範圍內最後一座建築被打掉，據點回到中立；人口上限
- 英雄：開局選一位（指揮官、先鋒），升級、2/4/6 級選天賦、兩個主動技能、陣亡後在主堡復活；資料驅動
- 內容包：單位、建築、英雄、技能、天賦、經濟都在 `content/default.json`，改資料不用改程式；`npm run content:validate` 檢查並列出錯誤路徑；伺服器可用 `--content` 載入自訂內容，重播檔會帶著自訂內容（`docs/content.md`）
- 腳本 bot 對手（穩健／速攻／主代理＋分隊），可觀戰 bot 對 bot；離線版的 bot 也經過閘道、受同樣的預算限制
- 無頭對戰執行器：任何 Controller（`decide(observation) → commands`）都能下場
- 權威伺服器：遊戲只在伺服器跑，客戶端只拿得到自己的視野；AI 代理經 WebSocket 接入，受指令／觀察預算限制（協定見 `docs/protocol.md`）
- MCP 橋接：Claude 桌面版等 MCP 客戶端可直接當指揮官（`docs/mcp.md`）；決策窗口模式讓思考不花遊戲時間
- 多代理指揮架構：主代理把部隊拆成分隊並分配預算比例，子代理只能指揮自己的分隊；一方總預算不因多開代理而增加
- 單位姿態：防守、積極、固守、游擊
- 思考紀錄：AI 下令時的理由與定期的判斷摘要，只有己方看得到；重播可跟著時間軸看
- 戰爭迷霧與敵方建築記憶
- 勝負：摧毀敵方主堡
- 確定性模擬核心：同種子、同指令 → 同結果
- 除錯：暫停／加速、全圖、切換操控方、複製種子、匯出對局、觀看重播（播放／加速／拖曳時間軸／接手繼續玩）

驗收方式見 `docs/acceptance/`。

## 開發

需要 **Node.js 20 或更新版**（建議 22 LTS）。Node 16 裝不起來：Vite、Vitest、esbuild 都要求 18 以上。

只想玩、不想裝環境：直接用瀏覽器打開單檔版 `dist-single/index.html`（`npm run build:single` 產生），不需要伺服器。

| 指令 | 用途 |
|---|---|
| `npm install` | 安裝依賴（需要連得到 npm registry） |
| `npm run dev` | 本地開發，瀏覽器開 Vite 顯示的網址 |
| `npm test` | 單元測試 |
| `npm run check` | 型別檢查＋測試＋建置 |
| `npm run build:single` | 單檔試玩版 `dist-single/index.html` |
| `npm run replay -- replay.json` | 從重播檔重建對局 |
| `npm run content:validate` | 檢查內容包 |
| `npm run balance -- 10 --content 檔案.json` | bot 對戰調查（可指定內容包、`--map` 地圖） |
| `npm run map:validate` | 檢查 `maps/` 下的地圖 |
| `npm run map:new -- --seed 5 --out maps/x.json` | 從種子產生一張地圖當起點 |
| `npm run server -- --lobby` | 只開大廳的主機，房間在網頁上建立 |
| `npm run server -- --p0 human --p1 bot:balanced` | 主機加一個命令列房間（房號 MAIN），瀏覽器開 http://localhost:8787 直接進去 |
| `npm run package:host` | 打包免安裝主機程式到 `dist-host/`（Windows、Linux；`-- --native` 打包這台的作業系統） |
| `npm run agent -- --seat 1 --style rush` | 用 WebSocket 接上一個代理 |
| `npm run build:mcp` | 打包 MCP 橋接 `dist-mcp/proxy-war-mcp.mjs`（內含遊戲頁面） |
| `npm run package:mcpb` | Claude 桌面版擴充套件 `dist-mcpb/proxy-war.mcpb` |

### 開主機

和朋友對戰時，其中一人開主機，其他人連進去：

1. 開主機的人執行主機程式：GitHub 的 Actions →「Host executables」→ 最新一次執行 → Artifacts，下載自己作業系統的版本（Windows 是 `proxy-war-host-win-x64.exe`），雙擊。或是有 Node 的話 `npm run server -- --lobby`。
2. 視窗會列出「朋友：http://192.168.x.x:8787」。Windows 第一次會跳防火牆詢問，要按允許，朋友才連得進來。瀏覽器會自動打開大廳。
3. 朋友用瀏覽器開那個網址，或在單檔 HTML 主選單的「線上對戰」輸入 `192.168.x.x:8787`，加入房間。

限制：要在同一個區網（或主機有對外開埠）；在 claude.ai 開的版本不能連 http 主機。Windows、macOS 可能會警告「未知的發行者」，因為主機程式沒有簽章。

指令後面不要加註解：Windows 的命令提示字元不認 `#`，會把註解當成參數傳給程式。

## 文件

- `docs/vision.md` — 玩法構想與設計紀錄（持續更新）
- `docs/design.md` — 設計理念、架構、機制
- `docs/milestones.md` — 里程碑與完成條件
- `docs/protocol.md` — 伺服器／代理連線協定
- `docs/mcp.md` — 用 MCP 讓 Claude 等 AI 指揮
- `docs/version-history.md` — 版本紀錄
- `CLAUDE.md` — AI 協作開發規則
