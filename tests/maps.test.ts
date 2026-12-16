import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { startServer } from '../src/server/main';
import { LocalAgents } from '../src/bots/local';
import { collectCommands } from '../src/bots/match';
import { makeReplay, parseReplay, replayMap, runReplay, type LoggedCommand } from '../src/bots/replay';
import { ScriptedBot, STYLES } from '../src/bots/scripted';
import { formatMap, mapFromSource, mapRulesFor, mapToSource, validateMap, type MapSource } from '../src/maps/format';
import { createGame, DEFAULT_CONTENT, hashState, step } from '../src/sim/index';
import { generateMap } from '../src/sim/map';

const RULES = mapRulesFor(DEFAULT_CONTENT);
const HQ = DEFAULT_CONTENT.buildings[DEFAULT_CONTENT.hq]!;
const files = readdirSync('maps').filter((f) => f.endsWith('.json') && !f.endsWith('.schema.json'));
const load = (f: string) => JSON.parse(readFileSync(`maps/${f}`, 'utf8')) as MapSource;
const base = () => mapToSource(generateMap(7, undefined, undefined, HQ), { id: 'test', name: '測試' });
const paths = (src: unknown) => validateMap(src, RULES).map((e) => e.path);
const setTile = (m: MapSource, x: number, y: number, ch: string) => { m.terrain[y] = m.terrain[y]!.slice(0, x) + ch + m.terrain[y]!.slice(x + 1); };

describe('map files', () => {
  it('every file in maps/ is valid, and generated maps are too', () => {
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(validateMap(load(f), RULES), f).toEqual([]);
    for (const seed of [0, 1, 2, 3, 42, 99]) expect(validateMap(mapToSource(generateMap(seed, undefined, undefined, HQ), { id: 'g', name: 'g' }), RULES), `seed ${seed}`).toEqual([]);
  });

  it('round-trips: file → engine map → file, and the pretty format parses back to the same data', () => {
    const src = base();
    const m = mapFromSource(src);
    const g = generateMap(7, undefined, undefined, HQ);
    expect([...m.terrain]).toEqual([...g.terrain]);
    expect(m.starts).toEqual(g.starts);
    expect(m.points).toEqual(g.points);
    expect(JSON.parse(formatMap(src))).toEqual(src);
    expect(mapFromSource(JSON.parse(formatMap(src))).file!.hash).toBe(m.file!.hash);
  });

  it('reports problems with paths and map positions', () => {
    const asym = base();
    setTile(asym, 30, 20, asym.terrain[20]![30] === '#' ? '.' : '#');
    const e = validateMap(asym, RULES).find((x) => x.message.startsWith('not symmetric'));
    expect(e?.at).toBeDefined();

    const hq = base();
    hq.starts[1] = { x: hq.starts[1]!.x - 1, y: hq.starts[1]!.y };
    expect(paths(hq)).toContain('starts[1]');

    const off = base();
    off.points[0] = { x: 20, y: 20 };
    expect(paths(off)).toContain('points[0]');

    const rocky = base();
    const p = rocky.points[0]!;
    setTile(rocky, Math.floor(p.x) + 1, Math.floor(p.y), '#');
    expect(validateMap(rocky, RULES).some((x) => x.path === 'points[0]' && /capture circle/.test(x.message))).toBe(true);

    // wall a point in: no path from the HQs
    const walled = base();
    const q = walled.points[0]!;
    for (let y = Math.floor(q.y) - 5; y <= Math.floor(q.y) + 5; y++) for (let x = Math.floor(q.x) - 5; x <= Math.floor(q.x) + 5; x++)
      if (Math.max(Math.abs(x - Math.floor(q.x)), Math.abs(y - Math.floor(q.y))) === 5 && x >= 0 && y >= 0) setTile(walled, x, y, '#');
    walled.symmetry = 'none';
    expect(validateMap(walled, RULES).some((x) => x.path === 'points[0]' && /reached/.test(x.message))).toBe(true);

    const wide = { ...base(), width: 96 };
    expect(paths(wide).every((p) => p.startsWith('terrain['))).toBe(true); // rows no longer match the width
    const even = mapToSource(generateMap(7, 96, 64, HQ), { id: 'even', name: '偶數' });
    expect(paths(even)).toContain('points[4]'); // its center point lands on a tile corner
    even.points = even.points.filter((pt) => pt.x % 1 !== 0 && pt.y % 1 !== 0);
    expect(paths(even)).toContain('symmetry'); // and point symmetry needs odd sizes
    const bad = base();
    bad.terrain[3] = bad.terrain[3]!.replace('.', 'x');
    expect(paths(bad)).toContain('terrain[3]');
    expect(paths(null)).toEqual(['']);
  });

  it('a game runs on a map file, and its replay carries the map and rebuilds the same state', () => {
    const src = load('twin-ridges.json');
    const map = mapFromSource(src);
    const s = createGame({ seed: 12, map });
    expect(s.map.width).toBe(src.width);
    expect(s.points.length).toBe(src.points.length);
    const bots = [new ScriptedBot(STYLES.balanced), new ScriptedBot(STYLES.rush)];
    const log: LoggedCommand[] = [];
    for (let t = 0; t < 20 * 60; t++) {
      const cmds = collectCommands(s, bots);
      for (const c of cmds) log.push([s.tick, c.player, c.command]);
      step(s, cmds);
    }
    const file = parseReplay(JSON.stringify(makeReplay(s, log)));
    expect(file.map?.id).toBe('twin-ridges');
    expect(file.mapHash).toBe(map.file!.hash);
    expect(hashState(runReplay(file))).toBe(file.hash);
    // A generated-map game stores no map.
    expect(makeReplay(createGame({ seed: 1 }), []).map).toBeUndefined();
    // An edited map with the old hash is refused.
    const t2 = structuredClone(file.map!);
    t2.name = '改過';
    expect(() => replayMap({ map: t2, mapHash: file.mapHash }, DEFAULT_CONTENT)).toThrow();
  });

  it('point-symmetric map files keep a mirror match mirrored (seat fairness)', () => {
    for (const f of files) {
      const src = load(f);
      if (src.symmetry !== 'point') continue;
      const s = createGame({ seed: 3, map: mapFromSource(src) });
      const local = new LocalAgents(s, ['balanced', 'balanced']);
      const W = s.map.width, H = s.map.height;
      const key = (x: number, y: number) => Math.round(x * 1e3) * 1e6 + Math.round(y * 1e3);
      while (s.tick < 20 * 15) {
        step(s, local.commands());
        const a = s.units.filter((u) => u.owner === 0).sort((p, q) => key(p.x, p.y) - key(q.x, q.y));
        const b = s.units.filter((u) => u.owner === 1).sort((p, q) => key(W - p.x, H - p.y) - key(W - q.x, H - q.y));
        expect(b.length, `${f} tick ${s.tick}`).toBe(a.length);
        a.forEach((u, i) => expect(Math.abs(u.x - (W - b[i]!.x)) + Math.abs(u.y - (H - b[i]!.y)), `${f} tick ${s.tick}`).toBeLessThan(1e-6));
      }
    }
  });

  it('the server can host a map file; clients get it in welcome', async () => {
    const map = mapFromSource(load('twin-ridges.json'));
    const srv = await startServer({ port: 0, seats: [{ kind: 'agent' }, { kind: 'bot', style: 'balanced' }], seed: 5, tickMs: 20, autoStart: true, map });
    try {
      const ws = new WebSocket(`ws://localhost:${srv.port}/ws`);
      await new Promise<void>((ok) => ws.on('open', () => ok()));
      const welcome = await new Promise<any>((ok) => { ws.on('message', (d) => { const m = JSON.parse(String(d)); if (m.t === 'welcome') ok(m); }); ws.send(JSON.stringify({ t: 'hello', role: 'agent', seat: 0 })); });
      expect(welcome.map.width).toBe(map.width);
      expect(srv.room.state.map.file?.id).toBe('twin-ridges');
      ws.close();
    } finally {
      await srv.close();
    }
  }, 30_000);
});
