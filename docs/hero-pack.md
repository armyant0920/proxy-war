# 英雄資料包（給其他 AI）

由 `npm run hero:pack` 產生，不要手改。內容：設計稿、技能積木規範、模型格式、測試區內容、英雄模型與產生程式。

## 1. 英雄設計稿 v1（英雄測試區）

這份是「單打獨鬥的英雄」第一版的設計稿與規範，給使用者和其他 AI 看、給建議用。技能積木的完整寫法在 `docs/skills.md`；模型格式在 `docs/art.md`。全部內容可以用 `npm run hero:pack` 合成一份 `docs/hero-pack.md` 直接交給其他 AI。

試玩：主選單 → 更多 → 測試中 → **英雄測試區**。

### 目標

- 玩家專心操作一個角色，所以這個角色要「好操作、有手感」：移動跟手、瞄準直覺、技能有預兆和回饋（範圍顯示、蓄力、命中閃光、傷害數字、擊退、暈眩）。
- 地形要有意義：障礙物擋路也擋子彈，可以躲在掩體後面，也可以把掩體打掉。
- 技能是資料：程式只提供可重複使用的積木（子彈、拋物、範圍、傷害、擊退、狀態、衝刺），技能由資料組成，以後開發者和玩家可以自己編。
- AI 也要能用：所有操作都是遊戲指令（`steer`、`useSkill`、`move`…），和人類玩家走同一條路；觀察裡看得到障礙物、飛行中的子彈、即將爆炸的範圍。
- 這一版不考慮連線延遲（測試區在本機跑）。

### 操作（兩種都做，讓使用者比較）

| | 直接操控（類似暗黑破壞神、雙搖桿射擊） | 點地移動（類似英雄聯盟、Dota） |
|---|---|---|
| 移動 | W A S D；手機左半邊虛擬搖桿 | 右鍵點地面（自動尋路）；手機點地面 |
| 一般攻擊 | 自動射擊射程內的敵人，**不追**；走路時只打前方 70° 以內的 | 右鍵點敵人：追著打 |
| 瞄準 | 英雄一直面向滑鼠 | 施放時面向滑鼠 |
| 技能 | 左鍵＝技能 1、右鍵＝技能 2；1 2 3 4 按住看範圍、放開施放 | Q W E R 按住看範圍、放開施放；S 停下 |
| 手機技能 | 右下按鈕：按住拖曳瞄準、放開施放（手指可以拖出按鈕）；只點一下＝往英雄面向的方向（拋擲類落在 7 成距離） | 同左 |

鏡頭跟著英雄，直接操控時稍微往滑鼠方向偏，看得到瞄準的那一側。視角可切換斜角（預設，仰角 55°）或正上方。

遊戲指令：直接操控用新的 `steer`（方向，(0,0) 是停下）；它在牆邊會沿著牆滑，不尋路、不追敵，只打射程內的。點地移動沿用 `move`、`attack`、`stop`。

### 跟隨視角（v0.33，方案 A，試做中）

使用者提議：手機上強調單一角色操作，鏡頭固定在角色身後的角度，只看得到前方；取消自動攻擊，改成切換武器朝方向射擊（參考 Alien Shooter、Aliens: Dark Descent、惡靈古堡）。先試 A：

- **畫面跟著英雄轉**：英雄面向的方向永遠朝上，英雄站在畫面中下方，前方看得比較遠。仍是 2D 地面＋3D 角色，斜角或正上方都可以。
- **只看得到前方**：英雄（內容 `cone`）看得到前方 110°、13 格的扇形和身邊 2.5 格，岩石擋視線；背後、牆後的敵人不在觀察裡，看過的地方變暗。這是模擬裡的規則，AI 英雄用同樣的限制。
- **自己開火、換武器**：不自動攻擊（`steer` 的 `autoFire: false`）；突擊步槍、霰彈槍、手榴彈三把武器，按住開火，射擊間隔不同；震盪衝擊是技能。
- **操作**：電腦 W/S 前後、A/D 轉身、Q/E 側移、右鍵拖曳轉身、左鍵或空白鍵開火、1 2 3 換武器、F 技能。手機左半邊搖桿（上前進、下後退、左右側移）；「開火」鈕按住連射，按著左右滑動就邊打邊轉身（v0.33.1，兩根拇指就能同時移動、轉身、開火；v0.33.3 轉得更快、滑得快轉得多，往下一滑向後轉 180°）；不開火時右半邊空地拖曳也能轉身；武器鈕切換。
- 想請教：電腦上轉身用 A/D（像惡靈古堡的坦克操作）還是滑鼠（需要鎖定滑鼠，嵌在 Claude 裡可能不能用）？視野扇形多寬比較好？背後完全看不到會不會太難，要不要加「聽到腳步聲」的提示（像 Dark Descent 的動態偵測器）？

### 第一位英雄：突擊隊長（`trooper`）

| 技能 | 類型 | 積木組合 | 數值（測試用） |
|---|---|---|---|
| 精準步槍 | 方向 | 子彈：打到第一個擋路的東西（敵人、建築、障礙物、岩石）就停 | 80 傷害、射程 13、子彈 32 格／秒、冷卻 1.5 秒 |
| 散彈槍 | 方向 | 從身上出發的扇形（70°、4.5 格），被岩石或障礙物擋住的打不到；傷害＋輕微擊退＋緩速 | 95 傷害、緩速 1.5 秒、冷卻 6 秒 |
| 手榴彈 | 地點 | 拋物體（越過牆）→ 落地後 0.7 秒引信 → 圓形爆炸，對障礙物 2 倍傷害 | 130 傷害、半徑 2.3、射程 9、冷卻 9 秒 |
| 震盪衝擊 | 方向 | 蓄力 0.2 秒 → 前方長方形（3.5×2.6）：傷害＋擊退 4 格＋暈眩 | 40 傷害、暈眩 1.2 秒、冷卻 12 秒 |

天賦（2 級、4 級二選一）：穿甲彈（步槍＋40）／加大藥量（手榴彈範圍＋0.9）、廣角噴口（散彈角度＋30°）／重擊（暈眩＋0.8 秒）。都只是改技能 `p` 裡的數字。

身體：生命 620、普攻 20（射程 5.5）、速度 3.3、碰撞半徑 0.45。

數值都是測試用，還沒做平衡。

### 環境

- **障礙物**：石堆（1×1、耐久 260）、掩體（2×1 沙包、520）、木箱（1×1、90）。擋路、擋子彈；打壞了消失。手榴彈對障礙物加倍。
- **狀態**：暈眩（不能動、不能打、不能放技能、打斷蓄力）、緩速、定身（不能動但能打）、破防（受到傷害增加）、腎上腺素（加速、增傷）。
- **測試區場地**（44×30）：幾塊岩石、散布的障礙物、8 個訓練假人（不還手）、可開關的敵人波次（每 12 秒從右邊兩個入口各來 3 名步槍兵）。英雄倒下會在起點復活。「英雄升一級」按鈕用來測天賦。

### 英雄模型規範（比 RTS 單位細很多）

RTS 單位是烘成小圖片（8 方向 × 幾格動作）；英雄在測試區是**即時 3D**：

- 平滑轉向（不是 8 個方向），一直面向瞄準點。
- **分層動作**：腿播待命或跑步，上半身播技能；站著不動時整個身體播技能。所以英雄要有「上半身能單獨播」的技能動作，腿的骨頭命名以 `leg`、`shin`、`foot`、`hip` 開頭。
- 每個技能一個動作，名字就是技能 id（`rifle`、`shotgun`、`grenade`、`concussion`）；沒有的話用 `attack`。蓄力技能的動作前段就是蓄力（`concussion` 0.2 秒拉手、0.27 秒出拳），要和技能的 `windup` 對上。
- 反應動作：`hit`（受擊後仰）、`stun`（循環：頭晃、手垂下）、`death`。
- 特效骨頭：平常 `scale: 0`，動作裡放大，例如槍口閃光 `muzzle`、散彈噴焰 `blast`、手上的手榴彈 `nade`（出手瞬間縮回 0）、衝擊波 `shock`。
- 大小：模型以「格」為單位，高約 1.6～1.7，遊戲裡放大成碰撞半徑 × 3 倍（突擊隊長約 2.2 格高）。腳在 y=0，面向 +z，右手在 −x。
- 細節量：突擊隊長 74 個零件、11 個動作（RTS 步槍兵約 20 個零件、4 個動作）。骨架多了胸、手、腳掌，披風兩片、背包天線會晃。
- 顏色：隊伍色在頭盔、肩甲、胸甲、護膝、背包條紋、槍身上；其他顏色避開藍紅黃綠（同 `docs/art.md`）。
- 產生程式：`prototypes/character-lab/gen_hero.py`（同一個世界觀「未來戰爭」）；模型在 `src/art/models/heroes/`。

### 畫面回饋

- 瞄準：按住技能時顯示施放距離圈與技能形狀（子彈的直線、扇形、長方形、落點圓）；直接操控平常有一條短的瞄準線。
- 施放：槍口閃光、子彈曳光、手榴彈拋物線（地面有影子與落點標記）、延遲範圍的紅色警示（倒數填滿）、爆炸（亮核、火圈、碎片、焦痕、畫面震動）、扇形與長方形的閃光和噴射線、命中火花。
- 被打：受擊閃白、受擊動作、浮起的傷害數字；暈眩頭上轉星星、緩速腳下藍圈、定身綠藤、被擊飛時有速度線。
- 障礙物：受損會下沉、傾斜，壞掉時碎石四散。
- 介面：英雄血量、等級經驗、技能按鈕（冷卻倒數）、升級時二選一天賦。

### 想請教的問題（給建議用）

1. **手感**：直接操控和點地移動，哪一種適合這個遊戲？兩種都留嗎？手機要不要只留一種？
2. **一般攻擊**：直接操控時自動射擊射程內的敵人（不用一直點），還是改成按住左鍵才射？自動射擊對手機友善，但少了操作感。使用者 12/20 提議取消自動攻擊、改成切換武器朝指定方向射擊（見 `docs/vision.md`）。
3. **障礙物與一般攻擊**：現在只有技能會被擋，單位的一般攻擊不會（RTS 平衡沒動）。要不要讓一般攻擊也被擋？（掩體會變得非常重要，RTS 的節奏也會變。）
4. **技能組**：四個技能各有定位（點射、近距離爆發、越牆範圍、控場），還缺什麼？位移技（翻滾、衝刺）要不要列為每個英雄的標配？
5. **AI 英雄**：AI 不會躲技能，所以技能不要只靠「躲開」來平衡；延遲範圍（手榴彈）對 AI 是否太強或太弱？
6. **模型細節**：即時 3D 英雄目前約 74 個零件（手機效能還沒實測）。要往更細（手指、臉）走，還是維持這種塊狀、靠輪廓與動作取勝？
7. **技能積木**：還需要哪些積木？候選：召喚物、持續區域（燃燒地面）、連鎖彈跳、護盾值、拉近（鉤子）、標記後引爆。
8. **與 RTS 的接合**：英雄放回對戰時，玩家直接操作英雄、軍隊交給 AI；畫面要在「英雄近景」和「戰場全景」之間怎麼切？

### 已知限制

- 數值沒有平衡；AI（腳本 bot、LLM）還不會用 effects 技能。
- 對戰（RTS）裡還沒有這位英雄、也沒有障礙物；這些只在測試區。
- 技能要改 JSON；內容編輯器還不認得 effects 技能。
- 測試區在本機跑，沒有處理連線延遲。


## 2. 技能積木（effects 技能）

v0.31 起，技能除了原本的 `buff`、`strike`、`dash` 三種寫死的類型，多了一種 `effects`：技能本身只是一串「效果積木」的組合，寫在內容包的資料裡。開發者、玩家或 AI 都可以照這份說明組出新技能，不用改程式。

範例都在 `content/hero-lab.json`（英雄測試區用的內容，疊在 `default.json` 上）。程式在 `src/sim/effects.ts`，驗證在 `src/content/compile.ts`。

### 一個技能長這樣

```jsonc
"grenade": {
  "name": "手榴彈",
  "text": "給 AI 看的一句英文說明",
  "kind": "effects",
  "target": "point",        // direction（朝一個方向）| point（地上一點）| self（自己）
  "range": 9,                // 施放距離（格）；拋物體不會超過它，子彈預設飛這麼遠
  "cooldown": 9,             // 秒
  "unlock": 1,               // 幾級解鎖
  "windup": 0,               // 選填：蓄力秒數，期間英雄站著不動；被暈眩就取消
  "p": { "damage": 130, "radius": 2.3, "fuse": 0.7 },   // 這個技能的數字
  "effects": [
    { "do": "lob", "speed": 10, "onLand": [
      { "do": "area", "shape": "circle", "radius": "$radius", "delay": "$fuse", "structures": 2,
        "onHit": [ { "do": "damage", "amount": "$damage" } ] }
    ] }
  ]
}
```

- 數字可以直接寫，也可以寫成 `"$鍵"`，引用這個技能 `p` 裡的數字。**天賦只改 `p`**（`{ "on": "grenade", "key": "radius", "add": 0.9 }`），所以想讓天賦能調的數字就放進 `p`、在效果裡用 `"$鍵"`。
- 時間一律是秒，施放時換成遊戲的節拍。
- `target: "point"` 的技能，點太遠會自動拉回施放距離內（瞄準不會因為差一點而失敗）。
- effects 技能不能指定單位（`target: "unit"`）；要「打到第一個」用子彈，要「打一群」用範圍。

### 積木

每個積木是 `{ "do": "<種類>", ... }`。有 `onHit`、`onLand`、`onEnd` 的積木，會在那個時間點、那個位置，執行裡面的另一串積木；最多巢狀 6 層。

| 積木 | 做什麼 | 欄位 |
|---|---|---|
| `projectile` | 一發子彈，朝瞄準方向直線飛，碰到**第一個**擋路的東西就停 | `speed`（格／秒）、`range`（選填，預設技能的 `range`）、`width`（子彈半徑，預設 0.15）、`pierce`（選填，穿過單位繼續飛，每個單位只打一次）、`onHit`（打到的東西）、`onEnd`（停下的地方：打到東西或飛完） |
| `lob` | 拋物體，越過一切落在目標點 | `speed`（格／秒，決定飛多久）、`onLand`（落地點） |
| `area` | 一個形狀內的所有目標 | `shape`：`circle`（圓）／`cone`（扇形，`angle` 全角度）／`line`（長方形，`width` 寬）；`radius`（半徑或長度）；`at`：`caster`（從施放者身上，扇形和長方形朝瞄準方向）或 `here`（現在的位置，例如落地點）；`delay`（秒，先顯示警示再生效）；`who`：`enemies`（預設）／`allies`／`all`；`blocked`（被岩石和障礙物擋住的打不到）；`structures`（對建築和障礙物的傷害倍率，0 表示不打）；`onHit` |
| `damage` | 對「被打到的那個」造成傷害 | `amount`；施放者身上的增傷狀態會算進去；對建築和障礙物乘上 `structures` |
| `heal` | 補血 | `amount` |
| `knockback` | 把「被打到的那個」從效果中心推開 | `distance`（格）、`time`（秒，預設 0.25）；撞牆就停 |
| `status` | 給「被打到的那個」一個狀態 | `id`（內容包 `statuses` 裡的狀態）、`duration`（秒）；同一種狀態重複給會重新計時 |
| `dash` | 施放者自己朝瞄準方向衝 | `distance`、`speed`、`onEnd`（衝完的位置） |

沒有「被打到的那個」時（例如寫在最外層的 `heal`、`status`），作用在施放者自己身上，所以「給自己加速」就是 `[{ "do": "status", "id": "adrenaline", "duration": 4 }]`。

### 什麼會擋住

- **岩石地形**擋住子彈、擋住 `blocked` 的範圍效果；拋物體不受影響。
- **障礙物**（內容包 `props`：石堆、掩體、木箱…）擋路、擋子彈、擋 `blocked` 的範圍；子彈打到障礙物會打它，打壞了就消失、讓出路。障礙物放在地圖上（測試區的配置在 `src/sim/sandbox.ts`）。
- 建築不擋子彈，會被打（敵方的）。
- 一般攻擊（單位自動開火）目前**不**被障礙物擋，只有技能會（見 `docs/hero.md` 待討論）。

### 狀態（`statuses`）

```jsonc
"statuses": {
  "stun": { "name": "暈眩", "text": "cannot move, attack or use skills", "stun": true },
  "slow": { "name": "緩速", "text": "moves slower", "speedMult": 0.55 },
  "root": { "name": "定身", "text": "cannot move, can still shoot", "root": true },
  "exposed": { "name": "破防", "text": "takes more damage", "damageTakenMult": 1.25 },
  "adrenaline": { "name": "腎上腺素", "text": "moves faster and hits harder", "speedMult": 1.35, "damageMult": 1.2 }
}
```

- `stun`：不能移動、攻擊、施放技能，蓄力中的技能取消。
- `root`：不能移動，還能攻擊和施放。
- `speedMult`、`damageMult`、`damageTakenMult`：移動速度、造成傷害、受到傷害的倍率。
- 觀察裡單位的 `buffs` 會出現 `status:<id>`（例如 `status:stun`），畫面依此畫星星、藍圈等記號。

### 障礙物（`props`）

```jsonc
"props": { "rocks": { "name": "石堆", "w": 1, "h": 1, "hp": 260 } }
```

`w`、`h` 是占的格數，`hp` 是耐久。外觀目前依 id 畫（`rocks`、`cover`、`crate` 有自己的模型，其他是方塊）。

### 公平與確定性

模擬裡只用加減乘除與開根號（扇形的角度用多項式算 cos），所以每台電腦算出一樣的結果；同時打到兩個東西時不依 id 決定先後；左右或上下互換的兩次施放結果互為鏡像（`tests/effects.test.ts`）。

### 武器（v0.33）

技能加上 `"weapon": true` 就是武器：跟隨視角裡按住開火會一直施放手上的武器（冷卻好就再射一次），可以在幾把武器之間切換。武器就是冷卻很短的 effects 技能，所以攻擊間隔就是 `cooldown`：測試區的突擊步槍 0.15 秒、霰彈槍 0.9 秒、手榴彈 6 秒。

### 還沒做

- 召喚物、持續區域（例如燃燒地面每秒傷害）、連鎖彈跳、護盾值。
- 技能編輯器的畫面：現在要改 JSON；內容編輯器還不認得 effects 技能的欄位。
- AI 代理的技能說明：腳本 bot 還不會用 effects 技能。


## 3. 模型格式（與角色編輯器送給 Claude 的說明相同）

You design low-detail 3D models for a top-down strategy game. They are drawn small (about 40 pixels tall) from a tilted camera, so silhouette, proportions, colour areas and one or two signature features matter; fine detail does not.

A model is JSON: {"name", "palette": {slot: "#rrggbb"}, "bones": [{"id","parent"?,"at":[x,y,z],"rot"?:[deg,deg,deg],"scale"?: number (0 hides it until an animation grows it, e.g. a muzzle flash)}],
"parts": [{"bone"?, "shape", "size", "at"?:[x,y,z], "rot"?:[deg x,y,z], "color": palette slot | "team" | "teamDark", "mirror"?: true | boneId, "glow"?: bool, "seg"?, "cut"?, "round"?, "arc"?, "detail"?, "points"?, "depth"?, "bevel"?}],
"anims": {"idle"|"walk"|"attack": {"length": seconds, "loop"?: false, "tracks": {"<bone>.rot.<x|y|z>" (degrees) | "<bone>.pos.<x|y|z>" | "<bone>.scale.<all|x|y|z>": [[time, value, ease?], ...]}}}}
Shapes and size: box [w,h,d] (round = corner radius); sphere [w,h,d] (cut 0..1 keeps the top part); cyl [rTop,h,rBottom]; cone [r,h]; capsule [r,length]; torus [r,thickness] (arc degrees); rock [w,h,d] faceted lump (detail 0|1); gem [w,h,d] octahedron; lathe points [[r,y],...]; extrude points [[x,y],...] outline in the x/y plane, depth along z.
Space: y up, the model faces +z, its right hand is -x. Parts sit at "at" relative to their bone; bones are relative to their parent. "mirror": a copy at -x (on the same bone, or on the named bone, e.g. armR -> armL).
Units: about 1.2-1.8 tall, feet at y=0, centred on the origin. Buildings: 1 unit = 1 map tile, footprint centred on the origin, ground at y=0.
Team colour: use "team" and "teamDark" on parts that should show which side the model is on (the game recolours them per player); keep enough of it to read at 40 pixels. Keep every other colour away from team-like hues (blue, red, yellow, green), or a unit can read as the wrong side.
Ease: sine (default), linear, in, out, back. Units need idle, walk and attack, and may have death ("loop": false, ending lying still; without one the game topples the model backwards); buildings need idle (attack if they shoot) and sink into the ground on their own when destroyed.
Keep it readable from above at small size: a clear silhouette, a few big signature features, not many tiny parts.

英雄另外的規範見第 1 節「英雄模型規範」：分層動作（腿的骨頭以 leg/shin/foot/hip 開頭）、每個技能一個同名動作、hit/stun/death、特效骨頭平常 scale 0。

## 4. 測試區內容（content/hero-lab.json，疊在 content/default.json 上）

```json
{
  "notes": "英雄測試區的內容，疊加在 default.json 上（見 docs/skills.md）。技能由效果積木組成，數字可以寫成 \"$鍵\" 引用技能的 p，天賦改 p 就會改到效果。",
  "statuses": {
    "stun": {
      "name": "暈眩",
      "text": "cannot move, attack or use skills",
      "stun": true
    },
    "slow": {
      "name": "緩速",
      "text": "moves slower",
      "speedMult": 0.55
    },
    "root": {
      "name": "定身",
      "text": "cannot move, can still shoot",
      "root": true
    },
    "exposed": {
      "name": "破防",
      "text": "takes more damage",
      "damageTakenMult": 1.25
    },
    "adrenaline": {
      "name": "腎上腺素",
      "text": "moves faster and hits harder",
      "speedMult": 1.35,
      "damageMult": 1.2
    }
  },
  "props": {
    "rocks": {
      "name": "石堆",
      "w": 1,
      "h": 1,
      "hp": 260
    },
    "cover": {
      "name": "掩體",
      "w": 2,
      "h": 1,
      "hp": 520
    },
    "crate": {
      "name": "木箱",
      "w": 1,
      "h": 1,
      "hp": 90
    }
  },
  "units": {
    "trooper": {
      "name": "突擊隊長",
      "hp": 620,
      "damage": 20,
      "range": 5.5,
      "cooldown": 0.7,
      "speed": 3.3,
      "sight": 10,
      "radius": 0.45,
      "cost": 0,
      "buildTime": 0,
      "pop": 0,
      "hero": true
    },
    "dummy": {
      "name": "訓練假人",
      "hp": 600,
      "damage": 0,
      "range": 0.6,
      "cooldown": 1,
      "speed": 0,
      "sight": 4,
      "radius": 0.4,
      "cost": 0,
      "buildTime": 0,
      "pop": 0
    },
    "trooper_follow": {
      "name": "突擊隊長（跟隨視角）",
      "hp": 620,
      "damage": 20,
      "range": 5.5,
      "cooldown": 0.7,
      "speed": 3.3,
      "sight": 10,
      "radius": 0.45,
      "cost": 0,
      "buildTime": 0,
      "pop": 0,
      "hero": true,
      "cone": {
        "angle": 110,
        "range": 13,
        "near": 2.5
      }
    }
  },
  "skills": {
    "rifle": {
      "name": "精準步槍",
      "text": "a fast shot that stops at the first enemy, building or obstacle in its way; rock and cover block it",
      "kind": "effects",
      "target": "direction",
      "range": 13,
      "cooldown": 1.5,
      "unlock": 1,
      "p": {
        "damage": 80,
        "speed": 32
      },
      "effects": [
        {
          "do": "projectile",
          "speed": "$speed",
          "width": 0.15,
          "onHit": [
            {
              "do": "damage",
              "amount": "$damage"
            }
          ]
        }
      ]
    },
    "shotgun": {
      "name": "散彈槍",
      "text": "a cone in front: hits everyone in it that is not behind rock or cover, shoves them back a little and slows them",
      "kind": "effects",
      "target": "direction",
      "range": 4.5,
      "cooldown": 6,
      "unlock": 1,
      "p": {
        "damage": 95,
        "radius": 4.5,
        "angle": 70,
        "slow": 1.5
      },
      "effects": [
        {
          "do": "area",
          "shape": "cone",
          "at": "caster",
          "radius": "$radius",
          "angle": "$angle",
          "blocked": true,
          "structures": 0.5,
          "onHit": [
            {
              "do": "damage",
              "amount": "$damage"
            },
            {
              "do": "knockback",
              "distance": 0.9,
              "time": 0.15
            },
            {
              "do": "status",
              "id": "slow",
              "duration": "$slow"
            }
          ]
        }
      ]
    },
    "grenade": {
      "name": "手榴彈",
      "text": "thrown over walls to a point; goes off after a short fuse, hurting enemies around it and breaking obstacles",
      "kind": "effects",
      "target": "point",
      "range": 9,
      "cooldown": 9,
      "unlock": 1,
      "p": {
        "damage": 130,
        "radius": 2.3,
        "fuse": 0.7
      },
      "effects": [
        {
          "do": "lob",
          "speed": 10,
          "onLand": [
            {
              "do": "area",
              "shape": "circle",
              "radius": "$radius",
              "delay": "$fuse",
              "structures": 2,
              "onHit": [
                {
                  "do": "damage",
                  "amount": "$damage"
                }
              ]
            }
          ]
        }
      ]
    },
    "concussion": {
      "name": "震盪衝擊",
      "text": "after a short wind-up, a blast in front pushes enemies far back and stuns them",
      "kind": "effects",
      "target": "direction",
      "range": 3.5,
      "cooldown": 12,
      "unlock": 1,
      "windup": 0.2,
      "p": {
        "damage": 40,
        "distance": 4,
        "stun": 1.2,
        "length": 3.5,
        "width": 2.6
      },
      "effects": [
        {
          "do": "area",
          "shape": "line",
          "at": "caster",
          "radius": "$length",
          "width": "$width",
          "onHit": [
            {
              "do": "damage",
              "amount": "$damage"
            },
            {
              "do": "knockback",
              "distance": "$distance",
              "time": 0.3
            },
            {
              "do": "status",
              "id": "stun",
              "duration": "$stun"
            }
          ]
        }
      ]
    },
    "assault_rifle": {
      "name": "突擊步槍",
      "text": "rapid fire: each shot stops at the first thing in its way",
      "kind": "effects",
      "target": "direction",
      "range": 12,
      "cooldown": 0.15,
      "unlock": 1,
      "weapon": true,
      "p": {
        "damage": 14,
        "speed": 36
      },
      "effects": [
        {
          "do": "projectile",
          "speed": "$speed",
          "width": 0.12,
          "onHit": [
            {
              "do": "damage",
              "amount": "$damage"
            }
          ]
        }
      ]
    },
    "pump_shotgun": {
      "name": "霰彈槍",
      "text": "a wide blast in front, slow to reload; cover blocks it",
      "kind": "effects",
      "target": "direction",
      "range": 4.5,
      "cooldown": 0.9,
      "unlock": 1,
      "weapon": true,
      "p": {
        "damage": 60,
        "radius": 4.5,
        "angle": 55
      },
      "effects": [
        {
          "do": "area",
          "shape": "cone",
          "at": "caster",
          "radius": "$radius",
          "angle": "$angle",
          "blocked": true,
          "structures": 0.5,
          "onHit": [
            {
              "do": "damage",
              "amount": "$damage"
            },
            {
              "do": "knockback",
              "distance": 0.6,
              "time": 0.12
            }
          ]
        }
      ]
    },
    "frag": {
      "name": "手榴彈",
      "text": "thrown over walls to a point; goes off after a short fuse, hurting enemies around it and breaking obstacles",
      "kind": "effects",
      "target": "point",
      "range": 9,
      "cooldown": 6,
      "unlock": 1,
      "p": {
        "damage": 130,
        "radius": 2.3,
        "fuse": 0.7
      },
      "effects": [
        {
          "do": "lob",
          "speed": 10,
          "onLand": [
            {
              "do": "area",
              "shape": "circle",
              "radius": "$radius",
              "delay": "$fuse",
              "structures": 2,
              "onHit": [
                {
                  "do": "damage",
                  "amount": "$damage"
                }
              ]
            }
          ]
        }
      ],
      "weapon": true
    }
  },
  "talents": {
    "rifle_heavy": {
      "name": "穿甲彈",
      "text": "rifle hits harder",
      "mods": [
        {
          "on": "rifle",
          "key": "damage",
          "add": 40
        }
      ]
    },
    "nade_wide": {
      "name": "加大藥量",
      "text": "grenade blast is wider",
      "mods": [
        {
          "on": "grenade",
          "key": "radius",
          "add": 0.9
        }
      ]
    },
    "shot_wide": {
      "name": "廣角噴口",
      "text": "shotgun cone is wider",
      "mods": [
        {
          "on": "shotgun",
          "key": "angle",
          "add": 30
        }
      ]
    },
    "conc_long": {
      "name": "重擊",
      "text": "concussion stuns longer",
      "mods": [
        {
          "on": "concussion",
          "key": "stun",
          "add": 0.8
        }
      ]
    }
  },
  "heroes": {
    "trooper": {
      "skills": [
        "rifle",
        "shotgun",
        "grenade",
        "concussion"
      ],
      "talents": {
        "2": [
          "rifle_heavy",
          "nade_wide"
        ],
        "4": [
          "shot_wide",
          "conc_long"
        ]
      }
    },
    "trooper_follow": {
      "skills": [
        "assault_rifle",
        "pump_shotgun",
        "frag",
        "concussion"
      ],
      "talents": {}
    }
  }
}
```

## 5. 英雄模型：突擊隊長（src/art/models/heroes/trooper.json）

```json
{"name":"突擊隊長","palette":{"steel":"#5f646b","steelDark":"#34383d","gunmetal":"#474b51","brass":"#b8913f","coat":"#5c5f4b","coatDark":"#424536","leather":"#5b4130","parchment":"#d8ccaa","lens":"#c4f4ff","flash":"#ffe9a6","vent":"#ffb04a","skin":"#d8b39a","concrete":"#8e8a80","concreteDark":"#6a675f","ore":"#9ef0d0","visor":"#9ff3ff","cloth":"#4f5341","clothDark":"#3a3d30","strap":"#3f2e22","pouch":"#5a5c46","shock":"#bfe9ff","nade":"#3f4a2e","straw":"#c9b26a","wood":"#7b5a39","sack":"#b8a47c","paint":"#e9e2cf"},"bones":[{"id":"hip","at":[0,0.67,0]},{"id":"torso","parent":"hip","at":[0,0.06,0]},{"id":"chest","parent":"torso","at":[0,0.26,0]},{"id":"head","parent":"chest","at":[0,0.38,0.02]},{"id":"armR","parent":"chest","at":[-0.3,0.27,0]},{"id":"foreR","parent":"armR","at":[0,-0.27,0]},{"id":"handR","parent":"foreR","at":[0,-0.22,0]},{"id":"armL","parent":"chest","at":[0.3,0.27,0]},{"id":"foreL","parent":"armL","at":[0,-0.27,0]},{"id":"handL","parent":"foreL","at":[0,-0.22,0]},{"id":"legR","parent":"hip","at":[-0.14,-0.02,0]},{"id":"shinR","parent":"legR","at":[0,-0.32,0]},{"id":"footR","parent":"shinR","at":[0,-0.28,0]},{"id":"legL","parent":"hip","at":[0.14,-0.02,0]},{"id":"shinL","parent":"legL","at":[0,-0.32,0]},{"id":"footL","parent":"shinL","at":[0,-0.28,0]},{"id":"gun","parent":"handR","at":[0,-0.02,0],"rot":[90,0,0]},{"id":"muzzle","parent":"gun","at":[0,0.06,0.86],"scale":0},{"id":"blast","parent":"gun","at":[0,-0.06,0.62],"scale":0},{"id":"pump","parent":"gun","at":[0,-0.06,0.42]},{"id":"nade","parent":"handL","at":[0,-0.04,0.02],"scale":0},{"id":"shock","parent":"handL","at":[0,-0.08,0],"scale":0},{"id":"coil","parent":"foreL","at":[0,-0.1,0]},{"id":"cloakR","parent":"torso","at":[-0.12,0.02,-0.17]},{"id":"cloakL","parent":"torso","at":[0.12,0.02,-0.17]},{"id":"pack","parent":"chest","at":[0,0.08,-0.2]},{"id":"antenna","parent":"pack","at":[-0.12,0.22,-0.03]}],"parts":[{"bone":"legR","shape":"capsule","size":[0.085,0.17],"at":[0,-0.16,0],"color":"cloth","mirror":"legL"},{"bone":"legR","shape":"box","size":[0.09,0.12,0.05],"at":[-0.05,-0.15,0.03],"color":"pouch","round":0.02,"mirror":"legL"},{"bone":"shinR","shape":"cyl","size":[0.08,0.26,0.09],"at":[0,-0.14,0],"color":"steel","seg":10,"mirror":"shinL"},{"bone":"shinR","shape":"box","size":[0.11,0.14,0.06],"at":[0,-0.08,0.06],"color":"steelDark","round":0.02,"mirror":"shinL"},{"bone":"shinR","shape":"sphere","size":[0.12,0.1,0.1],"at":[0,0,0.05],"color":"team","mirror":"shinL"},{"bone":"footR","shape":"box","size":[0.13,0.09,0.26],"at":[0,0,0.05],"color":"steelDark","round":0.035,"mirror":"footL"},{"bone":"footR","shape":"box","size":[0.14,0.03,0.27],"at":[0,-0.045,0.05],"color":"strap","round":0.01,"mirror":"footL"},{"bone":"hip","shape":"box","size":[0.4,0.14,0.27],"at":[0,-0.02,0],"color":"clothDark","round":0.04},{"bone":"torso","shape":"box","size":[0.44,0.07,0.3],"at":[0,0,0],"color":"strap","round":0.02},{"bone":"torso","shape":"box","size":[0.08,0.08,0.04],"at":[0,0,0.16],"color":"brass","round":0.01},{"bone":"torso","shape":"box","size":[0.09,0.1,0.07],"at":[-0.16,-0.02,0.13],"color":"pouch","round":0.02,"mirror":true},{"bone":"torso","shape":"sphere","size":[0.075,0.09,0.075],"at":[-0.2,-0.03,-0.06],"color":"nade","mirror":true},{"bone":"torso","shape":"cyl","size":[0.012,0.03,0.012],"at":[-0.2,0.025,-0.06],"color":"brass","seg":6,"mirror":true},{"bone":"torso","shape":"box","size":[0.12,0.2,0.05],"at":[-0.17,-0.12,0.11],"color":"steel","round":0.02,"rot":[-8,0,6],"mirror":true},{"bone":"torso","shape":"box","size":[0.4,0.3,0.27],"at":[0,0.16,0],"color":"cloth","round":0.06},{"bone":"chest","shape":"box","size":[0.48,0.32,0.32],"at":[0,0.13,0],"color":"steelDark","round":0.07},{"bone":"chest","shape":"box","size":[0.42,0.22,0.07],"at":[0,0.17,0.15],"color":"team","round":0.03},{"bone":"chest","shape":"box","size":[0.34,0.06,0.03],"at":[0,0.06,0.185],"color":"steel","round":0.01},{"bone":"chest","shape":"gem","size":[0.1,0.11,0.03],"at":[0,0.19,0.19],"color":"brass"},{"bone":"chest","shape":"box","size":[0.08,0.04,0.02],"at":[-0.13,0.25,0.19],"color":"visor","glow":true,"mirror":true},{"bone":"chest","shape":"cyl","size":[0.15,0.08,0.17],"at":[0,0.32,0],"color":"steel","seg":12},{"bone":"chest","shape":"box","size":[0.06,0.5,0.03],"at":[0,0.12,0.17],"color":"strap","rot":[0,0,38]},{"bone":"chest","shape":"box","size":[0.04,0.05,0.03],"at":[-0.06,0.18,0.19],"color":"brass","rot":[0,0,38]},{"bone":"chest","shape":"box","size":[0.04,0.05,0.03],"at":[0.04,0.05,0.19],"color":"brass","rot":[0,0,38]},{"bone":"pack","shape":"box","size":[0.36,0.34,0.15],"at":[0,0,0],"color":"gunmetal","round":0.05},{"bone":"pack","shape":"box","size":[0.3,0.08,0.04],"at":[0,0.1,-0.08],"color":"team","round":0.02},{"bone":"pack","shape":"cyl","size":[0.05,0.3,0.05],"at":[0.13,-0.05,-0.05],"color":"steel","seg":10},{"bone":"pack","shape":"box","size":[0.07,0.07,0.03],"at":[-0.1,-0.08,-0.08],"color":"vent","glow":true,"round":0.01},{"bone":"antenna","shape":"cyl","size":[0.007,0.55,0.007],"at":[0,0.27,0],"color":"steelDark","seg":4},{"bone":"antenna","shape":"sphere","size":[0.03,0.03,0.03],"at":[0,0.55,0],"color":"visor","glow":true,"seg":6},{"bone":"cloakR","shape":"extrude","size":[],"at":[0,0,0],"color":"teamDark","points":[[-0.11,0],[0.11,0],[0.12,-0.5],[0.02,-0.46],[-0.1,-0.54]],"depth":0.02},{"bone":"cloakL","shape":"extrude","size":[],"at":[0,0,0],"color":"teamDark","points":[[-0.11,0],[0.11,0],[0.1,-0.54],[-0.02,-0.46],[-0.12,-0.5]],"depth":0.02},{"bone":"head","shape":"sphere","size":[0.29,0.27,0.31],"at":[0,0.08,0],"color":"team","cut":0.6},{"bone":"head","shape":"box","size":[0.05,0.04,0.32],"at":[0,0.17,-0.01],"color":"brass","round":0.01},{"bone":"head","shape":"box","size":[0.26,0.21,0.24],"at":[0,0,0.02],"color":"steel","round":0.07},{"bone":"head","shape":"box","size":[0.21,0.035,0.03],"at":[0,0.035,0.14],"color":"visor","glow":true,"round":0.01},{"bone":"head","shape":"box","size":[0.12,0.08,0.06],"at":[0,-0.06,0.14],"color":"steelDark","round":0.03},{"bone":"head","shape":"cyl","size":[0.03,0.05,0.03],"at":[-0.05,-0.07,0.17],"color":"gunmetal","rot":[90,0,0],"seg":8,"mirror":true},{"bone":"head","shape":"box","size":[0.04,0.11,0.1],"at":[-0.14,0.02,0],"color":"steelDark","round":0.02,"mirror":true},{"bone":"armR","shape":"sphere","size":[0.27,0.2,0.29],"at":[-0.03,0.03,0],"color":"team","cut":0.55},{"bone":"armR","shape":"torus","size":[0.125,0.02],"at":[-0.03,0.03,0],"color":"brass","rot":[90,0,0]},{"bone":"armR","shape":"box","size":[0.2,0.05,0.22],"at":[-0.05,-0.03,0],"color":"steelDark","round":0.02},{"bone":"armR","shape":"capsule","size":[0.065,0.15],"at":[0,-0.14,0],"color":"cloth"},{"bone":"foreR","shape":"cyl","size":[0.075,0.18,0.068],"at":[0,-0.09,0],"color":"steel","seg":10},{"bone":"handR","shape":"sphere","size":[0.1,0.09,0.11],"at":[0,-0.02,0],"color":"steelDark"},{"bone":"armL","shape":"sphere","size":[0.23,0.17,0.25],"at":[0.02,0.03,0],"color":"team","cut":0.55},{"bone":"armL","shape":"capsule","size":[0.065,0.15],"at":[0,-0.14,0],"color":"cloth"},{"bone":"foreL","shape":"cyl","size":[0.1,0.2,0.085],"at":[0,-0.1,0],"color":"gunmetal","seg":10},{"bone":"coil","shape":"torus","size":[0.1,0.018],"at":[0,0.04,0],"color":"shock","rot":[90,0,0],"glow":true},{"bone":"coil","shape":"torus","size":[0.1,0.018],"at":[0,-0.04,0],"color":"shock","rot":[90,0,0],"glow":true},{"bone":"foreL","shape":"box","size":[0.05,0.08,0.08],"at":[0.09,-0.1,0],"color":"brass","round":0.01},{"bone":"handL","shape":"box","size":[0.14,0.12,0.14],"at":[0,-0.03,0],"color":"steelDark","round":0.03},{"bone":"handL","shape":"box","size":[0.12,0.03,0.03],"at":[0,-0.07,0.07],"color":"shock","glow":true},{"bone":"nade","shape":"sphere","size":[0.13,0.15,0.13],"at":[0,0,0],"color":"nade"},{"bone":"nade","shape":"cyl","size":[0.015,0.04,0.015],"at":[0,0.065,0],"color":"brass","seg":6},{"bone":"nade","shape":"box","size":[0.015,0.06,0.01],"at":[0.03,0.05,0],"color":"steel"},{"bone":"shock","shape":"torus","size":[0.22,0.03],"at":[0,0,0.08],"color":"shock","glow":true},{"bone":"shock","shape":"torus","size":[0.34,0.02],"at":[0,0,0.14],"color":"shock","glow":true},{"bone":"gun","shape":"box","size":[0.07,0.12,0.24],"at":[0,0,-0.18],"color":"leather","round":0.02},{"bone":"gun","shape":"box","size":[0.05,0.05,0.08],"at":[0,0.04,-0.32],"color":"steelDark","round":0.02},{"bone":"gun","shape":"box","size":[0.085,0.13,0.38],"at":[0,0.05,0.12],"color":"gunmetal","round":0.025},{"bone":"gun","shape":"box","size":[0.088,0.04,0.3],"at":[0,0.1,0.12],"color":"team","round":0.01},{"bone":"gun","shape":"box","size":[0.05,0.16,0.06],"at":[0,-0.07,0.04],"color":"steelDark","round":0.01},{"bone":"gun","shape":"cyl","size":[0.03,0.2,0.03],"at":[0,0.16,0.1],"color":"steelDark","rot":[90,0,0],"seg":8},{"bone":"gun","shape":"cyl","size":[0.034,0.02,0.034],"at":[0,0.16,0.21],"color":"visor","rot":[90,0,0],"seg":8,"glow":true},{"bone":"gun","shape":"cyl","size":[0.024,0.46,0.024],"at":[0,0.06,0.55],"color":"steelDark","rot":[90,0,0],"seg":8},{"bone":"gun","shape":"cyl","size":[0.036,0.08,0.036],"at":[0,0.06,0.8],"color":"brass","rot":[90,0,0],"seg":8},{"bone":"gun","shape":"cyl","size":[0.04,0.3,0.04],"at":[0,-0.06,0.48],"color":"steel","rot":[90,0,0],"seg":10},{"bone":"pump","shape":"cyl","size":[0.052,0.12,0.052],"at":[0,0,0],"color":"strap","rot":[90,0,0],"seg":10},{"bone":"gun","shape":"cyl","size":[0.048,0.03,0.048],"at":[0,-0.06,0.63],"color":"brass","rot":[90,0,0],"seg":10},{"bone":"muzzle","shape":"gem","size":[0.13,0.13,0.3],"at":[0,0,0.08],"color":"flash","glow":true},{"bone":"muzzle","shape":"gem","size":[0.24,0.07,0.07],"at":[0,0,0.04],"color":"flash","glow":true,"rot":[0,0,45]},{"bone":"blast","shape":"cone","size":[0.2,0.42],"at":[0,0,0.2],"color":"flash","rot":[90,0,0],"glow":true,"seg":10},{"bone":"blast","shape":"gem","size":[0.36,0.1,0.1],"at":[0,0,0.06],"color":"flash","glow":true}],"anims":{"idle":{"length":2.2,"tracks":{"hip.pos.y":[[0,0],[1.1,-0.012],[2.2,0]],"torso.rot.x":[[0,0],[1.1,2],[2.2,0]],"armR.rot.x":[[0,-28]],"armR.rot.z":[[0,14]],"foreR.rot.x":[[0,-62]],"armL.rot.x":[[0,-52]],"armL.rot.z":[[0,-36]],"foreL.rot.x":[[0,-52]],"handR.rot.x":[[0,0]],"cloakR.rot.x":[[0,6],[1.1,10],[2.2,6]],"cloakL.rot.x":[[0,10],[1.1,6],[2.2,10]],"antenna.rot.z":[[0,-4],[1.1,4],[2.2,-4]],"coil.scale.all":[[0,1],[1.1,1.12],[2.2,1]],"head.rot.y":[[0,0],[0.8,0],[1.2,14],[1.8,14],[2.2,0]]}},"walk":{"length":0.66,"tracks":{"legR.rot.x":[[0,32],[0.33,-34],[0.66,32]],"legL.rot.x":[[0,-34],[0.33,32],[0.66,-34]],"shinR.rot.x":[[0,8],[0.18480000000000002,62],[0.33,10],[0.66,8]],"shinL.rot.x":[[0,10],[0.33,8],[0.5148,62],[0.66,10]],"footR.rot.x":[[0,-10],[0.18480000000000002,20],[0.33,0],[0.66,-10]],"footL.rot.x":[[0,0],[0.33,-10],[0.5148,20],[0.66,0]],"hip.pos.y":[[0,-0.035],[0.165,0.03],[0.33,-0.035],[0.495,0.03],[0.66,-0.035]],"torso.rot.x":[[0,10]],"torso.rot.y":[[0,-7],[0.33,7],[0.66,-7]],"chest.rot.y":[[0,5],[0.33,-5],[0.66,5]],"cloakR.rot.x":[[0,30],[0.33,44],[0.66,30]],"cloakL.rot.x":[[0,44],[0.33,30],[0.66,44]],"antenna.rot.x":[[0,-12],[0.165,-24],[0.33,-12],[0.495,-24],[0.66,-12]],"armR.rot.x":[[0,-22]],"armR.rot.z":[[0,14]],"foreR.rot.x":[[0,-62]],"armL.rot.x":[[0,-48]],"armL.rot.z":[[0,-36]],"foreL.rot.x":[[0,-52]],"handR.rot.x":[[0,0]]}},"aim":{"length":1.6,"tracks":{"hip.pos.y":[[0,0],[0.8,-0.012],[1.6,0]],"torso.rot.x":[[0,0],[0.8,2],[1.6,0]],"armR.rot.x":[[0,-62]],"armR.rot.z":[[0,16]],"foreR.rot.x":[[0,-32]],"armL.rot.x":[[0,-76]],"armL.rot.z":[[0,-40]],"foreL.rot.x":[[0,-28]],"head.rot.x":[[0,6]],"chest.rot.y":[[0,-6]]}},"attack":{"length":0.45,"loop":false,"tracks":{"armR.rot.x":[[0,-62],[0.04,-74,"out"],[0.25,-62]],"armR.rot.z":[[0,16],[0.45,16]],"foreR.rot.x":[[0,-32],[0.45,-32]],"armL.rot.x":[[0,-76],[0.04,-86,"out"],[0.25,-76]],"armL.rot.z":[[0,-40],[0.45,-40]],"foreL.rot.x":[[0,-28],[0.45,-28]],"head.rot.x":[[0,6],[0.45,6]],"chest.rot.y":[[0,-6],[0.45,-6]],"chest.rot.x":[[0,0],[0.04,-6,"out"],[0.3,0]],"muzzle.scale.all":[[0,0,"linear"],[0,0,"linear"],[0.02,1,"linear"],[0.09,0.6,"linear"],[0.13,0,"linear"]]}},"rifle":{"length":0.45,"loop":false,"tracks":{"armR.rot.x":[[0,-62],[0.04,-74,"out"],[0.25,-62]],"armR.rot.z":[[0,16],[0.45,16]],"foreR.rot.x":[[0,-32],[0.45,-32]],"armL.rot.x":[[0,-76],[0.04,-86,"out"],[0.25,-76]],"armL.rot.z":[[0,-40],[0.45,-40]],"foreL.rot.x":[[0,-28],[0.45,-28]],"head.rot.x":[[0,6],[0.45,6]],"chest.rot.y":[[0,-6],[0.45,-6]],"chest.rot.x":[[0,0],[0.04,-6,"out"],[0.3,0]],"muzzle.scale.all":[[0,0,"linear"],[0,0,"linear"],[0.02,1,"linear"],[0.09,0.6,"linear"],[0.13,0,"linear"]]}},"shotgun":{"length":0.8,"loop":false,"tracks":{"armR.rot.x":[[0,-62],[0.05,-72,"out"],[0.3,-62]],"armR.rot.z":[[0,16],[0.8,16]],"foreR.rot.x":[[0,-32],[0.8,-32]],"armL.rot.x":[[0,-76],[0.05,-84,"out"],[0.3,-76],[0.42,-66],[0.55,-76]],"armL.rot.z":[[0,-40],[0.8,-40]],"foreL.rot.x":[[0,-28],[0.3,-28],[0.42,-46],[0.55,-28]],"head.rot.x":[[0,6],[0.8,6]],"chest.rot.y":[[0,-6],[0.8,-6]],"pump.pos.z":[[0,0],[0.3,0],[0.42,-0.12],[0.55,0]],"chest.rot.x":[[0,0],[0.05,-14,"out"],[0.4,0]],"hip.pos.z":[[0,0],[0.05,-0.06,"out"],[0.5,0]],"torso.rot.x":[[0,0],[0.05,-6,"out"],[0.45,0]],"blast.scale.all":[[0,0,"linear"],[0.02,1.3,"linear"],[0.1,1,"linear"],[0.16,0,"linear"]]}},"grenade":{"length":0.75,"loop":false,"tracks":{"armR.rot.x":[[0,-28],[0.3,-10],[0.75,-28]],"armR.rot.z":[[0,14],[0.75,14]],"foreR.rot.x":[[0,-62],[0.75,-62]],"armL.rot.x":[[0,-52],[0.12,-20],[0.3,-175,"in"],[0.42,-95,"out"],[0.6,-60],[0.75,-52]],"armL.rot.z":[[0,-36],[0.3,-15],[0.42,-10],[0.75,-36]],"foreL.rot.x":[[0,-52],[0.3,-90],[0.42,-10,"out"],[0.75,-52]],"handR.rot.x":[[0,0],[0.75,0]],"nade.scale.all":[[0,0,"linear"],[0.08,1,"linear"],[0.42,1,"linear"],[0.43,0,"linear"],[0.75,0,"linear"]],"chest.rot.y":[[0,0],[0.3,-32],[0.45,24,"out"],[0.75,0]],"chest.rot.x":[[0,0],[0.3,-10],[0.45,14,"out"],[0.75,0]],"hip.pos.y":[[0,0],[0.3,-0.03],[0.45,-0.05],[0.75,0]]}},"concussion":{"length":0.85,"loop":false,"tracks":{"armR.rot.x":[[0,-28],[0.27,-10],[0.85,-28]],"armR.rot.z":[[0,14],[0.85,14]],"foreR.rot.x":[[0,-62],[0.85,-62]],"armL.rot.x":[[0,-52],[0.2,-40,"in"],[0.27,-92,"out"],[0.5,-92],[0.85,-52]],"armL.rot.z":[[0,-36],[0.2,10],[0.27,-8,"out"],[0.5,-8],[0.85,-36]],"foreL.rot.x":[[0,-52],[0.2,-120],[0.27,-2,"out"],[0.5,-2],[0.85,-52]],"handR.rot.x":[[0,0],[0.85,0]],"chest.rot.y":[[0,0],[0.2,34],[0.27,-26,"out"],[0.5,-26],[0.85,0]],"torso.rot.x":[[0,0],[0.2,-6],[0.27,14,"out"],[0.5,10],[0.85,0]],"hip.pos.y":[[0,0],[0.2,-0.06],[0.3,-0.08],[0.85,0]],"legL.rot.x":[[0,0],[0.27,-30,"out"],[0.5,-30],[0.85,0]],"shinL.rot.x":[[0,0],[0.27,30,"out"],[0.5,30],[0.85,0]],"legR.rot.x":[[0,0],[0.27,18],[0.5,18],[0.85,0]],"coil.scale.all":[[0,1],[0.2,1.5],[0.27,1.2],[0.5,1]],"shock.scale.all":[[0,0,"linear"],[0.26,0,"linear"],[0.28,0.8,"linear"],[0.45,2.2,"out"],[0.5,0,"linear"]]}},"hit":{"length":0.35,"loop":false,"tracks":{"armR.rot.x":[[0,-28],[0.35,-28]],"armR.rot.z":[[0,14],[0.35,14]],"foreR.rot.x":[[0,-62],[0.35,-62]],"armL.rot.x":[[0,-52],[0.35,-52]],"armL.rot.z":[[0,-36],[0.35,-36]],"foreL.rot.x":[[0,-52],[0.35,-52]],"handR.rot.x":[[0,0],[0.35,0]],"chest.rot.x":[[0,0],[0.06,-18,"out"],[0.35,0]],"head.rot.x":[[0,0],[0.06,-16,"out"],[0.35,0]],"hip.pos.z":[[0,0],[0.06,-0.05,"out"],[0.35,0]]}},"stun":{"length":1.4,"tracks":{"armR.rot.x":[[0,-10]],"armR.rot.z":[[0,6]],"foreR.rot.x":[[0,-30]],"armL.rot.x":[[0,-6]],"armL.rot.z":[[0,-6]],"foreL.rot.x":[[0,-12]],"head.rot.x":[[0,22],[0.7,14],[1.4,22]],"head.rot.z":[[0,-14],[0.7,14],[1.4,-14]],"chest.rot.z":[[0,-6],[0.7,6],[1.4,-6]],"chest.rot.x":[[0,14]],"hip.pos.y":[[0,-0.06]],"shinR.rot.x":[[0,18]],"shinL.rot.x":[[0,18]],"legR.rot.x":[[0,-10]],"legL.rot.x":[[0,-10]]}},"death":{"length":1.1,"loop":false,"tracks":{"hip.pos.y":[[0,0],[0.33,-0.1,"in"],[0.8250000000000001,-0.54,"in"],[1.1,-0.52]],"hip.rot.x":[[0,0],[0.33,-8],[0.8250000000000001,-86,"in"],[1.1,-82]],"shinR.rot.x":[[0,0],[0.33,45],[0.8250000000000001,12],[1.1,8]],"shinL.rot.x":[[0,0],[0.33,35],[0.8250000000000001,6],[1.1,4]],"head.rot.x":[[0,0],[0.8250000000000001,10],[1.1,20]],"armR.rot.x":[[0,-28],[0.66,-8.4]],"armR.rot.z":[[0,14],[0.8250000000000001,-55]],"foreR.rot.x":[[0,-62],[0.66,-18.599999999999998]],"armL.rot.x":[[0,-52],[0.66,-15.6]],"armL.rot.z":[[0,-36],[0.8250000000000001,55]],"foreL.rot.x":[[0,-52],[0.66,-15.6]]}}},"notes":"hero: clips per skill (rifle, shotgun, grenade, concussion), hit, stun; legs come from idle/walk while a skill plays"}
```

## 6. 產生模型的程式（prototypes/character-lab/gen_hero.py，共用 gen_grim.py 的零件與動作）

```python
"""Hero test area models: 突擊隊長 (the trooper hero) and a training dummy.

A hero is played up close by one person, so it gets far more than an RTS unit: about four times
the parts, a separate clip for each skill (aim, rifle shot, shotgun, grenade throw, concussion
punch with a wind-up), hit and stun reactions, a run cycle and a death. The game layers the
clips: legs from idle/run, upper body from the skill being used (docs/hero.md).

Same world as 未來戰爭 (gen_grim.py): gunmetal, brass, olive cloth, team colour on helmet,
shoulders and chest. Original design.

    python3 prototypes/character-lab/gen_hero.py   # writes src/art/models/heroes/*.json
"""
import json, os, copy

from gen_grim import PALETTE, P, breathe, death_fall, flash_track

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
OUT = os.path.join(ROOT, 'src', 'art', 'models', 'heroes')

PAL = copy.deepcopy(PALETTE) | {
    'visor': '#9ff3ff', 'cloth': '#4f5341', 'clothDark': '#3a3d30', 'strap': '#3f2e22',
    'pouch': '#5a5c46', 'shock': '#bfe9ff', 'nade': '#3f4a2e', 'straw': '#c9b26a', 'wood': '#7b5a39',
    'sack': '#b8a47c', 'paint': '#e9e2cf',
}


def trooper():
    """突擊隊長: armoured assault captain. Long rifle with an underslung shotgun, grenade belt,
    a shock gauntlet on the left arm, cloak tails and a comms pack with an antenna."""
    leg = 0.32
    bones = [
        {'id': 'hip', 'at': [0, 2 * leg + 0.03, 0]},
        {'id': 'torso', 'parent': 'hip', 'at': [0, 0.06, 0]},
        {'id': 'chest', 'parent': 'torso', 'at': [0, 0.26, 0]},
        {'id': 'head', 'parent': 'chest', 'at': [0, 0.38, 0.02]},
        {'id': 'armR', 'parent': 'chest', 'at': [-0.3, 0.27, 0]},
        {'id': 'foreR', 'parent': 'armR', 'at': [0, -0.27, 0]},
        {'id': 'handR', 'parent': 'foreR', 'at': [0, -0.22, 0]},
        {'id': 'armL', 'parent': 'chest', 'at': [0.3, 0.27, 0]},
        {'id': 'foreL', 'parent': 'armL', 'at': [0, -0.27, 0]},
        {'id': 'handL', 'parent': 'foreL', 'at': [0, -0.22, 0]},
        {'id': 'legR', 'parent': 'hip', 'at': [-0.14, -0.02, 0]},
        {'id': 'shinR', 'parent': 'legR', 'at': [0, -leg, 0]},
        {'id': 'footR', 'parent': 'shinR', 'at': [0, -leg + 0.04, 0]},
        {'id': 'legL', 'parent': 'hip', 'at': [0.14, -0.02, 0]},
        {'id': 'shinL', 'parent': 'legL', 'at': [0, -leg, 0]},
        {'id': 'footL', 'parent': 'shinL', 'at': [0, -leg + 0.04, 0]},
        # weapon in the right hand, along +z
        {'id': 'gun', 'parent': 'handR', 'at': [0, -0.02, 0], 'rot': [90, 0, 0]},
        {'id': 'muzzle', 'parent': 'gun', 'at': [0, 0.06, 0.86], 'scale': 0},
        {'id': 'blast', 'parent': 'gun', 'at': [0, -0.06, 0.62], 'scale': 0},
        {'id': 'pump', 'parent': 'gun', 'at': [0, -0.06, 0.42]},
        # left hand things: a grenade that appears for the throw, the gauntlet's shock ring
        {'id': 'nade', 'parent': 'handL', 'at': [0, -0.04, 0.02], 'scale': 0},
        {'id': 'shock', 'parent': 'handL', 'at': [0, -0.08, 0], 'scale': 0},
        {'id': 'coil', 'parent': 'foreL', 'at': [0, -0.1, 0]},
        # cloth and kit that sway
        {'id': 'cloakR', 'parent': 'torso', 'at': [-0.12, 0.02, -0.17]},
        {'id': 'cloakL', 'parent': 'torso', 'at': [0.12, 0.02, -0.17]},
        {'id': 'pack', 'parent': 'chest', 'at': [0, 0.08, -0.2]},
        {'id': 'antenna', 'parent': 'pack', 'at': [-0.12, 0.22, -0.03]},
    ]
    parts = [
        # --- legs: cloth thighs with team knee guards, armoured shins, heavy boots
        P('legR', 'capsule', (0.085, 0.17), (0, -0.16, 0), 'cloth', mirror='legL'),
        P('legR', 'box', (0.09, 0.12, 0.05), (-0.05, -0.15, 0.03), 'pouch', round=0.02, mirror='legL'),
        P('shinR', 'cyl', (0.08, 0.26, 0.09), (0, -0.14, 0), 'steel', seg=10, mirror='shinL'),
        P('shinR', 'box', (0.11, 0.14, 0.06), (0, -0.08, 0.06), 'steelDark', round=0.02, mirror='shinL'),
        P('shinR', 'sphere', (0.12, 0.1, 0.1), (0, 0, 0.05), 'team', mirror='shinL'),
        P('footR', 'box', (0.13, 0.09, 0.26), (0, -0.0, 0.05), 'steelDark', round=0.035, mirror='footL'),
        P('footR', 'box', (0.14, 0.03, 0.27), (0, -0.045, 0.05), 'strap', round=0.01, mirror='footL'),
        # --- hips: armoured belt, pouches, grenades, holster plates
        P('hip', 'box', (0.4, 0.14, 0.27), (0, -0.02, 0), 'clothDark', round=0.04),
        P('torso', 'box', (0.44, 0.07, 0.3), (0, 0.0, 0), 'strap', round=0.02),
        P('torso', 'box', (0.08, 0.08, 0.04), (0, 0.0, 0.16), 'brass', round=0.01),
        P('torso', 'box', (0.09, 0.1, 0.07), (-0.16, -0.02, 0.13), 'pouch', round=0.02, mirror=True),
        P('torso', 'sphere', (0.075, 0.09, 0.075), (-0.2, -0.03, -0.06), 'nade', mirror=True),
        P('torso', 'cyl', (0.012, 0.03, 0.012), (-0.2, 0.025, -0.06), 'brass', seg=6, mirror=True),
        P('torso', 'box', (0.12, 0.2, 0.05), (-0.17, -0.12, 0.11), 'steel', round=0.02, rot=[-8, 0, 6], mirror=True),
        # --- torso: cloth body, layered chest armour in team colour, collar
        P('torso', 'box', (0.4, 0.3, 0.27), (0, 0.16, 0), 'cloth', round=0.06),
        P('chest', 'box', (0.48, 0.32, 0.32), (0, 0.13, 0), 'steelDark', round=0.07),
        P('chest', 'box', (0.42, 0.22, 0.07), (0, 0.17, 0.15), 'team', round=0.03),
        P('chest', 'box', (0.34, 0.06, 0.03), (0, 0.06, 0.185), 'steel', round=0.01),
        P('chest', 'gem', (0.1, 0.11, 0.03), (0, 0.19, 0.19), 'brass'),
        P('chest', 'box', (0.08, 0.04, 0.02), (-0.13, 0.25, 0.19), 'visor', glow=True, mirror=True),
        P('chest', 'cyl', (0.15, 0.08, 0.17), (0, 0.32, 0), 'steel', seg=12),
        # bandolier across the chest
        P('chest', 'box', (0.06, 0.5, 0.03), (0, 0.12, 0.17), 'strap', rot=[0, 0, 38]),
        P('chest', 'box', (0.04, 0.05, 0.03), (-0.06, 0.18, 0.19), 'brass', rot=[0, 0, 38]),
        P('chest', 'box', (0.04, 0.05, 0.03), (0.04, 0.05, 0.19), 'brass', rot=[0, 0, 38]),
        # --- pack with comms antenna and a light
        P('pack', 'box', (0.36, 0.34, 0.15), (0, 0, 0), 'gunmetal', round=0.05),
        P('pack', 'box', (0.3, 0.08, 0.04), (0, 0.1, -0.08), 'team', round=0.02),
        P('pack', 'cyl', (0.05, 0.3, 0.05), (0.13, -0.05, -0.05), 'steel', seg=10),
        P('pack', 'box', (0.07, 0.07, 0.03), (-0.1, -0.08, -0.08), 'vent', glow=True, round=0.01),
        P('antenna', 'cyl', (0.007, 0.55, 0.007), (0, 0.27, 0), 'steelDark', seg=4),
        P('antenna', 'sphere', (0.03, 0.03, 0.03), (0, 0.55, 0), 'visor', glow=True, seg=6),
        # --- cloak tails behind the legs
        P('cloakR', 'extrude', (), (0, 0, 0), 'teamDark', points=[[-0.11, 0], [0.11, 0], [0.12, -0.5], [0.02, -0.46], [-0.1, -0.54]], depth=0.02),
        P('cloakL', 'extrude', (), (0, 0, 0), 'teamDark', points=[[-0.11, 0], [0.11, 0], [0.1, -0.54], [-0.02, -0.46], [-0.12, -0.5]], depth=0.02),
        # --- head: helmet in team colour with a brass crest line, visor slit, breather
        P('head', 'sphere', (0.29, 0.27, 0.31), (0, 0.08, 0), 'team', cut=0.6),
        P('head', 'box', (0.05, 0.04, 0.32), (0, 0.17, -0.01), 'brass', round=0.01),
        P('head', 'box', (0.26, 0.21, 0.24), (0, 0.0, 0.02), 'steel', round=0.07),
        P('head', 'box', (0.21, 0.035, 0.03), (0, 0.035, 0.14), 'visor', glow=True, round=0.01),
        P('head', 'box', (0.12, 0.08, 0.06), (0, -0.06, 0.14), 'steelDark', round=0.03),
        P('head', 'cyl', (0.03, 0.05, 0.03), (-0.05, -0.07, 0.17), 'gunmetal', rot=[90, 0, 0], seg=8, mirror=True),
        P('head', 'box', (0.04, 0.11, 0.1), (-0.14, 0.02, 0.0), 'steelDark', round=0.02, mirror=True),
        # --- right arm: big team pauldron, armoured forearm
        P('armR', 'sphere', (0.27, 0.2, 0.29), (-0.03, 0.03, 0), 'team', cut=0.55),
        P('armR', 'torus', (0.125, 0.02), (-0.03, 0.03, 0), 'brass', rot=[90, 0, 0]),
        P('armR', 'box', (0.2, 0.05, 0.22), (-0.05, -0.03, 0), 'steelDark', round=0.02),
        P('armR', 'capsule', (0.065, 0.15), (0, -0.14, 0), 'cloth'),
        P('foreR', 'cyl', (0.075, 0.18, 0.068), (0, -0.09, 0), 'steel', seg=10),
        P('handR', 'sphere', (0.1, 0.09, 0.11), (0, -0.02, 0), 'steelDark'),
        # --- left arm: smaller pauldron, the shock gauntlet (oversized, glowing coils)
        P('armL', 'sphere', (0.23, 0.17, 0.25), (0.02, 0.03, 0), 'team', cut=0.55),
        P('armL', 'capsule', (0.065, 0.15), (0, -0.14, 0), 'cloth'),
        P('foreL', 'cyl', (0.1, 0.2, 0.085), (0, -0.1, 0), 'gunmetal', seg=10),
        P('coil', 'torus', (0.1, 0.018), (0, 0.04, 0), 'shock', rot=[90, 0, 0], glow=True),
        P('coil', 'torus', (0.1, 0.018), (0, -0.04, 0), 'shock', rot=[90, 0, 0], glow=True),
        P('foreL', 'box', (0.05, 0.08, 0.08), (0.09, -0.1, 0), 'brass', round=0.01),
        P('handL', 'box', (0.14, 0.12, 0.14), (0, -0.03, 0), 'steelDark', round=0.03),
        P('handL', 'box', (0.12, 0.03, 0.03), (0, -0.07, 0.07), 'shock', glow=True),
        P('nade', 'sphere', (0.13, 0.15, 0.13), (0, 0, 0), 'nade'),
        P('nade', 'cyl', (0.015, 0.04, 0.015), (0, 0.065, 0), 'brass', seg=6),
        P('nade', 'box', (0.015, 0.06, 0.01), (0.03, 0.05, 0), 'steel'),
        P('shock', 'torus', (0.22, 0.03), (0, 0, 0.08), 'shock', glow=True),
        P('shock', 'torus', (0.34, 0.02), (0, 0, 0.14), 'shock', glow=True),
        # --- rifle: stock, receiver, scope, long barrel, underslung shotgun with a pump
        P('gun', 'box', (0.07, 0.12, 0.24), (0, 0.0, -0.18), 'leather', round=0.02),
        P('gun', 'box', (0.05, 0.05, 0.08), (0, 0.04, -0.32), 'steelDark', round=0.02),
        P('gun', 'box', (0.085, 0.13, 0.38), (0, 0.05, 0.12), 'gunmetal', round=0.025),
        P('gun', 'box', (0.088, 0.04, 0.3), (0, 0.1, 0.12), 'team', round=0.01),
        P('gun', 'box', (0.05, 0.16, 0.06), (0, -0.07, 0.04), 'steelDark', round=0.01),
        P('gun', 'cyl', (0.03, 0.2, 0.03), (0, 0.16, 0.1), 'steelDark', rot=[90, 0, 0], seg=8),
        P('gun', 'cyl', (0.034, 0.02, 0.034), (0, 0.16, 0.21), 'visor', rot=[90, 0, 0], seg=8, glow=True),
        P('gun', 'cyl', (0.024, 0.46, 0.024), (0, 0.06, 0.55), 'steelDark', rot=[90, 0, 0], seg=8),
        P('gun', 'cyl', (0.036, 0.08, 0.036), (0, 0.06, 0.8), 'brass', rot=[90, 0, 0], seg=8),
        P('gun', 'cyl', (0.04, 0.3, 0.04), (0, -0.06, 0.48), 'steel', rot=[90, 0, 0], seg=10),
        P('pump', 'cyl', (0.052, 0.12, 0.052), (0, 0, 0), 'strap', rot=[90, 0, 0], seg=10),
        P('gun', 'cyl', (0.048, 0.03, 0.048), (0, -0.06, 0.63), 'brass', rot=[90, 0, 0], seg=10),
        # flashes
        P('muzzle', 'gem', (0.13, 0.13, 0.3), (0, 0, 0.08), 'flash', glow=True),
        P('muzzle', 'gem', (0.24, 0.07, 0.07), (0, 0, 0.04), 'flash', glow=True, rot=[0, 0, 45]),
        P('blast', 'cone', (0.2, 0.42), (0, 0, 0.2), 'flash', rot=[90, 0, 0], glow=True, seg=10),
        P('blast', 'gem', (0.36, 0.1, 0.1), (0, 0, 0.06), 'flash', glow=True),
    ]

    # Arm poses. Right hand on the grip, left hand on the pump; the gun lies along +z.
    ready = {'armR.rot.x': [[0, -28]], 'armR.rot.z': [[0, 14]], 'foreR.rot.x': [[0, -62]],
             'armL.rot.x': [[0, -52]], 'armL.rot.z': [[0, -36]], 'foreL.rot.x': [[0, -52]],
             'handR.rot.x': [[0, 0]]}
    aim = {'armR.rot.x': [[0, -62]], 'armR.rot.z': [[0, 16]], 'foreR.rot.x': [[0, -32]],
           'armL.rot.x': [[0, -76]], 'armL.rot.z': [[0, -40]], 'foreL.rot.x': [[0, -28]],
           'head.rot.x': [[0, 6]], 'chest.rot.y': [[0, -6]]}

    def keep(pose, L):
        return {k: [[0, v[0][1]], [L, v[0][1]]] for k, v in pose.items()}

    def to_from(pose_a, pose_b, t_in, t_hold, L):
        """Move from pose a to pose b by t_in, hold to t_hold, back to a at L."""
        keys = set(pose_a) | set(pose_b)
        out = {}
        for k in keys:
            a = pose_a.get(k, [[0, 0]])[0][1]
            b = pose_b.get(k, [[0, 0]])[0][1]
            out[k] = [[0, a], [t_in, b, 'out'], [t_hold, b], [L, a]]
        return out

    run_len = 0.66
    run = {
        'legR.rot.x': [[0, 32], [run_len / 2, -34], [run_len, 32]],
        'legL.rot.x': [[0, -34], [run_len / 2, 32], [run_len, -34]],
        'shinR.rot.x': [[0, 8], [run_len * 0.28, 62], [run_len / 2, 10], [run_len, 8]],
        'shinL.rot.x': [[0, 10], [run_len / 2, 8], [run_len * 0.78, 62], [run_len, 10]],
        'footR.rot.x': [[0, -10], [run_len * 0.28, 20], [run_len / 2, 0], [run_len, -10]],
        'footL.rot.x': [[0, 0], [run_len / 2, -10], [run_len * 0.78, 20], [run_len, 0]],
        'hip.pos.y': [[0, -0.035], [run_len / 4, 0.03], [run_len / 2, -0.035], [run_len * 3 / 4, 0.03], [run_len, -0.035]],
        'torso.rot.x': [[0, 10]],
        'torso.rot.y': [[0, -7], [run_len / 2, 7], [run_len, -7]],
        'chest.rot.y': [[0, 5], [run_len / 2, -5], [run_len, 5]],
        'cloakR.rot.x': [[0, 30], [run_len / 2, 44], [run_len, 30]],
        'cloakL.rot.x': [[0, 44], [run_len / 2, 30], [run_len, 44]],
        'antenna.rot.x': [[0, -12], [run_len / 4, -24], [run_len / 2, -12], [run_len * 3 / 4, -24], [run_len, -12]],
    }
    run |= ready | {'armR.rot.x': [[0, -22]], 'armL.rot.x': [[0, -48]]}

    L_shot = 0.45
    shot = keep(aim, L_shot) | {
        'armR.rot.x': [[0, -62], [0.04, -74, 'out'], [0.25, -62]],
        'armL.rot.x': [[0, -76], [0.04, -86, 'out'], [0.25, -76]],
        'chest.rot.x': [[0, 0], [0.04, -6, 'out'], [0.3, 0]],
        'muzzle.scale.all': flash_track(0.0, 1.0),
    }

    L_sg = 0.8
    sg = keep(aim, L_sg) | {
        'armR.rot.x': [[0, -62], [0.05, -72, 'out'], [0.3, -62]],
        'armL.rot.x': [[0, -76], [0.05, -84, 'out'], [0.3, -76], [0.42, -66], [0.55, -76]],
        'foreL.rot.x': [[0, -28], [0.3, -28], [0.42, -46], [0.55, -28]],
        'pump.pos.z': [[0, 0], [0.3, 0], [0.42, -0.12], [0.55, 0]],
        'chest.rot.x': [[0, 0], [0.05, -14, 'out'], [0.4, 0]],
        'hip.pos.z': [[0, 0], [0.05, -0.06, 'out'], [0.5, 0]],
        'torso.rot.x': [[0, 0], [0.05, -6, 'out'], [0.45, 0]],
        'blast.scale.all': [[0, 0, 'linear'], [0.02, 1.3, 'linear'], [0.1, 1.0, 'linear'], [0.16, 0, 'linear']],
    }

    L_th = 0.75
    throw = keep(ready, L_th) | {
        'nade.scale.all': [[0, 0, 'linear'], [0.08, 1, 'linear'], [0.42, 1, 'linear'], [0.43, 0, 'linear'], [L_th, 0, 'linear']],
        'armL.rot.x': [[0, -52], [0.12, -20], [0.3, -175, 'in'], [0.42, -95, 'out'], [0.6, -60], [L_th, -52]],
        'armL.rot.z': [[0, -36], [0.3, -15], [0.42, -10], [L_th, -36]],
        'foreL.rot.x': [[0, -52], [0.3, -90], [0.42, -10, 'out'], [L_th, -52]],
        'chest.rot.y': [[0, 0], [0.3, -32], [0.45, 24, 'out'], [L_th, 0]],
        'chest.rot.x': [[0, 0], [0.3, -10], [0.45, 14, 'out'], [L_th, 0]],
        'armR.rot.x': [[0, -28], [0.3, -10], [L_th, -28]],
        'hip.pos.y': [[0, 0], [0.3, -0.03], [0.45, -0.05], [L_th, 0]],
    }

    L_sh = 0.85  # wind-up 0.2 s (matches the skill's windup), punch, recover
    shove = keep(ready, L_sh) | {
        'armL.rot.x': [[0, -52], [0.2, -40, 'in'], [0.27, -92, 'out'], [0.5, -92], [L_sh, -52]],
        'armL.rot.z': [[0, -36], [0.2, 10], [0.27, -8, 'out'], [0.5, -8], [L_sh, -36]],
        'foreL.rot.x': [[0, -52], [0.2, -120], [0.27, -2, 'out'], [0.5, -2], [L_sh, -52]],
        'chest.rot.y': [[0, 0], [0.2, 34], [0.27, -26, 'out'], [0.5, -26], [L_sh, 0]],
        'torso.rot.x': [[0, 0], [0.2, -6], [0.27, 14, 'out'], [0.5, 10], [L_sh, 0]],
        'hip.pos.y': [[0, 0], [0.2, -0.06], [0.3, -0.08], [L_sh, 0]],
        'legL.rot.x': [[0, 0], [0.27, -30, 'out'], [0.5, -30], [L_sh, 0]],
        'shinL.rot.x': [[0, 0], [0.27, 30, 'out'], [0.5, 30], [L_sh, 0]],
        'legR.rot.x': [[0, 0], [0.27, 18], [0.5, 18], [L_sh, 0]],
        'coil.scale.all': [[0, 1], [0.2, 1.5], [0.27, 1.2], [0.5, 1]],
        'shock.scale.all': [[0, 0, 'linear'], [0.26, 0, 'linear'], [0.28, 0.8, 'linear'], [0.45, 2.2, 'out'], [0.5, 0, 'linear']],
        'armR.rot.x': [[0, -28], [0.27, -10], [L_sh, -28]],
    }

    L_hit = 0.35
    hit = keep(ready, L_hit) | {
        'chest.rot.x': [[0, 0], [0.06, -18, 'out'], [L_hit, 0]],
        'head.rot.x': [[0, 0], [0.06, -16, 'out'], [L_hit, 0]],
        'hip.pos.z': [[0, 0], [0.06, -0.05, 'out'], [L_hit, 0]],
    }

    L_st = 1.4
    stun = {
        'armR.rot.x': [[0, -10]], 'armR.rot.z': [[0, 6]], 'foreR.rot.x': [[0, -30]],
        'armL.rot.x': [[0, -6]], 'armL.rot.z': [[0, -6]], 'foreL.rot.x': [[0, -12]],
        'head.rot.x': [[0, 22], [L_st / 2, 14], [L_st, 22]],
        'head.rot.z': [[0, -14], [L_st / 2, 14], [L_st, -14]],
        'chest.rot.z': [[0, -6], [L_st / 2, 6], [L_st, -6]],
        'chest.rot.x': [[0, 14]],
        'hip.pos.y': [[0, -0.06]],
        'shinR.rot.x': [[0, 18]], 'shinL.rot.x': [[0, 18]], 'legR.rot.x': [[0, -10]], 'legL.rot.x': [[0, -10]],
    }

    idle = breathe(2.2, ready | {
        'cloakR.rot.x': [[0, 6], [1.1, 10], [2.2, 6]], 'cloakL.rot.x': [[0, 10], [1.1, 6], [2.2, 10]],
        'antenna.rot.z': [[0, -4], [1.1, 4], [2.2, -4]], 'coil.scale.all': [[0, 1], [1.1, 1.12], [2.2, 1]],
        'head.rot.y': [[0, 0], [0.8, 0], [1.2, 14], [1.8, 14], [2.2, 0]],
    })
    anims = {
        'idle': idle,
        'walk': {'length': run_len, 'tracks': run},
        'aim': breathe(1.6, aim),
        'attack': {'length': L_shot, 'loop': False, 'tracks': shot},
        'rifle': {'length': L_shot, 'loop': False, 'tracks': shot},
        'shotgun': {'length': L_sg, 'loop': False, 'tracks': sg},
        'grenade': {'length': L_th, 'loop': False, 'tracks': throw},
        'concussion': {'length': L_sh, 'loop': False, 'tracks': shove},
        'hit': {'length': L_hit, 'loop': False, 'tracks': hit},
        'stun': {'length': L_st, 'tracks': stun},
    }
    anims['death'] = death_fall({k: v for k, v in ready.items()}, bones[0]['at'][1], 1.1)
    return {'name': '突擊隊長', 'palette': PAL, 'bones': bones, 'parts': parts, 'anims': anims,
            'notes': 'hero: clips per skill (rifle, shotgun, grenade, concussion), hit, stun; legs come from idle/walk while a skill plays'}


def dummy():
    """訓練假人: a straw sack on a post with a painted target and an old helmet."""
    bones = [
        {'id': 'post', 'at': [0, 0, 0]},
        {'id': 'body', 'parent': 'post', 'at': [0, 0.7, 0]},
        {'id': 'head', 'parent': 'body', 'at': [0, 0.48, 0]},
        {'id': 'armR', 'parent': 'body', 'at': [-0.22, 0.34, 0]},
        {'id': 'armL', 'parent': 'body', 'at': [0.22, 0.34, 0]},
    ]
    parts = [
        P('post', 'box', (0.5, 0.06, 0.5), (0, 0.03, 0), 'wood', round=0.02),
        P('post', 'box', (0.08, 0.06, 0.6), (0, 0.06, 0), 'wood', rot=[0, 45, 0]),
        P('post', 'cyl', (0.05, 0.8, 0.05), (0, 0.4, 0), 'wood', seg=8),
        P('body', 'capsule', (0.2, 0.3), (0, 0.18, 0), 'sack'),
        P('body', 'torus', (0.2, 0.025), (0, 0.02, 0), 'strap', rot=[90, 0, 0]),
        P('body', 'torus', (0.2, 0.025), (0, 0.34, 0), 'strap', rot=[90, 0, 0]),
        P('body', 'cyl', (0.15, 0.02, 0.15), (0, 0.2, 0.2), 'paint', rot=[90, 0, 0], seg=16),
        P('body', 'cyl', (0.1, 0.022, 0.1), (0, 0.2, 0.2), 'team', rot=[90, 0, 0], seg=16),
        P('body', 'cyl', (0.04, 0.024, 0.04), (0, 0.2, 0.2), 'paint', rot=[90, 0, 0], seg=12),
        P('armR', 'cyl', (0.035, 0.36, 0.035), (-0.12, 0, 0), 'wood', rot=[0, 0, 90], seg=6, mirror='armL'),
        P('armR', 'cone', (0.06, 0.14), (-0.3, 0, 0), 'straw', rot=[0, 0, 90], seg=6, mirror='armL'),
        P('head', 'sphere', (0.2, 0.2, 0.2), (0, 0, 0), 'sack'),
        P('head', 'sphere', (0.24, 0.2, 0.25), (0, 0.06, 0), 'steelDark', cut=0.55),
        P('head', 'cone', (0.05, 0.16), (0.06, 0.12, -0.04), 'straw', rot=[0, 0, -30], seg=5),
    ]
    anims = {
        'idle': {'length': 3.0, 'tracks': {'body.rot.z': [[0, -1.5], [1.5, 1.5], [3.0, -1.5]]}},
        'walk': {'length': 3.0, 'tracks': {'body.rot.z': [[0, -1.5], [1.5, 1.5], [3.0, -1.5]]}},
        'attack': {'length': 0.5, 'loop': False, 'tracks': {}},
        'hit': {'length': 0.6, 'loop': False, 'tracks': {
            'body.rot.x': [[0, 0], [0.06, -22, 'out'], [0.2, 10], [0.34, -5], [0.6, 0]],
            'head.rot.x': [[0, 0], [0.08, -16, 'out'], [0.3, 6], [0.6, 0]],
        }},
        'stun': {'length': 1.0, 'tracks': {'body.rot.z': [[0, -8], [0.5, 8], [1.0, -8]], 'head.rot.z': [[0, 10], [0.5, -10], [1.0, 10]]}},
        'death': {'length': 0.9, 'loop': False, 'tracks': {
            'post.rot.x': [[0, 0], [0.7, -88, 'in'], [0.9, -84]],
            'head.pos.y': [[0, 0], [0.3, 0.2, 'out'], [0.7, -0.3, 'in']],
        }},
    }
    return {'name': '訓練假人', 'palette': PAL, 'bones': bones, 'parts': parts, 'anims': anims}


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name, fn in [('trooper', trooper), ('dummy', dummy)]:
        d = fn()
        with open(os.path.join(OUT, name + '.json'), 'w') as f:
            json.dump(d, f, ensure_ascii=False, indent=1)
        print(name, len(d['parts']), 'parts', len(d['anims']), 'clips')
```
