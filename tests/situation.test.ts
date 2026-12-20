import { describe, expect, it } from 'vitest';
import { asciiMap, briefing, cluster, diffEvents, rulesText } from '../src/mcp/situation';
import { observe, step } from '../src/sim/index';
import { addUnit, cmd, run, testGame } from './helpers';
import { compileContent } from '../src/content/compile';
import { LAB_SOURCE } from '../src/content/lab';

describe('situation briefing', () => {
  it('groups own units with ids, lists points, buildings, and hides what fog hides', () => {
    const s = testGame();
    const a = addUnit(s, 0, 'rifleman', 10, 5);
    const b = addUnit(s, 0, 'assault', 11, 5);
    const c = addUnit(s, 0, 'heavy', 25, 15);
    const hidden = addUnit(s, 1, 'rifleman', 30, 3);
    step(s);
    const { text, groups } = briefing(observe(s, 0));
    expect(groups.get('G1')).toEqual([a.id, b.id]);
    expect(groups.get('G2')).toEqual([c.id]);
    expect(text).toContain('rifleman×1 assault×1');
    expect(text).toContain('A (20,10) neutral');
    expect(text).toMatch(/hq#\d+ at \(1,8\)/);
    expect(text).not.toContain(`${hidden.id}(`);
    expect(text).toContain('enemy start position');
  });

  it('shows point zones: ours paying, ours empty, the enemy\'s to clear', () => {
    const s = testGame([], [{ x: 10, y: 10 }, { x: 20, y: 10 }, { x: 30, y: 10 }]);
    s.players[0]!.resources = 1000;
    s.players[1]!.resources = 1000;
    for (const [i, pid] of [[0, 0], [1, 0], [2, 1]] as const) {
      const cp = s.points[i]!;
      cp.owner = pid;
      cp.progressOwner = pid;
      cp.progress = 300;
    }
    s.vision[0]!.fill(2);
    s.vision[1]!.fill(2);
    expect(cmd(s, 0, { type: 'build', buildingType: 'collector', tx: 9, ty: 9 }).ok).toBe(true);
    expect(cmd(s, 0, { type: 'build', buildingType: 'tower', tx: 9, ty: 12 }).ok).toBe(true);
    expect(cmd(s, 1, { type: 'build', buildingType: 'collector', tx: 29, ty: 9 }).ok).toBe(true);
    run(s, 20 * 21);
    const { text } = briefing(observe(s, 0));
    expect(text).toMatch(/A \(10,10\) OURS \| collector#\d+ hp 400\/400, tower#\d+ hp 1200\/1200 \| paying/);
    expect(text).toMatch(/B \(20,10\) OURS \| EMPTY ZONE/);
    expect(text).toMatch(/C \(30,10\) ENEMY \| buildings unseen \| paying — destroy every building/);
    expect(rulesText()).toMatch(/ZONES:/);
    expect(asciiMap(observe(s, 0))).toContain('T');
  });

  it('clusters deterministically by proximity', () => {
    const us = [
      { id: 3, x: 0, y: 0 },
      { id: 1, x: 1, y: 0 },
      { id: 2, x: 20, y: 0 },
    ] as Parameters<typeof cluster>[0];
    expect(cluster(us).map((g) => g.units.map((u) => u.id))).toEqual([[1, 3], [2]]);
  });
});

describe('events between observations', () => {
  it('reports losses, attacks, new enemies, point changes; marks major ones', () => {
    const s = testGame();
    const a = addUnit(s, 0, 'rifleman', 15, 5);
    a.hp = 15;
    const scout = addUnit(s, 0, 'heavy', 14, 7); // keeps vision after the rifleman dies
    scout.hp = 1e9;
    step(s);
    const before = observe(s, 0);
    addUnit(s, 1, 'heavy', 19, 5);
    s.points[0]!.owner = 1;
    run(s, 60);
    const ev = diffEvents(before, observe(s, 0));
    const text = ev.map((e) => e.text).join('\n');
    expect(text).toMatch(/enemy spotted.*heavy×1/);
    expect(text).toMatch(/lost rifleman×1/);
    expect(text).toMatch(/point A is now ENEMY/);
    expect(ev.every((e) => e.major)).toBe(true);
  });

  it('new units are reported as minor', () => {
    const s = testGame();
    const hq = s.buildings.find((b) => b.owner === 0)!;
    const before = observe(s, 0);
    cmd(s, 0, { type: 'produce', buildingId: hq.id, unitType: 'rifleman' });
    run(s, 200);
    const ev = diffEvents(before, observe(s, 0));
    expect(ev).toEqual([expect.objectContaining({ major: false, text: expect.stringContaining('new units ready') })]);
  });
});

describe('static texts', () => {
  it('map shows fog, rocks, own hq and point letters', () => {
    const s = testGame([[3, 3]]);
    step(s);
    const m = asciiMap(observe(s, 0));
    expect(m).toContain('#');
    expect(m).toContain('?');
    expect(m).toContain('H');
    expect(m).toContain('A');
  });

  it('rules text includes live numbers', () => {
    expect(rulesText()).toMatch(/rifleman: hp 100/);
    expect(rulesText()).toMatch(/orders per second/);
  });
});

describe('skill effects in the briefing (patrol #64)', () => {
  it('lists shots in flight, effects about to happen, statuses and obstacles', () => {
    const s = testGame();
    const mine = addUnit(s, 0, 'rifleman', 10, 5);
    const foe = addUnit(s, 1, 'rifleman', 12, 5);
    step(s);
    const prev = observe(s, 0);
    const obs = observe(s, 0);
    obs.units.find((u) => u.id === mine.id)!.buffs = ['status:stun'];
    obs.units.find((u) => u.id === foe.id)!.buffs = ['status:slow'];
    obs.missiles = [{ id: 90, owner: 1, skill: 'rifle', x: 11.5, y: 5, dx: -1, dy: 0 }];
    obs.pending = [
      { id: 91, kind: 'lob', owner: 1, skill: 'grenade', x: 10, y: 5, dx: 1, dy: 0, inTicks: 14, totalTicks: 20, fromX: 12, fromY: 5, shape: { shape: 'circle', radius: 2.3 } },
      { id: 92, kind: 'cast', owner: 0, skill: 'concussion', x: 10, y: 5, dx: 1, dy: 0, inTicks: 4, totalTicks: 6 },
    ];
    obs.props = [{ id: 93, type: 'rocks', tx: 4, ty: 4, w: 1, h: 1, hp: 200, maxHp: 260 }];
    const { text } = briefing(obs);
    expect(text).toMatch(/IN FLIGHT: ENEMY rifle shot at \(11\.5,5\) heading \(-1,0\)/);
    expect(text).toMatch(/INCOMING: ENEMY grenade thrown, lands at \(10,5\) in 0\.7s \(circle radius 2\.3\)/);
    expect(text).toMatch(/INCOMING: our concussion being wound up/);
    expect(text).toMatch(/affected by stun×1/);
    expect(text).toContain(`${foe.id}(100hp slow)`);
    expect(text).toMatch(/Obstacles \(1;.*\n  rocks#93 at \(4,4\) size 1x1 hp 200\/260/);
    expect(asciiMap(obs).split('\n').find((l) => l.startsWith('  4 '))).toMatch(/^ {2}4 .{4}%/);
    // A new enemy blast is a major event, so wait_for_event wakes up for it.
    const ev = diffEvents(prev, obs);
    expect(ev).toContainEqual({ text: expect.stringMatching(/ENEMY grenade thrown/), major: true });
    expect(ev.some((e) => /concussion/.test(e.text))).toBe(false);
  });

  it('effects skills keep seconds in their numbers: rules text does not divide them again', () => {
    const src = JSON.parse(JSON.stringify(LAB_SOURCE));
    src.skills.grenade.p.duration = 2;
    const text = rulesText(compileContent(src));
    expect(text).toMatch(/skill 3 grenade \(point.*duration 2s/);
    // Built-in kinds are compiled to ticks and still shown in seconds.
    expect(rulesText()).not.toMatch(/duration 0\.\d+s/);
  });
});
