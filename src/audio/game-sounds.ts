// Sounds for what happens on screen, worked out from the observation alone (so a sound never
// tells you more than you can see), louder and more centred the nearer it is to your hero.
import type { Observation, ObsUnit } from '../sim/index';
import { SLOTS } from './sounds';
import { isMuted, soundFor } from './store';
import { play } from './synth';

const KNOWN = new Set(SLOTS.map((s) => s.id));
/** The thing a skill's area going off sounds like (the cast has its own sound). */
const AREA_SOUND: Record<string, string> = { frag: 'frag_boom', acid_spit: 'acid_splash', bloat_pop: 'bloat_boom', bloat_burst: 'bloat_boom', maul_slam: 'maul_hit', maul_stomp: 'maul_hit', rot_shell: 'acid_splash' };

export class GameSounds {
  /** Sounds come from the observation a step at a time; call after each step. */
  update(obs: Observation, prev: Observation | null, me: { x: number; y: number } | null): void {
    if (isMuted() || !prev) return;
    const at = (x: number, y: number, key: string, gap = 0.04, k = 1) => {
      const id = key;
      if (!KNOWN.has(id)) return;
      let volume = k, pan = 0;
      if (me) {
        const dx = x - me.x, dy = y - me.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        volume = k * Math.max(0, Math.min(1, 1 - (d - 6) / 18));
        pan = Math.max(-0.8, Math.min(0.8, dx / 14));
      }
      play(soundFor(id), { volume, pan, key: id, gap });
    };
    const flat = (id: string, gap = 0.2) => play(soundFor(id), { key: id, gap });
    const myHero = obs.hero?.unitId ?? undefined;
    const foes = new Set(obs.units.filter((u) => !obs.allies.includes(u.owner)).map((u) => u.id));
    for (const e of obs.events) {
      if (e.fx === 'cast' && e.skill) at(e.x1, e.y1, e.skill, e.skill === 'assault_rifle' ? 0.06 : 0.08);
      else if (e.fx === 'area' && e.skill && AREA_SOUND[e.skill]) at(e.x1, e.y1, AREA_SOUND[e.skill]!, 0.15, e.skill === 'acid_spit' ? 0.6 : 1);
      // Your own shots landing in a bug: a short wet thud (so you feel each hit).
      else if (e.fx === 'impact' && myHero !== undefined && e.shooterId === myHero && e.targetId && foes.has(e.targetId)) at(e.x2, e.y2, 'bug_hit', 0.045);
    }
    // A blast of yours (the shotgun's cone) that hurt bugs: one thud for the lot.
    if (obs.events.some((e) => e.fx === 'area' && e.shooterId === myHero && e.shape === 'cone')) {
      const was = new Map(prev.units.map((u) => [u.id, u.hp]));
      const hurt = obs.units.find((u) => foes.has(u.id) && (was.get(u.id) ?? u.hp) > u.hp);
      if (hurt) at(hurt.x, hurt.y, 'bug_hit', 0.045);
    }
    // Deaths: a unit gone while its spot is still in sight (not one that just walked off).
    const now = new Map(obs.units.map((u) => [u.id, u]));
    const w = obs.map.width;
    for (const u of prev.units) {
      if (now.has(u.id) || obs.allies.includes(u.owner)) continue;
      const tile = Math.floor(u.y) * w + Math.floor(u.x);
      if (obs.vision[tile] === 2) at(u.x, u.y, 'bug_death', 0.05);
    }
    // Obstacles broken where you can see them (a hive, a gas canister, a crate).
    const left = new Set(obs.props.map((p) => p.id));
    for (const p of prev.props) {
      if (left.has(p.id) || p.type === 'door') continue; // doors opening have their own sound
      const cx = p.tx + p.w / 2, cy = p.ty + p.h / 2;
      if (obs.vision[Math.floor(cy) * w + Math.floor(cx)] !== 2) continue;
      at(cx, cy, p.type === 'hive' ? 'hive_break' : p.type === 'gas' ? 'gas_boom' : 'prop_break', 0.1);
    }
    // Your hero hurt.
    const mine = (o: Observation): ObsUnit | undefined => o.hero?.unitId != null ? o.units.find((u) => u.id === o.hero!.unitId) : undefined;
    const h1 = mine(obs), h0 = mine(prev);
    if (h1 && h0 && h1.hp < h0.hp - 2) flat('hero_hit', 0.25);
    // A lane game (v0.63; it borrows sounds until it has its own): a tower's shot, a building falling, the end.
    const L = obs.lanes, PL = prev.lanes;
    if (L && PL) {
      for (const e of obs.events) if (!e.fx && !e.blast && L.structures.some((st) => st.id === e.shooterId)) at(e.x1, e.y1, 'rot_shell', 0.2, 0.7);
      for (const st of L.structures) if (!st.standing && PL.structures.find((x) => x.id === st.id)?.standing) at(st.x, st.y, 'hive_break', 0.1);
      if (L.winner !== undefined && PL.winner === undefined) flat(L.winner === L.side ? 'win' : 'lose');
      if (obs.hero && prev.hero && obs.hero.respawnIn !== null && prev.hero.respawnIn === null) flat('hero_down');
    }
    const m = obs.mission, pm = prev.mission;
    if (m && pm) {
      if (m.returning.some((r) => !pm.returning.some((x) => x.player === r.player))) flat('hero_down');
      if (pm.phase === 'door' && m.phase === 'bomb') flat('door_open');
      if (pm.phase === 'bomb' && m.phase === 'extract') flat('bomb_armed');
      if (m.phase === 'extract' && m.bombIn !== null && pm.bombIn !== null && Math.ceil(m.bombIn) < Math.ceil(pm.bombIn) && m.bombIn <= 10) flat('countdown', 0.5);
      if (m.phase === 'won' && pm.phase !== 'won') flat('win');
      if (m.phase === 'lost' && pm.phase !== 'lost') flat('lose');
      if (m.hunter && pm.hunter && pm.hunter.comesIn !== null && m.hunter.comesIn === null) flat('hunter_roar', 1);
    }
  }
}
