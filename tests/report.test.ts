// 回報問題: readable summary first, the data an AI needs after it, and the match back out as a replay.
import { describe, expect, it } from 'vitest';
import { createGame, step } from '../src/sim/index';
import { makeReplay, parseReplay, runReplay } from '../src/bots/replay';
import { buildReport } from '../src/client/report';

describe('problem report', () => {
  it('opens with a summary and carries a replay that rebuilds the match', () => {
    const s = createGame({ seed: 42 });
    for (let i = 0; i < 40; i++) step(s, []);
    const text = buildReport({
      build: '0.0.0', where: '在 Claude 裡', mode: '和 Claude 對戰', time: '0:02', over: null,
      sides: [{ name: '藍軍', status: { who: '你', state: '', level: 'ok' } }, { name: '紅軍', status: { who: 'Claude', state: '停下來了', action: '已經用到 Claude 訂閱的用量上限。', level: 'bad', retry: true } }],
      problems: ['12:00 已存檔'], ais: [{ side: '紅軍', model: 'Claude（均衡）', status: 'error', lastError: 'x', turns: 3, log: [{ kind: 'tool', text: '全軍攻擊前進到 (40, 30)', raw: 'attack_move {"units":["all"],"x":40,"y":30}' }] }],
      details: { pace: { every: 20, pause: false } }, replay: makeReplay(s, []),
    });
    const head = text.split('--- 以下是給 AI 的資料 ---')[0]!;
    expect(head).toContain('模式：和 Claude 對戰');
    expect(head).toContain('紅軍：Claude・停下來了：已經用到 Claude 訂閱的用量上限。');
    expect(head).not.toMatch(/[{}]/);
    const r = parseReplay(text);
    expect(r.seed).toBe(42);
    expect(runReplay(r).tick).toBe(40);
    expect(text).toContain('attack_move');
  });

  it('a plain replay file still parses', () => {
    const s = createGame({ seed: 7 });
    expect(parseReplay(JSON.stringify(makeReplay(s, []))).seed).toBe(7);
  });
});
