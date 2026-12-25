// Factions on screen (v0.60): which buildings a side may place (and their keys), how many units
// a production building can take now (a queue, or larvae), the larva count in the top bar, and
// the faction rows of 「開始遊戲」. All of it read from the observation's content: no ids here.
import type { Content } from '../content/types';
import { TICK_RATE, buildingDef, unitDef, type BuildingType, type ObsBuilding, type Observation, type UnitType } from '../sim/index';
import { esc } from './html';

/**
 * What a unit is good for, in a line of plain words, read off its numbers (so it holds for any
 * content pack): how it fights, what it is good and bad against, how it moves.
 */
export function unitBlurb(obs: Observation, t: UnitType): string {
  const d = unitDef(obs, t);
  const parts: string[] = [d.range < 1 ? '近戰' : `遠程（射程 ${d.range} 格）`];
  if (d.splash) parts.push('打中時旁邊的敵人也受傷，適合對付成群的小兵');
  if ((d.vsBuildings ?? 1) > 1) parts.push('拆建築特別快');
  else if ((d.vsBuildings ?? 1) < 1) parts.push('拆建築很慢');
  if ((d.fromTowers ?? 1) < 1) parts.push('不太怕防禦塔');
  if (d.hp >= 250) parts.push('很耐打');
  if (d.speed >= 3.3) parts.push('跑得快');
  else if (d.speed <= 2) parts.push('走得慢');
  return parts.join('、');
}

/** Keys for a production building's units, in `produces` order. */
export const PRODUCE_KEYS = ['Q', 'W', 'Z', 'X'];

export interface BuildChoice { type: BuildingType; key: string; tip: string }

/** What this side may build, in its faction's order: the first collector on C, the first that shoots on T, the first that produces on B. */
export function buildMenu(obs: Observation): BuildChoice[] {
  const f = obs.content.factions[obs.faction];
  const taken = new Set<string>();
  const key = (k: string) => (taken.has(k) ? '' : (taken.add(k), k));
  // Collectors first, then what shoots, then what produces (whatever order the content lists them in).
  const role = (t: BuildingType) => { const d = buildingDef(obs, t); return d.collector ? 0 : d.attack ? 1 : d.produces.length ? 2 : 3; };
  const list = [...(f?.buildings ?? [])].sort((a, b) => role(a) - role(b));
  return list.map((type) => {
    const d = buildingDef(obs, type);
    if (d.collector) {
      const extra = d.heal ? `；${d.heal.radius} 格內的己方單位每秒回 ${d.heal.perSecond} 生命` : '';
      return { type, key: key('C'), tip: `據點唯一的收入來源（每秒 +${d.income ?? obs.content.economy.pointIncomePerSec}），每個據點一座，只能蓋在己方據點範圍內${extra}` };
    }
    if (d.attack) return { type, key: key('T'), tip: '自動攻擊射程內的敵人' };
    if (d.produces.length) return { type, key: key('B'), tip: `生產${d.produces.map((t) => unitDef(obs, t).name).join('、')}` };
    return { type, key: '', tip: '' };
  });
}

/** The building a build key (b, c, t) stands for on this side (null: its faction has none). */
export function buildForKey(obs: Observation, key: string): BuildingType | null {
  return buildMenu(obs).find((c) => c.key === key.toUpperCase())?.type ?? null;
}

/** How many more of a unit this building can take right now (queue room or larvae, money, population). */
export function roomFor(obs: Observation, b: ObsBuilding | undefined, t: UnitType): number {
  const def = unitDef(obs, t);
  const hatches = !!b && !!buildingDef(obs, b.type).hatch;
  const room = hatches ? Math.floor((obs.larvae?.have ?? 0) / Math.max(1, def.pop)) : obs.content.economy.maxQueue - (b?.queue?.length ?? 0);
  const money = Math.floor(obs.resources / Math.max(1, def.cost));
  const pop = Math.floor((obs.pop.cap - obs.pop.used - obs.pop.queued) / Math.max(1, def.pop));
  return Math.max(0, Math.min(room, money, pop));
}

/** The hatching bar of a unit type in a hatching building: the egg of that type nearest to done (null: none). */
export function eggProgress(b: ObsBuilding, t: UnitType): number | null {
  const ps = (b.queue ?? []).map((q, i) => (q === t ? (b.eggs?.[i] ?? 0) : -1)).filter((p) => p >= 0);
  return ps.length ? Math.max(...ps) : null;
}

/** Top bar: the larva pool of a side that hatches ('' otherwise). */
export function larvaeStat(obs: Observation): string {
  const l = obs.larvae;
  if (!l) return '';
  const tip = `生產單位要用幼體（每個單位用掉和人口一樣多的幼體），所有的卵同時孵化。現在每 ${Math.round(l.secondsEach * 10) / 10} 秒長出一隻；有收入的據點越多，長得越快、上限越高`;
  return `<span class="stat" title="${esc(tip)}">幼體 <b>${l.have}</b>/${l.max}</span>`;
}

/** The one-line "how the economy works" under the map, with this side's own building names (and larvae, if it hatches). */
export function economyHint(obs: Observation, touch: boolean): string {
  const menu = buildMenu(obs);
  const name = (c: BuildChoice | undefined) => (c ? `${buildingDef(obs, c.type).name}${touch || !c.key ? '' : `（${c.key}）`}` : '');
  const col = menu.find((c) => buildingDef(obs, c.type).collector);
  const def = menu.find((c) => buildingDef(obs, c.type).attack);
  const first = col ? `佔領據點後在範圍內蓋${name(col)}才有收入${def ? `，再用${name(def)}保護它` : ''}；` : '';
  return `${first}${obs.larvae ? '生產單位要用幼體，所有的卵同時孵化，據點越多幼體長得越快；' : ''}`;
}

/** 「開始遊戲」: your faction and the opponent's (nothing with a single faction). */
export function factionRowsHtml(content: Content, mine: string, theirs: string): string {
  if (content.factionIds.length < 2) return '';
  const opts = (cur: string) => content.factionIds.map((id) => `<option value="${esc(id)}" ${id === cur ? 'selected' : ''}>${esc(content.factions[id]!.name)}</option>`).join('');
  return `<tr><td>你的陣營</td><td><select id="skFaction">${opts(mine)}</select></td></tr>
      <tr><td>對手陣營</td><td><select id="skEnemyFaction">${opts(theirs)}</select>
        <div class="dim" style="max-width:34em">人類：主堡和兵營一個一個生產，防禦塔守據點。蟲族：沒有兵營，單位用「幼體」成批孵化、一波一波來；據點蓋生物質節點和刺塔；主巢收入少，要多佔據點。</div></td></tr>`;
}

/** Each seat's faction for a match: the player's seat gets `mine`, the others `theirs` (ids the content lacks fall back to its first). */
export function seatFactions(content: Content, seats: number, side: number, mine: string, theirs: string): string[] {
  const ok = (id: string) => (Object.hasOwn(content.factions, id) ? id : content.factionIds[0]!);
  return Array.from({ length: seats }, (_, i) => ok(i === side ? mine : theirs));
}

/** Seconds a unit takes to make, for the buttons. */
export const buildSeconds = (obs: Observation, t: UnitType): number => unitDef(obs, t).buildTime / TICK_RATE;
