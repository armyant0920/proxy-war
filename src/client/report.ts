// 回報問題: one block of text the player copies and pastes to any AI.
// It opens with a summary a person can read, then everything an AI needs to
// work out what happened (versions, mode, each side's state, recent errors,
// the AI logs with their exact calls, and the match itself as a replay).
// `npm run replay` and the in-game replay viewer read the replay out of it.

import { REPORT_MARK, type ReplayFile } from '../bots/replay';
import type { SideStatus } from './status';


export interface ReportInput {
  build: string;
  /** Where the game runs: in Claude, a downloaded file, the Claude desktop extension, a friend's host… */
  where: string;
  mode: string;
  time: string;
  over: string | null;
  sides: { name: string; status: SideStatus | null }[];
  /** Things that went wrong recently, newest last (messages the player saw). */
  problems: string[];
  /** Each AI playing in this page: status and its recent log, exact calls included. */
  ais: { side: string; model: string; status: string; lastError: string; turns: number; log: { kind: string; text: string; raw?: string }[] }[];
  /** Anything else useful: settings, screen, browser, connection. */
  details: Record<string, unknown>;
  replay: ReplayFile | null;
}

export function buildReport(r: ReportInput): string {
  const lines = [
    `proxy-war 問題回報（v${r.build}）`,
    '把這整段貼給 Claude 或其他 AI，再說明你遇到什麼狀況，它就能判斷原因。',
    '',
    `在哪裡玩：${r.where}`,
    `模式：${r.mode}`,
    `遊戲時間：${r.time}${r.over ? `（${r.over}）` : '（進行中）'}`,
    ...r.sides.map((s) => `${s.name}：${s.status ? `${s.status.who}${s.status.state ? `・${s.status.state}` : ''}${s.status.action ? `：${s.status.action}` : ''}` : '—'}`),
    ...(r.problems.length ? ['最近出現的訊息：', ...r.problems.slice(-8).map((p) => `- ${p}`)] : ['最近沒有出現錯誤訊息。']),
  ];
  const data = { kind: REPORT_MARK, build: r.build, where: r.where, mode: r.mode, time: r.time, over: r.over, sides: r.sides, problems: r.problems, ais: r.ais, details: r.details, replay: r.replay };
  return `${lines.join('\n')}\n\n--- 以下是給 AI 的資料 ---\n\`\`\`json ${REPORT_MARK}\n${JSON.stringify(data)}\n\`\`\`\n`;
}
