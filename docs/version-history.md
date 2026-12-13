# 版本紀錄

每個版本一筆：為什麼改、解決什麼、重要決策。新的在上面。

## v0.1.0 — M0 骨架（2026-12-14）

- **為什麼**：專案起點。確立「讓 AI 能公平接入的 RTS」定位，先把協作規則與架構邊界寫進 repo，讓任何接手的 AI 都能從 repo 本身取得脈絡。
- **內容**：TypeScript + Vite + Vitest 專案；`CLAUDE.md`（AI 協作規則）；`docs/design.md`、`docs/milestones.md`；GitHub Actions CI。
- **決策**：
  - 語言：TypeScript 全端。同一份模擬核心可跑在瀏覽器（離線試玩、重播）與 Node 伺服器（M2 權威伺服器）。
  - 架構：伺服器權威＋確定性模擬核心，不做 lockstep。
  - AI 接入：MCP 優先（主要使用者無 API key 或使用地端模型）。
  - 人類 APM：暫不限制，只擋巨集洗指令。
  - 純 AI 對戰：預設決策窗口制。
  - 里程碑調整：先由人類操作驗收世界與單位（M1a），再驗收 bot（M1b）。
