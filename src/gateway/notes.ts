import { DEFAULT_CONTENT, pendingTalents as pendingTalentsOf, type Command, type GameState } from '../sim/index';
import type { ControllerRole } from './gateway';

/** One line of a side's decision log. Belongs to that side only. */
export interface NoteEntry {
  tick: number;
  pid: number;
  role: ControllerRole;
  /** Detachment name for sub-agents. */
  detachment: string | null;
  kind: 'order' | 'report';
  text: string;
  /** What the order was (for kind "order"). */
  order?: string;
}

const n = (ids: unknown): number => (Array.isArray(ids) ? ids.length : 0);
const at = (x: number, y: number): string => `(${Math.round(num(x))},${Math.round(num(y))})`;
/** Commands come from the network unchecked (the simulation validates them later): only format real numbers. */
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const fixed = (v: unknown, digits: number): string => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : '?');

/** Short human-readable summary of a command, for the log. */
export function describeCommand(c: Command, state?: GameState, pid?: number): string {
  const C = { content: state?.content ?? DEFAULT_CONTENT };
  switch (c.type) {
    case 'move':
      return `移動 ${n(c.unitIds)} 單位 → ${at(c.x, c.y)}`;
    case 'attackMove':
      return `攻擊移動 ${n(c.unitIds)} 單位 → ${at(c.x, c.y)}`;
    case 'attack':
      return `${n(c.unitIds)} 單位攻擊 #${c.targetId}`;
    case 'steer':
      return `操控 ${n(c.unitIds)} 單位 ${c.dx || c.dy ? `往 (${fixed(c.dx, 2)},${fixed(c.dy, 2)})` : '停下'}`;
    case 'stop':
      return `停止 ${n(c.unitIds)} 單位`;
    case 'capture': {
      const i = state ? state.points.findIndex((p) => p.id === c.pointId) : -1;
      return `${n(c.unitIds)} 單位佔領據點 ${i >= 0 ? String.fromCharCode(65 + i) : `#${c.pointId}`}`;
    }
    case 'guard': {
      if (c.pointId !== undefined) {
        const i = state ? state.points.findIndex((p) => p.id === c.pointId) : -1;
        return `${n(c.unitIds)} 單位駐守據點 ${i >= 0 ? String.fromCharCode(65 + i) : `#${c.pointId}`}`;
      }
      return `${n(c.unitIds)} 單位駐守 ${at(c.x ?? 0, c.y ?? 0)}`;
    }
    case 'produce':
      return `生產 ${C.content.units[c.unitType]?.name ?? c.unitType}`;
    case 'cancelProduce':
      return '取消生產';
    case 'pickHero':
      return `選英雄：${C.content.units[c.hero]?.name ?? c.hero}`;
    case 'interact':
      return `執行任務 #${fixed(c.objectiveId, 0)}`;
    case 'startMission':
      return '開始任務';
    case 'reload':
      return `裝填技能 ${fixed(c.slot, 0)}`;
    case 'roll':
      return '翻滾閃避';
    case 'target':
      return c.targetId === null ? '放開鎖定的目標' : `鎖定目標 #${fixed(c.targetId, 0)}`;
    case 'breakProp':
      return `打掉障礙物 #${fixed(c.propId, 0)}`;
    case 'useSkill': {
      const h = state?.players[pid ?? -1]?.hero;
      const skill = h ? C.content.heroes[h.id]?.skills[c.slot] : undefined;
      const name = skill ? C.content.skills[skill]?.name ?? skill : `技能 ${c.slot + 1}`;
      const at = c.targetId !== undefined ? `，目標 #${c.targetId}` : c.x !== undefined ? `，落點 (${fixed(c.x, 1)}, ${fixed(c.y ?? 0, 1)})` : '';
      return `施放${name}${at}`;
    }
    case 'chooseTalent': {
      const h = state?.players[pid ?? -1]?.hero;
      const opts = h && state ? pendingTalentsOf(state, h) : null;
      const t = opts?.[c.option];
      return `選天賦：${t ? C.content.talents[t]?.name ?? t : `選項 ${c.option + 1}`}`;
    }
    case 'build':
      return `建造 ${C.content.buildings[c.buildingType]?.name ?? c.buildingType} ${at(c.tx, c.ty)}`;
    case 'setRally':
      return `集結點 → ${at(c.x, c.y)}`;
    case 'setStance':
      return `${n(c.unitIds)} 單位姿態 → ${c.stance}`;
    case 'createDetachment':
      return `建立分隊「${c.name}」${n(c.unitIds)} 單位、預算 ${c.share}%`;
    case 'updateDetachment':
      return `調整分隊 #${c.detachmentId}${c.share !== undefined ? ` 預算 ${c.share}%` : ''}`;
    case 'assignUnits':
      return `指派 ${n(c.unitIds)} 單位 → ${c.detachmentId === null ? '主代理' : `分隊 #${c.detachmentId}`}`;
    case 'disbandDetachment':
      return `解散分隊 #${c.detachmentId}`;
  }
}
