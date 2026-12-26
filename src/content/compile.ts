import { GROUND_MARKS, GROUND_PATTERNS, type Content, type ContentSource, type SkillDef, type TalentDef } from './types';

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
    str(`${p}.text`, u.text, true);
    if (u.splash !== undefined) {
      if (!isObj(u.splash)) err(`${p}.splash`, 'must be { radius, mult }');
      else { num(`${p}.splash.radius`, u.splash.radius, 0.1, 10); num(`${p}.splash.mult`, u.splash.mult, 0, 10); }
    }
    if (u.creature !== undefined) {
      const c = u.creature as Record<string, unknown>;
      if (!isObj(c)) err(`${p}.creature`, 'must be an object');
      else {
        if (!['swarm', 'spitter', 'lurker', 'hunter', 'bloater', 'brute', 'turret'].includes(c.kind as string)) err(`${p}.creature.kind`, 'must be swarm, spitter, lurker, hunter, bloater, brute or turret');
        const skillId = (v: unknown) => typeof v === 'string' && isObj((s.skills as Record<string, unknown> | undefined)?.[v]);
        if (c.ability !== undefined && !skillId(c.ability)) err(`${p}.creature.ability`, 'must be a skill id');
        if (c.onDeath !== undefined && !skillId(c.onDeath)) err(`${p}.creature.onDeath`, 'must be a skill id');
        if (c.close !== undefined) {
          const cl = c.close as Record<string, unknown>;
          if (!isObj(cl) || !skillId(cl.skill)) err(`${p}.creature.close`, 'must be { skill: a skill id, within: tiles }');
          else num(`${p}.creature.close.within`, cl.within, 0, 20);
        }
        for (const k of ['gather', 'near', 'keep', 'trigger', 'sense', 'guard', 'volley', 'gap']) if (c[k] !== undefined) num(`${p}.creature.${k}`, c[k], 0, 50);
        if (c.xp !== undefined) num(`${p}.creature.xp`, c.xp, 0, 10000);
        if (c.sturdy !== undefined) num(`${p}.creature.sturdy`, c.sturdy, 0, 1);
        if (c.armor !== undefined) {
          const a = c.armor as Record<string, unknown>;
          if (!isObj(a)) err(`${p}.creature.armor`, 'must be { front, back, turn }');
          else { num(`${p}.creature.armor.front`, a.front, 0, 10); num(`${p}.creature.armor.back`, a.back, 0, 10); num(`${p}.creature.armor.turn`, a.turn, 0.1, 30); }
        }
        if (c.phases !== undefined) {
          if (!Array.isArray(c.phases)) err(`${p}.creature.phases`, 'must be a list of { below, summon? }');
          else (c.phases as unknown[]).forEach((ph, i) => {
            const q = `${p}.creature.phases[${i}]`;
            if (!isObj(ph)) return err(q, 'must be { below, summon? }');
            num(`${q}.below`, ph.below, 0, 1);
            const sm = ph.summon as Record<string, unknown> | undefined;
            if (sm !== undefined && (!isObj(sm) || !isObj(units[sm.type as string]))) err(`${q}.summon`, 'must be { type: a unit id, count }');
            else if (sm) num(`${q}.summon.count`, sm.count, 0, 20);
          });
        }
        if (c.line !== undefined && typeof c.line !== 'boolean') err(`${p}.creature.line`, 'must be true or false');
        if (c.look !== undefined && typeof c.look !== 'string') err(`${p}.creature.look`, 'must be a name');
        if (c.tip !== undefined && (typeof c.tip !== 'string' || !c.tip.trim())) err(`${p}.creature.tip`, 'must be a sentence');
      }
    }
    if (u.cone !== undefined) {
      if (!isObj(u.cone)) err(`${p}.cone`, 'must be { angle, range, near }');
      else {
        const c = u.cone as Record<string, unknown>;
        num(`${p}.cone.angle`, c.angle, 1, 360);
        num(`${p}.cone.range`, c.range, 0, 50);
        num(`${p}.cone.near`, c.near, 0, 50);
      }
    }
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
    num(`${p}.income`, b.income, 0, 1000, true);
    str(`${p}.text`, b.text, true);
    if (b.hatch !== undefined) {
      if (!isObj(b.hatch)) err(`${p}.hatch`, 'must be { every, max, perPoint?, start? }');
      else {
        num(`${p}.hatch.every`, b.hatch.every, 0.05, 600);
        num(`${p}.hatch.max`, b.hatch.max, 1, 200);
        num(`${p}.hatch.perPoint`, b.hatch.perPoint, 0, 200, true);
        num(`${p}.hatch.start`, b.hatch.start, 0, 200, true);
      }
    }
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
  if (s.factions === undefined && mains !== 1) err('buildings', `exactly one building must have "main": true (the HQ); found ${mains}`);
  factionsOk(s.factions, buildings, units, heroes, err);

  if (!Array.isArray(s.startUnits)) err('startUnits', 'must be a list of unit ids');
  else s.startUnits.forEach((t, i) => typeof t === 'string' && isObj(units[t]) ? undefined : err(`startUnits[${i}]`, `unknown unit "${String(t)}"`));

  const statuses = (isObj(s.statuses) ? s.statuses : {}) as unknown as Record<string, Record<string, unknown>>;
  for (const [k, st] of Object.entries(statuses)) {
    const p = `statuses.${k}`;
    if (!isObj(st)) { err(p, 'must be an object'); continue; }
    str(`${p}.name`, st.name);
    str(`${p}.text`, st.text);
    for (const key of ['speedMult', 'damageMult', 'damageTakenMult']) num(`${p}.${key}`, st[key], 0, 10, true);
    num(`${p}.dot`, st.dot, 0, 10000, true);
    for (const key of ['stun', 'root']) if (st[key] !== undefined && typeof st[key] !== 'boolean') err(`${p}.${key}`, 'must be true or false');
  }
  const props = (isObj(s.props) ? s.props : {}) as unknown as Record<string, Record<string, unknown>>;
  for (const [k, pr] of Object.entries(props)) {
    const p = `props.${k}`;
    if (!isObj(pr)) { err(p, 'must be an object'); continue; }
    str(`${p}.name`, pr.name);
    num(`${p}.w`, pr.w, 1, 8);
    num(`${p}.h`, pr.h, 1, 8);
    num(`${p}.hp`, pr.hp, 1);
    if (pr.unbreakable !== undefined && typeof pr.unbreakable !== 'boolean') err(`${p}.unbreakable`, 'must be true or false');
  }
  const grounds = (isObj(s.grounds) ? s.grounds : {}) as unknown as Record<string, Record<string, unknown>>;
  if (s.grounds !== undefined && !isObj(s.grounds)) err('grounds', 'must be an object');
  const hex = (path: string, v: unknown) => { if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) err(path, 'must be a colour like "#a0b1c2"'); };
  for (const [k, gr] of Object.entries(grounds)) {
    const p = `grounds.${k}`;
    if (!isObj(gr)) { err(p, 'must be an object'); continue; }
    str(`${p}.name`, gr.name);
    hex(`${p}.base`, gr.base);
    if (gr.patches !== undefined) {
      if (!Array.isArray(gr.patches) || gr.patches.length > 4) err(`${p}.patches`, 'must be a list of up to 4 colours');
      else gr.patches.forEach((c, i) => hex(`${p}.patches[${i}]`, c));
    }
    if (gr.pattern !== undefined) {
      const pt = gr.pattern as Record<string, unknown>;
      if (!isObj(pt)) err(`${p}.pattern`, 'must be an object');
      else {
        if (!(GROUND_PATTERNS as readonly string[]).includes(pt.kind as string)) err(`${p}.pattern.kind`, `must be one of ${GROUND_PATTERNS.join(', ')}`);
        hex(`${p}.pattern.color`, pt.color);
        if (pt.light !== undefined) hex(`${p}.pattern.light`, pt.light);
        num(`${p}.pattern.size`, pt.size, 0.25, 8, true);
      }
    }
    if (gr.marks !== undefined) {
      if (!Array.isArray(gr.marks) || gr.marks.length > 8) err(`${p}.marks`, 'must be a list of up to 8 marks');
      else gr.marks.forEach((mk, i) => {
        const q = `${p}.marks[${i}]`;
        if (!isObj(mk)) { err(q, 'must be an object'); return; }
        if (!(GROUND_MARKS as readonly string[]).includes(mk.kind as string)) err(`${q}.kind`, `must be one of ${GROUND_MARKS.join(', ')}`);
        hex(`${q}.color`, mk.color);
        num(`${q}.density`, mk.density, 0, 3);
        num(`${q}.size`, mk.size, 0.03, 2, true);
      });
    }
  }
  for (const [k, pr] of Object.entries(props)) {
    if (!isObj(pr) || pr.creep === undefined) continue;
    const c = pr.creep as Record<string, unknown>;
    if (!isObj(c)) { err(`props.${k}.creep`, 'must be an object'); continue; }
    if (typeof c.ground !== 'string' || !grounds[c.ground]) err(`props.${k}.creep.ground`, 'must be a ground in grounds');
    num(`props.${k}.creep.radius`, c.radius, 0.5, 12);
  }

  /** An effect tree: known blocks, numbers or "$key" of the skill's p, known statuses. */
  const effectsOk = (path: string, list: unknown, params: Record<string, unknown>, depth: number): void => {
    if (!Array.isArray(list)) {
      err(path, 'must be a list of effects');
      return;
    }
    if (depth > 6) {
      err(path, 'effects nest too deep (at most 6 levels)');
      return;
    }
    list.forEach((e, i) => {
      const ep = `${path}[${i}]`;
      if (!isObj(e)) {
        err(ep, 'must be an object');
        return;
      }
      const n = (key: string, optional = false, min = 0, max = 1000) => {
        const v = e[key];
        if (v === undefined) {
          if (!optional) err(`${ep}.${key}`, 'is required');
          return;
        }
        if (typeof v === 'string') {
          if (!(v.startsWith('$') && isNum(params[v.slice(1)]))) err(`${ep}.${key}`, `"${v}" must name a number in this skill's "p" (as "$name")`);
          return;
        }
        num(`${ep}.${key}`, v, min, max);
      };
      // A switch is true or false (a string such as "false" would count as on).
      const flag = (key: string) => {
        if (e[key] !== undefined && typeof e[key] !== 'boolean') err(`${ep}.${key}`, 'must be true or false');
      };
      switch (e.do) {
        case 'projectile':
          n('speed', false, 0.1, 200); n('range', true); n('width', true, 0, 5); if (typeof e.pierce !== 'boolean') n('pierce', true, 0, 1);
          effectsOk(`${ep}.onHit`, e.onHit, params, depth + 1);
          if (e.onEnd !== undefined) effectsOk(`${ep}.onEnd`, e.onEnd, params, depth + 1);
          break;
        case 'lob':
          n('speed', false, 0.1, 200);
          effectsOk(`${ep}.onLand`, e.onLand, params, depth + 1);
          break;
        case 'area':
          if (!['circle', 'cone', 'line'].includes(e.shape as string)) err(`${ep}.shape`, 'must be circle, cone or line');
          n('radius', false, 0, 50); n('delay', true, 0, 60); n('structures', true, 0, 10); flag('blocked');
          n('repeat', true, 1, 100); n('every', true, 0.05, 60);
          if (e.shape === 'cone') n('angle', false, 1, 360);
          if (e.shape === 'line') n('width', false, 0.05, 20);
          if (e.at !== undefined && e.at !== 'caster' && e.at !== 'here') err(`${ep}.at`, 'must be "caster" or "here"');
          if (e.who !== undefined && !['enemies', 'allies', 'all'].includes(e.who as string)) err(`${ep}.who`, 'must be enemies, allies or all');
          effectsOk(`${ep}.onHit`, e.onHit, params, depth + 1);
          break;
        case 'damage':
        case 'heal':
          n('amount', false, 0, 100000);
          break;
        case 'knockback':
          n('distance', false, 0, 30); n('time', true, 0.02, 5);
          break;
        case 'status':
          if (typeof e.id !== 'string' || !isObj(statuses[e.id])) err(`${ep}.id`, `must be one of the statuses (${Object.keys(statuses).join(', ') || 'none defined'})`);
          n('duration', false, 0, 120);
          break;
        case 'dash':
          n('distance', false, 0, 30); n('speed', false, 0.1, 200);
          if (e.onEnd !== undefined) effectsOk(`${ep}.onEnd`, e.onEnd, params, depth + 1);
          break;
        default:
          err(`${ep}.do`, 'must be projectile, lob, area, damage, heal, knockback, status or dash');
      }
    });
  };

  // Obstacles that go off when broken (a gas canister): plain numbers, no skill params.
  for (const [k, pr] of Object.entries(props)) if (isObj(pr) && pr.onBreak !== undefined) effectsOk(`props.${k}.onBreak`, pr.onBreak, {}, 0);
  for (const [k, pr] of Object.entries(props)) if (isObj(pr) && pr.nest !== undefined && typeof pr.nest !== 'boolean') err(`props.${k}.nest`, 'must be true or false');
  for (const [k, pr] of Object.entries(props)) if (isObj(pr) && pr.low !== undefined && typeof pr.low !== 'boolean') err(`props.${k}.low`, 'must be true or false');
  for (const [k, pr] of Object.entries(props)) if (isObj(pr) && pr.xp !== undefined) num(`props.${k}.xp`, pr.xp, 0, 10000);
  for (const [k, pr] of Object.entries(props)) {
    if (!isObj(pr) || pr.drop === undefined) continue;
    const d = pr.drop as Record<string, unknown>;
    if (!isObj(d)) { err(`props.${k}.drop`, 'must be { name, upgrade?, heal? }'); continue; }
    str(`props.${k}.drop.name`, d.name);
    num(`props.${k}.drop.upgrade`, d.upgrade, 0, 5, true);
    num(`props.${k}.drop.heal`, d.heal, 0, 1, true);
    if (d.weapons !== undefined) {
      if (!Array.isArray(d.weapons) || !d.weapons.length) err(`props.${k}.drop.weapons`, 'must be a non-empty list of { skill, shots }');
      else (d.weapons as unknown[]).forEach((w, i) => {
        if (!isObj(w) || typeof w.skill !== 'string' || !isObj(skills[w.skill])) return err(`props.${k}.drop.weapons[${i}]`, 'must be { skill: a skill id, shots }');
        num(`props.${k}.drop.weapons[${i}].shots`, w.shots, 1, 1000);
      });
    }
  }

  const KINDS = ['buff', 'strike', 'dash', 'effects'];
  const TARGETS = ['self', 'point', 'unit', 'direction'];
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
    if (sk.weapon !== undefined && typeof sk.weapon !== 'boolean') err(`${p}.weapon`, 'must be true or false');
    if (sk.item !== undefined && typeof sk.item !== 'boolean') err(`${p}.item`, 'must be true or false');
    str(`${p}.anim`, sk.anim, true);
    if (sk.color !== undefined && !(typeof sk.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(sk.color))) err(`${p}.color`, 'must be a colour like "#ff8a3c"');
    if (sk.look !== undefined && sk.look !== 'beam' && sk.look !== 'flame') err(`${p}.look`, 'must be "beam" or "flame"');
    if (sk.kind === 'effects') {
      effectsOk(`${p}.effects`, sk.effects, isObj(sk.p) ? sk.p : {}, 0);
      num(`${p}.windup`, sk.windup, 0, 10, true);
      if (sk.target === 'unit') err(`${p}.target`, 'an effects skill aims at a direction, a point or itself');
    } else if (sk.target === 'direction') err(`${p}.target`, 'only an "effects" skill aims at a direction');
  }

  for (const [k, t] of Object.entries(talents)) {
    const p = `talents.${k}`;
    if (!isObj(t)) {
      err(p, 'must be an object');
      continue;
    }
    str(`${p}.name`, t.name);
    str(`${p}.text`, t.text);
    if (t.once !== undefined && typeof t.once !== 'boolean') err(`${p}.once`, 'must be true or false');
    if (t.hits !== undefined) {
      if (!Array.isArray(t.hits)) err(`${p}.hits`, 'must be a list of { on: skill id, effects }');
      else (t.hits as unknown[]).forEach((hh, i) => {
        const hp = `${p}.hits[${i}]`;
        if (!isObj(hh) || typeof hh.on !== 'string' || !isObj(skills[hh.on])) return err(hp, 'must be { on: a skill id, effects }');
        const sp = (skills[hh.on] as Record<string, unknown>).p;
        effectsOk(`${hp}.effects`, hh.effects, isObj(sp) ? sp : {}, 1);
      });
    }
    if (!Array.isArray(t.mods) || (!t.mods.length && !t.hits)) err(`${p}.mods`, 'must be a list (it may be empty when the talent has hits)');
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
    if (!isObj(h.talents)) err(`${p}.talents`, 'must map levels to two or three talent ids');
    else
      for (const [lv, pair] of Object.entries(h.talents)) {
        if (!/^\d+$/.test(lv)) err(`${p}.talents.${lv}`, 'keys are levels');
        if (!Array.isArray(pair) || pair.length < 2 || pair.length > 3) err(`${p}.talents.${lv}`, 'must be two or three talent ids');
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

/** `factions` and the `faction` tags on buildings and heroes: known ids, one HQ per faction, all the same size. */
function factionsOk(
  f: unknown, buildings: Record<string, unknown>, units: Record<string, unknown>, heroes: Record<string, unknown>,
  err: (path: string, message: string) => void,
): void {
  const tagged = (t: Record<string, unknown>) => Object.entries(t).filter(([, v]) => isObj(v) && v.faction !== undefined) as [string, Record<string, unknown>][];
  if (f === undefined) {
    for (const [k] of tagged(buildings)) err(`buildings.${k}.faction`, 'needs a "factions" table naming it');
    for (const [k] of tagged(heroes)) err(`heroes.${k}.faction`, 'needs a "factions" table naming it');
    return;
  }
  if (!isObj(f) || !Object.keys(f).length) return err('factions', 'must be an object with at least one faction');
  const ids = Object.keys(f);
  for (const [k, fc] of Object.entries(f)) {
    const p = `factions.${k}`;
    if (!/^[a-z][a-z0-9_]*$/.test(k)) err(p, 'ids are lowercase letters, digits and _ (starting with a letter)');
    if (!isObj(fc)) { err(p, 'must be an object'); continue; }
    if (typeof fc.name !== 'string' || !fc.name.trim()) err(`${p}.name`, 'must be a non-empty string');
    if (fc.text !== undefined && typeof fc.text !== 'string') err(`${p}.text`, 'must be a string');
    if (fc.startUnits !== undefined) {
      if (!Array.isArray(fc.startUnits)) err(`${p}.startUnits`, 'must be a list of unit ids');
      else fc.startUnits.forEach((t, i) => (typeof t === 'string' && isObj(units[t]) ? undefined : err(`${p}.startUnits[${i}]`, `unknown unit "${String(t)}"`)));
    }
  }
  for (const [k, v] of [...tagged(buildings).map(([k, v]) => [`buildings.${k}`, v] as const), ...tagged(heroes).map(([k, v]) => [`heroes.${k}`, v] as const)])
    if (typeof v.faction !== 'string' || !ids.includes(v.faction)) err(`${k}.faction`, `must be one of the factions (${ids.join(', ')})`);
  const of = (v: Record<string, unknown>) => (typeof v.faction === 'string' ? v.faction : ids[0]);
  let size: string | null = null;
  for (const id of ids) {
    const hqs = Object.entries(buildings).filter(([, b]) => isObj(b) && b.main && of(b) === id) as [string, Record<string, unknown>][];
    if (hqs.length !== 1) { err(`factions.${id}`, `needs exactly one building with "main": true${id === ids[0] ? '' : ` and "faction": "${id}"`} (its HQ); found ${hqs.length}`); continue; }
    const sz = `${String(hqs[0]![1].w)}x${String(hqs[0]![1].h)}`;
    if (size !== null && sz !== size) err(`buildings.${hqs[0]![0]}`, `every faction's HQ must have the same footprint (${size})`);
    size = sz;
  }
}

/** The factions of a source: its own (buildings and heroes sorted by their `faction`), or one holding everything. */
function compileFactions(src: ContentSource): Content['factions'] {
  const B = src.buildings;
  const ids = src.factions ? Object.keys(src.factions) : ['default'];
  const out: Content['factions'] = {};
  for (const id of ids) {
    const mine = (v: { faction?: string }) => (v.faction ?? ids[0]) === id;
    const f = src.factions?.[id];
    out[id] = {
      name: f?.name ?? src.name,
      hq: Object.keys(B).find((k) => B[k]!.main && mine(B[k]!))!,
      buildings: Object.keys(B).filter((k) => B[k]!.buildable && mine(B[k]!)),
      heroes: Object.keys(src.heroes).filter((k) => mine(src.heroes[k]!)),
      ...(f?.startUnits ? { startUnits: [...f.startUnits] } : {}),
      ...(f?.text ? { text: f.text } : {}),
    };
  }
  return out;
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
      ...(b.hatch ? { hatch: { ...b.hatch, every: ticks(b.hatch.every) } } : {}),
    };
  }
  const skills: Record<string, SkillDef> = {};
  for (const [k, sk] of Object.entries(src.skills)) {
    const p = { ...sk.p };
    // "effects" skills keep seconds in p (their effects turn times into ticks when cast).
    if (sk.kind !== 'effects') {
      if (p.duration !== undefined) p.duration = ticks(p.duration);
      if (p.delay !== undefined) p.delay = ticks(p.delay);
    }
    skills[k] = { ...sk, cooldown: ticks(sk.cooldown), p, ...(sk.effects ? { effects: JSON.parse(JSON.stringify(sk.effects)) } : {}) };
  }
  const talents: Record<string, TalentDef> = {};
  for (const [k, t] of Object.entries(src.talents))
    talents[k] = {
      ...t,
      // A skill's cooldown is ticks once compiled, so a talent's `add` to it is too. Other times
      // of an "effects" skill (its `p`, its windup) stay seconds, like the skill's own numbers.
      mods: t.mods.map((m) =>
        TIME_KEYS.has(m.key) && m.add !== undefined && (src.skills[m.on]?.kind !== 'effects' || m.key === 'cooldown') ? { ...m, add: ticks(m.add) } : { ...m },
      ),
    };
  const r = src.heroRules;
  const factions = compileFactions(src);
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
    statuses: JSON.parse(JSON.stringify(src.statuses ?? {})),
    props: JSON.parse(JSON.stringify(src.props ?? {})),
    grounds: JSON.parse(JSON.stringify(src.grounds ?? {})),
    heroIds: Object.keys(src.heroes),
    factions,
    factionIds: Object.keys(factions),
    hq: factions[Object.keys(factions)[0]!]!.hq,
    hash: hashSource(src),
    source: src,
  };
}
