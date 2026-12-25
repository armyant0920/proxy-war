// The player's own hero, drawn ahead of the game (v0.63). The game steps 20 times a second and a
// command given now is applied at the next step, so a hero drawn from the game's states alone
// answers the stick up to a step late and then is shown a further step behind. Here the screen
// keeps its own position for that one hero: it moves it every drawn frame from the input, and
// at each game step it asks the game for exactly the move it has drawn since the last one (a
// `steer` with a direction and a `pace`, never more than the hero's speed). The game stays the
// authority: where it ends up differs (a wall the screen did not know, a shove, a slow), the
// screen's position is put right, and the difference fades out of the picture over a few frames
// instead of jumping. No DOM here: plain numbers, tested on their own.

export interface Vec2 { x: number; y: number }

/** Milliseconds over which a correction fades out of the picture (about two thirds of it in this time). */
const SETTLE_MS = 70;
/** Tiles: further than this from where the game says the hero is, the picture just goes there (it came back somewhere else). */
const SNAP = 2.5;

export class HeroAhead {
  /** Where the hero is, by the screen's own reckoning (the game agrees at each step unless something got in the way). */
  private p: Vec2 = { x: 0, y: 0 };
  /** What is left of past corrections: added to the drawn position, fading to nothing. */
  private fix: Vec2 = { x: 0, y: 0 };
  /** The way and how fast (tiles a second) it is moving by the input now. */
  private v: Vec2 = { x: 0, y: 0 };
  private started = false;
  /**
   * The game did not make the move last asked for (something in the way the screen cannot see:
   * another body). Until it does, the picture waits where the game has the hero and each step
   * asks for a plain step the way the stick points.
   */
  private blocked = false;
  /** How far the move last asked for was (tiles). */
  private asked = 0;

  /** Start (or start again) from where the game has the hero. */
  reset(at: Vec2): void {
    this.p = { x: at.x, y: at.y };
    this.fix = { x: 0, y: 0 };
    this.v = { x: 0, y: 0 };
    this.started = true;
    this.blocked = false;
  }

  get ready(): boolean {
    return this.started;
  }

  /**
   * One drawn frame: move by the input (`dir` a unit vector or zero, `speed` tiles a second; zero
   * speed when the hero cannot walk now). `fits(x, y)` says whether the body may stand there, as
   * far as the screen can tell; blocked, it slides along one axis, as the game does.
   */
  frame(dtMs: number, dir: Vec2, speed: number, fits: (x: number, y: number) => boolean): void {
    this.v = { x: dir.x * speed, y: dir.y * speed };
    const dt = this.blocked ? 0 : dtMs / 1000;
    const nx = this.p.x + this.v.x * dt, ny = this.p.y + this.v.y * dt;
    if (fits(nx, ny)) this.p = { x: nx, y: ny };
    else if (this.v.x !== 0 && fits(nx, this.p.y)) this.p.x = nx;
    else if (this.v.y !== 0 && fits(this.p.x, ny)) this.p.y = ny;
    const k = Math.exp(-dtMs / SETTLE_MS);
    this.fix.x *= k;
    this.fix.y *= k;
  }

  /** Where to draw the hero now. */
  pos(): Vec2 {
    return { x: this.p.x + this.fix.x, y: this.p.y + this.fix.y };
  }

  /** The way it is moving now (tiles a second), for the camera to lean toward. */
  velocity(): Vec2 {
    return { x: this.v.x, y: this.v.y };
  }

  /**
   * A game step is about to run; it happened `leftoverMs` ago by the clock (the frame overshot it
   * by that much). The move to ask the game for: from where it has the hero (`at`) to where the
   * screen had it at that instant, as a direction and a share of a full step (`step` tiles); null
   * for standing still. Also returns that spot, to compare with where the game ends up.
   */
  beforeStep(leftoverMs: number, at: Vec2, step: number): { want: Vec2; steer: { dx: number; dy: number; pace: number } | null } {
    const speed = Math.sqrt(this.v.x * this.v.x + this.v.y * this.v.y);
    if (this.blocked && speed > 0 && step > 0) {
      // Waiting on the game: try a plain step the way the stick points.
      this.asked = step;
      return { want: { x: at.x + (this.v.x / speed) * step, y: at.y + (this.v.y / speed) * step }, steer: { dx: this.v.x / speed, dy: this.v.y / speed, pace: 1 } };
    }
    this.blocked = false;
    const want = { x: this.p.x - (this.v.x * leftoverMs) / 1000, y: this.p.y - (this.v.y * leftoverMs) / 1000 };
    const dx = want.x - at.x, dy = want.y - at.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    this.asked = d;
    if (d < 1e-4 || step <= 0) return { want, steer: null };
    return { want, steer: { dx: dx / d, dy: dy / d, pace: Math.max(0.01, Math.min(1, d / step)) } };
  }

  /**
   * The step ran: the game has the hero at `at`, the screen expected `want`. The difference is
   * taken into the screen's position at once and out of the picture slowly (the drawn hero does
   * not jump); a big one (it came back at its base) is simply gone to.
   */
  afterStep(at: Vec2, want: Vec2): void {
    const ex = at.x - want.x, ey = at.y - want.y;
    if (ex * ex + ey * ey > SNAP * SNAP) { this.reset(at); return; }
    const miss = Math.sqrt(ex * ex + ey * ey);
    if (this.blocked) {
      // Still waiting (or free again): the picture is where the game is.
      const drawn = this.pos();
      this.blocked = miss > this.asked * 0.5;
      this.p = { x: at.x, y: at.y };
      this.fix = { x: drawn.x - at.x, y: drawn.y - at.y };
      return;
    }
    if (this.asked > 0.02 && miss > this.asked * 0.5) this.blocked = true;
    this.p.x += ex;
    this.p.y += ey;
    this.fix.x -= ex;
    this.fix.y -= ey;
  }

  /**
   * Not in the player's hands this frame (thrown back, rolling, down): the drawn position is the
   * game's own (`at`, already smoothed between its steps by the caller); when control comes back
   * it carries on from there without a jump.
   */
  follow(at: Vec2, dtMs: number): void {
    const drawn = this.pos();
    this.p = { x: at.x, y: at.y };
    this.v = { x: 0, y: 0 };
    // Keep what is drawn where it was, and let the difference fade.
    const k = Math.exp(-dtMs / SETTLE_MS);
    this.fix = { x: (drawn.x - at.x) * k, y: (drawn.y - at.y) * k };
    if (this.fix.x * this.fix.x + this.fix.y * this.fix.y > SNAP * SNAP) this.fix = { x: 0, y: 0 };
  }
}
