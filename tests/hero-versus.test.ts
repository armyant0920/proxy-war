// Hero versus (v0.60): the player drives only the hero; a commander runs the rest of the side.
import { describe, expect, it } from 'vitest';
import { applyCommand, createGame, observe, step, TICK_RATE, type Command, type GameState } from '../src/sim/index';
import { DEFAULT_CONTENT, DEFAULT_SOURCE } from '../src/content/index';
import { HERO_VERSUS_CONTENT, heroVersusSource } from '../src/content/hero-versus';
import { CommanderBot, MARK_SECONDS } from '../src/bots/commander';
import { HeroSide } from '../src/bots/hero-pilot';
import { LocalAgents } from '../src/bots/local';
import { ScriptedBot } from '../src/bots/scripted';
import { createUnit } from '../src/sim/entities';
import { applyDamage } from '../src/sim/heroes';

const heroUnit = (s: GameState, pid: number) => s.units.find((u) => u.id === s.players[pid]!.hero?.unitId);
const pick = (s: GameState, pid: number) => expect(applyCommand(s, pid, { type: 'pickHero', hero: 'commander' })).toEqual({ ok: true });

describe('the mode\'s rules', () => {
  it('are the same content with shared experience and every skill from level 1; the default is untouched', () => {
    const src = heroVersusSource(DEFAULT_SOURCE);
    expect(src.heroRules.xpRadius).toBeGreaterThan(1000);
    for (const h of Object.values(src.heroes)) for (const id of h.skills) expect(src.skills[id]!.unlock).toBe(1);
    expect(DEFAULT_SOURCE.skills.artillery!.unlock).toBe(3);
    expect(Object.keys(HERO_VERSUS_CONTENT.units)).toEqual(Object.keys(DEFAULT_CONTENT.units));
  });

  it('a kill on the far side of the map counts for the hero (with the default rules it does not)', () => {
    for (const [content, gains] of [[HERO_VERSUS_CONTENT, true], [DEFAULT_CONTENT, false]] as const) {
      const s = createGame({ seed: 3, content });
      pick(s, 0);
      const h = heroUnit(s, 0)!;
      const far = createUnit(s, 1, 'rifleman', s.map.width - h.x, s.map.height - h.y);
      applyDamage(s, far, 1e6, s.units.find((u) => u.owner === 0 && u.id !== h.id)!);
      step(s, []);
      expect(s.players[0]!.hero!.xp > 0).toBe(gains);
    }
  });
});

describe('the commander', () => {
  it('runs the side without ever ordering the hero or choosing for it', () => {
    const s = createGame({ seed: 5, content: HERO_VERSUS_CONTENT });
    pick(s, 0);
    const hero = heroUnit(s, 0)!.id;
    const bot = new CommanderBot();
    const seen = new Set<string>();
    for (let t = 0; t < 120 * TICK_RATE; t++) {
      const cmds: Command[] = t % 10 === 0 ? bot.decide(observe(s, 0)) : [];
      for (const c of cmds) {
        seen.add(c.type);
        expect(['pickHero', 'chooseTalent', 'useSkill', 'roll']).not.toContain(c.type);
        if ('unitIds' in c) expect(c.unitIds).not.toContain(hero);
      }
      step(s, cmds.map((command) => ({ player: 0, command })));
    }
    // It did play: took points, built on them, made units.
    expect(seen.has('capture') && seen.has('build') && seen.has('produce')).toBe(true);
    expect(heroUnit(s, 0)!.order.type).toBe('idle');
  });

  it('a mark brings the army there for a while, then it goes back to its own plan', () => {
    const s = createGame({ seed: 5, content: HERO_VERSUS_CONTENT });
    pick(s, 0);
    const bot = new CommanderBot();
    const mark = { x: s.map.width / 2, y: s.map.height / 2 };
    for (let i = 0; i < 4; i++) createUnit(s, 0, 'rifleman', heroUnit(s, 0)!.x + 1 + i * 0.6, heroUnit(s, 0)!.y + 2);
    bot.gather(mark.x, mark.y, s.tick);
    expect(bot.markLeft(s.tick)).toBe(MARK_SECONDS);
    const cmds = bot.decide(observe(s, 0));
    const march = cmds.filter((c) => c.type === 'attackMove');
    expect(march).toHaveLength(1);
    expect(march[0]).toMatchObject({ x: mark.x, y: mark.y });
    expect((march[0] as { unitIds: number[] }).unitIds.length).toBeGreaterThanOrEqual(4);
    expect((march[0] as { unitIds: number[] }).unitIds).not.toContain(heroUnit(s, 0)!.id);
    step(s, cmds.map((command) => ({ player: 0, command })));
    // Already on their way: not ordered again.
    expect(bot.decide(observe(s, 0)).filter((c) => c.type === 'attackMove')).toHaveLength(0);
    s.tick += MARK_SECONDS * TICK_RATE;
    bot.decide(observe(s, 0));
    expect(bot.markLeft(s.tick)).toBe(0);
  });

  it('in a page: the commander goes through the gateway on the player\'s seat, and the player\'s own commands drive the hero', () => {
    const s = createGame({ seed: 7, content: HERO_VERSUS_CONTENT });
    const local = new LocalAgents(s, ['commander', 'balanced']);
    expect(local.commanderOf(0)).toBeInstanceOf(CommanderBot);
    expect(local.commanderOf(1)).toBeNull();
    pick(s, 0);
    const h = heroUnit(s, 0)!;
    const x0 = h.x;
    for (let t = 0; t < 40; t++) step(s, [...(t === 0 ? [{ player: 0, command: { type: 'steer', unitIds: [h.id], dx: 1, dy: 0 } as Command }] : []), ...local.commands()]);
    expect(h.x).toBeGreaterThan(x0 + 3);
    expect(h.order.type).toBe('steer'); // the commander left it alone
    expect(applyCommand(s, 0, { type: 'roll', dx: 1, dy: 0 })).toEqual({ ok: true });
    expect(s.buildings.filter((b) => b.owner === 0).some((b) => (b.queue?.length ?? 0) > 0) || s.units.filter((u) => u.owner === 0).length > 4).toBe(true);
  });
});

describe('a whole game', () => {
  it('a commander with a stand-in pilot against the scripted bot ends with a winner, the same way each time', () => {
    const run = () => {
      const s = createGame({ seed: 4, content: HERO_VERSUS_CONTENT });
      const sides = [new HeroSide('follow'), new ScriptedBot()];
      while (!s.over && s.tick < 15 * 60 * TICK_RATE) step(s, s.tick % 10 === 0 ? sides.flatMap((c, p) => c.decide(observe(s, p)).map((command) => ({ player: p, command }))) : []);
      return { over: s.over, winner: s.winner, tick: s.tick, level: s.players[0]!.hero!.level };
    };
    const a = run();
    expect(a.over).toBe(true);
    expect(a.level).toBeGreaterThanOrEqual(3);
    expect(run()).toEqual(a);
  }, 120_000);
});
