// The game's music slots (when each plays) and the built-in songs (src/audio/music.ts format).
// The player's own changes (sound editor → 音樂) are kept in this browser and laid over these.
import type { Song } from './music';

export interface MusicSlot {
  id: string;
  name: string;
  /** When it plays, in plain words (shown in the editor, and given to Claude). */
  when: string;
}

export const MUSIC_SLOTS: MusicSlot[] = [
  { id: 'explore', name: '探索', when: '小隊在基地裡走動、附近沒有看到蟲的時候（循環，安靜、緊張但不吵）' },
  { id: 'combat', name: '交戰', when: '看得到蟲、正在打的時候（循環，有節奏、推進感）' },
  { id: 'extract', name: '撤離倒數', when: '炸彈裝好、倒數撤離的時候（循環，急迫）' },
  { id: 'win', name: '任務成功', when: '全員撤離成功（只播一次，短）' },
  { id: 'lose', name: '任務失敗', when: '任務失敗（只播一次，短）' },
];

const bar = (s: string) => s; // (bars are written one per line below, for reading)
const rest = (n: number) => Array(n).fill('.').join(' ');
const hold = (note: string, n: number) => [note, ...Array(n - 1).fill('-')].join(' ');

const kick = { wave: 'sine', freq: 120, slide: 0.3, length: 0.25, gain: 0.9 } as const;
const snare = { wave: 'noise', length: 0.15, gain: 0.45, filter: { type: 'bandpass', freq: 1800, q: 0.9 } } as const;
const hat = { wave: 'noise', length: 0.05, gain: 0.25, filter: { type: 'highpass', freq: 7000 } } as const;

export const DEFAULT_SONGS: Record<string, Song> = {
  explore: {
    bpm: 84, volume: 0.4,
    instruments: {
      pad: { wave: 'triangle', sustain: true, attack: 0.8, gain: 0.35, filter: { type: 'lowpass', freq: 900 } },
      bass: { wave: 'sine', length: 1.2, gain: 0.5 },
      bleep: { wave: 'sine', attack: 0.01, length: 0.6, gain: 0.18, vibrato: { rate: 5, depth: 4 } },
    },
    tracks: [
      { instrument: 'pad', notes: [hold('A2+E3+C4', 16), hold('F2+C3+A3', 16), hold('D2+A2+F3', 16), hold('E2+B2+G#3', 16)].join(' | ') },
      { instrument: 'bass', notes: [bar(`A1 ${rest(7)} A1 ${rest(7)}`), bar(`F1 ${rest(7)} F1 ${rest(7)}`), bar(`D1 ${rest(7)} D1 ${rest(7)}`), bar(`E1 ${rest(7)} E1 ${rest(7)}`)].join(' | ') },
      { instrument: 'bleep', notes: [`${rest(12)} E5 - . .`, rest(16), `${rest(6)} C5 - . . ${rest(6)}`, `${rest(10)} B4 - - . . .`].join(' | ') },
    ],
  },
  combat: {
    bpm: 132, volume: 0.42,
    instruments: {
      kick, snare, hat,
      bass: { wave: 'sawtooth', length: 0.22, gain: 0.4, filter: { type: 'lowpass', freq: 650, q: 3 } },
      stab: { wave: 'square', length: 0.18, gain: 0.16, filter: { type: 'lowpass', freq: 1800 } },
    },
    tracks: [
      { instrument: 'kick', notes: 'x . . . x . . . x . . . x . . x' },
      { instrument: 'snare', notes: '. . . . x . . . . . . . x . . .' },
      { instrument: 'hat', notes: '. . x . . . x . . . x . . . x x' },
      { instrument: 'bass', notes: 'A1 . A1 . A2 . A1 . C2 . A1 . G1 . A1 . | F1 . F1 . F2 . F1 . G1 . G1 . E1 . E2 .' },
      { instrument: 'stab', notes: `A3+C4+E4 ${rest(5)} A3+C4+E4 ${rest(9)} | F3+A3+C4 ${rest(5)} G3+B3+E4 ${rest(9)}` },
    ],
  },
  extract: {
    bpm: 150, volume: 0.45,
    instruments: {
      kick, hat,
      arp: { wave: 'square', length: 0.12, gain: 0.14, filter: { type: 'lowpass', freq: 2400 } },
      siren: { wave: 'triangle', sustain: true, attack: 0.05, gain: 0.2, vibrato: { rate: 6, depth: 6 } },
      bass: { wave: 'sawtooth', length: 0.16, gain: 0.35, filter: { type: 'lowpass', freq: 500, q: 2 } },
    },
    tracks: [
      { instrument: 'kick', notes: 'x . . . x . . . x . . . x . . .' },
      { instrument: 'hat', notes: 'x x x x x x x x x x x x x x x x' },
      { instrument: 'arp', notes: 'A3 C4 E4 A4 A3 C4 E4 A4 A3 C4 E4 A4 A3 C4 E4 A4 | Bb3 D4 F4 Bb4 Bb3 D4 F4 Bb4 G3 B3 D4 G4 G#3 B3 E4 G#4' },
      { instrument: 'siren', notes: `${hold('A4', 8)} ${hold('D5', 8)} | ${hold('A4', 8)} ${hold('E5', 8)}` },
      { instrument: 'bass', notes: 'A1 . A1 A1 . A1 A1 . A1 . A1 A1 . A1 A2 . | Bb1 . Bb1 Bb1 . Bb1 Bb1 . G1 . G1 G1 E1 . E1 .' },
    ],
  },
  win: {
    bpm: 112, volume: 0.5, loop: false,
    instruments: {
      lead: { wave: 'square', sustain: true, gain: 0.2, filter: { type: 'lowpass', freq: 3000 }, vibrato: { rate: 5, depth: 3 } },
      pad: { wave: 'triangle', sustain: true, attack: 0.2, gain: 0.3 },
      kick,
    },
    tracks: [
      { instrument: 'lead', notes: `C4 . E4 . G4 . C5 - - - - - E5 ${hold('-', 11)}` },
      { instrument: 'pad', notes: `${rest(6)} ${hold('C3+G3+E4', 18)}` },
      { instrument: 'kick', notes: `x ${rest(5)} x ${rest(17)}` },
    ],
  },
  lose: {
    bpm: 66, volume: 0.45, loop: false,
    instruments: {
      lead: { wave: 'triangle', sustain: true, attack: 0.05, gain: 0.3, vibrato: { rate: 4, depth: 3 } },
      pad: { wave: 'sawtooth', sustain: true, attack: 0.6, gain: 0.18, filter: { type: 'lowpass', freq: 700 } },
    },
    tracks: [
      { instrument: 'lead', notes: `${hold('E4', 4)} ${hold('D4', 4)} ${hold('C4', 4)} ${hold('B3', 12)}` },
      { instrument: 'pad', notes: `${hold('A2+E3+C4', 12)} ${hold('E2+B2+G#3', 12)}` },
    ],
  },
};
