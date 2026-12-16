# M4a 驗收清單

## 單位姿態（試玩版 artifact 即可）

- [ ] 選取單位後，右下出現「姿態：防守／積極／固守／游擊」，目前姿態的按鈕會亮起
- [ ] 固守：敵人在射程外時不會離開原地
- [ ] 積極：會主動追打視野內的敵人
- [ ] 游擊：步槍兵被突擊兵貼近時會邊打邊退

## 主代理＋分隊（試玩版 artifact 即可）

- [ ] 「對手」切到「主代理＋分隊」，開「觀戰」和「全圖」，加速到 4×
- [ ] 約 30 秒時紅軍單位頭上出現 N／S，資訊欄列出 north、south 兩個分隊（單位數、預算 35%）
- [ ] N 隊去北半邊、S 隊去南半邊佔點，之後各自進攻
- [ ] 新生產的紅軍單位會被補進人數較少的分隊（頭上出現 N 或 S）

## 主代理＋子代理（本機伺服器）

```bash
npm run server -- --p0 human --p1 agent --debug
npm run agent -- --seat 1 --style lead                 # 主代理：30 秒後拆成 north／south
npm run agent -- --seat 1 --detachment north           # 子代理（會等到分隊建立才開始）
npm run agent -- --seat 1 --detachment south
```

- [ ] 開「全圖」後，紅軍約 30 秒時分成上下兩支部隊，各自去佔領該半邊的據點
- [ ] 三個代理打完後，終端機各印出角色（lead／sub）與指令統計，子代理的 rejected 接近 0

## MCP（Claude 桌面版，可選）

依 `docs/mcp.md`「多個代理」設定 `proxy-war-lead` 與 `proxy-war-north`：

- [ ] 主代理對話中請 Claude 建立 north 分隊並給任務
- [ ] 子代理對話中 Claude 看得到自己的任務與預算比例，只能指揮 north 的單位
