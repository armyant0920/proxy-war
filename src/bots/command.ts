import { buildingDef, type Command, type Observation, type ObsUnit, type Vec } from '../sim/index';
import type { AgentObservation } from '../gateway/gateway';
import { REPORT_EVERY_SECONDS, type Controller } from './controller';
import { ScriptedBot, STYLES } from './scripted';

const d2 = (a: Vec, b: Vec): number => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);

/**
 * A scripted lead agent: runs the economy itself and, after the opening,
 * splits its army into two detachments ("north", "south") with a share of
 * the side's order budget each, then keeps feeding them new units.
 * Reference implementation of the lead role (no randomness).
 */
export class LeadBot implements Controller {
  readonly name = '腳本主代理';
  private economy = new ScriptedBot({ ...STYLES.balanced!, attackAt: Infinity });
  private lastReport = -Infinity;

  report(obs: Observation): string | null {
    if (obs.tick - this.lastReport < REPORT_EVERY_SECONDS * 20) return null;
    this.lastReport = obs.tick;
    const ds = obs.detachments.map((d) => `${d.name} ${d.unitIds.length} 單位（${d.share}%）`).join('、');
    const free = obs.units.filter((u) => u.owner === obs.playerId && (u.detachment ?? null) === null).length;
    return `（腳本主代理）${ds ? `分隊：${ds}；` : '尚未分隊；'}主代理直轄 ${free} 單位、資源 ${Math.floor(obs.resources)}。只負責生產與補兵。`;
  }
  constructor(
    readonly splitAt = 30, // game seconds
    readonly shares: [number, number] = [35, 35],
  ) {}

  decide(obs: Observation): Command[] {
    const me = obs.playerId;
    const free = obs.units.filter((u) => u.owner === me && (u.detachment ?? null) === null);
    const cmds: Command[] = [];
    const ds = obs.detachments;
    if (ds.length === 0 && obs.tick >= this.splitAt * 20 && free.length >= 2) {
      const byY = [...free].sort((a, b) => a.y - b.y || a.id - b.id);
      const half = Math.ceil(byY.length / 2);
      const why = `規則：開局 ${this.splitAt} 秒後依位置把部隊分成南北兩隊，各給 ${this.shares[0]}% 預算，自己留 ${100 - this.shares[0] - this.shares[1]}% 管生產`;
      cmds.push(
        { type: 'createDetachment', name: 'north', unitIds: byY.slice(0, half).map((u) => u.id), share: this.shares[0], mission: 'Take and hold the capture points in the north half of the map, then push toward the enemy base.', note: why },
        { type: 'createDetachment', name: 'south', unitIds: byY.slice(half).map((u) => u.id), share: this.shares[1], mission: 'Take and hold the capture points in the south half of the map, then push toward the enemy base.', note: why },
      );
      return cmds;
    }
    if (ds.length >= 2) {
      // After the split the lead only feeds the detachments and runs the economy;
      // it never commands detached units itself.
      if (free.length) {
        // New units go to the smaller detachment.
        const target = [...ds].sort((a, b) => a.unitIds.length - b.unitIds.length || a.id - b.id)[0]!;
        cmds.push({ type: 'assignUnits', unitIds: free.map((u) => u.id), detachmentId: target.id, note: `規則：新兵補給人數較少的分隊「${target.name}」` });
      }
      const econ = this.economy.decide({ ...obs, units: obs.units.filter((u) => u.owner !== me) });
      cmds.push(...econ.filter((c) => c.type === 'produce' || c.type === 'build' || c.type === 'pickHero' || c.type === 'chooseTalent' || c.type === 'useSkill'));
      return cmds;
    }
    return this.economy.decide(obs);
  }
}

/**
 * A scripted sub-agent for one detachment. Reads its detachment's name to
 * pick a half of the map ("north"/"south"), captures points there, then
 * attacks. It can only command its own units.
 */
export class DetachmentBot implements Controller {
  readonly name: string;
  private lastReport = -Infinity;

  report(obs: Observation): string | null {
    if (obs.tick - this.lastReport < REPORT_EVERY_SECONDS * 20) return null;
    this.lastReport = obs.tick;
    const det = (obs as AgentObservation).you?.detachment ?? null;
    const mine = obs.units.filter((u) => u.owner === obs.playerId && u.detachment === det);
    const busy = mine.filter((u) => u.order?.type !== 'idle' || u.targetId).length;
    return `（腳本子代理・${this.region}）${mine.length} 單位，${busy} 個執行中。照固定順序：先佔本區據點，再進攻。`;
  }

  constructor(readonly region: 'north' | 'south') {
    this.name = `腳本子代理（${region}）`;
  }

  decide(obs: Observation): Command[] {
    const o = obs as AgentObservation;
    const myDet = o.you?.detachment ?? null;
    if (myDet === null) return [];
    const me = obs.playerId;
    const mine = obs.units.filter((u) => u.owner === me && u.detachment === myDet);
    const idle = mine.filter((u) => u.order?.type === 'idle' && !u.targetId);
    if (!idle.length) return [];
    const midY = obs.map.height / 2;
    const inRegion = (p: Vec) => (this.region === 'north' ? p.y < midY : p.y >= midY);
    const c = centroid(idle);
    const enemies = obs.units.filter((u) => u.owner !== me);
    const todo = obs.points
      .filter((p) => inRegion(p) && !(p.owner === me && p.progress >= 1))
      .filter((p) => !(p.fortified && p.owner !== me)) // enemy outposts are attacked, not captured
      .filter((p) => !enemies.some((e) => d2(e, p) < 36))
      .sort((a, b) => d2(a, c) - d2(b, c) || a.id - b.id);
    if (todo.length)
      return [{ type: 'capture', unitIds: idle.map((u) => u.id), pointId: todo[0]!.id, note: `規則：佔領${this.region === 'north' ? '北' : '南'}半邊最近、附近沒有敵人的據點` }];
    if (idle.length < 3 && mine.length < 4) return [];
    const target =
      obs.points.filter((p) => p.owner !== null && p.owner !== me).sort((a, b) => d2(a, c) - d2(b, c) || a.id - b.id)[0] ??
      enemyHq(obs);
    return [{ type: 'attackMove', unitIds: idle.map((u) => u.id), x: target.x, y: target.y, note: '規則：負責區域的據點都拿下了，進攻最近的敵方據點或主堡' }];
  }
}

function centroid(us: ObsUnit[]): Vec {
  return { x: us.reduce((a, u) => a + u.x, 0) / us.length, y: us.reduce((a, u) => a + u.y, 0) / us.length };
}

function enemyHq(obs: Observation): Vec {
  const hq = obs.buildings.find((b) => b.owner !== obs.playerId && !!obs.content.buildings[b.type]?.main);
  if (hq) return { x: hq.tx + hq.w / 2, y: hq.ty + hq.h / 2 };
  const s = obs.map.starts.find((_, i) => i !== obs.playerId)!;
  return { x: s.x + buildingDef(obs, obs.content.hq).w / 2, y: s.y + buildingDef(obs, obs.content.hq).h / 2 };
}
