# 連線協定（v1）

伺服器擁有遊戲。客戶端（人類瀏覽器、AI 代理）只能透過 WebSocket 送指令、收自己那一方的觀察。所有訊息都是 JSON，欄位 `t` 表示類型。型別定義在 `src/gateway/protocol.ts`。

- 位址：`ws://<host>:<port>/ws`（預設 8787）
- 伺服器資訊：`GET /api/info` → `{ server, build, seats, started, waitingFor, debug }`

## 座位

伺服器啟動時決定每個座位的類型：

| 類型 | 說明 | 觀察 | 預算 |
|---|---|---|---|
| `human` | 瀏覽器玩家 | 每 tick 推送 | 只有防巨集上限 |
| `agent` | 外部 AI 代理 | 自己要（`observe`），要花預算 | 代理預算 |
| `bot:<style>` | 伺服器內建腳本 bot | 同 agent | 同 agent |

所有 human／agent 座位都有人接上後才開始（`start`）。

## 預算（以遊戲時間計，暫停時不回補）

數值在 `src/sim/config.ts` 的 `BUDGETS`。

| | 指令 | 觀察 |
|---|---|---|
| agent | 每秒 1.5（90 APM），最多累積 15 | 每秒 2，最多累積 4 |
| human | 每秒 10，最多累積 30（防巨集） | 不限 |

- 指令在被伺服器收到時就扣預算，就算模擬後來判定指令無效也一樣（避免靠亂送指令探測）。
- 預算不足會立刻回 `result`，`reason` 為 `ACTION_BUDGET` 或 `OBSERVE_BUDGET`，並附 `retryInTicks`。
- 一個指令可以指揮任意數量的單位，花費相同 —— 下高階意圖比微操划算。

## 客戶端 → 伺服器

```jsonc
{ "t": "hello", "role": "agent", "seat": 1, "name": "my-agent" }   // seat 可省略：自動找空位
{ "t": "observe", "id": 1 }                                         // 只有 agent 需要
{ "t": "ready" }                                                    // 決策窗口模式：這個代理決定完了
{ "t": "cmd", "id": 2, "command": { "type": "attackMove", "unitIds": [12, 13], "x": 30, "y": 20 } }
{ "t": "control", "action": "pause" }    // 只有 human：pause | resume | speed(value) | reveal | restart(value=seed) | export
```

指令（`command`）的完整清單見 `src/sim/commands.ts` 的 `Command`：`move`、`attackMove`、`attack`、`stop`、`capture`、`produce`、`cancelProduce`、`build`、`setRally`。

## 伺服器 → 客戶端

```jsonc
{ "t": "welcome", "seat": 1, "kind": "agent", "seed": 7, "map": { "width": 64, "height": 44, "terrain": "<base64>", "starts": [...] },
  "seats": [...], "budget": {...}, "debug": false, "started": false, "window": 0 }   // window: 決策窗口秒數，0＝即時
{ "t": "lobby", "waitingFor": [0] }
{ "t": "start", "tick": 0 }
{ "t": "tick", "tick": 120 }                       // 只給 agent：遊戲時間前進了
{ "t": "window", "tick": 100, "nextAt": 200, "timeoutMs": 60000 }  // 決策窗口：遊戲暫停等你，送 ready 後跑到 nextAt
{ "t": "obs", "id": 1, "obs": { ... }, "paused": false, "speed": 1, "reveal": false }
{ "t": "result", "id": 2, "ok": true }
{ "t": "result", "id": 3, "ok": false, "reason": "ACTION_BUDGET", "retryInTicks": 9 }
{ "t": "over", "winner": 0, "tick": 5321 }
{ "t": "replay", "data": { ...重播檔... } }        // 回應 control:export
{ "t": "error", "reason": "NO_SEAT" | "BAD_MESSAGE" | "NOT_ALLOWED", "detail": "..." }
```

### 觀察（`obs.obs`）

與 `src/sim/observe.ts` 的 `Observation` 相同，但：
- `vision` 是 base64 的位元組陣列（每格 0 未探索、1 已探索、2 目前可見），列優先，寬度為地圖寬。
- 不含靜態地圖（在 `welcome.map`）。
- agent 收到的觀察多一個 `budget`：目前可用的指令數與觀察數。

敵方單位只在可見格上出現，且不含指令、目標；敵方建築在迷霧中只保留最後看到的外形；敵方資源、佇列永遠不給。

## 決策窗口（`--window N`）

每 N 秒遊戲時間，伺服器暫停並送 `window` 給所有代理。代理照常觀察、下令，然後送 `ready`。全部代理都 `ready`（或逾時 `--window-timeout`，預設 60 秒）後，遊戲跑到 `nextAt` 再開下一個窗口。暫停期間預算不回補。伺服器內建 bot 不需要等。

## 範例：最小代理

`src/agents/ws-agent.ts` 是一個完整範例：收到 `tick` 時每 10 tick 要一次觀察，交給 `Controller.decide()`，把回傳的指令送出。

```bash
npm run server -- --p0 human --p1 agent     # 終端機 1：開伺服器，瀏覽器開 http://localhost:8787
npm run agent -- --seat 1 --style rush      # 終端機 2：接上腳本 bot 當紅軍
```
