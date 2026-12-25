// A replay as a timeline, for looking into what happened in a match (npm run replay -- file --timeline).
// Rebuilds the game step by step and writes, every few seconds, where everyone is and what they
// are doing, and in between the moments that matter: someone goes down or comes back, a
// teammate steps out of a blast, a spot is worked or let go, an obstacle breaks, the captain
// gives an order. Text for whoever reads it (a developer, or Claude) — plain lines.
import { TICK_RATE, objectiveActive, step, unitDef, unitStats, type GameState, type Unit } from '../sim/index';
import { ReplayCursor, runReplay, type ReplayFile } from './replay';

const NAMES: Record<number, string> = { 0: '隊長', 1: '獵鷹', 2: '山貓', 3: '烏鴉' };
const fmt = (tick: number) => {
  const s = tick / TICK_RATE;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
};
const at = (u: { x: number; y: number }) => `(${u.x.toFixed(1)},${u.y.toFixed(1)})`;

function orderText(s: GameState, u: Unit): string {
  const o = u.order;
  switch (o.type) {
    case 'guard': return o.auto ? '跟隨' : `守${at(o)}`;
    case 'interact': {
      const spot = s.mission?.objectives.find((x) => x.id === o.objectiveId);
      return `做${spot?.kind ?? '?'}#${o.objectiveId}`;
    }
    case 'dodge': return `閃避→${at(o)}`;
    case 'move': return `走→${at(o)}`;
    case 'attackMove': return `攻擊移動→${at(o)}`;
    case 'steer': return '操作中';
    default: return o.type;
  }
}

/** Who a unit is, in a line: teammates by call sign, creatures by type and id. */
function who(s: GameState, u: Unit): string {
  if (s.mission?.squad.includes(u.owner)) return NAMES[u.owner] ?? `P${u.owner}`;
  return `${unitDef(s, u.type).name ?? u.type}#${u.id}`;
}

export interface TimelineOptions {
  /** Seconds between full snapshots. */
  every?: number;
  /** Only from / until this many seconds. */
  from?: number;
  until?: number;
}

export function timeline(r: ReplayFile, opts: TimelineOptions = {}): string {
  const every = Math.max(1, Math.round((opts.every ?? 5) * TICK_RATE));
  const from = Math.round((opts.from ?? 0) * TICK_RATE);
  const until = Math.min(r.tick, Math.round((opts.until ?? Infinity) * TICK_RATE));
  const s = runReplay({ ...r, tick: r.tick }, 0);
  const cursor = new ReplayCursor(r);
  const out: string[] = [];
  const say = (tick: number, line: string) => { if (tick >= from) out.push(`${fmt(tick)}  ${line}`); };
  const talk = [...(r.talk ?? [])];

  // What was true last step, to notice changes.
  const heroHp = new Map<number, number>();
  const heroOrder = new Map<number, string>();
  const workers = new Map<number, number>();
  let phase = s.mission?.phase;
  let props = new Map(s.props.map((p) => [p.id, p] as const));
  let creatures = new Set(s.units.filter((u) => !s.mission?.squad.includes(u.owner)).map((u) => u.id));

  const snapshot = () => {
    const m = s.mission;
    const lines: string[] = [`—— ${fmt(s.tick)} ——`];
    if (m) lines.push(`任務：${m.phase}${m.begun ? '' : '（等隊長下令，還沒開始計時）'}  ${m.objectives.map((o) => `${o.kind}#${o.id}${o.done ? '完成' : objectiveActive(m, o) ? (o.by ? ` 進度${Math.round((o.progress / Math.max(1, o.hold)) * 100)}%` : ' 沒人') : ' 未開放'}`).join('  ')}`);
    for (const p of s.mission?.squad ?? []) {
      const h = s.units.find((u) => u.id === s.players[p]?.hero?.unitId && u.hp > 0);
      const back = s.players[p]?.hero?.respawnAt ?? null;
      lines.push(h ? `  ${NAMES[p]} ${at(h)} 血${Math.round(h.hp)}/${Math.round(unitStats(s, h).maxHp)} ${orderText(s, h)}${h.targetId ? ` 目標#${h.targetId}` : ''}` : `  ${NAMES[p]} 倒下${back !== null ? `，${Math.ceil((back - s.tick) / TICK_RATE)} 秒後回來` : ''}`);
    }
    const foes = s.units.filter((u) => u.hp > 0 && !s.mission?.squad.includes(u.owner));
    const byType = new Map<string, number>();
    for (const u of foes) byType.set(unitDef(s, u.type).name ?? u.type, (byType.get(unitDef(s, u.type).name ?? u.type) ?? 0) + 1);
    lines.push(`  蟲 ${foes.length} 隻：${[...byType].map(([k, v]) => `${k}${v}`).join(' ')}`);
    // The ones closest to the squad (what is about to matter).
    const squad = s.units.filter((u) => s.mission?.squad.includes(u.owner) && u.hp > 0);
    const near = foes
      .map((u) => ({ u, d: Math.min(...squad.map((h) => Math.hypot(h.x - u.x, h.y - u.y))) }))
      .sort((a, b) => a.d - b.d || a.u.id - b.u.id)
      .slice(0, 5);
    if (near.length) lines.push(`  最近的蟲：${near.map(({ u, d }) => `${who(s, u)}${at(u)} 距${d.toFixed(1)} ${u.order.type}${u.burrowed ? '（埋著）' : ''}`).join('；')}`);
    if (s.tick >= from) out.push(...lines);
  };

  snapshot();
  while (s.tick < until && !s.over) {
    while (talk.length && talk[0]!.tick <= s.tick) {
      const t = talk.shift()!;
      say(t.tick, `🗣 隊長：「${t.words}」→ ${t.error ? `看不懂（${t.error.slice(0, 120)}）` : t.orders.join('；') || '（沒有命令）'}`);
    }
    step(s, cursor.take(s.tick));
    const tick = s.tick;
    // Heroes: down, back, hurt badly, change of what they do.
    for (const p of s.mission?.squad ?? []) {
      const h = s.units.find((u) => u.id === s.players[p]?.hero?.unitId);
      const hp = h && h.hp > 0 ? h.hp : 0;
      const was = heroHp.get(p);
      if (was !== undefined && was > 0 && hp <= 0) say(tick, `💀 ${NAMES[p]} 倒下${h ? ` 在 ${at(h)}` : ''}`);
      if (was !== undefined && was <= 0 && hp > 0) say(tick, `↩ ${NAMES[p]} 回來了 ${at(h!)}`);
      if (was !== undefined && hp > 0 && was - hp >= 60) say(tick, `💥 ${NAMES[p]} 一下少了 ${Math.round(was - hp)} 血（剩 ${Math.round(hp)}）`);
      heroHp.set(p, hp);
      if (h && hp > 0) {
        const o = h.order.type === 'dodge' ? 'dodge' : h.order.type === 'interact' ? `interact${h.order.objectiveId}` : h.order.type;
        const before = heroOrder.get(p);
        if (before !== undefined && before !== o && (o === 'dodge' || o.startsWith('interact') || before.startsWith('interact') || before === 'dodge')) say(tick, `${NAMES[p]}：${orderText(s, h)}`);
        heroOrder.set(p, o);
      }
    }
    // Mission spots: someone starts or stops working one; the phase moves on.
    for (const o of s.mission?.objectives ?? []) {
      const was = workers.get(o.id) ?? 0;
      if (was !== o.by) {
        const w = s.units.find((u) => u.id === (o.by || was));
        say(tick, o.by ? `▶ ${w ? who(s, w) : '?'} 開始做 ${o.kind}#${o.id}` : `■ ${o.kind}#${o.id} 沒人做了（進度 ${Math.round((o.progress / Math.max(1, o.hold)) * 100)}%）`);
        workers.set(o.id, o.by);
      }
    }
    if (s.mission && s.mission.phase !== phase) {
      say(tick, `★ 任務階段：${phase} → ${s.mission.phase}${phase === 'door' ? '（門打開了）' : ''}`);
      phase = s.mission.phase;
    }
    // Obstacles that broke (a gas canister going off shows here).
    const now = new Map(s.props.map((p) => [p.id, p] as const));
    for (const [id, p] of props) if (!now.has(id) && !(p.type === 'door' && s.mission?.phase !== 'door')) say(tick, `🧱 ${p.type} 在 (${p.tx},${p.ty}) 被打破`);
    props = now;
    // Creatures that came (waves, the hunter) — counted, not listed one by one.
    const ids = new Set(s.units.filter((u) => !s.mission?.squad.includes(u.owner) && u.hp > 0).map((u) => u.id));
    const fresh = [...ids].filter((id) => !creatures.has(id));
    if (fresh.length) {
      const us = fresh.map((id) => s.units.find((u) => u.id === id)!);
      say(tick, `🐛 出現 ${us.length} 隻：${us.map((u) => `${who(s, u)}${at(u)}`).slice(0, 6).join(' ')}${us.length > 6 ? ' …' : ''}`);
    }
    creatures = new Set([...creatures, ...ids]);
    if (tick % every === 0) snapshot();
  }
  if (s.over) say(s.tick, `結束：${s.winner === null ? '平手' : s.mission?.phase === 'won' ? '任務成功' : '任務失敗'}`);
  return out.join('\n');
}

/** The player's device during the match (exported from the page): smoothness, sticks, fingers. */
export function deviceReport(c: import('../client/client-log').ClientLog): string {
  const out: string[] = ['', '—— 玩家裝置 ——', `${c.device.ua}`, `畫面 ${c.device.view}（螢幕 ${c.device.screen}，像素比 ${c.device.dpr}）${c.device.cores ? `，${c.device.cores} 核` : ''}${c.device.memory ? `，記憶體約 ${c.device.memory} GB` : ''}`];
  if (c.gl) {
    const g = c.gl;
    out.push(`3D：${g.state === 'ok' ? '有' : g.state === 'lost' ? '被收走' : '沒有'}${g.gpu ? `（${g.gpu}）` : ''}${g.losses ? `，被收走 ${g.losses} 次` : ''}${g.blank ? '，試畫是空白' : ''}${g.plain ? '，玩家切到簡化畫法' : ''}${g.softMs !== undefined ? `，簡化畫法每張 ${g.softMs} ms、${g.softTris} 個面` : ''}`);
    if (g.probe) out.push(`  瀏覽器的回答：webgl2 ${g.probe.webgl2 ? '給' : '不給'}、webgl ${g.probe.webgl ? '給' : '不給'}${g.probe.framed ? '，頁面在別的頁面裡' : ''}${g.probe.why ? `，「${g.probe.why}」` : ''}`);
  }
  out.push('', '順暢度（每 5 秒）：秒  每秒張數  最慢一張  遊戲/畫面/3D/其他 ms  卡住(>50ms)  每張步數');
  for (const f of c.fps) out.push(`  ${(f.t / 1000).toFixed(0).padStart(4)}s  ${String(f.fps).padStart(3)}  ${String(f.worst).padStart(5)}ms  ${f.sim}/${f.draw}/${f.gl}/${f.other}  ${f.stalls}  ${f.steps}`);
  // Seconds the aim stick was pushed but nothing was fired, or shots were refused.
  const dry = c.sticks.filter((s) => s.aim !== null && s.aim > 20 && s.shots === 0 && !s.holds);
  const refused = c.sticks.filter((s) => s.refused > 0);
  out.push('', `瞄準搖桿推著卻沒有開槍的秒數：${dry.length}${dry.length ? `（${dry.slice(0, 12).map((s) => `${(s.t / 1000).toFixed(0)}s`).join(' ')}${dry.length > 12 ? ' …' : ''}）` : ''}`);
  out.push(`開槍被拒絕的秒數：${refused.length}${refused.length ? `（${refused.slice(0, 8).map((s) => `${(s.t / 1000).toFixed(0)}s ${s.refused} 次 ${s.why ?? ''}`).join('、')}）` : ''}`);
  const music = c.sticks.filter((s) => s.music).length;
  out.push(`音樂開著的秒數：${music} / ${c.sticks.length}；音效開著的秒數：${c.sticks.filter((s) => s.sound).length}`);
  const held = c.sticks.filter((s) => s.aim !== null);
  out.push(`瞄準搖桿算是按著的秒數：${held.length} / ${c.sticks.length}`);
  out.push('', '手指（最近的）：時間  事件  指標  位置  之後的移動/瞄準搖桿');
  for (const i of c.input.slice(-60)) out.push(`  ${(i.t / 1000).toFixed(1).padStart(6)}s  ${i.ev.padEnd(6)}  ${String(i.id).padStart(3)} ${i.kind}  ${i.at.padEnd(11)}  ${i.move ?? '-'} / ${i.aim ?? '-'}`);
  return out.join('\n');
}
