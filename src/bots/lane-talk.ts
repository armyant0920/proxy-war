// The captain talks to the allied heroes of a lane game (v0.63): the same path as a squad
// mission's orders (squad-talk.ts) with words that fit lanes. What the captain said (typed,
// spoken, or one of the four quick orders) goes to the player's Claude with a picture of the
// lanes; Claude answers with an order for each ally it concerns; the allies' agents carry them
// out through the gateway (lane-orders.ts). Situation text for the AI is in English.
import { alongLane, laneLength, type Observation, type ObsLanes } from '../sim/index';
import { nextTarget, type LaneOrder } from './lane-orders';
import { SQUAD_NAMES } from './squad-talk';

/** One ally's part of the answer: its new order and what it says back. */
export interface LaneReply { seat: number; order: LaneOrder; reply: string }

/** The allies a captain can speak to: the other heroes of its side, by call sign. */
export function laneMates(L: ObsLanes, me: number): { seat: number; name: string; colour: string }[] {
  return SQUAD_NAMES.filter((n) => n.seat !== me && L.sides[L.side]!.heroes.includes(n.seat));
}

function orderWords(L: ObsLanes, o: LaneOrder | undefined): string {
  if (!o) return 'none';
  switch (o.kind) {
    case 'push': return `push lane ${o.lane + 1} (${L.lanes[o.lane]?.name ?? '?'})`;
    case 'defend': return `defend lane ${o.lane + 1} (${L.lanes[o.lane]?.name ?? '?'})`;
    case 'follow': return 'stay with the captain';
    case 'retreat': return 'go back to the base';
    case 'free': return 'own judgement (a lane of its own)';
  }
}

/** The lane a point is nearest to. */
export function laneNear(L: ObsLanes, p: { x: number; y: number }): number {
  let best = 0, off = Infinity;
  L.lanes.forEach((ln, i) => { const a = alongLane(ln.path, p); if (a.off < off) { off = a.off; best = i; } });
  return best;
}

const ROLE: Record<string, string> = { tower: 'tower', fort: 'fort', base: 'main base' };

/** The whole prompt: who is who, how each lane stands, what the captain said, and the answer's form. */
export function laneTalkPrompt(words: string, obs: Observation, orders: Map<number, LaneOrder>): string {
  const L = obs.lanes!;
  const me = obs.units.find((u) => u.id === obs.hero?.unitId);
  const mates = laneMates(L, obs.playerId).map((n) => {
    const u = obs.units.find((x) => x.owner === n.seat && obs.content.units[x.type]?.hero);
    const back = L.returning.find((r) => r.player === n.seat);
    const where = u ? `on lane ${laneNear(L, u) + 1}, health ${Math.round((u.hp / u.maxHp) * 100)}%, level ${L.levels[n.seat] ?? 1}` : back ? `down, back in ${Math.ceil(back.inSeconds)} s` : 'down';
    return `- ${n.name} (${n.colour}): ${where}; current order: ${orderWords(L, orders.get(n.seat))}`;
  }).join('\n');
  const army = L.sides[L.side]!.army;
  const lanes = L.lanes.map((ln, i) => {
    const len = laneLength(ln.path);
    const mine = (p: { x: number; y: number }) => { const a = alongLane(ln.path, p); return { off: a.off, at: L.side === 0 ? a.at : len - a.at }; };
    const fronts = obs.units.filter((u) => u.owner === army).map(mine).filter((a) => a.off < 6).map((a) => a.at);
    const front = fronts.length ? Math.round((Math.max(...fronts) / len) * 100) : 0;
    const theirs = nextTarget(L, i, L.side);
    const ours = L.structures.filter((s) => s.side === L.side && s.standing && s.lane === i).sort((a, b) => a.tier - b.tier)[0];
    const foes = obs.units.filter((u) => !obs.allies.includes(u.owner) && obs.content.units[u.type]?.hero && alongLane(ln.path, u).off < 6).length;
    return `- lane ${i + 1} "${ln.name}": our troops have come ${front}% of the way; the enemy's next building there: ${theirs ? ROLE[theirs.role] : 'none'}${theirs?.shielded ? ' (cannot be hurt yet)' : ''}; ours: ${ours ? ROLE[ours.role] : 'only the main base is left'}; enemy heroes seen there: ${foes}`;
  }).join('\n');
  return `You relay a team captain's spoken or typed orders to the captain's AI teammates in a lane-pushing hero game (two sides, each with heroes, towers, a fort before the base on each lane, and troops that walk the lanes by themselves; a side wins by destroying the other's main base). The teammates obey every order exactly; your job is only to understand what the captain wants and turn it into orders.

Teammates (the captain may use a name, a colour, or speak to everyone):
${mates || '- none'}

The captain: ${me ? `on lane ${laneNear(L, me) + 1} ("${L.lanes[laneNear(L, me)]!.name}"), health ${Math.round((me.hp / me.maxHp) * 100)}%` : 'down'}.
Lanes:
${lanes}

The captain says: "${words.replace(/"/g, "'")}"

Lane orders you can give each teammate:
- "push" with "lane": go with our troops on that lane and bring the enemy's buildings there down.
- "defend" with "lane": stand by our outermost building on that lane and hold it.
- "follow": stay with the captain and fight beside them.
- "retreat": go back to the main base (it heals there) and stay until told otherwise.
- "free": its own judgement (it takes a lane of its own and defends it when in trouble).
Use the captain's lane when they say "here", "this lane", "my lane", "to me" with push or defend; "come to me"/"with me" alone means "follow".

Reply with ONLY one JSON object:
{"orders": [{"to": ["<name>", ...] or "all", "do": "push" | "defend" | "follow" | "retreat" | "free", "lane": <lane number, 1 or more>, "reply": "<what that teammate answers, a few words of spoken Traditional Chinese, e.g. 收到，去推北線>"}]}
Teammates not mentioned keep their orders. If the words are not an order, give an empty "orders" list and put a short Traditional Chinese answer (at most about 20 characters) in "say". If you are unsure who or where, pick the most likely reading and say it in the reply. Replies are spoken out loud in a speech bubble: keep each one short.`;
}

/**
 * Claude's answer as orders, checked against the game: names known, lanes that exist. Problems
 * come back in words (Traditional Chinese) instead of half an answer.
 */
export function parseLaneTalk(text: string, obs: Observation): { replies: LaneReply[]; say: string | null } | { error: string } {
  const L = obs.lanes!;
  const a = text.indexOf('{'), z = text.lastIndexOf('}');
  let j: { orders?: unknown; say?: unknown };
  try {
    j = JSON.parse(text.slice(a, z + 1));
  } catch {
    return { error: 'Claude 的回覆看不懂' };
  }
  const mates = laneMates(L, obs.playerId);
  const replies: LaneReply[] = [];
  for (const raw of (Array.isArray(j.orders) ? j.orders : []) as Record<string, unknown>[]) {
    if (!raw || typeof raw !== 'object') continue;
    const to = raw.to === 'all' ? mates.map((n) => n.seat) : (Array.isArray(raw.to) ? raw.to : [raw.to]).map((n) => mates.find((x) => x.name === n || x.colour === n || String(x.seat) === String(n))?.seat).filter((x): x is number => x !== undefined);
    const reply = typeof raw.reply === 'string' ? raw.reply.slice(0, 40) : '收到';
    // A lane by its number (1 first) or its name; none given: the captain's own.
    const named = L.lanes.findIndex((ln) => ln.name === raw.lane);
    const n = typeof raw.lane === 'number' ? Math.round(raw.lane) - 1 : named;
    const me = obs.units.find((u) => u.id === obs.hero?.unitId);
    const lane = n >= 0 && n < L.lanes.length ? n : raw.lane === undefined && me ? laneNear(L, me) : -1;
    let order: LaneOrder | null = null;
    if (raw.do === 'follow') order = { kind: 'follow' };
    else if (raw.do === 'retreat') order = { kind: 'retreat' };
    else if (raw.do === 'free') order = { kind: 'free' };
    else if ((raw.do === 'push' || raw.do === 'defend') && lane >= 0) order = { kind: raw.do, lane };
    if (order) for (const seat of to) replies.push({ seat, order, reply });
  }
  const say = typeof j.say === 'string' && j.say.trim() ? j.say.trim().slice(0, 60) : null;
  if (!replies.length && !say) return { error: '沒聽出要誰做什麼，換個說法試試' };
  return { replies, say };
}
