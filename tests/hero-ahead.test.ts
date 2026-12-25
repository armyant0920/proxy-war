// The player's own hero drawn ahead of the game (v0.63): the screen moves it every frame from
// the input, and asks the game at each step for exactly the move it has drawn (a steer with a
// pace), so the game lands where the picture is: no wait at the press, no pull back at the stop.
import { describe, expect, it } from 'vitest';
import { HeroAhead } from '../src/client/hero-ahead';
import { applyCommand, createLanes, step, TICK_RATE } from '../src/sim/index';
import { LANES_CONTENT, LANE_LEVELS } from '../src/content/lanes';

const FRAME = 1000 / 60, STEP_MS = 1000 / TICK_RATE, SPEED = 4;
const open = () => true;

/** Drive the picture and a stand-in for the game: `input(t)` is the stick at time t (ms); `wall` stops the game's hero at that x. */
function run(ms: number, input: (t: number) => { x: number; y: number }, wall = Infinity) {
  const a = new HeroAhead();
  const game = { x: 10, y: 10 };
  a.reset(game);
  let acc = 0;
  const drawn: number[] = [];
  const paces: number[] = [];
  for (let t = FRAME; t <= ms; t += FRAME) {
    a.frame(FRAME, input(t), SPEED, open);
    acc += FRAME;
    while (acc >= STEP_MS) {
      acc -= STEP_MS;
      const st = a.beforeStep(acc, game, SPEED / TICK_RATE);
      if (st.steer) {
        paces.push(st.steer.pace);
        game.x = Math.min(wall, game.x + (st.steer.dx * st.steer.pace * SPEED) / TICK_RATE);
        game.y += (st.steer.dy * st.steer.pace * SPEED) / TICK_RATE;
      }
      a.afterStep(game, st.want);
    }
    drawn.push(a.pos().x);
  }
  return { drawn, paces, game, a };
}

describe('the own hero drawn ahead', () => {
  it('moves in the very first frame after the press, whatever moment of the game\'s step it comes at', () => {
    for (const at of [0, 10, 20, 30, 40, 49]) {
      const { drawn } = run(400, (t) => (t >= 100 + at ? { x: 1, y: 0 } : { x: 0, y: 0 }));
      const first = drawn.findIndex((x) => x > 10 + 1e-9);
      expect(first * FRAME, `pressed ${at} ms into a step`).toBeLessThanOrEqual(100 + at + FRAME);
    }
  });

  it('walks at the hero\'s speed, the game landing on the picture at every step (full pace once under way)', () => {
    const { drawn, paces, game, a } = run(2000, () => ({ x: 1, y: 0 }));
    const speed = (drawn[drawn.length - 1]! - drawn[10]!) / ((drawn.length - 11) * FRAME / 1000);
    expect(speed).toBeCloseTo(SPEED, 6);
    expect(paces.slice(1).every((p) => Math.abs(p - 1) < 1e-9)).toBe(true);
    // The game is never more than one step behind the picture.
    expect(a.pos().x - game.x).toBeLessThanOrEqual(SPEED / TICK_RATE + 1e-9);
    for (let i = 1; i < drawn.length; i++) expect(drawn[i]! - drawn[i - 1]!).toBeCloseTo((SPEED * FRAME) / 1000, 9);
  });

  it('stops where it is drawn: the last step is asked for at part pace, and the picture never comes back', () => {
    const { drawn, paces, game, a } = run(1200, (t) => (t < 630 ? { x: 1, y: 0 } : { x: 0, y: 0 }));
    expect(paces[paces.length - 1]!).toBeLessThan(1);
    for (let i = 1; i < drawn.length; i++) expect(drawn[i]!).toBeGreaterThanOrEqual(drawn[i - 1]! - 1e-9);
    expect(game.x).toBeCloseTo(a.pos().x, 9);
  });

  it('a turn half way through a step is one move for the game: where the picture went', () => {
    const { game, a } = run(1000, (t) => (t < 420 ? { x: 1, y: 0 } : t < 800 ? { x: 0, y: 1 } : { x: 0, y: 0 }));
    expect(game.x).toBeCloseTo(a.pos().x, 9);
    expect(game.y).toBeCloseTo(a.pos().y, 9);
    expect(game.y).toBeGreaterThan(11);
  });

  it('something the screen did not know stops the game\'s hero: the picture is put right without a jump', () => {
    const { drawn, game } = run(2000, () => ({ x: 1, y: 0 }), 12);
    expect(game.x).toBe(12);
    // It never runs on more than a step past the wall, and no frame moves more than a normal one.
    expect(Math.max(...drawn)).toBeLessThan(12 + SPEED / TICK_RATE + 0.05);
    for (let i = 1; i < drawn.length; i++) expect(Math.abs(drawn[i]! - drawn[i - 1]!)).toBeLessThan((SPEED * FRAME) / 1000 + 1e-9);
  });

  it('follows the game while the hero is not in the player\'s hands, and goes on from there without a jump', () => {
    const a = new HeroAhead();
    a.reset({ x: 10, y: 10 });
    a.frame(FRAME, { x: 1, y: 0 }, SPEED, open);
    const before = a.pos();
    // Thrown back three tiles by the game.
    a.follow({ x: 7, y: 10 }, FRAME);
    expect(Math.abs(a.pos().x - before.x)).toBeLessThan(0.8);
    for (let i = 0; i < 30; i++) a.follow({ x: 7, y: 10 }, FRAME);
    expect(a.pos().x).toBeCloseTo(7, 2);
    // Somewhere else altogether (it came back at its base): the picture just goes there.
    a.afterStep({ x: 40, y: 30 }, { x: 7, y: 10 });
    expect(a.pos()).toEqual({ x: 40, y: 30 });
  });
});

describe('steer with a pace (the game\'s side of it)', () => {
  it('walks that share of a step, and refuses a pace that is not over 0 and up to 1', () => {
    const s = createLanes(LANE_LEVELS[0]!.level, LANES_CONTENT, 1, [0]);
    s.lanes!.nextWave = 1e9;
    const h = s.units.find((u) => u.id === s.players[0]!.hero!.unitId)!;
    h.x = 36;
    h.y = 20;
    const full = LANES_CONTENT.units.striker!.speed / TICK_RATE;
    expect(applyCommand(s, 0, { type: 'steer', unitIds: [h.id], dx: 0, dy: 1, pace: 0.25, autoFire: false }).ok).toBe(true);
    step(s);
    expect(h.y - 20).toBeCloseTo(full * 0.25, 9);
    applyCommand(s, 0, { type: 'steer', unitIds: [h.id], dx: 0, dy: 1, autoFire: false });
    step(s);
    expect(h.y - 20).toBeCloseTo(full * 1.25, 9);
    for (const pace of [0, -1, 1.5, NaN]) expect(applyCommand(s, 0, { type: 'steer', unitIds: [h.id], dx: 0, dy: 1, pace }).ok, String(pace)).toBe(false);
  });

  it('a roll calls off a skill being wound up (attacks can be cancelled by the roll)', () => {
    const s = createLanes(LANE_LEVELS[0]!.level, LANES_CONTENT, 1, [0]);
    s.lanes!.nextWave = 1e9;
    s.players[0]!.hero!.level = 4;
    const h = s.units.find((u) => u.id === s.players[0]!.hero!.unitId)!;
    h.x = 36;
    h.y = 20;
    applyCommand(s, 0, { type: 'steer', unitIds: [h.id], dx: 0, dy: 0, autoFire: false });
    const rail = LANES_CONTENT.heroes.striker!.skills.indexOf('railgun');
    expect(applyCommand(s, 0, { type: 'useSkill', slot: rail, x: 36, y: 30 }).ok).toBe(true);
    step(s);
    expect(h.busyUntil).toBeGreaterThan(s.tick);
    expect(applyCommand(s, 0, { type: 'roll', dx: 0, dy: -1 }).ok).toBe(true);
    for (let i = 0; i < 20; i++) step(s);
    expect(s.missiles.length + s.pending.length).toBe(0);
    expect(h.y).toBeLessThan(20 - 2.5);
  });
});
