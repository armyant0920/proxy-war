# 技能積木（effects 技能）

v0.31 起，技能除了原本的 `buff`、`strike`、`dash` 三種寫死的類型，多了一種 `effects`：技能本身只是一串「效果積木」的組合，寫在內容包的資料裡。開發者、玩家或 AI 都可以照這份說明組出新技能，不用改程式。

範例都在 `content/hero-lab.json`（英雄測試區用的內容，疊在 `default.json` 上）。程式在 `src/sim/effects.ts`，驗證在 `src/content/compile.ts`。

## 一個技能長這樣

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

- 數字可以直接寫，也可以寫成 `"$鍵"`，引用這個技能 `p` 裡的數字。**天賦只改 `p`**（`{ "on": "grenade", "key": "radius", "add": 0.9 }`），所以想讓天賦能調的數字就放進 `p`、在效果裡用 `"$鍵"`。技能本身的 `cooldown`、`range`、`windup` 也能用天賦改，單位和技能裡寫的一樣（秒、格）。
- 時間一律是秒，施放時換成遊戲的節拍。
- `target: "point"` 的技能，點太遠會自動拉回施放距離內（瞄準不會因為差一點而失敗）。
- effects 技能不能指定單位（`target: "unit"`）；要「打到第一個」用子彈，要「打一群」用範圍。

## 積木

每個積木是 `{ "do": "<種類>", ... }`。有 `onHit`、`onLand`、`onEnd` 的積木，會在那個時間點、那個位置，執行裡面的另一串積木；最多巢狀 6 層。

| 積木 | 做什麼 | 欄位 |
|---|---|---|
| `projectile` | 一發子彈，朝瞄準方向直線飛，碰到**第一個**擋路的東西就停 | `speed`（格／秒）、`range`（選填，預設技能的 `range`）、`width`（子彈半徑，預設 0.15）、`pierce`（選填，穿過單位繼續飛，每個單位只打一次）、`onHit`（打到的東西）、`onEnd`（停下的地方：打到東西或飛完） |
| `lob` | 拋物體，越過一切落在目標點 | `speed`（格／秒，決定飛多久）、`onLand`（落地點） |
| `area` | 一個形狀內的所有目標 | `shape`：`circle`（圓）／`cone`（扇形，`angle` 全角度）／`line`（長方形，`width` 寬）；`radius`（半徑或長度）；`at`：`caster`（從施放者身上，扇形和長方形朝瞄準方向）或 `here`（現在的位置，例如落地點）；`delay`（秒，先顯示警示再生效；`at: "caster"` 的範圍固定在施放當下的位置，施放者走開也一樣）；`who`：`enemies`（預設）／`allies`／`all`；`blocked`（被岩石和障礙物擋住的打不到）；`structures`（對建築和障礙物的傷害倍率，0 表示不打）；`repeat`、`every`（v0.40：留下來的範圍，例如酸池：一共生效 `repeat` 次、每次間隔 `every` 秒，位置固定）；`onHit` |
| `damage` | 對「被打到的那個」造成傷害 | `amount`；施放者身上的增傷狀態會算進去；對建築和障礙物乘上 `structures` |
| `heal` | 補血 | `amount` |
| `knockback` | 把「被打到的那個」從效果中心推開 | `distance`（格）、`time`（秒，預設 0.25）；撞牆就停 |
| `status` | 給「被打到的那個」一個狀態 | `id`（內容包 `statuses` 裡的狀態）、`duration`（秒）；同一種狀態重複給會重新計時 |
| `dash` | 施放者自己朝瞄準方向衝 | `distance`、`speed`、`onEnd`（衝完的位置）。v0.64：剛好衝 `distance` 格（`speed` 決定花幾個節拍，取整數），畫面標出來的路徑就是終點 |

沒有「被打到的那個」時（例如寫在最外層的 `heal`、`status`），作用在施放者自己身上，所以「給自己加速」就是 `[{ "do": "status", "id": "adrenaline", "duration": 4 }]`。

## 什麼會擋住

- **岩石地形**擋住子彈、擋住 `blocked` 的範圍效果；拋物體不受影響。
- **障礙物**（內容包 `props`：石堆、掩體、木箱…）擋路、擋子彈、擋 `blocked` 的範圍；子彈打到障礙物會打它，打壞了就消失、讓出路。障礙物放在地圖上（測試區的配置在 `src/sim/sandbox.ts`）。
- 建築不擋子彈，會被打（敵方的）。
- 一般攻擊（單位自動開火）目前**不**被障礙物擋，只有技能會（見 `docs/hero.md` 待討論）。

## 狀態（`statuses`）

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

## 障礙物（`props`）

```jsonc
"props": { "rocks": { "name": "石堆", "w": 1, "h": 1, "hp": 260 } }
```

`w`、`h` 是占的格數，`hp` 是耐久。外觀目前依 id 畫（`rocks`、`cover`、`crate` 有自己的模型，其他是方塊）。

## 公平與確定性

模擬裡只用加減乘除與開根號（扇形的角度用多項式算 cos），所以每台電腦算出一樣的結果；同時打到兩個東西時不依 id 決定先後；左右或上下互換的兩次施放結果互為鏡像（`tests/effects.test.ts`）。

## 武器（v0.33）

技能加上 `"weapon": true` 就是武器：跟隨視角裡按住開火會一直施放手上的武器（冷卻好就再射一次），可以在幾把武器之間切換。武器就是冷卻很短的 effects 技能，所以攻擊間隔就是 `cooldown`：測試區的突擊步槍 0.15 秒、霰彈槍 0.9 秒、手榴彈 6 秒。

## 還沒做

- 召喚物、持續區域（例如燃燒地面每秒傷害）、連鎖彈跳、護盾值。
- 技能編輯器的畫面：現在要改 JSON；內容編輯器還不認得 effects 技能的欄位。
- AI 代理的技能說明：腳本 bot 還不會用 effects 技能。
