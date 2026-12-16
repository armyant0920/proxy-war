import type { Content, ContentSource, SkillDef, TalentDef } from './types';

/** Simulation ticks per second (engine constant, not content). */
export const TICK_RATE = 20;
const ticks = (s: number): number => Math.round(s * TICK_RATE);

/** Talent keys that hold times (seconds in the source, ticks once compiled). */
const TIME_KEYS = new Set(['cooldown', 'duration', 'delay']);

export interface ContentError {
  /** JSON path, e.g. "units.rifleman.range". */
  path: string;
  message: string;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Check a content source. Returns every problem with its JSON path (empty = valid).
 * Covers shapes, ranges and references between entries (a barracks producing a
 * unit that does not exist, a hero using a missing skill...).
 */
export function validateContent(src: unknown): ContentError[] {
  const errors: ContentError[] = [];
  const err = (path: string, message: string) => errors.push({ path, message });
  if (!isObj(src)) return [{ path: '', message: 'content must be a JSON object' }];
  const s = src as Partial<ContentSource> & Record<string, unknown>;

  const num = (path: string, v: unknown, min = -Infinity, max = Infinity, opt = false) => {
    if (v === undefined && opt) return;
    if (!isNum(v)) return err(path, 'must be a number');
    if (v < min || v > max) err(path, `must be between ${min} and ${max}`);
  };
  const str = (path: string, v: unknown, opt = false) => {
    if (v === undefined && opt) return;
    if (typeof v !== 'string' || !v.trim()) err(path, 'must be a non-empty string');
  };
  const id = (path: string, k: string) => {
    if (!/^[a-z][a-z0-9_]*$/.test(k)) err(path, 'ids are lowercase letters, digits and _ (starting with a letter)');
  };
  const table = (name: string): Record<string, unknown> => {
    const t = s[name];
    if (!isObj(t)) {
      err(name, 'must be an object of entries');
      return {};
    }
    for (const k of Object.keys(t)) id(`${name}.${k}`, k);
    return t;
  };

  str('id', s.id);
  if (typeof s.id === 'string') id('id', s.id);
  str('name', s.name);
  num('version', s.version, 0);

  const e = s.economy as Record<string, unknown> | undefined;
  if (!isObj(e)) err('economy', 'must be an object');
  else {
    num('economy.startResources', e.startResources, 0);
    num('economy.baseIncomePerSec', e.baseIncomePerSec, 0);
    num('economy.pointIncomePerSec', e.pointIncomePerSec, 0);
    num('economy.popCap', e.popCap, 1, 1000);
    num('economy.maxQueue', e.maxQueue, 1, 50);
  }
  const c = s.capture as Record<string, unknown> | undefined;
  if (!isObj(c)) err('capture', 'must be an object');
  else {
    num('capture.radius', c.radius, 0.5, 20);
    num('capture.oneUnitSeconds', c.oneUnitSeconds, 0.05, 600);
    num('capture.maxUnits', c.maxUnits, 1, 100);
  }
  num('buildRadius', s.buildRadius, 0, 100);
  num('zoneRadius', s.zoneRadius, 0, 100);
  if (s.pointHeal !== undefined) {
    if (!isObj(s.pointHeal)) err('pointHeal', 'must be an object');
    else {
      num('pointHeal.perSecond', s.pointHeal.perSecond, 0, 1000);
      num('pointHeal.calm', s.pointHeal.calm, 0, 600);
    }
  }

  const units = table('units');
  const buildings = table('buildings');
  const skills = table('skills');
  const talents = table('talents');
  const heroes = table('heroes');

  for (const [k, u] of Object.entries(units)) {
    const p = `units.${k}`;
    if (!isObj(u)) {
      err(p, 'must be an object');
      continue;
    }
    str(`${p}.name`, u.name);
    num(`${p}.hp`, u.hp, 1);
    num(`${p}.damage`, u.damage, 0);
    num(`${p}.range`, u.range, 0, 50);
    num(`${p}.cooldown`, u.cooldown, 0.05, 60);
    num(`${p}.speed`, u.speed, 0, 20);
    num(`${p}.sight`, u.sight, 0, 50);
    num(`${p}.radius`, u.radius, 0.1, 0.49);
    num(`${p}.cost`, u.cost, 0);
    num(`${p}.buildTime`, u.buildTime, 0, 600);
    num(`${p}.pop`, u.pop, 0, 100);
    num(`${p}.vsBuildings`, u.vsBuildings, 0, 100, true);
    num(`${p}.fromTowers`, u.fromTowers, 0, 100, true);
    if (u.hero !== undefined && typeof u.hero !== 'boolean') err(`${p}.hero`, 'must be true or false');
  }

  let mains = 0;
  for (const [k, b] of Object.entries(buildings)) {
    const p = `buildings.${k}`;
    if (!isObj(b)) {
      err(p, 'must be an object');
      continue;
    }
    str(`${p}.name`, b.name);
    num(`${p}.hp`, b.hp, 1);
    num(`${p}.w`, b.w, 1, 10);
    num(`${p}.h`, b.h, 1, 10);
    if (isNum(b.w) && !Number.isInteger(b.w)) err(`${p}.w`, 'must be a whole number of tiles');
    if (isNum(b.h) && !Number.isInteger(b.h)) err(`${p}.h`, 'must be a whole number of tiles');
    num(`${p}.sight`, b.sight, 0, 50);
    num(`${p}.cost`, b.cost, 0);
    num(`${p}.buildTime`, b.buildTime, 0, 600);
    if (typeof b.buildable !== 'boolean') err(`${p}.buildable`, 'must be true or false');
    if (!Array.isArray(b.produces)) err(`${p}.produces`, 'must be a list of unit ids');
    else
      b.produces.forEach((t, i) => {
        if (typeof t !== 'string' || !isObj(units[t])) err(`${p}.produces[${i}]`, `unknown unit "${String(t)}"`);
        else if ((units[t] as Record<string, unknown>).hero) err(`${p}.produces[${i}]`, 'heroes are not produced');
      });
    if (b.main) mains++;
    if (b.attack !== undefined) {
      if (!isObj(b.attack)) err(`${p}.attack`, 'must be an object');
      else {
        num(`${p}.attack.damage`, b.attack.damage, 0);
        num(`${p}.attack.range`, b.attack.range, 0, 50);
        num(`${p}.attack.cooldown`, b.attack.cooldown, 0.05, 60);
      }
    }
    if (b.heal !== undefined) {
      if (!isObj(b.heal)) err(`${p}.heal`, 'must be an object');
      else {
        num(`${p}.heal.radius`, b.heal.radius, 0, 50);
        num(`${p}.heal.perSecond`, b.heal.perSecond, 0);
        num(`${p}.heal.calm`, b.heal.calm, 0, 600);
      }
    }
  }
  if (mains !== 1) err('buildings', `exactly one building must have "main": true (the HQ); found ${mains}`);

  if (!Array.isArray(s.startUnits)) err('startUnits', 'must be a list of unit ids');
  else s.startUnits.forEach((t, i) => typeof t === 'string' && isObj(units[t]) ? undefined : err(`startUnits[${i}]`, `unknown unit "${String(t)}"`));

  const KINDS = ['buff', 'strike', 'dash'];
  const TARGETS = ['self', 'point', 'unit'];
  for (const [k, sk] of Object.entries(skills)) {
    const p = `skills.${k}`;
    if (!isObj(sk)) {
      err(p, 'must be an object');
      continue;
    }
    str(`${p}.name`, sk.name);
    str(`${p}.text`, sk.text);
    if (!KINDS.includes(sk.kind as string)) err(`${p}.kind`, `must be one of ${KINDS.join(', ')}`);
    if (!TARGETS.includes(sk.target as string)) err(`${p}.target`, `must be one of ${TARGETS.join(', ')}`);
    if (sk.kind === 'strike' && sk.target !== 'point') err(`${p}.target`, 'a strike needs target "point"');
    if (sk.kind === 'dash' && sk.target !== 'unit') err(`${p}.target`, 'a dash needs target "unit"');
    num(`${p}.range`, sk.range, 0, 50);
    num(`${p}.cooldown`, sk.cooldown, 0, 600);
    num(`${p}.unlock`, sk.unlock, 1, 100);
    if (!isObj(sk.p)) err(`${p}.p`, 'must be an object of numbers');
    else for (const [pk, pv] of Object.entries(sk.p)) num(`${p}.p.${pk}`, pv);
  }

  for (const [k, t] of Object.entries(talents)) {
    const p = `talents.${k}`;
    if (!isObj(t)) {
      err(p, 'must be an object');
      continue;
    }
    str(`${p}.name`, t.name);
    str(`${p}.text`, t.text);
    if (!Array.isArray(t.mods) || !t.mods.length) err(`${p}.mods`, 'must be a non-empty list');
    else
      t.mods.forEach((m, i) => {
        const mp = `${p}.mods[${i}]`;
        if (!isObj(m)) return err(mp, 'must be an object');
        if (m.on !== 'hero' && !(typeof m.on === 'string' && isObj(skills[m.on]))) err(`${mp}.on`, `must be "hero" or a skill id`);
        str(`${mp}.key`, m.key);
        if (m.add === undefined && m.mul === undefined) err(mp, 'needs "add" or "mul"');
        num(`${mp}.add`, m.add, -Infinity, Infinity, true);
        num(`${mp}.mul`, m.mul, 0, 100, true);
      });
  }

  for (const [k, h] of Object.entries(heroes)) {
    const p = `heroes.${k}`;
    if (!isObj(units[k]) || !(units[k] as Record<string, unknown>).hero) err(p, `needs a unit "${k}" with "hero": true (its body)`);
    if (!isObj(h)) {
      err(p, 'must be an object');
      continue;
    }
    if (!Array.isArray(h.skills) || !h.skills.length) err(`${p}.skills`, 'must be a non-empty list of skill ids');
    else h.skills.forEach((sk, i) => (typeof sk === 'string' && isObj(skills[sk]) ? undefined : err(`${p}.skills[${i}]`, `unknown skill "${String(sk)}"`)));
    if (!isObj(h.talents)) err(`${p}.talents`, 'must map levels to two talent ids');
    else
      for (const [lv, pair] of Object.entries(h.talents)) {
        if (!/^\d+$/.test(lv)) err(`${p}.talents.${lv}`, 'keys are levels');
        if (!Array.isArray(pair) || pair.length !== 2) err(`${p}.talents.${lv}`, 'must be two talent ids');
        else pair.forEach((t, i) => (typeof t === 'string' && isObj(talents[t]) ? undefined : err(`${p}.talents.${lv}[${i}]`, `unknown talent "${String(t)}"`)));
      }
  }
  for (const [k, u] of Object.entries(units)) if (isObj(u) && u.hero && !isObj(heroes[k])) err(`units.${k}.hero`, `no entry heroes.${k} for this hero body`);

  const r = s.heroRules as Record<string, unknown> | undefined;
  if (!isObj(r)) err('heroRules', 'must be an object');
  else {
    if (!Array.isArray(r.levels) || !r.levels.length || r.levels[0] !== 0) err('heroRules.levels', 'must be a list of XP totals starting with 0');
    else r.levels.forEach((v, i) => (i > 0 && (!isNum(v) || v <= (r.levels as number[])[i - 1]!) ? err(`heroRules.levels[${i}]`, 'must grow') : undefined));
    for (const key of ['growth', 'xpRadius', 'xpPerCost', 'heroBase', 'heroPerLevel', 'respawnBase', 'respawnPerLevel', 'autoPickAt', 'dashMax']) num(`heroRules.${key}`, r[key], 0);
  }
  return errors;
}

/** Stable short hash of a source (FNV-1a over canonical JSON). */
/** FNV-1a over canonical JSON (sorted keys, $schema ignored): same data → same hash, whatever the formatting. */
export function hashSource(src: ContentSource | object): string {
  const canon = (v: unknown): string =>
    Array.isArray(v) ? `[${v.map(canon).join(',')}]` : isObj(v) ? `{${Object.keys(v).sort().filter((k) => k !== '$schema').map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}` : JSON.stringify(v);
  let h = 0x811c9dc5;
  const s = canon(src);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Validate and turn a source into what the simulation reads. Throws with every error listed. */
export function compileContent(src: ContentSource): Content {
  const errors = validateContent(src);
  if (errors.length) throw new Error(`invalid content:\n${errors.map((e) => `  ${e.path || '(root)'}: ${e.message}`).join('\n')}`);
  const units: Content['units'] = {};
  for (const [k, u] of Object.entries(src.units)) units[k] = { ...u, cooldown: ticks(u.cooldown), buildTime: ticks(u.buildTime) };
  const buildings: Content['buildings'] = {};
  for (const [k, b] of Object.entries(src.buildings)) {
    buildings[k] = {
      ...b,
      produces: [...b.produces],
      buildTime: ticks(b.buildTime),
      ...(b.attack ? { attack: { ...b.attack, cooldown: ticks(b.attack.cooldown) } } : {}),
      ...(b.heal ? { heal: { ...b.heal, calm: ticks(b.heal.calm) } } : {}),
    };
  }
  const skills: Record<string, SkillDef> = {};
  for (const [k, sk] of Object.entries(src.skills)) {
    const p = { ...sk.p };
    if (p.duration !== undefined) p.duration = ticks(p.duration);
    if (p.delay !== undefined) p.delay = ticks(p.delay);
    skills[k] = { ...sk, cooldown: ticks(sk.cooldown), p };
  }
  const talents: Record<string, TalentDef> = {};
  for (const [k, t] of Object.entries(src.talents))
    talents[k] = { ...t, mods: t.mods.map((m) => (TIME_KEYS.has(m.key) && m.add !== undefined ? { ...m, add: ticks(m.add) } : { ...m })) };
  const r = src.heroRules;
  return {
    id: src.id,
    name: src.name,
    version: src.version,
    economy: { ...src.economy },
    capture: { radius: src.capture.radius, max: ticks(src.capture.oneUnitSeconds), maxRatePerTick: src.capture.maxUnits },
    buildRadius: src.buildRadius,
    zoneRadius: src.zoneRadius,
    ...(src.pointHeal ? { pointHeal: { perSecond: src.pointHeal.perSecond, calm: ticks(src.pointHeal.calm) } } : {}),
    startUnits: [...src.startUnits],
    units,
    buildings,
    skills,
    talents,
    heroes: JSON.parse(JSON.stringify(src.heroes)),
    heroRules: {
      ...r,
      levels: [...r.levels],
      respawnBase: ticks(r.respawnBase),
      respawnPerLevel: ticks(r.respawnPerLevel),
      autoPickAt: ticks(r.autoPickAt),
      dashMax: ticks(r.dashMax),
    },
    heroIds: Object.keys(src.heroes),
    hq: Object.keys(src.buildings).find((k) => src.buildings[k]!.main)!,
    hash: hashSource(src),
    source: src,
  };
}
