// Hero versus (v0.60): the player drives only the hero; the base and the army are run by a
// commander on the same side. This is that commander: the scripted bot, with the hero taken out
// of what it sees and of what it may order, plus one thing it takes from the player: a mark
// ("the army comes here") it follows for a while before going back to its own plan.
import { TICK_RATE, type Command, type Observation } from '../sim/index';
import type { Controller } from './controller';
import { ScriptedBot, STYLES, type BotStyle } from './scripted';

/** Commands that are the hero's own: the commander never sends them. */
const HERO_ONLY = new Set<Command['type']>(['pickHero', 'chooseTalent', 'useSkill', 'roll', 'reload']);
/** Orders that walk the army somewhere: the ones a mark replaces. */
const MARCH = new Set<Command['type']>(['move', 'attackMove', 'guard']);
/** How long a mark holds (game seconds), and how close to it counts as already going there (tiles). */
export const MARK_SECONDS = 60;
const MARK_NEAR = 3;

/** The observation without the hero: the commander plans as if it had none. */
export function withoutHero(obs: Observation): Observation {
  const id = obs.hero?.unitId ?? null;
  return { ...obs, hero: null, heroPick: null, units: id === null ? obs.units : obs.units.filter((u) => u.id !== id) };
}

/** A command with the hero taken out of its units; null when nothing is left of it. */
function sansHero(c: Command, heroId: number | null): Command | null {
  if (HERO_ONLY.has(c.type)) return null;
  if (heroId === null || !('unitIds' in c)) return c;
  if (!c.unitIds.includes(heroId)) return c;
  const unitIds = c.unitIds.filter((id) => id !== heroId);
  return unitIds.length ? { ...c, unitIds } : null;
}

export class CommanderBot implements Controller {
  readonly name: string;
  private readonly inner: ScriptedBot;
  private mark: { x: number; y: number; until: number } | null = null;

  constructor(style: BotStyle = STYLES.balanced!) {
    // The scripted bot counts its hero as one of the army when it decides the army is big enough
    // to push; this one does not see the hero, so it pushes with one unit fewer (the player's
    // hero is expected to be around).
    this.inner = new ScriptedBot({ ...style, attackAt: Math.max(1, style.attackAt - 1) });
    this.name = `電腦指揮官（${style.name}）`;
  }

  /** The player's mark: the army comes here until `MARK_SECONDS` after `tick`. */
  gather(x: number, y: number, tick: number): void {
    this.mark = { x, y, until: tick + MARK_SECONDS * TICK_RATE };
  }

  /** Back to its own plan. */
  release(): void {
    this.mark = null;
  }

  /** Seconds the mark still holds (0: none). */
  markLeft(tick: number): number {
    return this.mark && tick < this.mark.until ? Math.ceil((this.mark.until - tick) / TICK_RATE) : 0;
  }

  decide(obs: Observation): Command[] {
    const heroId = obs.hero?.unitId ?? null;
    const view = withoutHero(obs);
    let cmds = this.inner.decide(view).flatMap((c) => sansHero(c, heroId) ?? []);
    const m = this.mark && obs.tick < this.mark.until ? this.mark : (this.mark = null);
    if (!m) return cmds;
    // The mark: the army (everyone not taking a point) goes there, fighting on the way; the
    // rest of the plan (building, producing, taking points) goes on.
    cmds = cmds.filter((c) => !MARCH.has(c.type));
    const going = view.units.filter((u) => {
      if (u.owner !== obs.playerId || u.order?.type === 'capture') return false;
      const o = u.order;
      const there = (p: { x: number; y: number }) => (p.x - m.x) * (p.x - m.x) + (p.y - m.y) * (p.y - m.y) <= MARK_NEAR * MARK_NEAR;
      if (o && (o.type === 'attackMove' || o.type === 'guard') && there(o)) return false;
      return !(o?.type === 'idle' && there(u));
    });
    if (going.length) cmds.push({ type: 'attackMove', unitIds: going.map((u) => u.id).sort((a, b) => a - b), x: m.x, y: m.y, note: '隊長標記：部隊到這裡集合' });
    return cmds;
  }

  report(obs: Observation): string | null {
    return this.inner.report(withoutHero(obs));
  }
}
