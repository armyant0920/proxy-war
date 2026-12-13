import { describe, expect, it } from 'vitest';
import { collectCommands } from '../src/bots/match';
import { makeReplay, parseReplay, runReplay, type LoggedCommand } from '../src/bots/replay';
import { ScriptedBot, STYLES } from '../src/bots/scripted';
import { applyCommand, createGame, hashState, step } from '../src/sim/index';

describe('replay', () => {
  it('rebuilds the exact state from seed + logged commands, including commands given while paused', () => {
    const s = createGame({ seed: 744993943 });
    const bots = [new ScriptedBot(STYLES.balanced), new ScriptedBot(STYLES.rush)];
    const log: LoggedCommand[] = [];
    for (let t = 0; t < 20 * 90; t++) {
      // A "paused" human command applied between steps, like the client does.
      if (t === 300) {
        const ids = s.units.filter((u) => u.owner === 0).map((u) => u.id);
        const cmd = { type: 'stop' as const, unitIds: ids };
        log.push([s.tick, 0, cmd]);
        applyCommand(s, 0, cmd);
      }
      const cmds = collectCommands(s, bots);
      for (const c of cmds) log.push([s.tick, c.player, c.command]);
      step(s, cmds);
    }
    const file = parseReplay(JSON.stringify(makeReplay(s, log, { pid: 1 })));
    const rebuilt = runReplay(file);
    expect(rebuilt.tick).toBe(s.tick);
    expect(hashState(rebuilt)).toBe(file.hash);
  });

  it('rejects things that are not replays', () => {
    expect(() => parseReplay('{"hello":1}')).toThrow();
  });
});
