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

import MUSIC from '../../content/music.json';

/**
 * The built-in songs (content/music.json; v0.49: chosen from the outsourced music pack, see
 * docs/briefs/integration.md). The player's own versions from the sound editor go over these.
 */
export const DEFAULT_SONGS: Record<string, Song> = MUSIC as unknown as Record<string, Song>;
