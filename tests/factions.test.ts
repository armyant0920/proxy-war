// v0.60: factions (human and swarm), the larva pool, hits that spill over, HQs that shoot back.
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONTENT, DEFAULT_SOURCE, compileContent, validateContent } from '../src/content';
import type { ContentSource } from '../src/content/types';
import { applyCommand, createGame, hashState, observe, step, TICK_RATE, type GameState } from '../src/sim/index';
import { incomePerSecond, larvaPool } from '../src/sim/economy';
import { createBuilding } from '../src/sim/entities';
import { playGame } from '../src/bots/impact';
import { makeReplay, runReplay, type LoggedCommand } from '../src/bots/replay';
import { LocalAgents } from '../src/bots/local';
import { fitStyle, STYLES } from '../src/bots/scripted';
import { briefing, rulesText } from '../src/mcp/situation';
import { addUnit, cmd, own, run, testMap } from './helpers';

const C = DEFAULT_CONTENT;
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const duel = (factions: string[] = ['human', 'swarm']): GameState => {
  const s = createGame({ seed: 1, map: testMap(), heroes: false, factions });
  s.units = [];
  return s;
};
const hive = (s: GameState, pid: number) => s.buildings.find((b) => b.owner === pid && C.buildings[b.type]!.main)!;
const HATCH = C.buildings.swarm_hive!.hatch!;

describe('factions in content', () => {
  it('the default content has two: each with its own HQ, buildings and heroes', () => {
    expect(C.factionIds).toEqual(['human', 'swarm']);
    expect(C.factions.human).toMatchObject({ hq: 'hq', buildings: ['barracks', 'collector', 'tower'], heroes: ['commander', 'vanguard'] });
    expect(C.factions.swarm!.hq).toBe('swarm_hive');
    expect(C.factions.swarm!.buildings).toEqual(expect.arrayContaining(['biomass_node']));
    expect(C.factions.swarm!.heroes).toEqual(['broodmother', 'hunter_hero']);
    expect(C.hq).toBe('hq');
  });

  it('a content from before factions is one faction holding everything, and plays as before', () => {
    const s = clone(DEFAULT_SOURCE) as ContentSource;
    delete s.factions;
    for (const k of Object.keys(s.buildings)) if (s.buildings[k]!.faction) delete s.buildings[k];
    for (const k of Object.keys(s.heroes)) if (s.heroes[k]!.faction) { delete s.heroes[k]; delete s.units[k]; }
    expect(validateContent(s)).toEqual([]);
    const c = compileContent(s);
    expect(c.factionIds).toEqual(['default']);
    expect(c.factions.default).toMatchObject({ hq: 'hq', heroes: ['commander', 'vanguard'] });
    const g = createGame({ seed: 3, content: c });
    expect(g.players.map((p) => p.faction)).toEqual(['default', 'default']);
    expect(g.players[0]!.larvae).toBeUndefined();
    expect(g.units.filter((u) => u.owner === 0).map((u) => u.type)).toEqual(s.startUnits);
  });

  it('says what is wrong: an unknown faction tag, a faction without an HQ, HQs of different sizes, a tag without a table', () => {
    const bad = (edit: (s: ContentSource) => void) => { const s = clone(DEFAULT_SOURCE) as ContentSource; edit(s); return validateContent(s).map((e) => e.path); };
    expect(bad((s) => { s.buildings.tower!.faction = 'robots'; })).toContain('buildings.tower.faction');
    expect(bad((s) => { delete s.buildings.swarm_hive!.main; })).toContain('factions.swarm');
    expect(bad((s) => { s.buildings.swarm_hive!.w = 4; })).toContain('buildings.swarm_hive');
    expect(bad((s) => { delete s.factions; })).toContain('buildings.swarm_hive.faction');
    expect(bad((s) => { s.factions!.swarm!.startUnits = ['nobody']; })).toContain('factions.swarm.startUnits[0]');
  });
});

describe('a game between factions', () => {
  it('each side starts with its faction HQ, start units and (if it hatches) larvae; an unknown faction is refused', () => {
    const s = createGame({ seed: 5, factions: ['human', 'swarm'] });
    expect(hive(s, 0).type).toBe('hq');
    expect(hive(s, 1).type).toBe('swarm_hive');
    expect(s.units.filter((u) => u.owner === 1).map((u) => u.type)).toEqual(C.factions.swarm!.startUnits);
    expect(s.players[1]!.larvae).toBe(HATCH.start);
    expect(s.players[0]!.larvae).toBeUndefined();
    const o = observe(s, 1);
    expect(o.faction).toBe('swarm');
    expect(o.factions).toEqual(['human', 'swarm']);
    expect(o.larvae).toMatchObject({ have: HATCH.start, max: HATCH.max });
    expect(o.heroPick!.options).toEqual(['broodmother', 'hunter_hero']);
    expect(observe(s, 0).larvae).toBeUndefined();
    expect(() => createGame({ seed: 5, factions: ['human', 'robots'] })).toThrow(/unknown faction/);
  });

  it('a side builds and picks only its own faction\'s: the rest is refused', () => {
    const s = createGame({ seed: 5, factions: ['human', 'swarm'] });
    s.players[0]!.resources = s.players[1]!.resources = 5000;
    const at = (pid: number) => { const h = hive(s, pid); return { tx: h.tx + (pid ? -4 : 5), ty: h.ty }; };
    expect(cmd(s, 1, { type: 'build', buildingType: 'tower', ...at(1) })).toEqual({ ok: false, reason: 'NOT_BUILDABLE' });
    expect(cmd(s, 0, { type: 'build', buildingType: 'spine_tower', ...at(0) })).toEqual({ ok: false, reason: 'NOT_BUILDABLE' });
    expect(cmd(s, 1, { type: 'build', buildingType: 'spine_tower', ...at(1) }).ok).toBe(true);
    expect(cmd(s, 1, { type: 'pickHero', hero: 'commander' })).toEqual({ ok: false, reason: 'BAD_HERO' });
    expect(cmd(s, 1, { type: 'pickHero', hero: 'hunter_hero' }).ok).toBe(true);
    // Left alone, a side is given its faction's first hero.
    run(s, C.heroRules.autoPickAt + 1);
    expect(s.players[0]!.hero!.id).toBe('commander');
  });

  it('income comes from the faction\'s own HQ and collector; a side is out when its HQ falls, whatever it is called', () => {
    const s = duel();
    expect(incomePerSecond(s, 1)).toBe(C.buildings.swarm_hive!.income);
    expect(incomePerSecond(s, 0)).toBe(C.economy.baseIncomePerSec);
    own(s, 1, s.points[0]!);
    const n = createBuilding(s, 1, 'biomass_node', 19, 12, true);
    n.pointId = s.points[0]!.id;
    expect(incomePerSecond(s, 1)).toBe(C.buildings.swarm_hive!.income! + C.buildings.biomass_node!.income!);
    hive(s, 1).hp = 0;
    run(s, 1);
    expect(s.over).toBe(true);
    expect(s.winner).toBe(0);
  });
});

describe('the larva pool', () => {
  it('a unit takes larvae (its pop, at least one); none left: refused; a cancelled egg gives its larvae back', () => {
    const s = duel();
    const p = s.players[1]!;
    p.resources = 5000;
    p.larvae = 3;
    const h = hive(s, 1);
    expect(cmd(s, 1, { type: 'produce', buildingId: h.id, unitType: 'shellbug' }).ok).toBe(true);
    expect(p.larvae).toBe(3 - C.units.shellbug!.pop);
    expect(cmd(s, 1, { type: 'produce', buildingId: h.id, unitType: 'grub' }).ok).toBe(true);
    expect(cmd(s, 1, { type: 'produce', buildingId: h.id, unitType: 'grub' })).toEqual({ ok: false, reason: 'NO_LARVAE' });
    const res = p.resources;
    expect(cmd(s, 1, { type: 'cancelProduce', buildingId: h.id }).ok).toBe(true);
    expect(p.larvae).toBeGreaterThanOrEqual(1);
    expect(p.resources).toBe(res + C.units.grub!.cost);
    expect(h.queue).toEqual(['shellbug']);
  });

  it('eggs hatch side by side: six grubs are out when one would be (a queue would take six times as long)', () => {
    const s = duel();
    const p = s.players[1]!;
    p.resources = 5000;
    p.larvae = 6;
    const h = hive(s, 1);
    for (let i = 0; i < 6; i++) expect(applyCommand(s, 1, { type: 'produce', buildingId: h.id, unitType: 'grub' }).ok).toBe(true);
    expect(observe(s, 1).buildings.find((b) => b.id === h.id)!.eggs).toHaveLength(6);
    run(s, C.units.grub!.buildTime - 1);
    expect(s.units.filter((u) => u.owner === 1)).toHaveLength(0);
    run(s, 1);
    expect(s.units.filter((u) => u.owner === 1 && u.type === 'grub')).toHaveLength(6);
    expect(h.queue).toEqual([]);
  });

  it('fills one at a time up to its cap; each paying point makes it faster and bigger', () => {
    const s = duel();
    const p = s.players[1]!;
    p.larvae = 0;
    run(s, HATCH.every);
    expect(p.larvae).toBe(1);
    p.larvae = HATCH.max;
    run(s, HATCH.every * 3);
    expect(p.larvae).toBe(HATCH.max);
    own(s, 1, s.points[0]!);
    createBuilding(s, 1, 'biomass_node', 19, 12, true).pointId = s.points[0]!.id;
    const pool = larvaPool(s, 1)!;
    expect(pool.max).toBe(HATCH.max + (HATCH.perPoint ?? 0));
    expect(pool.ticksEach).toBe(HATCH.every / 2);
    p.larvae = 0;
    p.larvaProgress = 0;
    run(s, HATCH.every);
    expect(p.larvae).toBe(2);
    // A human HQ still queues one at a time, with the queue limit.
    s.players[0]!.resources = 5000;
    const hq = hive(s, 0);
    for (let i = 0; i < C.economy.maxQueue; i++) expect(applyCommand(s, 0, { type: 'produce', buildingId: hq.id, unitType: 'rifleman' }).ok).toBe(true);
    expect(applyCommand(s, 0, { type: 'produce', buildingId: hq.id, unitType: 'rifleman' })).toEqual({ ok: false, reason: 'QUEUE_FULL' });
  });
});

describe('hits that spill over, HQs that shoot back', () => {
  it('a grenadier\'s hit also hurts the other enemies round its target (not its own side, not beyond the radius)', () => {
    const s = duel(['human', 'human']);
    const sp = C.units.grenadier!.splash!;
    const g = addUnit(s, 0, 'grenadier', 10, 10);
    const t = addUnit(s, 1, 'rifleman', 13, 10);
    const near = addUnit(s, 1, 'rifleman', 13, 10.9);
    const far = addUnit(s, 1, 'rifleman', 13 + sp.radius + 1.2, 10);
    const mate = addUnit(s, 0, 'rifleman', 12.4, 10.6);
    for (const u of [t, near, far]) u.order = { type: 'move', x: u.x, y: u.y }; // (they do not shoot back: only the grenadier's hits count)
    s.units.forEach((u) => { if (u !== g) u.cooldown = 1e6; });
    run(s, 2);
    expect(t.hp).toBe(C.units.rifleman!.hp - C.units.grenadier!.damage);
    expect(near.hp).toBe(C.units.rifleman!.hp - C.units.grenadier!.damage * sp.mult);
    expect(far.hp).toBe(C.units.rifleman!.hp);
    expect(mate.hp).toBe(C.units.rifleman!.hp);
  });

  it('an HQ shoots what comes at it', () => {
    const s = duel();
    const h = hive(s, 0);
    const u = addUnit(s, 1, 'grub', h.tx + h.w + 2, h.ty + 1);
    u.order = { type: 'move', x: u.x, y: u.y };
    run(s, TICK_RATE);
    expect(u.hp).toBeLessThan(C.units.grub!.hp);
  });
});

describe('factions and everything round the simulation', () => {
  it('the same bots and seed give the same game; a replay carries the factions and rebuilds it', () => {
    const play = () => {
      const s = createGame({ seed: 7, factions: ['swarm', 'human'] });
      const local = new LocalAgents(s, ['balanced', 'rush']);
      const log: LoggedCommand[] = [];
      while (s.tick < TICK_RATE * 60) { const cs = local.commands(); for (const c of cs) log.push([s.tick, c.player, c.command]); step(s, cs); }
      return { s, log };
    };
    const a = play(), b = play();
    expect(hashState(a.s)).toBe(hashState(b.s));
    const file = makeReplay(a.s, a.log);
    expect(file.factions).toEqual(['swarm', 'human']);
    expect(hashState(runReplay(JSON.parse(JSON.stringify(file))))).toBe(file.hash);
    expect(makeReplay(createGame({ seed: 7 }), []).factions).toBeUndefined();
  });

  it('a bot plays its faction\'s style in the same place (穩健 ↔ 細水, 速攻 ↔ 憋一波), and a human-swarm match gets a result', () => {
    const s = createGame({ seed: 1, factions: ['human', 'swarm'] });
    expect(fitStyle(STYLES.balanced!, observe(s, 0)).name).toBe('穩健');
    expect(fitStyle(STYLES.balanced!, observe(s, 1)).name).toBe('細水');
    expect(fitStyle(STYLES.rush!, observe(s, 1)).name).toBe('憋一波');
    expect(fitStyle(STYLES.flood!, observe(s, 0)).name).toBe('速攻');
    const g = playGame('balanced', 'rush', 3, undefined, undefined, undefined, ['human', 'swarm']);
    expect(g.error).toBeUndefined();
    expect(g.winner).not.toBeNull();
    expect(g.made[1]!.biomass_node).toBeGreaterThan(0);
    expect(g.made[1]!.grub).toBeGreaterThan(0);
    expect(g.made[0]!.tower ?? 0).toBeGreaterThanOrEqual(0);
    expect(g.made[1]!.tower).toBeUndefined();
  }, 60_000);

  it('the agent\'s text names the factions, the larvae and both economies; the rules list each faction', () => {
    const s = createGame({ seed: 1, factions: ['swarm', 'human'] });
    const text = briefing(observe(s, 0)).text;
    expect(text).toContain('faction: you are swarm, enemy is human');
    expect(text).toMatch(/larvae \d+\/\d+/);
    expect(text).toMatch(/economy: you \+[\d.]+\/s \(0 paying points\) \| enemy holds 0 paying points/);
    const rules = rulesText(C);
    expect(rules).toContain('FACTIONS:');
    expect(rules).toMatch(/swarm: .*LARVAE/);
    expect(rules).toContain('grenadier');
    // One faction: no faction talk at all.
    const s1 = clone(DEFAULT_SOURCE) as ContentSource;
    delete s1.factions;
    for (const k of Object.keys(s1.buildings)) if (s1.buildings[k]!.faction) delete s1.buildings[k];
    for (const k of Object.keys(s1.heroes)) if (s1.heroes[k]!.faction) { delete s1.heroes[k]; delete s1.units[k]; }
    expect(rulesText(compileContent(s1))).not.toContain('FACTIONS:');
  });
});
