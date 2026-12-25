// Hero versus with Claude (v0.62): the player still drives only the hero; Claude, on the
// player's subscription, commands the base and the army of either side (or both). The match
// runs in a Room in this page, like the other AI matches, so everything Claude does goes
// through the gateway and its budgets. The seats are shared (docs/protocol.md「共用一個座位」):
//   blue: the player (the hero) + a commander beside them: Claude, or the scripted one;
//   red:  a scripted pilot (the hero: it must react at once) + a commander: Claude, or the scripted one.
import { runAgent, type AgentRun } from '../agents/run-agent';
import { CommanderBot } from '../bots/commander';
import type { Controller } from '../bots/controller';
import { HeroPilot } from '../bots/hero-pilot';
import { STYLES } from '../bots/scripted';
import { HERO_VERSUS_CONTENT } from '../content/hero-versus';
import { Commander } from '../llm/commander';
import type { LlmConfig } from '../llm/providers';
import { memoryConnector } from '../net/channel';
import { Room } from '../server/room';
import type { HeroId } from '../sim/index';
import type { PanelSection } from './agent-panel';
import { HeroDrive } from './hero-drive';
import { loadAiChoices } from './llm-settings';
import type { App } from './main';
import { pageAiStatus, type SideStatus } from './status';
import { PLAYER_NAMES, playerColor } from './view';

/** Who commands red's base and army: the script (two ways of playing), or Claude. */
export type HvOpponent = 'duo' | 'duoRush' | 'claude';
/** Who commands the player's. */
export type HvAide = 'computer' | 'claude';

/** The commander beside the player, as the hero's buttons use it: the mark ("the army comes here"). */
export interface HeroAide {
  gather(x: number, y: number, tick: number): void;
  release(): void;
  /** Seconds the mark still holds (0: none, or this commander keeps no clock). */
  markLeft(tick: number): number;
  /** Claude: a mark is a message it reads on its next turn, not a rule it follows for a minute. */
  claude?: boolean;
}

/** A hero-versus match with Claude in it, beside the room it runs in (`app.llm`). */
export interface HeroVsMatch {
  hero: HeroId;
  opponent: HvOpponent;
  aide: HvAide;
  /** The scripted players in the room: red's pilot, and a scripted commander on either side. */
  runs: AgentRun[];
  /** The scripted commander beside the player, when there is one. */
  aideBot: CommanderBot | null;
}

const BLUE = 0;
const RED = 1;

/** The hero-versus-with-Claude flows of one App. The match itself stays on the App (`app.llm.heroVs`). */
export class HeroVersusAi {
  constructor(private readonly app: App) {}

  private get match(): HeroVsMatch | null {
    return this.app.llm?.heroVs ?? null;
  }

  /** 英雄對抗 → 開始, with Claude chosen for at least one side. */
  start(hero: HeroId, opponent: HvOpponent, aide: HvAide, seed = (Math.random() * 1e9) | 0): void {
    const { app } = this;
    app.exitMenu();
    app.leaveLlmMatch(false);
    app.leaveCoop();
    // The player sees only their side (as against Claude in a normal battle); pause and restart are theirs.
    const room = new Room({ seats: [{ kind: 'human' }, { kind: 'agent' }], seed, content: HERO_VERSUS_CONTENT, shareSeats: true });
    const update = () => {
      app.renderLlmPanel();
      app.pauseForAi();
    };
    const cfg: LlmConfig = { provider: 'claude', baseUrl: '', apiKey: '', model: loadAiChoices().tier.red, language: '繁體中文', retries: 2 };
    const claude = (seat: number) => new Commander(cfg, memoryConnector(room, '本機對局'), seat, update, { every: app.llmPace.every, army: seat === BLUE ? 'human' : 'pilot' });
    const m: HeroVsMatch = { hero, opponent, aide, runs: [], aideBot: null };
    const style = STYLES[opponent === 'duoRush' ? 'rush' : 'balanced']!;
    const commanders: Commander[] = [];
    app.llm = { room, commanders, vs: 'human', heroVs: m };
    // Red's hero is always the script's: it has to dodge and cast now, not on Claude's next turn.
    m.runs.push(this.script(room, new HeroPilot('follow', style), RED, 'hero'));
    if (aide === 'claude') commanders.push(claude(BLUE));
    else m.runs.push(this.script(room, (m.aideBot = new CommanderBot()), BLUE, 'army'));
    if (opponent === 'claude') commanders.push(claude(RED));
    else m.runs.push(this.script(room, new CommanderBot(style), RED));
    app.heroVs = { hero };
    app.heroDrive?.dispose();
    app.heroDrive = new HeroDrive(app, hero);
    app.goRemote(memoryConnector(room, '本機對局'), 'human');
    for (const c of commanders) void c.run();
    app.renderLlmPanel();
  }

  /** A scripted player joins the room like any agent (hello, observe, commands, all through the gateway). */
  private script(room: Room, bot: Controller, seat: number, part?: 'army' | 'hero'): AgentRun {
    const run = runAgent(memoryConnector(room, '本機對局'), bot, seat, undefined, part);
    run.done.catch(() => {
      if (this.app.llm?.room === room) this.app.toast('電腦控制的一方停下來了：按「選單」→「重新開始」再開一局', 8000);
    });
    return run;
  }

  /** Same choices again: the same map, or a new one. A fresh room, so nobody carries anything over. */
  restart(sameMap: boolean): void {
    const m = this.match;
    if (!m) return;
    const seed = sameMap ? this.app.seed : undefined;
    this.start(m.hero, m.opponent, m.aide, seed);
  }

  /** Leaving the match: the scripted players go too. */
  stop(m: HeroVsMatch): void {
    for (const r of m.runs) r.stop();
    this.app.heroDrive?.dispose();
    this.app.heroDrive = null;
  }

  /**
   * Claude cannot go on: the hero-versus script takes its place (a commander without the hero;
   * red's pilot and the player keep their heroes), and the match goes on.
   */
  takeOver(seat: number): void {
    const { app } = this;
    const l = app.llm;
    const m = this.match;
    const c = l?.commanders.find((x) => x.seat === seat);
    if (!l || !m || !c) return;
    c.stop();
    l.commanders = l.commanders.filter((x) => x !== c);
    const mine = seat === BLUE;
    const bot = new CommanderBot();
    if (mine) {
      m.aideBot = bot;
      m.aide = 'computer';
    } else m.opponent = 'duo';
    (l.computers ??= new Map()).set(seat, this.script(l.room, bot, seat, mine ? 'army' : undefined));
    app.toast(mine ? '你的副官改由電腦擔任，基地和部隊照常運作' : `${PLAYER_NAMES[seat]}的指揮官改由電腦擔任`, 4000);
    app.pauseForAi();
    app.renderLlmPanel();
  }

  /** Claude beside the player, when it is (the one who hears spoken and typed orders). */
  aideClaude(): Commander | null {
    return (this.match && this.app.llm?.commanders.find((c) => c.seat === BLUE)) || null;
  }

  /** Who takes the player's mark. */
  aide(): HeroAide | null {
    const m = this.match;
    if (!m) return null;
    if (m.aideBot) return m.aideBot;
    const c = this.aideClaude();
    if (!c) return null;
    return {
      claude: true,
      gather: (x, y) => c.tell('部隊到我標記的地方集合', `bring the army to (${Math.round(x)}, ${Math.round(y)}) now: I marked that spot from my hero (attack_move there with the army; go on producing and holding points as you see fit)`),
      release: () => undefined,
      markLeft: () => 0,
    };
  }

  /** The panel beside the battle: the player's Claude with what it thinks and a box to talk to it; red's Claude with its state only. */
  sections(): PanelSection[] {
    const l = this.app.llm;
    if (!l || !this.match) return [];
    return l.commanders.map((c): PanelSection => {
      const mine = c.seat === BLUE;
      return {
        key: `seat:${c.seat}`,
        title: mine ? '你的副官 Claude' : `${PLAYER_NAMES[c.seat]}指揮官 Claude`,
        color: playerColor(c.seat),
        subtitle: c.model.replace(/^Claude/, ''),
        commander: c,
        canTell: mine,
        canRecall: false,
        hideLog: !mine,
        note: mine ? '帶你的基地和部隊，不碰你的英雄' : '你的對手：它的計畫不會顯示。對面的英雄由電腦操作',
      };
    });
  }

  /** The top bar's two sides, and the banner when a Claude stopped. */
  statuses(): SideStatus[] {
    const l = this.app.llm!;
    return [BLUE, RED].map((seat): SideStatus => {
      const c = l.commanders.find((x) => x.seat === seat);
      const took = l.computers?.has(seat) ? '（接手 Claude）' : '';
      if (seat === BLUE) return c ? { ...pageAiStatus({ status: c.status, lastError: c.lastError, windowMode: false, retryable: c.retryable }), who: 'Claude 副官' } : { who: '你', state: `電腦副官${took}`, level: 'ok' };
      return c ? pageAiStatus({ status: c.status, lastError: c.lastError, windowMode: false, retryable: c.retryable }) : { who: '電腦', state: took, level: 'ok' };
    });
  }

  /** What the player is doing, in words (for 回報問題). */
  label(): string {
    const m = this.match!;
    const cmd = (claude: boolean) => (claude ? 'Claude' : '電腦');
    return `英雄隨軍（你操作英雄；你的副官：${cmd(m.aide === 'claude')}；對手的指揮官：${cmd(m.opponent === 'claude')}）`;
  }
}
