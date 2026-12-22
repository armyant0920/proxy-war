// The game's sound slots (what each sound is for) and the built-in recipes. The player's own
// changes (sound editor) are kept in this browser and laid over these (store.ts).
import type { Recipe } from './recipe';

export interface Slot {
  id: string;
  name: string;
  /** When it plays, in plain words (shown in the editor, and given to Claude). */
  when: string;
  group: '武器' | '蟲群' | '小隊' | '任務';
}

export const SLOTS: Slot[] = [
  { id: 'assault_rifle', name: '突擊步槍', when: '每一發步槍子彈（連射，很常聽到）', group: '武器' },
  { id: 'pump_shotgun', name: '霰彈槍', when: '霰彈槍開一槍（近距離、有後座力、接著上膛）', group: '武器' },
  { id: 'frag', name: '丟手榴彈', when: '手榴彈丟出去（飛行中）', group: '武器' },
  { id: 'frag_boom', name: '手榴彈爆炸', when: '手榴彈落地延遲後爆炸', group: '武器' },
  { id: 'concussion', name: '震盪衝擊', when: '英雄蓄力後向前推出一道衝擊波', group: '武器' },
  { id: 'acid_spit', name: '吐酸', when: '吐酸蟲把酸液吐出去', group: '蟲群' },
  { id: 'acid_splash', name: '酸液落地', when: '酸液落地濺開、冒泡（之後的酸池也用它）', group: '蟲群' },
  { id: 'burrow_burst', name: '鑽地蟲撲出', when: '鑽地蟲從地下撲出來', group: '蟲群' },
  { id: 'bug_death', name: '蟲死亡', when: '一隻蟲被打死', group: '蟲群' },
  { id: 'hunter_roar', name: '獵殺者出現', when: '獵殺者出現或更強地回來', group: '蟲群' },
  { id: 'spine', name: '刺針蟲射針', when: '刺針蟲瞄準（紅線）之後射出一根骨針，沿直線飛', group: '蟲群' },
  { id: 'rend', name: '獵殺者撕裂', when: '獵殺者預兆之後往前撕抓一大片', group: '蟲群' },
  { id: 'bloat_pop', name: '爆囊蟲膨脹', when: '爆囊蟲停下來、身體脹大準備自爆（預警圈出現）', group: '蟲群' },
  { id: 'bloat_boom', name: '爆囊蟲炸開', when: '爆囊蟲自爆或被打死時炸開，敵我都會傷到', group: '蟲群' },
  { id: 'web_lob', name: '縛網蟲吐網', when: '縛網蟲把一團黏網拋出去（落地後踩到的人走不動）', group: '蟲群' },
  { id: 'maul_slam', name: '重鎚獸舉鎚', when: '重鎚獸舉起雙鎚（前方扇形預警），接著砸下', group: '蟲群' },
  { id: 'maul_stomp', name: '重鎚獸蓄力重踏', when: '有人貼近重鎚獸，牠蓄力準備重踏（周圍圓形預警）', group: '蟲群' },
  { id: 'maul_hit', name: '重擊落地', when: '重鎚獸的重鎚或重踏落地，震碎掩體', group: '蟲群' },
  { id: 'rot_shell', name: '腐炮蟲發射', when: '腐炮蟲發射一枚砲彈（一輪三發，咚、咚、咚）', group: '蟲群' },
  { id: 'hive_break', name: '蟲巢被打掉', when: '一個蟲巢（肉塊）被打爛，之後不再出蟲', group: '蟲群' },
  { id: 'gas_boom', name: '燃氣瓶爆炸', when: '燃氣瓶被打破爆炸，敵我都會傷到，可能連環引爆', group: '任務' },
  { id: 'prop_break', name: '障礙物打破', when: '木箱、掩體這類障礙物被打破', group: '任務' },
  { id: 'hero_hit', name: '自己受傷', when: '自己的英雄被打到', group: '小隊' },
  { id: 'hero_down', name: '隊員倒下', when: '小隊有人倒下', group: '小隊' },
  { id: 'door_open', name: '閘門打開', when: '兩個開關撐滿，閘門打開', group: '任務' },
  { id: 'bomb_armed', name: '炸彈裝好', when: '炸彈裝好、開始倒數', group: '任務' },
  { id: 'countdown', name: '倒數', when: '炸彈最後 10 秒，每秒一聲', group: '任務' },
  { id: 'win', name: '任務成功', when: '全員撤離成功', group: '任務' },
  { id: 'lose', name: '任務失敗', when: '任務失敗', group: '任務' },
];

export const DEFAULT_SOUNDS: Record<string, Recipe> = {
  assault_rifle: { volume: 0.32, vary: 0.08, layers: [
    { wave: 'noise', duration: 0.07, gain: 0.9, filter: { type: 'bandpass', freq: 2400, freqEnd: 700, q: 0.8 } },
    { wave: 'square', duration: 0.05, freq: 170, freqEnd: 60, gain: 0.35, filter: { type: 'lowpass', freq: 900 } },
  ] },
  pump_shotgun: { volume: 0.55, vary: 0.05, layers: [
    { wave: 'noise', duration: 0.28, gain: 1, filter: { type: 'lowpass', freq: 3200, freqEnd: 350 } },
    { wave: 'sine', duration: 0.22, freq: 95, freqEnd: 38, gain: 0.8 },
    { wave: 'noise', start: 0.36, duration: 0.04, gain: 0.35, filter: { type: 'highpass', freq: 3500 } },
    { wave: 'noise', start: 0.46, duration: 0.05, gain: 0.4, filter: { type: 'bandpass', freq: 1800, q: 2 } },
  ] },
  frag: { volume: 0.35, vary: 0.1, layers: [
    { wave: 'noise', duration: 0.3, attack: 0.08, gain: 0.6, filter: { type: 'bandpass', freq: 500, freqEnd: 1600, q: 1.5 } },
  ] },
  spine: { volume: 0.4, vary: 0.1, layers: [
    { wave: 'noise', duration: 0.12, gain: 0.8, filter: { type: 'highpass', freq: 2200, freqEnd: 5000 } },
    { wave: 'sawtooth', duration: 0.1, freq: 900, freqEnd: 260, gain: 0.25, filter: { type: 'lowpass', freq: 2600 } },
  ] },
  rend: { volume: 0.6, vary: 0.08, layers: [
    { wave: 'noise', duration: 0.32, attack: 0.03, gain: 0.9, filter: { type: 'bandpass', freq: 2600, freqEnd: 500, q: 1.1 } },
    { wave: 'sawtooth', duration: 0.3, freq: 140, freqEnd: 70, gain: 0.45, filter: { type: 'lowpass', freq: 700 } },
  ] },
  bloat_pop: { volume: 0.5, vary: 0.1, layers: [
    { wave: 'noise', duration: 0.8, attack: 0.5, gain: 0.7, filter: { type: 'bandpass', freq: 600, freqEnd: 3200, q: 2 } },
    { wave: 'sine', duration: 0.8, freq: 180, freqEnd: 520, gain: 0.3 },
  ] },
  bloat_boom: { volume: 0.7, vary: 0.08, layers: [
    { wave: 'noise', duration: 0.5, gain: 1, filter: { type: 'lowpass', freq: 1600, freqEnd: 180 } },
    { wave: 'sine', duration: 0.35, freq: 90, freqEnd: 35, gain: 0.8 },
    { wave: 'noise', start: 0.04, duration: 0.25, gain: 0.35, filter: { type: 'bandpass', freq: 2400, q: 1.5 } },
  ] },
  web_lob: { volume: 0.4, vary: 0.12, layers: [
    { wave: 'noise', duration: 0.25, attack: 0.05, gain: 0.6, filter: { type: 'bandpass', freq: 800, freqEnd: 1800, q: 3 } },
    { wave: 'sine', duration: 0.08, freq: 600, freqEnd: 300, gain: 0.25, repeat: { times: 2, every: 0.09 } },
  ] },
  maul_slam: { volume: 0.55, vary: 0.06, layers: [
    { wave: 'sawtooth', duration: 0.8, attack: 0.3, freq: 70, freqEnd: 95, gain: 0.5, filter: { type: 'lowpass', freq: 500 } },
    { wave: 'noise', duration: 0.8, attack: 0.5, gain: 0.35, filter: { type: 'highpass', freq: 1500, freqEnd: 600 } },
  ] },
  maul_stomp: { volume: 0.55, vary: 0.06, layers: [
    { wave: 'sawtooth', duration: 0.9, attack: 0.4, freq: 55, freqEnd: 80, gain: 0.55, filter: { type: 'lowpass', freq: 420 } },
  ] },
  maul_hit: { volume: 0.85, vary: 0.05, layers: [
    { wave: 'sine', duration: 0.6, freq: 70, freqEnd: 28, gain: 1 },
    { wave: 'noise', duration: 0.6, gain: 0.8, filter: { type: 'lowpass', freq: 1300, freqEnd: 120 } },
    { wave: 'noise', start: 0.05, duration: 0.04, gain: 0.3, filter: { type: 'bandpass', freq: 2600, q: 2 }, repeat: { times: 4, every: 0.07 } },
  ] },
  rot_shell: { volume: 0.55, vary: 0.06, layers: [
    { wave: 'sine', duration: 0.25, freq: 120, freqEnd: 50, gain: 0.9 },
    { wave: 'noise', duration: 0.2, gain: 0.5, filter: { type: 'lowpass', freq: 800, freqEnd: 200 } },
  ] },
  hive_break: { volume: 0.7, vary: 0.05, layers: [
    { wave: 'noise', duration: 0.8, gain: 0.9, filter: { type: 'lowpass', freq: 900, freqEnd: 90 } },
    { wave: 'sine', duration: 0.7, freq: 110, freqEnd: 35, gain: 0.8 },
    { wave: 'sine', start: 0.15, duration: 0.05, freq: 300, freqEnd: 700, gain: 0.3, repeat: { times: 5, every: 0.09 } },
  ] },
  gas_boom: { volume: 0.85, vary: 0.06, layers: [
    { wave: 'noise', duration: 1.1, gain: 1, filter: { type: 'lowpass', freq: 2200, freqEnd: 140 } },
    { wave: 'sine', duration: 0.8, freq: 65, freqEnd: 25, gain: 1 },
    { wave: 'noise', start: 0.05, duration: 0.5, attack: 0.1, gain: 0.4, filter: { type: 'bandpass', freq: 700, q: 0.7 } },
  ] },
  prop_break: { volume: 0.4, vary: 0.15, layers: [
    { wave: 'noise', duration: 0.18, gain: 0.8, filter: { type: 'bandpass', freq: 1300, freqEnd: 500, q: 1.4 } },
    { wave: 'square', duration: 0.05, freq: 210, freqEnd: 120, gain: 0.25, filter: { type: 'lowpass', freq: 1200 } },
  ] },
  frag_boom: { volume: 0.8, vary: 0.06, layers: [
    { wave: 'noise', duration: 0.9, gain: 1, filter: { type: 'lowpass', freq: 1400, freqEnd: 120 } },
    { wave: 'sine', duration: 0.65, freq: 75, freqEnd: 28, gain: 0.9 },
    { wave: 'noise', duration: 0.06, gain: 0.5, filter: { type: 'highpass', freq: 2500 } },
  ] },
  concussion: { volume: 0.55, layers: [
    { wave: 'sine', duration: 0.4, freq: 220, freqEnd: 45, gain: 0.9 },
    { wave: 'noise', duration: 0.35, gain: 0.6, filter: { type: 'bandpass', freq: 450, freqEnd: 150, q: 1.2 } },
  ] },
  acid_spit: { volume: 0.45, vary: 0.12, layers: [
    { wave: 'noise', duration: 0.16, gain: 0.7, filter: { type: 'bandpass', freq: 1000, freqEnd: 350, q: 2 } },
    { wave: 'sine', duration: 0.04, freq: 380, freqEnd: 900, gain: 0.4, repeat: { times: 3, every: 0.05 } },
  ] },
  acid_splash: { volume: 0.4, vary: 0.15, layers: [
    { wave: 'noise', duration: 0.35, gain: 0.6, filter: { type: 'lowpass', freq: 900, freqEnd: 300 } },
    { wave: 'sine', start: 0.05, duration: 0.035, freq: 300, freqEnd: 650, gain: 0.35, repeat: { times: 5, every: 0.07 } },
  ] },
  burrow_burst: { volume: 0.7, vary: 0.08, layers: [
    { wave: 'noise', duration: 0.5, attack: 0.15, gain: 0.8, filter: { type: 'lowpass', freq: 260 } },
    { wave: 'sawtooth', duration: 0.45, freq: 70, freqEnd: 40, gain: 0.5, filter: { type: 'lowpass', freq: 500 } },
    { wave: 'noise', start: 0.42, duration: 0.08, gain: 0.7, filter: { type: 'highpass', freq: 1800 } },
  ] },
  bug_death: { volume: 0.4, vary: 0.2, layers: [
    { wave: 'noise', duration: 0.16, gain: 0.7, filter: { type: 'bandpass', freq: 1300, freqEnd: 300, q: 2 } },
    { wave: 'triangle', duration: 0.14, freq: 640, freqEnd: 120, gain: 0.35 },
  ] },
  hunter_roar: { volume: 0.75, vary: 0.05, layers: [
    { wave: 'sawtooth', duration: 1.2, attack: 0.15, freq: 115, freqEnd: 70, gain: 0.8, vibrato: { rate: 7, depth: 14 }, filter: { type: 'lowpass', freq: 1000, freqEnd: 500 } },
    { wave: 'noise', duration: 1.0, attack: 0.2, gain: 0.5, filter: { type: 'bandpass', freq: 520, q: 1.5 } },
  ] },
  hero_hit: { volume: 0.4, vary: 0.1, layers: [
    { wave: 'sine', duration: 0.09, freq: 130, freqEnd: 75, gain: 0.9 },
    { wave: 'noise', duration: 0.05, gain: 0.4, filter: { type: 'lowpass', freq: 1200 } },
  ] },
  hero_down: { volume: 0.55, layers: [
    { wave: 'sawtooth', duration: 0.7, freq: 320, freqEnd: 85, gain: 0.6, filter: { type: 'lowpass', freq: 1300, freqEnd: 400 } },
  ] },
  door_open: { volume: 0.6, layers: [
    { wave: 'sawtooth', duration: 1.1, attack: 0.1, freq: 52, freqEnd: 58, gain: 0.7, filter: { type: 'lowpass', freq: 420 } },
    { wave: 'noise', duration: 1.0, attack: 0.1, gain: 0.25, filter: { type: 'bandpass', freq: 900, q: 3 } },
    { wave: 'noise', start: 1.05, duration: 0.1, gain: 0.7, filter: { type: 'bandpass', freq: 1400, q: 1 } },
  ] },
  bomb_armed: { volume: 0.5, layers: [
    { wave: 'square', duration: 0.08, freq: 880, gain: 0.5, filter: { type: 'lowpass', freq: 3000 }, repeat: { times: 3, every: 0.15 } },
  ] },
  countdown: { volume: 0.45, layers: [{ wave: 'sine', duration: 0.07, freq: 1250, gain: 0.8 }] },
  win: { volume: 0.55, layers: [
    { wave: 'triangle', duration: 0.25, freq: 523, gain: 0.7 },
    { wave: 'triangle', start: 0.12, duration: 0.25, freq: 659, gain: 0.7 },
    { wave: 'triangle', start: 0.24, duration: 0.25, freq: 784, gain: 0.7 },
    { wave: 'triangle', start: 0.36, duration: 0.6, freq: 1046, gain: 0.7 },
  ] },
  lose: { volume: 0.55, layers: [
    { wave: 'sawtooth', duration: 0.9, freq: 300, freqEnd: 140, gain: 0.5, filter: { type: 'lowpass', freq: 900 } },
    { wave: 'triangle', start: 0.1, duration: 0.9, freq: 220, freqEnd: 105, gain: 0.5 },
  ] },
};
