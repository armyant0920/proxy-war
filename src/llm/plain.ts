// What an AI commander did, in words an everyday player reads at a glance.
// The panel shows these; the exact tool call stays in the entry's `raw` for the problem report.

import { DEFAULT_CONTENT } from '../sim/index';

/** Names from the default content (an id it does not know is shown as it is). */
const unitName = (id: string): string => DEFAULT_CONTENT.units[id]?.name ?? id;
const buildingName = (id: string): string => DEFAULT_CONTENT.buildings[id]?.name ?? id;
const STANCES: Record<string, string> = { defensive: '防守', aggressive: '積極', hold: '固守', skirmish: '游擊' };

function who(units: unknown): string {
  if (!Array.isArray(units) || !units.length) return '部隊';
  if (units.some((u) => u === 'all')) return '全軍';
  const groups = units.filter((u) => typeof u === 'string');
  const ids = units.length - groups.length;
  const parts = [...(groups.length ? [`${groups.join('、')} 隊`] : []), ...(ids ? [`${ids} 個單位`] : [])];
  return parts.join('和');
}
const at = (a: Record<string, unknown>) => (typeof a.x === 'number' && typeof a.y === 'number' ? `(${Math.round(a.x)}, ${Math.round(a.y)})` : '');
const pt = (p: unknown) => (typeof p === 'string' && p.trim() ? `${p.trim().toUpperCase()} 點` : '');

/** One tool call as a sentence, e.g. 「全軍攻擊前進到 (40, 30)」. */
export function toolText(name: string, a: Record<string, unknown>): string {
  switch (name) {
    case 'move':
      return `${who(a.units)}移動到 ${at(a)}`;
    case 'attack_move':
      return `${who(a.units)}攻擊前進到 ${at(a)}`;
    case 'attack':
      return `${who(a.units)}攻擊目標 #${a.target_id}`;
    case 'capture':
      return `${who(a.units)}去占領 ${pt(a.point)}`;
    case 'guard':
      return `${who(a.units)}駐守 ${pt(a.point) || at(a)}`;
    case 'stop':
      return `${who(a.units)}原地停下`;
    case 'set_stance':
      return `${who(a.units)}改成${STANCES[String(a.stance)] ?? String(a.stance)}姿態`;
    case 'produce':
      return `生產 ${Number(a.count) > 1 ? `${a.count} 個` : ''}${unitName(String(a.unit_type))}`;
    case 'build':
      return `蓋${buildingName(String(a.type))}${pt(a.point) ? `（${pt(a.point)}）` : at(a) ? `（${at(a)}）` : ''}`;
    case 'pick_hero':
      return `選英雄：${unitName(String(a.hero))}`;
    case 'use_skill':
      return `英雄放技能 ${a.skill}`;
    case 'choose_talent':
      return `英雄選天賦 ${a.option}`;
    case 'set_rally':
      return `設定集結點 ${at(a)}`;
    case 'report':
      return `記下判斷：${String(a.summary ?? '')}`;
    case 'get_situation':
      return '查看戰況';
    case 'get_map':
      return '查看地圖';
    case 'create_detachment':
    case 'update_detachment':
    case 'assign_units':
    case 'disband_detachment':
      return '調整分隊';
    default:
      return name;
  }
}

/** Why an order did not go through, from the tool's answer (e.g. "… → refused: NOT_ENOUGH_RESOURCES"). */
export function refusalText(answer: string, reasonText: (r: string) => string): string {
  const m = /refused: ([A-Z_]+)/.exec(answer);
  // The reasons are written to the player ("你的…"); here they describe the AI's own side.
  if (m) return reasonText(m[1]!).replace(/你的/g, '自己的').replace(/你/g, '它');
  if (/budget/i.test(answer)) return '這段時間的指令次數用完了，稍後會恢復';
  return '遊戲沒有接受這道指令';
}
