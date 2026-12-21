// Music as data: a song is a few instruments (a wave, an envelope, an optional filter) and a few
// tracks of notes written as text, one token per step ("C4", "A3+C4+E4", "x" a hit, "-" hold,
// "." rest). Synthesised in the browser while it plays, like the sound effects; no audio files.
import type { Wave } from './recipe';

export interface Instrument {
  wave: Wave;
  /** 0..1 (default 0.5). */
  gain?: number;
  /** Seconds to full loudness (default 0.01). */
  attack?: number;
  /** Hold the note at full loudness until near its end (pads, leads); otherwise it fades from the start (plucks, drums). */
  sustain?: boolean;
  /** Seconds: no note of it lasts longer than this (drums, plucks). */
  length?: number;
  /** Hz: the pitch of an "x" hit (drums). */
  freq?: number;
  /** The pitch slides to this many times its start over the note (a kick drum: 0.3). */
  slide?: number;
  filter?: { type: 'lowpass' | 'highpass' | 'bandpass'; freq: number; q?: number };
  vibrato?: { rate: number; depth: number };
}

export interface Song {
  /** Beats per minute. */
  bpm: number;
  /** Steps per beat (default 4: each token is a sixteenth note in 4/4). */
  steps?: number;
  /** 0..1 (default 0.5). */
  volume?: number;
  /** Plays round and round (default true); false: once (a win or a loss). */
  loop?: boolean;
  instruments: Record<string, Instrument>;
  /** Each track plays one instrument; a shorter track repeats to fill the longest. */
  tracks: { instrument: string; notes: string; volume?: number }[];
}

const WAVES: Wave[] = ['sine', 'square', 'sawtooth', 'triangle', 'noise'];
const NOTE = /^([A-Ga-g])([#b]?)(-?\d)$/;
const SEMI: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** "A4" → 440 Hz; null if it is not a note. */
export function noteHz(t: string): number | null {
  const m = NOTE.exec(t);
  if (!m) return null;
  const midi = (Number(m[3]) + 1) * 12 + SEMI[m[1]!.toLowerCase()]! + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** A track's steps ("|" between bars is only for reading). */
export function tokens(notes: string): string[] {
  return notes.split(/\s+/).filter((t) => t && t !== '|');
}

/** How many steps the song is (its longest track). */
export function songSteps(s: Song): number {
  return Math.max(1, ...s.tracks.map((t) => tokens(t.notes).length));
}

/** Seconds the song lasts once through. */
export function songSeconds(s: Song): number {
  return (songSteps(s) * 60) / s.bpm / (s.steps ?? 4);
}

/** Problems with a song, in plain Chinese (empty: fine). */
export function checkSong(x: unknown): string[] {
  const out: string[] = [];
  const num = (v: unknown, lo: number, hi: number, what: string, optional = true) => {
    if (v === undefined && optional) return;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) out.push(`${what} 要在 ${lo}～${hi} 之間`);
  };
  if (!x || typeof x !== 'object') return ['不是一首曲子'];
  const s = x as Song;
  num(s.bpm, 40, 220, 'bpm', false);
  num(s.steps, 1, 8, 'steps');
  num(s.volume, 0, 1, '音量');
  if (s.loop !== undefined && typeof s.loop !== 'boolean') out.push('loop 要是 true 或 false');
  if (!s.instruments || typeof s.instruments !== 'object') return [...out, '要有 instruments（樂器）'];
  const names = Object.keys(s.instruments);
  if (!names.length || names.length > 8) out.push('樂器要有 1～8 種');
  for (const [n, i] of Object.entries(s.instruments)) {
    const w = `樂器 ${n}`;
    if (!i || typeof i !== 'object') { out.push(`${w}不是物件`); continue; }
    if (!WAVES.includes(i.wave)) out.push(`${w}的 wave 要是 ${WAVES.join('、')}`);
    num(i.gain, 0, 1, `${w}的 gain`);
    num(i.attack, 0, 4, `${w}的 attack`);
    num(i.length, 0.01, 8, `${w}的 length`);
    num(i.freq, 20, 16000, `${w}的 freq`);
    num(i.slide, 0.05, 8, `${w}的 slide`);
    if (i.sustain !== undefined && typeof i.sustain !== 'boolean') out.push(`${w}的 sustain 要是 true 或 false`);
    if (i.filter !== undefined) {
      if (!['lowpass', 'highpass', 'bandpass'].includes(i.filter?.type)) out.push(`${w}的 filter.type 要是 lowpass、highpass 或 bandpass`);
      num(i.filter?.freq, 20, 16000, `${w}的 filter.freq`, false);
      num(i.filter?.q, 0.1, 30, `${w}的 filter.q`);
    }
    if (i.vibrato !== undefined) { num(i.vibrato?.rate, 0, 40, `${w}的 vibrato.rate`, false); num(i.vibrato?.depth, 0, 2000, `${w}的 vibrato.depth`, false); }
  }
  if (!Array.isArray(s.tracks) || !s.tracks.length || s.tracks.length > 8) return [...out, '音軌要有 1～8 條'];
  s.tracks.forEach((t, k) => {
    const w = `第 ${k + 1} 條音軌`;
    if (!t || typeof t !== 'object') { out.push(`${w}不是物件`); return; }
    if (!s.instruments[t.instrument]) out.push(`${w}的 instrument「${String(t.instrument)}」不在樂器裡`);
    num(t.volume, 0, 1, `${w}的 volume`);
    if (typeof t.notes !== 'string') { out.push(`${w}的 notes 要是文字`); return; }
    const tk = tokens(t.notes);
    if (!tk.length || tk.length > 512) out.push(`${w}要有 1～512 步`);
    const bad = tk.find((x) => x !== '-' && x !== '.' && x !== 'x' && !x.split('+').every((n) => noteHz(n) !== null));
    if (bad) out.push(`${w}看不懂「${bad}」（音符像 C4、F#3、Bb2，和弦用 + 連起來，x 是打擊、- 延長、. 休止）`);
  });
  if (!out.length && songSeconds(s) > 120) out.push('一輪最長 120 秒');
  return out;
}

/** The format, for Claude or any other AI writing a song. */
export const MUSIC_FORMAT = `A song is JSON, synthesised in the browser (Web Audio) while it plays; no audio files.
{
  "bpm": 40..220,
  "steps": steps per beat (1..8, default 4: each step is a sixteenth note in 4/4, so a 4/4 bar is 16 steps),
  "volume": 0..1 (default 0.5),
  "loop": true (default; background music) | false (plays once: a win or a loss),
  "instruments": { up to 8, by name:
    "name": {
      "wave": "sine" | "square" | "sawtooth" | "triangle" | "noise",
      "gain": 0..1, "attack": seconds to full loudness (default 0.01),
      "sustain": true = hold full loudness while the note lasts (pads, leads); false/absent = fade from the start (plucks, drums),
      "length": seconds, the longest a note of it lasts (drums 0.05..0.3),
      "freq": Hz of an "x" hit (drums; e.g. kick 120, tom 200), "slide": pitch end ratio over a note (kick 0.3),
      "filter": { "type": "lowpass" | "highpass" | "bandpass", "freq": Hz, "q": 0.1..30 } (noise is shaped only by this),
      "vibrato": { "rate": per second, "depth": Hz }
    }
  },
  "tracks": [ up to 8: { "instrument": a name above, "volume": 0..1, "notes": "one token per step, separated by spaces" } ]
}
Tokens: a note like C4, F#3, Bb2 (A4 = 440 Hz); a chord: notes joined by + (A3+C4+E4); x = a hit at the instrument's freq (drums); - = hold the previous note one more step; . = rest. "|" between bars is ignored (only for reading).
A shorter track repeats to fill the longest one (a 16-step drum loop under a 64-step melody). One time through is at most 120 seconds.
Tips: kick = sine, freq 120, slide 0.3, length 0.25; snare = noise through bandpass ~1800 Hz, length 0.15; hi-hat = noise through highpass ~7000 Hz, length 0.05; bass = sawtooth or square through a lowpass ~600 Hz; pads = triangle or sawtooth, sustain, slow attack, lowpass ~1200 Hz, long held chords; leads = square or triangle, light vibrato. Background music must sit under the game's sound effects: keep it soft (volume 0.3..0.5), not too busy, no harsh high notes, and make the loop seam smooth.`;

// ---------- playing ----------

/** One song playing: scheduled a little ahead of the audio clock, into its own fader. */
export class SongPlayer {
  private step = 0;
  private nextAt: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private tracks: { inst: Instrument; tk: string[]; vol: number }[];
  readonly out: GainNode;
  done = false;

  /** `offline`: schedule the first `offline` seconds at once (to render it, not to play it live). */
  constructor(private c: BaseAudioContext, private noise: AudioBuffer, readonly song: Song, dest: AudioNode, fadeIn = 0, private offline = 0) {
    this.out = c.createGain();
    this.out.connect(dest);
    const v = song.volume ?? 0.5;
    const t = c.currentTime + 0.05;
    this.out.gain.setValueAtTime(fadeIn > 0 ? 0.0001 : v, t);
    if (fadeIn > 0) this.out.gain.linearRampToValueAtTime(v, t + fadeIn);
    this.tracks = song.tracks.map((tr) => ({ inst: song.instruments[tr.instrument]!, tk: tokens(tr.notes), vol: tr.volume ?? 1 }));
    this.nextAt = t;
    if (!offline) this.timer = setInterval(() => this.pump(), 40);
    this.pump();
  }

  private pump(): void {
    const c = this.c;
    const dt = 60 / this.song.bpm / (this.song.steps ?? 4);
    const total = songSteps(this.song);
    const ahead = this.offline || 0.25;
    while (!this.done && this.nextAt < c.currentTime + ahead) {
      if (this.song.loop === false && this.step >= total) { this.finish(); return; }
      for (const tr of this.tracks) {
        const i = this.step % tr.tk.length;
        const tok = tr.tk[i]!;
        if (tok === '-' || tok === '.') continue;
        let hold = 1;
        while (hold < tr.tk.length && tr.tk[(i + hold) % tr.tk.length] === '-') hold++;
        const freqs = tok === 'x' ? [tr.inst.freq ?? 440] : tok.split('+').map((n) => noteHz(n)!).filter((f) => f);
        for (const f of freqs) this.note(tr.inst, f, this.nextAt, hold * dt, tr.vol / Math.max(1, Math.sqrt(freqs.length)));
      }
      this.step++;
      this.nextAt += dt;
    }
  }

  private note(inst: Instrument, f: number, t: number, held: number, vol: number): void {
    const c = this.c;
    const dur = Math.max(0.02, Math.min(held, inst.length ?? Infinity));
    const g = c.createGain();
    const peak = (inst.gain ?? 0.5) * vol;
    const att = Math.min(dur * 0.8, Math.max(0.002, inst.attack ?? 0.01));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + att);
    if (inst.sustain) {
      g.gain.setValueAtTime(peak, t + Math.max(att, dur * 0.85));
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
    } else g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let src: AudioScheduledSourceNode;
    if (inst.wave === 'noise') {
      const n = c.createBufferSource();
      n.buffer = this.noise;
      n.loop = true;
      src = n;
    } else {
      const o = c.createOscillator();
      o.type = inst.wave;
      o.frequency.setValueAtTime(f, t);
      if (inst.slide && inst.slide !== 1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * inst.slide), t + dur);
      if (inst.vibrato && inst.vibrato.depth > 0) {
        const lfo = c.createOscillator(), lg = c.createGain();
        lfo.frequency.value = inst.vibrato.rate;
        lg.gain.value = inst.vibrato.depth;
        lfo.connect(lg).connect(o.frequency);
        lfo.start(t); lfo.stop(t + dur + 0.05);
      }
      src = o;
    }
    let node: AudioNode = src;
    if (inst.filter) {
      const fl = c.createBiquadFilter();
      fl.type = inst.filter.type;
      fl.frequency.value = inst.filter.freq;
      fl.Q.value = inst.filter.q ?? 1;
      node.connect(fl);
      node = fl;
    }
    node.connect(g).connect(this.out);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  /** Fade out over `secs` and stop. */
  stop(secs = 0.8): void {
    if (this.done) return;
    const t = this.c.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(Math.max(0.0001, this.out.gain.value), t);
    this.out.gain.linearRampToValueAtTime(0.0001, t + Math.max(0.02, secs));
    this.done = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    setTimeout(() => this.out.disconnect(), (secs + 0.6) * 1000);
  }

  private finish(): void {
    this.done = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

/** Render the first `seconds` of a song without playing it (mono samples), e.g. to check its loudness. */
export async function renderSong(song: Song, seconds: number, noise: (c: BaseAudioContext) => AudioBuffer): Promise<Float32Array | null> {
  const C = (globalThis as unknown as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext;
  if (!C) return null;
  const rate = 22050;
  const c = new C(1, Math.ceil(seconds * rate), rate);
  new SongPlayer(c, noise(c), song, c.destination, 0, seconds);
  return (await c.startRendering()).getChannelData(0);
}
