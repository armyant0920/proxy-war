import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { collectCommands } from '../src/bots/match';
import { makeReplay, parseReplay, replayContent, runReplay, type LoggedCommand } from '../src/bots/replay';
import { ScriptedBot, STYLES } from '../src/bots/scripted';
import { TICK_RATE } from '../src/content/compile';
import type { ContentSource } from '../src/content/types';
import { startServer } from '../src/server/main';
import { DEFAULT_CONTENT, DEFAULT_SOURCE, applyCommand, compileContent, createGame, hashState, observe, step, validateContent } from '../src/sim/index';

const clone = (): ContentSource => JSON.parse(JSON.stringify(DEFAULT_SOURCE)) as ContentSource;
const paths = (src: unknown) => validateContent(src).map((e) => e.path);

/** A small custom pack: tougher riflemen and a new unit the barracks can make. */
function customPack(): ContentSource {
  const c = clone();
  c.id = 'test_pack';
  c.name = '測試包';
  c.units.rifleman!.hp = 222;
  c.units.scout = { ...c.units.rifleman!, name: '斥候', hp: 60, speed: 6, cost: 40, sight: 10 };
  c.buildings.barracks!.produces = [...c.buildings.barracks!.produces, 'scout'];
  return c;
}

let closeServer: (() => Promise<void>) | null = null;
afterEach(async () => {
  await closeServer?.();
  closeServer = null;
});

describe('content packs', () => {
  it('the default pack is valid and its times are compiled from seconds to ticks', () => {
    expect(validateContent(DEFAULT_SOURCE)).toEqual([]);
    const src = DEFAULT_SOURCE;
    expect(DEFAULT_CONTENT.units.rifleman!.buildTime).toBe(Math.round(src.units.rifleman!.buildTime * TICK_RATE));
    expect(DEFAULT_CONTENT.units.rifleman!.cooldown).toBe(Math.round(src.units.rifleman!.cooldown * TICK_RATE));
    expect(DEFAULT_CONTENT.heroRules.respawnBase).toBe(src.heroRules.respawnBase * TICK_RATE);
    expect(DEFAULT_CONTENT.capture.max).toBe(src.capture.oneUnitSeconds * TICK_RATE);
    expect(DEFAULT_CONTENT.hq).toBe('hq');
    expect(DEFAULT_CONTENT.heroIds).toEqual(Object.keys(src.heroes));
  });

  it('reports every problem with its JSON path', () => {
    const c = clone() as unknown as Record<string, any>;
    c.units.rifleman.range = 'far';
    c.units.Bad = c.units.rifleman;
    c.buildings.barracks.produces = ['ghost'];
    c.buildings.barracks.main = true; // now two main buildings
    c.startUnits = ['nobody'];
    c.heroes.commander.skills = ['no_such_skill'];
    const p = paths(c);
    expect(p).toContain('units.rifleman.range');
    expect(p).toContain('units.Bad');
    expect(p).toContain('buildings.barracks.produces[0]');
    expect(p.some((x) => x.startsWith('buildings'))).toBe(true);
    expect(p).toContain('startUnits[0]');
    expect(p).toContain('heroes.commander.skills[0]');
    expect(paths(null)).toEqual(['']);
  });

  it('the hash follows the content, not its formatting', () => {
    const a = compileContent(clone());
    const b = compileContent(JSON.parse(JSON.stringify(DEFAULT_SOURCE, null, 4)));
    expect(a.hash).toBe(b.hash);
    expect(compileContent(customPack()).hash).not.toBe(a.hash);
  });

  it('a game runs on a custom pack: new stats and a new unit, no code changes', () => {
    const content = compileContent(customPack());
    const s = createGame({ seed: 11, content, heroes: false });
    const mine = s.units.filter((u) => u.owner === 0);
    expect(mine.every((u) => u.hp === 222)).toBe(true);
    const barracks = s.buildings.find((b) => b.owner === 0 && b.type === 'barracks');
    if (barracks) {
      expect(applyCommand(s, 0, { type: 'produce', buildingId: barracks.id, unitType: 'scout' })).toEqual({ ok: true });
    }
    // Ids that are not in the pack are refused, including inherited object keys.
    const hq = s.buildings.find((b) => b.owner === 0 && b.type === 'hq')!;
    expect(applyCommand(s, 0, { type: 'produce', buildingId: hq.id, unitType: 'toString' }).ok).toBe(false);
    expect(applyCommand(s, 0, { type: 'build', buildingType: '__proto__', tx: 1, ty: 1 }).ok).toBe(false);
    expect(applyCommand(s, 0, { type: 'pickHero', hero: 'constructor' }).ok).toBe(false);
    // Clients see the pack through observe().
    expect(observe(s, 0).content.units.scout?.name).toBe('斥候');
    // And scripted bots still play it to the end.
    const bots = [new ScriptedBot(STYLES.balanced), new ScriptedBot(STYLES.rush)];
    for (let t = 0; t < TICK_RATE * 60 && !s.over; t++) step(s, collectCommands(s, bots));
    expect(s.tick).toBeGreaterThan(0);
  });

  it('a replay carries its custom pack and rebuilds the same state; tampered packs are refused', () => {
    const content = compileContent(customPack());
    const s = createGame({ seed: 5, content });
    const bots = [new ScriptedBot(STYLES.balanced), new ScriptedBot(STYLES.balanced)];
    const log: LoggedCommand[] = [];
    for (let t = 0; t < TICK_RATE * 60; t++) {
      const cmds = collectCommands(s, bots);
      for (const c of cmds) log.push([s.tick, c.player, c.command]);
      step(s, cmds);
    }
    const file = parseReplay(JSON.stringify(makeReplay(s, log)));
    expect(file.contentHash).toBe(content.hash);
    expect(file.content?.id).toBe('test_pack');
    expect(hashState(runReplay(file))).toBe(file.hash);
    // A default-content replay stores only the hash.
    expect(makeReplay(createGame({ seed: 1 }), []).content).toBeUndefined();
    // Edited pack, old hash → refused rather than silently replaying something else.
    const tampered = { ...file, content: { ...file.content!, name: '改過' } };
    expect(() => replayContent(tampered)).toThrow();
    const broken = { ...file, contentHash: undefined, content: { ...file.content!, units: {} } };
    expect(() => replayContent(broken)).toThrow();
  });

  it('the server sends the pack once in welcome; observations do not repeat it', async () => {
    const content = compileContent(customPack());
    const srv = await startServer({ port: 0, seats: [{ kind: 'agent' }, { kind: 'bot', style: 'balanced' }], seed: 7, tickMs: 20, autoStart: true, content });
    closeServer = srv.close;
    const ws = new WebSocket(`ws://localhost:${srv.port}/ws`);
    const msgs: any[] = [];
    await new Promise<void>((ok) => ws.on('open', () => ok()));
    const got = new Promise<void>((ok) =>
      ws.on('message', (d) => {
        msgs.push(JSON.parse(String(d)));
        if (msgs.some((m) => m.t === 'welcome') && msgs.some((m) => m.t === 'obs')) ok();
      }),
    );
    ws.send(JSON.stringify({ t: 'hello', role: 'agent', seat: 0 }));
    ws.send(JSON.stringify({ t: 'observe' }));
    await got;
    const welcome = msgs.find((m) => m.t === 'welcome');
    expect(welcome.map.content.hash).toBe(content.hash);
    expect(welcome.map.content.units.scout.name).toBe('斥候');
    const obs = msgs.find((m) => m.t === 'obs');
    expect(JSON.stringify(obs)).not.toContain('"content"');
    ws.close();
  }, 30_000);
});
