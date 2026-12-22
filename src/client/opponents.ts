// Who the player can fight offline.
import type { LocalSide } from '../bots/local';
import { STYLES } from '../bots/scripted';

/** Opponent choices, cycled by the topbar button. null = no AI (passive side). */
export type Opponent = Exclude<LocalSide, 'human'>;
export const OPPONENTS: Opponent[] = ['balanced', 'rush', 'lead', null];
/** The opponent's name as the menus show it. */
export const opponentName = (o: Opponent): string => (o === 'lead' ? '電腦（帶分隊作戰）' : o ? `電腦（${STYLES[o]!.name}）` : '不動的對手（練習用）');
