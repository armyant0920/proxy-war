// A stand-in for the person playing a lane game's hero (v0.63; for measuring and tests, not for
// play): it does what hands on the controls do. It walks with its side's troops on a lane (the
// same plan a scripted hero pushes by), turns to the nearest enemy and fires its rifle by hand,
// locks onto the building its troops are under, throws its skills at enemy heroes and crowds,
// goes home when badly hurt, and takes the first
// talent offered. Works from an observation, like any agent.
import type { Command, Observation } from '../sim/index';
import { heroReach, meleePrey, ownLane, pushPlan } from './lane-orders';

/** What the stand-in remembers between looks: whether it is on its way home to mend. */
export interface PilotMemory { mending?: boolean }

/** The stand-in's commands for now (give them every couple of ticks). */
export function lanePilotCommands(obs: Observation, mem: PilotMemory = {}): Command[] {
  const L = obs.lanes, H = obs.hero;
  const out: Command[] = [];
  if (!L || !H) return out;
  if (H.talentChoice?.length) out.push({ type: 'chooseTalent', option: 0 });
  const me = obs.units.find((u) => u.id === H.unitId);
  if (!me) return out;
  const share = me.hp / me.maxHp;
  if (share < 0.3) mem.mending = true;
  else if (share > 0.85) mem.mending = false;
  const plan = mem.mending ? { ...L.sides[L.side]!.spawn, lock: undefined } : pushPlan(obs, L, ownLane(L, obs.playerId), me, 0);
  const foes = obs.units.filter((u) => !obs.allies.includes(u.owner) && u.hp > 0);
  let near: (typeof foes)[number] | undefined, nd = Infinity;
  for (const f of foes) { const d = Math.hypot(f.x - me.x, f.y - me.y); if (d < nd) { nd = d; near = f; } }
  // Walking: to the spot by the game's own path-finding (a person finds their way round a fort
  // without thinking; a straight line would stick on it). Standing: facing what it shoots at.
  // One that fights hand to hand walks up to the nearest enemy by its spot (not under a tower its troops are not in).
  const reach = heroReach(obs), melee = reach < 4;
  const prey = melee && !mem.mending && plan.lock === undefined ? meleePrey(obs, L, me, plan) : undefined;
  if (prey && Math.hypot(prey.x - me.x, prey.y - me.y) > reach * 0.7) { plan.x = prey.x; plan.y = prey.y; }
  const gl = Math.hypot(plan.x - me.x, plan.y - me.y);
  const o = me.order;
  if (gl > 1.5) {
    if (!(o?.type === 'move' && Math.hypot(o.x - plan.x, o.y - plan.y) < 1.5)) out.push({ type: 'move', unitIds: [me.id], x: plan.x, y: plan.y });
  } else if (o?.type !== 'steer' || near) out.push({ type: 'steer', unitIds: [me.id], dx: 0, dy: 0, ...(near ? { ax: (near.x - me.x) / (nd || 1), ay: (near.y - me.y) / (nd || 1) } : {}), autoFire: false });
  const ax = near ? (near.x - me.x) / (nd || 1) : 0, ay = near ? (near.y - me.y) / (nd || 1) : 0;
  if (plan.lock !== undefined && me.lock?.id !== plan.lock) out.push({ type: 'target', targetId: plan.lock });
  if (!near) return out;
  const isHero = !!obs.content.units[near.type]?.hero;
  const crowd = foes.filter((f) => Math.hypot(f.x - near!.x, f.y - near!.y) <= 2.4).length;
  // Its skills by what they are (data): thrown ones at a hero or a crowd, a blast up close, the long shot at a hero; else the rifle.
  for (const [slot, k] of H.skills.entries()) {
    const def = obs.content.skills[k.id];
    if (!def || !k.unlocked || k.readyIn > 0 || nd > k.range) continue;
    // Its own way of moving: toward an enemy hero for one that fights hand to hand, away when hurt for one that shoots.
    if (def.effects?.some((e) => e.do === 'dash')) {
      if (melee ? isHero && nd > reach + 0.5 : share < 0.5 && nd < 3.5) { out.push({ type: 'useSkill', slot, x: me.x + (melee ? ax : -ax) * k.range, y: me.y + (melee ? ay : -ay) * k.range }); break; }
      continue;
    }
    const use = def.weapon || (def.target === 'point' ? isHero || crowd >= 3 : def.windup && k.range > 8 ? isHero : nd <= k.range * 0.85 && (isHero || crowd >= 2));
    if (use) { out.push({ type: 'useSkill', slot, x: near.x, y: near.y }); break; }
  }
  return out;
}
