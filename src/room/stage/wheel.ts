/**
 * The wheel, and with it a trackpad, which a browser hears as a wheel: scrolling on down from the
 * end of the page, which draws back from it into the room, and a pinch or a wheel turned to zoom,
 * which does the same from anywhere.
 */
import { isPinch } from "../guard.ts";
import { PULL, WITHDRAW, withdrawal } from "./gesture.ts";
import { ctrlHeld } from "./keys.ts";
import { clamp } from "./number.ts";
import { finished } from "./page.ts";
import { isMac } from "./platform.ts";
import type { Stage } from "./stage.ts";
import { canEnter, existing, ready } from "./summon.ts";

/**
 * How far a wheel has been turned, in pixels of scrolling, whatever it is counted in: some browsers
 * count a mouse's wheel in lines, three to the notch, where others say a hundred pixels; and a few
 * count in pages.
 */
const turned = (event: WheelEvent) =>
  event.deltaY * (event.deltaMode === 1 ? 100 / 3 : event.deltaMode === 2 ? innerHeight : 1);

/** Wheel events closer together than this, in milliseconds, are one gesture. */
const GESTURE = 180;

let scrolledAt = -Infinity;
/** Whether the last wheel event could have been cancelled. */
let cancellable = false;
/** True for the length of a gesture that is moving the camera. */
let pulling = false;

/**
 * Whether a scroll that starts with this event is one for the camera. In the room it is wherever
 * the wheel has nothing to scroll. On the page itself it is one that goes on down from the end of
 * the page, which for a page that fits in the window is wherever it is.
 */
function begins(event: WheelEvent): boolean {
  if (
    event.shiftKey ||
    event.altKey ||
    event.buttons ||
    !event.deltaY ||
    Math.abs(event.deltaX) > Math.abs(event.deltaY)
  ) {
    return false;
  }
  const down = event.deltaY > 0;
  const stage = existing();
  if (stage?.active) {
    return stage.spent(event.target, down);
  }
  return down && finished(event.target);
}

/**
 * Scrolling, where there is nothing left to scroll, moves the camera: on down from the end of the
 * page the page draws back into the room, and scrolling up brings it back the same way. The page
 * itself is not scrolled by it. It is shown in the room as it was left, from its top if that is
 * where it was.
 *
 * What a gesture does is settled by its first event. The browser works the same way: it lets a run
 * of scrolling be taken from it at the first event or not at all, and marks every later event of a
 * run it has kept as one that cannot be cancelled. So a flick that carries the page to its end is
 * spent there, however much of it is left, and it takes another to go on.
 */
function scroll(event: WheelEvent, now: number): void {
  const fresh = now - scrolledAt > GESTURE || (event.cancelable && !cancellable);
  scrolledAt = now;
  cancellable = event.cancelable;
  if (fresh) {
    pulling = event.cancelable && begins(event);
  }
  if (!pulling) {
    return;
  }
  const current = event.cancelable ? ready() : null;
  const du = clamp(turned(event) * PULL, -0.2, 0.2);
  // Back at the page there is no further in to go, and what is left of the gesture is the page's to
  // scroll with.
  if (!current || (du < 0 && current.home)) {
    pulling = false;
    return;
  }
  event.preventDefault();
  // A scroll that comes before the room is there hurries it, and is taken up from wherever it has
  // got to when it is.
  if (!current.built) {
    current.ask("wheel");
    return;
  }
  if (du > 0) {
    current.enter("wheel");
  }
  current.pull(du, now, event.timeStamp);
}

let lastWheel = -Infinity;
let capturing = false;
/** When the wheel was last turned for something the camera had gone to look at. */
let absorbed = -Infinity;
/**
 * A swipe across the visitors' book: how far it has gone, when it was last heard from, and whether
 * it has turned its leaf.
 */
const swiped = { far: 0, at: -Infinity, done: false };

/**
 * The wheel, turned while the camera is away at something it has gone to look at. At the telescope
 * the wheel is the telescope's: it magnifies what is seen through it. In front of a poster, turned
 * the way that draws back, it steps back from the poster, and the other way it does nothing.
 */
function wheeledAway(
  stage: Stage,
  away: NonNullable<Stage["away"]>,
  event: WheelEvent,
  modifier: boolean,
  now: number,
): void {
  if (event.cancelable) {
    event.preventDefault();
  }
  if (now - absorbed > GESTURE) {
    withdrawal.far = 0;
  }
  absorbed = now;
  if (away === "telescope") {
    stage.magnify(clamp(-turned(event) * (modifier ? 0.01 : 0.0022), -0.35, 0.35));
  } else if (stage.over) {
    // Over the handheld it goes nearer its screen and back, as it does to the page and back
    // from over the monitor: and drawn back from over the whole of the handheld, by a turn that
    // began there, it puts it down. Over the visitors' book it does the same, to a page of it
    // and back. A swipe across the visitors' book turns a leaf of it, one to a swipe: the way
    // the fingers go is the way the leaf does.
    if (away === "notebook" && !modifier && Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.4) {
      if (now - swiped.at > 220) {
        swiped.far = 0;
        swiped.done = false;
      }
      swiped.at = now;
      swiped.far += event.deltaX;
      if (!swiped.done && Math.abs(swiped.far) > 46) {
        swiped.done = true;
        stage.leafed(swiped.far > 0 ? 1 : -1);
      }
      return;
    }
    if (!withdrawal.far && !stage.set) {
      withdrawal.parting = stage.parted;
    }
    const du = clamp(modifier ? turned(event) / 100 : turned(event) * PULL * 2, -0.35, 0.35);
    if (
      !stage.draw(du, now, modifier, false, event.timeStamp) &&
      withdrawal.parting &&
      (withdrawal.far = Math.max(1e-9, withdrawal.far + du)) > WITHDRAW
    ) {
      stage.leave();
    }
  } else if (
    (withdrawal.far = Math.max(
      0,
      withdrawal.far + (modifier ? turned(event) / 100 : turned(event) * PULL),
    )) > WITHDRAW
  ) {
    stage.leave();
  }
}

/** The wheel has been turned, or two fingers moved on a trackpad. */
function wheeled(event: WheelEvent): void {
  const modifier = event.ctrlKey || (isMac && event.metaKey);
  const now = performance.now();
  const stage = existing();
  const away = stage?.away;
  if (stage && away) {
    wheeledAway(stage, away, event, modifier, now);
    return;
  }
  // What is left of a turn of the wheel that was for one of those is for nothing else: a flick
  // that stepped back from a poster does not go on to carry the camera about the room.
  if (now - absorbed < GESTURE) {
    absorbed = now;
    if (event.cancelable) {
      event.preventDefault();
    }
    return;
  }
  if (!modifier) {
    scroll(event, now);
    return;
  }
  const pinch = isPinch(event, ctrlHeld());
  // Decide once per gesture, so zooming a magnified page back to 100% never tips over into the
  // room.
  if (now - lastWheel > 180) {
    capturing = !!stage?.active || (event.deltaY > 0 && canEnter(pinch));
  }
  lastWheel = now;
  if (!capturing) {
    return;
  }
  const current = ready();
  if (!current) {
    return;
  }
  event.preventDefault();
  if (!current.built) {
    current.ask(event.deltaY > 0 ? (pinch ? "pinch" : "wheel") : null);
    return;
  }
  // Chrome reports a pinch as deltaY = -100 * ln(scale), so this tracks the fingers one to one.
  const du = clamp(turned(event) / 100, -0.35, 0.35);
  if (!current.active) {
    if (du <= 0) {
      return;
    }
    current.enter(pinch ? "pinch" : "wheel");
  }
  current.nudge(du, now);
}

/** Listens for the wheel: before the browser does anything with it, and able to refuse it. */
export function watchWheel(): void {
  window.addEventListener("wheel", wheeled, { passive: false, capture: true });
}
