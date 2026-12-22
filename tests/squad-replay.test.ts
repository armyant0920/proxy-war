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

describe('the device report (v0.47.1)', () => {
  it('shows smoothness, seconds the aim stick was pushed with nothing fired, refused shots, and the last fingers', async () => {
    const { deviceReport } = await import('../src/bots/replay-report');
    const text = deviceReport({
      device: { ua: 'Phone', dpr: 3, screen: '390×844', view: '844×390', cores: 8 },
      fps: [{ t: 5000, fps: 24, worst: 180, sim: 4, draw: 12, gl: 6, other: 1, stalls: 7, steps: 2.1 }],
      sticks: [
        { t: 1000, tick: 20, move: true, aim: 60, shots: 8, refused: 0 },
        { t: 2000, tick: 40, move: true, aim: 60, shots: 0, refused: 0 },
        { t: 3000, tick: 60, move: true, aim: 60, shots: 3, refused: 3, why: 'STUNNED' },
        // Aiming a grenade (it goes when let go) or working a switch: no shots meant, not counted.
        { t: 4000, tick: 80, move: true, aim: 60, shots: 0, refused: 0, holds: 'throw' },
        { t: 5000, tick: 100, move: false, aim: 60, shots: 0, refused: 0, holds: 'work' },
      ],
      input: [{ t: 900, ev: 'down', id: 7, kind: 'touch', at: 'field-right', move: 6, aim: 7 }],
    });
    expect(text).toContain('像素比 3');
    expect(text).toMatch(/5s\s+24\s+180ms/);
    expect(text).toContain('瞄準搖桿推著卻沒有開槍的秒數：1（2s）');
    expect(text).toContain('3 次 STUNNED');
    expect(text).toMatch(/down\s+7 touch\s+field-right/);
  });
});
