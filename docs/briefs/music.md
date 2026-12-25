# 工作包：背景音樂包（給其他 AI）

> 用法：把這整份貼給任何 AI，請它照「交件格式」回覆。把回覆貼回給負責開發的 Claude，它會檢查格式、套進遊戲。你也可以自己在遊戲裡試：「更多 → 測試中 → 音效編輯器」左邊的「音樂」，點一首，打開「完整資料」，把 AI 給的曲譜貼上按「套用」就會播放。

## 遊戲是什麼

俯視角的科幻小隊射擊：4 人小隊闖進被外星蟲群佔據的基地，開門、裝炸彈、倒數內撤離。氣氛參考《異形》系列：陰暗的金屬走廊、看不見的威脅、突然爆發的戰鬥。

音樂不是音檔，是遊戲照「曲譜」（JSON）即時合成的，所以只能用簡單的波形（正弦、方波、鋸齒波、三角波、雜訊）加濾波器。好的作品靠旋律、和聲、節奏與音色設計，不靠真實樂器。

音樂墊在音效底下：槍聲、爆炸、蟲叫都很常出現，音樂要安靜、不搶，循環時接縫要順。

## 要的是什麼

**5 首**，一首一個用途：

| id | 用途 | 什麼時候播 |
| --- | --- | --- |
| `explore` | 探索 | 小隊在基地裡走動、附近沒有看到蟲（循環；安靜、緊張但不吵） |
| `combat` | 交戰 | 看得到蟲、正在打（循環；有節奏、推進感） |
| `extract` | 撤離倒數 | 炸彈裝好、倒數撤離（循環；急迫） |
| `win` | 任務成功 | 全員撤離成功（只播一次，3～6 秒） |
| `lose` | 任務失敗 | 任務失敗（只播一次，3～6 秒） |

遊戲會在探索、交戰、撤離之間淡入淡出切換，所以三首循環最好在同一個調上（例如都是 A 小調），切換時才不突兀。

## 格式

```text
A song is JSON, synthesised in the browser (Web Audio) while it plays; no audio files.
{
  "bpm": 40..220,
  "steps": steps per beat (1..8, default 4: each step is a sixteenth note in 4/4, so a 4/4 bar is 16 steps),
  "volume": 0..1 (default 0.5),
  "loop": true (default; background music) | false (plays once: a win or a loss),
  "instruments": { up to 8, by name:
    "name": {
      "wave": "sine" | "square" | "sawtooth" | "triangle" | "noise",
      "gain": 0..1, "attack": seconds to full loudness (default 0.01),
      "sustain": true = hold full loudness while the note lasts (pads, leads); false/absent = fade from the start (plucks, drums),
      "length": seconds, the longest a note of it lasts (drums 0.05..0.3),
      "freq": Hz of an "x" hit (drums; e.g. kick 120, tom 200), "slide": pitch end ratio over a note (kick 0.3),
      "filter": { "type": "lowpass" | "highpass" | "bandpass", "freq": Hz, "q": 0.1..30 } (noise is shaped only by this),
      "vibrato": { "rate": per second, "depth": Hz }
    }
  },
  "tracks": [ up to 8: { "instrument": a name above, "volume": 0..1, "notes": "one token per step, separated by spaces" } ]
}
Tokens: a note like C4, F#3, Bb2 (A4 = 440 Hz); a chord: notes joined by + (A3+C4+E4); x = a hit at the instrument's freq (drums); - = hold the previous note one more step; . = rest. "|" between bars is ignored (only for reading).
A shorter track repeats to fill the longest one (a 16-step drum loop under a 64-step melody). One time through is at most 120 seconds.
Tips: kick = sine, freq 120, slide 0.3, length 0.25; snare = noise through bandpass ~1800 Hz, length 0.15; hi-hat = noise through highpass ~7000 Hz, length 0.05; bass = sawtooth or square through a lowpass ~600 Hz; pads = triangle or sawtooth, sustain, slow attack, lowpass ~1200 Hz, long held chords; leads = square or triangle, light vibrato. Background music must sit under the game's sound effects: keep it soft (volume 0.3..0.5), not too busy, no harsh high notes, and make the loop seam smooth.
```

## 交件格式

**署名（必填）**：署名寫在 JSON 裡面，成品被單獨複製出去也帶著：最外層是 `"by"`（AI 名稱與版本，例如 `"Claude Opus 5.5"`）、`"date"`（日期）和 `"songs"`（內容）。少了 `by`，檢查器會退件。

一個 JSON 程式碼區塊；`songs` 裡 key 是上面的 5 個 id，值是曲譜。每首後面用一兩句話說明想表達的感覺（寫在 JSON 區塊外面）。

```json
{
  "by": "AI 名稱與版本",
  "date": "2026-12-22",
  "songs": {
    "explore": { "bpm": 84, ... },
    "combat": { ... },
    "extract": { ... },
    "win": { ..., "loop": false },
    "lose": { ..., "loop": false }
  }
}
```

**每一小節要剛好 16 步**（每拍 4 步的 4/4）：寫完數一數，少寫的音軌在循環時會慢慢和其他音軌錯開。

## 驗收標準（開發這邊會檢查）

0. 有署名（JSON 最外層的 `by`、`date`）。
1. JSON 格式正確，遊戲的檢查器通過（音符寫法、樂器名稱、數值範圍）。
2. 循環的三首長度是整數小節（4/4、每拍 4 步時是 16 的倍數），接縫順。
3. 安靜、不搶音效：音量 0.3～0.5，沒有刺耳的高音或持續的尖銳音色。
4. 三首循環同調或相關調，切換自然；交戰比探索有明顯的節奏與張力，撤離最急迫。
5. 成功與失敗各 3～6 秒、`loop: false`。
