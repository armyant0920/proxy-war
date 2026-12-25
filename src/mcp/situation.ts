/**
 * Turns an Observation into a compact text briefing for a language-model
 * commander, and the difference between two observations into events.
 * Pure functions: no I/O. Agent-facing text is English (fewer tokens, and
 * small local models follow it more reliably).
 */
import {
  BUDGETS,
  TACTICS,
  TICK_RATE,
  type Observation,
  type ObsBuilding,
  type ObsUnit,
  type UnitType,
  DEFAULT_CONTENT,
  buildingDef,
  type Content,
} from '../sim/index';
import type { ObsPending } from '../sim/observe';
import type { BudgetStatus, ControllerRole } from '../gateway/gateway';
import { enemyNotes, factionLines, factionRules, unitTraits } from './faction-text';

export const pointLabel = (i: number): string => String.fromCharCode(65 + i);
const r1 = (v: number): number => Math.round(v * 10) / 10;
const xy = (x: number, y: number): string => `(${r1(x)},${r1(y)})`;
export const fmtTime = (tick: number): string => {
  const s = Math.floor(tick / TICK_RATE);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export interface Group {
  label: string;
  ids: number[];
  x: number;
  y: number;
}

/** Greedy proximity clustering, deterministic (id order). */
export function cluster(units: ObsUnit[], radius = 4): { units: ObsUnit[]; x: number; y: number }[] {
  const out: { units: ObsUnit[]; x: number; y: number }[] = [];
  for (const u of [...units].sort((a, b) => a.id - b.id)) {
    const c = out.find((g) => Math.hypot(g.x - u.x, g.y - u.y) <= radius);
    if (c) {
      c.units.push(u);
      c.x = c.units.reduce((a, v) => a + v.x, 0) / c.units.length;
      c.y = c.units.reduce((a, v) => a + v.y, 0) / c.units.length;
    } else out.push({ units: [u], x: u.x, y: u.y });
  }
  return out;
}

/** What is on a unit right now: statuses (stun, slow…) and skill effects, by id. */
function effectsOn(u: ObsUnit): string[] {
  return (u.buffs ?? []).map((b) => (b.startsWith('status:') ? b.slice('status:'.length) : b));
}

function effectSummary(units: ObsUnit[]): string {
  const m = new Map<string, number>();
  for (const u of units) for (const e of effectsOn(u)) m.set(e, (m.get(e) ?? 0) + 1);
  return m.size ? ` | affected by ${[...m].map(([e, n]) => `${e}×${n}`).join(' ')}` : '';
}

const shapeText = (sh: ObsPending['shape']): string =>
  sh ? ` (${sh.shape} radius ${r1(sh.radius)}${sh.angle ? `, ${r1(sh.angle)}°` : ''}${sh.width ? `, width ${r1(sh.width)}` : ''})` : '';

/** A skill effect about to happen: a wind-up, a thrown charge, a delayed blast. */
function pendingText(p: ObsPending, me: number): string {
  const who = p.owner === me ? 'our' : 'ENEMY';
  const t = r1(p.inTicks / TICK_RATE);
  if (p.kind === 'cast') return `${who} ${p.skill} being wound up at ${xy(p.x, p.y)} aiming (${r1(p.dx)},${r1(p.dy)}), fires in ${t}s`;
  if (p.kind === 'lob') return `${who} ${p.skill} thrown, lands at ${xy(p.x, p.y)} in ${t}s${shapeText(p.shape)}`;
  return `${who} ${p.skill} goes off at ${xy(p.x, p.y)} in ${t}s${shapeText(p.shape)}`;
}

/** Obstacles listed in the briefing (the map shows them all). */
const PROPS_LISTED = 15;

function counts(units: ObsUnit[]): string {
  const m = new Map<UnitType, number>();
  for (const u of units) m.set(u.type, (m.get(u.type) ?? 0) + 1);
  return [...m].map(([t, n]) => `${t}×${n}`).join(' ');
}

function stanceSummary(units: ObsUnit[]): string {
  const s = new Set(units.map((u) => u.stance ?? 'defensive'));
  if (s.size === 1 && s.has('defensive')) return '';
  return ` | stance ${[...s].join('/')}`;
}

function orderSummary(units: ObsUnit[], obs: Observation): string {
  const m = new Map<string, number>();
  for (const u of units) {
    const o = u.order;
    let k: string;
    if (u.targetId) k = 'fighting';
    else if (!o || o.type === 'idle') k = 'idle';
    else if (o.type === 'capture') k = `capturing ${pointLabel(obs.points.findIndex((p) => p.id === o.pointId))}`;
    else if (o.type === 'attack') k = `attacking #${o.targetId}`;
    else if (o.type === 'guard') k = `guarding ${xy(o.x, o.y)}`;
    else if (o.type === 'retreat') k = 'falling back to heal';
    else if (o.type === 'steer') k = o.dx || o.dy ? 'walking (steered)' : 'standing (steered)';
    else k = `${o.type === 'move' ? 'moving' : 'attack-moving'}→${xy(o.x, o.y)}`;
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m].map(([k, n]) => (m.size === 1 ? k : `${k}×${n}`)).join(', ');
}

function buildingLine(b: ObsBuilding, mine: boolean, C: Content): string {
  const def = buildingDef({ content: C }, b.type);
  let s = `${b.type}#${b.id} at ${xy(b.tx, b.ty)} size ${b.w}x${b.h}`;
  if (!b.visible) return `${s} (last seen, may have changed)`;
  s += ` hp ${Math.ceil(b.hp ?? 0)}/${def.hp}`;
  if (b.complete === false) s += ` UNDER CONSTRUCTION ${Math.floor((b.buildProgress ?? 0) * 100)}%`;
  if (def.attack && b.complete) s += ` shoots enemy units within ${def.attack.range}`;
  if (def.heal && b.complete) s += ` heals our units within ${def.heal.radius} that are out of combat`;
  if (mine && b.complete && def.produces.length) {
    s += ` produces ${def.produces.join('/')}`;
    if (b.queue?.length) s += ` queue: ${b.queue.map((t, i) => (i === 0 ? `${t} ${Math.floor((b.produceProgress ?? 0) * 100)}%` : t)).join(', ')}`;
    else s += ' queue empty';
    if (b.rally) s += ` rally ${xy(b.rally.x, b.rally.y)}`;
  }
  return s;
}

export interface Briefing {
  text: string;
  /** Group label → unit ids, so tools can accept "G1". */
  groups: Map<string, number[]>;
}

/** The full situation report for one observation. */
export function briefing(
  obs: Observation & { budget?: BudgetStatus; you?: { role: ControllerRole; detachment: number | null; heroBy?: 'human' | 'pilot' } },
  events: string[] = [],
): Briefing {
  const me = obs.playerId;
  const lines: string[] = [];
  const b = obs.budget;
  const you = obs.you;
  const myDet = you?.role === 'sub' ? obs.detachments.find((d) => d.id === you.detachment) : undefined;
  lines.push(
    `time ${fmtTime(obs.tick)} (tick ${obs.tick}) | you are player ${me} | resources ${Math.floor(obs.resources)} (+${obs.incomePerSec}/s) | pop ${obs.pop.used}${obs.pop.queued ? `+${obs.pop.queued} queued` : ''}/${obs.pop.cap}`,
  );
  lines.push(...factionLines(obs));
  if (you?.role === 'sub')
    lines.push(
      myDet
        ? `role: sub-agent commanding detachment "${myDet.name}" (#${myDet.id}), ${myDet.share}% of the side's order budget. Mission: ${myDet.mission || '(none given)'}`
        : 'role: sub-agent — YOUR DETACHMENT WAS DISBANDED; you have no units to command',
    );
  else if (you?.role === 'lead' && you.heroBy)
    lines.push(`role: commander of your side's base and army — the hero is driven by ${HERO_BY[you.heroBy]} and is not yours to order; you keep ${b?.sharePercent ?? 100}% of the side's order budget`);
  else if (you?.role === 'lead')
    lines.push(`role: lead of your side — you command everything and keep ${b?.sharePercent ?? 100}% of the side's order budget (the rest is with detachments)`);
  if (b)
    lines.push(
      `budget: ${b.commands} orders available (+${r1(b.commandsPerSecond)}/s)` +
        (b.observations === null ? '' : `, ${b.observations} looks (+${b.observationsPerSecond}/s)`),
    );
  if (obs.over) lines.push(`GAME OVER — ${obs.winner === me ? 'YOU WON' : obs.winner === null ? 'draw' : 'you lost'}`);

  lines.push(...(you?.heroBy ? sharedHeroLines(obs, you.heroBy) : heroLines(obs)));
  for (const s of obs.strikes)
    lines.push(`INCOMING: ${s.owner === me ? 'our' : 'ENEMY'} strike lands at ${xy(s.x, s.y)} radius ${s.radius} in ${r1(s.landsIn / TICK_RATE)}s${s.friendlyFire ? ' (hits everyone there)' : ''}`);
  for (const p of obs.pending ?? []) lines.push(`INCOMING: ${pendingText(p, me)}`);
  for (const m of obs.missiles ?? []) lines.push(`IN FLIGHT: ${m.owner === me ? 'our' : 'ENEMY'} ${m.skill} shot at ${xy(m.x, m.y)} heading (${r1(m.dx)},${r1(m.dy)})`);

  const myCollector = (obs.content.factions[obs.faction]?.buildings ?? []).find((t) => obs.content.buildings[t]?.collector) ?? 'collector';
  lines.push('', `Capture points (+${obs.content.buildings[myCollector]?.income ?? obs.content.economy.pointIncomePerSec}/s each, only with a finished ${myCollector} in its zone; zone radius ${obs.content.zoneRadius}):`);
  obs.points.forEach((p, i) => {
    const owner = p.owner === null ? 'neutral' : p.owner === me ? 'OURS' : 'ENEMY';
    const prog = p.progress > 0 && p.progress < 1 && p.progressOwner !== null ? ` (${p.progressOwner === me ? 'we are' : 'enemy is'} at ${Math.floor(p.progress * 100)}%)` : '';
    // Buildings we know of in its zone (ours always; the enemy's as seen or last seen).
    const known = obs.buildings.filter((b) => b.pointId === p.id && b.owner === p.owner);
    const list = known
      .map((b) => `${b.type}#${b.id}${b.visible ? ` hp ${Math.ceil(b.hp ?? 0)}/${buildingDef(obs, b.type).hp}` : ' (last seen)'}${b.complete === false ? ' building' : ''}`)
      .join(', ');
    let fort = '';
    if (p.fortified) {
      fort = ` | ${list || 'buildings unseen'} | ${p.paying ? 'paying' : 'NOT paying'}`;
      if (p.owner !== me) fort += ' — destroy every building in the zone before you can capture';
      else if (!p.paying && !known.some((b) => obs.content.buildings[b.type]?.collector)) fort += `: build a ${myCollector}`;
    } else if (p.owner === me && p.progress >= 1) fort = ` | EMPTY ZONE: pays nothing until you build a ${myCollector}`;
    lines.push(`  ${pointLabel(i)} ${xy(p.x, p.y)} ${owner}${prog}${fort}`);
  });

  // A hero someone else drives is not among "your units": "all" and the group labels leave it out.
  const own = obs.units.filter((u) => u.owner === me && !(you?.heroBy && u.id === obs.hero?.unitId));
  const mine = you?.role === 'sub' ? own.filter((u) => u.detachment === you.detachment) : own;
  const groups = new Map<string, number[]>();
  lines.push('', `Your units (${mine.length})${you?.role === 'sub' ? ' — only these obey you' : ''}:`);
  cluster(mine).forEach((g, i) => {
    const label = `G${i + 1}`;
    groups.set(label, g.units.map((u) => u.id));
    const hp = g.units.reduce((a, u) => a + u.hp, 0) / g.units.reduce((a, u) => a + u.maxHp, 0);
    const det = you?.role === 'sub' ? '' : detLabel(g.units, obs);
    lines.push(
      `  ${label} at ${xy(g.x, g.y)}: ${counts(g.units)} | ${orderSummary(g.units, obs)}${stanceSummary(g.units)}${det} | hp ${Math.round(hp * 100)}%${effectSummary(g.units)} | ids ${g.units.map((u) => u.id).join(',')}`,
    );
  });
  if (!mine.length) lines.push('  (none)');
  if (you?.role === 'sub') {
    const others = own.filter((u) => u.detachment !== you.detachment);
    if (others.length) {
      lines.push('Other friendly units (not yours to command):');
      for (const g of cluster(others)) lines.push(`  at ${xy(g.x, g.y)}: ${counts(g.units)}`);
    }
  } else if (obs.detachments.length) {
    lines.push('', `Detachments (you keep ${100 - obs.detachments.reduce((a, d) => a + d.share, 0)}% of the order budget):`);
    for (const d of obs.detachments)
      lines.push(`  "${d.name}" #${d.id}: ${d.share}% budget, ${d.unitIds.length} units, mission: ${d.mission || '(none)'}`);
  }

  lines.push('', 'Your buildings:');
  for (const bl of obs.buildings.filter((x) => x.owner === me)) lines.push(`  ${buildingLine(bl, true, obs.content)}`);

  const enemies = obs.units.filter((u) => u.owner !== me);
  lines.push('', `Visible enemy units (${enemies.length}):`);
  cluster(enemies).forEach((g, i) => {
    lines.push(`  E${i + 1} at ${xy(g.x, g.y)}: ${counts(g.units)} | ids ${g.units.map((u) => `${u.id}(${[`${Math.ceil(u.hp)}hp`, ...effectsOn(u)].join(' ')})`).join(',')}`);
  });
  if (!enemies.length) lines.push('  (none in sight)');
  lines.push(...enemyNotes(obs));
  const eb = obs.buildings.filter((x) => x.owner !== me);
  lines.push('Known enemy buildings:');
  for (const bl of eb) lines.push(`  ${buildingLine(bl, false, obs.content)}`);
  if (!eb.length) {
    const s = obs.map.starts.find((_, i) => i !== me);
    lines.push(`  (none seen) enemy start position: ${s ? xy(s.x + buildingDef(obs, obs.content.hq).w / 2, s.y + buildingDef(obs, obs.content.hq).h / 2) : '?'}`);
  }

  const props = obs.props ?? [];
  if (props.length) {
    lines.push('', `Obstacles (${props.length}; block movement and skill shots, can be destroyed; % on the map):`);
    for (const p of props.slice(0, PROPS_LISTED)) lines.push(`  ${p.type}#${p.id} at ${xy(p.tx, p.ty)} size ${p.w}x${p.h} hp ${Math.ceil(p.hp)}/${p.maxHp}`);
    if (props.length > PROPS_LISTED) lines.push(`  ...and ${props.length - PROPS_LISTED} more (get_map shows them all)`);
  }

  if (events.length) lines.push('', 'Since last report:', ...events.map((e) => `  - ${e}`));
  return { text: lines.join('\n'), groups };
}

export interface ObsEvent {
  text: string;
  /** Major events end wait_for_event early. */
  major: boolean;
}

function detLabel(units: ObsUnit[], obs: Observation): string {
  const names = new Set(units.map((u) => (u.detachment ? obs.detachments.find((d) => d.id === u.detachment)?.name ?? '?' : null)).filter((x) => x !== null));
  return names.size ? ` | in detachment ${[...names].map((n) => `"${n}"`).join(', ')}` : '';
}

/** What changed between two observations of the same player. */
export function diffEvents(prev: Observation, cur: Observation): ObsEvent[] {
  const me = cur.playerId;
  const ev: ObsEvent[] = [];
  const t = fmtTime(cur.tick);
  const prevUnits = new Map(prev.units.map((u) => [u.id, u]));
  const curUnits = new Map(cur.units.map((u) => [u.id, u]));

  const lost = prev.units.filter((u) => u.owner === me && !curUnits.has(u.id));
  if (lost.length) ev.push({ text: `${t} lost ${counts(lost)} near ${xy(lost[0]!.x, lost[0]!.y)}`, major: true });

  const hit = cur.units.filter((u) => u.owner === me && (prevUnits.get(u.id)?.hp ?? u.hp) > u.hp);
  if (hit.length) {
    const g = cluster(hit, 6);
    for (const c of g) ev.push({ text: `${t} under attack near ${xy(c.x, c.y)} (${c.units.length} of our units hit)`, major: true });
  }

  const fresh = cur.units.filter((u) => u.owner === me && !prevUnits.has(u.id));
  if (fresh.length) ev.push({ text: `${t} new units ready: ${fresh.map((u) => `${u.type}#${u.id}`).join(', ')}`, major: false });

  const spotted = cur.units.filter((u) => u.owner !== me && !prevUnits.has(u.id));
  if (spotted.length) for (const c of cluster(spotted, 6)) ev.push({ text: `${t} enemy spotted near ${xy(c.x, c.y)}: ${counts(c.units)}`, major: true });

  const prevB = new Map(prev.buildings.map((b) => [b.id, b]));
  for (const b of cur.buildings.filter((x) => x.owner === me)) {
    const p = prevB.get(b.id);
    if (p && (p.hp ?? 0) > (b.hp ?? 0) + 0.5 && b.complete !== false) ev.push({ text: `${t} our ${b.type}#${b.id} is under attack (hp ${Math.ceil(b.hp ?? 0)})`, major: true });
    if (p && p.complete === false && b.complete) ev.push({ text: `${t} ${b.type}#${b.id} construction finished`, major: false });
  }
  const curB = new Set(cur.buildings.map((b) => b.id));
  for (const p of prev.buildings) if (p.owner === me && !curB.has(p.id)) ev.push({ text: `${t} our ${p.type}#${p.id} was destroyed`, major: true });

  cur.points.forEach((p, i) => {
    const q = prev.points.find((x) => x.id === p.id);
    if (!q || q.owner === p.owner) return;
    const who = p.owner === null ? 'neutral' : p.owner === me ? 'OURS' : 'ENEMY';
    ev.push({ text: `${t} point ${pointLabel(i)} is now ${who}`, major: true });
  });

  const ph = prev.hero;
  const ch = cur.hero;
  // The talent is chosen by whoever drives the hero: said only to them.
  const driven = !!(cur as { you?: { heroBy?: string } }).you?.heroBy;
  if (ch && ph && ch.level > ph.level) ev.push({ text: `${t} hero reached level ${ch.level}${ch.talentChoice && !driven ? ' — a talent choice is waiting' : ''}`, major: !driven });
  if (ch && ph && ph.unitId !== null && ch.unitId === null) ev.push({ text: `${t} OUR HERO DIED — back in ${r1((ch.respawnIn ?? 0) / TICK_RATE)}s`, major: true });
  if (ch && ph && ph.unitId === null && ch.unitId !== null) ev.push({ text: `${t} hero is back at the hq`, major: false });
  for (const p of cur.pending ?? [])
    if (p.owner !== me && p.kind !== 'cast' && !(prev.pending ?? []).some((q) => q.id === p.id)) ev.push({ text: `${t} ${pendingText(p, me)}`, major: true });
  for (const s of cur.strikes) if (s.owner !== me && !prev.strikes.some((p) => p.x === s.x && p.y === s.y && p.owner === s.owner)) ev.push({ text: `${t} ENEMY STRIKE incoming at ${xy(s.x, s.y)} — move out of radius ${s.radius}`, major: true });

  if (cur.over && !prev.over) ev.push({ text: `${t} GAME OVER — ${cur.winner === me ? 'you won' : 'you lost'}`, major: true });
  return ev;
}

const HERO_BY = { human: 'your human player, by hand and in real time', pilot: 'its own pilot, another agent, in real time' };

/** The hero block for a commander whose side's hero is driven by someone else (hero versus): where it is, not what to do with it. */
function sharedHeroLines(obs: Observation, by: 'human' | 'pilot'): string[] {
  const who = `HERO — driven by ${HERO_BY[by]}; NOT yours to order:`;
  const h = obs.hero;
  if (!h) return ['', `${who} not picked yet`];
  const body = obs.units.find((u) => u.id === h.unitId);
  const where = body
    ? `hp ${Math.ceil(body.hp)}/${Math.ceil(body.maxHp)} at ${xy(body.x, body.y)}, ${orderSummary([body], obs)}`
    : `DEAD, back at the hq in ${r1((h.respawnIn ?? 0) / TICK_RATE)}s`;
  return ['', `${who} ${h.id}${body ? `#${body.id}` : ''} level ${h.level}, ${where}`];
}

/** The hero block of the briefing (own hero; enemy heroes appear among units). */
function heroLines(obs: Observation): string[] {
  if (obs.heroPick) return ['', `HERO: not picked yet — pick_hero one of ${obs.heroPick.options.join(', ')} before ${fmtTime(obs.heroPick.until)} (or you get ${obs.heroPick.options[0]})`];
  const h = obs.hero;
  if (!h) return [];
  const out = [''];
  const body = obs.units.find((u) => u.id === h.unitId);
  const xp = h.nextXp === null ? `xp ${Math.floor(h.xp)} (max level)` : `xp ${Math.floor(h.xp)}/${h.nextXp}`;
  out.push(
    body
      ? `HERO: ${h.id}#${body.id} level ${h.level}, ${xp}, hp ${Math.ceil(body.hp)}/${Math.ceil(body.maxHp)} at ${xy(body.x, body.y)}`
        + (effectsOn(body).length ? `, affected by ${effectsOn(body).join(', ')}` : '')
        + (body.casting ? `, winding up a skill (${r1(body.casting / TICK_RATE)}s)` : '')
      : `HERO: ${h.id} level ${h.level}, ${xp} — DEAD, back at the hq in ${r1((h.respawnIn ?? 0) / TICK_RATE)}s`,
  );
  out.push(
    '  skills: ' +
      h.skills
        .map((s, i) => `${i + 1}. ${s.id} (${s.target}${s.range ? `, range ${r1(s.range)}` : ''}) ${!s.unlocked ? `locked until level ${obs.content.skills[s.id]?.unlock}` : s.readyIn > 0 ? `ready in ${r1(s.readyIn / TICK_RATE)}s` : 'READY'}`)
        .join(' | '),
  );
  if (h.talents.length) out.push(`  talents: ${h.talents.join(', ')}`);
  if (h.talentChoice)
    out.push(`  TALENT CHOICE waiting (choose_talent 1-${h.talentChoice.length}): ${h.talentChoice.map((t, i) => `${i + 1}. ${t} — ${obs.content.talents[t]?.text}`).join(' | ')}`);
  return out;
}

const MAP_GLYPH: Record<string, string> = { barracks: 'B', collector: 'C', tower: 'T' };

/** ASCII map from this player's point of view. */
export function asciiMap(obs: Observation): string {
  const { width, height, terrain } = obs.map;
  const me = obs.playerId;
  const grid: string[][] = [];
  for (let y = 0; y < height; y++) {
    const row: string[] = [];
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      row.push(obs.vision[i] === 0 ? '?' : terrain[i] ? '#' : '.');
    }
    grid.push(row);
  }
  for (const b of obs.buildings) {
    const ch = obs.content.buildings[b.type]?.main ? 'H' : (MAP_GLYPH[b.type] ?? b.type.slice(0, 1).toUpperCase());
    for (let y = b.ty; y < b.ty + b.h; y++) for (let x = b.tx; x < b.tx + b.w; x++) grid[y]![x] = b.owner === me ? ch : ch.toLowerCase();
  }
  for (const p of obs.props ?? []) for (let y = p.ty; y < p.ty + p.h; y++) for (let x = p.tx; x < p.tx + p.w; x++) if (grid[y]?.[x] !== undefined) grid[y]![x] = '%';
  obs.points.forEach((p, i) => (grid[Math.floor(p.y)]![Math.floor(p.x)] = pointLabel(i)));
  const ruler = '    ' + Array.from({ length: width }, (_, x) => (x % 10 === 0 ? String((x / 10) % 10) : ' ')).join('');
  const body = grid.map((r, y) => `${String(y).padStart(3)} ${r.join('')}`).join('\n');
  return [
    `Map ${width}x${height} tiles. x grows right (0..${width - 1}), y grows down (0..${height - 1}). Ruler shows tens of x.`,
    `Legend: . ground  # rock (impassable)  ? unexplored  H/B/C/T your HQ/barracks/collector/tower (other buildings: first letter)  lowercase = enemy (last seen)  A-${pointLabel(obs.points.length - 1)} capture points${obs.props?.length ? '  % obstacle (can be destroyed)' : ''}`,
    ruler,
    body,
  ].join('\n');
}

/** Static rules text (numbers come from config so it never goes stale). */
function heroRules(C: Content): string {
  const { skills: SKILLS, talents: TALENTS } = C;
  return C.heroIds.map((id) => {
    const d = C.units[id]!;
    const h = C.heroes[id]!;
    const skills = h.skills
      .map((s, i) => {
        const k = SKILLS[s]!;
        return `    skill ${i + 1} ${s} (${k.target}${k.range ? `, range ${k.range}` : ''}, cooldown ${k.cooldown / TICK_RATE}s${k.unlock > 1 ? `, from level ${k.unlock}` : ''}): ${k.text} — ${Object.entries(k.p).map(([a, v]) => `${a} ${a === 'duration' || a === 'delay' ? `${k.kind === 'effects' ? (v ?? 0) : (v ?? 0) / TICK_RATE}s` : v}`).join(', ')}`;
      })
      .join('\n');
    const talents = Object.entries(h.talents)
      .map(([lv, opts]) => `    level ${lv}: ${opts.map((t) => `${t} (${TALENTS[t]?.text})`).join(' OR ')}`)
      .join('\n');
    return `  ${id}: hp ${d.hp}, damage ${d.damage} every ${d.cooldown / TICK_RATE}s, range ${d.range}${d.range < 1 ? ' (melee)' : ''}, speed ${d.speed}/s, sight ${d.sight}\n${skills}\n${talents}`;
  }).join('\n');
}

/** The rules for agents, from the game's content (numbers included). */
export function rulesText(C: Content = DEFAULT_CONTENT): string {
  const { units: UNITS, buildings: BUILDINGS, economy: ECONOMY, capture: CAPTURE, heroRules: HERO_RULES, zoneRadius: ZONE_RADIUS, buildRadius: BUILD_RADIUS } = C;
  const u = Object.entries(UNITS)
    .filter(([, d]) => !d.hero)
    .map(
      ([k, d]) =>
        `  ${k}: hp ${d.hp}, damage ${d.damage} every ${d.cooldown / TICK_RATE}s, range ${d.range}${d.range < 1 ? ' (melee)' : ''}, speed ${d.speed}/s, sight ${d.sight}, cost ${d.cost}, build ${d.buildTime / TICK_RATE}s, pop ${d.pop}${d.vsBuildings ? `, x${d.vsBuildings} damage to buildings` : ''}${d.fromTowers ? `, takes x${d.fromTowers} damage from towers` : ''}${d.splash ? `, every hit also deals x${d.splash.mult} to other enemy units within ${d.splash.radius} of its target` : ''} [${unitTraits(C, k)}]${d.text ? ` — ${d.text}` : ''}`,
    )
    .join('\n');
  const bl = Object.entries(BUILDINGS)
    .map(([k, d]) => {
      let s = `  ${k}: hp ${d.hp}, size ${d.w}x${d.h}`;
      if (d.produces.length) s += `, produces ${d.produces.join('/')}`;
      if (d.attack) s += `, shoots enemy units: damage ${d.attack.damage} every ${d.attack.cooldown / TICK_RATE}s, range ${d.attack.range}, sight ${d.sight}`;
      if (d.heal) s += `, heals own units within ${d.heal.radius} by ${d.heal.perSecond} hp/s once they have been out of combat ${d.heal.calm / TICK_RATE}s, sight ${d.sight}`;
      if (d.collector) s += `, +${d.income ?? ECONOMY.pointIncomePerSec}/s for its point (one per point, only in an owned zone)`;
      if (d.buildable) s += `, cost ${d.cost}, build ${d.buildTime / TICK_RATE}s`;
      else s += ' (start building)';
      if (d.faction) s += ` [${d.faction} only]`;
      if (d.text) s += ` — ${d.text}`;
      return s;
    })
    .join('\n');
  const a = BUDGETS.agent;
  return `proxy-war — real-time strategy, you command one side against an opponent.
WIN: destroy the enemy hq. LOSE: your hq is destroyed.
MAP: tile grid, x right, y down; positions are tile coordinates (decimals allowed). Fog of war: you only see near your units/buildings.
ECONOMY: no workers. Income = ${ECONOMY.baseIncomePerSec}/s base + ${ECONOMY.pointIncomePerSec}/s per capture point you own WITH A FINISHED COLLECTOR in its zone. Pop cap ${ECONOMY.popCap}.
CAPTURE: explicit order only. Units with a capture order walk into the point's circle (radius ${CAPTURE.radius}), stand still and capture (more units = faster, up to ${CAPTURE.maxRatePerTick}). Any enemy unit inside the circle freezes progress. An enemy point must first be drained to neutral. Capturing units fight back but stay at the point.
ZONES: once you own a point you may build anywhere within ${ZONE_RADIUS} of its center (no builder): collector = the point's income (one per point, fragile), tower = shoots enemy units, barracks.${C.pointHeal ? ` Your units inside the zone of a point you own heal ${C.pointHeal.perSecond} hp/s once out of combat for ${C.pointHeal.calm / TICK_RATE}s — fall back to a point to recover.` : ''} While you have any building in the zone nobody can capture the point; when your last one there falls, the point turns neutral. Heavies take reduced damage from towers; assaults hit buildings harder (see UNITS).
ORDERS: move ignores enemies (use it to retreat or reposition). attack_move fights anything on the way. attack targets one visible entity. guard holds a post (point or spot): fights what comes near, chases no further, returns. Idle units defend themselves nearby.
BUILT-IN TACTICS (every side's units do this on their own): they shoot the weakest enemy in range first (focus fire); defensive and skirmish units that drop to ${TACTICS.retreatAt * 100}% hp while fighting fall back to your nearest owned point (else the hq), heal, and go back to their order at ${TACTICS.resumeAt * 100}% (aggressive and hold never fall back; move and attack orders are never interrupted).
BUILD: on explored, free ground, inside the zone of a point you own or within ${BUILD_RADIUS} tiles of your hq (collectors: zone only). No builder needed. The build tool can pick a spot in a point's zone for you.
UNITS:
${u}
BUILDINGS:
${bl}
${factionRules(C)}HEROES: each side has one hero (pick_hero within the first ${HERO_RULES.autoPickAt / TICK_RATE}s, else the first is given). Heroes cost no pop and gain XP when enemies die within ${HERO_RULES.xpRadius} of them (${HERO_RULES.xpPerCost} x cost; an enemy hero is worth ${HERO_RULES.heroBase} + ${HERO_RULES.heroPerLevel} x level). Levels 1-${HERO_RULES.levels.length} (xp ${HERO_RULES.levels.join('/')}), +${HERO_RULES.growth * 100}% hp and damage per level. At some levels you choose one of two talents (choose_talent). Skills (use_skill) have cooldowns and cost one order each. A dead hero comes back at the hq after ${HERO_RULES.respawnBase / TICK_RATE}s + ${HERO_RULES.respawnPerLevel / TICK_RATE}s x level, keeping level and talents.
${heroRules(C)}
STANCES (how units act on their own between orders): defensive (default: engage enemies close by), aggressive (engage anything in sight and chase), hold (never leave the spot; only shoot what is in range), skirmish (ranged units back off from enemies that get too close).
DETACHMENTS: the lead can hand units to named detachments, each with a mission and a share (%) of the side's order budget; a sub-agent joins a detachment and can only command its units. Shares never add up to more than 100%, so more agents do not mean more orders in total.
BUDGET: your side gets ${a.commands.perSecond} orders per second of game time (store up to ${a.commands.capacity}) and ${a.observations!.perSecond} looks per second (store up to ${a.observations!.capacity}). One order can command any number of units — prefer orders to whole groups. Orders over budget are refused.
TIME: the game keeps running while you think, unless the server uses decision windows (then it pauses until you call wait_for_event).`;
}
