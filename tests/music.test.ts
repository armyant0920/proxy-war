import { describe, expect, it } from 'vitest';
import { checkSong, noteHz, songSeconds, songSteps, tokens } from '../src/audio/music';
import { DEFAULT_SONGS, MUSIC_SLOTS } from '../src/audio/songs';
import { GameMusic } from '../src/audio/game-music';
import { createMission, observe, CREATURE_SEAT } from '../src/sim/index';
import { HIVE_LEVEL, SQUAD_CONTENT } from '../src/content/squad';

describe('music (v0.45)', () => {
  it('notes and steps', () => {
    expect(noteHz('A4')).toBeCloseTo(440);
    expect(noteHz('C4')).toBeCloseTo(261.63, 1);
    expect(noteHz('Bb2')).toBeCloseTo(116.54, 1);
    expect(noteHz('H2')).toBeNull();
    expect(tokens('A3 - . | x  C4+E4')).toEqual(['A3', '-', '.', 'x', 'C4+E4']);
  });

  it('every slot has a built-in song, and every built-in song is valid', () => {
    for (const s of MUSIC_SLOTS) {
      const song = DEFAULT_SONGS[s.id]!;
      expect(song, s.id).toBeTruthy();
      expect(checkSong(song), s.id).toEqual([]);
      expect(songSeconds(song)).toBeGreaterThan(2);
    }
    // Loops are whole bars; the win and the loss play once.
    for (const id of ['explore', 'combat', 'extract']) expect(songSteps(DEFAULT_SONGS[id]!) % 16).toBe(0);
    expect(DEFAULT_SONGS.win!.loop).toBe(false);
  });

  it('a bad song is explained in plain words', () => {
    const errs = checkSong({ bpm: 400, instruments: { a: { wave: 'piano' } }, tracks: [{ instrument: 'b', notes: 'C4 Q9 -' }] });
    expect(errs.join('|')).toMatch(/bpm/);
    expect(errs.join('|')).toMatch(/樂器 a的 wave/);
    expect(errs.join('|')).toMatch(/instrument「b」/);
    expect(errs.join('|')).toMatch(/看不懂「Q9」/);
  });

  it('picks exploring, fighting (a creature seen close lately), the countdown, the end', () => {
    const s = createMission(HIVE_LEVEL, SQUAD_CONTENT, 1, [0]);
    const obs = observe(s, 0);
    const me = s.units.find((u) => u.id === s.players[0]!.hero!.unitId)!;
    const quiet = { ...obs, units: obs.units.filter((u) => u.owner !== CREATURE_SEAT) };
    expect(GameMusic.pick(quiet, me, 10, -Infinity).id).toBe('explore');
    const bug = { ...quiet.units[0]!, id: 999, owner: CREATURE_SEAT, x: me.x + 3, y: me.y, hp: 50 };
    const vision = obs.vision.slice();
    vision[Math.floor(bug.y) * obs.map.width + Math.floor(bug.x)] = 2;
    const fight = GameMusic.pick({ ...quiet, units: [...quiet.units, bug], vision }, me, 10, -Infinity);
    expect(fight).toEqual({ id: 'combat', lastFight: 10 });
    expect(GameMusic.pick(quiet, me, 13, 10).id).toBe('combat'); // lingers a while
    expect(GameMusic.pick(quiet, me, 17, 10).id).toBe('explore');
    expect(GameMusic.pick({ ...quiet, mission: { ...quiet.mission!, phase: 'extract' } }, me, 17, 10).id).toBe('extract');
    expect(GameMusic.pick({ ...quiet, mission: { ...quiet.mission!, phase: 'won' } }, me, 17, 10).id).toBe('win');
  });
});
