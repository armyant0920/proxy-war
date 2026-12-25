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

export const DEFAULT_ORDERS: QuickOrders = {
  list: ['大家跟我來', '守住這裡', '自由行動，自己判斷', '集中火力打最近的蟲巢', '兩個人去開開關，其他人掩護', '往我指的地方丟手榴彈'],
  slots: [0, 1, 2, 3],
};

/**
 * Which game the phrases are for: a squad mission, or a lane game (v0.63; its own words, kept
 * apart, so neither's phrases turn up on the other's pad). Each: where it is kept, and what it starts as.
 */
export type OrderSet = 'squad' | 'lanes';
const SETS: Record<OrderSet, { key: string; defaults: QuickOrders }> = {
  squad: { key: 'proxy-war:quick-orders', defaults: DEFAULT_ORDERS },
  lanes: {
    key: 'proxy-war:quick-orders-lanes',
    defaults: { list: ['大家推我這條路', '回防，守住我這條路的塔', '跟著我', '各推各的路，自己判斷', '全部撤退回主堡', '獵鷹推北線，山貓推南線'], slots: [0, 1, 2, 3] },
  },
};

/** What a set starts as (a fresh copy). */
export const defaultOrders = (set: OrderSet = 'squad'): QuickOrders => structuredClone(SETS[set].defaults);

/** Keep it sane whatever was stored (an older version, a hand edit). */
export function tidy(x: unknown, set: OrderSet = 'squad'): QuickOrders {
  const q = (x && typeof x === 'object' ? x : {}) as Partial<QuickOrders>;
  const list = (Array.isArray(q.list) ? q.list : [])
    .filter((s): s is string => typeof s === 'string')
    .map((s) => s.trim().slice(0, MAX_PHRASE))
    .filter((s, i, a) => s && a.indexOf(s) === i)
    .slice(0, MAX_PHRASES);
  if (!list.length) return defaultOrders(set);
  const raw = Array.isArray(q.slots) ? q.slots : [];
  const slots = [0, 1, 2, 3].map((k) => {
    const v = raw[k];
    return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < list.length ? v : -1;
  }) as QuickOrders['slots'];
  return { list, slots };
}

export function loadOrders(set: OrderSet = 'squad'): QuickOrders {
  try {
    const s = localStorage.getItem(SETS[set].key);
    return s ? tidy(JSON.parse(s), set) : defaultOrders(set);
  } catch {
    return defaultOrders(set);
  }
}

export function saveOrders(q: QuickOrders, set: OrderSet = 'squad'): void {
  try { localStorage.setItem(SETS[set].key, JSON.stringify(tidy(q, set))); } catch { /* not kept */ }
}

/** Remove a phrase; the pad places that pointed at it become empty, the others follow it down. */
export function removePhrase(q: QuickOrders, i: number): QuickOrders {
  const list = q.list.filter((_, k) => k !== i);
  const slots = q.slots.map((s) => (s === i ? -1 : s > i ? s - 1 : s)) as QuickOrders['slots'];
  return { list, slots };
}
