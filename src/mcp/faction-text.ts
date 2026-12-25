/**
 * What a commander needs to know about factions (v0.60), as English text: which side plays
 * what, the larva pool, how the two economies compare, whether production keeps up with
 * income, and what enemy unit types are good and bad at. Everything is worked out from the
 * content; no ids or numbers are written here.
 */
import { TICK_RATE, type Content, type Observation, type UnitType } from '../sim/index';

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** Units a faction can make (its HQ's and its buildings'), in content order. */
function unitsOf(C: Content, faction: string): UnitType[] {
  const f = C.factions[faction];
  if (!f) return [];
  const made = new Set<UnitType>();
  for (const b of [f.hq, ...f.buildings]) for (const t of C.buildings[b]?.produces ?? []) made.add(t);
  return Object.keys(C.units).filter((t) => made.has(t));
}

/** What a unit type is good and bad at, read off its numbers (e.g. "melee, weak vs buildings"). */
export function unitTraits(C: Content, t: UnitType): string {
  const d = C.units[t];
  if (!d) return '';
  const out: string[] = [d.range < 1 ? 'melee' : `ranged ${d.range}`];
  if (d.splash) out.push('hits spill onto units nearby');
  if ((d.vsBuildings ?? 1) < 1) out.push('weak vs buildings');
  if ((d.vsBuildings ?? 1) > 1) out.push('breaks buildings');
  if ((d.fromTowers ?? 1) < 1) out.push('shrugs off towers');
  if (d.speed >= 3.4) out.push('fast');
  if (d.pop >= 2) out.push('heavy');
  return out.join(', ');
}

/** What a side with `paying` paying points earns per second, from its faction's HQ and collector. */
function incomeOf(C: Content, faction: string, paying: number): number {
  const f = C.factions[faction];
  if (!f) return 0;
  const col = f.buildings.map((b) => C.buildings[b]!).find((d) => d.collector);
  return (C.buildings[f.hq]?.income ?? C.economy.baseIncomePerSec) + paying * (col?.income ?? C.economy.pointIncomePerSec);
}

/** Resources per second this side's finished production can turn into units (queues: one at a time each; a hatching HQ: as larvae come). */
function spendRate(obs: Observation): number {
  const C = obs.content;
  const avg = (ts: UnitType[], f: (t: UnitType) => number) => (ts.length ? ts.reduce((a, t) => a + f(t), 0) / ts.length : 0);
  let sum = 0;
  for (const b of obs.buildings) {
    if (b.owner !== obs.playerId || !b.complete) continue;
    const d = C.buildings[b.type];
    if (!d?.produces.length) continue;
    if (d.hatch && obs.larvae) sum += avg(d.produces, (t) => C.units[t]!.cost / Math.max(1, C.units[t]!.pop)) / Math.max(0.05, obs.larvae.secondsEach);
    else sum += avg(d.produces, (t) => C.units[t]!.cost / Math.max(1 / TICK_RATE, C.units[t]!.buildTime / TICK_RATE));
  }
  return sum;
}

/** Lines for the situation report (after its first line). Empty with one faction and no larvae. */
export function factionLines(obs: Observation): string[] {
  const C = obs.content;
  const me = obs.playerId;
  const out: string[] = [];
  const foes = obs.factions.map((f, pid) => ({ f, pid })).filter((x) => x.pid !== me && !obs.allies.includes(x.pid));
  if (C.factionIds.length > 1) out.push(`faction: you are ${obs.faction}, enemy is ${[...new Set(foes.map((x) => x.f))].join('/') || '?'} (get_rules: FACTIONS)`);
  if (obs.larvae) {
    const l = obs.larvae;
    out.push(`larvae ${l.have}/${l.max} (+1 per ${r1(l.secondsEach)}s; more paying points = faster and a bigger pool): each unit needs larvae (its pop), eggs hatch together${l.have >= l.max ? ' — POOL FULL: larvae are being wasted, hatch a wave' : ''}`);
  }
  const mine = obs.points.filter((p) => p.owner === me && p.paying).length;
  const econ = foes.map((x) => {
    const n = obs.points.filter((p) => p.owner === x.pid && p.paying).length;
    return `enemy holds ${n} paying point${n === 1 ? '' : 's'} (about +${r1(incomeOf(C, x.f, n))}/s)`;
  });
  if (econ.length) out.push(`economy: you +${r1(obs.incomePerSec)}/s (${mine} paying point${mine === 1 ? '' : 's'}) | ${econ.join(' | ')}`);
  const can = spendRate(obs);
  if (can > 0 && can < obs.incomePerSec * 0.9)
    out.push(`production can spend about ${r1(can)}/s of +${r1(obs.incomePerSec)}/s${obs.resources > 300 ? ': you are banking' : ''} — ${obs.larvae ? 'take and hold more points for larvae' : 'add a production building'}`);
  return out;
}

/** One line on the enemy unit types in sight (what each is good and bad at). Empty when none. */
export function enemyNotes(obs: Observation): string[] {
  const types = [...new Set(obs.units.filter((u) => u.owner !== obs.playerId && !obs.allies.includes(u.owner)).map((u) => u.type))].sort();
  const notes = types.filter((t) => !obs.content.units[t]?.hero).map((t) => `${t} (${unitTraits(obs.content, t)})`);
  return notes.length ? [`  enemy types here: ${notes.join('; ')}`] : [];
}

/** The FACTIONS part of the rules (empty with a single faction). */
export function factionRules(C: Content): string {
  if (C.factionIds.length < 2) return '';
  const lines = C.factionIds.map((id) => {
    const f = C.factions[id]!;
    const hq = C.buildings[f.hq]!;
    const col = f.buildings.find((b) => C.buildings[b]!.collector);
    const pay = `${f.hq} pays ${hq.income ?? C.economy.baseIncomePerSec}/s${col ? `, each ${col} ${C.buildings[col]!.income ?? C.economy.pointIncomePerSec}/s` : ''}`;
    const hatch = hq.hatch
      ? ` LARVAE: units cost larvae (their pop) from one pool and all eggs hatch at once; the pool gets +1 every ${hq.hatch.every / TICK_RATE}s from the ${f.hq} and from each paying point, and holds ${hq.hatch.max} + ${hq.hatch.perPoint ?? 0} per paying point.`
      : '';
    return `  ${id}: ${f.text ?? f.name}. hq ${f.hq}; builds ${f.buildings.join(', ') || 'nothing else'}; units ${unitsOf(C, id).join(', ')}; heroes ${f.heroes.join(', ')}. ${pay}.${hatch}`;
  });
  return `FACTIONS: each side plays one (the situation report says which); you can only build your own faction's buildings and pick its heroes.\n${lines.join('\n')}\n`;
}
