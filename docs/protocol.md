# 連線協定（v1）

伺服器擁有遊戲。客戶端（人類瀏覽器、AI 代理）只能透過 WebSocket 送指令、收自己那一方的觀察。所有訊息都是 JSON，欄位 `t` 表示類型。型別定義在 `src/gateway/protocol.ts`。

- 位址：`ws://<host>:<port>/ws?room=<房號>`（預設埠 8787）。不帶 `room` 時連到命令列開的房間（房號 `MAIN`）；只開大廳的伺服器沒有這個房間，會回 `error`（`NO_ROOM`）後關閉。房號不存在也一樣。

## 大廳（v0.18 起）

一台伺服器可以同時開多個房間。

**誰能連（v0.41.5 起，issue #71）**：主機跑在玩家自己的電腦上，任何網頁都可能試著連 `localhost`，所以 HTTP API 與 WebSocket 會檢查 `Origin`：

- 沒有 `Origin`（程式：擴充套件、命令列代理）：可以。
- 本機或區網位址的網頁（`localhost`、`127.x`、`10.x`、`192.168.x`、`172.16–31.x`、`*.local`、IPv6 私有位址）：可以。也就是主機自己的網頁，或同網路另一台主機的網頁。
- 其他網站、從硬碟打開的頁面（`Origin: null`）：HTTP 回 `403`（不帶 CORS 標頭），WebSocket 握手回 `403`。開發者可以用 `--allow-origin <來源,…>` 放行（`null` 是從硬碟打開，`*` 是全部）。
- 上限：全部連線 64 條、同一位址 16 條；每條連線每秒 40 則訊息（瞬間 120 則，遊戲加速時等比放寬），超過的訊息丟掉並回 `error`（`RATE_LIMIT`），持續超過就斷線；同一位址每分鐘最多建立 10 個房間（超過回 `429`）。單則訊息上限 256 KB。

API：

- `GET /api/info` → `{ server, build, rooms: [房間摘要…], maxRooms, mainRoom, styles, addresses }`。`addresses` 是主機在區網的 `位址:埠`，邀請朋友用。有命令列房間時另外帶 `seats, started, waitingFor, debug`（舊版客戶端讀這些）。
- `POST /api/rooms`，內容 `{ name?, seats: ["human" | "agent" | "bot:<style>", …], window?, seed?, map?, content?, factions? }`（v0.60：`factions` 是每個座位的陣營 id，數量同 `seats`，沒給就都是內容包的第一個陣營；命令列房間用 `--factions human,swarm`） → `201 { code, name, …摘要 }`。`seats` 的數量要等於地圖的起點數（目前 2）；`window` 是 0（即時）或 2–60 秒；`map`、`content` 是地圖檔與內容包的 JSON，建立前先驗證。錯誤回 `400 { error, details }`。房間數有上限（預設 20）。
- `GET /api/rooms/<房號>` → 房間摘要，或 404。
- 房間摘要：`{ code, name, seats: [{ kind, style?, taken }], started, over, winner, tick, seed, map, content, window, spectators, debug }`。`/api/info` 另有 `kind`：`extension`（Claude 桌面版擴充套件開的）、`host`（主機程式）、`cli`（命令列）。
- 沒有人連著的房間 10 分鐘後移除（已結束的 2 分鐘）。
- **兩位以上人類玩家的房間**：任何人都不能暫停、改速度、重新開始或開全圖（`control` 回 `NOT_ALLOWED`），也不能觀戰（`hello` 觀戰回 `NOT_ALLOWED`，避免從對手那一方看）。
- **練習房**（一位人類對 bot 或 AI）：只有那位玩家能暫停、改速度、重新開始、開全圖；觀戰者都不行。沒有人類玩家的房間（看 AI 對打），觀戰者可以。摘要的 `debug` 表示「這間的玩家能開全圖」。
- 命令列用 `--debug` 開的房間例外：玩家與觀戰者都能用。

## 座位

建立房間時決定每個座位的類型（命令列房間由 `--p0`、`--p1` 決定）。`hello` 可以帶 `seat` 指定要坐哪一方（人類也可以），不帶就坐第一個空位：

| 類型 | 說明 | 觀察 | 預算 |
|---|---|---|---|
| `human` | 瀏覽器玩家 | 每 tick 推送 | 只有防巨集上限 |
| `agent` | 外部 AI 代理 | 自己要（`observe`），要花預算 | 代理預算 |
| `bot:<style>` | 伺服器內建腳本 bot | 同 agent | 同 agent |

所有 human／agent 座位都有人接上後才開始（`start`）。

觀戰（v0.15 起）：`hello` 帶 `role: "spectator"`，從 `seat` 那一方的視角看（預設 0）。不佔座位、不能下令或 `observe`（觀察每 tick 推送），`welcome` 會帶 `spectator: true`。觀戰者能不能用 `control`（暫停、速度、全圖）見上面「大廳」的規則；兩位人類的對戰不能觀戰。

## 主代理、子代理與分隊

- 一方的 AI 由一個**主代理**（agent 座位的那條連線）和最多 `模式代理上限 − 1` 個**子代理**組成；人類座位也可以有子代理（之後的委派介面用）。
- 主代理用指令 `createDetachment`／`updateDetachment`／`assignUnits`／`disbandDetachment` 管理分隊：每個分隊有名稱、任務文字（自由文字）、負責的單位，以及一方指令預算的比例（%）。所有分隊比例加起來不超過 100%，主代理保有剩下的部分。
- 子代理以 `hello` 加 `detachment` 認領一個分隊（一個分隊只能有一個子代理）。分隊還沒建立時會收到 `NO_DETACHMENT`，可以稍後重試。
- 子代理只能下單位指令（`move`、`attackMove`、`attack`、`stop`、`capture`、`guard`、`setStance`），而且所有 `unitIds` 都必須屬於自己的分隊；否則回 `NOT_YOUR_UNITS` 或 `LEAD_ONLY`（這類拒絕不扣預算）。分隊被解散後回 `NO_DETACHMENT`。
- 全隊共用視野：子代理看到的觀察與主代理相同，另外多一個 `you: { role, detachment }`（v0.62：英雄由別人操作的主代理另有 `heroBy`，見「共用一個座位」）。
- 比例調整立即生效；新單位預設歸主代理，要用 `assignUnits` 交給分隊。

## 共用一個座位（v0.62，英雄對抗）

英雄對抗裡一方有兩個控制者：一個開英雄（要即時反應），一個指揮基地和部隊。兩個都走閘道，各自扣預算。`hello` 多一個 `part`（要帶 `seat`）。**只有建立時指定 `shareSeats` 的房間接受**（目前只有遊戲頁面內開的英雄對抗房間；大廳與命令列開的房間一律回 `error`（`NOT_ALLOWED`），因為能連線的人不該能直接接管別人一方的部隊或英雄）：

| `hello` | 加在哪種座位 | 角色（`welcome.role`） | 能下的指令 |
|---|---|---|---|
| `role: "agent", part: "army"` | `human` 座位（那位玩家自己開英雄） | `lead` | 主代理能下的全部，**英雄除外** |
| `role: "agent", part: "hero"` | `agent` 座位（座位上的主代理指揮部隊） | `pilot`（英雄駕駛） | **只有英雄**：`pickHero`、`chooseTalent`、`useSkill`、`roll`、`reload`，以及 `unitIds` 只有英雄一個的 `move`、`attackMove`、`attack`、`stop`、`capture`、`guard`、`setStance`、`steer` |

- 兩種都不佔座位（房間開始與否仍然只看 human／agent 座位有沒有人），每方各最多一個，算進模式的代理上限；重複加入回 `error`（`NO_SEAT`，`detail` 說明），超過上限回 `AGENT_LIMIT`。房間內建腳本的 `bot` 座位不能共用。`part: "army"` 加在 `agent` 座位就是那個座位自己的主代理，和不帶 `part` 一樣。
- **英雄歸誰**：座位被共用時（human 座位旁邊有主代理，或 agent 座位有英雄駕駛），那個主代理對英雄下的指令（英雄專屬指令，或 `unitIds` 裡有英雄）回 `HERO_NOT_YOURS`；英雄駕駛下英雄以外的指令回 `HERO_ONLY`。都不扣預算。人類玩家不受限制（和以前一樣能下全部指令）。英雄駕駛離線後，主代理拿回英雄。
- **預算**：英雄駕駛拿一方指令預算的 `pilotShare`（`src/sim/config.ts` 的 `MODES`，標準模式 40%），從主代理的那一份扣（分隊先分，剩下不到 40% 就拿剩下的），所以一方總量不變；觀察預算和其他代理一樣各自一份。human 座位旁邊的主代理拿的是那一方的代理預算（主代理的那一份），玩家自己仍然只有防巨集上限。
- 觀察的 `you` 多一個 `heroBy`（`"human"` 或 `"pilot"`）：只有英雄不歸自己的主代理看得到，表示英雄由誰操作。
- 重新開始（`control: restart`）後，這兩種連線留在原座位、原角色（子代理則要等分隊重建後重新加入）。
- MCP 橋接（`src/mcp/bridge.ts`）：`GameLink` 第五個參數給 `'army'` 時，不提供 `pick_hero`、`use_skill`、`choose_talent`，`"all"` 和分組代號不含英雄，戰況文字改成「英雄由誰操作、現在在哪」。

## 預算（以遊戲時間計，暫停時不回補）

數值在 `src/sim/config.ts` 的 `MODES`（代理）與 `BUDGETS.human`（人類）。下表是「標準」模式；代理的指令預算是**一方總量**，依分隊比例拆給主代理與各子代理（單一代理另有上限 `agentCommandCap`），觀察預算則是每個代理各自一份。

| | 指令 | 觀察 |
|---|---|---|
| agent（一方總量） | 每秒 1.5（90 APM），最多累積 15，依比例拆分 | 每個代理每秒 2，最多累積 4 |
| human | 每秒 10，最多累積 30（防巨集） | 不限 |

- 指令在被伺服器收到時就扣預算，就算模擬後來判定指令無效也一樣（避免靠亂送指令探測）。
- 預算不足會立刻回 `result`，`reason` 為 `ACTION_BUDGET` 或 `OBSERVE_BUDGET`，並附 `retryInTicks`。
- 一個指令可以指揮任意數量的單位，花費相同 —— 下高階意圖比微操划算。

## 客戶端 → 伺服器

```jsonc
{ "t": "hello", "role": "agent", "seat": 1, "name": "my-agent" }   // 主代理；seat 可省略：自動找空的 agent 座位
{ "t": "hello", "role": "agent", "seat": 1, "detachment": "north" } // 子代理：認領該方名為 north 的分隊（也可直接給分隊 id）
{ "t": "hello", "role": "agent", "seat": 0, "part": "army" }        // v0.62：在 human 座位旁邊指揮基地和部隊（英雄歸那位玩家）
{ "t": "hello", "role": "agent", "seat": 1, "part": "hero" }        // v0.62：agent 座位的英雄駕駛（只操作英雄）
{ "t": "observe", "id": 1 }                                         // 只有 agent 需要
{ "t": "ready" }                                                    // 決策窗口模式：這個代理決定完了
{ "t": "cmd", "id": 2, "command": { "type": "attackMove", "unitIds": [12, 13], "x": 30, "y": 20 } }
{ "t": "report", "text": "目前判斷與計畫…" }  // 代理：寫進己方的思考紀錄（不扣預算；最多 1000 字、每 2 秒遊戲時間一則）
{ "t": "hello", "role": "spectator", "seat": 0 }                    // 觀戰（v0.15）
{ "t": "control", "action": "pause" }    // 誰可以見「大廳」：pause | resume | speed(value) | reveal | restart(value=seed) | export
```

據點建設（v0.9 起，取代 v0.8 的 `fortify`）：一律用 `build`，`buildingType` 是內容包裡可建造的建築 id（預設：`barracks`、`collector`、`tower`；v0.13 移除 `medic`）。建築中心要在己方據點 7 格內（`ZONE_RADIUS`），或主堡 9 格內（採集點不行）；每個據點一座採集點，第二座回 `COLLECTOR_EXISTS`。對範圍內還有敵方建築的據點下 `capture` 會回 `FORTIFIED`。只有主代理（和人類）能下，子代理不行。

英雄（v0.11 起）：`{ "type": "pickHero", "hero": "<內容包裡的英雄 id>" }`（一次；拒絕 `ALREADY_PICKED`、`BAD_HERO`）、`{ "type": "useSkill", "slot": 0, "x"?, "y"?, "targetId"? }`（`slot` 是英雄技能清單裡的位置，從 0 算起；英雄有幾個技能就有幾格，沒有那一格回 `BAD_ARGS`。拒絕 `NO_HERO`、`HERO_DEAD`、`SKILL_LOCKED`、`ON_COOLDOWN`、`OUT_OF_RANGE`、`TARGET_INVALID`、`STUNNED`、`BUSY`）、`{ "type": "chooseTalent", "option": 0 | 1 }`（拒絕 `NO_TALENT_PENDING`）、`{ "type": "reload", "slot": 0 }`（v0.58：有彈匣的技能提早裝填；沒彈匣的回 `BAD_ARGS`，已經滿的或正在裝填回 `BUSY`）。v0.58：技能可以有彈匣（內容 `p.mag` 發數、`p.reload` 秒），打完自己裝填、裝填中回 `ON_COOLDOWN`；觀察裡那個技能多了 `mag`、`ammo`（剩幾發）、`reloadIn`（還要幾 tick，0 表示沒在裝填）。v0.58.2：小隊任務撿到特殊武器時，英雄的技能清單最後多一格（`special`：剩幾發；`useSkill` 用那一格的 `slot`），打完就消失。v0.59：`{ "type": "roll", "dx": 1, "dy": 0 }` 往那個方向翻滾（0,0：往面向），翻滾中不受傷害、擊退、暈眩、點燃；拒絕 `HERO_DEAD`（死亡或倒下）、`CARRYING`、`STUNNED`、`BUSY`（正被推著走）、`ON_COOLDOWN`。觀察的 `hero` 多了 `rollIn`（還要幾 tick 才能再翻），單位多了 `rolling`（正在翻滾）。只有主代理（和人類）能下。觀察多了 `hero`（自己的英雄：等級、經驗、天賦、待選天賦、技能冷卻、復活倒數）、`heroPick`（還沒選時的選項與截止 tick）、`strikes`（看得到的延遲砲擊）、`heroesOn`；單位多了 `heroLevel`（英雄）與 `buffs`（身上的技能效果）；事件多了 `blast`（砲擊落地的半徑）。

技能積木與障礙物（v0.31 起，目前只在英雄測試區的內容裡出現，見 `docs/skills.md`）：`{ "type": "steer", "unitIds": [...], "dx": 1, "dy": 0 }` 直接操控（朝一個方向一直走，長度不限、會換成單位向量；`(0,0)` 停下；牆邊會沿牆滑、不尋路，只打射程內的敵人、不追；走路時只打前方 70° 以內的）。v0.33：選填 `ax`、`ay`（面向的方向，和走路方向分開，例如邊後退邊朝前）、`autoFire: false`（不自動射擊，只用技能開火）。單位都有面向（觀察裡的 `fx`、`fy`）；內容包裡有 `cone` 的單位只看得到面向的扇形和身邊一小圈，岩石擋視線。`useSkill` 的 `slot` 可以是英雄的任何技能格；effects 技能的 `target` 多了 `direction`（`x`、`y` 是瞄準點）；`point` 技能的點太遠會拉回施放距離內而不是拒絕。新的拒絕：`STUNNED`（英雄被暈眩）、`BUSY`（正在蓄力或被擊飛）。觀察多了 `props`（障礙物：位置、大小、耐久，永遠看得到）、`missiles`（看得到的飛行中技能子彈）、`pending`（看得到的即將發生的效果：`lob` 拋物中、`area` 延遲範圍的形狀、`cast` 蓄力中，都有 `inTicks`）；單位多了 `pushed`（被擊飛或衝刺中）、`casting`（蓄力剩幾 tick），`buffs` 裡的 `status:<id>` 是狀態（暈眩、緩速…）；事件多了 `fx`（`cast` 施放、`area` 範圍生效、`impact` 子彈命中）與 `skill`、`shape`、`r`、`angle`、`width`。

隊伍與小隊任務（v0.35、v0.36 起，見 `docs/squad.md`）：玩家可以同隊（`createGame` 的 `teams`；對抗模式每人自成一隊）。同隊不互相攻擊、技能的敵友依隊伍、共享視野；攻擊隊友回 `TARGET_INVALID`。觀察多了 `allies`（同隊的座位，含自己）。小隊任務多了指令 `{ "type": "breakProp", "unitIds": [...], "propId": <障礙物 id> }`（v0.44：走到它 5 格內，本能開火把它打掉；打不壞的回 `TARGET_INVALID`）、`{ "type": "startMission" }`（v0.42：關卡要等隊長下令時，開始任務的時鐘；小隊座位才能用，其他回 `NOT_NOW`）和 `{ "type": "interact", "objectiveId": <任務點 id> }`：自己的英雄走到任務點、站著執行（不射擊）；移動或其他指令會中斷；被打到不中斷，但接下來一下子只有一半速度（v0.47.4，原本會中斷）。拒絕 `NO_MISSION`（沒有任務或沒有這個任務點）、`NOT_NOW`（現在還不能做，例如還沒開門就去裝炸彈；撤離點、守點、樣本不用互動，走進去就好）、`NO_HERO`、`HERO_DEAD`。v0.55：`interact` 也用在貨物（`cargo`：走過去搬起來；對自己搬著的貨再下一次就放下）；搬著貨時 `useSkill` 回 `CARRYING`。觀察多了 `mission`：`phase`（`door` 開門、`bomb` 裝炸彈、`extract` 撤離、v0.55 起還有 `hold` 守點、`carry` 搬貨、`hunt` 打倒目標、`collect` 收集樣本、v0.60 起 `survive` 撐過一段時間；`won`、`lost`）、`step`（v0.55：`{ at, of, text }` 第幾步、共幾步、這一步跟小隊說的話）、`pickups`（v0.55.1：地上的補給 `{ id, kind, x, y }`，`kind` 是留下它的障礙物種類，內容的 `props[kind].drop` 寫它給什麼；英雄走到 1.2 格內就拿走）、`taken`（最後被拿走的補給：誰、哪種、第幾 tick）、`growth`（v0.55：關卡有關內成長時，`{ level, xp, from, next }` 小隊等級、經驗、這一級的起點、下一級的門檻；`next` 是 null 表示最高級；升級時英雄的 `talentChoice` 有 3 個強化，`chooseTalent` 的 `option` 是 0～2）、`objectives`（每個任務點的 `kind`（`switch`、`bomb`、`extract`、`hold`、`cargo`、`drop`、`sample`、`hunt`）、`step` 屬於第幾步、`carrier` 搬著這個貨的英雄、位置、`radius`、`progress` 0～1、`by` 正在做的英雄、`done`、`active` 現在能不能做、`slowed` 做的人剛被打到正在變慢；v0.60：`kind` 多了 `survive`，`hold` 與 `survive` 多 `left` 還要幾秒）、`kills`（v0.60：每個小隊座位打倒幾隻，順序同 `squad`）、`bombIn`（炸彈幾秒後爆炸）、`squad`、`returning`（倒下的隊友幾秒後回來）、`hunter`（v0.39：獵殺者倒下幾次、幾秒後回來）、`begun`（v0.42：任務的時鐘開始了沒；還沒開始時沒有波次與獵殺者）、`nests`（v0.44：還剩幾個蟲巢，`{ left, total }`；關卡沒有蟲巢時沒有這個欄位）、`crevices`（v0.47：裂縫的位置，地圖的一部分，一直看得到；沒有裂縫時沒有這個欄位）。v0.58.1：關卡有倒下規則時，英雄生命歸零先倒下，單位多了 `downed: { in, revive }`（還有幾 tick 會真的倒下、救援進度 0～1）；倒下時 `useSkill` 回 `HERO_DEAD`，站著的隊友在 1.4 格內就會救。v0.42.3：小隊任務中，同隊隊友的單位也帶 `order`（隊友知道彼此在做什麼）；本能可能給英雄 `dodge` 指令（閃開看得到的範圍攻擊，`until` 後回到 `resume`）。v0.39：埋在地下的怪物標 `burrowed: true`（v0.40 起只要在視線裡就看得到，但直線子彈與一般攻擊打不到，只有範圍效果打得到）。 v0.60：小隊任務的重播／匯出檔，`mission` 多了選填的 `start: { talents: [...] }`（戰役帶進這一關的強化，四名英雄開局都有）；沒有就和以前一樣。

推線的英雄對抗（v0.63，`docs/hero-lanes.md`；目前只在遊戲頁面內跑，沒有房間）：新指令 `{ "type": "target", "targetId": 123 }`（英雄自己的指令：鎖定一個看得到的敵方單位或建築，主武器在它進入射程時自己開火；`targetId: null` 放開；拒絕：`NO_HERO`、`HERO_DEAD`、`TARGET_INVALID`；共用座位時只有開英雄的那一個控制者能下）。`steer` 多了選填的 `pace`（大於 0、最多 1：用幾成速度走，預設 1）。`chooseTalent` 的 `option` 可以是 0～2（內容的英雄天賦一層有三個時）。觀察多了 `lanes`（`ObsLanes`：你是哪一邊、兩邊的英雄座位與部隊座位、每條路的折線、每座建築的位置／還在不在／打不打得動、下一波幾秒後、我方倒下的英雄幾秒後回來、每位英雄的等級、雙方戰績、結束時誰贏）；自己的英雄單位多了 `lock`（鎖定的目標與是不是自己選的）。v0.64：`ObsLanes` 多了 `roster`（每邊照位置的英雄 id，兩邊一樣）；對局檔的 `lanes` 多了選填的 `pick`（第一個位置選的英雄）；推線的內容沒有共用的翻滾（`roll` 回 `SKILL_LOCKED`），英雄的位移是它自己的技能（`useSkill`）。

指令（`command`）的完整清單見 `src/sim/commands.ts` 的 `Command`：`move`、`attackMove`、`attack`、`stop`、`steer`（v0.31）、`capture`、`guard`（v0.22：`pointId` 或 `x`、`y`，駐守一個地點）、`produce`、`cancelProduce`、`build`、`setRally`、`setStance`、`createDetachment`、`updateDetachment`、`assignUnits`、`disbandDetachment`。

### 拒絕原因

指令被拒時，`result` 的 `reason` 是下面其中之一。模擬的原因定義在 `src/sim/commands.ts` 的 `RejectReason`（技能的在 `src/sim/heroes.ts` 的 `SkillError`），閘道的在 `src/gateway/gateway.ts` 的 `GatewayReject`。

| 原因 | 什麼時候 |
|---|---|
| `GAME_OVER` | 對局已經結束 |
| `BAD_ARGS` | 欄位缺少或型別不對（例如座標不是整數、技能格或天賦選項不存在、`command` 不是物件） |
| `NO_UNITS` | `unitIds` 裡沒有一個是自己還活著的單位 |
| `TARGET_INVALID` | 攻擊目標不存在、是自己的或看不到；據點不存在；技能目標不是敵方單位 |
| `NOT_YOUR_BUILDING` | 對不是自己的建築下生產、取消或集結點 |
| `BUILDING_NOT_READY` | 建築還沒蓋好 |
| `CANNOT_PRODUCE` | 這棟建築不能生產這種單位 |
| `QUEUE_FULL` | 生產佇列滿了 |
| `NO_LARVAE` | v0.60：這座建築用幼體孵化（內容的 `hatch`），池裡的幼體不夠 |
| `NOT_ENOUGH_RESOURCES` | 資源不夠 |
| `POP_CAP` | 人口到上限 |
| `QUEUE_EMPTY` | 取消生產時佇列是空的 |
| `NOT_BUILDABLE` | 內容包裡沒有這種建築，或它不能建造 |
| `BLOCKED` | 建築位置超出地圖或被佔住；英雄出不來（主堡旁沒空位） |
| `UNEXPLORED` | 建築位置有還沒探索過的格子 |
| `OUT_OF_RANGE` | 建築不在己方據點範圍或主堡附近；技能目標太遠 |
| `ALREADY_OWNED` | 對已經完全佔領的己方據點下 `capture` |
| `FORTIFIED` | 對範圍內還有敵方建築的據點下 `capture` |
| `COLLECTOR_EXISTS` | 這個據點已經有採集點 |
| `BAD_STANCE` | 姿態不在清單裡 |
| `BAD_NAME`、`NAME_TAKEN` | 分隊名稱是空的或重複 |
| `TOO_MANY_DETACHMENTS` | 分隊數到模式上限 |
| `SHARE_EXCEEDED` | 分隊比例加起來會超過 100% |
| `NO_DETACHMENT` | 分隊不存在（也用在子代理的分隊被解散後） |
| `BAD_HERO`、`ALREADY_PICKED` | 沒有這個英雄；已經選過 |
| `NO_HERO`、`HERO_DEAD` | 還沒有英雄；英雄陣亡中 |
| `SKILL_LOCKED`、`ON_COOLDOWN` | 技能還沒解鎖；冷卻中 |
| `STUNNED`、`BUSY` | 英雄被暈眩；正在蓄力或被擊飛 |
| `NO_TALENT_PENDING` | 沒有待選的天賦 |
| `ACTION_BUDGET`、`OBSERVE_BUDGET` | 指令或觀察預算不足（附 `retryInTicks`） |
| `NOT_SEATED` | 這條連線沒有坐在任何座位上 |
| `NOT_YOUR_UNITS`、`LEAD_ONLY` | 子代理指揮了不屬於自己分隊的單位；子代理下了只有主代理能下的指令（不扣預算） |
| `HERO_NOT_YOURS`、`HERO_ONLY` | v0.62，共用座位：主代理對不歸它的英雄下令；英雄駕駛下了英雄以外的指令（不扣預算） |
| `TOO_FREQUENT` | `report` 送得太頻繁（每 2 秒遊戲時間一則；閘道內部的結果，WebSocket 上的 `report` 不回應，太頻繁的直接丟掉） |
| `NOT_STARTED` | 對局還沒開始 |

連線層級的錯誤用 `error` 訊息回（見下方），`reason` 是 `NO_SEAT`、`BAD_MESSAGE`、`NOT_ALLOWED`、`NO_DETACHMENT`、`DETACHMENT_TAKEN`、`AGENT_LIMIT` 或 `NO_ROOM`（房號不存在，或只開大廳的伺服器沒有命令列房間）。

## 伺服器 → 客戶端

```jsonc
{ "t": "welcome", "seat": 1, "kind": "agent", "role": "lead", "detachment": null, "mode": "standard", "seed": 7, "map": { "width": 95, "height": 63, "terrain": "<base64>", "starts": [...], "content": { ...內容包（v0.12 起）... } },
  "seats": [...], "budget": {...}, "debug": false, "started": false, "window": 0 }   // window: 決策窗口秒數，0＝即時
{ "t": "lobby", "waitingFor": [0] }
{ "t": "start", "tick": 0 }
{ "t": "tick", "tick": 120 }                       // 只給 agent：遊戲時間前進了
{ "t": "window", "tick": 100, "nextAt": 200, "timeoutMs": 60000 }  // 決策窗口：遊戲暫停等你，送 ready 後跑到 nextAt
{ "t": "obs", "id": 1, "obs": { ... }, "paused": false, "speed": 1, "reveal": false }
{ "t": "result", "id": 2, "ok": true }
{ "t": "result", "id": 3, "ok": false, "reason": "ACTION_BUDGET", "retryInTicks": 9 }
{ "t": "over", "winner": 0, "tick": 5321 }
{ "t": "replay", "data": { ...重播檔（含 notes）... } }  // 回應 control:export
{ "t": "notes", "entries": [ { "tick", "pid", "role", "detachment", "kind": "order"|"report", "text", "order" } ] }  // 給 human：己方新的思考紀錄
{ "t": "seats", "seats": [ { "kind", "style"?, "connected", "name"?, "idleMs"?, "deciding"? } ] }  // 給 human／觀戰者：每個座位有沒有人、AI 多久沒傳訊息（毫秒）、決策窗口是否在等它；有變化時與每秒各送一次（v0.26）
{ "t": "error", "reason": "NO_SEAT" | "BAD_MESSAGE" | "NOT_ALLOWED" | "NO_DETACHMENT" | "DETACHMENT_TAKEN" | "AGENT_LIMIT" | "NO_ROOM", "detail": "..." }
```

壞訊息：伺服器不信任任何客戶端送來的內容，壞訊息只會得到拒絕，不會讓房間或伺服器停掉。
- 不是 JSON、不是物件、沒有 `t`，或處理時出錯：回 `error`／`BAD_MESSAGE`（出錯時 `detail` 說明原因）。
- `cmd` 的 `command` 不是帶字串 `type` 的物件（例如 `null`、缺少）：回 `result`，`reason: "BAD_ARGS"`，不扣指令預算。其他欄位型別錯誤照舊由模擬驗證並拒絕。
- `hello` 的 `seat` 不是整數時當作沒指定。
- 單則訊息上限 256 KB（`MAX_MESSAGE`）；超過時伺服器關閉這條連線（WebSocket 代碼 1009），其他人不受影響。

### 觀察（`obs.obs`）

與 `src/sim/observe.ts` 的 `Observation` 相同，但：
- `vision` 是 base64 的位元組陣列（每格 0 未探索、1 已探索、2 目前可見），列優先，寬度為地圖寬。
- 不含靜態地圖與內容包（都在 `welcome.map`；內容包格式見 `docs/content.md`）。單位、建築的 `type` 和英雄 id 是內容包裡的 id，不再是固定清單。
- 據點（`points[]`）多兩個公開欄位：`fortified`（擁有者在範圍內有建築，不能被佔）、`paying`（範圍內的採集點已完工）。建築本身跟其他建築一樣受戰爭迷霧限制；蓋在據點範圍內的建築帶 `pointId`。
- agent 收到的觀察多一個 `budget`：目前可用的指令數與觀察數。
- 陣營（v0.60）：`faction` 是自己的陣營，`factions` 是每個座位的陣營（公開，像地圖一樣；都是內容包 `factions` 的 id）。陣營用幼體孵化時多一個 `larvae: { have, max, secondsEach }`（現在有幾隻、上限、現在幾秒長一隻）；自己那座孵化建築的 `eggs` 是每顆卵的進度（0～1，和 `queue` 同順序，同時孵化）。`heroPick.options` 只列自己陣營的英雄。`produce` 對孵化建築不看佇列上限，改扣幼體（不夠回 `NO_LARVAE`）；`build` 只能蓋自己陣營的建築（`NOT_BUILDABLE`），`pickHero` 只能選自己陣營的（`BAD_HERO`）。

敵方單位只在可見格上出現，且不含指令、目標；敵方建築在迷霧中只保留最後看到的外形；敵方資源、佇列永遠不給。

## 決策窗口（`--window N`）

每 N 秒遊戲時間，伺服器暫停並送 `window` 給所有代理。代理照常觀察、下令，然後送 `ready`。全部代理都 `ready`（或逾時 `--window-timeout`，預設 60 秒）後，遊戲跑到 `nextAt` 再開下一個窗口。暫停期間預算不回補。伺服器內建 bot 不需要等。

## 思考紀錄（M4b）

- 任何指令都可以多帶 `"note": "一句理由"`（最多 200 字）。模擬不理會它；閘道接受該指令時，把理由連同指令摘要記進**這一方**的紀錄。被預算或權限擋下的指令不記錄。
- 代理可送 `report`，寫下這段時間的判斷與計畫。
- 紀錄只屬於產生它的那一方：伺服器只把己方的紀錄推給該方的人類；對手永遠拿不到。`--debug` 開全圖時才看得到雙方。
- 重播檔（`control:export`）包含雙方完整紀錄，可在網頁「思考紀錄」跟著時間軸看。

## 範例：最小代理

`src/agents/ws-agent.ts` 是一個完整範例：收到 `tick` 時每 10 tick 要一次觀察，交給 `Controller.decide()`，把回傳的指令送出。

```bash
npm run server -- --p0 human --p1 agent     # 終端機 1：開伺服器，瀏覽器開 http://localhost:8787
npm run agent -- --seat 1 --style rush      # 終端機 2：接上腳本 bot 當紅軍
```
