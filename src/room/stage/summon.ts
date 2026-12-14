/**
 * The one stage a page has: made the first time it is wanted, and not at all where there is no room
 * to be had.
 */
import { atDefaultZoom } from "../guard.ts";
import { isChromium, isMac, means } from "./platform.ts";
import { Stage } from "./stage.ts";

let stage: Stage | null = null;
/** The room could not be drawn, and has been put away: the page is a page from then on. */
let broken = false;

/** The stage as it stands, if one has been made: none is made for the asking. */
export const existing = (): Stage | null => stage;

/**
 * The stage, made on first use, with its room on the way. Null where there is no room to be had:
 * there the page is left to the browser.
 */
export function ready(): Stage | null {
  if (broken || means === "none") {
    return null;
  }
  if (stage && !stage.usable) {
    stage.exit("unavailable");
    stage = null;
  }
  if (!stage) {
    try {
      stage = new Stage(() => {
        broken = true;
      });
    } catch {
      broken = true;
      return null;
    }
  }
  void stage.prepareRoom();
  return stage.without ? null : stage;
}

/** A zoom-out is only taken over from a page that is not magnified. */
export function canEnter(pinch: boolean): boolean {
  if ((visualViewport?.scale ?? 1) > 1.01) {
    return false;
  }
  return (
    pinch ||
    atDefaultZoom({
      mac: isMac,
      brave: "brave" in navigator,
      dpr: devicePixelRatio,
      outerWidth,
      innerWidth,
      strict: !isChromium,
    })
  );
}
