// M7 stage 6: the captain's words → the prompt Claude reads, and Claude's answer → checked orders.
import { describe, expect, it } from 'vitest';
import { createMission, observe } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';
import { parseTalk, SQUAD_NAMES, talkPrompt, type TalkSituation } from '../src/bots/squad-talk';

function situation(): TalkSituation {
  const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 3, [0]);
  return { obs: observe(s, 0), orders: new Map(), aim: { x: 20.5, y: 10.5 } };
}

describe('talking to the squad (M7 stage 6)', () => {
  it('the prompt names every teammate, the spots, the map, and the words', () => {
    const s = situation();
    const p = talkPrompt('獵鷹去左邊的開關，其他人跟著我', s);
    for (const n of SQUAD_NAMES) expect(p).toContain(n.name);
    expect(p).toContain('獵鷹去左邊的開關，其他人跟著我');
    expect(p).toContain('not started yet');
    for (const o of s.obs.mission!.objectives) expect(p).toContain(`#${o.id} `);
    expect(p).toContain('pointing at (20.5, 10.5)');
    // The map: one row per tile row, with the captain on it.
    expect(p.split('\n').filter((l) => l.length === s.obs.map.width && /^[#.oGHVDSBXCe123]+$/.test(l)).length).toBe(s.obs.map.height);
  });

  it('reads orders for named teammates, everyone, by colour; skips names it does not know', () => {
    const s = situation();
    const sw = s.obs.mission!.objectives.find((o) => o.kind === 'switch')!;
    const r = parseTalk(`好的：{"orders":[{"to":["獵鷹"],"do":"work","spot":${sw.id},"reply":"收到，去開關"},{"to":["綠色","小明"],"do":"follow","reply":"跟上"},{"to":"all","do":"wait","reply":"待命"}]}`, s);
    if ('error' in r) throw new Error(r.error);
    expect(r.replies.map((x) => [x.seat, x.order?.kind])).toEqual([[1, 'work'], [2, 'follow'], [1, 'hold'], [2, 'hold'], [3, 'hold']]);
    expect(r.replies[0]!.reply).toBe('收到，去開關');
  });

  it('the prompt lists the squad\'s weapons (from the content); "throw" becomes a one-off, the standing order kept', () => {
    const s = situation();
    const p = talkPrompt('獵鷹往那邊丟手榴彈', s);
    expect(p).toContain('手榴彈 (thrown at a spot up to 9 tiles away, ready again 6 s after use)');
    const r = parseTalk('{"orders":[{"to":["獵鷹"],"do":"throw","x":20.5,"y":10.5,"reply":"丟了！"}]}', s);
    if ('error' in r) throw new Error(r.error);
    expect(r.replies).toEqual([{ seat: 1, action: { kind: 'throw', x: 20.5, y: 10.5 }, reply: '丟了！' }]);
  });

  it('a place in rock is moved to the nearest floor; a spot that does not exist is dropped', () => {
    const s = situation();
    const W = s.obs.map.width;
    const rock = [...s.obs.map.terrain].findIndex((t) => t !== 0);
    const r = parseTalk(JSON.stringify({ orders: [{ to: ['烏鴉'], do: 'hold', x: (rock % W) + 0.5, y: Math.floor(rock / W) + 0.5, reply: '好' }, { to: ['山貓'], do: 'work', spot: 99999, reply: '?' }] }), s);
    if ('error' in r) throw new Error(r.error);
    expect(r.replies).toHaveLength(1);
    const o = r.replies[0]!.order as { x: number; y: number };
    expect(s.obs.map.terrain[Math.floor(o.y) * W + Math.floor(o.x)]).toBe(0);
  });

  it('words that are not an order get an answer; nonsense gets a plain message', () => {
    const s = situation();
    expect(parseTalk('{"orders":[],"say":"我們準備好了，隊長"}', s)).toEqual({ replies: [], say: '我們準備好了，隊長' });
    expect(parseTalk('not json at all', s)).toEqual({ error: 'Claude 的回覆看不懂' });
    expect(parseTalk('{"orders":[{"to":["誰"],"do":"follow"}]}', s)).toMatchObject({ error: expect.stringContaining('換個說法') });
  });
});
