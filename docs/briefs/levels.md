# 工作包：小隊闖關的關卡草圖（給其他 AI）

> 用法：把這整份貼給任何 AI，請它照「交件格式」回覆。把回覆貼回給負責開發的 Claude，它會用檢查器驗格式（`npm run pack:check -- level 檔案`）、在遊戲裡試跑，再給你玩。

## 遊戲是什麼

俯視角的小隊動作遊戲：玩家帶 3 名 AI 隊友（共 4 人）闖進被蟲群佔據的基地。目前每一關的流程固定是：

1. **開門**：地圖上的開關（`S`）要**全部同時**有人按住幾秒，門（`D`）才會打開。開關數就是同時需要的人數（1～4）；沒有開關的關卡直接跳到第 2 步。
2. **裝炸彈**：到炸彈點（`B`）按住十幾秒裝好。
3. **撤離**：倒數結束前，全員趕到撤離點（`X`）。

蟲的來源：
- 地圖上擺好的蟲。
- 打得壞的蟲巢（`H`，2×2）：出來的蟲先守在旁邊，發現小隊後成群去找；打掉就不再出。
- 地上的裂縫（`v`）：偶爾爬出少量遊蕩的蟲，封不住。
- 看不見的出生點（`n`）：給追殺型 boss「獵殺者」用，要放在小隊不容易看到、但走得到的地方。

視野很重要：英雄只看得到前方扇形，牆擋視線，所以轉角、窄道、房間配置會直接影響緊張感。

## 格式

一張關卡是一個 JSON。`layout` 是一格一個字的地圖（每一行一樣長）：

| 字 | 是什麼 |
| --- | --- |
| `#` | 牆（擋路、擋視線） |
| `.` | 空地 |
| `1` `2` `3` `4` | 4 名隊員的起點（各一個，放在一起） |
| `S` | 開關（全部同時有人按住才開門） |
| `D` | 門（開門前擋路；通常一排 `D` 封住一個入口） |
| `B` | 炸彈點（剛好一個） |
| `X` | 撤離點（剛好一個） |
| `H` | 蟲巢左上角（佔 2×2，旁邊 3 格要是空地） |
| `v` | 裂縫 |
| `n` | 獵殺者看不見的出生點 |
| `c` | 掩體（連續的 `c` 是同一段，擋子彈、打得壞） |
| `x` | 木箱（打得壞） |
| `r` | 碎石（打得壞） |
| `g` | 燃氣瓶（打破會爆炸，敵我都傷，會連環引爆） |
| 其他字 | 在 `creatures` 裡對應一種蟲，例如 `"m": "swarmer"` |

能用的蟲：`swarmer` 突擊蟲（成群衝鋒）、`spitter` 吐酸蟲（拋過牆的酸液）、`burrower` 鑽地蟲（地下移動、從背後撲出）、`stinger` 刺針蟲（瞄準紅線後直線射針，躲掩體就沒事）、`bloater` 爆囊蟲（衝到身邊膨脹自爆，敵我都傷、會引爆燃氣瓶）、`webber` 縛網蟲（拋黏網定身）；精英（一關最多各 1 隻，擺在固定位置）：`brute` 重鎚獸（守住擺放位置附近 6 格的房間，扇形重擊）、`mortar` 腐炮蟲（不會動，射程 14 格，連發三枚砲彈）。`hunter` 獵殺者只能放在 `boss`。

其他欄位（秒數與距離，可以照範例調）：
- `waves`：蟲巢多久出一批、一批幾隻、場上上限、每巢上限、幾隻就成群出發。
- `crevices`：裂縫多久爬出幾隻、每個裂縫最多幾隻。
- `boss`：獵殺者幾秒後出現、倒下後幾秒回來、每次回來變強多少。沒有 boss 就刪掉這個欄位。
- `ground`：地面外觀（只影響畫面）。`default` 是預設地面，`layout` 和地圖一樣大，`key` 裡的字換成那種地面。能用：`sand` 沙地、`metal` 金屬地板、`grate` 格柵、`flesh` 蟲巢肉質。
- `switchHold`、`bombHold`、`bombTimer`：按住開關、裝炸彈要幾秒，倒數幾秒。

## 範例：第一關（48×30）

```json
{
 "name": "蟲巢基地（第一關）",
 "hero": "trooper_follow",
 "creatures": {
  "m": "swarmer",
  "p": "spitter",
  "u": "burrower",
  "k": "stinger"
 },
 "waitForOrders": true,
 "respawn": 15,
 "switchHold": 8,
 "bombHold": 15,
 "bombTimer": 60,
 "reach": {
  "switch": 1.3,
  "bomb": 1.6,
  "extract": 3
 },
 "waves": {
  "first": 20,
  "every": 28,
  "size": 5,
  "cap": 16,
  "perNest": 8,
  "kinds": [
   "swarmer",
   "swarmer",
   "swarmer",
   "spitter",
   "stinger"
  ],
  "extractEvery": 14,
  "rallyAt": 5
 },
 "crevices": {
  "first": 25,
  "every": 40,
  "size": 2,
  "cap": 3,
  "kinds": [
   "swarmer",
   "swarmer",
   "spitter"
  ]
 },
 "boss": {
  "type": "hunter",
  "after": 40,
  "back": 25,
  "grow": 0.35
 },
 "ground": {
  "default": "sand",
  "key": {
   "m": "metal",
   "g": "grate"
  },
  "layout": [
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg",
   ".............mmmmmmmmmmmmmmmmmmmmmgggggggggggggg"
  ]
 },
 "layout": [
  "################################################",
  "#............#v.......n....g..H..#............n#",
  "#............#..............mm...#.............#",
  "#............#..........S....m...#.............#",
  "#............#..##...u...........#..........r..#",
  "#............#..##...............#.............#",
  "#........cc..#.............r..k..#....###......#",
  "#............#...................#....###......#",
  "#.....................cc.........#.............#",
  "#..............cc................#.....gmm....v#",
  "#................................#......mxm....#",
  "#............#.....#########.....#.........##..#",
  "#............#.....#########.....#.........##.k#",
  "#............#.....#########.....D..cc....u....#",
  "#............#.....#########..x..D.............#",
  "#............#.....#########..x..D..u......B..n#",
  "#............#.....#########.....D......g......#",
  "#............#.....#########.....#..cc.........#",
  "#............#.....#########.....#.......x...p.#",
  "#...1.2......#...................#..........H..#",
  "#................................#.....p.......#",
  "#...3.4.........cc.......cc......#.............#",
  "#..........................p..k..#....###......#",
  "#............#............g......#....###......#",
  "#............#....r.........##...#.............#",
  "#....X.......#..............##...#...........r.#",
  "#............#.......u..S........#.r...........#",
  "#............#................H..#.............#",
  "#............#v.......n..........#............n#",
  "################################################"
 ]
}
```

## 要的是什麼

**3 張**新關卡，給第 5～7 關用（第 2～4 關已經有了：燃料倉庫、網道研究所、重鎚獸的巢室），難度遞增，每張有自己的特色，例如（方向示意）：
- 長走廊和很多轉角、靠視野製造緊張的一張
- 開關分散在遠處、小隊必須分兩組的一張
- 大房間配掩體與燃氣瓶、適合打陣地戰的一張

限制：
- 大小 40×24 到 64×40（太大手機會卡）。
- 起點附近（8 格內）不要有蟲、蟲巢、裂縫。
- 開關、炸彈點、撤離點都要從起點走得到（門打開後）。
- 至少一條路線可以繞開大部分的蟲；不要讓玩家一開局就被包圍。

## 交件格式

**署名（必填）**：署名寫在 JSON 裡面，成品被單獨複製出去也帶著：最外層是 `"by"`（AI 名稱與版本，例如 `"Claude Opus 5.5"`）、`"date"`（日期）和 `"level"`（內容）。少了 `by`，檢查器會退件。

每張關卡一個 JSON 程式碼區塊，`level` 的格式和範例一樣，`name` 寫成「第 N 關：名稱」。每張後面用三四句話說明：特色、預期的打法、哪裡最危險。

```json
{
  "by": "AI 名稱與版本",
  "date": "2026-12-22",
  "level": { "name": "第 2 關：…", "layout": [ ... ], ... }
}
```

## 驗收標準（開發這邊會檢查）

0. 有署名（JSON 最外層的 `by`、`date`）。
1. 檢查器通過：每行一樣長、只用表裡的字、起點 1～4 各一個、炸彈點和撤離點各一個、開關數在 1～4（有門時）、所有目標從起點走得到、遊戲跑 30 秒不出錯。
2. 起點附近 8 格內沒有蟲、蟲巢、裂縫。
3. 3 張的玩法明顯不同，難度遞增。
4. 每張都有說明。
