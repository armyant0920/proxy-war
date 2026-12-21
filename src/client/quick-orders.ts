// The captain's own quick orders (squad missions): phrases the player says often, kept in this
// browser, and which four of them sit on the order pad (up, left, right, down). Pressing one
// sends its words exactly as if they were typed: Claude reads them with the situation.

export interface QuickOrders {
  /** The player's phrases. */
  list: string[];
  /** The pad's four places (up, left, right, down): an index into `list`, or -1 for empty. */
  slots: [number, number, number, number];
}

export const SLOT_NAMES = ['上', '左', '右', '下'] as const;
/** At most this many phrases, each at most this many characters. */
export const MAX_PHRASES = 20;
export const MAX_PHRASE = 40;

const KEY = 'proxy-war:quick-orders';

export const DEFAULT_ORDERS: QuickOrders = {
  list: ['大家跟我來', '守住這裡', '自由行動，自己判斷', '集中火力打最近的蟲巢', '兩個人去開開關，其他人掩護', '往我指的地方丟手榴彈'],
  slots: [0, 1, 2, 3],
};

/** Keep it sane whatever was stored (an older version, a hand edit). */
export function tidy(x: unknown): QuickOrders {
  const q = (x && typeof x === 'object' ? x : {}) as Partial<QuickOrders>;
  const list = (Array.isArray(q.list) ? q.list : [])
    .filter((s): s is string => typeof s === 'string')
    .map((s) => s.trim().slice(0, MAX_PHRASE))
    .filter((s, i, a) => s && a.indexOf(s) === i)
    .slice(0, MAX_PHRASES);
  if (!list.length) return structuredClone(DEFAULT_ORDERS);
  const raw = Array.isArray(q.slots) ? q.slots : [];
  const slots = [0, 1, 2, 3].map((k) => {
    const v = raw[k];
    return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < list.length ? v : -1;
  }) as QuickOrders['slots'];
  return { list, slots };
}

export function loadOrders(): QuickOrders {
  try {
    const s = localStorage.getItem(KEY);
    return s ? tidy(JSON.parse(s)) : structuredClone(DEFAULT_ORDERS);
  } catch {
    return structuredClone(DEFAULT_ORDERS);
  }
}

export function saveOrders(q: QuickOrders): void {
  try { localStorage.setItem(KEY, JSON.stringify(tidy(q))); } catch { /* not kept */ }
}

/** Remove a phrase; the pad places that pointed at it become empty, the others follow it down. */
export function removePhrase(q: QuickOrders, i: number): QuickOrders {
  const list = q.list.filter((_, k) => k !== i);
  const slots = q.slots.map((s) => (s === i ? -1 : s > i ? s - 1 : s)) as QuickOrders['slots'];
  return { list, slots };
}
