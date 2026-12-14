/**
 * The keyboard: the keys a browser enlarges a page with and shrinks it, which move the camera
 * through the room by a stop; Escape, which goes back; and the keys that belong to whatever the
 * camera has gone to, while it is there.
 */
import { isMac } from "./platform.ts";
import type { Stage } from "./stage.ts";
import { canEnter, existing, ready } from "./summon.ts";

let ctrlDown = false;
/** Whether Control is held down: a wheel turned with it held is how a mouse asks to zoom. */
export const ctrlHeld = (): boolean => ctrlDown;

/**
 * What a key has to say about moving the camera: whether the key that goes with enlarging a page is
 * held with it, which is Command on a Mac and Control elsewhere; and whether it is the key that
 * draws back, the one that goes back in, or the one that goes home to the page.
 */
const said = (event: KeyboardEvent) => ({
  chord: (isMac ? event.metaKey : event.ctrlKey) && !event.altKey,
  out: event.key === "-" || event.key === "_" || event.code === "NumpadSubtract",
  back: event.key === "=" || event.key === "+" || event.code === "NumpadAdd",
  home: event.key === "0" || event.code === "Numpad0",
});
type Said = ReturnType<typeof said>;

/**
 * A key, with the visitors' book open under the camera: the keys that move the camera go nearer a
 * page of it and back, and shut it; Escape shuts it; and the rest are the book's, which turns its
 * leaves with some and changes what is in the hand with others.
 */
function keyedAtBook(stage: Stage, event: KeyboardEvent, { chord, out, back, home }: Said): void {
  if (chord && (out || back || home)) {
    event.preventDefault();
    if (home) {
      stage.leave();
    } else {
      stage.closer(out ? 1 : -1);
    }
  } else if (event.key === "Escape") {
    // Back from over one page to over the whole book, and from there to the room.
    event.preventDefault();
    stage.closer(1);
  } else if (stage.booked(event)) {
    event.preventDefault();
    event.stopPropagation();
  }
}

/**
 * A key, with the handheld in hand: the keyboard is its game's, all of it but the keys that move
 * the camera, which go nearer its screen and back, and put it down. Escape is the game's too, which
 * has a use for it.
 */
function keyedAtHandheld(
  stage: Stage,
  event: KeyboardEvent,
  { chord, out, back, home }: Said,
): void {
  if (chord) {
    if (!(out || back || home)) {
      return;
    }
    event.preventDefault();
    if (home) {
      stage.leave();
    } else {
      stage.closer(out ? 1 : -1);
    }
  } else if (stage.typed(event)) {
    event.preventDefault();
    event.stopPropagation();
  }
}

/** A key has gone down. */
function keyed(event: KeyboardEvent): void {
  if (event.key === "Control") {
    ctrlDown = true;
  }
  const stage = existing();
  const active = !!stage?.active;
  const keys = said(event);
  if (stage?.away === "notebook") {
    keyedAtBook(stage, event, keys);
    return;
  }
  if (stage?.away === "handheld") {
    keyedAtHandheld(stage, event, keys);
    return;
  }
  if (event.key === "Escape") {
    // Escape takes the eye from the telescope, if it is at it, and steps back from a poster.
    // Otherwise it first closes whatever the computer has open on top, and with nothing open,
    // goes back to the page.
    if (stage && active) {
      event.preventDefault();
      if (stage.away) {
        stage.leave();
      } else if (!stage.dismiss()) {
        stage.reset();
      }
    }
    return;
  }
  if (!keys.chord) {
    return;
  }
  const { out, back, home } = keys;
  // At the telescope the keys that would move the camera through the room magnify instead, and
  // the one for the page takes the eye away. In front of a poster that one steps back from it,
  // and so does the one that draws back.
  if (stage?.away) {
    if (!(out || back || home)) {
      return;
    }
    event.preventDefault();
    if (home || (out && stage.away === "poster")) {
      stage.leave();
    } else if (stage.away === "telescope") {
      stage.magnify(back ? 0.3 : -0.3);
    }
    return;
  }
  if (out) {
    if (!active && !canEnter(false)) {
      return;
    }
    const current = ready();
    if (!current) {
      return;
    }
    event.preventDefault();
    if (!current.built) {
      current.ask("keyboard", 1);
      return;
    }
    current.enter("keyboard");
    current.step(1);
  } else if (stage && active && (back || home)) {
    event.preventDefault();
    if (back) {
      stage.step(-1);
    } else {
      stage.reset();
    }
  }
}

/** Listens for keys, before anything on the page hears of them. */
export function watchKeys(): void {
  window.addEventListener("keydown", keyed, true);
  window.addEventListener(
    "keyup",
    (event) => {
      if (event.key === "Control") {
        ctrlDown = false;
      }
    },
    true,
  );
  window.addEventListener("blur", () => {
    ctrlDown = false;
  });
}
