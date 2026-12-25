// Stand-ins for the player of a hero-versus game (v0.60), for headless measuring: a pilot sends
// only the hero's commands; the commander (commander.ts) runs the rest of the side.
import type { Command, Observation } from '../sim/index';
import type { Controller } from './controller';
import { CommanderBot } from './commander';
import { ScriptedBot, STYLES, type BotStyle } from './scripted';

export type PilotKind = 'idle' | 'follow';

/** The hero's own choices of a scripted bot's orders (which hero, talents, when to use a skill): not where it walks. */
function heroChoices(cmds: Command[]): Command[] {
  return cmds.filter((c) => c.type === 'pickHero' || c.type === 'chooseTalent' || c.type === 'useSkill');
}

/** The hero goes home below this share of its life, and back out above the other. */
const HOME_AT = 0.4;
const OUT_AT = 0.7;
/** It keeps within this of where the army is (tiles); fewer marching units than this is not "the army". */
const NEAR = 4;
const MARCHING = 3;
/** It walks this far (tiles) to take a point nobody is taking. */
const TAKE_WITHIN = 22;
/** …and only if no enemy is seen this close to it. */
const SAFE = 9;

/**
 * "Stays with the main force": it takes a free point nearby itself; where the commander's army
 * is marching, the hero goes too (fighting on the way); with no march on, it waits with the
 * army; badly hurt, it walks home.
 */
function followArmy(obs: Observation, state: { home: boolean }): Command[] {
  const id = obs.hero?.unitId ?? null;
  const me = id === null ? undefined : obs.units.find((u) => u.id === id);
  const hq = obs.buildings.find((b) => b.owner === obs.playerId && obs.content.buildings[b.type]?.main);
  if (!me || !hq) return [];
  const home = { x: hq.tx + hq.w / 2 + 3, y: hq.ty + hq.h / 2 };
  if (me.hp < me.maxHp * HOME_AT) state.home = true;
  else if (me.hp > me.maxHp * OUT_AT) state.home = false;
  const d2 = (a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);
  // Taking a point: it stays on it until it is taken (unless badly hurt).
  if (me.order?.type === 'capture' && !state.home) return [];
  // A point nearby that nobody of ours is taking and no enemy stands on: the hero takes it
  // itself (what the mode asks of its player: the commander's few units cannot be everywhere).
  if (!state.home) {
    const foes = obs.units.filter((u) => !obs.allies.includes(u.owner));
    // Points one of ours is taking alone come first (two take a point twice as fast), then free ones.
    const takers = new Map<number, number>();
    for (const u of obs.units) if (u.owner === obs.playerId && u.id !== id && u.order?.type === 'capture') takers.set(u.order.pointId, (takers.get(u.order.pointId) ?? 0) + 1);
    const taking = { has: (q: number) => (takers.get(q) ?? 0) >= 2 };
    // Only on its own half of the map: alone on the far half it meets the enemy's army and dies.
    const theirs = obs.map.starts.find((_, i) => i !== obs.playerId) ?? home;
    const p = obs.points
      .filter((q) => q.owner !== obs.playerId && !(q.fortified && q.owner !== null) && !taking.has(q.id) && d2(q, me) <= TAKE_WITHIN * TAKE_WITHIN)
      .filter((q) => d2(q, home) < d2(q, theirs) && !foes.some((f) => d2(f, q) < SAFE * SAFE))
      .sort((a, b) => (takers.get(b.id) ?? 0) - (takers.get(a.id) ?? 0) || d2(a, me) - d2(b, me) || a.id - b.id)[0];
    if (p) return [{ type: 'capture', unitIds: [me.id], pointId: p.id }];
  }
  const army = obs.units.filter((u) => u.owner === obs.playerId && u.id !== id && u.order?.type !== 'capture');
  const marching = army.filter((u) => u.order?.type === 'attackMove');
  const group = marching.length >= MARCHING ? marching : army;
  const to = state.home || !group.length ? home : { x: group.reduce((a, u) => a + u.x, 0) / group.length, y: group.reduce((a, u) => a + u.y, 0) / group.length };
  const o = me.order;
  const going = o && (o.type === 'attackMove' || o.type === 'move') && d2(o, to) <= NEAR * NEAR;
  if (going || d2(me, to) <= NEAR * NEAR) return [];
  return [state.home ? { type: 'move', unitIds: [me.id], x: to.x, y: to.y } : { type: 'attackMove', unitIds: [me.id], x: to.x, y: to.y }];
}

/**
 * The one driving a hero in place of a person: it sends only the hero's own commands (which
 * hero, talents, skills, where it walks). On a seat shared through the gateway it joins as the
 * side's pilot (docs/protocol.md「共用一個座位」), beside whoever commands the base and the army.
 */
export class HeroPilot implements Controller {
  readonly name: string;
  private readonly choices: ScriptedBot;
  private state = { home: false };

  constructor(readonly kind: PilotKind, style: BotStyle = STYLES.balanced!) {
    this.choices = new ScriptedBot(style);
    this.name = `電腦英雄（${kind === 'idle' ? '掛機' : '跟主力'}）`;
  }

  decide(obs: Observation): Command[] {
    const choices = heroChoices(this.choices.decide(obs));
    // Idle: picks a hero (the game needs one) and takes its talents, then stands at home.
    return this.kind === 'idle' ? choices.filter((c) => c.type !== 'useSkill') : [...choices, ...followArmy(obs, this.state)];
  }
}

/** A side of a hero-versus game played by one controller: its commander and the one driving its hero. */
export class HeroSide implements Controller {
  readonly name: string;
  readonly commander: CommanderBot;
  private readonly pilot: HeroPilot;

  constructor(readonly kind: PilotKind, style: BotStyle = STYLES.balanced!) {
    this.commander = new CommanderBot(style);
    this.pilot = new HeroPilot(kind, style);
    this.name = `英雄隨軍（${kind === 'idle' ? '掛機' : '跟主力'}）`;
  }

  decide(obs: Observation): Command[] {
    return [...this.pilot.decide(obs), ...this.commander.decide(obs)];
  }

  report(obs: Observation): string | null {
    return this.commander.report(obs);
  }
}
