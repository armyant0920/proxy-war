# proxy-war — AI 協作開發說明

這份檔案給接手本專案的 AI（Claude、Claude Code 或其他代理）閱讀。開工前先讀完，並讀 `docs/vision.md`（玩法方向與決策）、`docs/design.md`（架構與機制）與 `docs/milestones.md`。

## 專案是什麼

一款 RTS，重點不是畫面或陣營，而是「讓 AI 能輕易接入、在公平且有上限的規則下打代理戰爭」。
人類可以自己玩、與 AI 協同、指揮多個 AI 代理，或讓 AI 完全代打。詳見 `docs/design.md`。

## 不可違反的架構規則

1. **模擬核心 `src/sim/` 不得依賴 DOM、計時器或任何 I/O。** 它必須能在瀏覽器、Node 伺服器、測試中跑出完全相同的結果。
2. **確定性**：模擬只能用 `src/sim/rng.ts` 的種子亂數；數學只用 `+ - * /`、`Math.sqrt`、`Math.floor/ceil/round/abs/min/max`（IEEE 保證一致）。禁止 `Math.random`、`Math.sin/cos/atan2/pow/exp/log`、`Date`。迭代實體時一律依 id 排序，不依賴 Map/物件的插入順序以外的東西。
3. **所有控制都走指令（`Command`）。** 人類 UI、腳本 bot、LLM 代理都只能送指令，由 `applyCommand` 驗證。沒有任何捷徑可以直接改狀態。
4. **客戶端只能看 `observe(state, playerId)` 的結果。** 不准讀原始 `GameState` 來畫畫面（除錯模式的「全圖」開關例外，且必須明確標示）。這條規則是之後伺服器權威與防作弊的基礎。
5. 遊戲內容（單位、建築、英雄、技能、天賦、經濟）是資料：`content/default.json`（格式見 `docs/content.md`），模擬一律從 `state.content` 查，不要寫死 id 或數字。引擎參數（預算、模式、姿態）在 `src/sim/config.ts`。改內容後跑 `npm run content:validate`。
6. **雙方公平**（對抗模式）：地圖是點對稱的，模擬和 bot 裡任何「平手時選哪一個」的規則都不能依賴絕對方向或 id 先後（例如依 y、x 排序、整數座標落在格線上再取 floor）。需要時用「離地圖中心近」或對第二位玩家反轉。改動移動、尋路、戰鬥、地圖生成後，`tests/symmetry.test.ts` 必須通過。手做地圖用 `symmetry: "point"`，`npm run map:validate` 會檢查這些規則。合作闖關（PvE，玩家一起打電腦控制的怪物）的關卡不需要對稱，但隊友之間的規則一樣不能依 id 先後偏袒某個座位。
7. **代理只能經過 `Gateway`**（`src/gateway/gateway.ts`）：觀察與指令都要扣預算。伺服器內建 bot 也一樣。協定變更要同步更新 `docs/protocol.md`。

## 一般玩家可完成（所有面向使用者的功能的驗收門檻）

一般玩家：有 Claude 訂閱、會用瀏覽器、可能裝了 Claude 桌面版；沒開過終端機、不會改設定檔、不會上 GitHub 找東西、出問題時不會來找開發者。

- 面向使用者的功能，只有在一般玩家能自己完成時才算做完：不能要求他開終端機、改設定檔、到 GitHub 找檔案，或來問開發者。命令列、主機程式、手改設定是開發者工具，只寫在開發者文件與「更多 → 進階功能」。
- 畫面上的說明、狀態與錯誤都用一般人看得懂的話，並說出下一步要做什麼；不能出現空白、一直轉圈或只有英文錯誤碼。技術細節放在「回報問題」的內容裡。
- 驗證：`npm run e2e`（無頭瀏覽器從主選單走每個模式、每種故障注入、掃描畫面上的開發用語，`e2e/plain-words.e2e.ts` 的 `JARGON`）；擴充套件 `node scripts/smoke-mcp.mjs dist-mcp/proxy-war-mcp.mjs --play` 打到分出勝負。大改動交付前，由沒參與開發的代理以一般玩家身分照遊戲內說明走一遍。
- 交給使用者驗收時，每個模式一張步驟清單，每一步都是點按或對 Claude 說一句話。

## 工作流程

- 依 `docs/milestones.md` 進行。使用者說「執行 Mx」時：做到該里程碑的完成條件全部通過、開 PR、回報結果與偏差。
- **分支規則（使用者規定，一律遵守）**：
  - 長期分支只有 `main` 和 `dev`。
  - 開發一律從 `dev` 拉 feature 分支，名稱要有意義：`feature/<做什麼>`（例如 `feature/mobile-touch`），不要亂碼、不要只寫版本號。
  - feature 測試通過（`npm run check`，必要時加上無頭瀏覽器檢查）後，開 PR 合併回 `dev`，然後刪除該 feature 分支。不要讓 feature 一個疊一個。
  - 達到一個開發里程碑時，**先問使用者**是否把 `dev` 合併回 `main`；沒問過不要合併到 `main`。
  - 倉庫已開啟「Automatically delete head branches」（12/25）：feature 分支合併後 GitHub 會自己刪。**所以 `dev` 不能直接當 PR 的來源合併到 `main`（12/25 就這樣把 `dev` 刪掉過一次）**：發布時從 `dev` 拉一條 `release/<版本>`，用它開 PR 到 `main`；被自動刪掉的是這條暫時的分支。
- **每個版本都要在 `docs/version-history.md` 新增一筆**：為什麼改、解決什麼、重要決策。README 的功能列表要與實際一致。
- **和使用者討論出新的玩法方向或決定時，更新 `docs/vision.md`**（標記 ✅ 已決定／💭 構想中／❓ 待討論，並在「討論紀錄」加一行）。使用者的例子是方向示意，記錄時不要擴寫成硬性規格。
- **外包清單（使用者規定，12/21）**：和程式邏輯無關的內容（設定稿、模型、音效、音樂、地表外觀、台詞等）盡量讓其他對話平行做。發現適合外包的資源類型時，主動在回報裡提出清單；先把格式（資料格式、驗收方式）做好，再寫成 `docs/briefs/` 的工作包，並更新 `docs/briefs/README.md` 的「外包待辦」。每份工作包都要求製作者署名（使用者規定，12/22）：資料類寫在 JSON 裡（最外層 `by`、`date`），文字類第一行「製作：AI 名稱與版本｜日期」；`npm run pack:check` 沒有署名就退件。使用者把成品貼回來時，套上去給使用者看效果。音效與音樂都維持合成（資料，不用音檔）。
- 遇到會影響玩法或架構的設計決策，停下來問使用者，不要自己猜。使用者給的例子是方向示意，不是硬性規格，不要把它展開成一堆設定或列舉。
- **AI 接入是核心，不能因為改玩法而壞掉或被冷落**（使用者規定，12/25）：讓玩家用自己訂閱的 AI 協助遊戲、指揮 AI 互相對戰，是這個專案存在的理由。每個版本回報前都要跑 AI 這條路的檢查並把結果寫進回報：`node scripts/smoke-mcp.mjs dist-mcp/proxy-war-mcp.mjs --play`（先 `npm run build:mcp`）、`e2e/ai-modes`、`e2e/extension`、`e2e/failures`。新增的模式要說清楚 AI 能從哪裡接進來；還接不進來的，列在回報的缺口裡，不要默默略過。
- 提交前執行 `npm run check`（typecheck + 程式碼品質 + test + build；品質只擋「新的」問題：超長函式或檔案、錯的依賴方向、新的循環引用、`any`，規範在 `docs/quality-patrol.md`「程式碼品質」）；動到畫面或流程時加跑 `npm run e2e`（無頭瀏覽器走查）。
- **GitHub Actions 只能手動啟動**（使用者規定，12/20）：這條規則是在倉庫還是私人時定的（當時每次執行都扣付費分鐘數，Windows 2 倍、macOS 10 倍）；倉庫現在公開，公開倉庫的標準執行器不扣付費分鐘，但在使用者另外說之前一樣只能手動。`ci.yml`、`host.yml` 只留 `workflow_dispatch`，不要加回 push／pull_request 觸發；檢查一律在本機跑。只有 `release.yml` 在合併到 main 時執行（合併前會先問使用者）。
- **品質巡檢**：使用者下巡檢的 goal 時，照 `docs/quality-patrol.md` 做（平行掃描、提 `patrol` issue、沒有使用者的工作才修；使用者一交代新工作就全部停下）。
- **平衡調查（`npm run balance`）和地圖／對稱性的深入檢查不要每一輪都做**：只有評估會有巨大影響或風險，或使用者主動要求時才做。原則是別讓問題放大到之後規劃正式遊戲內容時難以修正；一般改動只要 `npm run check` 通過即可。

## 指令

- `npm run dev` — 本地開發（瀏覽器開 Vite 給的網址）
- `npm test` — 單元測試
- `npm run build:single` — 產生單檔試玩版 `dist-single/index.html`
- `npm run replay -- 檔案.json [tick]` — 從重播檔重建對局並列出狀態
- `npm run server -- --p0 human --p1 bot:balanced [--debug] [--map maps/x.json] [--content pack.json]` — 權威伺服器（`http://localhost:8787`），帶一個命令列房間（房號 MAIN）；`--lobby` 只開大廳，房間在網頁主選單「線上對戰」建立（`docs/protocol.md`「大廳」）
- `npm run package:host` — 免安裝主機程式（`dist-host/`）；「Host executables」工作流程可在 Windows、macOS、Linux 打包並試跑，只能手動啟動
- `npm run agent -- --seat 1 --style rush` — 以 WebSocket 接上腳本代理（`--style lead` 主代理、`--detachment north` 子代理）
- `npm run map:validate [-- 檔案]` — 檢查地圖檔；`npm run map:new -- --seed N --out maps/x.json` 從種子產生一張當起點（格式見 `docs/maps.md`）
- `npm run quality [-- --strict]` — 程式碼品質報告（行數、依賴方向、循環引用、`any`、註解），和 `docs/quality-baseline.json` 比較；規範在 `docs/quality-patrol.md`「程式碼品質」
- `npm run balance -- N [--content pack.json] [--map maps/x.json]` — 腳本 bot 對戰調查（內容編輯器的「影響測試」是同一套）
- `npm run balance:factions -- [種子數] [--mirror]` — 人類對蟲族的腳本 bot 對戰調查（兩種打法 × 兩種打法 × 座位互換；`docs/factions.md`）
- `npm run hero:lanes -- [種子數] [關卡] [--bots|--idle] [--hero 英雄]` — 英雄對抗（推線）沒有真人時的量測：替身玩家帶一位英雄，印出誰贏、多久、第一座建築何時倒、英雄等級（`docs/hero-lanes.md`）
- `node scripts/lane-shots.mjs 資料夾 [--hero 英雄] [--melee] [--seq] [--nogl]` — 英雄對抗的畫面（先 `npm run build:single`）：腳本玩家把對局帶到四個固定的場面各存一張全畫面（英雄獨自在路上、兩波兵相遇、三對三、塔下）加灰階半尺寸版；`--seq` 另存每個動作的連續畫面（`docs/hero-lanes.md`「手感」）
- `npm run feel [-- --seq 資料夾] [-- --ref 檔案.html]` — 量英雄畫面的手感（先 `npm run build:single`）：按鍵到英雄移動、按下到攻擊動作要幾張畫面；`--seq 資料夾 [--hero 英雄]` 存連續畫面的接觸印樣來看（就是 `lane-shots.mjs --seq`；`docs/hero-lanes.md`「手感」）；`node scripts/feel-delay.mjs lanes|ours dist-single/index.html` 是以 1 毫秒為單位的同一種量測
- `npm run hero:versus -- [種子數] [follow|idle|shared]` — 英雄隨軍（v0.60～v0.62 的英雄對抗）沒有真人時的量測（`shared`：指揮官和英雄分成兩個代理共用一個座位，經過 Gateway；`docs/hero-versus.md`）
- `npm run squad:curve [-- 種子數 [關卡…]]` — 照戰役順序量每一關（時間、倒下、結束等級、勝率），標出比上一關短的
- `npm run arcade:time -- [關卡] [種子數]` — 蟲海：替身隊長帶隊打一局（擊殺占比、撤離成功率、場上蟲數）
- `npm run squad:time -- <關卡 id> [種子數]` — 四名腳本隊員打一關要多久、每一步花多少秒、倒下幾次、升到幾級
- `npm run build:mcp` — 打包 MCP 橋接（`dist-mcp/proxy-war-mcp.mjs`，內含遊戲頁面）；給 AI 的工具描述與戰況文字用英文
- `npm run package:mcpb` — Claude 桌面版擴充套件（`dist-mcpb/proxy-war.mcpb`）；`node scripts/smoke-mcp.mjs` 用 Claude 桌面版的方式跑橋接並檢查能自己開局

## 除錯回報

- 使用者回報對局問題時，請他按 F10 打開選單、用「匯出這一局」複製重播 JSON 貼給你；存成檔案後用 `npm run replay -- 檔案.json [tick]` 在 Node 重建同一局、列出所有單位狀態。只給種子時，用同種子與相同 bot 組合無頭重現。
- 小隊闖關：請使用者按上方（或結束畫面）的「匯出這一局」（v0.47.1 起也帶裝置紀錄：順暢度、搖桿、手指，時間軸最後印出「玩家裝置」），把下載的檔案拖進對話；用 `npm run replay -- 檔案.json --timeline [秒] [--from 秒] [--until 秒]` 看時間軸（每幾秒的位置、血量、命令，中間的倒下、閃避、任務點、蟲出現、障礙物破掉、隊長說的話和 Claude 的解讀）。
- 先重現、找到根因，再修；修正要附上在修正前會失敗的回歸測試。

## 試玩版 artifact

- 每個需要使用者試玩驗收的版本，執行 `npm run build:single`，把 `dist-single/index.html` 重新發布到同一個 artifact（slug `a96dd45d-9951-4784-aa88-94ae5dd1e5b2`，網址寫在 `src/client/screen.ts` 的 `GAME_PAGE_URL`），不要另開新的。它宣告的能力：`sample`（含圖片）、`downloads`、`dictation`（語音下令）、`ui: { claims: "all" }`（拿掉平台浮在頁面上的分享列，主選單用 `<claude-share>` 補回分享）。
- 一般玩家下載的擴充套件來自 GitHub release（`.github/workflows/release.yml`，push 到 main 時發布；遊戲連到 `releases/latest/download/proxy-war.mcpb`）。倉庫要公開，沒有權限的人才下載得到。
- artifact 中網址參數無效，地圖種子請看遊戲內資訊欄。
