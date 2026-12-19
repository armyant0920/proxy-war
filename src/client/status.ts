// Who controls each side and what it is doing, in words an everyday player
// understands, with the one thing to do when something needs them.
// Pure: the App gathers the inputs, the top bar shows the result.

import type { CommanderStatus } from '../llm/commander';
import type { SeatState } from '../gateway/protocol';

export type Level = 'ok' | 'busy' | 'warn' | 'bad';
export interface SideStatus {
  /** 你 / Claude / 電腦 / 朋友 / AI */
  who: string;
  /** Short state, e.g. 思考中. Empty when there is nothing to say. */
  state: string;
  /** What the player should do, when something needs them. */
  action?: string;
  level: Level;
  /** Offer a 再試一次 button (an AI in this page that stopped on an error). */
  retry?: boolean;
}

/** An AI playing in this page on the player's Claude subscription. */
export interface PageAi {
  status: CommanderStatus;
  lastError: string;
  windowMode: boolean;
  retryable?: boolean;
}

export const IDLE_WARN_MS = 90_000;
export const DECIDING_WARN_MS = 45_000;

export function pageAiStatus(c: PageAi): SideStatus {
  switch (c.status) {
    case 'starting':
      return { who: 'Claude', state: '準備中', level: 'busy' };
    case 'thinking':
      return { who: 'Claude', state: '正在想', level: 'busy' };
    case 'acting':
      return { who: 'Claude', state: '正在下令', level: 'busy' };
    case 'waiting':
      return { who: 'Claude', state: '等下一輪', level: 'ok' };
    case 'over':
      return { who: 'Claude', state: '對局結束', level: 'ok' };
    case 'stopped':
      return { who: 'Claude', state: '已停止', level: 'warn' };
    case 'error':
      return { who: 'Claude', state: '停下來了', action: c.lastError || '發生了問題。', level: 'bad', retry: c.retryable !== false };
  }
}

/** A seat in a room run by the game server (the Claude desktop extension, or a friend's host). */
export function seatStatus(s: SeatState, opts: { mine: boolean; sinceMs: number; windowMode: boolean; over: boolean }): SideStatus {
  if (s.kind === 'bot') return { who: '電腦', state: '', level: 'ok' };
  if (s.kind === 'human') {
    if (opts.mine) return { who: '你', state: '', level: 'ok' };
    return s.connected ? { who: '朋友', state: '', level: 'ok' } : { who: '朋友', state: '還沒加入', action: '等朋友從主選單加入這個房間。', level: 'warn' };
  }
  const who = /claude/i.test(s.name ?? '') ? 'Claude' : 'AI';
  if (!s.connected)
    return who === 'Claude' || !s.name
      ? { who: 'Claude', state: '還沒接上', action: '在 Claude 桌面版開一個對話，說「我們來打一局 proxy-war」。', level: 'warn' }
      : { who, state: '還沒接上', level: 'warn' };
  if (opts.over) return { who, state: '對局結束', level: 'ok' };
  const idle = (s.idleMs ?? 0) + opts.sinceMs;
  if (s.deciding) {
    if (idle >= DECIDING_WARN_MS)
      return { who, state: '好一陣子沒回應', action: `遊戲在等 ${who} 下令。${who} 可能停下來了：到 Claude 對話裡說「繼續」。`, level: 'warn' };
    return { who, state: '正在想（遊戲暫停中）', level: 'busy' };
  }
  if (idle >= IDLE_WARN_MS)
    return { who, state: `超過 ${Math.floor(idle / 60_000) || 1} 分鐘沒有動作`, action: `${who} 可能停下來了：到 Claude 對話裡說「繼續」。`, level: 'warn' };
  return { who, state: '指揮中', level: 'ok' };
}
