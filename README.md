# proxy-war

一款讓 AI 能輕易接入的即時戰略遊戲。你可以自己玩，也可以把預先調教好的 AI 送上戰場，用它的打法風格替你打代理戰爭。

所有 AI 都只能透過固定上限的觀察與行動介面作戰，再強的算力也不能換成暴力操作，只能換成更好的策略。

> 開發代號，正式名稱待定。目前進度：M1a（世界與人類操作）。

## 目前功能

見 `docs/version-history.md` 最新一筆。

## 開發

```bash
npm install
npm run dev          # 本地開發
npm test             # 單元測試
npm run check        # typecheck + test + build
npm run build:single # 單檔試玩版 dist-single/index.html
```

## 文件

- `docs/design.md` — 設計理念、架構、機制
- `docs/milestones.md` — 里程碑與完成條件
- `docs/version-history.md` — 版本紀錄
- `CLAUDE.md` — AI 協作開發規則
