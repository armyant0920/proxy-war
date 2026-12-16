import {
  BUILDINGS,
  BUILD_RADIUS,
  TICK_RATE,
  UNEXPLORED,
  UNITS,
  type Command,
  type ObsBuilding,
  type Observation,
  type ObsUnit,
  type OutpostType,
  type UnitType,
  type Vec,
} from '../sim/index';
import { REPORT_EVERY_SECONDS, type Controller } from './controller';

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
  /** What it builds on the points it takes. */
  outpost: OutpostType;
}

export const STYLES: Record<string, BotStyle> = {
  balanced: {
    name: '穩健',
    attackAt: 8,
    capturers: 2,
    captureTargets: 2,
    mix: ['rifleman', 'rifleman', 'assault'],
    barracksAt: 45,
    outpost: 'tower',
  },
  rush: {
    name: '速攻',
    attackAt: 5,
    capturers: 1,
    captureTargets: 1,
    mix: ['assault', 'rifleman'],
    barracksAt: Infinity,
    outpost: 'medic',
  },
};

const MAX_BARRACKS = 3;
const FLOAT_LIMIT = 500;
/** Idle units this close to a point we do not own will take it, on top of planned captures. */
const OPPORTUNISTIC_RANGE = 4;
/** Idle units below this share of hp walk to a medic station of ours, if there is one. */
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
    const plan = army >= this.style.attackAt ? '兵力足夠，進攻中' : `集結中（${army}/${this.style.attackAt}）`;
    return `（腳本，固定規則）兵力 ${mine.length}、有收入的據點 ${points}/${obs.points.length}、資源 ${Math.floor(obs.resources)}、視野內敵軍 ${seen}。${plan}。`;
  }

  constructor(readonly style: BotStyle = STYLES.balanced!) {
    this.name = `腳本 bot（${style.name}）`;
  }

  decide(obs: Observation): Command[] {
    const me = obs.playerId;
    const cmds: Command[] = [];
    const mine = obs.units.filter((u) => u.owner === me);
    const enemies = obs.units.filter((u) => u.owner !== me);
    const myBuildings = obs.buildings.filter((b) => b.owner === me && b.visible);
    const hq = myBuildings.find((b) => b.type === 'hq');
    if (!hq || obs.over) return cmds;
    const home = center(hq);
    const mapMid = { x: obs.map.width / 2, y: obs.map.height / 2 };
    const used = new Set<number>();

    // 0. Outposts first: a captured point pays nothing until one stands on it.
    let resources = obs.resources;
    const outpost = BUILDINGS[this.style.outpost];
    let saveForOutpost = 0;
    for (const p of obs.points) {
      if (p.owner !== me || p.progress < 1 || p.fortified) continue;
      if (resources < outpost.cost) {
        saveForOutpost = outpost.cost; // hold production until it can be paid for
        break;
      }
      cmds.push({ type: 'fortify', pointId: p.id, outpostType: this.style.outpost, note: `規則：據點佔下後立刻蓋${outpost.name}，蓋好才有收入` });
      resources -= outpost.cost;
    }

    // 1. Production.
    let pop = obs.pop.used + obs.pop.queued;
    const barracks = obs.buildings.filter((b) => b.owner === me && b.type === 'barracks').length;
    // First barracks on the style's schedule; more whenever money piles up faster than one HQ can spend it.
    const wantBarracks =
      barracks < MAX_BARRACKS &&
      ((barracks === 0 && obs.tick >= this.style.barracksAt * TICK_RATE) ||
        (obs.resources >= FLOAT_LIMIT && obs.pop.used + obs.pop.queued < obs.pop.cap - 4));
    const saveForBarracks = (wantBarracks ? BUILDINGS.barracks.cost : 0) + saveForOutpost;
    for (const b of myBuildings) {
      if (!b.complete || !BUILDINGS[b.type].produces.length || (b.queue?.length ?? 0) >= 2) continue;
      const t = this.nextUnit(b);
      const def = UNITS[t];
      if (resources - saveForBarracks < def.cost || pop + def.pop > obs.pop.cap) continue;
      cmds.push({ type: 'produce', buildingId: b.id, unitType: t, note: `規則：生產佇列少於 2，依配比補 ${UNITS[t].name}` });
      resources -= def.cost;
      pop += def.pop;
    }

    // 2. Barracks.
    if (wantBarracks && resources >= BUILDINGS.barracks.cost && obs.tick >= this.nextBuildTry) {
      const spot = this.findBuildSpot(obs, hq, mapMid);
      if (spot)
        cmds.push({
          type: 'build', buildingType: 'barracks', tx: spot.x, ty: spot.y,
          note: barracks === 0 ? `規則：開局 ${this.style.barracksAt} 秒後蓋第一座兵營` : `規則：資源囤積超過 ${FLOAT_LIMIT}，加蓋兵營`,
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
        .slice(0, Math.max(2, this.style.capturers));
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
      if (active >= this.style.captureTargets) break;
      const assigned = mine.filter((u) => u.order?.type === 'capture' && u.order.pointId === p.id);
      if (assigned.length >= this.style.capturers) {
        active++;
        continue;
      }
      if (enemies.some((e) => d(e, p) < 6)) continue;
      const free = mine
        .filter((u) => isIdle(u) && !used.has(u.id))
        .sort((a, b) => d(a, p) - d(b, p) || a.id - b.id)
        .slice(0, this.style.capturers - assigned.length);
      if (!free.length) continue;
      free.forEach((u) => used.add(u.id));
      cmds.push({ type: 'capture', unitIds: free.map((u) => u.id), pointId: p.id, note: `規則：佔領離主堡最近、附近沒有敵人的據點（同時最多 ${this.style.captureTargets} 個）` });
      active++;
    }

    // 4c. Wounded idle units walk back to our nearest medic station and stay there until healed.
    const medics = myBuildings.filter((b) => b.type === 'medic' && b.complete);
    const resting = new Set<number>();
    if (medics.length) {
      const goTo = new Map<number, number[]>();
      for (const u of mine) {
        if (!isIdle(u) || used.has(u.id) || u.hp >= u.maxHp * RETREAT_HP) continue;
        const m = [...medics].sort((a, b) => d(center(a), u) - d(center(b), u) || a.id - b.id)[0]!;
        const dm = d(center(m), u);
        if (dm > RETREAT_MAX_DIST) continue;
        used.add(u.id); // resting or on the way: not part of the army
        resting.add(u.id);
        if (dm > 3) goTo.set(m.id, [...(goTo.get(m.id) ?? []), u.id]);
      }
      for (const [id, ids] of goTo) {
        const m = medics.find((b) => b.id === id)!;
        const c = center(m);
        cmds.push({ type: 'move', unitIds: ids, x: c.x + 2, y: c.y, note: `規則：閒置且血量低於 ${RETREAT_HP * 100}% 的單位回醫療站休整` });
      }
    }

    // 5. Army: push out when big enough, otherwise gather at a staging point.
    const idle = mine.filter((u) => isIdle(u) && !used.has(u.id));
    if (!idle.length) return cmds;
    const armySize = mine.filter((u) => u.order?.type !== 'capture' && !resting.has(u.id)).length;
    if (armySize >= this.style.attackAt) {
      const target = this.attackTarget(obs, idle);
      cmds.push({ type: 'attackMove', unitIds: idle.map((u) => u.id), x: target.x, y: target.y, note: `規則：兵力 ${armySize} ≥ ${this.style.attackAt}，進攻最近的敵方據點，沒有就打主堡` });
    } else {
      const stage = { x: home.x + (mapMid.x - home.x) * 0.25, y: home.y + (mapMid.y - home.y) * 0.25 };
      const far = idle.filter((u) => d(u, stage) > 4).map((u) => u.id);
      if (far.length) cmds.push({ type: 'move', unitIds: far, x: stage.x, y: stage.y, note: `規則：兵力 ${armySize} < ${this.style.attackAt}，回集結點等待` });
    }
    return cmds;
  }

  private nextUnit(b: ObsBuilding): UnitType {
    const produces = BUILDINGS[b.type].produces;
    if (b.type === 'barracks') return produces.includes('heavy') ? 'heavy' : produces[0]!;
    const mix = this.style.mix.filter((t) => produces.includes(t));
    const i = this.mixIndex.get(b.id) ?? 0;
    this.mixIndex.set(b.id, i + 1);
    return mix[i % mix.length] ?? produces[0]!;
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
    const hq = obs.buildings.find((b) => b.owner !== me && b.type === 'hq');
    if (hq) return center(hq);
    const start = obs.map.starts.find((_, i) => i !== me)!;
    return { x: start.x + BUILDINGS.hq.w / 2, y: start.y + BUILDINGS.hq.h / 2 };
  }

  /** First legal barracks spot near the HQ, leaning toward the map center, with a gap around the HQ. */
  private findBuildSpot(obs: Observation, hq: ObsBuilding, toward: Vec): Vec | null {
    const def = BUILDINGS.barracks;
    const home = center(hq);
    const len = d(home, toward) || 1;
    const aim = { x: home.x + ((toward.x - home.x) / len) * 5, y: home.y + ((toward.y - home.y) / len) * 5 };
    const { width, height, terrain } = obs.map;
    const candidates: { x: number; y: number; score: number }[] = [];
    for (let ty = Math.floor(home.y - BUILD_RADIUS); ty <= home.y + BUILD_RADIUS; ty++)
      for (let tx = Math.floor(home.x - BUILD_RADIUS); tx <= home.x + BUILD_RADIUS; tx++) {
        if (tx < 0 || ty < 0 || tx + def.w > width || ty + def.h > height) continue;
        const c = { x: tx + def.w / 2, y: ty + def.h / 2 };
        if (d(c, home) > BUILD_RADIUS) continue;
        let ok = true;
        for (let y = ty; y < ty + def.h && ok; y++)
          for (let x = tx; x < tx + def.w && ok; x++) {
            const i = y * width + x;
            if (terrain[i] !== 0 || obs.vision[i] === UNEXPLORED) ok = false;
          }
        if (!ok) continue;
        // Keep one free tile around every building so units can get out.
        if (obs.buildings.some((b) => tx < b.tx + b.w + 1 && tx + def.w > b.tx - 1 && ty < b.ty + b.h + 1 && ty + def.h > b.ty - 1)) continue;
        candidates.push({ x: tx, y: ty, score: d(c, aim) });
      }
    candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
    return candidates[0] ?? null;
  }
}
