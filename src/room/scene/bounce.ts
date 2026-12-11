/**
 * A ball bouncing straight up and down on a hard floor, worked out as it would
 * happen.
 *
 * In the air three things act on it: its weight; the air it has to push out of
 * its way, which resists it as the square of its speed; and the little that the
 * air it displaces bears it up. Against the floor it is a bag of air under
 * pressure. It flattens, and the floor pushes back with that pressure over the
 * patch that is flat. Some of what it came down with is lost in the flattening,
 * the more of it the harder it lands, which is why each bounce is lower than
 * the last, and why a high bounce loses more of itself than a low one.
 *
 * It keeps to the line it is on, since nothing here pushes it sideways. It may
 * turn as it goes.
 */

/** What a ball is, as far as bouncing goes. */
export interface Ball {
  /** Its radius, in metres, and its mass, in kilograms. */
  radius: number;
  mass: number;
  /** How hard it is pumped up: the pressure inside it over the pressure outside, in pascals. */
  pressure: number;
  /**
   * How much of its speed it comes back off a hard floor with, landing gently; and how much less
   * for each metre a second it lands at.
   */
  bounce: number;
  deaden: number;
}

/**
 * A basketball of the full size, pumped up as the game requires: let fall from 1.8 m, it comes back
 * to about 1.3.
 */
export const BASKETBALL: Ball = {
  radius: 0.12,
  mass: 0.62,
  pressure: 55_000,
  bounce: 0.84,
  deaden: 0.0125,
};

/**
 * How things fall, in metres a second gained each second; how heavy the air is, in kilograms a
 * cubic metre; and how hard a ball is to push through it.
 */
const GRAVITY = 9.81;
const AIR = 1.2;
const DRAG = 0.47;
/**
 * How long each step of the working-out is, in seconds. A bounce is over in about a hundredth of a
 * second, so this is short beside it.
 */
const STEP = 1 / 2400;
/**
 * The slowest landing that is still a bounce, in metres a second. One slower than this rises less
 * than a hair's breadth, and is the ball coming to rest.
 */
const SETTLED = 0.06;
/**
 * What a push does. The first sends it `HOP` metres up. Each one after that, until it next lies
 * still, sends it higher than it was already bouncing: by `AGAIN` of that height, and by a hop that
 * is `MORE` longer for each push there has been, up to `MOST` of them.
 */
const HOP = 0.15;
const AGAIN = 0.25;
const MORE = 0.35;
const MOST = 8;
/** The fastest it is ever let go, in metres a second. */
const FASTEST = 9.5;

type Turn = [x: number, y: number, z: number, w: number];

export class Bounce {
  /**
   * How high its middle is above the floor, in metres, and how fast that is rising, in metres a
   * second.
   */
  y: number;
  v = 0;
  /**
   * How it has turned from how it lay, and how fast it is turning, in radians a second about each
   * of three axes.
   */
  turned: Turn = [0, 0, 0, 1];
  spin: [number, number, number] = [0, 0, 0];
  /** How many times it has been pushed since it last lay still. */
  pushes = 0;
  /** True from the first push until it lies still again. */
  moving = false;
  /**
   * Each time it has landed, or met the ceiling, since this was last emptied: how fast it was going
   * into it, in metres a second.
   */
  hits: { speed: number; ceiling: boolean }[] = [];
  /**
   * Where its middle is when it lies still: a little under its radius, since its own weight
   * flattens it.
   */
  readonly rest: number;
  /** How fast it was going when it met what it is now pressed against; null in the air. */
  private met: number | null = null;
  /**
   * Time that has been asked for and not yet worked out, and how long it has been pressed against
   * the floor.
   */
  private owed = 0;
  private pressed = 0;

  /**
   * `ceiling` is how high the ceiling is, if there is one to hit. `chance` gives numbers from 0 to
   * 1, as `Math.random` does: it is what turns the ball, and nothing else.
   */
  constructor(
    readonly ball: Ball = BASKETBALL,
    readonly ceiling = Infinity,
    private readonly chance: () => number = Math.random,
  ) {
    // Where the floor's push is its weight: the smaller root of pressure × the flat patch = weight.
    const { radius } = ball;
    const patch = (this.weight * ball.mass) / (ball.pressure * Math.PI);
    this.rest = Math.sqrt(Math.max(0, radius * radius - patch));
    this.y = this.rest;
  }

  /**
   * What the ball weighs in air, to the kilogram: gravity, less what the air it displaces bears up.
   */
  private get weight() {
    const { radius, mass } = this.ball;
    return GRAVITY * (1 - (AIR * (4 / 3) * Math.PI * radius ** 3) / mass);
  }

  /**
   * How far out of round it is pressed, in metres: against the floor if that is positive, against
   * the ceiling if negative.
   */
  get squash(): number {
    const { radius } = this.ball;
    if (this.y < radius) {
      return radius - this.y;
    }
    return this.y + radius > this.ceiling ? this.ceiling - radius - this.y : 0;
  }

  /**
   * Pushes it up, as a hand under it would, with whatever it takes to send it higher than it was
   * bouncing. How much higher depends on how high that was, and on how many pushes it has had since
   * it last lay still.
   */
  push(): void {
    // How high it is bouncing as things stand: where it is, and how much further its speed would
    // carry it.
    const pull = this.weight;
    const above = this.y - this.rest;
    const bouncing = Math.max(0, above) + (this.v * this.v) / (2 * pull);
    const reach = bouncing * (1 + AGAIN) + HOP * (1 + MORE * Math.min(this.pushes, MOST));
    this.v = Math.min(FASTEST, Math.sqrt(2 * pull * Math.max(0, reach - above)));
    for (let axis = 0; axis < 3; axis++) {
      this.spin[axis] = Math.max(-5, Math.min(5, this.spin[axis]! + (this.chance() * 2 - 1) * 1.6));
    }
    this.pushes++;
    this.moving = true;
    this.pressed = 0;
  }

  /** Works out where it is `seconds` later. */
  step(seconds: number): void {
    if (!this.moving) {
      return;
    }
    // A pause in the asking, as when the page is hidden, is not made up for.
    this.owed = Math.min(this.owed + seconds, 0.1);
    while (this.owed >= STEP) {
      this.owed -= STEP;
      if (!this.advance(STEP)) {
        this.owed = 0;
        return;
      }
    }
  }

  /**
   * How fast its speed is changing, in metres a second each second, at a given height and speed.
   */
  private pull(y: number, v: number): number {
    const { radius, mass, pressure } = this.ball;
    let pull =
      -this.weight - (Math.sign(v) * 0.5 * AIR * DRAG * Math.PI * radius * radius * v * v) / mass;
    const down = radius - y;
    const up = y + radius - this.ceiling;
    const dent = down > 0 ? down : up > 0 ? up : 0;
    if (dent > 0 && this.met !== null) {
      // How fast it is being flattened further, which is what is lost to: it gives back less than
      // it took.
      const closing = down > 0 ? -v : v;
      const kept = Math.min(0.95, Math.max(0.5, this.ball.bounce - this.ball.deaden * this.met));
      const push =
        pressure *
        Math.PI *
        (2 * radius * dent - dent * dent) *
        Math.max(0, 1 + ((8 * (1 - kept)) / (5 * kept)) * (closing / this.met));
      pull += ((down > 0 ? 1 : -1) * push) / mass;
    }
    return pull;
  }

  /** Moves it on by a step. False once it has come to lie still. */
  private advance(dt: number): boolean {
    const { radius } = this.ball;
    const touching = this.y < radius || this.y + radius > this.ceiling;
    if (touching && this.met === null) {
      // It has just landed, or met the ceiling.
      const speed = Math.abs(this.v);
      const floor = this.y < radius;
      if (floor && speed < SETTLED) {
        this.settle();
        return false;
      }
      this.met = Math.max(speed, SETTLED);
      // Which is heard, unless it is only being pushed off from where it lay.
      if (floor ? this.v < 0 : this.v > 0) {
        this.hits.push({ speed, ceiling: !floor });
      }
      // Whatever it lands on takes some of its turning from it, and gives it a little of its own.
      for (let axis = 0; axis < 3; axis++) {
        this.spin[axis] =
          this.spin[axis]! * (axis === 1 ? 0.9 : 0.72) + (this.chance() * 2 - 1) * 0.22 * speed;
      }
    } else if (!touching) {
      this.met = null;
    }
    // Lying against the floor with nothing left to it is lying still.
    this.pressed = this.y < radius ? this.pressed + dt : 0;
    if (this.pressed > 0.12 && Math.abs(this.v) < SETTLED) {
      this.settle();
      return false;
    }

    // The fourth-order rule of Runge and Kutta: four soundings of the pull over the step, weighed
    // together.
    const { y, v } = this;
    const a1 = this.pull(y, v);
    const a2 = this.pull(y + (v * dt) / 2, v + (a1 * dt) / 2);
    const a3 = this.pull(y + (v * dt) / 2 + (a1 * dt * dt) / 4, v + (a2 * dt) / 2);
    const a4 = this.pull(y + v * dt + (a2 * dt * dt) / 2, v + a3 * dt);
    this.y = y + v * dt + ((a1 + a2 + a3) * dt * dt) / 6;
    this.v = v + ((a1 + 2 * a2 + 2 * a3 + a4) * dt) / 6;

    // It turns as it goes, and the air slows the turning, though not by much.
    const [sx, sy, sz] = this.spin;
    const [qx, qy, qz, qw] = this.turned;
    const h = dt / 2;
    const turned: Turn = [
      qx + h * (sx * qw + sy * qz - sz * qy),
      qy + h * (sy * qw + sz * qx - sx * qz),
      qz + h * (sz * qw + sx * qy - sy * qx),
      qw - h * (sx * qx + sy * qy + sz * qz),
    ];
    const size = Math.hypot(...turned);
    this.turned = turned.map((part) => part / size) as Turn;
    const slowed = Math.exp(-dt / 12);
    this.spin = [sx * slowed, sy * slowed, sz * slowed];
    return true;
  }

  private settle() {
    this.y = this.rest;
    this.v = 0;
    this.spin = [0, 0, 0];
    this.met = null;
    this.pushes = 0;
    this.pressed = 0;
    this.moving = false;
  }
}
