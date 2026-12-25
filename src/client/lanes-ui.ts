// The lane game's own parts of the hero screen (v0.63, 英雄對抗; docs/hero-lanes.md): what to do
// now (the panel), what just happened (messages), the start and end cards, and what is drawn on
// the field for it — each enemy building's reach, the locked target, bars over buildings, the
// heroes' names and levels, an arrow to the next building to bring down, and a small map.
// Reads observations only; the screen (hero-lab.ts) owns the camera, the controls and the game.
import { TICK_RATE, alongLane, lanePoint, type Observation, type ObsLanes, type ObsLaneStructure, type ObsUnit } from '../sim/index';
import type { Vec } from '../sim/types';
import { laneMates, laneNear } from '../bots/lane-talk';
import { nextTarget } from '../bots/lane-orders';
import { esc } from './html';
import { heavyShot } from './hero-feel';

/** Colours by seat: our three heroes (blues and greens), theirs (reds), then each side's troops and buildings. */
export const LANE_COLORS = ['#4da3ff', '#45d1c4', '#8fd66b', '#ff6b57', '#ff9a4d', '#ff6fa8', '#5b8fd6', '#d9574a'];

/** The rock beside the lanes: darker and cooler than the road, so the road is the light thing and what stands on it shows. */
export const LANE_ROCK = { rock: '#5b615b', rockLight: '#727a72', rockDark: '#3f4440' };

const ROLE: Record<ObsLaneStructure['role'], string> = { tower: '防禦塔', fort: '堡壘', base: '主堡' };

/** What the screen lends this module to draw with. */
export interface LaneView {
  zoom: number;
  viewW: number;
  viewH: number;
  /** A ground point on screen (CSS pixels). */
  toScreen(x: number, y: number): { x: number; y: number };
  /** How far up the screen a height of `h` tiles reaches (pixels). */
  rise(h: number): number;
  unitHeight(u: ObsUnit): number;
  buildingHeight(id: number): number;
  /** The player's own hero when the screen draws it ahead of the game: where it is drawn. */
  own?: { id: number; x: number; y: number } | null;
}

const pct = (v: number): string => `${Math.max(0, Math.round(v * 100))}%`;

/** The lane the player's hero is on (nearest), or the first while it is down. */
function myLane(obs: Observation, L: ObsLanes): number {
  const me = obs.units.find((u) => u.id === obs.hero?.unitId);
  return me ? laneNear(L, me) : 0;
}

/** A building's hp as a share, when it is in sight. */
function hpOf(obs: Observation, id: number): number | null {
  const b = obs.buildings.find((x) => x.id === id);
  return b && b.visible && b.hp !== undefined ? b.hp / b.maxHp : null;
}

/** How far a building's shots reach from its middle (tiles). */
function reachOf(obs: Observation, s: ObsLaneStructure): number {
  const def = obs.content.buildings[s.type];
  return def?.attack ? def.attack.range + Math.max(def.w, def.h) / 2 : 0;
}

/** The panel: one line of what to do now; unfolded, how each lane stands and what the allies are doing. */
export function lanePanelHtml(obs: Observation, open: boolean, orderOf: (seat: number) => string, touch: boolean): string {
  const L = obs.lanes!;
  if (L.winner !== undefined) return L.winner === L.side ? '贏了：對方主堡倒了' : L.winner === null ? '平手：兩邊主堡同時倒下' : '輸了：我方主堡倒了';
  const bar = (v: number | null) => (v === null ? '' : ` <i class="bar"><b style="width:${pct(v)}"></b></i>`);
  const lane = myLane(obs, L);
  const next = nextTarget(L, lane, L.side);
  const back = obs.hero?.respawnIn ? `你倒下了，<b>${Math.ceil(obs.hero.respawnIn / TICK_RATE)} 秒</b>後在主堡回來` : '';
  const now = back || (next ? `跟著我方小兵，打掉<b>${esc(L.lanes[lane]!.name)}</b>的敵方<b>${ROLE[next.role]}</b>${bar(hpOf(obs, next.id))}` : '打掉對方主堡');
  if (!open) return now;
  const rows = L.lanes.map((ln, i) => {
    const theirs = nextTarget(L, i, L.side);
    const ours = L.structures.filter((s) => s.side === L.side && s.standing && s.lane === i).sort((a, b) => a.tier - b.tier)[0] ?? L.structures.find((s) => s.side === L.side && s.role === 'base');
    return `<br><span class="dim"><b>${esc(ln.name)}</b>：要打的是敵方${theirs ? ROLE[theirs.role] : '主堡'}${bar(theirs ? hpOf(obs, theirs.id) : null)}・我方守的是${ours ? ROLE[ours.role] : '主堡'}${bar(ours ? hpOf(obs, ours.id) : null)}</span>`;
  }).join('');
  const mates = laneMates(L, obs.playerId).map((n) => {
    const ret = L.returning.find((r) => r.player === n.seat);
    return `<span class="mate"><b style="color:${LANE_COLORS[n.seat]}">${esc(n.name)}</b>（${L.levels[n.seat] ?? 1} 級）：${esc(orderOf(n.seat))}${ret ? `（倒下，${Math.ceil(ret.inSeconds)} 秒後回來）` : ''}</span>`;
  }).join('');
  const wave = `<br><span class="dim">下一波小兵 ${Math.ceil(L.nextWaveIn)} 秒後出發・打倒敵方英雄 ${L.tally.heroes[L.side]} 次，我方倒下 ${L.tally.heroes[1 - L.side]} 次</span>`;
  const order = `<br><span class="dim">${touch ? '點「📣 下令」叫隊友推哪一路、回防或跟著你' : '按方向鍵（或「📣 下令」）叫隊友推哪一路、回防或跟著你'}</span>`;
  return `${now}${rows}${wave}${order}<div class="roster">${mates}</div>`;
}

/** The card shown before the game starts (and again from 「操作說明」): what the game is and how to play it. */
export function laneHelpHtml(obs: Observation, touch: boolean): string {
  const L = obs.lanes!;
  const H = obs.hero;
  const C = obs.content;
  const keys = ['左鍵', 'Q', 'E', 'R'];
  const skills = (H?.skills ?? []).map((s, i) => `<li><b>${touch ? '' : `${keys[i] ?? ''}　`}${esc(s.name)}</b>${C.skills[s.id]!.unlock > 1 ? `（${C.skills[s.id]!.unlock} 級才能用）` : ''}：${SKILL_HELP[s.id] ?? ''}</li>`).join('');
  const how = touch
    ? `<li><b>走路</b>：左半邊螢幕拖曳</li>
       <li><b>開火</b>：右半邊螢幕往要打的方向推，推著就連續開槍</li>
       <li><b>鎖定目標</b>：<b>點一下敵人或敵方建築</b>，英雄會一直打它（腳下有黃圈），不用一直按；點空地取消</li>
       <li><b>技能</b>：右下的技能按鈕按住、往要放的方向拖、放開就施放；只點一下就朝面向施放</li>
       <li><b>翻滾</b>：「翻滾」按鈕，翻滾中不會受傷</li>`
    : `<li><b>W A S D</b> 走路、<b>滑鼠</b>瞄準、按住<b>左鍵</b>開火</li>
       <li><b>右鍵點敵人或敵方建築：鎖定它</b>，英雄會一直打它（腳下有黃圈），不用一直按；右鍵點空地取消</li>
       <li><b>Q E R</b> 放技能（朝滑鼠的位置）、<b>Shift</b> 或<b>空白鍵</b>翻滾（翻滾中不會受傷）</li>`;
  return `<h3>英雄對抗 <small>${esc(L.name)}・測試中</small></h3>
    <p>你操作一位英雄，和兩名電腦隊友（<b style="color:${LANE_COLORS[1]}">獵鷹</b>、<b style="color:${LANE_COLORS[2]}">山貓</b>）一隊，對面也是三位英雄。兩邊的<b>小兵</b>會自己一波一波出發、沿著${L.lanes.map((l) => esc(l.name)).join('和')}往前打。<b>打掉對方主堡就贏</b>。</p>
    <ul>
      <li><b>照順序拆</b>：每條路上先是<b>防禦塔</b>，再來是主堡前的<b>堡壘</b>，最後才是<b>主堡</b>。前面的還在，後面的打不動（血條上有鎖）</li>
      <li><b>別自己衝塔</b>：走進塔的紅圈、圈裡沒有我方小兵，塔就打你，撐不了幾秒。<b>跟著小兵進去</b>，塔會先打小兵</li>
      <li>在塔的圈裡打對方英雄，塔會轉過來打你</li>
      <li>敵人倒在你附近就有經驗；升級時畫面上方出現「可以選天賦」，三選一</li>
      <li>倒下後過幾秒在主堡回來（等級越高等越久）；站在自己主堡旁邊會慢慢補血</li>
      <li>拆掉一條路的堡壘之後，那條路每一波都會多一名攻城兵</li>
    </ul>
    <p><b>操作</b></p><ul>${how}
      <li>站著不動被打，英雄會自己還擊</li></ul>
    <p><b>技能</b></p><ul>${skills}</ul>
    <p><b>指揮隊友</b>：${touch ? '點「📣 下令」，上下左右是四個常用指令' : '按<b>方向鍵</b>直接下四個常用指令（也可以點「📣 下令」、按 <b>Enter</b> 打字、按住 <b>V</b> 說話）'}，例如「大家推我這條路」「回防」「跟著我」。隊友沒收到命令時會自己各顧一條路。要在 Claude 裡打開遊戲，隊友才聽得懂你的話。</p>
    <p class="dim">說明打開時遊戲會暫停。${touch ? '' : '隨時可以按 H 再看一次。'}</p>
    <div class="hl-gobar"><button class="hl-go" data-hl="help">開始</button></div>`;
}

/** What each of the hero's skills does, in the player's words (by skill id; an unknown one gets none). */
const SKILL_HELP: Record<string, string> = {
  assault_rifle: '連發步槍，打到第一個擋路的敵人。主要的攻擊',
  frag: '丟到指定位置，一下子後爆炸，傷一圈敵人',
  concussion: '前方一道衝擊波，把敵人推遠並暈住一下',
  railgun: '蓄力半秒，一發貫穿整排敵人的重擊，要等很久才能再用',
};

/** The end card. */
export function laneEndHtml(obs: Observation): string {
  const L = obs.lanes!;
  const won = L.winner === L.side;
  const secs = Math.floor(obs.tick / TICK_RATE);
  const head = won ? '勝利！' : L.winner === null ? '平手' : '落敗';
  const why = won ? '對方主堡被打掉了。' : L.winner === null ? '兩邊的主堡同時倒下。' : '我方主堡被打掉了。';
  const me = L.side, them = 1 - L.side;
  return `<h3>${head}</h3><p>${why}</p>
    <p class="dim">打了 ${Math.floor(secs / 60)} 分 ${secs % 60} 秒・你 ${obs.hero?.level ?? 1} 級<br>
    我方：打倒英雄 ${L.tally.heroes[me]} 次、拆掉建築 ${L.tally.structures[me]} 座、打倒小兵 ${L.tally.troops[me]} 名<br>
    對方：打倒英雄 ${L.tally.heroes[them]} 次、拆掉建築 ${L.tally.structures[them]} 座、打倒小兵 ${L.tally.troops[them]} 名</p>
    <p><button data-hl="restart">再玩一次</button> <button data-hl="export">匯出這一局</button> <button data-hl="close">返回</button></p>`;
}

/** Messages for what changed this step, and how often each kind may repeat (ms). */
export class LaneNews {
  private last = new Map<string, number>();

  reset(): void {
    this.last.clear();
  }

  private once(key: string, now: number, every: number): boolean {
    if (now - (this.last.get(key) ?? -1e12) < every) return false;
    this.last.set(key, now);
    return true;
  }

  /** What to tell the player now (may be several lines; usually none). */
  update(obs: Observation, prev: Observation | null, now: number, touch: boolean): string[] {
    const L = obs.lanes, P = prev?.lanes;
    const out: string[] = [];
    if (!L || !P || L.winner !== undefined) return out;
    const name = (s: ObsLaneStructure) => `${s.lane >= 0 ? L.lanes[s.lane]!.name : ''}的${ROLE[s.role]}`;
    for (const s of L.structures) {
      const was = P.structures.find((x) => x.id === s.id);
      if (!was?.standing || s.standing) continue;
      if (s.side === L.side) out.push(`我方${name(s)}被打掉了！${s.role === 'fort' ? '主堡現在打得動了，快回防' : ''}`);
      else {
        const next = nextTarget(L, s.lane, L.side);
        out.push(`敵方${name(s)}倒了！${next ? `下一個目標：${ROLE[next.role]}` : ''}`);
      }
    }
    if (P.wave === 0 && L.wave === 1) out.push('小兵出發了：跟著他們往前推，塔會先打小兵');
    const H = obs.hero, PH = prev?.hero;
    if (H && PH) {
      if (H.level > PH.level) out.push(`升到 ${H.level} 級！${H.talentChoice ? (touch ? '點上方「可以選天賦」' : '按 T 選天賦') : ''}`);
      if (H.respawnIn !== null && PH.respawnIn === null) out.push(`你倒下了，${Math.ceil(H.respawnIn / TICK_RATE)} 秒後在主堡回來`);
      for (const [i, s] of H.skills.entries()) if (s.unlocked && PH.skills[i] && !PH.skills[i]!.unlocked) out.push(`${s.name}可以用了${touch ? '' : `（${['左鍵', 'Q', 'E', 'R'][i] ?? ''}）`}`);
    }
    for (const r of L.returning) if (r.player !== obs.playerId && !P.returning.some((x) => x.player === r.player)) out.push(`${laneMates(L, obs.playerId).find((n) => n.seat === r.player)?.name ?? '隊友'}倒下了，${Math.ceil(r.inSeconds)} 秒後回來`);
    if (L.tally.heroes[L.side]! > P.tally.heroes[L.side]!) out.push('打倒一名敵方英雄！趁現在推進');
    // A tower shooting you: said, with the way out.
    const me = obs.hero?.unitId;
    if (me != null && obs.events.some((e) => e.targetId === me && L.structures.some((s) => s.id === e.shooterId)) && this.once('tower', now, 6000)) out.push('防禦塔在打你！退出紅圈，等我方小兵先進去');
    // The base being hit.
    const base = L.structures.find((s) => s.side === L.side && s.role === 'base');
    const hp = base ? hpOf(obs, base.id) : null, was = base && prev ? hpOf(prev, base.id) : null;
    if (hp !== null && was !== null && hp < was && this.once('base', now, 15000)) out.push('我方主堡被攻擊了！');
    return out;
  }
}

/** Marks on the ground (drawn inside the ground's squash): enemy buildings' reach near the hero, and the locked target. */
export function drawLaneGround(g: CanvasRenderingContext2D, obs: Observation, v: LaneView, pulse: number): void {
  const L = obs.lanes!;
  const me = obs.units.find((u) => u.id === obs.hero?.unitId);
  const z = v.zoom;
  const army = L.sides[L.side]!.army;
  for (const s of L.structures) {
    if (s.side === L.side || !s.standing) continue;
    const r = reachOf(obs, s);
    if (!r || !me || Math.hypot(me.x - s.x, me.y - s.y) > r + 5) continue;
    // Safe to go in while troops of ours are inside (it shoots them first): the ring says which.
    const inside = Math.hypot(me.x - s.x, me.y - s.y) <= r;
    const tanks = obs.units.some((u) => u.owner === army && Math.hypot(u.x - s.x, u.y - s.y) <= r);
    const c = v.toScreen(s.x, s.y);
    g.save();
    g.setLineDash([10, 8]);
    g.lineWidth = inside && !tanks ? 4 : 2.5;
    g.strokeStyle = tanks ? 'rgba(255,200,90,0.55)' : `rgba(255,70,50,${inside ? 0.75 + 0.25 * pulse : 0.6})`;
    g.fillStyle = tanks ? 'rgba(255,200,90,0.04)' : `rgba(255,70,50,${inside ? 0.1 : 0.05})`;
    g.beginPath(); g.arc(c.x, c.y, r * z, 0, Math.PI * 2); g.fill(); g.stroke();
    g.restore();
  }
  // The locked target: a ring at its feet.
  const lock = me?.lock;
  if (lock) {
    const u = obs.units.find((x) => x.id === lock.id);
    const b = u ? undefined : obs.buildings.find((x) => x.id === lock.id);
    const at = u ? { x: u.x, y: u.y, r: (obs.content.units[u.type]?.radius ?? 0.4) + 0.35 } : b ? { x: b.tx + b.w / 2, y: b.ty + b.h / 2, r: Math.max(b.w, b.h) / 2 + 0.3 } : null;
    if (at) {
      const c = v.toScreen(at.x, at.y);
      g.save();
      g.strokeStyle = lock.own ? `rgba(255,214,90,${0.75 + 0.25 * pulse})` : 'rgba(255,214,90,0.5)';
      g.lineWidth = 3;
      g.setLineDash(lock.own ? [] : [6, 5]);
      g.beginPath(); g.arc(c.x, c.y, at.r * z, 0, Math.PI * 2); g.stroke();
      g.restore();
    }
  }
}

/** Over everything (screen space): bars and locks over buildings, heroes' names and levels, the arrow to the next building. */
export function drawLaneOver(ctx: CanvasRenderingContext2D, obs: Observation, prev: Observation | null, alpha: number, v: LaneView): void {
  const L = obs.lanes!;
  const z = v.zoom;
  ctx.textAlign = 'center';
  for (const b of obs.buildings) {
    const s = L.structures.find((x) => x.id === b.id);
    if (!s || !b.visible || b.hp === undefined) continue;
    const p = v.toScreen(b.tx + b.w / 2, b.ty + b.h / 2);
    const top = p.y - v.rise(v.buildingHeight(b.id)) - 12;
    const w = Math.max(46, b.w * z * 0.8);
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(p.x - w / 2 - 1, top - 1, w + 2, 8);
    ctx.fillStyle = s.shielded ? '#8d93a0' : LANE_COLORS[b.owner] ?? '#ccc';
    ctx.fillRect(p.x - w / 2, top, w * Math.max(0, b.hp / b.maxHp), 6);
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    const label = `${s.shielded ? '🔒 ' : ''}${ROLE[s.role]}`;
    ctx.strokeText(label, p.x, top - 5);
    ctx.fillStyle = s.side === L.side ? '#cfe6ff' : '#ffd0c8';
    ctx.fillText(label, p.x, top - 5);
  }
  // Heroes: a name for ours, 敵 for theirs, and everyone's level.
  const mates = laneMates(L, obs.playerId);
  ctx.font = 'bold 12px system-ui, sans-serif';
  for (const u of obs.units) {
    if (!obs.content.units[u.type]?.hero) continue;
    const pu = prev?.units.find((x) => x.id === u.id);
    const mine = v.own && v.own.id === u.id ? v.own : null;
    const x = mine ? mine.x : pu ? pu.x + (u.x - pu.x) * alpha : u.x, y = mine ? mine.y : pu ? pu.y + (u.y - pu.y) * alpha : u.y;
    const p = v.toScreen(x, y);
    const top = p.y - v.rise(v.unitHeight(u)) - z * 0.35 - 6;
    const ally = obs.allies.includes(u.owner);
    const name = u.owner === obs.playerId ? '你' : ally ? mates.find((n) => n.seat === u.owner)?.name ?? '隊友' : '敵方英雄';
    const text = `${name} ${u.heroLevel ?? L.levels[u.owner] ?? 1}級`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(text, p.x, top);
    ctx.fillStyle = LANE_COLORS[u.owner] ?? '#fff';
    ctx.fillText(text, p.x, top);
  }
  // Off screen: an arrow at the edge to the building to bring down next on the hero's lane. It shows the way to walk
  // (along the lane), not the straight line: that one runs through the rock between the two lanes.
  const lane = myLane(obs, L);
  const next = nextTarget(L, lane, L.side);
  if (next && obs.hero?.unitId != null) {
    const p = v.toScreen(next.x, next.y);
    const W = v.viewW, H = v.viewH;
    if (!(p.x > 30 && p.x < W - 30 && p.y > 30 && p.y < H - 30)) {
      const me = obs.units.find((u) => u.id === obs.hero!.unitId);
      const from = me ? v.toScreen(me.x, me.y) : { x: W / 2, y: H / 2 };
      const q = me ? v.toScreen(...xy(wayAlong(L.lanes[lane]!.path, me, next))) : p;
      const cx = W / 2, cy = H / 2, dx = q.x - from.x, dy = q.y - from.y;
      const k = Math.min((W / 2 - 34) / Math.abs(dx || 1), (H / 2 - 34) / Math.abs(dy || 1));
      const ex = cx + dx * k, ey = cy + dy * k, a = Math.atan2(dy, dx);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(a);
      ctx.fillStyle = 'rgba(255,214,90,0.9)';
      ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-6, -9); ctx.lineTo(-6, 9); ctx.closePath(); ctx.fill();
      ctx.restore();
      const label = `敵方${ROLE[next.role]}`;
      ctx.font = 'bold 13px system-ui, sans-serif';
      const w = ctx.measureText(label).width + 10;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(ex - Math.cos(a) * 30 - w / 2, ey - Math.sin(a) * 30 - 9, w, 18);
      ctx.fillStyle = '#ffd65a';
      ctx.fillText(label, ex - Math.cos(a) * 30, ey - Math.sin(a) * 30 + 4);
    }
  }
}

const xy = (p: Vec): [number, number] => [p.x, p.y];

/** Where to head for a place further along a lane: a point on the lane a few tiles on from where you are (the place itself once it is near). */
export function wayAlong(path: Vec[], from: Vec, to: Vec, ahead = 8): Vec {
  const here = alongLane(path, from).at, there = alongLane(path, to).at;
  if (Math.abs(there - here) <= ahead) return { x: to.x, y: to.y };
  return lanePoint(path, here + (there > here ? ahead : -ahead));
}

/** The small map: rock, lanes, buildings (a square each, hollow once fallen), troops and heroes in sight, and the view. */
export function drawLaneMap(cv: HTMLCanvasElement, obs: Observation, view: { x: number; y: number; w: number; h: number }): void {
  const L = obs.lanes!;
  const { width: W, height: H, terrain } = obs.map;
  const k = Math.max(1, Math.floor(Math.min(cv.width / W, cv.height / H)));
  const g = cv.getContext('2d')!;
  g.clearRect(0, 0, cv.width, cv.height);
  g.fillStyle = 'rgba(12,14,10,0.82)';
  g.fillRect(0, 0, W * k, H * k);
  g.fillStyle = 'rgba(160,150,120,0.5)';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (terrain[y * W + x] === 0) g.fillRect(x * k, y * k, k, k);
  for (const s of L.structures) {
    const d = (s.role === 'tower' ? 2 : 3) * k + 1;
    g.fillStyle = g.strokeStyle = LANE_COLORS[L.sides[s.side]!.army] ?? '#fff';
    g.lineWidth = 1;
    if (s.standing) g.fillRect(s.x * k - d / 2, s.y * k - d / 2, d, d);
    else g.strokeRect(s.x * k - d / 2 + 0.5, s.y * k - d / 2 + 0.5, d - 1, d - 1);
  }
  for (const u of obs.units) {
    const hero = !!obs.content.units[u.type]?.hero;
    g.fillStyle = LANE_COLORS[u.owner] ?? '#fff';
    const r = hero ? Math.max(2.5, k * 1.1) : Math.max(1, k * 0.5);
    g.beginPath(); g.arc(u.x * k, u.y * k, r, 0, Math.PI * 2); g.fill();
    if (u.owner === obs.playerId) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); }
  }
  g.strokeStyle = 'rgba(255,255,255,0.7)';
  g.lineWidth = 1;
  g.strokeRect(view.x * k + 0.5, view.y * k + 0.5, view.w * k, view.h * k);
}

/** What a game step should do to the screen so hits are felt (the screen applies it: hero-lab.ts). */
export interface LaneFeedback {
  /** Milliseconds everything holds still (a heavy hit landing, a hero or a building brought down). */
  hold: number;
  /** How hard the view shakes (pixels). */
  shake: number;
  /** 0..1: the red at the screen's edge when the player's hero is hurt. */
  hurt: number;
  /** Words that float up from a spot. */
  says: { x: number; y: number; text: string; color: string }[];
}

/**
 * Feedback for this step, from what the player can see: a heavy shot of theirs landing, a blast
 * of theirs that caught someone, a hit taken, an enemy hero or a building falling in view, a level gained.
 */
export function laneFeedback(obs: Observation, prev: Observation | null): LaneFeedback {
  const out: LaneFeedback = { hold: 0, shake: 0, hurt: 0, says: [] };
  const L = obs.lanes;
  if (!L || !prev) return out;
  const me = obs.hero?.unitId ?? -1;
  const was = new Map(prev.units.map((u) => [u.id, u]));
  const foe = (owner: number) => !obs.allies.includes(owner);
  for (const e of obs.events) {
    if (e.shooterId !== me) continue;
    if (e.fx === 'impact' && e.targetId && heavyShot(obs, e.skill)) { out.hold = Math.max(out.hold, 60); out.shake = Math.max(out.shake, 9); }
    // Every shot of the player's that lands gives the view a small jolt (a heavy one much more, above).
    else if (e.fx === 'impact' && e.targetId) out.shake = Math.max(out.shake, 2.5);
    if (e.fx === 'area') {
      // A blast of the player's: how many enemies it hurt.
      const hurt = obs.units.filter((u) => foe(u.owner) && (was.get(u.id)?.hp ?? u.hp) > u.hp + 1 && Math.hypot(u.x - e.x1, u.y - e.y1) <= (e.r ?? 0) + 1).length;
      if (hurt) { out.hold = Math.max(out.hold, 40); out.shake = Math.max(out.shake, Math.min(12, 5 + hurt * 1.5)); }
    }
  }
  const mine = obs.units.find((u) => u.id === me), before = was.get(me);
  if (mine && before && before.hp - mine.hp >= 3) {
    const share = (before.hp - mine.hp) / mine.maxHp;
    out.hurt = Math.min(1, 0.3 + share * 5);
    out.shake = Math.max(out.shake, Math.min(9, 2.5 + share * 60));
  }
  // An enemy hero gone from a place still in sight: it fell.
  const now = new Set(obs.units.map((u) => u.id));
  const W = obs.map.width;
  for (const u of prev.units) {
    if (now.has(u.id) || !foe(u.owner) || !obs.content.units[u.type]?.hero) continue;
    if (obs.vision[Math.floor(u.y) * W + Math.floor(u.x)] !== 2) continue;
    out.says.push({ x: u.x, y: u.y - 1, text: '擊倒！', color: '#ffd166' });
    out.hold = Math.max(out.hold, 90);
    out.shake = Math.max(out.shake, 12);
  }
  for (const s of L.structures) {
    const p = prev.lanes?.structures.find((x) => x.id === s.id);
    if (p?.standing && !s.standing && obs.vision[Math.floor(s.y) * W + Math.floor(s.x)] === 2) { out.hold = Math.max(out.hold, 80); out.shake = Math.max(out.shake, 16); out.says.push({ x: s.x, y: s.y - 1, text: '摧毀！', color: s.side === L.side ? '#ff8a7a' : '#ffd166' }); }
  }
  if (mine && obs.hero && prev.hero && obs.hero.level > prev.hero.level) out.says.push({ x: mine.x, y: mine.y - 1.4, text: `升到 ${obs.hero.level} 級！`, color: '#9fe8ff' });
  return out;
}
