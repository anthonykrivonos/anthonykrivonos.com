/**
 * Zooming out of the page, or scrolling on down from the end of it, reveals
 * that it is showing on a 1990s computer, in a room you can look around.
 *
 * At rest the page is ordinary DOM. When a zoom-out begins, the page's elements
 * are moved onto the monitor's glass (see `surface.ts`): where the browser can do
 * it, into a full-viewport `<canvas content="drawable">`, to be drawn through
 * WebGL at exactly 1:1, so the handover cannot be seen. From there the camera
 * pulls back. The browser keeps hit-testing the real elements through
 * `updateElementGeometry`, so links, scrolling and selection carry on working
 * inside the canvas. Zooming back in returns the elements to `<body>` and
 * removes the canvas.
 *
 * One subtlety: the elements leave the normal page at once, but what the canvas
 * draws reaches the screen a frame or two later. A view transition covers that
 * gap by keeping the last frame of the real page on top until the canvas shows.
 */
import { watchButton } from "./stage/button.ts";
import { watchKeys } from "./stage/keys.ts";
import { existing, ready } from "./stage/summon.ts";
import { watchTouch } from "./stage/touch.ts";
import { watchWheel } from "./stage/wheel.ts";

// Whatever moves the camera is listened for from the first. There is no stage until one of them
// asks for it, or the page has had a moment to spare.
watchWheel();
watchTouch();
watchKeys();
watchButton();

const resized = (): void => {
  const stage = existing();
  if (stage?.active) {
    stage.measure();
  }
};
window.addEventListener("resize", resized);
window.visualViewport?.addEventListener("resize", resized);
window.visualViewport?.addEventListener("scroll", resized);
// A printed or cached page must be the real one, not an empty canvas.
window.addEventListener("beforeprint", () => existing()?.exit("print"));
window.addEventListener("pagehide", () => existing()?.exit("pagehide"));

// The room is built ahead of the first zoom-out, so that it is there when the camera pulls back:
// started in a moment the page has to spare, which is most likely this one.
if ("requestIdleCallback" in window) {
  requestIdleCallback(
    () => {
      ready();
    },
    { timeout: 1000 },
  );
} else {
  setTimeout(ready, 50);
}
