// Background music for a squad mission, picked from the observation alone: exploring, fighting
// (a creature seen near the squad lately), the countdown to get out, then a win or a loss.
// Songs cross-fade; music has its own on/off (in the top bar) apart from the sound effects.
import type { Observation } from '../sim/index';
import { SongPlayer, type Song } from './music';
import { isMusicOff, songFor } from './store';
import { noiseBuffer, runningContext } from './synth';

/** Seconds of fight music after the last creature seen near the squad. */
const FIGHT_LINGER = 6;
/** Tiles: a creature this close to your hero (and seen) means a fight. */
const FIGHT_NEAR = 12;

export class GameMusic {
  private cur: { id: string; p: SongPlayer } | null = null;
  private lastFight = -Infinity;

  /** Which song fits now ('' for none). */
  static pick(obs: Observation, me: { x: number; y: number } | null, nowSec: number, lastFight: number): { id: string; lastFight: number } {
    const m = obs.mission;
    if (m?.phase === 'won') return { id: 'win', lastFight };
    if (m?.phase === 'lost') return { id: 'lose', lastFight };
    if (m?.phase === 'extract') return { id: 'extract', lastFight };
    const w = obs.map.width;
    const near = me && obs.units.some((u) => !obs.allies.includes(u.owner) && u.hp > 0 && obs.vision[Math.floor(u.y) * w + Math.floor(u.x)] === 2
      && (u.x - me.x) * (u.x - me.x) + (u.y - me.y) * (u.y - me.y) <= FIGHT_NEAR * FIGHT_NEAR);
    const lf = near ? nowSec : lastFight;
    return { id: nowSec - lf < FIGHT_LINGER ? 'combat' : 'explore', lastFight: lf };
  }

  update(obs: Observation, me: { x: number; y: number } | null): void {
    if (isMusicOff()) { this.stop(0.5); return; }
    const c = runningContext();
    if (!c) return;
    const r = GameMusic.pick(obs, me, c.currentTime, this.lastFight);
    this.lastFight = r.lastFight;
    if (this.cur?.id === r.id) return;
    const song = songFor(r.id);
    this.stop(1.5);
    if (!song) return;
    this.cur = { id: r.id, p: new SongPlayer(c, noiseBuffer(c), song, c.destination, song.loop === false ? 0 : 1.5) };
  }

  stop(fade = 0.8): void {
    this.cur?.p.stop(fade);
    this.cur = null;
  }
}

/** Play one song now (the editor's preview); returns its player, or null with no sound yet. */
export function preview(song: Song): SongPlayer | null {
  const c = runningContext();
  return c ? new SongPlayer(c, noiseBuffer(c), song, c.destination) : null;
}
