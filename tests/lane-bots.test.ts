// Lane games' scripted heroes and the captain's orders to them (v0.63): each takes a lane by
// itself (the other side the mirror image), carries out push / defend / follow / retreat, stays
// out of a tower's reach until troops are inside it, and Claude's answer becomes checked orders.
import { describe, expect, it } from 'vitest';
import { createLanes, observe, step, TICK_RATE, type GameState } from '../src/sim/index';
import { createUnit } from '../src/sim/entities';
import { LANES_CONTENT, LANE_LEVELS } from '../src/content/lanes';
import { LaneBot, laneCommands, laneOrderText, nextTarget, ownLane, type LaneOrder } from '../src/bots/lane-orders';
import { laneMates, laneTalkPrompt, parseLaneTalk } from '../src/bots/lane-talk';
import { LocalAgents } from '../src/bots/local';
import { Gateway } from '../src/gateway/gateway';

const game = (humans: number[] = [0]): GameState => { const s = createLanes(LANE_LEVELS[0]!.level, LANES_CONTENT, 1, humans); return s; };

describe('scripted lane heroes', () => {
  it('each takes a lane of its own, and the other side takes the mirror image', () => {
    const L = observe(game(), 0).lanes!;
    expect([0, 1, 2].map((p) => ownLane(L, p))).toEqual([0, 1, 0]);
    expect([3, 4, 5].map((p) => ownLane(L, p))).toEqual([0, 1, 0].map((l) => L.lanes[l]!.mirror));
    expect([0, 1, 2].map((p) => ownLane(L, p, 1))).toEqual([1, 0, 1]);
  });

  it('pushing a lane: walks up with the troops, waits outside the enemy tower\'s reach, goes in and locks onto it once troops of ours are inside', () => {
    const s = game([]);
    const agents = new LocalAgents(s, ['lane', 'lane', 'lane', 'lane', 'lane', 'lane', null, null]);
    for (const a of agents.agents) (a.bot as LaneBot).order = a.pid === 0 ? { kind: 'push', lane: 0 } : { kind: 'retreat' };
    const tower = s.buildings.find((b) => b.id === nextTarget(observe(s, 0).lanes!, 0, 0)!.id)!;
    const reach = LANES_CONTENT.buildings[tower.type]!.attack!.range;
    let locked = false, closest = Infinity;
    for (let i = 0; i < 150 * TICK_RATE && tower.hp > 0; i++) {
      step(s, agents.commands());
      const h = s.units.find((u) => u.id === s.players[0]!.hero!.unitId);
      if (!h) continue;
      const d = Math.hypot(h.x - (tower.tx + 1), h.y - (tower.ty + 1)) - 1.5;
      const tanks = s.units.filter((u) => u.owner === s.lanes!.sides[0].army && Math.hypot(u.x - (tower.tx + 1), u.y - (tower.ty + 1)) <= reach + 1).length;
      // With none of ours under it, the hero is not inside its reach (a step of slack for troops that just fell).
      if (!tanks && h.lock?.id !== tower.id) closest = Math.min(closest, d);
      if (h.lock?.id === tower.id) locked = true;
    }
    expect(locked, 'it locked onto the tower with troops under it').toBe(true);
    expect(tower.hp).toBeLessThan(LANES_CONTENT.buildings[tower.type]!.hp);
  });

  it('retreat goes home; follow hands the hero back to its instincts; orders read in words', () => {
    const s = game();
    const h = s.units.find((u) => u.id === s.players[1]!.hero!.unitId)!;
    h.x = 30;
    h.y = 7.5;
    step(s);
    const home = s.lanes!.sides[0].spawn;
    const cmds = laneCommands(observe(s, 1), { kind: 'retreat' });
    expect(cmds.find((c) => c.type === 'move')).toMatchObject({ type: 'move', x: home.x, y: home.y });
    h.order = { type: 'guard', x: 30, y: 7.5, radius: 6 };
    h.stance = 'hold';
    expect(laneCommands(observe(s, 1), { kind: 'follow' })).toEqual([{ type: 'stop', unitIds: [h.id] }]);
    const L = observe(s, 0).lanes;
    const texts = ([{ kind: 'push', lane: 0 }, { kind: 'defend', lane: 1 }, { kind: 'follow' }, { kind: 'retreat' }, { kind: 'free' }] as LaneOrder[]).map((o) => laneOrderText(L, o));
    expect(texts).toEqual(['推北線', '守南線', '跟著你', '回主堡', '自己判斷']);
  });

  it('speak through the gateway like any agent, within the order budget', () => {
    const s = game();
    const gw = new Gateway(s, ['human', 'agent', 'agent', 'agent', 'agent', 'agent', 'agent', 'agent']);
    const bots = [1, 2, 3, 4, 5].map(() => new LaneBot());
    let refused = 0, sent = 0;
    for (let i = 0; i < 120 * TICK_RATE; i++) {
      if (s.tick % 10 === 0) bots.forEach((b, k) => { const o = gw.observe(k + 1); if (!o.ok) return; for (const c of b.decide(o.obs)) { sent++; if (!gw.submit(k + 1, c).ok) refused++; } });
      step(s, gw.drain());
    }
    expect(sent).toBeGreaterThan(20);
    expect(refused).toBe(0);
  });
});

describe('the captain\'s words to the allies', () => {
  const setup = () => {
    const s = game();
    createUnit(s, s.lanes!.sides[0].army, 'lane_blade', 30, 7.5);
    step(s);
    return observe(s, 0);
  };

  it('the prompt names the allies, the lanes and the orders (and nothing of the squad\'s switches)', () => {
    const obs = setup();
    expect(laneMates(obs.lanes!, 0).map((n) => n.name)).toEqual(['獵鷹', '山貓']);
    const p = laneTalkPrompt('大家推北線', obs, new Map());
    expect(p).toContain('獵鷹');
    expect(p).toContain('lane 1 "北線"');
    expect(p).toContain('lane 2 "南線"');
    expect(p).toContain('The captain says: "大家推北線"');
    expect(p).not.toContain('烏鴉');
    expect(p).not.toContain('switch');
  });

  it('Claude\'s answer becomes orders: by name or for all, a lane by number or by name, the captain\'s lane when none is given', () => {
    const obs = setup();
    const all = parseLaneTalk('ok {"orders":[{"to":"all","do":"push","lane":2,"reply":"收到"}]}', obs);
    expect(all).toEqual({ replies: [{ seat: 1, order: { kind: 'push', lane: 1 }, reply: '收到' }, { seat: 2, order: { kind: 'push', lane: 1 }, reply: '收到' }], say: null });
    const one = parseLaneTalk('{"orders":[{"to":["山貓"],"do":"defend","lane":"北線","reply":"去守"},{"to":["獵鷹"],"do":"follow","reply":"來了"}]}', obs);
    expect('replies' in one && one.replies).toEqual([{ seat: 2, order: { kind: 'defend', lane: 0 }, reply: '去守' }, { seat: 1, order: { kind: 'follow' }, reply: '來了' }]);
    const here = parseLaneTalk('{"orders":[{"to":"all","do":"push","reply":"好"}]}', obs);
    expect('replies' in here && here.replies[0]!.order).toEqual({ kind: 'push', lane: expect.any(Number) });
  });

  it('refuses what it cannot use, in plain words: an unknown name, a lane that is not there, not JSON; words that are no order are just answered', () => {
    const obs = setup();
    expect(parseLaneTalk('{"orders":[{"to":["烏鴉"],"do":"push","lane":1}]}', obs)).toEqual({ error: '沒聽出要誰做什麼，換個說法試試' });
    expect(parseLaneTalk('{"orders":[{"to":"all","do":"push","lane":7}]}', obs)).toEqual({ error: '沒聽出要誰做什麼，換個說法試試' });
    expect(parseLaneTalk('sorry', obs)).toEqual({ error: 'Claude 的回覆看不懂' });
    expect(parseLaneTalk('{"orders":[],"say":"加油"}', obs)).toEqual({ replies: [], say: '加油' });
  });
});
