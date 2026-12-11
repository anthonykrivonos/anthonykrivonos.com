/**
 * When a zoom-out may be taken over. Zooming is how some people read at all, so
 * the room only starts from a page that is not magnified, and a zoom-out that
 * would have shrunk an enlarged page back to normal is always left alone.
 *
 * And which machines are not asked to draw a room at all.
 */

export interface ZoomEnvironment {
  mac: boolean;
  /** Brave masks the outer window size, which leaves nothing to compare against. */
  brave: boolean;
  dpr: number;
  outerWidth: number;
  innerWidth: number;
  /**
   * The browser is not one built on Chromium. Safari enlarges a page without saying so in the
   * device pixel ratio, and neither it nor Firefox has side panels that are counted in the window's
   * width: so there the page has to be as wide as the window, or it is taken to be enlarged or
   * shrunk.
   */
  strict?: boolean;
}

/**
 * Whether the page is at the browser's default zoom. Browser zoom cannot be read
 * directly; it shows up as a changed device pixel ratio and a viewport narrower
 * than the window. When those are ambiguous this answers "no".
 */
export function atDefaultZoom({
  mac,
  brave,
  dpr,
  outerWidth,
  innerWidth,
  strict,
}: ZoomEnvironment): boolean {
  const ratio = outerWidth > 0 && innerWidth > 0 ? outerWidth / innerWidth : 1;
  if (strict && (ratio < 0.94 || ratio > 1.06)) {
    return false;
  }
  // Mac displays are 1x or 2x, so any other ratio means the page is zoomed. A 2x
  // reading with a viewport half the window's width is a 1x display at 200%.
  if (mac) {
    return (dpr === 1 || dpr === 2) && !(dpr === 2 && ratio > 1.9 && ratio < 2.1);
  }
  if (brave) {
    return false;
  }
  // Elsewhere displays scale in quarter steps, and zoom narrows the viewport.
  return Math.abs(dpr * 4 - Math.round(dpr * 4)) < 0.01 && ratio < 1.06;
}

/**
 * Whether the graphics card WebGL names is no card at all. A browser without one draws in software,
 * which manages a page well enough but would take seconds over every frame of a room.
 */
export function drawnInSoftware(card: string): boolean {
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(card);
}

export interface WheelLike {
  ctrlKey: boolean;
  metaKey: boolean;
  deltaY: number;
}

/**
 * Trackpad pinches arrive as wheel events with `ctrlKey` set although no Ctrl key
 * is down, in small fractional steps. A pinch past 100% does nothing natively,
 * so taking one over costs the visitor nothing, whatever the browser zoom.
 */
export function isPinch(event: WheelLike, ctrlKeyDown: boolean): boolean {
  return (
    event.ctrlKey &&
    !ctrlKeyDown &&
    !event.metaKey &&
    (Math.abs(event.deltaY) < 30 || !Number.isInteger(event.deltaY))
  );
}
