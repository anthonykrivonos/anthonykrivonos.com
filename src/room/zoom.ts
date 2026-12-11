/**
 * Zoom level as a damped spring. `u` is 0 on the page and grows as the visitor
 * zooms out; gestures move a target and the spring follows it.
 */

/** Below this, letting go springs back to the page. */
const ENTER_THRESHOLD = 0.07;
/** A release this close to a resting stop settles on it. */
const MAGNET = 0.09;
/** How far past the last stop a gesture can stretch. */
const OVERSHOOT = 0.12;
/** A gesture counts as released after this long without input. */
const RELEASE_MS = 140;
/**
 * A finger on the screen says when it lifts, and is believed to be there until it does: but not for
 * longer than this without a sign of it.
 */
const FORGOTTEN_MS = 3000;
/** A scroll that has moved the camera less than this is put back where it began. */
const SLIP = 0.05;
/** A scroll let go this share of the way from one stop to the next goes on to the next. */
const EAGER = 0.35;
/**
 * A scroll has been thrown once it has gone this fast, in zoom levels a second, and let go once it
 * has slowed to this share of its fastest.
 */
const THROWN = 0.2;
const SPENT = 0.7;
/** How far a thrown scroll has yet to run: this many seconds at the speed it is going. */
const CARRY = 0.3;

/**
 * Where a scroll comes to rest once it is let go: always on a stop, as a page of a book falls to
 * one side or the other. `from` is where the camera was when the scroll began, `to` where it had
 * got to, and `out` whether it was last moving outwards.
 *
 * A scroll that has hardly moved is put back where it began. Any other lands on the nearer of the
 * stops either side of it, leaning the way it was going. And one that went somewhere, and was still
 * going that way, gets at least one stop on from where it began, so that a single notch of a mouse
 * wheel is a step.
 */
export function landing(stops: number[], from: number, to: number, out: boolean): number {
  const reach = Math.min(stops[stops.length - 1]!, Math.max(0, to));
  if (Math.abs(reach - from) < SLIP) {
    return from;
  }
  const above = stops.findIndex((stop) => stop >= reach);
  const high = stops[above]!;
  const low = stops[Math.max(0, above - 1)]!;
  const share = high > low ? (reach - low) / (high - low) : 1;
  const rest = out ? (share > EAGER ? high : low) : 1 - share > EAGER ? low : high;
  if (Math.abs(rest - from) > 1e-6 || reach > from !== out) {
    return rest;
  }
  return (
    (out
      ? stops.find((stop) => stop > from + 1e-6)
      : stops.findLast((stop) => stop < from - 1e-6)) ?? from
  );
}

export class Zoom {
  u = 0;
  target = 0;
  private velocity = 0;
  private raw = 0;
  private lastInput = -Infinity;
  private held = false;
  /**
   * Whether the gesture in hand is a scroll, which comes to rest on a stop, and where the camera
   * was, or was bound for, when it began.
   */
  private paged = false;
  private from = 0;
  /**
   * Which way a scroll has been going of late; what its last few events covered, in how long; and
   * the fastest it has gone.
   */
  private drift = 0;
  private flow = 0;
  private span = 0;
  private best = 0;
  private stamp = 0;
  /** How many events running a scroll has slowed, or has gone against the way it was thrown. */
  private slowing = 0;
  private against = 0;
  /**
   * A scroll that is still arriving but no longer leads the camera: thrown and let go, or turned on
   * a wheel a notch at a time.
   */
  private loose: "thrown" | "notched" | null = null;
  /**
   * The slowest a thrown scroll has been since it was let go, and its speed a moment ago: it should
   * be dying away.
   */
  private floor = 0;
  private mark = { speed: 0, at: 0 };
  /**
   * There are fingers on the screen leading the camera. They are followed until they lift, however
   * still they are held.
   */
  private fingers = false;
  /**
   * The nearest the camera may come to rest: 0, which is the page, unless something keeps it
   * further out. A gesture can stretch a little nearer than this, as it can past the last stop, and
   * is put back.
   */
  private nearest = 0;

  /** `stops` are the resting zoom levels in ascending order, starting with 0. */
  constructor(public stops: number[]) {}

  private get max() {
    return this.stops[this.stops.length - 1]!;
  }

  get least(): number {
    return this.nearest;
  }
  /**
   * Keeps the camera this far out, or further: one that is nearer, or bound nearer, is sent there.
   */
  set least(level: number) {
    this.nearest = Math.max(0, level);
    if (this.target < this.nearest) {
      this.target = this.nearest;
      this.raw = Math.max(this.raw, this.nearest);
      this.from = Math.max(this.from, this.nearest);
    }
  }

  /** True while a continuous gesture is in progress. */
  get gesturing(): boolean {
    return this.held;
  }

  /** True once the spring has come to rest on its target. */
  get settled(): boolean {
    return !this.held && this.u === this.target && this.velocity === 0;
  }

  /**
   * True when there is no further in to go: the camera is on the page or bound for it, or as near
   * as it may come, and the scroll that sent it there has run its length.
   */
  get home(): boolean {
    return this.target <= this.nearest && this.raw <= this.nearest;
  }

  /**
   * Continuous input that can be let go anywhere, such as a pinch. Positive zooms out. `led` says
   * that it is fingers on a screen doing it, which will say when they lift (see `drop`).
   */
  nudge(du: number, now: number, led = false): void {
    if (!this.held) {
      this.raw = this.target;
    }
    this.paged = false;
    this.loose = null;
    this.lastInput = now;
    this.fingers = led;
    this.lead(du);
  }

  /**
   * Continuous input that comes to rest on a stop: scrolling. Positive zooms out. `stamp` is when
   * the scroll was made, which can be a while before it is heard of. Returns false if it leaves the
   * camera nothing new to do.
   *
   * While fingers lead, the camera follows them. But a trackpad goes on sending a scroll for a
   * second or two after the fingers have left it, more and more slowly. The camera does not wait
   * that out: once a scroll that was thrown is seen to be dying away, it makes for the stop the
   * scroll would carry it to, and what is left of the scroll runs on without it. And a wheel that
   * turns a notch at a time gives nothing to follow, so each notch is taken straight to where it
   * leads.
   *
   * `led` says that it is a finger on a screen doing the scrolling. None of that is true of a
   * finger: it sends nothing once it has lifted, and says when it does (see `drop`). Until then the
   * camera follows it, however fast it goes or slowly, and waits for it while it is held still.
   */
  pull(du: number, now: number, stamp = now, led = false): boolean {
    const fresh = led
      ? !(this.fingers && this.paged && this.held)
      : !this.paged || now - this.lastInput > RELEASE_MS || !(this.held || this.loose);
    const gap = fresh ? 16 : Math.min(50, Math.max(1, stamp - this.stamp));
    this.lastInput = now;
    this.stamp = stamp;
    if (fresh) {
      this.paged = true;
      this.raw = this.from = this.target;
      this.drift = this.flow = this.span = this.best = this.slowing = 0;
      this.loose = !led && Math.abs(du) >= SLIP ? "notched" : null;
    }
    // Which way it has been going of late. Fingers often slip back a little as they lift, and that
    // is not a change of mind.
    this.drift = this.drift * 0.7 + du;
    this.fingers = led;
    if (led) {
      this.lead(du);
      return true;
    }
    if (this.loose === "notched") {
      this.held = false;
      this.raw = Math.min(this.max, Math.max(this.nearest, this.raw + du));
      this.target = this.rest(this.raw, this.drift > 0);
      return true;
    }
    // How fast it is going: what the last few events covered, over the time they took. Events can
    // arrive in a bunch after a busy moment, so no one of them is to be believed about it.
    const before = this.span ? Math.abs(this.flow / this.span) : 0;
    this.flow = this.flow * 0.6 + du;
    this.span = this.span * 0.6 + gap / 1000;
    const pace = this.flow / this.span;
    const speed = Math.abs(pace);
    if (this.loose) {
      // Let go, and running on by itself: slower all the time, and the same way. Anything else is
      // fingers again.
      this.against = du * this.drift < 0 && Math.abs(du) > 0.001 ? this.against + 1 : 0;
      let dying = stamp - this.mark.at < 150;
      if (!dying) {
        dying = speed < THROWN || speed <= 0.8 * this.mark.speed;
        this.mark = { speed, at: stamp };
      }
      if (
        dying &&
        gap < 50 &&
        this.against < 2 &&
        speed <= Math.max(1.5 * this.floor, this.floor + 0.1)
      ) {
        this.floor = Math.min(this.floor, speed);
        this.raw = Math.max(0, this.raw + du);
        return false;
      }
      // They lead from where the camera has got to, on a new journey: one that starts from the stop
      // the last was bound for.
      this.loose = null;
      this.from = this.target;
      this.raw = this.u;
      this.best = speed;
      this.slowing = 0;
    } else {
      this.best = Math.max(this.best, speed);
      this.slowing = speed < before ? this.slowing + 1 : 0;
      if (this.best >= THROWN && speed <= SPENT * this.best && this.slowing >= 3 && du * pace > 0) {
        // It is let go only if it is going somewhere. One that would be put back is followed to the
        // last, since the fingers may still be on it.
        const reach = Math.max(0, this.raw + du);
        const rest = this.rest(reach + pace * CARRY, pace > 0);
        if (rest !== this.from) {
          this.loose = "thrown";
          this.held = false;
          this.floor = speed;
          this.mark = { speed, at: stamp };
          this.against = 0;
          this.raw = reach;
          this.target = rest;
          return true;
        }
      }
    }
    this.lead(du);
    return true;
  }

  /**
   * Where a scroll that has got to `to` comes to rest: on a stop, and no nearer than the camera may
   * come.
   */
  private rest(to: number, out: boolean) {
    return Math.max(this.nearest, landing(this.stops, this.from, to, out));
  }

  /**
   * Moves what the camera follows by `du`, and has it follow closely. Past the last stop it
   * stretches, and gives less and less; and so it does nearer than it may come to rest, if that is
   * not the page.
   */
  private lead(du: number) {
    this.held = true;
    this.raw = Math.min(this.max + 2, Math.max(this.nearest && this.nearest - 2, this.raw + du));
    const over = this.raw - this.max;
    const under = this.nearest - this.raw;
    this.target =
      over > 0
        ? this.max + OVERSHOOT * (1 - Math.exp(-over / OVERSHOOT))
        : under > 0
          ? this.nearest - OVERSHOOT * (1 - Math.exp(-under / OVERSHOOT))
          : this.raw;
  }

  /**
   * The fingers that were leading the camera have lifted. It comes to rest from where they left it.
   */
  drop(): void {
    if (!this.fingers) {
      return;
    }
    this.fingers = false;
    if (this.held) {
      this.release();
    }
  }

  /** Discrete input, such as a keyboard shortcut. Positive goes one stop further out. */
  step(direction: 1 | -1): void {
    this.held = false;
    this.loose = null;
    const from = this.target;
    const next =
      direction > 0
        ? this.stops.find((stop) => stop > from + 0.02)
        : [...this.stops].reverse().find((stop) => stop < from - 0.02);
    this.target = Math.max(this.nearest, next ?? (direction > 0 ? this.max : 0));
  }

  /** Go back to the page: or as near it as the camera may come. */
  reset(): void {
    this.held = false;
    this.loose = null;
    this.target = this.nearest;
  }

  /**
   * Replaces the resting stops. A zoom resting on one of them moves to the stop that took its
   * place.
   */
  setStops(stops: number[]): void {
    const index = this.stops.findIndex((stop) => Math.abs(stop - this.target) < 1e-6);
    this.stops = stops;
    if (index > 0) {
      this.target = stops[Math.min(index, stops.length - 1)]!;
    } else if (this.target > this.max) {
      this.target = this.max;
    }
  }

  /** Where a released gesture comes to rest. */
  private release() {
    this.held = false;
    this.fingers = false;
    if (this.paged) {
      this.target = this.rest(this.target, this.drift > 0);
      return;
    }
    if (this.target < Math.max(ENTER_THRESHOLD, this.nearest)) {
      this.target = this.nearest;
      return;
    }
    if (this.target > this.max) {
      this.target = this.max;
      return;
    }
    for (const stop of this.stops) {
      if (stop > 0 && Math.abs(this.target - stop) < MAGNET) {
        this.target = stop;
        return;
      }
    }
  }

  /** Advances the spring by `dt` seconds. Returns true while it is still moving. */
  tick(now: number, dt: number): boolean {
    if (this.held && now - this.lastInput > (this.fingers ? FORGOTTEN_MS : RELEASE_MS)) {
      this.release();
    }
    // Follow the fingers closely; glide to a stop once released.
    const stiffness = this.held ? 900 : 190;
    const damping = 2 * Math.sqrt(stiffness);
    const steps = Math.max(1, Math.ceil(Math.min(dt, 0.1) / 0.004));
    const h = Math.min(dt, 0.1) / steps;
    for (let i = 0; i < steps; i++) {
      this.velocity += (stiffness * (this.target - this.u) - damping * this.velocity) * h;
      this.u += this.velocity * h;
    }
    if (!this.held && Math.abs(this.target - this.u) < 1e-4 && Math.abs(this.velocity) < 1e-3) {
      this.u = this.target;
      this.velocity = 0;
      return false;
    }
    if (this.u < 0) {
      this.u = 0;
      this.velocity = Math.max(0, this.velocity);
    }
    return true;
  }

  /** True while the page is getting larger. */
  get zoomingIn(): boolean {
    return this.velocity < 0 || this.target < this.u;
  }
}
