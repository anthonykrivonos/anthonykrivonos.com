/**
 * How well the machine is keeping up with the room, and so how finely it is
 * asked to draw it.
 *
 * A machine that cannot keep up gets a softer room rather than a slower one:
 * what it is asked for is given up a step at a time, and quickly, since every
 * moment of not keeping up is a room that stutters. A machine that then keeps
 * up with ease for a good while is given a step back, to see whether it can
 * hold it: what made it slow may have been something else it was doing at
 * the time. If it cannot, the step is taken away again, and is not offered
 * for a long while, and for longer each time that happens.
 */

/**
 * A frame that takes longer than this, in milliseconds, has missed its turn on a screen that shows
 * sixty a second.
 */
const SLOW_FRAME = 24;
/**
 * And one that takes this many times as long as the browser leaves between frames has missed its
 * turn anywhere.
 */
const LATE = 1.45;
/**
 * A wait longer than this, in milliseconds, was not a frame at all: the room was not being drawn.
 */
const PAUSE = 1000;
/**
 * Frames are judged so many at a time: or as many as were drawn in so many milliseconds, if that is
 * fewer, but never fewer than a handful. A machine that is drawing five frames a second is not kept
 * waiting for forty.
 */
const LOT = 40;
const WAITED = 1500;
const HANDFUL = 6;
/**
 * It is failing if more than this share of a lot were slow, which is as many as make a room
 * stutter: and failing badly, and gives up two steps at once, if a frame took it twice as long as a
 * slow one does. It can afford to give up a step too readily, since the step is given back if it
 * was not needed.
 */
const FAILING = 0.3;
/**
 * It has something to spare if no more than one frame of a lot was slow, for this many lots
 * running.
 */
const SPARE = 1;
const STEADY_FOR = 15;
/**
 * A step that has been given back is on trial for this many lots, and is taken away again if more
 * than this share of one of them is slow: fewer than would be failing, since before it was given
 * back there were none.
 */
const TRIAL = 6;
const DOUBTED = 0.2;
/**
 * A step that did not stand its trial is not offered again for this many seconds: and for this many
 * times as long, each time it happens again.
 */
const RUED = 300;
const LONGER = 4;

export class Keeping {
  /** How much has been given up: nothing at 0, and one thing more at each step after it. */
  step: number;
  private slowAt = SLOW_FRAME;
  private frames = 0;
  private slow = 0;
  private spent = 0;
  private steady = 0;
  private last = -Infinity;
  private leisure = false;
  /**
   * How many lots of its trial a step that was given back has left; and of each step, when it may
   * next be offered, and how long it is next put off for.
   */
  private proving = 0;
  private barred: number[];
  private readonly rued: number[];

  /**
   * There are `steps` steps. `best` is the least that is ever given up: where it starts, and the
   * most it is ever given back.
   */
  constructor(
    private readonly steps: number,
    private readonly best = 0,
  ) {
    this.step = best;
    this.barred = Array.from({ length: steps }, () => -Infinity);
    this.rued = Array.from({ length: steps }, () => RUED);
  }

  /**
   * Says how long the browser leaves between frames when nothing holds it up, in milliseconds. Most
   * draw sixty a second or more; but one that is saving a battery may draw thirty whatever it is
   * given to draw, and a frame that takes it a thirtieth of a second is then no sign of a machine
   * that cannot keep up.
   */
  cadence(interval: number): void {
    this.slowAt =
      interval > 0 && interval < 60 ? Math.max(SLOW_FRAME, interval * LATE) : SLOW_FRAME;
  }

  /**
   * Takes note that a frame has been drawn, at `time` in seconds. `paced` says that frames are
   * being drawn less often than they could be, because nothing needs more: how long they take then
   * says nothing of the machine. Returns true if the step has changed, and the room is to be drawn
   * differently from now on.
   */
  frame(time: number, paced = false): boolean {
    const took = (time - this.last) * 1000;
    const idle = paced || this.leisure;
    this.last = time;
    this.leisure = paced;
    // A pause is not counted; nor is a frame drawn at leisure, nor the first after one, which was
    // waited for as long.
    if (!(took <= PAUSE) || idle) {
      return false;
    }
    this.frames++;
    this.spent += took;
    if (took > this.slowAt) {
      this.slow++;
    }
    if (this.frames < LOT && (this.spent < WAITED || this.frames < HANDFUL)) {
      return false;
    }
    const { frames, slow, spent } = this;
    const trial = this.proving > 0;
    this.frames = this.slow = this.spent = 0;
    if (trial) {
      this.proving--;
    }

    if (slow > (trial ? DOUBTED : FAILING) * frames) {
      this.steady = 0;
      if (this.step >= this.steps - 1) {
        return false;
      }
      if (trial) {
        this.barred[this.step] = time + this.rued[this.step]!;
        this.rued[this.step]! *= LONGER;
        this.proving = 0;
      }
      this.step = Math.min(
        this.steps - 1,
        this.step + (!trial && spent / frames > 2 * this.slowAt ? 2 : 1),
      );
      return true;
    }
    if (slow > SPARE) {
      this.steady = 0;
    } else if (
      this.step > this.best &&
      ++this.steady >= STEADY_FOR &&
      time >= this.barred[this.step - 1]!
    ) {
      this.step--;
      this.steady = 0;
      this.proving = TRIAL;
      return true;
    }
    return false;
  }
}
