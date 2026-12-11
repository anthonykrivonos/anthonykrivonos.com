/**
 * Inlined into every page. Loads the room only where it can run, and where
 * nobody has asked for less motion or less data. It can run in any browser
 * that can draw with a graphics card: where the browser can draw a page into
 * a canvas the room shows it that way, and where it cannot, another (see
 * `surface.ts`). Anywhere else this does nothing and the page stays plain HTML.
 */
const entry = (document.currentScript as HTMLScriptElement | null)?.dataset.room;

// A browser that has not been to the site before is a visitor it has not counted. It says so, once:
// the count is written on a note in the room (see `src/tally.ts`).
try {
  if (!localStorage.getItem("site.seen")) {
    localStorage.setItem("site.seen", "1");
    navigator.sendBeacon("/api/note");
  }
} catch {
  /* Then they are not counted. */
}

function supported(): boolean {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return false;
  }
  const told = navigator as {
    connection?: { saveData?: boolean; effectiveType?: string };
    deviceMemory?: number;
    hardwareConcurrency?: number;
  };
  // Nor where it would be a long time coming: it is a few hundred kilobytes, and the slowest
  // connections are slower than that is worth.
  if (told.connection?.saveData || (told.connection?.effectiveType ?? "").endsWith("2g")) {
    return false;
  }
  // Nor on a machine with too little to draw a room with: a single core, or under two gigabytes
  // (see `means` in stage/platform.ts).
  if ((told.hardwareConcurrency ?? 8) < 2 || (told.deviceMemory ?? 8) < 2) {
    return false;
  }
  return typeof WebGL2RenderingContext === "function";
}

if (entry && supported()) {
  const load = () => {
    import(entry).catch(() => {
      // Then there is no room, and the page is the page it was.
    });
  };
  if ("requestIdleCallback" in window) {
    requestIdleCallback(load, { timeout: 4000 });
  } else {
    setTimeout(load, 500);
  }
}
