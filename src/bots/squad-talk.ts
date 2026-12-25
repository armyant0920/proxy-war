// The captain talks to the squad (M7 stage 6, first part): what the captain said (typed or
// spoken) goes to Claude with a picture of the situation, and Claude answers with an order for
// each teammate it concerns. Claude only reads the words; the teammates' agents carry the
// orders out through the gateway (squad-orders). Situation text for the AI is in English.
import type { MissionPhase, Observation } from '../sim/index';
import type { SquadAction, SquadOrder } from './squad-orders';

/** The teammates' call signs (seats 1–3) and their colours, as the captain sees them. */
export const SQUAD_NAMES: { seat: number; name: string; colour: string }[] = [
  { seat: 1, name: '獵鷹', colour: '青色' },
  { seat: 2, name: '山貓', colour: '綠色' },
  { seat: 3, name: '烏鴉', colour: '紫色' },
];

/** One teammate's part of the answer: its new standing order and/or a one-off, and what it says back. */
export interface SquadReply {
  seat: number;
  order?: SquadOrder;
  action?: SquadAction;
  reply: string;
}

/** What the captain sees right now, for the prompt. */
export interface TalkSituation {
  obs: Observation;
  /** Each teammate's current order. */
  orders: Map<number, SquadOrder>;
  /** Where the captain is pointing (mouse or aim), if anywhere. */
  aim: { x: number; y: number } | null;
}

const SPOT_WORD: Record<string, string> = { switch: 'switch', bomb: 'bomb site', extract: 'way out' };

/** The map as text: one character per tile, with the squad, the mission spots and enemies in sight. */
function mapText(s: TalkSituation): string {
  const { obs } = s;
  const { width: W, height: H } = obs.map;
  const rows: string[][] = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => (obs.map.terrain[y * W + x] === 0 ? '.' : '#')));
  const put = (x: number, y: number, c: string) => {
    const tx = Math.floor(x), ty = Math.floor(y);
    if (tx >= 0 && ty >= 0 && tx < W && ty < H) rows[ty]![tx] = c;
  };
  for (const c of obs.mission?.crevices ?? []) put(Math.floor(c.x), Math.floor(c.y), 'V');
  for (const p of obs.props ?? []) for (let y = p.ty; y < p.ty + p.h; y++) for (let x = p.tx; x < p.tx + p.w; x++) put(x, y, p.type === 'door' ? 'D' : p.type === 'gas' ? 'G' : obs.content.props[p.type]?.nest ? 'H' : 'o');
  obs.mission?.objectives.forEach((o) => put(o.x, o.y, o.kind === 'switch' ? 'S' : o.kind === 'bomb' ? 'B' : 'X'));
  for (const u of obs.units) {
    if (!obs.allies.includes(u.owner)) put(u.x, u.y, 'e');
    else if (u.owner === obs.playerId) put(u.x, u.y, 'C');
    else put(u.x, u.y, String(u.owner));
  }
  return rows.map((r) => r.join('')).join('\n');
}

function orderWords(o: SquadOrder | undefined): string {
  if (!o) return 'none';
  switch (o.kind) {
    case 'follow': return 'follow the captain';
    case 'free': return 'own judgement (does the mission by itself)';
    case 'hold': return `hold (${o.x.toFixed(1)}, ${o.y.toFixed(1)})`;
    case 'work': return `work mission spot #${o.objectiveId}`;
  }
}

/** The whole prompt: who is who, where everything is, what the captain said, and the answer's form. */
/** What the squad is doing, per step kind (for the relay's picture of the mission). */
const PHASE_TALK: Record<MissionPhase, string> = {
  door: 'open the doors (hold every switch together)',
  bomb: 'plant the bomb',
  extract: 'get everyone to the way out',
  hold: 'hold the marked zone: stand in it with no bug inside until the timer fills',
  carry: 'carry the cargo to where it goes (the carrier cannot shoot; the others cover it)',
  hunt: 'bring down the marked target',
  collect: 'pick up every sample (walk over them)',
  survive: 'stay alive until the timer runs out (bugs keep coming; stay together)',
  won: 'won',
  lost: 'lost',
};

export function talkPrompt(words: string, s: TalkSituation): string {
  const { obs } = s;
  const me = obs.units.find((u) => u.owner === obs.playerId && obs.content.units[u.type]?.hero);
  const mates = SQUAD_NAMES.map((n) => {
    const u = obs.units.find((x) => x.owner === n.seat && obs.content.units[x.type]?.hero);
    const back = obs.mission?.returning.find((r) => r.player === n.seat);
    const where = u ? `at (${u.x.toFixed(1)}, ${u.y.toFixed(1)}), health ${Math.round((u.hp / u.maxHp) * 100)}%` : back ? `down, back in ${Math.ceil(back.inSeconds)} s` : 'down';
    return `- ${n.name} (${n.colour}, shown as ${n.seat} on the map): ${where}; current order: ${orderWords(s.orders.get(n.seat))}`;
  }).join('\n');
  const spots = (obs.mission?.objectives ?? []).map((o) =>
    `- #${o.id} ${SPOT_WORD[o.kind]} at (${o.x.toFixed(1)}, ${o.y.toFixed(1)})${o.done ? ', done' : o.active ? ', can be done now' : ', not yet'}${o.kind === 'switch' ? ' (both switches must be held at the same time to open the doors)' : ''}`).join('\n');
  const foes = obs.units.filter((u) => !obs.allies.includes(u.owner));
  // Their weapons (all four carry the same as the captain, from the game's content).
  const SEC = 20;
  const gear = (obs.hero?.skills ?? []).map((sk) => {
    const def = obs.content.skills[sk.id];
    const cd = def && 'cooldown' in def ? Math.round(Number((def as { cooldown: number }).cooldown) / SEC) : 0;
    return `${sk.name} (${sk.target === 'point' ? `thrown at a spot up to ${sk.range} tiles away` : `range ${sk.range}`}${cd >= 2 ? `, ready again ${cd} s after use` : ''})`;
  }).join(', ');
  const phase = obs.mission ? PHASE_TALK[obs.mission.phase] : '';
  return `You relay a squad captain's spoken or typed orders to three AI teammates in a top-down co-op shooter (a squad of four against alien bugs). For this test the teammates obey every order exactly; your job is only to understand what the captain wants and turn it into orders.

Teammates (the captain may use a name, a colour, or speak to everyone):
${mates}

Every squad member carries: ${gear || 'their guns'}. Teammates fire their guns by themselves at enemies they see, and throw grenades into crowds by themselves when it is safe; on an order they throw one where told.

The captain: ${me ? `at (${me.x.toFixed(1)}, ${me.y.toFixed(1)})` : 'down'}${s.aim ? `, pointing at (${s.aim.x.toFixed(1)}, ${s.aim.y.toFixed(1)})` : ''}.
Mission: ${phase}${obs.mission && !obs.mission.begun ? ' — not started yet: the squad is waiting for the captain\'s first order' : ''}.
Mission spots:
${spots || '- none'}
Bug nests standing: ${(obs.props ?? []).filter((p) => p.hp > 0 && obs.content.props[p.type]?.nest).map((p) => `(${(p.tx + p.w / 2).toFixed(1)}, ${(p.ty + p.h / 2).toFixed(1)}) health ${Math.round((p.hp / p.maxHp) * 100)}%`).join('; ') || 'none'}.
Enemies in sight: ${foes.length ? foes.map((u) => `${obs.content.units[u.type]?.name ?? u.type} at (${u.x.toFixed(0)}, ${u.y.toFixed(0)})`).slice(0, 12).join('; ') : 'none'}.

Map (x goes right, y goes down; north is up; one character per tile): # rock, . floor, o obstacle (cover: blocks shots), G gas canister (explodes when shot or hit by a grenade, hurting everyone near), H bug nest (bugs come out of it and guard it; once they notice the squad — seeing it, hearing it fire, being hit — they go as a pack to where it was last noticed; shoot the nest down to stop them), V crevice (a few bugs crawl out now and then and wander near it; it cannot be closed), D closed door, S switch, B bomb site, X way out, C captain, 1 2 3 teammates, e enemy.
${mapText(s)}

The captain says: "${words.replace(/"/g, "'")}"

Orders you can give each teammate:
- "follow": stay with the captain.
- "hold" with "x","y": go to that tile and hold it (fighting around it). Use the captain's or the pointed-at position when the captain says "here", "there", "to me" and the like.
- "wait": stay exactly where it is now.
- "work" with "spot": go and do that mission spot (hold a switch, plant the bomb, or go to the way out).
- "free": do the mission by its own judgement.
- "attack" with "x","y": shoot at the thing at that spot (a bug nest, a gas canister, an obstacle) until it breaks (it walks into range first), then go on with its current order. Bugs are fought by themselves; use this for things that do not move.
- "throw" with "x","y": throw a grenade at that spot now (it walks closer first if the spot is out of reach), then go on with its current order. Can be given together with another order to the same teammate as a separate entry.

Reply with ONLY one JSON object:
{"orders": [{"to": ["<name>", ...] or "all", "do": "follow" | "hold" | "wait" | "work" | "free" | "throw" | "attack", "x": <number>, "y": <number>, "spot": <spot number>, "reply": "<what that teammate answers, a few words of spoken Traditional Chinese, e.g. 收到，去左邊開關>"}]}
Teammates not mentioned keep their orders. If the words are not an order, give an empty "orders" list and put a short Traditional Chinese answer (at most about 20 characters) in "say". If you are unsure who or where, pick the most likely reading and say it in the reply. Replies are spoken out loud in a speech bubble: keep each one short.`;
}

/**
 * Claude's answer as orders, checked against the game: names known, places on the map, spots
 * that exist. Problems come back in words (Traditional Chinese) instead of half an answer.
 */
export function parseTalk(text: string, s: TalkSituation): { replies: SquadReply[]; say: string | null } | { error: string } {
  const a = text.indexOf('{'), z = text.lastIndexOf('}');
  let j: { orders?: unknown; say?: unknown };
  try {
    j = JSON.parse(text.slice(a, z + 1));
  } catch {
    return { error: 'Claude 的回覆看不懂' };
  }
  const list = Array.isArray(j.orders) ? j.orders : [];
  const { obs } = s;
  const { width: W, height: H } = obs.map;
  const replies: SquadReply[] = [];
  for (const raw of list as Record<string, unknown>[]) {
    if (!raw || typeof raw !== 'object') continue;
    const to = raw.to === 'all' ? SQUAD_NAMES.map((n) => n.seat) : (Array.isArray(raw.to) ? raw.to : [raw.to]).map((n) => SQUAD_NAMES.find((x) => x.name === n || x.colour === n || String(x.seat) === String(n))?.seat).filter((x): x is number => x !== undefined);
    if (!to.length) continue;
    const reply = typeof raw.reply === 'string' ? raw.reply.slice(0, 40) : '收到';
    for (const seat of to) {
      if (raw.do === 'throw' || raw.do === 'attack') {
        if (typeof raw.x === 'number' && typeof raw.y === 'number') replies.push({ seat, action: { kind: raw.do, x: Math.max(0, Math.min(W - 0.5, raw.x)), y: Math.max(0, Math.min(H - 0.5, raw.y)) }, reply });
        continue;
      }
      let order: SquadOrder | null = null;
      if (raw.do === 'follow') order = { kind: 'follow' };
      else if (raw.do === 'free') order = { kind: 'free' };
      else if (raw.do === 'wait') {
        const u = obs.units.find((x) => x.owner === seat && obs.content.units[x.type]?.hero);
        order = u ? { kind: 'hold', x: u.x, y: u.y } : { kind: 'follow' };
      } else if (raw.do === 'hold' && typeof raw.x === 'number' && typeof raw.y === 'number') {
        const p = floorNear(obs, Math.max(0, Math.min(W - 0.5, raw.x)), Math.max(0, Math.min(H - 0.5, raw.y)));
        if (p) order = { kind: 'hold', ...p };
      } else if (raw.do === 'work') {
        const spot = obs.mission?.objectives.find((o) => o.id === Number(raw.spot));
        if (spot) order = { kind: 'work', objectiveId: spot.id };
      }
      if (order) replies.push({ seat, order, reply });
    }
  }
  const say = typeof j.say === 'string' && j.say.trim() ? j.say.trim().slice(0, 60) : null;
  if (!replies.length && !say) return { error: '沒聽出要誰做什麼，換個說法試試' };
  return { replies, say };
}

/** The middle of the nearest floor tile (a spot in rock is moved out of it), within a few tiles. */
function floorNear(obs: Observation, x: number, y: number): { x: number; y: number } | null {
  const { width: W, height: H, terrain } = obs.map;
  const tx = Math.floor(x), ty = Math.floor(y);
  if (terrain[ty * W + tx] === 0) return { x, y };
  for (let r = 1; r <= 4; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = tx + dx, ny = ty + dy;
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && terrain[ny * W + nx] === 0) return { x: nx + 0.5, y: ny + 0.5 };
      }
  return null;
}
