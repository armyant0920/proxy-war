# 工作包：音效精修包（給其他 AI）

> 用法：把這整份貼給任何 AI，請它照「交件格式」回覆。把回覆貼回給負責開發的 Claude，它會用檢查器驗格式（`npm run pack:check -- sounds 檔案`）、套進遊戲。你也可以自己試聽：「更多 → 測試中 → 音效編輯器」，點一個音效，打開「完整資料」，貼上一個配方按「套用」。

## 遊戲是什麼

俯視角的科幻小隊射擊：4 人小隊在被外星蟲群佔據的陰暗基地裡作戰，氣氛參考《異形》系列。音效不是音檔，是遊戲照「配方」（JSON）即時合成的，只能用簡單的波形加濾波器組合。現在的音效是開發這邊先做的簡單版本，想請你整批重做得更好聽、更有質感、更好分辨。

## 要做的音效（22 個）

| 分類 | id | 名稱 | 什麼時候響 |
| --- | --- | --- | --- |
| 武器 | `assault_rifle` | 突擊步槍 | 每一發步槍子彈（連射，很常聽到） |
| 武器 | `pump_shotgun` | 霰彈槍 | 霰彈槍開一槍（近距離、有後座力、接著上膛） |
| 武器 | `frag` | 丟手榴彈 | 手榴彈丟出去（飛行中） |
| 武器 | `frag_boom` | 手榴彈爆炸 | 手榴彈落地延遲後爆炸 |
| 武器 | `concussion` | 震盪衝擊 | 英雄蓄力後向前推出一道衝擊波 |
| 蟲群 | `acid_spit` | 吐酸 | 吐酸蟲把酸液吐出去 |
| 蟲群 | `acid_splash` | 酸液落地 | 酸液落地濺開、冒泡（之後的酸池也用它） |
| 蟲群 | `burrow_burst` | 鑽地蟲撲出 | 鑽地蟲從地下撲出來 |
| 蟲群 | `bug_death` | 蟲死亡 | 一隻蟲被打死 |
| 蟲群 | `hunter_roar` | 獵殺者出現 | 獵殺者出現或更強地回來 |
| 蟲群 | `spine` | 刺針蟲射針 | 刺針蟲瞄準（紅線）之後射出一根骨針，沿直線飛 |
| 蟲群 | `rend` | 獵殺者撕裂 | 獵殺者預兆之後往前撕抓一大片 |
| 蟲群 | `hive_break` | 蟲巢被打掉 | 一個蟲巢（肉塊）被打爛，之後不再出蟲 |
| 任務 | `gas_boom` | 燃氣瓶爆炸 | 燃氣瓶被打破爆炸，敵我都會傷到，可能連環引爆 |
| 任務 | `prop_break` | 障礙物打破 | 木箱、掩體這類障礙物被打破 |
| 任務 | `door_open` | 閘門打開 | 兩個開關撐滿，閘門打開 |
| 任務 | `bomb_armed` | 炸彈裝好 | 炸彈裝好、開始倒數 |
| 任務 | `countdown` | 倒數 | 炸彈最後 10 秒，每秒一聲 |
| 任務 | `win` | 任務成功 | 全員撤離成功 |
| 任務 | `lose` | 任務失敗 | 任務失敗 |
| 小隊 | `hero_hit` | 自己受傷 | 自己的英雄被打到 |
| 小隊 | `hero_down` | 隊員倒下 | 小隊有人倒下 |

## 格式

```text
A sound effect is a JSON "recipe", synthesised in the browser (Web Audio); no audio files.
{
  "volume": 0..1 (overall loudness, default 0.6),
  "vary": 0..0.5 (random pitch change each play, e.g. 0.08, so repeats are not identical),
  "layers": [ up to 8 layers, played together:
    {
      "wave": "sine" | "square" | "sawtooth" | "triangle" | "noise",
      "start": seconds after the sound starts (default 0),
      "duration": seconds (0.005..4),
      "freq": Hz (tones: starting pitch), "freqEnd": Hz (pitch it slides to),
      "attack": seconds to full loudness (default 0.005); the rest of the duration fades out,
      "gain": 0..1 (this layer's loudness),
      "filter": { "type": "lowpass" | "highpass" | "bandpass", "freq": Hz, "freqEnd": Hz (sweep), "q": 0.1..30 } (optional; noise is shaped only by this),
      "vibrato": { "rate": times per second, "depth": Hz } (optional wobble),
      "repeat": { "times": 1..16, "every": seconds } (optional: chitter, bubbles, beeps)
    }
  ]
}
The whole sound is at most 4 seconds. Tips: gunshots = short noise burst (highpass or bandpass, sweeping down) plus a low thump (sine or square sliding down); explosions = long lowpass noise sweeping down plus a deep sine; creatures = sawtooth or square with vibrato through a lowpass, chitter = short high squares repeated; wet sounds = bandpass noise plus quick rising sine "bubbles" repeated; machines = steady low sawtooth through a lowpass; alerts = clean sine or square beeps. Keep game sounds short (most under 0.5 s) and not harsh: they repeat a lot.
```

## 交件格式

**署名（必填）**：署名寫在 JSON 裡面，成品被單獨複製出去也帶著：最外層是 `"by"`（AI 名稱與版本，例如 `"Claude Opus 5.5"`）、`"date"`（日期）和 `"sounds"`（內容）。少了 `by`，檢查器會退件。

一個 JSON 程式碼區塊；`sounds` 裡 key 是上表的 id，值是配方。可以只做其中一部分，但做了的要完整。每個音效後面用一句話說明聽起來像什麼（寫在 JSON 區塊外面）。

```json
{
  "by": "AI 名稱與版本",
  "date": "2026-12-22",
  "sounds": {
    "rifle": { ... },
    "acid_spit": { ... }
  }
}
```

## 驗收標準（開發這邊會檢查）

0. 有署名（JSON 最外層的 `by`、`date`）。
1. 檢查器通過：只用上表的 id、配方格式正確、數值在範圍內。
2. 常響的音效（槍聲、腳步、命中）要短、不刺耳，連續響一分鐘也不累。
3. 危險的預兆（蓄力、瞄準、吐酸）一聽就知道「要閃了」，彼此分得出來。
4. 敵我分得出來：我方武器偏「金屬、機械」，蟲偏「濕、有機、刮擦」。
5. 音量彼此平衡：沒有特別大聲蓋過其他聲音的。
