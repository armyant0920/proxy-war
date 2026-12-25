// The game's sound slots (what each sound is for) and the built-in recipes. The player's own
// changes (sound editor) are kept in this browser and laid over these (store.ts).
import type { Recipe } from './recipe';
import SOUNDS from '../../content/sounds.json';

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
  { id: 'railgun', name: '磁軌砲', when: '撿來的磁軌砲開一槍（重、穿透一整排：先一聲尖銳充能，再一聲低沉轟響）', group: '武器' },
  { id: 'flamer', name: '火焰噴射器', when: '撿來的火焰噴射器噴火（一直按著會連續響，要短、不刺耳）', group: '武器' },
  { id: 'bug_hit', name: '打中蟲', when: '你的子彈或霰彈打中蟲（很常聽到：短、悶、有肉感）', group: '武器' },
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
  { id: 'streak', name: '連殺', when: '單局模式裡你每連續打倒 5 隻蟲響一聲（越連越高音；要短、清脆）', group: '小隊' },
];

/**
 * The built-in sounds (content/sounds.json). v0.54.2: the 22 from the outsourced pack by Gemini
 * (docs/briefs/integration.md「第四批」), the creature sounds of v0.51 as Claude made them.
 */
export const DEFAULT_SOUNDS: Record<string, Recipe> = SOUNDS as unknown as Record<string, Recipe>;
