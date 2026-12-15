import { describe, expect, it } from 'vitest';
import { asciiMap, briefing, cluster, diffEvents, rulesText } from '../src/mcp/situation';
import { observe, step } from '../src/sim/index';
import { addUnit, cmd, run, testGame } from './helpers';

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
