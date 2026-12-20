// 匯出這一局 for squad missions: the record rebuilds the same game, and reads as a timeline.
import { describe, expect, it } from 'vitest';
import { createMission, hashState, step } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';
import { LocalAgents } from '../src/bots/local';
import { SquadBot } from '../src/bots/squad-orders';
import { makeReplay, parseReplay, runReplay, type LoggedCommand } from '../src/bots/replay';
import { timeline } from '../src/bots/replay-report';

/** As the page does it: the captain idle, the teammates told to act on their own after 3 s. */
function play(seconds: number) {
  const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 4242, [0]);
  const agents = new LocalAgents(s, ['human', 'squad', 'squad', 'squad', null]);
  const bots = agents.agents.map((a) => a.bot as SquadBot);
  for (const a of agents.agents) {
    const u = s.units.find((x) => x.id === s.players[a.pid]!.hero!.unitId)!;
    (a.bot as SquadBot).order = { kind: 'hold', x: u.x, y: u.y };
  }
  const log: LoggedCommand[] = [];
  for (let i = 0; i < seconds * 20 && !s.over; i++) {
    if (i === 60) for (const b of bots) b.order = { kind: 'free' };
    const all = agents.commands();
    for (const c of all) log.push([s.tick, c.player, c.command]);
    step(s, all);
  }
  return { s, log };
}

describe('squad mission replays (匯出這一局)', () => {
  it('the saved record (through JSON) rebuilds exactly the same game', () => {
    const { s, log } = play(60);
    const file = JSON.stringify(makeReplay(s, log, { mission: { level: HIVE_LEVEL, humans: [0] }, talk: [{ tick: 60, words: '大家自由行動', orders: ['獵鷹: {"kind":"free"}「收到」'] }] }));
    const r = parseReplay(file);
    const again = runReplay(r);
    expect(again.tick).toBe(s.tick);
    expect(hashState(again)).toBe(hashState(s));
  });

  it('the timeline tells what happened: snapshots, the captain\'s words, mission spots worked, creatures coming', () => {
    const { s, log } = play(60);
    const r = parseReplay(JSON.stringify(makeReplay(s, log, { mission: { level: HIVE_LEVEL, humans: [0] }, talk: [{ tick: 60, words: '大家自由行動', orders: ['獵鷹: free'] }] })));
    const t = timeline(r, { every: 10 });
    expect(t).toContain('—— 0:10.0 ——');
    expect(t).toContain('隊長：「大家自由行動」');
    expect(t).toMatch(/開始做 switch#/);
    expect(t).toMatch(/🐛 出現/);
    expect(t).toMatch(/獵鷹 \(\d/);
    // Only a window, when asked.
    const part = timeline(r, { every: 5, from: 20, until: 30 });
    expect(part).not.toContain('—— 0:10.0 ——');
    expect(part).toContain('—— 0:25.0 ——');
  });
});
