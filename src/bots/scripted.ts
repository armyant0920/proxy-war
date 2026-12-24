import {
  TICK_RATE,
  buildingDef,
  skillDef,
  unitDef,
  type HeroId,
  type BuildingType,
  type Command,
  type ObsBuilding,
  type Observation,
  type ObsUnit,
  type UnitType,
  type Vec,
} from '../sim/index';
import { REPORT_EVERY_SECONDS, type Controller } from './controller';
import { findSpot, toward } from './placement';

/**
 * A style is a handful of knobs that change how the same rules play out.
 * It is a stand-in for the doctrine an AI agent will carry later.
 */
export interface BotStyle {
  name: string;
  /** Army size (units not capturing) before it pushes out. */
  attackAt: number;
  /** Units sent to capture each point. */
  capturers: number;
  /** Points captured at the same time. */
  captureTargets: number;
  /** HQ production cycle. */
  mix: UnitType[];
  /** Game seconds before building a barracks; Infinity = never. */
  barracksAt: number;
  /** The defence it adds to a point once the collector is up. */
  defense: BuildingType;
  /** Hero it picks, and which talent option it always takes (0 or 1). */
  hero: HeroId;
  talent: number;
  /** A hatching HQ (larvae): hold the larvae until the pool is full, then hatch the whole wave (else: hatch as they come). */
  wave?: boolean;
}

export const STYLES: Record<string, BotStyle> = {
  balanced: {
    name: '穩健',
    attackAt: 8,
    capturers: 2,
    captureTargets: 2,
    mix: ['rifleman', 'rifleman', 'assault'],
    barracksAt: 45,
    defense: 'tower',
    hero: 'commander',
    talent: 0,
  },
  rush: {
    name: '速攻',
    attackAt: 5,
    capturers: 1,
    captureTargets: 1,
    mix: ['assault', 'rifleman'],
    barracksAt: Infinity,
    defense: 'tower',
    hero: 'vanguard',
    talent: 1,
  },
  // The swarm's two (v0.60): the same rules with the swarm's ids. A side whose faction cannot
  // make a style's units plays its faction's style in the same place of the list instead
  // (穩健 ↔ 細水, 速攻 ↔ 憋一波): see fitStyle.
  stream: {
    name: '細水',
    attackAt: 9,
    capturers: 2,
    captureTargets: 3,
    mix: ['grub', 'acid_spitter', 'grub', 'tunneler', 'shellbug'],
    barracksAt: Infinity,
    defense: 'tower',
    hero: 'broodmother',
    talent: 0,
  },
  flood: {
    name: '憋一波',
    attackAt: 11,
    capturers: 2,
    captureTargets: 2,
    mix: ['grub', 'grub', 'acid_spitter', 'shellbug', 'acid_spitter'],
    barracksAt: Infinity,
    defense: 'tower',
    hero: 'hunter_hero',
    talent: 1,
    wave: true,
  },
};

/** Units a faction can make (its HQ's and its buildings'), in content order. */
export function factionUnits(content: Observation['content'], faction: string): UnitType[] {
  const f = content.factions[faction];
  if (!f) return [];
  const made = new Set<UnitType>();
  for (const b of [f.hq, ...f.buildings]) for (const t of content.buildings[b]?.produces ?? []) made.add(t);
  return Object.keys(content.units).filter((t) => made.has(t));
}

/**
 * The style this side can actually play: its own if its faction makes those units, otherwise
 * the style in the same place among those its faction can play (so 穩健 on a swarm seat plays
 * 細水). With content that fits no style, the style as given (it then makes whatever it can).
 */
export function fitStyle(style: BotStyle, obs: Observation): BotStyle {
  const fits = (s: BotStyle, faction: string): boolean => { const u = factionUnits(obs.content, faction); return s.mix.every((t) => u.includes(t)); };
  if (fits(style, obs.faction)) return style;
  const all = Object.values(STYLES);
  const home = obs.content.factionIds.find((f) => fits(style, f));
  const peers = home ? all.filter((s) => fits(s, home)) : [style];
  const mine = all.filter((s) => fits(s, obs.faction));
  const i = Math.max(0, peers.findIndex((s) => s.name === style.name));
  return mine.length ? { ...mine[i % mine.length]!, name: mine[i % mine.length]!.name } : style;
}

const MAX_BARRACKS = 3;

/**
 * The ids this bot's plan needs. The styles name default-content ids; with other
 * content the bot falls back to what the content's flags say (a collector, a
 * building that attacks, one that produces) or skips that part of the plan,
 * so edited content makes the bot do less, never crash.
 */
function planIds(obs: Observation, style: BotStyle): { collector: BuildingType | null; defense: BuildingType | null; barracks: BuildingType | null; hero: HeroId | null } {
  const B = obs.content.buildings;
  // Only what this side's faction may build and pick (a faction without towers builds none).
  const F = obs.content.factions[obs.faction] ?? { buildings: Object.keys(B), heroes: Object.keys(obs.content.heroes) };
  const has = (k: string) => F.buildings.includes(k) && Object.hasOwn(B, k);
  const first = (ok: (d: (typeof B)[string]) => boolean) => ([...F.buildings].sort().find((k) => B[k] && ok(B[k]!)) ?? null) as BuildingType | null;
  return {
    collector: has('collector') && B.collector!.collector ? ('collector' as BuildingType) : first((d) => !!d.collector && d.buildable),
    defense: has(style.defense) && B[style.defense]!.buildable ? style.defense : first((d) => !!d.attack && d.buildable && !d.collector),
    barracks: has('barracks') && B.barracks!.buildable ? ('barracks' as BuildingType) : first((d) => d.buildable && !d.main && d.produces.length > 0),
    hero: F.heroes.includes(style.hero) ? style.hero : (([...F.heroes].sort()[0] ?? null) as HeroId | null),
  };
}
/** The enemy fields swarms of cheap units (one of its factions makes a unit this cheap): hits that spill over pay off. */
const CHEAP_UNIT = 50;
function facingSwarm(obs: Observation): boolean {
  return obs.factions.some((f, pid) => pid !== obs.playerId && factionUnits(obs.content, f).some((t) => obs.content.units[t]!.cost < CHEAP_UNIT));
}
const FLOAT_LIMIT = 500;
/** Idle units this close to a point we do not own will take it, on top of planned captures. */
const OPPORTUNISTIC_RANGE = 4;
/** The hero walks home below this share of hp. */
const HERO_RETREAT_HP = 0.3;
/** Idle units below this share of hp walk back to an owned point to heal. */
const RETREAT_HP = 0.5;
const RETREAT_MAX_DIST = 30;
/** A point we cannot capture: an outpost stands on it and it is not ours. */
const enemyFortified = (p: { owner: number | null; fortified: boolean }, me: number): boolean => p.fortified && p.owner !== me;

const center = (b: { tx: number; ty: number; w: number; h: number }): Vec => ({ x: b.tx + b.w / 2, y: b.ty + b.h / 2 });
const d = (a: Vec, b: Vec): number => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
const isIdle = (u: ObsUnit): boolean => u.order?.type === 'idle' && !u.targetId;

/**
 * Rule-based bot. Reads only its Observation, returns only Commands.
 * Deterministic: no randomness, all choices broken by distance then id.
 */
export class ScriptedBot implements Controller {
  readonly name: string;
  private mixIndex = new Map<number, number>();
  private nextBuildTry = 0;
  private lastReport = -Infinity;

  /** Every REPORT_EVERY_SECONDS: a fixed-template summary (a control group for LLM reports). */
  report(obs: Observation): string | null {
    if (obs.tick - this.lastReport < REPORT_EVERY_SECONDS * TICK_RATE) return null;
    this.lastReport = obs.tick;
    const me = obs.playerId;
    const mine = obs.units.filter((u) => u.owner === me);
    const army = mine.filter((u) => u.order?.type !== 'capture').length;
    const points = obs.points.filter((p) => p.owner === me && p.paying).length;
    const seen = obs.units.filter((u) => u.owner !== me).length;
    const style = fitStyle(this.style, obs);
    const plan = army >= style.attackAt ? '兵力足夠，進攻中' : `集結中（${army}/${style.attackAt}）`;
    return `（腳本，固定規則）兵力 ${mine.length}、有收入的據點 ${points}/${obs.points.length}、資源 ${Math.floor(obs.resources)}、視野內敵軍 ${seen}。${plan}。`;
  }

  constructor(readonly style: BotStyle = STYLES.balanced!) {
    this.name = `腳本 bot（${style.name}）`;
  }

  decide(obs: Observation): Command[] {
    const style = fitStyle(this.style, obs);
    const me = obs.playerId;
    const cmds: Command[] = [];
    const mine = obs.units.filter((u) => u.owner === me);
    const enemies = obs.units.filter((u) => u.owner !== me);
    const myBuildings = obs.buildings.filter((b) => b.owner === me && b.visible);
    const hq = myBuildings.find((b) => obs.content.buildings[b.type]?.main);
    if (!hq || obs.over) return cmds;
    const home = center(hq);
    const mapMid = { x: obs.map.width / 2, y: obs.map.height / 2 };
    const used = new Set<number>();

    // H. Hero: pick, take talents, use skills by simple rules.
    cmds.push(...this.heroOrders(obs, style, mine, enemies, home, used));

    // 0. Points first: a collector makes a point pay; then one defence beside it.
    const ids = planIds(obs, style);
    let resources = obs.resources;
    let saveForOutpost = 0;
    const enemyHome = obs.map.starts.find((_, i) => i !== me) ?? mapMid;
    const owned = obs.points.filter((p) => p.owner === me && p.progress >= 1).sort((a, b) => d(a, home) - d(b, home) || a.id - b.id);
    for (const p of owned) {
      const inZone = myBuildings.filter((b) => b.pointId === p.id);
      const hasCollector = !ids.collector || inZone.some((b) => b.type === ids.collector);
      const want: BuildingType | null = !hasCollector ? ids.collector : ids.defense && !inZone.some((b) => b.type === ids.defense) ? ids.defense : null;
      if (!want) continue;
      const cost = buildingDef(obs, want).cost;
      if (resources < cost) {
        if (want === ids.collector) saveForOutpost = cost; // hold production until it can be paid for
        break;
      }
      // Collector on the home side of the point, defence on the enemy side.
      const aim = want === ids.collector ? toward(p, home, 3) : toward(p, enemyHome, 2);
      const spot = findSpot(obs, want, p, obs.content.zoneRadius - 0.5, aim);
      if (!spot) continue;
      cmds.push({
        type: 'build', buildingType: want, tx: spot.tx, ty: spot.ty,
        note: want === ids.collector ? '規則：據點佔下後先蓋採集點，才有收入' : `規則：採集點蓋好後，在據點靠敵方那側加一座${buildingDef(obs, want).name}`,
      });
      resources -= cost;
      break; // one building per decision; the next one goes up once this shows in the observation
    }

    // 1. Production.
    let pop = obs.pop.used + obs.pop.queued;
    const barracks = obs.buildings.filter((b) => b.owner === me && b.type === ids.barracks).length;
    // First barracks on the style's schedule; more whenever money piles up faster than one HQ can spend it.
    const wantBarracks =
      ids.barracks !== null &&
      barracks < MAX_BARRACKS &&
      ((barracks === 0 && obs.tick >= style.barracksAt * TICK_RATE) ||
        (obs.resources >= FLOAT_LIMIT && obs.pop.used + obs.pop.queued < obs.pop.cap - 4));
    const saveForBarracks = (wantBarracks ? buildingDef(obs, ids.barracks!).cost : 0) + saveForOutpost;
    for (const b of myBuildings) {
      if (!b.complete || !buildingDef(obs, b.type).produces.length) continue;
      if (buildingDef(obs, b.type).hatch) {
        const spent = this.hatch(obs, style, b, resources - saveForBarracks, pop);
        cmds.push(...spent.cmds);
        resources -= spent.cost;
        pop += spent.pop;
        continue;
      }
      if ((b.queue?.length ?? 0) >= 2) continue;
      const t = this.nextUnit(obs, style, b);
      const def = unitDef(obs, t);
      if (resources - saveForBarracks < def.cost || pop + def.pop > obs.pop.cap) continue;
      cmds.push({ type: 'produce', buildingId: b.id, unitType: t, note: `規則：生產佇列少於 2，依配比補 ${unitDef(obs, t).name}` });
      resources -= def.cost;
      pop += def.pop;
    }

    // 2. Barracks.
    if (wantBarracks && resources >= buildingDef(obs, ids.barracks!).cost && obs.tick >= this.nextBuildTry) {
      const spot = this.findBuildSpot(obs, ids.barracks!, hq, mapMid);
      if (spot)
        cmds.push({
          type: 'build', buildingType: ids.barracks!, tx: spot.x, ty: spot.y,
          note: barracks === 0 ? `規則：開局 ${style.barracksAt} 秒後蓋第一座兵營` : `規則：資源囤積超過 ${FLOAT_LIMIT}，加蓋兵營`,
        });
      this.nextBuildTry = obs.tick + 5 * TICK_RATE;
    }

    // 3. Defense: enemies near home pull every non-capturing unit back.
    const threats = enemies.filter((e) => d(e, home) < 12).sort((a, b) => d(a, home) - d(b, home) || a.id - b.id);
    if (threats.length) {
      const t = threats[0]!;
      const ids = mine
        .filter((u) => u.order?.type !== 'capture')
        .filter((u) => isIdle(u) || (u.order?.type === 'attackMove' && d(u.order, t) > 5) || u.order?.type === 'move')
        .map((u) => u.id);
      if (ids.length) cmds.push({ type: 'attackMove', unitIds: ids, x: t.x, y: t.y, note: `規則：主堡 12 格內出現 ${threats.length} 個敵人，全軍回防` });
      return cmds;
    }

    // 4a. Opportunistic capture: idle units standing near a point we do not own take it.
    for (const p of obs.points) {
      if (p.owner === me && p.progress >= 1) continue;
      if (enemyFortified(p, me)) continue;
      if (mine.some((u) => u.order?.type === 'capture' && u.order.pointId === p.id)) continue;
      if (enemies.some((e) => d(e, p) < 6)) continue;
      const near = mine
        .filter((u) => isIdle(u) && !used.has(u.id) && d(u, p) <= OPPORTUNISTIC_RANGE)
        .sort((a, b) => d(a, p) - d(b, p) || a.id - b.id)
        .slice(0, Math.max(2, style.capturers));
      if (!near.length) continue;
      near.forEach((u) => used.add(u.id));
      cmds.push({ type: 'capture', unitIds: near.map((u) => u.id), pointId: p.id, note: '規則：閒置單位就在未擁有的據點旁，順手佔領' });
    }

    // 4b. Planned capture: nearest points we do not fully own, a few at a time.
    const targets = obs.points
      .filter((p) => (p.owner !== me || p.progress < 1) && !enemyFortified(p, me))
      .sort((a, b) => d(a, home) - d(b, home) || a.id - b.id);
    let active = 0;
    for (const p of targets) {
      if (active >= style.captureTargets) break;
      const assigned = mine.filter((u) => u.order?.type === 'capture' && u.order.pointId === p.id);
      if (assigned.length >= style.capturers) {
        active++;
        continue;
      }
      if (enemies.some((e) => d(e, p) < 6)) continue;
      const free = mine
        .filter((u) => isIdle(u) && !used.has(u.id))
        .sort((a, b) => d(a, p) - d(b, p) || a.id - b.id)
        .slice(0, style.capturers - assigned.length);
      if (!free.length) continue;
      free.forEach((u) => used.add(u.id));
      cmds.push({ type: 'capture', unitIds: free.map((u) => u.id), pointId: p.id, note: `規則：佔領離主堡最近、附近沒有敵人的據點（同時最多 ${style.captureTargets} 個）` });
      active++;
    }

    // 4c. Wounded idle units walk back to our nearest owned point (its zone heals them) and rest there.
    const resting = new Set<number>();
    const ph = obs.content.pointHeal;
    const havens = ph && ph.perSecond > 0 ? obs.points.filter((p) => p.owner === me) : [];
    if (havens.length) {
      const zr = obs.content.zoneRadius;
      const goTo = new Map<number, number[]>();
      for (const u of mine) {
        if (!isIdle(u) || used.has(u.id) || u.hp >= u.maxHp * RETREAT_HP) continue;
        const p = [...havens].sort((a, b) => d(a, u) - d(b, u) || a.id - b.id)[0]!;
        const dp = d(p, u);
        if (dp > RETREAT_MAX_DIST) continue;
        used.add(u.id); // resting or on the way: not part of the army
        resting.add(u.id);
        if (dp > zr - 1.5) goTo.set(p.id, [...(goTo.get(p.id) ?? []), u.id]);
      }
      for (const [id, ids] of goTo) {
        const p = havens.find((x) => x.id === id)!;
        const c = toward(p, home, 2);
        cmds.push({ type: 'move', unitIds: ids, x: c.x, y: c.y, note: `規則：閒置且血量低於 ${RETREAT_HP * 100}% 的單位回己方據點休整（據點範圍內會回血）` });
      }
    }

    // 5. Army: push out when big enough, otherwise gather at a staging point.
    const idle = mine.filter((u) => isIdle(u) && !used.has(u.id));
    if (!idle.length) return cmds;
    const armySize = mine.filter((u) => u.order?.type !== 'capture' && !resting.has(u.id)).length;
    if (armySize >= style.attackAt) {
      const target = this.attackTarget(obs, idle);
      cmds.push({ type: 'attackMove', unitIds: idle.map((u) => u.id), x: target.x, y: target.y, note: `規則：兵力 ${armySize} ≥ ${style.attackAt}，進攻最近的敵方據點，沒有就打主堡` });
    } else {
      const stage = { x: home.x + (mapMid.x - home.x) * 0.25, y: home.y + (mapMid.y - home.y) * 0.25 };
      const far = idle.filter((u) => d(u, stage) > 4).map((u) => u.id);
      if (far.length) cmds.push({ type: 'move', unitIds: far, x: stage.x, y: stage.y, note: `規則：兵力 ${armySize} < ${style.attackAt}，回集結點等待` });
    }
    return cmds;
  }

  private nextUnit(obs: Observation, style: BotStyle, b: ObsBuilding): UnitType {
    const produces = buildingDef(obs, b.type).produces;
    const i = this.mixIndex.get(b.id) ?? 0;
    this.mixIndex.set(b.id, i + 1);
    if (b.type === planIds(obs, style).barracks) {
      // The heaviest it makes; against swarms of cheap units, every other one is a unit whose hits spill over.
      const big = [...produces].sort((x, y) => unitDef(obs, y).pop - unitDef(obs, x).pop || unitDef(obs, y).cost - unitDef(obs, x).cost || (x < y ? -1 : 1))[0]!;
      const spill = produces.find((t) => unitDef(obs, t).splash);
      return spill && facingSwarm(obs) && i % 2 === 0 ? spill : big;
    }
    const mix = style.mix.filter((t) => produces.includes(t));
    return mix[i % mix.length] ?? produces[0]!;
  }

  private waveUntil = -1;
  /**
   * A hatching HQ: eggs cost larvae and hatch side by side. 細水 hatches whatever it can pay
   * for; 憋一波 holds its larvae until the pool is full (or the base is under attack), then
   * hatches the whole wave over the next few seconds.
   */
  private hatch(obs: Observation, style: BotStyle, b: ObsBuilding, money: number, pop: number): { cmds: Command[]; cost: number; pop: number } {
    const out = { cmds: [] as Command[], cost: 0, pop: 0 };
    const pool = obs.larvae;
    if (!pool) return out;
    if (style.wave) {
      const home = center(b);
      const pressed = obs.units.some((u) => u.owner !== obs.playerId && d(u, home) < 12);
      if (pool.have >= pool.max || pressed) this.waveUntil = obs.tick + 8 * TICK_RATE;
      if (obs.tick > this.waveUntil) return out;
    }
    const produces = buildingDef(obs, b.type).produces;
    const mix = style.mix.filter((t) => produces.includes(t));
    let larvae = pool.have;
    for (let n = 0; n < 12 && larvae > 0; n++) {
      const i = this.mixIndex.get(b.id) ?? 0;
      const t = mix[i % Math.max(1, mix.length)] ?? produces[0]!;
      const def = unitDef(obs, t);
      const need = Math.max(1, def.pop);
      if (need > larvae || money - out.cost < def.cost || pop + out.pop + def.pop > obs.pop.cap) break;
      this.mixIndex.set(b.id, i + 1);
      out.cmds.push({ type: 'produce', buildingId: b.id, unitType: t, note: style.wave ? `規則：幼體池滿了，一次孵出整波（${def.name}）` : `規則：有幼體、有資源就孵 ${def.name}` });
      larvae -= need;
      out.cost += def.cost;
      out.pop += def.pop;
    }
    return out;
  }

  /** Enemy-held point nearest the army, else the enemy HQ (seen, remembered, or its public start). */
  private attackTarget(obs: Observation, army: ObsUnit[]): Vec {
    const me = obs.playerId;
    const c = {
      x: army.reduce((a, u) => a + u.x, 0) / army.length,
      y: army.reduce((a, u) => a + u.y, 0) / army.length,
    };
    const enemyPoints = obs.points
      .filter((p) => p.owner !== null && p.owner !== me)
      .filter((p) => !obs.units.some((u) => u.owner === me && d(u, p) <= OPPORTUNISTIC_RANGE))
      .sort((a, b) => d(a, c) - d(b, c) || a.id - b.id);
    if (enemyPoints.length) return enemyPoints[0]!;
    const hq = obs.buildings.find((b) => b.owner !== me && obs.content.buildings[b.type]?.main);
    if (hq) return center(hq);
    const start = obs.map.starts.find((_, i) => i !== me)!;
    return { x: start.x + buildingDef(obs, obs.content.hq).w / 2, y: start.y + buildingDef(obs, obs.content.hq).h / 2 };
  }

  /** First legal barracks spot near the HQ, leaning toward the map center, with a gap around the HQ. */
  private heroOrders(obs: Observation, style: BotStyle, mine: ObsUnit[], enemies: ObsUnit[], home: Vec, used: Set<number>): Command[] {
    const out: Command[] = [];
    if (obs.heroPick) {
      const hero = planIds(obs, style).hero;
      if (hero) out.push({ type: 'pickHero', hero, note: `規則：${style.name}風格固定選${unitDef(obs, hero).name}` });
      return out;
    }
    const h = obs.hero;
    if (!h) return out;
    if (h.talentChoice) {
      const t = h.talentChoice[style.talent]!;
      out.push({ type: 'chooseTalent', option: style.talent, note: `規則：天賦固定選第 ${style.talent + 1} 個（${obs.content.talents[t]?.name ?? t}）` });
    }
    const me = mine.find((u) => u.id === h.unitId);
    if (!me) return out;
    // Badly hurt: walk home and stay out of the army.
    if (me.hp < me.maxHp * HERO_RETREAT_HP) {
      used.add(me.id);
      if (d(me, home) > 6 && me.order?.type !== 'move')
        out.push({ type: 'move', unitIds: [me.id], x: home.x + 3, y: home.y, note: `規則：英雄血量低於 ${HERO_RETREAT_HP * 100}%，回主堡` });
      return out;
    }
    h.skills.forEach((sk, slot) => {
      if (!sk.unlocked || sk.readyIn > 0) return;
      const def = skillDef(obs, sk.id);
      const near = (r: number, of: Vec, who: ObsUnit[]) => who.filter((u) => d(u, of) <= r);
      if (def.kind === 'buff' && (def.p.radius ?? 0) > 0) {
        const allies = near(def.p.radius!, me, mine).length - 1;
        if (allies >= 3 && near(8, me, enemies).length >= 2)
          out.push({ type: 'useSkill', slot, note: `規則：${allies} 名友軍在旁、敵人逼近，施放${def.name}` });
      } else if (def.kind === 'buff') {
        if (near(5, me, enemies).length >= 2 && me.hp < me.maxHp * 0.7)
          out.push({ type: 'useSkill', slot, note: `規則：被圍攻且血量低於 70%，施放${def.name}` });
      } else if (def.kind === 'strike') {
        const r = def.p.radius ?? 0;
        let best: { c: ObsUnit; n: number } | null = null;
        for (const c of enemies) {
          if (d(c, me) > sk.range) continue;
          const n = near(r, c, enemies).length;
          if (near(r + 1, c, mine).length > 0) continue; // would hit our own
          if (!best || n > best.n || (n === best.n && c.id < best.c.id)) best = { c, n };
        }
        if (best && best.n >= 3)
          out.push({ type: 'useSkill', slot, x: best.c.x, y: best.c.y, note: `規則：${best.n} 名敵人聚在一起且附近沒有友軍，施放${def.name}` });
      } else if (def.kind === 'dash') {
        const t = [...enemies].filter((e) => d(e, me) <= sk.range).sort((a, b) => d(a, me) - d(b, me) || a.id - b.id)[0];
        if (t && me.hp > me.maxHp * 0.5)
          out.push({ type: 'useSkill', slot, targetId: t.id, note: `規則：血量足夠，${def.name}最近的敵人` });
      }
    });
    return out;
  }

  private findBuildSpot(obs: Observation, type: BuildingType, hq: ObsBuilding, to: Vec): Vec | null {
    const home = center(hq);
    const spot = findSpot(obs, type, home, obs.content.buildRadius, toward(home, to, 5));
    return spot ? { x: spot.tx, y: spot.ty } : null;
  }

}
