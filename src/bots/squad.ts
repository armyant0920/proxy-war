// The squad's scripted plan for a mission (M7): who works which mission spot and who covers
// whom. Stands in for AI teammates' judgement until Claude does it (stage 6), and plays whole
// missions in tests. Works only from an observation, like any agent, and gives one seat's
// commands; the game's instincts do the moment-to-moment fighting.
import type { Command, Observation, ObsObjective, ObsUnit } from '../sim/index';

/** Tiles: enemies this close to a mission spot are dealt with before working it. */
const CLEAR = 8;
/** How far a spare teammate goes for supplies on the ground (tiles). */
const LOOT = 12;
/** How far round a hunted target the squad spreads (tiles). */
const HUNT_RING = 4;

const d2 = (a: { x: number; y: number }, b: { x: number; y: number }) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);

/**
 * Nothing solid between two points: no rock and no door (sampled every half tile). An enemy
 * behind a closed door or a wall is no danger to a mission spot (it cannot be fought from there either).
 */
function open(obs: Observation, a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  const W = obs.map.width;
  const doors = obs.props.filter((p) => p.hp > 0 && obs.content.props[p.type]?.unbreakable);
  const n = Math.ceil(Math.sqrt(d2(a, b)) * 2);
  for (let i = 1; i < n; i++) {
    const x = a.x + ((b.x - a.x) * i) / n, y = a.y + ((b.y - a.y) * i) / n;
    const tx = Math.floor(x), ty = Math.floor(y);
    if (obs.map.terrain[ty * W + tx] !== 0) return false;
    if (doors.some((p) => tx >= p.tx && tx < p.tx + p.w && ty >= p.ty && ty < p.ty + p.h)) return false;
  }
  return true;
}

/** Each squad seat's hero (alive), in seat order. */
function heroes(obs: Observation): Map<number, ObsUnit> {
  const out = new Map<number, ObsUnit>();
  for (const u of obs.units) if (obs.mission?.squad.includes(u.owner) && obs.content.units[u.type]?.hero && u.hp > 0) out.set(u.owner, u);
  return out;
}

/**
 * The job for each seat right now: work a mission spot, guard someone's spot, or head out.
 * Same answer for every seat that asks (each seat's agent can run this on its own view).
 * `humans`: seats played by people — never given a job, but counted as covering where they are.
 */
/** Spots a hero is sent to work (see the sim's interact command). */
const WORKED = new Set(['switch', 'bomb', 'cargo', 'sample']);

/** A spot `r` tiles from `o`, a different side for each of the squad (i: 0..3). */
function around(o: { x: number; y: number }, i: number, r: number): { x: number; y: number } {
  const side = [[1, 0], [-1, 0], [0, 1], [0, -1]][i % 4]!;
  return { x: o.x + side[0]! * r, y: o.y + side[1]! * r };
}

/**
 * Who goes to get each downed teammate up (v0.58.1): for each one (the one with least time
 * first), the nearest teammate who is up, not a person and not carrying cargo. Seat → where.
 */
export function reviveTargets(obs: Observation, humans: number[]): Map<number, { x: number; y: number }> {
  const out = new Map<number, { x: number; y: number }>();
  const hs = heroes(obs);
  const carrying = new Set((obs.mission?.objectives ?? []).filter((o) => o.kind === 'cargo' && o.carrier).map((o) => o.carrier!));
  const down = [...hs.values()].filter((u) => u.downed).sort((a, b) => a.downed!.in - b.downed!.in);
  for (const u of down) {
    let best = -1;
    for (const [p, h] of hs) {
      if (h.downed || humans.includes(p) || out.has(p) || carrying.has(h.id)) continue;
      if (best < 0 || d2(h, u) < d2(hs.get(best)!, u) - 1e-9) best = p;
    }
    if (best >= 0) out.set(best, { x: u.x, y: u.y });
  }
  return out;
}

/**
 * A squad level reached (or supplies taken): a teammate takes an upgrade on its own, whatever
 * it was told (the one it has fewest of; ties: the first offered). People choose their own.
 */
export function upgradeCommand(obs: Observation, seat: number, humans: number[]): Command | null {
  const offers = obs.hero?.talentChoice;
  if (!offers?.length || humans.includes(seat)) return null;
  const had = (t: string) => obs.hero!.talents.filter((x) => x === t).length;
  let best = 0;
  offers.forEach((t, i) => { if (had(t) < had(offers[best]!)) best = i; });
  return { type: 'chooseTalent', option: best };
}

type Job = { work?: ObsObjective; guard?: { x: number; y: number }; go?: { x: number; y: number }; follow?: boolean };

export function squadPlan(obs: Observation, humans: number[] = []): Map<number, Job> {
  const plan = new Map<number, Job>();
  const m = obs.mission;
  if (!m) return plan;
  const hs = heroes(obs);
  const active = m.objectives.filter((o) => o.active);
  // A teammate down: the nearest of the rest goes to get it up, before anything else (v0.58.1).
  for (const [p, at] of reviveTargets(obs, humans)) plan.set(p, { go: at });
  const free = [...hs.keys()].filter((p) => !humans.includes(p) && !hs.get(p)!.downed && !plan.has(p));
  if (m.phase === 'extract') {
    const exit = active.find((o) => o.kind === 'extract') ?? m.objectives.find((o) => o.kind === 'extract')!;
    for (const p of free) plan.set(p, { go: { x: exit.x, y: exit.y } });
    return plan;
  }
  // Just staying alive (v0.60): with the person leading; with nobody leading, together where they started.
  const surv = active.find((o) => o.kind === 'survive');
  if (surv) {
    const lead = humans.map((p) => hs.get(p)).find((u) => u && !u.downed);
    free.forEach((p, i) => plan.set(p, lead ? { follow: true } : { guard: around(surv, i, 2) }));
    return plan;
  }
  // Hold a zone, bring down a target: everyone there, fighting (spread a little around the spot).
  const all = active.find((o) => o.kind === 'hold' || o.kind === 'hunt');
  if (all) {
    // A hunt: from four sides (a big one with a hard front can only face one of them).
    free.forEach((p, i) => plan.set(p, { guard: around(all, i, all.kind === 'hold' ? Math.min(1.5, all.radius / 2) : HUNT_RING) }));
    return plan;
  }
  // Carrying cargo: the carrier heads for the drop; the others work the rest or cover it.
  const drop = active.find((o) => o.kind === 'drop');
  const carried = active.filter((o) => o.kind === 'cargo' && o.carrier);
  for (const o of carried) {
    const p = [...hs.values()].find((u) => u.id === o.carrier)?.owner;
    if (p !== undefined && drop && free.includes(p)) plan.set(p, { go: { x: drop.x, y: drop.y } });
  }
  const jobs = active.filter((o) => WORKED.has(o.kind) && !(o.kind === 'cargo' && o.carrier));
  if (!jobs.length && carried.length) {
    let i = 0;
    for (const p of free) if (!plan.has(p)) plan.set(p, { guard: around(carried[0]!, i++, 1.5) });
    return plan;
  }
  // Workers: for each job, the nearest free hero (a person already standing on it counts).
  const workers = new Map<number, number>();
  for (const o of jobs) {
    const human = humans.find((p) => hs.get(p) && d2(hs.get(p)!, o) <= o.radius * o.radius);
    if (human !== undefined) { workers.set(o.id, human); continue; }
    let best = -1, bd = Infinity;
    for (const p of free) {
      if ([...workers.values()].includes(p) || plan.has(p)) continue;
      const d = d2(hs.get(p)!, o);
      if (d < bd - 1e-9) { best = p; bd = d; }
    }
    if (best >= 0) { workers.set(o.id, best); plan.set(best, { work: o }); }
  }
  // The rest cover the workers, spread over the jobs — but a person not on a job is not left
  // alone: the spare teammate nearest to them sticks with them (its instincts keep it close).
  const busy = new Set(workers.values());
  let helpers = free.filter((p) => !busy.has(p) && !plan.has(p));
  const lead = humans.map((p) => hs.get(p)).find((u) => u && ![...workers.values()].includes(u.owner));
  if (lead && helpers.length) {
    let best = helpers[0]!;
    for (const p of helpers) if (d2(hs.get(p)!, lead) < d2(hs.get(best)!, lead) - 1e-9) best = p;
    plan.set(best, { follow: true });
    helpers = helpers.filter((p) => p !== best);
  }
  // Supplies lying near a spare teammate: it fetches them (the nearest one to each, once).
  const loot = [...(m.pickups ?? [])];
  helpers.forEach((p, i) => {
    const h0 = hs.get(p)!;
    let near = -1;
    // (Not a first-aid kit while unhurt: it would stand on it without taking it.)
    const useful = (x: { kind: string }) => { const d = obs.content.props[x.kind]?.drop; return !(d?.heal && !d.upgrade && !d.weapons?.length && h0.hp >= h0.maxHp); };
    loot.forEach((x, j) => { if (useful(x) && d2(h0, x) <= LOOT * LOOT && (near < 0 || d2(h0, x) < d2(h0, loot[near]!) - 1e-9)) near = j; });
    if (near >= 0) { const x = loot.splice(near, 1)[0]!; plan.set(p, { go: { x: x.x, y: x.y } }); return; }
    const o = jobs[i % Math.max(1, jobs.length)];
    if (!o) return;
    // A little off the spot, on the side it comes from (not on top of the worker).
    const h = hs.get(p)!;
    const l = Math.sqrt(d2(h, o)) || 1;
    const k = Math.min(2, l) / l;
    plan.set(p, { guard: { x: o.x + (h.x - o.x) * k, y: o.y + (h.y - o.y) * k } });
  });
  return plan;
}

/** The commands seat `seat` should give its hero now (nothing if it is already on the job). */
export function squadCommands(obs: Observation, seat: number, humans: number[] = []): Command[] {
  const up = upgradeCommand(obs, seat, humans);
  if (up) return [up];
  const job = squadPlan(obs, humans).get(seat);
  const me = heroes(obs).get(seat);
  if (!job || !me) return [];
  const o = me.order;
  if (o?.type === 'dodge') return []; // stepping out of a blast: the plan waits
  if (job.work) {
    // Enemies in sight near the spot: clear them first (getting hit stops the work anyway).
    const w = job.work;
    const danger = obs.units.some((u) => u.hp > 0 && !obs.allies.includes(u.owner) && d2(u, w) <= CLEAR * CLEAR && open(obs, u, w));
    if (danger) {
      if (o?.type === 'guard' && !o.auto && d2(o, w) < 4) return [];
      return [{ type: 'guard', unitIds: [me.id], x: w.x, y: w.y }];
    }
    if (o?.type === 'interact' && o.objectiveId === w.id) return [];
    return [{ type: 'interact', objectiveId: w.id }];
  }
  if (job.guard) {
    if (o?.type === 'guard' && !o.auto && d2(o, job.guard) < 4) return [];
    return [{ type: 'guard', unitIds: [me.id], x: job.guard.x, y: job.guard.y }];
  }
  if (job.follow) {
    // Back to its instincts (they keep it with the leader).
    if (!o || o.type === 'idle' || (o.type === 'guard' && o.auto)) return [];
    return [{ type: 'stop', unitIds: [me.id] }];
  }
  if (job.go) {
    if (o?.type === 'move' && d2(o, job.go) < 1) return [];
    if (d2(me, job.go) < 1) return [];
    return [{ type: 'move', unitIds: [me.id], x: job.go.x, y: job.go.y }];
  }
  return [];
}
