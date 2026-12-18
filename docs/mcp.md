# 用 MCP 讓 AI 指揮（M3）

MCP 橋接程式讓任何支援 MCP 的客戶端（Claude 桌面版、支援 MCP 的本地模型客戶端）擔任一方的指揮官。橋接程式以「代理」身分連上遊戲伺服器，所以每次觀察、每個指令都經過伺服器的閘道並扣預算，和其他代理完全一樣。

```
Claude 桌面版 ──stdio(MCP)──► proxy-war-mcp.mjs ──WebSocket──► 遊戲伺服器 ◄── 瀏覽器（你，或另一個代理）
```

## 最簡單：Claude 桌面版擴充套件（用你的 Claude 訂閱）

不用裝 Node、不用 git、不用開伺服器。

1. 取得 `proxy-war.mcpb`：GitHub Actions「Host executables」執行結果下方 Artifacts 的 `proxy-war-claude-desktop-extension`，或自己執行 `npm run package:mcpb`（產生 `dist-mcpb/proxy-war.mcpb`）。
2. 在 Claude 桌面版打開這個檔案（雙擊，或「設定 → 擴充功能」安裝）。設定裡可以調：
   - **決策窗口**（預設 15 秒）：遊戲每 15 秒遊戲時間暫停一次，等 Claude 想完下令；0 是即時。
   - **埠號**（預設 8787）、**自動打開遊戲頁面**（預設開）。
3. 在 Claude 桌面版對話裡說，例如：「我們來打一局 proxy-war，你當紅軍，打到分出勝負。」

Claude 第一次用工具時，擴充套件會：

- 這台電腦**沒有**開著 proxy-war 主機 → 自己開一局（只有這台電腦連得到），你是藍軍、Claude 是紅軍，並在瀏覽器打開 `http://localhost:8787`。你一進頁面，遊戲就開始。
- 這台電腦**已經**開著主機程式（同一個埠號）→ 加入主機上最新一個「等 AI 代理」的房間。在遊戲主選單「線上對戰」建立房間時，把一方設成「AI 代理（從外部接入）」，就能安排 Claude 對腳本 bot、和朋友一起對 Claude 等組合。

遊戲只在 Claude 桌面版開著時存在；關掉桌面版，這一局就結束。

## 開發者：自己建置、連到指定伺服器

```bash
git clone https://github.com/armyant0920/proxy-war.git
cd proxy-war
npm install
npm run build:mcp        # 產生 dist-mcp/proxy-war-mcp.mjs（單一檔案，不依賴 node_modules，內含遊戲頁面）
```

Claude 桌面版：設定 → 開發者 → 編輯設定（`claude_desktop_config.json`），加入：

```json
{
  "mcpServers": {
    "proxy-war": {
      "command": "node",
      "args": ["C:\\path\\to\\proxy-war\\dist-mcp\\proxy-war-mcp.mjs"]
    }
  }
}
```

- 不帶參數就和擴充套件一樣（自己開一局，或加入本機主機的房間）；`--port`、`--window`、`--no-open` 調整。
- 加上 `"--url", "ws://localhost:8787/ws", "--seat", "1"` 則連到指定的伺服器（例如 `npm run server -- --p0 human --p1 agent` 的主房間），不會自己開局。
- 需要 Node 18 以上，且 `node` 在 PATH 中；不行的話把 `command` 換成 node 的完整路徑。存檔後完全重新啟動 Claude 桌面版。

**你（瀏覽器）vs Claude，用命令列伺服器：**

```bash
npm run server -- --p0 human --p1 agent
```

**Claude vs 內建 bot（看 Claude 自己打）：**

```bash
npm run server -- --p0 bot:balanced --p1 agent --window 5
```

## 即時制 vs 決策窗口

- **即時制（預設）**：遊戲照常跑，Claude 想得慢就是慢。每次工具呼叫要幾秒，實際上大約只能每隔 5～15 秒下一輪指令。
- **決策窗口**（`--window 5`）：每 5 秒遊戲時間暫停一次，等 Claude 呼叫 `wait_for_event`（表示「這回合結束」）才繼續；最多等 60 秒（`--window-timeout`）。思考時間不花遊戲時間，比的是決策品質。

## 工具

| 工具 | 用途 | 預算 |
|---|---|---|
| `get_rules` | 規則、單位數值、預算說明 | 免費 |
| `get_map` | ASCII 地圖（岩石、迷霧、建築、據點字母、座標尺） | 1 次觀察 |
| `get_situation` | 戰況：資源、預算、據點、我方分組（含 id）、建築與佇列、可見敵軍、上次之後的事件 | 1 次觀察 |
| `move` / `attack_move` / `attack` / `capture` / `stop` | 下令；單位可用 id、分組代號（`G1`）或 `"all"` | 1 個指令 |
| `produce` | 生產（可一次排多個，每個 1 個指令） | 每個 1 個指令 |
| `build` | 蓋採集點、防禦塔、兵營（內容包裡可建造的建築）；給據點字母就自動在範圍內找位置，或給左上角座標；只有主代理能用 | 1 個指令 |
| `pick_hero` / `use_skill` / `choose_talent` | 選英雄、放技能（自身、地點或敵方單位）、選天賦；只有主代理能用 | 1 個指令 |
| `set_rally` | 設集結點 | 1 個指令 |
| `wait_for_event` | 讓時間前進，直到有重要事件（被攻擊、陣亡、發現敵人、據點易手、結束）或逾時；窗口模式下＝結束回合 | 等待時約每秒 1 次觀察 |

所有下令工具都有可選的 `why`（一句理由），另有 `report`（判斷摘要，不扣預算）。這些會出現在網頁的「思考紀錄」，只有你這一方看得到。Claude 會用你和它對話的語言寫。

另外有 `set_stance`（設定單位姿態），主代理還有 `create_detachment`、`update_detachment`、`assign_units`、`disband_detachment` 管理分隊。

## 多個代理：主代理＋子代理（M4a）

主代理可以把部隊拆成分隊，每個分隊有任務文字和一方指令預算的比例。子代理以 `--detachment <名稱>` 接上，只能指揮該分隊，工具也只有單位指令（沒有生產、建造、分隊管理）。

Claude 桌面版的同一個 MCP 程序會被所有對話共用，所以每個子代理要在設定檔裡**各自加一個項目**，再開不同的對話分別使用：

```json
{
  "mcpServers": {
    "proxy-war-lead":  { "command": "node", "args": ["C:\\path\\to\\proxy-war\\dist-mcp\\proxy-war-mcp.mjs", "--url", "ws://localhost:8787/ws", "--seat", "1"] },
    "proxy-war-north": { "command": "node", "args": ["C:\\path\\to\\proxy-war\\dist-mcp\\proxy-war-mcp.mjs", "--url", "ws://localhost:8787/ws", "--seat", "1", "--detachment", "north"] }
  }
}
```

子代理在主代理建立分隊之前呼叫工具，會收到「分隊還不存在，請稍後再試」。地端模型客戶端或自己寫的程式沒有共用程序的限制。

給 AI 的文字一律英文（較省 token，小型本地模型也比較能照著做）。

## 在瀏覽器裡讓 LLM 下場（v0.15）

不裝 Node、不開伺服器也能讓 LLM 當紅軍：主選單「LLM 對戰」。

**在 Claude 裡開遊戲時（claude.ai 網頁、桌面版、手機 app 的 artifact）**，供應商可以選「Claude（你的 Claude 訂閱）」：

- 不用 API key，用量算在你的 Claude 訂閱（和聊天共用額度）。第一次會詢問是否允許這個遊戲使用 Claude。
- 模型選快速、均衡或最強（由 Claude 決定實際用哪個模型；方案沒有的等級會自動換成相近的）。
- 每次調整戰略是一次呼叫：Claude 拿到規則和當下戰況，用遊戲工具下令（一輪可同時下好幾個），寫一兩句這輪的計畫就結束回合，遊戲替它等到下一次。一次呼叫裡下令的每一輪都會用到額度，所以間隔別設太短。即時模式下，均衡等級一輪通常要幾十秒，這段時間遊戲照跑。
- 被拒絕或用到上限時，這個 LLM 會停下並在面板說明原因，不會自己重試。
- 只能在 Claude 裡用；下載的單檔 HTML 裡這個選項是灰的。

- 頁面裡直接跑一個和伺服器相同的對局（`Room`），LLM 透過**同一套 MCP 工具**（記憶體內的 MCP 用戶端）下令，所以預算、決策窗口、思考紀錄都和 Claude 桌面版一樣。
- 支援 Anthropic API，以及 OpenAI 相容的端點（Ollama、LM Studio、vLLM、OpenAI…）。請求從瀏覽器直接送出，API key 只存在這台電腦（勾選才記住）。
- 紅軍一律是 LLM；藍軍可以是你、腳本 bot，或另一個 LLM（同一個端點，可換模型；你觀戰）。
- **節奏**（v0.25.0）：預設不暫停（即時），AI 大約每 20 秒遊戲時間調整一次戰略，中間單位靠內建戰術自己打；有重要事件（被攻擊、據點易手、你喊話）會提早叫它。勾「暫停遊戲等它下完令」就變成決策窗口：每到時間遊戲停住等 AI。
- 每個決策窗口會重開一段短對話（帶上最新戰況與 LLM 自己最近 3 則回報），上下文不會越來越長；一輪最多 16 個工具呼叫，超過就替它結束回合。不給分隊工具，一個 LLM 指揮整個陣營。
- 右上角面板顯示 LLM 每一輪的計畫、工具呼叫、錯誤與 token 用量。
- **戰略**：開局前可以給紅軍、藍軍（藍軍是 LLM 時）各寫一段打法，放進系統提示，要求它照著打、偏離時在回報說明。存在這個瀏覽器，下次還在。
- **喊話**：對戰中在面板對任一方輸入一句話，它在下一輪看到（決策窗口模式是下一個窗口；即時模式會立刻叫醒 `wait_for_event`）。最近 3 句會一直帶在每輪的開頭。
- **委派分隊**（M4f）：你自己玩的時候，可以把一群單位交給 LLM 當子代理，寫準則、隨時修改或收回，遊戲不暫停。見 `docs/design.md`「人類委派」。用的是這裡存的端點設定（「只儲存設定」就不必開一場 LLM 對戰）。

限制：

- claude.ai 的 artifact 禁止連外，要用下載的單檔 HTML（`npm run build:single`）或 `npm run dev`。
- 本機 LLM 要允許跨網域請求：Ollama 啟動前設 `OLLAMA_ORIGINS=*`；LM Studio 在伺服器設定開 CORS。用檔案直接打開的頁面，來源是 `null`。
- 模型欄填端點認得的模型 id（例如設定檔裡的 id，不是顯示名稱）；「取得清單」會向端點查 `/models`。模型名稱錯誤時，面板會列出端點提供的模型。
- 模型要支援工具呼叫（function calling）。端點沒開工具呼叫解析時（例如 vLLM 沒加 `--enable-auto-tool-choice`），Qwen 會把呼叫寫成文字裡的 `<tool_call>{…}</tool_call>`，這裡也會解析；連續兩輪都沒有工具呼叫時面板會提醒。

思考型模型（Qwen3、DeepSeek-R1…）：

- `<think>…</think>` 與 `reasoning_content` 會顯示在面板（灰色斜體），不會送回給模型。
- 思考會吃掉輸出額度，「最大輸出」預設 8192 token；被截斷時面板會提醒。
- 「思考」開關（OpenAI 相容）：關閉送 `chat_template_kwargs.enable_thinking=false`（Qwen3 等在 vLLM／SGLang 上），低／中／高送 `reasoning_effort`；端點預設什麼都不送。端點或閘道不認得時沒有效果，看面板有沒有灰色思考就知道。
- 「回報語言」（預設繁體中文）：系統提示會要求模型用這個語言寫指令理由與戰況回報；留空就不指定。只是要求，模型不一定照做。
- 面板每一輪開頭有一行「第 N 輪・遊戲時間」，看得出哪些指令是同一輪下的。
- 「額外參數」會原樣併進請求，最後套用、會蓋過思考開關，用來送端點特有的參數。
- 每次請求都要帶完整的系統提示（說明＋規則，約 6,500 字元）和工具清單（約 15,000 字元）：聊天 API 不記得上一次請求。這段在整場對局固定不變，放在最前面，端點的前綴快取（vLLM、SGLang 預設開啟）只會計算新增的部分；Anthropic 另外標了 `cache_control`。端點有回報時，面板會顯示「輸入 N（快取 M）」。
- 逾時預設 300 秒，網路錯誤、429、5xx 會重試兩次。決策窗口模式下遊戲會等 LLM，慢只是慢，不會輸在反應時間。
