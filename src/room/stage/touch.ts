/**
 * Fingers on a screen, and the events Safari has of its own for two of them: a pinch, which moves
 * the camera as a pinch does anywhere, and one finger pushing the page up from its end, which draws
 * back from it as scrolling on from there does.
 */
import { PULL, WITHDRAW, withdrawal } from "./gesture.ts";
import { clamp } from "./number.ts";
import { finished } from "./page.ts";
import type { Stage } from "./stage.ts";
import { canEnter, existing, ready } from "./summon.ts";

/**
 * A touch screen has no wheel and no trackpad. Two fingers drawn together are a pinch, and move the
 * camera as a pinch does. One finger pushing the page up from its end is scrolling on from the end
 * of it, and draws back from the page as that does. Everything else a finger does is left as it
 * was: scrolling the page, enlarging it, and in the room, turning the view, which one finger on the
 * room does.
 *
 * Whose a touch is has to be settled early, and cannot be gone back on. A browser makes up its mind
 * about a touch at its first movement, or within a few pixels of it. One it has begun to scroll
 * with, or to enlarge the page with, it does not give up. And one it has been refused once it will
 * have no more to do with until the fingers are lifted: it will not scroll with it, nor take it for
 * a tap. So the browser is refused nothing until a touch has shown itself to be the camera's. One
 * finger does that by going some way up. Two do it by coming together at all, since for two a
 * browser allows no time.
 */
interface Touching {
  /** Not settled yet; the camera's, by two fingers or by one; or the browser's. */
  kind: "open" | "pinch" | "pull" | "left";
  /**
   * What the first finger went down on and where; how high one finger was when last looked at; and
   * of two, how far apart they were then, and where the middle of them was to begin with.
   */
  target: EventTarget | null;
  x: number;
  y: number;
  apart: number;
  mid: { x: number; y: number };
}
let touching: Touching | null = null;
/**
 * How far apart two fingers were when they were put down in front of a poster, in pixels: drawn
 * together from there, they step back from it.
 */
let spread = 0;
const apart = (touches: TouchList) =>
  Math.hypot(touches[0]!.clientX - touches[1]!.clientX, touches[0]!.clientY - touches[1]!.clientY);
const between = (touches: TouchList) => ({
  x: (touches[0]!.clientX + touches[1]!.clientX) / 2,
  y: (touches[0]!.clientY + touches[1]!.clientY) / 2,
});
/**
 * How far one finger has to have gone, in pixels, before it is known which way it is going. Most
 * browsers say nothing of a finger until it has gone further than one slips in tapping, and settle
 * whose it is at the first they say. Safari tells of every slip, and waits a little longer than
 * this to make up its mind: so there a finger has to have gone further than it would slip, or a tap
 * at the end of the page could be lost.
 */
const SURE = "GestureEvent" in window ? 6 : 3;
/**
 * How much nearer two fingers have to have come, in pixels, to be drawing together: anything that
 * can be told from nothing.
 */
const NEARER = 0.5;

/** A finger has been put down. */
function touchStarted(event: TouchEvent): void {
  // At the telescope, fingers are the telescope's. In front of a poster two of them can be drawn
  // together, to step back from it.
  const stage = existing();
  if (stage?.away) {
    touching = null;
    spread = event.touches.length === 2 ? apart(event.touches) : 0;
    withdrawal.far = 0;
    withdrawal.parting = stage.parted;
    return;
  }
  const { touches } = event;
  const first = touches[0]!;
  if (touches.length === 1 || !touching) {
    touching = {
      kind: "open",
      target: event.target,
      x: first.clientX,
      y: first.clientY,
      apart: 0,
      mid: { x: 0, y: 0 },
    };
  }
  // A second finger makes a new question of it, whatever the first was doing: unless the browser
  // has it by now, which the next event will say.
  if (touches.length === 2) {
    if (touching.kind !== "pinch") {
      touching.kind = "open";
    }
    touching.apart = apart(touches);
    touching.mid = between(touches);
  } else if (touches.length > 2 && touching.kind !== "pinch") {
    touching.kind = "left";
  }
}

/**
 * Fingers have moved while the camera is away at something it has gone to look at: at the
 * telescope they are the telescope's, and in front of anything else two of them drawn together
 * step back from it.
 */
function touchMovedAway(stage: Stage, event: TouchEvent): void {
  if (
    stage.away === "poster" &&
    spread &&
    event.touches.length === 2 &&
    Math.log(spread / apart(event.touches)) > WITHDRAW * 4
  ) {
    spread = 0;
    stage.leave();
  } else if (stage.over && spread && event.touches.length === 2) {
    // Over the handheld two fingers go nearer its screen and back: and drawn together from over
    // the whole of it, they put it down.
    const now = apart(event.touches);
    const du = clamp(Math.log(spread / now), -0.35, 0.35);
    spread = now;
    if (
      !stage.draw(du, performance.now(), true, true) &&
      withdrawal.parting &&
      (withdrawal.far = Math.max(0, withdrawal.far + du)) > WITHDRAW * 4
    ) {
      spread = 0;
      stage.leave();
    }
  }
}

/** A finger has moved. */
function touchMoved(event: TouchEvent): void {
  const stage = existing();
  if (stage?.away) {
    touchMovedAway(stage, event);
    return;
  }
  if (!touching || touching.kind === "left") {
    return;
  }
  const { touches } = event;
  const now = performance.now();
  const active = !!stage?.active;
  if (touching.kind === "open") {
    // Once the browser has made a touch its own there is no taking it back.
    if (!event.cancelable || touches.length > 2) {
      touching.kind = "left";
      return;
    }
    if (touches.length === 2) {
      // In the room two fingers are always the camera's. On the page they are only if they are
      // drawing together, and the page is not enlarged: spreading them enlarges it, and that is
      // nobody's business but the browser's.
      if (!active) {
        if (!canEnter(true)) {
          touching.kind = "left";
          return;
        }
        const was = touching.apart || apart(touches);
        const pinched = was - apart(touches);
        const middle = between(touches);
        const slid = Math.hypot(middle.x - touching.mid.x, middle.y - touching.mid.y);
        touching.apart = was;
        if (Math.abs(pinched) < NEARER && slid < SURE) {
          return;
        }
        // Going apart, or going the same way together, as two fingers do that are scrolling.
        if (pinched < NEARER || pinched < slid) {
          touching.kind = "left";
          return;
        }
      }
      touching.kind = "pinch";
    } else {
      // One finger moves the camera where it would otherwise be scrolling something that has no
      // further to go: in the room, the page on the computer; and out of it, the page itself, at
      // its end.
      if (!(active ? stage.fingered(touching.target) : finished(touching.target))) {
        touching.kind = "left";
        return;
      }
      const touch = touches[0]!;
      const dx = touch.clientX - touching.x;
      const dy = touch.clientY - touching.y;
      if (Math.abs(dy) < SURE && Math.abs(dx) < SURE) {
        return;
      }
      const down = dy < 0;
      const upright = Math.abs(dy) > Math.abs(dx);
      if (!upright || !(active ? stage.spent(touching.target, down) : down)) {
        touching.kind = "left";
        return;
      }
      touching.kind = "pull";
      touching.y = touch.clientY;
    }
  }
  const current = ready();
  if (!current) {
    touching.kind = "left";
    return;
  }
  event.preventDefault();
  if (touching.kind === "pinch") {
    if (touches.length !== 2) {
      touching.apart = 0;
      return;
    }
    const now2 = apart(touches);
    const was = touching.apart || now2;
    touching.apart = now2;
    // A touch that comes before the room is there hurries it, and is taken up from wherever it
    // has got to when it is.
    if (!current.built) {
      current.ask(was > now2 ? "pinch" : null);
      return;
    }
    const du = clamp(Math.log(was / now2), -0.35, 0.35);
    if (!current.active) {
      if (du <= 0) {
        return;
      }
      current.enter("pinch");
    }
    current.nudge(du, now, true);
  } else {
    if (touches.length !== 1) {
      return;
    }
    const y = touches[0]!.clientY;
    const dy = touching.y - y;
    touching.y = y;
    if (!current.built) {
      current.ask("touch");
      return;
    }
    if (!current.active) {
      if (dy <= 0) {
        return;
      }
      current.enter("touch");
    }
    // The first stop is reached in about a third of a screen's height, however far out it is.
    current.pull(dy * Math.max(PULL, current.reach / 320), now, event.timeStamp, true);
  }
}

/** A finger has lifted, or been taken from the page by the browser. */
const lifted = (event: Event): void => {
  const left = (event as TouchEvent).touches.length;
  const stage = existing();
  if (stage?.over && left < 2) {
    stage.undraw();
  }
  // The camera is let go of when the fingers that had it lift: both of two, or either.
  if (
    touching &&
    (touching.kind === "pull" || touching.kind === "pinch") &&
    left < (touching.kind === "pinch" ? 2 : 1)
  ) {
    stage?.drop();
  }
  if (!left) {
    touching = null;
  } else if (touching?.kind === "pinch" && left < 2) {
    touching.apart = 0;
  }
};

/**
 * Safari on a desktop says nothing of a pinch on its trackpad with the wheel. It has events of its
 * own for two fingers, which say how much larger or smaller they would have made the page since
 * they were put down; and that is followed as a pinch is anywhere else. `squeezed` is what was last
 * said, while such a pinch is the camera's.
 */
let squeezed = 0;
function squeeze(event: Event, begun: boolean): void {
  const stage = existing();
  // With fingers on a screen, these are said as well as what the fingers themselves say, which is
  // what is followed.
  if (touching) {
    if (touching.kind === "pinch" || stage?.active) {
      event.preventDefault();
    }
    return;
  }
  const scale = (event as Event & { scale?: number }).scale ?? 1;
  const now = performance.now();
  if (begun) {
    squeezed = stage?.active || canEnter(true) ? 1 : 0;
  }
  if (!squeezed || !(scale > 0)) {
    return;
  }
  event.preventDefault();
  const du = clamp(Math.log(squeezed / scale), -0.35, 0.35);
  squeezed = scale;
  const away = stage?.away;
  if (away) {
    // At the telescope it magnifies; in front of a poster, drawn together, it steps back.
    if (begun) {
      withdrawal.far = 0;
      withdrawal.parting = stage.parted;
    }
    if (away === "telescope") {
      stage.magnify(-du);
    }
    // Fingers that have only been put down have moved nothing yet, and are not yet a hold on the
    // camera: or they could not go on to put the handheld down, which is for a camera that nothing
    // has hold of.
    else if (stage.over) {
      if (
        du &&
        !stage.draw(du, now, true, true) &&
        withdrawal.parting &&
        (withdrawal.far = Math.max(0, withdrawal.far + du)) > WITHDRAW
      ) {
        stage.leave();
      }
    } else if ((withdrawal.far = Math.max(0, withdrawal.far + du)) > WITHDRAW) {
      stage.leave();
    }
    return;
  }
  const current = ready();
  if (!current) {
    return;
  }
  if (!current.built) {
    current.ask(du > 0 ? "pinch" : null);
    return;
  }
  if (!current.active) {
    if (du <= 0) {
      return;
    }
    current.enter("pinch");
  }
  current.nudge(du, now, true);
}

/** The two fingers Safari was telling of have lifted. */
function unsqueezed(): void {
  if (!squeezed || touching) {
    return;
  }
  squeezed = 0;
  const stage = existing();
  stage?.drop();
  stage?.undraw();
}

/** Listens for fingers: before the browser does anything with them, and able to refuse what moves. */
export function watchTouch(): void {
  window.addEventListener("touchstart", touchStarted, { passive: true, capture: true });
  window.addEventListener("touchmove", touchMoved, { passive: false, capture: true });
  for (const kind of ["touchend", "touchcancel"]) {
    window.addEventListener(kind, lifted, { passive: true, capture: true });
  }
  // Safari has events of its own for two fingers, and enlarges the page or shrinks it unless they are
  // refused as well.
  window.addEventListener("gesturestart", (event) => squeeze(event, true), {
    passive: false,
    capture: true,
  });
  window.addEventListener("gesturechange", (event) => squeeze(event, false), {
    passive: false,
    capture: true,
  });
  window.addEventListener("gestureend", unsqueezed, { capture: true });
}
