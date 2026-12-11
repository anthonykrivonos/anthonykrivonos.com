/**
 * Pace: how fast the browser draws when nothing hinders it, and how the room is built behind the
 * visitor's back without the page being kept waiting for it.
 */

/**
 * How long the browser leaves between one frame and the next when it has nothing to draw, in
 * milliseconds: the shortest of a dozen such waits. It is the screen's own pace, unless the browser
 * has been told to save a battery and draws at half of that, as a phone running low will.
 */
export const unhindered = (): Promise<number> =>
  new Promise<number>((resolve) => {
    let last = 0;
    let least = Infinity;
    let left = 12;
    const next = (now: number) => {
      if (last) {
        least = Math.min(least, now - last);
      }
      last = now;
      if (left-- > 0) {
        requestAnimationFrame(next);
      } else {
        resolve(least);
      }
    };
    requestAnimationFrame(next);
  });

/**
 * How long, in milliseconds, the visitor has to have left the page alone before the room is worked
 * on behind their back.
 */
const STILL = 400;
/**
 * How long, in milliseconds, pieces of that work may follow one another before the page is given a
 * turn.
 */
const SLICE = 6;

interface Courtesies {
  scheduler?: {
    postTask?: (task: () => void, options: { priority: "background" }) => Promise<void>;
  };
  scheduling?: { isInputPending?: (options: { includeContinuous: boolean }) => boolean };
}

/** The waits that building the room is paced by: see `unhurried`. */
export interface Unhurried {
  /** Comes back when the next piece of work would be felt by nobody. */
  spare: () => Promise<void>;
  /**
   * Waits until the graphics card has nothing left to do, so that what has been built can be drawn
   * the moment it is wanted.
   */
  settled: () => Promise<void>;
  /** Stops the listening. */
  done: () => void;
}

/**
 * A wait for a moment when nothing would be disturbed. Building the room is a few hundred pieces of
 * work, most of them short, and a few long enough to be felt as a hitch if one landed in the middle
 * of a scroll. So the pieces wait for two things. The visitor: for them to have left the page alone
 * for a moment, unless `urgent` says that they have asked for the room and are waiting for it. And
 * the graphics card: for it to have done what it was last given, since it draws the page as well,
 * and would keep the page waiting if it were given the whole room at once. Nothing waits longer
 * than that: a room built in a tenth of the time is one that is there when it is asked for. `done`
 * stops the listening.
 */
export function unhurried(gl: WebGL2RenderingContext, urgent: () => boolean): Unhurried {
  // Scrolling, pressing and typing are what a hitch is felt in. Until one of them is seen, nobody
  // is taken to be doing any.
  let touched = -Infinity;
  let turn = performance.now();
  const touch = () => {
    touched = performance.now();
  };
  const signs = ["wheel", "scroll", "pointerdown", "keydown", "touchstart", "touchmove"];
  for (const sign of signs) {
    addEventListener(sign, touch, { capture: true, passive: true });
  }
  const { scheduler } = globalThis as Courtesies;
  const { scheduling } = navigator as Courtesies;
  const later = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  // A turn for the page: whatever it is waiting to do is done before this comes back.
  const yielded = async () => {
    await (scheduler?.postTask
      ? scheduler.postTask(
          () => {
            // Nothing: it is the turn that is wanted.
          },
          { priority: "background" },
        )
      : later(0));
    turn = performance.now();
  };
  const pressed = () => scheduling?.isInputPending?.({ includeContinuous: true }) ?? false;
  /**
   * Waits for the graphics card to have finished what it has been given, or for `longest`
   * milliseconds.
   */
  const drained = async (longest: number) => {
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    const until = performance.now() + longest;
    gl.flush();
    // It is not said to have finished until the page has had a turn, however soon it has. After
    // that it is asked now and then.
    await yielded();
    while (
      fence &&
      gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED &&
      performance.now() < until
    ) {
      await later(3);
      turn = performance.now();
    }
    gl.deleteSync(fence);
  };
  return {
    async spare() {
      // In a hurry, the pieces follow one another as fast as the page can still be drawn between
      // them.
      if (urgent()) {
        if (performance.now() - turn > 12) {
          await yielded();
        }
        return;
      }
      // Short pieces run on together.
      if (performance.now() - turn < SLICE && !pressed()) {
        return;
      }
      await drained(250);
      for (;;) {
        const still = performance.now() - touched;
        if (urgent() || (still >= STILL && !pressed())) {
          return;
        }
        await later(Math.max(16, STILL - still));
        turn = performance.now();
      }
    },
    settled: () => drained(3000),
    done() {
      for (const sign of signs) {
        removeEventListener(sign, touch, { capture: true });
      }
    },
  };
}
