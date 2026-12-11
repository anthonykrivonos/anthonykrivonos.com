/**
 * What the stage has to know of where it finds itself: whose machine it is on, whose browser it is
 * in, and how much of a room the machine can be asked for.
 */

/** Whether the machine is one of Apple's, where Command is held for what Control is elsewhere. */
export const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
/**
 * Whether the browser is one built on Chromium: the others say less about how far a page is
 * enlarged, and are believed less (see `atDefaultZoom`).
 */
export const isChromium =
  "userAgentData" in navigator || /\bChrom(e|ium)\//.test(navigator.userAgent);

const device = navigator as { hardwareConcurrency?: number; deviceMemory?: number };
/**
 * How much of a room a machine is asked for. The room is large. One with cores and memory to spare
 * is asked for all of it; one with fewer than four cores, or less than four gigabytes, for the same
 * room drawn less finely (see `createRoom`); and one with a single core, or under two gigabytes,
 * for none: there the page is a page and nothing more. A browser that will not say what it has is
 * taken to have enough.
 */
export const means: "full" | "light" | "none" = (() => {
  const cores = device.hardwareConcurrency ?? 8;
  const memory = device.deviceMemory ?? 8;
  return cores < 2 || memory < 2 ? "none" : cores < 4 || memory < 4 ? "light" : "full";
})();
