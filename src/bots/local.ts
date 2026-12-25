import { Gateway, type SeatKind } from '../gateway/gateway';
import type { GameState, QueuedCommand } from '../sim/index';
import { DetachmentBot, LeadBot } from './command';
import { CommanderBot } from './commander';
import { HeroSide } from './hero-pilot';
import { DECISION_INTERVAL, type Controller } from './controller';
import { ScriptedBot, STYLES } from './scripted';
import { SquadBot } from './squad-orders';
import { LaneBot } from './lane-orders';

/** Who plays a side when the game runs locally (offline client, headless tests). */
/**
 * "commander" (hero versus, v0.60): a person drives the hero of this side from the page, and
 * the scripted commander runs its base and army through the gateway like any other agent.
 * "duo"/"duoRush": the other side of such a game, built the same way: a commander, and a
 * scripted pilot for its hero in place of the person.
 */
export type LocalSide = 'human' | 'balanced' | 'rush' | 'lead' | 'squad' | 'lane' | 'commander' | 'duo' | 'duoRush' | null;

/**
 * Local bots that speak through an in-process Gateway — the same budgets and
 * detachment rules as on the server. "lead" = a lead agent plus two sub-agents
 * (north/south) that join once the lead has created their detachments.
 */
export class LocalAgents {
  readonly gw: Gateway;
  readonly agents: { ctrl: number; pid: number; bot: Controller; role: 'lead' | 'sub' }[] = [];
  private pending: { pid: number; name: string; bot: Controller }[] = [];

  constructor(
    private state: GameState,
    sides: LocalSide[],
  ) {
    const seats: SeatKind[] = sides.map((s) => (s === 'human' ? 'human' : 'agent'));
    this.gw = new Gateway(state, seats);
    sides.forEach((side, pid) => {
      if (side === 'human' || side === null) return;
      if (side === 'lead') {
        this.agents.push({ ctrl: pid, pid, bot: new LeadBot(), role: 'lead' });
        this.pending.push({ pid, name: 'north', bot: new DetachmentBot('north') });
        this.pending.push({ pid, name: 'south', bot: new DetachmentBot('south') });
      } else if (side === 'commander') {
        this.agents.push({ ctrl: pid, pid, bot: new CommanderBot(), role: 'lead' });
      } else if (side === 'duo' || side === 'duoRush') {
        this.agents.push({ ctrl: pid, pid, bot: new HeroSide('follow', STYLES[side === 'duo' ? 'balanced' : 'rush']), role: 'lead' });
      } else if (side === 'lane') {
        // A lane game's hero (either side): its style comes from the game's seed, the same for
        // every seat, so heroes at the same place in each side play alike and games differ by seed.
        this.agents.push({ ctrl: pid, pid, bot: new LaneBot(Math.abs(state.seed) % 3), role: 'lead' });
      } else if (side === 'squad') {
        // A squad mission teammate: the scripted plan (who works which mission spot), knowing which seats people play.
        const humans = sides.map((s, i) => (s === 'human' ? i : -1)).filter((i) => i >= 0);
        this.agents.push({ ctrl: pid, pid, bot: new SquadBot(humans), role: 'lead' });
      } else {
        this.agents.push({ ctrl: pid, pid, bot: new ScriptedBot(STYLES[side]), role: 'lead' });
      }
    });
  }

  /** The commander running this side beside its player (hero versus), if any. */
  commanderOf(pid: number): CommanderBot | null {
    const b = this.agents.find((a) => a.pid === pid && a.bot instanceof CommanderBot)?.bot;
    return b instanceof CommanderBot ? b : null;
  }

  /** Orders for the next step (bots decide every DECISION_INTERVAL ticks; budgets apply). */
  commands(): QueuedCommand[] {
    const { gw, state } = this;
    if (state.tick % DECISION_INTERVAL === 0) {
      this.pending = this.pending.filter((p) => {
        const d = state.detachments.find((x) => x.owner === p.pid && x.name === p.name);
        if (!d) return true;
        const r = gw.addSub(p.pid, d.id);
        if (r.ok) this.agents.push({ ctrl: r.id, pid: p.pid, bot: p.bot, role: 'sub' });
        return !r.ok;
      });
      for (const a of this.agents) {
        if (!state.players[a.pid]?.alive) continue;
        const o = gw.observe(a.ctrl);
        if (!o.ok) continue;
        for (const command of a.bot.decide(o.obs)) gw.submit(a.ctrl, command);
        const r = a.bot.report?.(o.obs);
        if (r) gw.report(a.ctrl, r);
      }
    }
    return gw.drain();
  }
}
