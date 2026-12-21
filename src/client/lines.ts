// What teammates say in squad missions (speech bubbles): data in content/lines.json, by situation,
// then by teammate name ("*" for anyone). A line is picked at random among the ones that fit.
import LINES from '../../content/lines.json';

/** The situations teammates speak up in (and what each one means, for whoever writes lines). */
export const SITUATIONS: Record<string, string> = {
  foe: '剛看到敵人（說話的是離敵人最近的隊員）',
  job_switch: '自己走去按開關',
  job_bomb: '自己去裝炸彈',
  hurt: '剛受重傷（血量掉到三分之一以下）',
  dodge: '閃開地上的預警範圍（酸液、爆炸、撕抓）',
  hive_down: '一個蟲巢剛被打掉',
  ally_down: '有隊友倒下了',
  hunter: '獵殺者出現或回來了',
  extract: '炸彈裝好，要撤離了',
};

/** Longest line (characters): a speech bubble is small. */
export const LINE_MAX = 16;

export type Lines = Record<string, Record<string, string[]>>;

/** Problems with a lines file, in plain words (empty: fine). */
export function checkLines(x: unknown, names: string[]): string[] {
  const out: string[] = [];
  if (!x || typeof x !== 'object' || Array.isArray(x)) return ['不是台詞檔（要是一個物件）'];
  for (const [sit, byName] of Object.entries(x as Record<string, unknown>)) {
    if (!SITUATIONS[sit]) { out.push(`不認得的情況「${sit}」（可以用：${Object.keys(SITUATIONS).join('、')}）`); continue; }
    if (!byName || typeof byName !== 'object' || Array.isArray(byName)) { out.push(`${sit} 要是一個物件（隊員名稱 → 台詞列表）`); continue; }
    for (const [who, list] of Object.entries(byName as Record<string, unknown>)) {
      if (who !== '*' && !names.includes(who)) out.push(`${sit} 裡不認得的隊員「${who}」（可以用：${names.join('、')}、*）`);
      if (!Array.isArray(list) || !list.length || list.length > 12) { out.push(`${sit}.${who} 要是 1～12 句的列表`); continue; }
      for (const l of list) if (typeof l !== 'string' || !l.trim() || [...l].length > LINE_MAX) out.push(`${sit}.${who} 的「${String(l)}」要是 1～${LINE_MAX} 個字`);
    }
  }
  return out;
}

/** A line for this teammate in this situation (their own first, else anyone's), or null. */
export function lineFor(sit: string, who: string, pick: (n: number) => number = (n) => Math.floor(Math.random() * n), lines: Lines = LINES as Lines): string | null {
  const own = lines[sit]?.[who];
  const any = lines[sit]?.['*'];
  const all = [...(own ?? []), ...(any && !own ? any : [])];
  return all.length ? all[pick(all.length)]! : null;
}
