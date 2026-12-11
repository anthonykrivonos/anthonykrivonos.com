/**
 * What the wheel, a trackpad and fingers on a screen have in common, as ways of moving the camera.
 */

/** How far a pixel of scrolling moves the camera, when it is the camera that scrolling moves. */
export const PULL = 0.001;
/**
 * How far the wheel has to be turned, or two fingers drawn together, to step back from a poster: in
 * the measure the camera's zoom is kept in.
 */
export const WITHDRAW = 0.03;
/**
 * Drawing back from something the camera has gone to look at: how far the wheel has been turned
 * since to draw back from it, or fingers have been drawn together; and whether what is drawing the
 * camera back from the handheld began from over the whole of it, since only that puts it down.
 */
export const withdrawal = { far: 0, parting: false };
