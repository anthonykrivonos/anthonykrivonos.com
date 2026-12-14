/**
 * The button at the foot of a page that asks for the room: every page comes with it hidden, and it
 * is shown once there is a room to ask for (see `offer` in `page.ts`).
 */
import { canEnter, ready } from "./summon.ts";

/**
 * Pressed, it does what scrolling on down from the end of the page does, by a stop: the camera
 * draws back from the page. And pressed again on the monitor, where the page still has it, by
 * another.
 */
function pressed(event: MouseEvent): void {
  const asking =
    event.target instanceof Element ? event.target.closest<HTMLElement>("[data-room-out]") : null;
  if (!asking) {
    return;
  }
  const current = ready();
  if (!current || (!current.active && !canEnter(true))) {
    return;
  }
  event.preventDefault();
  // A pointer that has pressed it is done with it. Left holding the keyboard's attention, it would
  // be ringed at the next key that was pressed, on the page and on the monitor alike: as it is for
  // someone who pressed it with a key.
  if (event.detail > 0) {
    asking.blur();
  }
  // The room it was shown for may have been lost with the graphics card, and be on its way again:
  // it is asked for as a key asks.
  if (!current.built) {
    current.ask("button", 1);
    return;
  }
  current.enter("button");
  current.step(1);
}

/** Listens for the button being pressed, wherever on the page it is. */
export function watchButton(): void {
  document.addEventListener("click", pressed);
}
