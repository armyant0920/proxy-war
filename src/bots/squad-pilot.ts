// A stand-in for the person leading a squad (v0.60; for measuring and tests, not for play): it
// only does what a hand on the sticks does — turns to the nearest bug it sees and fires (the
// short gun up close, else the long one), rolls away when one is on top of it, takes the first
// upgrade offered, and walks to the way out when it is time. Works from an observation, like
// any agent.
import type { Command, Observation } from '../sim/index';

/** The stand-in leader's commands for now (give them every couple of ticks). */
export function pilotCommands(obs: Observation): Command[] {
  const me = obs.units.find((u) => u.id === obs.hero?.unitId);
  const out: Command[] = [];
  if (obs.hero?.talentChoice?.length) out.push({ type: 'chooseTalent', option: 0 });
  if (!me || me.downed) return out;
  const foes = obs.units.filter((u) => !obs.allies.includes(u.owner) && u.hp > 0 && !u.burrowed);
  let near: (typeof foes)[number] | undefined, nd = Infinity;
  for (const f of foes) { const d = Math.hypot(f.x - me.x, f.y - me.y); if (d < nd) { nd = d; near = f; } }
  const exit = obs.mission?.phase === 'extract' ? obs.mission.objectives.find((o) => o.kind === 'extract') : undefined;
  let dx = 0, dy = 0;
  if (exit) { const l = Math.hypot(exit.x - me.x, exit.y - me.y); if (l > 1.5) { dx = (exit.x - me.x) / l; dy = (exit.y - me.y) / l; } }
  const ax = near ? (near.x - me.x) / (nd || 1) : dx, ay = near ? (near.y - me.y) / (nd || 1) : dy;
  out.push({ type: 'steer', unitIds: [me.id], dx, dy, ...(ax || ay ? { ax, ay } : {}), autoFire: false });
  if (near && nd < 1.6 && obs.hero!.rollIn === 0) out.push({ type: 'roll', dx: -ax, dy: -ay });
  // Its guns, by what they are (data): the short one up close, else the long one.
  const guns = obs.hero!.skills.map((k, slot) => ({ k, slot })).filter((g) => obs.content.skills[g.k.id]?.weapon && g.k.target !== 'point' && g.k.readyIn === 0 && !g.k.reloadIn);
  const short = guns.filter((g) => g.k.range < 6 && nd <= g.k.range * 0.8)[0];
  const long = guns.filter((g) => nd <= g.k.range).sort((a, b) => b.k.range - a.k.range)[0];
  const gun = short ?? long;
  if (near && gun) out.push({ type: 'useSkill', slot: gun.slot, x: near.x, y: near.y });
  return out;
}

