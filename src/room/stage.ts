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
import {
  ROOM_SPAN,
  invert,
  poseAt,
  poseOf,
  project,
  seen,
  unseen,
  type Look,
  type Mat3,
  type Pose,
  type Shot,
} from "./camera.ts";
import css from "./desktop.css" with { type: "text" };
import { Desktop } from "./desktop.ts";
import type { Book, Over, View } from "./book/host.ts";
import {
  FLIGHT_SECONDS,
  before,
  descend,
  flight,
  glide,
  legible,
  nearer,
  over,
  reading,
  walk,
} from "./flight.ts";
import { atDefaultZoom, drawnInSoftware, isPinch } from "./guard.ts";
import type { Button, Handheld } from "./handheld/host.ts";
import { SCROLLBAR, crtStrength, placeWindow, solveLayout, type DeskLayout } from "./layout.ts";
import type { Host, Software } from "./os/host.ts";
import { PICTURES, type Sent } from "./pictures.ts";
import { HANDHELD, NOTEBOOK } from "./scene/plan.ts";
import type { Pressed, Room } from "./scene/scene.ts";
import type { Sky } from "./sky/host.ts";
import { Painted, Tilted, paintable, tilt, type Surface } from "./surface.ts";
import type { Movable } from "./types.ts";
import { COMES_ON, GOES_OUT, thrown, tube } from "./tube.ts";
import { Zoom } from "./zoom.ts";

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
/**
 * Whether the browser is one built on Chromium: the others say less about how far a page is
 * enlarged, and are believed less (see `atDefaultZoom`).
 */
const isChromium = "userAgentData" in navigator || /\bChrom(e|ium)\//.test(navigator.userAgent);
/**
 * How far a wheel has been turned, in pixels of scrolling, whatever it is counted in: some browsers
 * count a mouse's wheel in lines, three to the notch, where others say a hundred pixels; and a few
 * count in pages.
 */
const turned = (event: WheelEvent) =>
  event.deltaY * (event.deltaMode === 1 ? 100 / 3 : event.deltaMode === 2 ? innerHeight : 1);

declare const ROOM_SKY_HERE: boolean | undefined;
/**
 * Whether the site has a sky for the telescope to show. Without one it is a telescope and nothing
 * more.
 */
const SKY_HERE = typeof ROOM_SKY_HERE === "boolean" && ROOM_SKY_HERE;

/**
 * A visit to something in the room that the camera goes to look at: the telescope, the handheld on
 * the desk, or one of the posters, by its number. The camera is on its way there, there, or on its
 * way back to where it left the room from. `closing` is the moment between, at the telescope: the
 * shutter is coming down, and the camera waits for it.
 *
 * `at` is how far along the way it is: to the telescope in seconds of the going, and to anything
 * else as a share of the way, which `takes` so many seconds. To anything else it has a `pace` as
 * well: how fast it is going, as a share of its full speed there, and less than nothing on the way
 * back. That is changed by degrees, so that a change of mind half way there is a turn, and not a
 * jolt.
 */
interface Visit {
  to: "telescope" | "handheld" | "notebook" | number;
  leg: "out" | "there" | "closing" | "back";
  at: number;
  pace: number;
  takes: number;
}
/**
 * Whether a visit is to something that lies on the desk, which the camera stands over and can come
 * nearer: the handheld, or the visitors' book.
 */
const flat = (visit: Visit | null): visit is Visit & { to: "handheld" | "notebook" } =>
  visit?.to === "handheld" || visit?.to === "notebook";
/**
 * How far on its way down to the visitors' book the camera is when the book begins to open, as a
 * share of the way.
 */
const OPENS = 0.5;
/**
 * How much of the window the handheld's screen fills, from close to, of whichever of the window's
 * width and height it comes up against first; and how wide the screen is for its height.
 */
const SCREENFUL = 0.96;
const SCREEN_SHAPE = HANDHELD.screen.size[0] / HANDHELD.screen.size[1];
/**
 * How near the handheld the camera has to have come, from 1 over the whole of it to 0 with its
 * screen filling the window, for the screen to be drawn over the room at its sharpest: from where
 * that begins, to where it is all there is.
 */
const SHARPENS = { from: 0.8, to: 0.3 } as const;
/** How much quicker the way back is than the way there. */
const HOMEWARD = 1.25;
/** How long the camera takes over changing its mind on the way to a poster, in seconds. */
const TURNING = 0.11;

/** How far moving the pointer across the window turns the camera, in radians. */
const HOVER: Look = { yaw: 0.1, pitch: 0.04 };
/** How far dragging can carry it round: far enough to see the whole room, never through a wall. */
const ORBIT = { left: 0.75, right: 0.1, up: 0.14, down: 0.1 };
/**
 * How far a pointer may wander between going down and coming up, in pixels, and still have pressed
 * what it was on. A hand is not quite still when it clicks, least of all on a trackpad.
 */
const STEADY = 8;

/**
 * Moves an element without disturbing it, where the browser can: its focus, its scrolling and what
 * is playing in it stay as they were.
 */
const move = (parent: Element, node: Node, sibling: Node | null) => {
  if ("moveBefore" in parent) {
    (parent as unknown as Movable).moveBefore(node, sibling);
  } else {
    parent.insertBefore(node, sibling);
  }
};
/**
 * True for the elements of `<body>` that are the page itself, rather than its scripts and styles.
 */
const isContent = (node: Element) =>
  !/^(SCRIPT|STYLE|LINK|TEMPLATE|NOSCRIPT)$/.test(node.tagName) && node.id !== "__dev-build-error";
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * True if an element has been scrolled to its end, or has nowhere to scroll to. The page itself is
 * as tall as what is seen of it, which on a phone is more than it says once the browser's own bars
 * have slid away.
 */
const ended = (node: Element) => {
  const visible =
    node === document.documentElement && visualViewport
      ? Math.max(node.clientHeight, visualViewport.height * visualViewport.scale)
      : node.clientHeight;
  return node.scrollHeight - node.scrollTop - visible < 1.5;
};
/** True if an element can still be scrolled the way the wheel is turning. */
function scrolls(node: Element, down: boolean): boolean {
  if (node.scrollHeight <= node.clientHeight) {
    return false;
  }
  const overflow = getComputedStyle(node).overflowY;
  return (
    (overflow === "auto" || overflow === "scroll") && (down ? !ended(node) : node.scrollTop > 0.5)
  );
}

/**
 * How long the browser leaves between one frame and the next when it has nothing to draw, in
 * milliseconds: the shortest of a dozen such waits. It is the screen's own pace, unless the browser
 * has been told to save a battery and draws at half of that, as a phone running low will.
 */
const unhindered = () =>
  new Promise<number>((resolve) => {
    let last = 0;
    let least = Infinity;
    let left = 12;
    const next = (now: number) => {
      if (last) {
        least = Math.min(least, now - last);
      }
      last = now;
      if (left-- > 0) {
        requestAnimationFrame(next);
      } else {
        resolve(least);
      }
    };
    requestAnimationFrame(next);
  });

/**
 * How long, in milliseconds, the visitor has to have left the page alone before the room is worked
 * on behind their back.
 */
const STILL = 400;
/**
 * How long, in milliseconds, pieces of that work may follow one another before the page is given a
 * turn.
 */
const SLICE = 6;

interface Courtesies {
  scheduler?: {
    postTask?: (task: () => void, options: { priority: "background" }) => Promise<void>;
  };
  scheduling?: { isInputPending?: (options: { includeContinuous: boolean }) => boolean };
}

/** The waits that building the room is paced by: see `unhurried`. */
interface Unhurried {
  /** Comes back when the next piece of work would be felt by nobody. */
  spare: () => Promise<void>;
  /**
   * Waits until the graphics card has nothing left to do, so that what has been built can be drawn
   * the moment it is wanted.
   */
  settled: () => Promise<void>;
  /** Stops the listening. */
  done: () => void;
}

/**
 * A wait for a moment when nothing would be disturbed. Building the room is a few hundred pieces of
 * work, most of them short, and a few long enough to be felt as a hitch if one landed in the middle
 * of a scroll. So the pieces wait for two things. The visitor: for them to have left the page alone
 * for a moment, unless `urgent` says that they have asked for the room and are waiting for it. And
 * the graphics card: for it to have done what it was last given, since it draws the page as well,
 * and would keep the page waiting if it were given the whole room at once. Nothing waits longer
 * than that: a room built in a tenth of the time is one that is there when it is asked for. `done`
 * stops the listening.
 */
function unhurried(gl: WebGL2RenderingContext, urgent: () => boolean): Unhurried {
  // Scrolling, pressing and typing are what a hitch is felt in. Until one of them is seen, nobody
  // is taken to be doing any.
  let touched = -Infinity;
  let turn = performance.now();
  const touch = () => {
    touched = performance.now();
  };
  const signs = ["wheel", "scroll", "pointerdown", "keydown", "touchstart", "touchmove"];
  for (const sign of signs) {
    addEventListener(sign, touch, { capture: true, passive: true });
  }
  const { scheduler } = globalThis as Courtesies;
  const { scheduling } = navigator as Courtesies;
  const later = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  // A turn for the page: whatever it is waiting to do is done before this comes back.
  const yielded = async () => {
    await (scheduler?.postTask
      ? scheduler.postTask(
          () => {
            // Nothing: it is the turn that is wanted.
          },
          { priority: "background" },
        )
      : later(0));
    turn = performance.now();
  };
  const pressed = () => scheduling?.isInputPending?.({ includeContinuous: true }) ?? false;
  /**
   * Waits for the graphics card to have finished what it has been given, or for `longest`
   * milliseconds.
   */
  const drained = async (longest: number) => {
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    const until = performance.now() + longest;
    gl.flush();
    // It is not said to have finished until the page has had a turn, however soon it has. After
    // that it is asked now and then.
    await yielded();
    while (
      fence &&
      gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED &&
      performance.now() < until
    ) {
      await later(3);
      turn = performance.now();
    }
    gl.deleteSync(fence);
  };
  return {
    async spare() {
      // In a hurry, the pieces follow one another as fast as the page can still be drawn between
      // them.
      if (urgent()) {
        if (performance.now() - turn > 12) {
          await yielded();
        }
        return;
      }
      // Short pieces run on together.
      if (performance.now() - turn < SLICE && !pressed()) {
        return;
      }
      await drained(250);
      for (;;) {
        const still = performance.now() - touched;
        if (urgent() || (still >= STILL && !pressed())) {
          return;
        }
        await later(Math.max(16, STILL - still));
        turn = performance.now();
      }
    },
    settled: () => drained(3000),
    done() {
      for (const sign of signs) {
        removeEventListener(sign, touch, { capture: true });
      }
    },
  };
}

/**
 * True where scrollbars float over the content and take no room in the layout, so that the
 * computer's window has to show one of its own; and where one of its own would be drawn. A phone's
 * browser may draw none whatever it is told, and the window is then better without the room for
 * one.
 */
function overlayScrollbars(): boolean {
  const probe = document.createElement("div");
  const drawn = document.createElement("style");
  probe.style.cssText = "position:absolute;top:-999px;width:50px;height:50px;overflow:scroll";
  drawn.textContent = ".rm-probe::-webkit-scrollbar{width:16px}";
  document.body.append(probe, drawn);
  const overlay = probe.offsetWidth === probe.clientWidth;
  probe.className = "rm-probe";
  const own = probe.offsetWidth !== probe.clientWidth;
  probe.remove();
  drawn.remove();
  return overlay && own;
}

class Stage {
  active = false;
  private readonly desktop: Desktop;
  /** The glass the page is shown on, and the room round it. */
  private readonly surface: Surface;
  private zoom = new Zoom([0, 1]);
  private layout!: DeskLayout;
  private moved: Element[] = [];
  private readonly anchor = document.createComment("room");
  private viewW = 0;
  private viewH = 0;
  private dpr = 1;
  private last = 0;
  private running = false;
  /** A view transition is about to move the page into the canvas. */
  private bridging = false;
  /** The canvas is not on screen yet, so the camera stays on the page. */
  private hold = false;
  /** Frames drawn at rest on the page, before handing back to the real one. */
  private resting = 0;
  /**
   * The room has been asked for; here it is, once its code has arrived and it has been built; or it
   * cannot be had.
   */
  private wanted = false;
  private room: Room | null = null;
  private gone = false;
  /**
   * Someone has asked to see the room before it was there. It is built without waiting on them from
   * then on, and a key they pressed for it is answered if the room is there soon enough for that to
   * be an answer.
   */
  private awaited = false;
  private owed: { stops: number; by: number } | null = null;
  /**
   * Where the camera is turned, where the pointer is asking it to turn, and how far it has been
   * dragged.
   */
  private look: Look = { yaw: 0, pitch: 0 };
  private pointer = { x: 0, y: 0 };
  private orbit: Look = { yaw: 0, pitch: 0 };
  private dragging = false;
  /**
   * How much further it can be turned to either side, in a window too narrow to see as much of the
   * room as a wide one.
   */
  private spare = 0;
  /**
   * Where the pointer went down, until it comes up again: on the room, or on the monitor from
   * across it. And where it has got to since.
   */
  private pressed: { x: number; y: number; far: boolean } | null = null;
  private held = { x: 0, y: 0 };
  /** When a press last came up, by the page's clock. */
  private lifted = -Infinity;
  /**
   * The page's background colour, how brightly the screen is shining, and so what the monitor
   * throws on its surroundings.
   */
  private paper: [number, number, number] = [1, 1, 1];
  private shining = 1;
  private glow: [number, number, number] = [1, 1, 1];
  /** The room's own styles. The page's come before them. */
  private readonly style = document.createElement("style");
  /** Whether the browser window draws a scrollbar beside the page. */
  private readonly ownScrollbar = overlayScrollbars();
  /** Where the browser window has been dragged to, if it has been. */
  private windowAt: { x: number; y: number } | null = null;
  /** The camera as last drawn. */
  private pose: Pose | null = null;
  /** What makes the computer work, once it has been asked for and has loaded. */
  private softwareWanted = false;
  private software: Software | null = null;
  /**
   * The telescope: a visit to it, if one is being made; its sky, once that has been sent for and
   * has come; and whether its shutter is open on it.
   */
  private visit: Visit | null = null;
  /**
   * What was pressed while the camera was on its way back from a poster, that it has to be back
   * before it can go to.
   */
  private next: Pressed = null;
  private skyWanted: Promise<void> | null = null;
  private sky: Sky | null = null;
  private shown = false;
  /**
   * The monitor's display: whether it is switched on, and how far on its tube is, from 0 to 1,
   * which takes it a moment either way. While it is off there is no page to go to, and the camera
   * comes no nearer than the monitor.
   */
  private lit = true;
  private power = 1;
  /** Whether the frame now due is one of those that are left undrawn while the room is at rest. */
  private sparing = false;
  /**
   * The handheld on the desk: the game on it, once that has been sent for and has come; how near it
   * the camera is, while it is over it, which is zoomed as the way to the monitor is; how wide its
   * screen is seen from closest, in CSS pixels; what its screen is laid over the room in, to be
   * sharp; whether it is switched on; which of its buttons a pointer has down; and whether a key
   * has been pressed since the camera came to it.
   */
  private handheldWanted: Promise<void> | null = null;
  private handheld: Handheld | null = null;
  private near = new Zoom([0, 1]);
  private wide = 0;
  private readonly sharp = document.createElement("div");
  private playing = false;
  private thumb: Button | null = null;
  private keyed = false;
  /** A key was pressed for the handheld's game while the camera was still on its way down to it. */
  private eager = false;
  /**
   * The visitors' book on the desk: what makes it one that can be read and written in, once that
   * has been sent for and has come; where a point of the window is on it, as [across, up] in metres
   * from the middle of its spine, while the camera is over it; and whether the pointer that is down
   * went down on it.
   */
  private bookWanted: Promise<void> | null = null;
  private book: Book | null = null;
  private onBook: Mat3 | null = null;
  private scribing = false;
  /**
   * Which page of it the camera is over, or nearer, from nearer than over the whole of it: the
   * left, -1, the right, 1, or on its way between them. And what the pointer that is down went down
   * on.
   */
  private sided = 1;
  private pressedOn: Over = null;
  /** Whether the browser's own pace is being measured at the moment. */
  private timing = false;

  constructor() {
    this.style.textContent = css;
    // Marked as the room's, so that it stays when one page is swapped for another.
    this.style.dataset.room = "style";
    document.head.append(this.style);
    this.desktop = new Desktop(this.ownScrollbar);
    const draw = () => this.paint();
    this.surface = paintable() ? new Painted(this.desktop, draw) : new Tilted(this.desktop, draw);
    const { root, canvas } = this.surface;
    this.desktop.onMaximise(() => this.reset());
    const sized = new ResizeObserver(([entry]) => {
      // Not every browser's entries have this: see below.
      const size = (entry as Partial<ResizeObserverEntry> | undefined)
        ?.devicePixelContentBoxSize?.[0];
      if (
        this.active &&
        size &&
        (size.inlineSize !== canvas.width || size.blockSize !== canvas.height)
      ) {
        this.measure();
      }
    });
    // Not every browser will say how many of the screen's own pixels a thing covers. One that will
    // not is left to say when its window changes.
    try {
      sized.observe(canvas, { box: "device-pixel-content-box" });
    } catch {
      /* The window's resizing is listened for as well. */
    }

    const release = () => {
      this.dragging = false;
      this.pressed = null;
      root.classList.remove("rm-dragging");
    };
    root.addEventListener("pointerdown", (event) => {
      // On the way to the telescope or back from it, a press is impatience, and is indulged. In
      // front of a poster, or on the way to one or back from it, it is the first half of a click,
      // and the click says what is wanted.
      if (this.visit) {
        if (this.visit.to === "notebook") {
          // Over the visitors' book a press is the pencil coming down, or a hand taking hold of a
          // leaf: and a second finger is the beginning of a pinch, which writes nothing.
          if (!event.isPrimary) {
            this.book?.cancel();
            this.scribing = false;
            release();
            return;
          }
          const rubbing =
            event.pointerType === "pen" && (event.button === 5 || (event.buttons & 32) !== 0);
          // The other button of a mouse puts down whatever is in the hand, the pencil or the
          // eraser: and so does a press with Control held, where that is what is used for the other
          // button. It writes nothing.
          if (
            event.pointerType === "mouse" &&
            (event.button === 2 || (isMac && event.button === 0 && event.ctrlKey))
          ) {
            if (this.book?.drop()) {
              this.wake();
            }
            return;
          }
          if (event.button !== 0 && !rubbing) {
            return;
          }
          this.pressed = { x: event.clientX, y: event.clientY, far: false };
          if (this.visit.leg !== "there" || !this.book || !this.onBook) {
            return;
          }
          const at = project(this.onBook, event.clientX, event.clientY);
          const on = this.book.down(
            at,
            event.pointerType === "pen" ? event.pressure : null,
            event.pointerType === "touch",
            rubbing,
          );
          this.scribing = on !== null;
          this.pressedOn = on;
          root.setPointerCapture(event.pointerId);
          event.preventDefault();
          return;
        }
        if (this.visit.to === "telescope") {
          this.hurry();
        } else if (!event.isPrimary) {
          release();
        } else if (event.button === 0) {
          this.pressed = { x: event.clientX, y: event.clientY, far: false };
          // With the handheld in hand, a press on one of its buttons is a press of the button,
          // there and then.
          if (this.visit.to === "handheld" && this.visit.leg === "there") {
            this.push(
              this.room?.pressable(event.clientX / this.viewW, event.clientY / this.viewH) ?? null,
            );
          }
        }
        return;
      }
      // A second finger makes a pinch of it, which turns nothing and presses nothing.
      if (!event.isPrimary) {
        release();
        return;
      }
      // Only the room itself can be dragged or pressed. The page on the monitor keeps its own
      // clicks, until it is too far off to be used: from across the room the monitor is part of the
      // room like any other.
      const bare = this.surface.bare(event.target);
      if (event.button !== 0 || !(bare || this.distant)) {
        return;
      }
      // With its display off the monitor is glass and nothing else, and a press on that from across
      // the room is still a press on the monitor.
      this.pressed = {
        x: event.clientX,
        y: event.clientY,
        far: !bare || (this.distant && !this.lit && this.onGlass(event.clientX, event.clientY)),
      };
      this.held = { x: event.clientX, y: event.clientY };
      if (!this.roomInView) {
        return;
      }
      this.dragging = true;
      root.setPointerCapture(event.pointerId);
      root.classList.add("rm-dragging");
      event.preventDefault();
    });
    root.addEventListener("pointerup", (event) => {
      const pressed = this.pressed;
      const thumbed = this.thumb;
      if (!event.isPrimary || !pressed) {
        return;
      }
      release();
      this.lifted = performance.now();
      this.push(null);
      // Over the visitors' book the pencil is lifted, or the leaf let go: and a click that was on
      // none of the book was on the desk, and shuts it. On the way down to it, a click goes back.
      if (this.visit?.to === "notebook") {
        const scribed = this.scribing;
        const on = this.pressedOn;
        const still = Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < STEADY;
        this.scribing = false;
        this.pressedOn = null;
        this.book?.up();
        // A click on the desk shuts the book: or, from over one page of it, goes back to over the
        // whole of it first, since the desk is most of what is under a finger there that is not the
        // page.
        if (!scribed && still) {
          this.closer(1);
        }
        // A press on a page that is too small in the picture to write on goes nearer it.
        else if (on === "nearer" && still && this.reads() === "far") {
          this.closer(-1);
        }
        return;
      }
      // A press that did not turn into a drag is a click on whatever is under it: something in the
      // room; or, from across the room, the monitor, which is walked up to.
      if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) >= STEADY) {
        return;
      }
      // With the handheld in hand, a click on its screen goes nearer; one on the rest of it does
      // nothing more than any button it pressed has done; and one on the desk puts it down. On the
      // way to it, a click goes back.
      if (this.visit?.to === "handheld" && this.visit.leg === "there") {
        const on = thumbed
          ? "handheld"
          : (this.room?.pressable(event.clientX / this.viewW, event.clientY / this.viewH) ?? null);
        if (on === "screen") {
          this.closer(-1);
        } else if (on === null) {
          this.leave();
        }
        return;
      }
      // In front of a poster, or on the way to one, a click anywhere goes back.
      if (this.visit && this.visit.leg !== "back") {
        this.leave();
        return;
      }
      if (pressed.far) {
        this.step(-1);
        return;
      }
      this.answer(this.room?.press(event.clientX / this.viewW, event.clientY / this.viewH) ?? null);
    });
    root.addEventListener("pointercancel", () => {
      release();
      this.push(null);
      this.book?.cancel();
      this.scribing = false;
    });
    // Over the visitors' book the other button of a mouse is the book's, and brings up no menu of
    // the browser's.
    root.addEventListener("contextmenu", (event) => {
      if (this.visit?.to === "notebook") {
        event.preventDefault();
      }
    });
    root.addEventListener("pointerleave", () => {
      if (!this.pressed && this.book) {
        this.book.point(null);
        this.wake();
      }
    });
    root.addEventListener("pointermove", (event) => {
      // While the camera is away the room is not turned, and nothing in it is offered: until it is
      // on its way back from a poster, when whatever comes into view can be pressed again.
      if (event.isPrimary && this.visit?.to === "notebook") {
        if (this.visit.leg !== "there" || !this.book || !this.onBook) {
          return;
        }
        const onBook = this.onBook;
        if (this.pressed) {
          // A hand moves faster than a screen is drawn: everywhere it has been since the last frame
          // is told.
          if (!this.scribing) {
            return;
          }
          const passed = (event as Partial<PointerEvent>).getCoalescedEvents?.() ?? [];
          this.book.move(
            (passed.length ? passed : [event]).map((each) => [
              ...project(onBook, each.clientX, each.clientY),
              each.pointerType === "pen" ? each.pressure : null,
              each.timeStamp || event.timeStamp,
            ]),
          );
        } else if (event.pointerType !== "touch") {
          // Not pressed, it is somewhere over the book, or off it: and the book says what that is.
          this.book.point(project(onBook, event.clientX, event.clientY));
          this.wake();
        }
        return;
      }
      if (event.isPrimary && this.visit?.to === "handheld" && this.visit.leg === "there") {
        // Over the handheld the pointer says what it is on: a button or the screen, which do
        // something, or the rest of it, which does not.
        const on =
          this.room?.pressable(event.clientX / this.viewW, event.clientY / this.viewH) ?? null;
        root.classList.toggle(
          "rm-pressable",
          !!on && on !== "handheld" && !(on === "screen" && this.near.target < 0.5),
        );
        root.classList.toggle("rm-inhand", on === "handheld" || on === "screen");
        return;
      }
      if (
        !event.isPrimary ||
        (this.visit && (this.visit.to === "telescope" || this.visit.leg !== "back"))
      ) {
        return;
      }
      const bare = this.surface.bare(event.target);
      // The camera leans the way a pointer is, but over the page itself it holds still, so that a
      // link never slides out from under the pointer. A finger is nowhere until it is down, and is
      // not followed.
      if (event.pointerType !== "touch" && (bare || this.dragging)) {
        this.pointer = {
          x: (event.clientX / this.viewW) * 2 - 1,
          y: (event.clientY / this.viewH) * 2 - 1,
        };
      }
      if (this.dragging) {
        // How far it has moved is worked out here: not every browser says, of a finger.
        const dx = event.clientX - this.held.x;
        const dy = event.clientY - this.held.y;
        this.held = { x: event.clientX, y: event.clientY };
        this.orbit.yaw = clamp(
          this.orbit.yaw - dx * 0.0035,
          -ORBIT.left - this.spare,
          ORBIT.right + this.spare,
        );
        this.orbit.pitch = clamp(this.orbit.pitch + dy * 0.003, -ORBIT.down, ORBIT.up);
      }
      const hovered =
        bare && !this.dragging
          ? this.room?.pressable(event.clientX / this.viewW, event.clientY / this.viewH)
          : null;
      root.classList.toggle("rm-pressable", !!hovered);
      // A pointer on the telescope may be about to press it: what it shows is sent for now, to be
      // there by then.
      if (hovered === "telescope") {
        void this.prepareSky();
      }
      if (hovered === "handheld") {
        void this.prepareHandheld();
      }
      if (hovered === "notebook") {
        void this.prepareBook();
      }
      if (this.roomInView) {
        this.wake();
      }
    });
    // From across the room the page is too small to use, and nothing on it answers a click. A press
    // on the monitor has walked up to it by now; a click made some other way, with a key, does so
    // here. Nor does anything on it answer one while the camera is away from the room, looking at
    // something else.
    root.addEventListener(
      "click",
      (event) => {
        if (this.surface.bare(event.target) || !(this.distant || this.visit)) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (!this.visit && performance.now() - this.lifted > 500) {
          this.step(-1);
        }
      },
      true,
    );
    // Nor is anything on it picked up and carried off, when it is the room that is being turned.
    root.addEventListener("dragstart", (event) => {
      if (this.distant || this.dragging) {
        event.preventDefault();
      }
    });
  }

  get usable() {
    return !this.surface.lost;
  }

  /**
   * What the camera has gone to look at, if it has left the room's own view for anything: it is
   * there, or on its way there or back. The room is then not to be walked about in.
   */
  get away(): "telescope" | "poster" | "handheld" | "notebook" | null {
    return !this.visit ? null : typeof this.visit.to === "number" ? "poster" : this.visit.to;
  }

  /**
   * Whether what the camera has gone to is something it stands over, and can come nearer: the
   * handheld, or the visitors' book.
   */
  get over(): boolean {
    return flat(this.visit);
  }

  /**
   * Sends for what makes the visitors' book one that can be read and written in, once: it is for
   * whoever goes to open it. Its pages are drawn as finely as they will be seen from over it.
   */
  private prepareBook() {
    return (this.bookWanted ??= (async () => {
      const { createBook } = await import("./book/book.ts");
      // From as near as the camera comes to them: which in a narrow window is a good deal nearer
      // than over the whole book.
      const from = reading(this.viewW, this.viewH, nearer(this.viewW, this.viewH) ? 0 : 1);
      const across = 2 * (from.position[1] - from.target[1]) * Math.tan(from.fov / 2);
      this.book = createBook(
        {
          moved: () => this.wake(),
          over: (on, held) => this.pointed(on, held),
          page: (page, picture) => this.room?.page(page, picture),
          wrote: (page, x, y, wide, tall) => this.room?.wrote(page, x, y, wide, tall),
          heard: (what, fast) => this.room?.heard(what, fast),
        },
        (this.viewH * this.dpr) / across,
      );
      this.wake();
    })().catch((error: unknown) => {
      console.warn("The visitors' book could not be opened:", error);
    }));
  }

  /**
   * Shows what a pointer over the visitors' book is on, by what the pointer looks like: over a page
   * it is the pencil, or the eraser, which is drawn where it is, and is nothing more; over the
   * corner of a leaf it is a hand that can take hold of it, or has; over the pencil or the eraser,
   * lying there to be taken up, a hand that can press; and over the rest of the book, itself.
   */
  private pointed(on: Over, held: boolean) {
    const classes = this.surface.root.classList;
    const atBook = this.visit?.to === "notebook" && this.visit.leg === "there";
    classes.toggle("rm-writing", atBook && on === "page");
    classes.toggle("rm-turning", atBook && on === "corner");
    classes.toggle("rm-turned", atBook && held);
    classes.toggle("rm-pressable", atBook && (on === "pencil" || on === "eraser"));
    classes.toggle("rm-inhand", atBook && on === "book");
    classes.toggle("rm-nearer", atBook && on === "nearer");
  }

  /**
   * How the visitors' book is being looked at: from over one page of it; or from over the whole of
   * it, with its pages large enough in the picture to write on, or too small to.
   */
  private reads(): View {
    return this.near.target < 0.5 ? "page" : legible(this.viewW, this.viewH) ? "whole" : "far";
  }

  /** Turns a leaf of the visitors' book, as a swipe across it does. */
  leafed(way: 1 | -1) {
    if (this.visit?.to !== "notebook" || this.visit.leg !== "there" || !this.book?.leaf(way)) {
      return;
    }
    this.wake();
  }

  /**
   * Takes a key for the visitors' book, while it is open under the camera. False if it has no use
   * for it.
   */
  booked(event: KeyboardEvent): boolean {
    if (this.visit?.to !== "notebook" || this.visit.leg === "back" || !this.book?.key(event)) {
      return false;
    }
    this.wake();
    return true;
  }

  /**
   * Sends for the game the handheld plays, once: it is a good deal of code, and is for whoever
   * picks the handheld up. When it has come it is started, and its screen is shown wherever the
   * handheld is seen.
   */
  private prepareHandheld() {
    return (this.handheldWanted ??= (async () => {
      const { createHandheld } = await import("./handheld/handheld.ts");
      const handheld = createHandheld({
        shown: () => {
          this.room?.play(handheld.picture);
          this.wake();
        },
        pressed: (button) => {
          this.room?.thumb(button);
          this.wake();
        },
        // Quit, it is switched off and put down.
        quit: () => {
          this.play(false);
          if (this.visit?.to === "handheld") {
            this.leave();
          }
        },
      });
      this.handheld = handheld;
      this.sharp.className = "rm-held";
      this.sharp.append(handheld.face);
      this.fit();
      if (this.visit?.to === "handheld" && this.visit.leg !== "back") {
        this.play(true);
      }
      this.wake();
    })().catch((error: unknown) => {
      console.warn("The handheld's game could not be had:", error);
    }));
  }

  /** Switches the handheld on, which starts its game if it is not running, or off. */
  private play(on: boolean) {
    if (on && !this.handheld) {
      return;
    }
    if (on && !this.handheld!.running) {
      this.handheld!.start();
    }
    this.playing = on;
    this.room?.glow(on);
    this.wake();
  }

  /**
   * Works out how wide the handheld's screen is seen from closest: as wide as the window lets it
   * be, and then as much narrower as its game would have it, which draws every letter a whole
   * number of pixels wide.
   */
  private fit() {
    const most = SCREENFUL * Math.min(this.viewW, this.viewH * SCREEN_SHAPE);
    this.wide = this.handheld ? this.handheld.fit(most, this.dpr).wide : most;
  }

  /**
   * Has a pointer press whatever of the handheld's it has come down on, if that is a button: or,
   * with nothing, lets go of the one it had down.
   */
  private push(on: Pressed) {
    const button = on && typeof on === "object" && "button" in on ? on.button : null;
    if (button === this.thumb) {
      return;
    }
    if (this.thumb) {
      this.room?.thumb(this.thumb, false);
    }
    this.thumb = button;
    if (!button) {
      this.wake();
      return;
    }
    this.room?.thumb(button, true);
    this.handheld?.press(button);
    this.wake();
  }

  /**
   * Takes a key for the handheld's game, while the handheld is in hand. False if the game has no
   * use for it.
   */
  typed(event: KeyboardEvent): boolean {
    if (this.visit?.to !== "handheld" || this.visit.leg === "back" || !this.handheld?.key(event)) {
      return false;
    }
    // Whoever types is playing, and the screen is what they are looking at: the first key brings
    // the camera to it, at once if it is over the handheld by then, and as soon as it is if it is
    // still on its way down.
    if (!this.keyed && this.visit.leg === "there") {
      this.closer(-1);
    } else if (!this.keyed) {
      this.eager = true;
    }
    this.wake();
    return true;
  }

  /**
   * Brings the camera nearer the handheld's screen, or draws it back from it, by a stop: as a key
   * does. Drawn back from over the whole of the handheld, it puts it down.
   */
  closer(direction: 1 | -1) {
    if (!flat(this.visit) || this.visit.leg !== "there") {
      if (direction > 0) {
        this.leave();
      }
      return;
    }
    if (direction > 0 && this.near.target > 1 - 1e-3) {
      this.leave();
      return;
    }
    this.near.step(direction);
    this.keyed = true;
    this.wake();
  }

  /**
   * Moves the camera towards the handheld's screen or back from it, as fingers on a trackpad or a
   * screen do, or a wheel: `du` is how far, positive drawing back, and `pinched` says that it may
   * be let go anywhere, where a scroll comes to rest on a stop. Returns false when it is drawn back
   * with nowhere further back to go but the room: which is for whoever asked to count, and to put
   * the handheld down when it has been asked for enough.
   */
  draw(du: number, now: number, pinched: boolean, led = false, stamp = now): boolean {
    if (!flat(this.visit) || this.visit.leg !== "there") {
      return true;
    }
    if (du > 0 && this.near.target > 1 - 1e-3 && !this.near.gesturing) {
      return false;
    }
    if (pinched) {
      this.near.nudge(du, now, led);
    } else {
      this.near.pull(du, now, stamp, led);
    }
    this.keyed = true;
    this.wake();
    return true;
  }
  /** The fingers that were moving it have lifted. */
  undraw() {
    this.near.drop();
    this.wake();
  }
  /**
   * Whether the camera is over the whole of the handheld, and at rest there: from where drawing
   * back puts it down.
   */
  get parted() {
    return (
      flat(this.visit) &&
      this.visit.leg === "there" &&
      this.near.target > 1 - 1e-3 &&
      !this.near.gesturing
    );
  }
  /** Whether it is on its way between the handheld's screen and the whole of it. */
  get set() {
    return this.near.gesturing;
  }

  /** Sends for what the telescope shows, once: the code that draws the sky, and the sky. */
  private prepareSky() {
    return (this.skyWanted ??= (async () => {
      const { createSky } = await import("./sky/sky.ts");
      this.sky = await createSky({
        canvas: this.surface.canvas,
        gl: this.surface.gl,
        view: () => ({ width: this.viewW, height: this.viewH, dpr: this.dpr }),
        leave: () => this.leave(),
        heard: (what) => this.room?.shutter(what === "open"),
      });
      this.wake();
    })().catch((error: unknown) => {
      console.warn("The telescope's sky could not be had:", error);
    }));
  }

  /** Does what pressing something in the room asks of the camera, if it asks anything of it. */
  private answer(what: Pressed) {
    if (what === "telescope") {
      this.embark();
    } else if (what === "handheld") {
      this.pickUp();
    } else if (what === "notebook") {
      this.openBook();
    } else if (what && typeof what === "object" && "poster" in what) {
      this.approach(what.poster);
    } else if (what === "power") {
      this.switchDisplay(!this.lit);
    } else if (what) {
      this.wake();
    }
  }

  /** Whether a point of the window is on the monitor's glass, where the page is shown. */
  private onGlass(clientX: number, clientY: number): boolean {
    const { x, y } = this.locator()(clientX, clientY);
    const { w, h } = this.layout.desk;
    return x >= 0 && y >= 0 && x <= w && y <= h;
  }

  /**
   * Switches the monitor's display off, or on again, as its button does. Off, there is nothing on
   * the glass to go to: the camera draws back until the whole monitor is in view, if it was nearer,
   * and comes no nearer than that until the display is on again.
   */
  private switchDisplay(on: boolean, heard = true) {
    if (on === this.lit) {
      return;
    }
    this.lit = on;
    this.zoom.least = on ? 0 : this.layout.far;
    this.surface.root.classList.toggle("rm-dark", !on);
    // Nor is there anything on it to be tabbed to, or read out.
    this.desktop.root.inert = !on;
    if (on && this.active && document.activeElement === document.body) {
      this.desktop.site.focus({ preventScroll: true });
    }
    this.room?.display(on, heard);
    this.wake();
  }

  /**
   * Goes to the telescope, from wherever in the room the camera is: or as soon as it is back there.
   */
  private embark() {
    if (!this.pose || !this.room) {
      return;
    }
    if (this.visit) {
      if (this.visit.to !== "telescope" && this.visit.leg === "back") {
        this.next = "telescope";
      }
      return;
    }
    this.visit = { to: "telescope", leg: "out", at: 0, pace: 1, takes: FLIGHT_SECONDS };
    this.room.look(true);
    this.surface.root.classList.remove("rm-pressable");
    void this.prepareSky();
    this.wake();
  }

  /**
   * Goes up to a poster, and stands in front of it, from wherever in the room the camera is. On its
   * way back from that same poster it turns round; on its way back from another it gets back first.
   */
  private approach(poster: number) {
    if (!this.pose || !this.room) {
      return;
    }
    const visit = this.visit;
    if (visit) {
      if (visit.to === "telescope" || visit.leg !== "back") {
        return;
      }
      if (visit.to !== poster) {
        this.next = { poster };
        return;
      }
      visit.leg = "out";
    } else {
      this.visit = {
        to: poster,
        leg: "out",
        at: 0,
        pace: 1,
        takes: walk(this.pose, before(poster, this.viewW / this.viewH)),
      };
    }
    this.room.regard(poster);
    this.surface.root.classList.remove("rm-pressable");
    this.wake();
  }

  /**
   * Picks the handheld up: the camera goes to stand over it, from wherever in the room it is, and
   * the handheld is switched on. On its way back from it, it turns round; on its way back from a
   * poster, it gets back first.
   */
  private pickUp() {
    if (!this.pose || !this.room) {
      return;
    }
    const visit = this.visit;
    if (visit) {
      if (visit.to === "telescope" || visit.leg !== "back") {
        return;
      }
      if (visit.to !== "handheld") {
        this.next = "handheld";
        return;
      }
      visit.leg = "out";
    } else {
      this.near = new Zoom([0, 1]);
      this.near.u = this.near.target = 1;
      this.visit = {
        to: "handheld",
        leg: "out",
        at: 0,
        pace: 1,
        takes: walk(this.pose, over(this.viewW, this.viewH, 1, this.wide)),
      };
    }
    this.keyed = this.eager = false;
    this.room.hold(true);
    this.surface.root.classList.remove("rm-pressable");
    void this.prepareHandheld().then(() => {
      if (this.visit?.to === "handheld" && this.visit.leg !== "back") {
        this.play(true);
      }
    });
    this.wake();
  }

  /**
   * Opens the visitors' book: the camera goes to stand over it, from wherever in the room it is,
   * and the book opens as it comes. On its way back from it, it turns round; on its way back from
   * anything else, it gets back first.
   */
  private openBook() {
    if (!this.pose || !this.room) {
      return;
    }
    const visit = this.visit;
    if (visit) {
      if (visit.to === "telescope" || visit.leg !== "back") {
        return;
      }
      if (visit.to !== "notebook") {
        this.next = "notebook";
        return;
      }
      visit.leg = "out";
    } else {
      this.near = new Zoom([0, 1]);
      this.near.u = this.near.target = 1;
      // In a window wider than it is tall there is nothing nearer than the whole of it open.
      if (!nearer(this.viewW, this.viewH)) {
        this.near.least = 1;
      }
      this.visit = {
        to: "notebook",
        leg: "out",
        at: 0,
        pace: 1,
        takes: walk(this.pose, reading(this.viewW, this.viewH)),
      };
    }
    this.room.read(true);
    this.sided = this.book?.side ?? 1;
    this.surface.root.classList.remove("rm-pressable");
    void this.prepareBook();
    this.wake();
  }

  /**
   * Takes the eye from the telescope, or steps back from a poster, and comes back to where the
   * camera left the room from.
   */
  leave() {
    const visit = this.visit;
    if (!visit || visit.leg === "back" || visit.leg === "closing") {
      return;
    }
    if (visit.to === "telescope" && visit.leg === "there" && this.shown && this.sky) {
      visit.leg = "closing";
      void this.sky.close().then(() => {
        this.shown = false;
        if (this.visit === visit) {
          visit.leg = "back";
        }
        this.wake();
      });
    } else {
      // From standing still it sets off at once. On the way there it has first to stop.
      if (visit.leg === "there") {
        visit.pace = -HOMEWARD;
      }
      visit.leg = "back";
      // The posters are there to be gone up to again, as soon as it has turned its back: and so is
      // the handheld.
      if (visit.to === "handheld") {
        this.room?.hold(false);
        this.push(null);
        this.surface.root.classList.remove("rm-inhand", "rm-pressable");
      } else if (visit.to === "notebook") {
        this.shut();
      } else if (visit.to !== "telescope") {
        this.room?.regard(null);
      }
    }
    this.wake();
  }

  /**
   * The visitors' book is no longer being read: it shuts, what was written in it is sent to be
   * kept, and the room is itself again.
   */
  private shut() {
    this.room?.read(false);
    this.book?.cancel();
    this.book?.point(null);
    this.book?.open(false);
    this.scribing = false;
    this.onBook = null;
    this.surface.root.classList.remove(
      "rm-inhand",
      "rm-pressable",
      "rm-writing",
      "rm-turning",
      "rm-turned",
      "rm-nearer",
    );
  }

  /**
   * Lays the handheld's screen over the room, where the camera sees it, once the camera is near
   * enough over it for the difference to be seen: drawn there a pixel of it to a pixel of the
   * display, as the page is on the monitor, where the room itself has it only as sharp as the room
   * is drawn. It comes in by degrees as the camera comes down, and from closest it is all there is
   * to see.
   */
  private lay(shot: Shot | null) {
    const visit = this.visit;
    const face = this.handheld?.face;
    const near = (from: number, to: number, value: number) => {
      const t = clamp((value - from) / (to - from), 0, 1);
      return t * t * (3 - 2 * t);
    };
    const clear =
      shot && face && visit?.to === "handheld" && this.playing
        ? near(SHARPENS.from, SHARPENS.to, this.near.u) * near(0.9, 1, visit.at)
        : 0;
    if (!face || !shot || clear <= 0) {
      this.sharp.remove();
      return;
    }
    if (!this.sharp.isConnected) {
      document.body.append(this.sharp);
    }
    const { screen } = HANDHELD;
    const wide = face.width / this.dpr;
    const tall = face.height / this.dpr;
    const [rx, , rz] = HANDHELD.right;
    const [tx, , tz] = HANDHELD.top;
    const corner = HANDHELD.onFace(
      screen.at[0] - screen.size[0] / 2,
      screen.at[1] + screen.size[1] / 2,
      screen.lift,
    );
    const m = seen(
      shot,
      this.viewW,
      this.viewH,
      corner,
      [(rx * screen.size[0]) / wide, 0, (rz * screen.size[0]) / wide],
      [(-tx * screen.size[1]) / tall, 0, (-tz * screen.size[1]) / tall],
    );
    // At rest at its closest it is put on the display's own pixels exactly: that is what it came
    // down for.
    const exact = visit!.leg === "there" && this.near.u === 0 && this.near.settled;
    const [x, y] = project(m, 0, 0);
    Object.assign(face.style, {
      width: `${wide}px`,
      height: `${tall}px`,
      opacity: String(clear),
      transform: exact
        ? `translate(${Math.round(x * this.dpr) / this.dpr}px, ${Math.round(y * this.dpr) / this.dpr}px)`
        : tilt(m),
    });
  }

  /**
   * Shows no more of the way to the telescope, or back from it, than it takes to know which it was.
   */
  private hurry() {
    const visit = this.visit;
    if (visit?.to !== "telescope") {
      return;
    }
    if (visit.leg === "out") {
      visit.at = Math.max(visit.at, FLIGHT_SECONDS - 0.3);
    } else if (visit.leg === "back") {
      visit.at = Math.min(visit.at, 0.25);
    }
  }

  /**
   * Takes a visit on by a frame, `dt` seconds long, and says where that leaves the camera. `home`
   * is where it is in the room: where it left from, and comes back to. A visit that ends here
   * leaves it there.
   */
  private travel(visit: Visit, home: Pose, dt: number): Pose {
    let shot: Shot;
    if (visit.to === "telescope") {
      if (visit.leg === "out" && (visit.at += dt) >= FLIGHT_SECONDS) {
        visit.leg = "there";
      }
      if (visit.leg === "back" && (visit.at -= dt * HOMEWARD) <= 0) {
        return this.arrive(home);
      }
      // Once it is there, and the sky is, the shutter is opened on it.
      if (visit.leg === "there" && !this.shown && this.sky) {
        this.shown = true;
        this.sky.open();
      }
      shot = flight(home, clamp(visit.at, 0, FLIGHT_SECONDS));
    } else {
      const pace = visit.leg === "out" ? 1 : visit.leg === "back" ? -HOMEWARD : 0;
      visit.pace += (pace - visit.pace) * (1 - Math.exp(-dt / TURNING));
      visit.at = clamp(visit.at + (visit.pace * dt) / visit.takes, 0, 1);
      if (visit.leg === "out" && visit.at >= 1) {
        visit.leg = "there";
        visit.pace = 0;
        // A key pressed on the way down to the handheld was for its game, and is owed a look at its
        // screen.
        if (visit.to === "handheld" && this.eager) {
          this.closer(-1);
        }
        this.eager = false;
      }
      if (visit.leg === "back" && visit.at <= 0) {
        return this.arrive(home);
      }
      // Where it stands to look is worked out afresh each time, since the window may have changed
      // shape: and over the handheld, how near it has come, which is its own to change.
      shot =
        visit.to === "handheld"
          ? descend(home, over(this.viewW, this.viewH, this.near.u, this.wide), visit.at)
          : visit.to === "notebook"
            ? descend(home, reading(this.viewW, this.viewH, this.near.u, this.sided), visit.at)
            : glide(home, before(visit.to, this.viewW / this.viewH), visit.at);
    }
    return poseOf(this.layout, shot, this.viewW, this.viewH);
  }

  /**
   * The camera is back in the room from wherever it went. If something was pressed on its way, that
   * is seen to now.
   */
  private arrive(home: Pose): Pose {
    const next = this.next;
    if (this.visit?.to === "telescope") {
      this.room!.look(false);
    }
    this.visit = this.next = null;
    this.answer(next);
    return home;
  }

  /** Magnifies what the telescope shows, or draws back from it. */
  magnify(by: number) {
    if (this.shown && this.visit?.leg === "there") {
      this.sky?.magnify(by);
    }
  }

  /**
   * True once the room is built. Until then there is nothing to zoom out to, and the page stays a
   * page.
   */
  get built() {
    return !!this.room;
  }

  /** True if there will be no room here: it could not be built. */
  get without() {
    return this.gone;
  }

  /**
   * Takes note that the room has been asked for before it was there, which hurries it. `stops` is
   * how many stops out a key asked to go: gestures are taken up where they have got to when the
   * room arrives, but a key is pressed and done with, and has to be remembered.
   */
  ask(stops = 0) {
    this.awaited = true;
    if (!stops) {
      return;
    }
    const now = performance.now();
    this.owed = {
      stops: (this.owed && now < this.owed.by ? this.owed.stops : 0) + stops,
      by: now + OWED,
    };
  }

  /** True once the camera has pulled back past the monitor. */
  get roomInView() {
    return this.active && this.zoom.u > this.layout.far + 1e-3;
  }

  /** True when it has pulled back so far that the page is too small to read. */
  get distant() {
    return this.roomInView && this.zoom.u > this.layout.far + ROOM_SPAN * 0.5;
  }

  /** True when the camera is on the page or bound for it, and has no further in to be sent. */
  get home() {
    return this.zoom.home;
  }

  /**
   * How far out the first stop is, where the screen fills the view. On a narrow screen that is a
   * long way.
   */
  get reach() {
    return this.layout.screen;
  }

  /** Whether `target` is part of the page, as it is shown on the computer. */
  holds(target: EventTarget | null) {
    return target instanceof Node && this.desktop.site.contains(target);
  }

  /**
   * Whether one finger, put down on `target` and pushed up or down, could be the camera's. It can
   * on the page, where it scrolls the page until there is no more of it; and round the monitor,
   * while that is faced squarely. Once the room is in view a finger on it turns the view instead;
   * and from across the room so does one on the monitor. The rest of what is on the computer has
   * uses of its own for a finger.
   */
  fingered(target: EventTarget | null): boolean {
    if (this.distant) {
      return false;
    }
    return this.surface.bare(target) ? !this.roomInView : this.holds(target);
  }

  /**
   * Whether the wheel, turned over `target`, would find nothing on the computer to scroll that way,
   * and so can move the camera instead. The end of the page is where the room begins: from there
   * the wheel moves the camera whichever way it is turned, back towards the page as well as on from
   * it.
   */
  spent(target: EventTarget | null, down: boolean): boolean {
    if (this.surface.bare(target)) {
      return true;
    }
    if (!(target instanceof Element) || !this.desktop.root.contains(target)) {
      return false;
    }
    for (
      let node: Element | null = target;
      node && node !== this.desktop.root;
      node = node.parentElement
    ) {
      if (node === this.desktop.site && ended(node)) {
        continue;
      }
      if (scrolls(node, down)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Fetches and builds the room, once. Until it is built there is nothing to zoom out to, and the
   * page stays a page.
   */
  async prepareRoom() {
    if (this.wanted) {
      return;
    }
    this.wanted = true;
    // The room is drawn brighter than white and developed afterwards, and it takes a graphics card
    // to draw it at all. Which card it is, some browsers say when asked plainly, and one of those
    // complains of being asked any other way. The rest give a name that says nothing, and have to
    // be asked the other way.
    const gl = this.surface.gl;
    const named = String(gl.getParameter(gl.RENDERER));
    const info = named === "WebKit WebGL" ? gl.getExtension("WEBGL_debug_renderer_info") : null;
    // Either of two things a graphics card may say lets it be drawn so: the one that most have, or
    // the lesser, which is enough.
    const bright =
      gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float");
    if (
      !bright ||
      drawnInSoftware(info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : named)
    ) {
      this.gone = true;
      return;
    }
    // Its code and its pictures are sent for at once: fetching disturbs nobody. Nothing is run
    // until there is a moment for it.
    const sent = send();
    const pace = unhurried(gl, () => this.awaited);
    try {
      await pace.spare();
      const { createRoom } = await import("./scene/scene.ts");
      const room = await createRoom(this.surface.canvas, gl, pace.spare, sent, means === "light");
      await pace.settled();
      this.room = room;
      this.time();
      // A telescope with nothing to show is not offered to be looked through.
      if (!SKY_HERE) {
        room.look(true);
      }
      performance.mark("room:ready");
      offer();
    } catch (error) {
      // Without it the page is a page and nothing more, and says why.
      this.gone = true;
      console.warn("The room could not be built:", error);
    } finally {
      pace.done();
    }
    // A key that asked for it a moment ago is answered now.
    const owed = this.owed;
    this.owed = null;
    if (!this.room || !owed || performance.now() > owed.by) {
      return;
    }
    this.enter();
    for (let i = 0; i < owed.stops; i++) {
      this.step(1);
    }
  }

  /**
   * Finds out how fast the browser draws while there is nothing but the page for it to draw, and
   * tells the room, which judges by that whether the machine is keeping up with it (see
   * `keeping.ts`).
   */
  private time() {
    if (this.timing || this.active) {
      return;
    }
    this.timing = true;
    void unhindered().then((interval) => {
      this.timing = false;
      if (!this.active) {
        this.room?.cadence(interval);
      }
    });
  }

  /**
   * Fetches the software that makes the computer work, once. Until it arrives the desktop is only a
   * picture of one.
   */
  private async prepareSoftware() {
    if (this.softwareWanted) {
      return;
    }
    this.softwareWanted = true;
    try {
      const { createShell } = await import("./os/shell.ts");
      this.software = createShell(this.host);
      if (this.active) {
        this.software.refresh();
      }
    } catch (error) {
      console.warn("The computer's software could not be loaded:", error);
    }
  }

  /** What the software is given to work with. */
  private get host(): Host {
    // What it is asked for anew each time it is asked: a getter of its own could not say "this" of
    // the stage.
    const active = () => this.active;
    const layout = () => this.layout;
    return {
      desk: this.desktop.root,
      browser: this.desktop.window,
      site: this.desktop.site,
      get active() {
        return active();
      },
      get layout() {
        return layout();
      },
      locator: () => this.locator(),
      moveBrowser: (x, y) => this.moveBrowser(x, y),
      toPage: () => this.reset(),
      showPage: (next) => this.showPage(next),
      shine: (level) => this.shine(level),
    };
  }

  /**
   * Which way the camera is turned, as it is to be drawn. It is carried round what it looks at as
   * far as the walls allow; and where the window is too narrow to see what a wide one does, it is
   * turned where it stands as well, by as much as makes up for that at the furthest it can be
   * carried.
   */
  private get facing(): Look {
    const { yaw, pitch } = this.look;
    const carried = yaw < 0 ? ORBIT.left : ORBIT.right;
    const share = carried / (carried + this.spare);
    return { yaw: yaw * share, pitch, pan: -yaw * (1 - share) };
  }

  /** Maps points of the viewport to desktop pixels, as the camera stood when this was called. */
  private locator() {
    const pose =
      this.pose ?? poseAt(this.layout, this.zoom.u, this.viewW, this.viewH, { look: this.facing });
    const inverse = invert(pose.toCanvas);
    return (clientX: number, clientY: number) => {
      const [x, y] = project(inverse, clientX, clientY);
      return { x, y };
    };
  }

  private moveBrowser(x: number, y: number) {
    this.windowAt = { x, y };
    this.plan();
    this.desktop.apply(this.layout);
    this.surface.reset();
    this.wake();
  }

  private shine(level: number) {
    this.shining = level;
    // What the screen throws into the room is what the computer is showing, as far as the display
    // is on to show it.
    this.glow = [this.paper[0] * level, this.paper[1] * level, this.paper[2] * level];
    this.room?.light(this.glow, thrown(tube(this.power, this.lit)));
    this.wake();
  }

  /**
   * Replaces the page with another of the site's pages, in place: on the monitor, if that is where
   * the page is.
   */
  private showPage(next: Document) {
    // The head says what the page is: its title, its links, its data. Scripts stay, and so do
    // styles that have not changed.
    const incoming = Array.from(next.head.children).filter(
      (node) =>
        node.tagName !== "SCRIPT" || (node as HTMLScriptElement).type === "application/ld+json",
    );
    const same = (a: Element, b: Element) =>
      a.tagName === b.tagName && a.tagName === "STYLE" && a.textContent === b.textContent;
    for (const node of Array.from(document.head.children)) {
      const script =
        node.tagName === "SCRIPT" && (node as HTMLScriptElement).type !== "application/ld+json";
      if (
        !node.hasAttribute("data-room") &&
        !script &&
        !incoming.some((other) => same(node, other))
      ) {
        node.remove();
      }
    }
    const kept = Array.from(document.head.children);
    for (const node of incoming) {
      if (!kept.some((other) => same(node, other))) {
        document.head.insertBefore(document.adoptNode(node), this.style);
      }
    }

    const fresh = Array.from(next.body.children)
      .filter(isContent)
      .map((node) => document.adoptNode(node));
    document.body.className = next.body.className;
    if (!document.body.className) {
      document.body.removeAttribute("class");
    }
    if (this.active) {
      for (const node of this.moved) {
        node.remove();
      }
      this.desktop.body.append(...fresh);
      this.moved = fresh;
      this.paper = this.desktop.describe();
      this.shine(this.shining);
    } else {
      for (const node of Array.from(document.body.children).filter(isContent)) {
        node.remove();
      }
      document.body.prepend(...fresh);
    }
    // A page comes with its way into the room hidden, as every page does until there is a room: and
    // there is.
    if (this.room) {
      offer();
    }
    this.software?.refresh();
  }

  /** Closes whatever the computer has open on top. False if there was nothing to close. */
  dismiss() {
    return this.software?.dismiss() ?? false;
  }

  /**
   * Works out the desktop for the current viewport, and from it where the camera can come to rest.
   */
  private plan() {
    this.dpr = devicePixelRatio;
    this.viewW = Math.round(innerWidth * this.dpr) / this.dpr;
    this.viewH = Math.round(innerHeight * this.dpr) / this.dpr;
    this.layout = solveLayout(this.viewW, this.viewH, this.dpr, this.ownScrollbar ? SCROLLBAR : 0);
    if (this.windowAt) {
      this.layout = placeWindow(this.layout, this.windowAt.x, this.windowAt.y, this.dpr);
    }
    const { screen, far } = this.layout;
    // The page; the screen filling the window; the whole monitor; and the room.
    this.zoom.setStops([0, screen, far, far + ROOM_SPAN]);
    if (!this.lit) {
      this.zoom.least = far;
    }
    this.spare = unseen(this.viewW / this.viewH);
    this.orbit.yaw = clamp(this.orbit.yaw, -ORBIT.left - this.spare, ORBIT.right + this.spare);
  }

  /** Sizes the canvas and the desktop for the current viewport. */
  measure() {
    this.plan();
    this.surface.resize(this.viewW, this.viewH, this.dpr);
    this.desktop.apply(this.layout);
    this.room?.resize(this.surface.canvas.width, this.surface.canvas.height, this.dpr);
    this.software?.refresh();
    this.sky?.resize();
    this.fit();
    this.wake();
  }

  /**
   * Moves the page onto the glass, behind a still of itself if it would otherwise be missed for a
   * moment, then lets the camera move.
   */
  enter() {
    if (this.active || this.bridging || !this.room) {
      return;
    }
    void this.prepareSoftware();
    // The stops are known before the page has moved: a second step out can arrive while the first
    // is still being bridged.
    this.plan();
    const root = document.documentElement;
    if (!("startViewTransition" in document) || !this.surface.late) {
      this.swap();
      return;
    }
    this.bridging = true;
    root.classList.add("rm-entering");
    const transition = document.startViewTransition(() => {
      this.hold = true;
      this.swap();
    });
    const frames = (count: number) =>
      new Promise<void>((resolve) => {
        let left = count;
        const next = () => (left-- > 0 ? requestAnimationFrame(next) : resolve());
        next();
      });
    // Counted in frames, not time, so a slow machine waits as long as it needs to.
    transition.ready
      .then(() => frames(4))
      .then(
        () => transition.skipTransition(),
        () => {
          // One that never became ready has nothing to be cut short.
        },
      );
    const done = () => {
      root.classList.remove("rm-entering");
      this.bridging = false;
      this.hold = false;
      this.running = false;
      this.wake();
    };
    transition.finished.then(done, done);
  }

  private swap() {
    if (this.active) {
      return;
    }
    const body = document.body;
    const nodes = Array.from(body.children).filter(isContent);
    if (!nodes.length) {
      return;
    }
    const x = scrollX;
    const y = scrollY;
    // The page is about to fill the view, so the computer has to be showing it.
    this.software?.present();
    this.paper = this.desktop.describe();
    this.shine(1);
    body.insertBefore(this.anchor, nodes[0]!);
    body.append(this.surface.root);
    this.active = true;
    this.measure();
    for (const node of nodes) {
      move(this.desktop.body, node, null);
    }
    this.moved = nodes;
    this.desktop.site.scrollLeft = x;
    this.desktop.site.scrollTop = y;
    // Keyboard scrolling follows the page into the canvas.
    if (document.activeElement === body) {
      this.desktop.site.focus({ preventScroll: true });
    }
    this.desktop.startClock();
  }

  /** Puts the page back exactly as it was and removes the canvas. */
  exit() {
    if (!this.active) {
      return;
    }
    const { scrollLeft, scrollTop } = this.desktop.site;
    if (document.activeElement === this.desktop.site) {
      this.desktop.site.blur();
    }
    for (const node of this.moved) {
      move(document.body, node, this.anchor);
    }
    this.moved = [];
    this.anchor.remove();
    this.surface.root.remove();
    if (this.visit) {
      if (this.visit.to === "handheld") {
        this.room?.hold(false);
        this.push(null);
      } else if (this.visit.to === "notebook") {
        this.shut();
      } else if (this.visit.to !== "telescope") {
        this.room?.regard(null);
      } else if (SKY_HERE) {
        this.room?.look(false);
      }
      this.visit = this.next = null;
      this.shown = false;
    }
    this.sharp.remove();
    this.surface.root.classList.remove("rm-inhand");
    this.sky?.rest();
    this.room?.rest();
    scrollTo({ left: scrollLeft, top: scrollTop, behavior: "instant" });
    this.desktop.stopClock();
    this.zoom = new Zoom(this.zoom.stops);
    // The display is on whenever the page is come out of: it is what the page is on.
    if (!this.lit) {
      this.lit = true;
      this.surface.root.classList.remove("rm-dark");
      this.desktop.root.inert = false;
      this.room?.display(true);
    }
    this.power = 1;
    this.look = { yaw: 0, pitch: 0 };
    this.orbit = { yaw: 0, pitch: 0 };
    this.dragging = false;
    this.active = false;
    this.running = false;
    this.hold = false;
    this.resting = 0;
    // The browser may have changed its pace since it was last asked: a battery runs down.
    this.time();
  }

  nudge(du: number, now: number, led = false) {
    this.zoom.nudge(du, now, led);
    this.inward();
    this.wake();
  }
  /** The fingers that were leading the camera have lifted. */
  drop() {
    this.zoom.drop();
    this.wake();
  }
  pull(du: number, now: number, stamp: number, led = false) {
    if (!this.zoom.pull(du, now, stamp, led)) {
      return;
    }
    this.inward();
    this.wake();
  }
  step(direction: 1 | -1) {
    this.zoom.step(direction);
    this.inward();
    this.wake();
  }
  reset() {
    this.zoom.reset();
    this.inward();
    this.wake();
  }

  /**
   * Zooming in past the screen leads to the page, so the page has to be there to
   * arrive at: the computer on, its browser open and in front of everything else.
   */
  private inward() {
    if (this.active && this.zoom.target < this.layout.screen - 1e-3) {
      this.software?.present();
    }
  }

  private wake() {
    if (!this.active) {
      return;
    }
    if (!this.running) {
      this.last = performance.now();
    }
    this.running = true;
    this.surface.request();
  }

  /**
   * Eases the camera towards where the pointer and any dragging ask it to face. True while it is
   * still turning.
   */
  private turn(dt: number): boolean {
    // Facing the screen squarely there is nothing to turn, and the view must be free to come to
    // rest.
    if (!this.roomInView) {
      return false;
    }
    const aim = {
      yaw: this.orbit.yaw - this.pointer.x * HOVER.yaw,
      pitch: this.orbit.pitch + this.pointer.y * HOVER.pitch,
    };
    const k = 1 - Math.exp(-dt * 6);
    this.look.yaw += (aim.yaw - this.look.yaw) * k;
    this.look.pitch += (aim.pitch - this.look.pitch) * k;
    return Math.abs(aim.yaw - this.look.yaw) > 2e-4 || Math.abs(aim.pitch - this.look.pitch) > 2e-4;
  }

  /**
   * Runs once per frame while the camera moves, and whenever the page repaints. Whatever goes wrong
   * in it, the visitor is not left looking at what went wrong: the page is put back as it was, and
   * is a page from then on.
   */
  private paint() {
    try {
      this.frame();
    } catch (error) {
      console.warn("The room could not be drawn, and has been put away:", error);
      broken = true;
      try {
        this.exit();
      } catch {
        /* Then it is as far back as it could be put. */
      }
    }
  }

  private frame() {
    if (!this.active) {
      return;
    }
    if (this.surface.lost) {
      this.exit();
      return;
    }
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    const visit = this.visit;
    // Over the handheld, how near it the camera is has a spring of its own.
    const nearing = flat(visit) && visit.leg !== "back" && this.near.tick(now, dt);
    const moving = !this.hold && !visit && this.zoom.tick(now, dt);
    const turning = !this.hold && !visit && this.turn(dt);
    this.last = now;
    // The monitor's tube, coming on or going out: which takes a moment, and changes the light in
    // the room as it does.
    const warming = this.power !== (this.lit ? 1 : 0);
    if (warming) {
      this.power = clamp(this.power + (this.lit ? dt / COMES_ON : -dt / GOES_OUT), 0, 1);
      this.shine(this.shining);
    }
    const picture = tube(this.power, this.lit);
    const settled = this.hold || (!moving && !turning && !warming && !this.zoom.gesturing);
    const u = this.zoom.u;
    // The room is heard as it comes into view, and is in full hearing by the time the screen fills
    // the window.
    if (!this.hold) {
      this.room?.attend(u / this.layout.screen);
    }
    if (u < this.layout.screen * 0.6) {
      this.software?.present();
    }
    // Where the camera is in the room: and where it is, if it has gone from there to look at
    // something.
    const stood = poseAt(this.layout, u, this.viewW, this.viewH, {
      look: this.facing,
      snap: settled ? this.dpr : undefined,
    });
    this.pose = stood;
    const pose = visit ? this.travel(visit, stood, dt) : stood;
    this.lay(this.visit ? pose : null);
    // The visitors' book: it opens as the camera comes down to it, and where a point of the window
    // is on it is worked out afresh, since the camera may have moved. It is shown as it is for as
    // long as anything of it moves.
    const reads = this.visit?.to === "notebook" ? this.visit : null;
    if (reads && this.book) {
      this.book.open(reads.leg !== "back" && reads.at > OPENS);
    }
    this.onBook =
      reads?.leg === "there"
        ? invert(
            seen(
              pose,
              this.viewW,
              this.viewH,
              NOTEBOOK.onDesk(0, 0, NOTEBOOK.thick),
              NOTEBOOK.right,
              NOTEBOOK.top,
            ),
          )
        : null;
    if (reads && this.book) {
      // And where the book is seen from, in its own terms: its paper is not all as high as it is
      // shut.
      const [px, py, pz] = pose.position;
      const [ax, ay, az] = NOTEBOOK.at;
      const [rx, , rz] = NOTEBOOK.right;
      const [tx, , tz] = NOTEBOOK.top;
      this.book.seen(
        [(px - ax) * rx + (pz - az) * rz, (px - ax) * tx + (pz - az) * tz, py - ay],
        this.reads(),
      );
      // Nearer than over the whole of it, the camera is over one page or the other, and goes across
      // when the other is wanted.
      const aim = this.book.side;
      if (this.sided !== aim) {
        this.sided += (aim - this.sided) * (1 - Math.exp(-dt / 0.13));
        if (Math.abs(aim - this.sided) < 0.002) {
          this.sided = aim;
        }
      }
    }
    const leafing = !!this.book?.tick(dt);
    if (this.book && (leafing || reads)) {
      this.room!.book(this.book.posed);
    }

    // At rest in the room, with nothing in it moving but its rain and its lamps and the signs on
    // things, every other frame is drawn. Nothing there moves fast enough for that to be seen, and
    // the machine has half the work: which, for as long as someone leaves the room open, is most of
    // the work there is.
    const poring =
      this.visit?.to === "notebook" &&
      this.visit.leg === "there" &&
      !nearing &&
      !this.near.gesturing &&
      !leafing &&
      this.sided === (this.book?.side ?? this.sided);
    const leisurely =
      settled && !this.hold && (!this.visit || poring) && this.roomInView && !this.room!.lively;
    if (leisurely && (this.sparing = !this.sparing)) {
      this.surface.request();
      return;
    }

    // On the page itself the picture covers everything, so the room is not drawn. Through the
    // telescope there is no room to draw either, and the sky is drawn in its place.
    const exact = settled && u === 0;
    const sky = this.shown ? this.sky : null;
    this.surface.show(
      {
        layout: this.layout,
        pose,
        viewW: this.viewW,
        viewH: this.viewH,
        dpr: this.dpr,
        fx: crtStrength(this.layout, u),
        exact,
        settled,
        zoomingIn: this.zoom.zoomingIn,
        glow: this.glow,
        away: !!sky,
        tube: picture,
      },
      () => {
        if (sky) {
          sky.render(now);
        } else if (!exact) {
          this.room!.render(pose, now / 1000, leisurely);
        }
      },
    );

    const home = settled && !this.hold && u === 0;
    this.resting = home ? this.resting + 1 : 0;
    // The room has rain and flicker, so it keeps drawing while it is in view. So it does while its
    // music plays, wherever the speakers can be seen from.
    const around = pose.room > 0;
    const alive = around || (this.room!.lively && u > this.layout.screen + 1e-3);
    this.surface.root.classList.toggle("rm-room", around);
    this.surface.root.classList.toggle("rm-distant", this.distant);
    this.surface.root.classList.toggle("rm-away", !!this.visit);
    this.surface.root.classList.toggle(
      "rm-near",
      !!this.visit && this.visit.to !== "telescope" && this.visit.leg !== "back",
    );
    // Over the handheld with nothing moving, there is nothing to draw until a key is pressed: the
    // room is still, seen from there, and a game that waits for its player should cost nothing
    // while it waits. Over the visitors' book the room goes on being drawn, since its lamps are
    // what the book is read by, and they are never quite steady: but at its leisure, while nothing
    // of the book moves.
    const waiting =
      this.visit?.to === "handheld" &&
      this.visit.leg === "there" &&
      !nearing &&
      !this.near.gesturing &&
      !this.room!.lively;
    // Let the 1:1 frame reach the screen before the real page replaces it.
    if (
      !waiting &&
      (!settled || this.hold || alive || this.visit || leafing || (home && this.resting < 3))
    ) {
      this.surface.request();
      return;
    }
    this.running = false;
    if (home) {
      this.exit();
    }
  }
}

let stage: Stage | null = null;
let broken = false;

const device = navigator as { hardwareConcurrency?: number; deviceMemory?: number };
/**
 * How much of a room a machine is asked for. The room is large. One with cores and memory to spare
 * is asked for all of it; one with fewer than four cores, or less than four gigabytes, for the same
 * room drawn less finely (see `createRoom`); and one with a single core, or under two gigabytes,
 * for none: there the page is a page and nothing more. A browser that will not say what it has is
 * taken to have enough.
 */
const means: "full" | "light" | "none" = (() => {
  const cores = device.hardwareConcurrency ?? 8;
  const memory = device.deviceMemory ?? 8;
  return cores < 2 || memory < 2 ? "none" : cores < 4 || memory < 4 ? "light" : "full";
})();
/**
 * How long after a key has asked for a room that was not there yet the room can still arrive and be
 * its answer, in milliseconds.
 */
const OWED = 1500;

let sending: Sent | null = null;
/**
 * Sends for everything the room is made of that has not been asked for yet: the rest of its code,
 * which the gate names, and its pictures. The code is fetched and made ready but not run. Returns
 * the pictures, on their way.
 */
function send(): Sent {
  if (sending) {
    return sending;
  }
  const gate = document.querySelector<HTMLScriptElement>("script[data-room]");
  for (const href of (gate?.dataset.ahead ?? "").split(" ").filter(Boolean)) {
    const link = document.createElement("link");
    link.rel = "modulepreload";
    link.href = href;
    // Marked as the room's, so that it stays when one page is swapped for another.
    link.dataset.room = "ahead";
    document.head.append(link);
  }
  return (sending = Object.fromEntries(
    Object.values(PICTURES).map((url) => [url, fetch(url).catch(() => null)]),
  ));
}

/**
 * The stage, made on first use, with its room on the way. Null where there is no room to be had:
 * there the page is left to the browser.
 */
function ready(): Stage | null {
  if (broken || means === "none") {
    return null;
  }
  if (stage && !stage.usable) {
    stage.exit();
    stage = null;
  }
  if (!stage) {
    try {
      stage = new Stage();
    } catch {
      broken = true;
      return null;
    }
  }
  void stage.prepareRoom();
  return stage.without ? null : stage;
}

/** A zoom-out is only taken over from a page that is not magnified. */
function canEnter(pinch: boolean): boolean {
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

/** How far a pixel of scrolling moves the camera, when it is the camera that scrolling moves. */
const PULL = 0.001;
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
  if (stage?.active) {
    return stage.spent(event.target, down);
  }
  return down && finished(event.target);
}

/**
 * Whether the page has been scrolled as far down as it goes, with nothing under `target` that could
 * be scrolled further instead.
 */
function finished(target: EventTarget | null): boolean {
  if ((visualViewport?.scale ?? 1) > 1.01) {
    return false;
  }
  // Anything smaller under the pointer that scrolls comes first, as it would without the room.
  const root = document.documentElement;
  for (
    let node = target instanceof Element ? target : null;
    node && node !== document.body && node !== root;
    node = node.parentElement
  ) {
    if (scrolls(node, true)) {
      return false;
    }
  }
  return ended(root);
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
function scroll(event: WheelEvent, now: number) {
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
    current.ask();
    return;
  }
  if (du > 0) {
    current.enter();
  }
  current.pull(du, now, event.timeStamp);
}

let ctrlDown = false;
let lastWheel = -Infinity;
let capturing = false;
/**
 * When the wheel was last turned for something the camera had gone to look at, and how far it has
 * been turned since to draw back from that.
 */
let absorbed = -Infinity;
let drawnBack = 0;
/**
 * Whether what is drawing the camera back from the handheld began from over the whole of it: only
 * that puts it down.
 */
let parting = false;
/**
 * How far the wheel has to be turned, or two fingers drawn together, to step back from a poster: in
 * the measure the camera's zoom is kept in.
 */
const WITHDRAW = 0.03;
/**
 * A swipe across the visitors' book: how far it has gone, when it was last heard from, and whether
 * it has turned its leaf.
 */
const swiped = { far: 0, at: -Infinity, done: false };

window.addEventListener(
  "wheel",
  (event) => {
    const modifier = event.ctrlKey || (isMac && event.metaKey);
    const now = performance.now();
    // At the telescope the wheel is the telescope's: it magnifies what is seen through it. In front
    // of a poster, turned the way that draws back, it steps back from the poster, and the other way
    // it does nothing.
    const away = stage?.away;
    if (away) {
      if (event.cancelable) {
        event.preventDefault();
      }
      if (now - absorbed > GESTURE) {
        drawnBack = 0;
      }
      absorbed = now;
      if (away === "telescope") {
        stage!.magnify(clamp(-turned(event) * (modifier ? 0.01 : 0.0022), -0.35, 0.35));
      } else if (stage!.over) {
        // Over the handheld it goes nearer its screen and back, as it does to the page and back
        // from over the monitor: and drawn back from over the whole of the handheld, by a turn that
        // began there, it puts it down. Over the visitors' book it does the same, to a page of it
        // and back. A swipe across the visitors' book turns a leaf of it, one to a swipe: the way
        // the fingers go is the way the leaf does.
        if (
          away === "notebook" &&
          !modifier &&
          Math.abs(event.deltaX) > Math.abs(event.deltaY) * 1.4
        ) {
          if (now - swiped.at > 220) {
            swiped.far = 0;
            swiped.done = false;
          }
          swiped.at = now;
          swiped.far += event.deltaX;
          if (!swiped.done && Math.abs(swiped.far) > 46) {
            swiped.done = true;
            stage!.leafed(swiped.far > 0 ? 1 : -1);
          }
          return;
        }
        if (!drawnBack && !stage!.set) {
          parting = stage!.parted;
        }
        const du = clamp(modifier ? turned(event) / 100 : turned(event) * PULL * 2, -0.35, 0.35);
        if (
          !stage!.draw(du, now, modifier, false, event.timeStamp) &&
          parting &&
          (drawnBack = Math.max(1e-9, drawnBack + du)) > WITHDRAW
        ) {
          stage!.leave();
        }
      } else if (
        (drawnBack = Math.max(
          0,
          drawnBack + (modifier ? turned(event) / 100 : turned(event) * PULL),
        )) > WITHDRAW
      ) {
        stage!.leave();
      }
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
    const pinch = isPinch(event, ctrlDown);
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
      current.ask();
      return;
    }
    // Chrome reports a pinch as deltaY = -100 * ln(scale), so this tracks the fingers one to one.
    const du = clamp(turned(event) / 100, -0.35, 0.35);
    if (!current.active) {
      if (du <= 0) {
        return;
      }
      current.enter();
    }
    current.nudge(du, now);
  },
  { passive: false, capture: true },
);

/**
 * Safari on a desktop says nothing of a pinch on its trackpad with the wheel. It has events of its
 * own for two fingers, which say how much larger or smaller they would have made the page since
 * they were put down; and that is followed as a pinch is anywhere else. `squeezed` is what was last
 * said, while such a pinch is the camera's.
 */
let squeezed = 0;
function squeeze(event: Event, begun: boolean) {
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
      drawnBack = 0;
      parting = stage!.parted;
    }
    if (away === "telescope") {
      stage!.magnify(-du);
    }
    // Fingers that have only been put down have moved nothing yet, and are not yet a hold on the
    // camera: or they could not go on to put the handheld down, which is for a camera that nothing
    // has hold of.
    else if (stage!.over) {
      if (
        du &&
        !stage!.draw(du, now, true, true) &&
        parting &&
        (drawnBack = Math.max(0, drawnBack + du)) > WITHDRAW
      ) {
        stage!.leave();
      }
    } else if ((drawnBack = Math.max(0, drawnBack + du)) > WITHDRAW) {
      stage!.leave();
    }
    return;
  }
  const current = ready();
  if (!current) {
    return;
  }
  if (!current.built) {
    current.ask();
    return;
  }
  if (!current.active) {
    if (du <= 0) {
      return;
    }
    current.enter();
  }
  current.nudge(du, now, true);
}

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

window.addEventListener(
  "touchstart",
  (event) => {
    // At the telescope, fingers are the telescope's. In front of a poster two of them can be drawn
    // together, to step back from it.
    if (stage?.away) {
      touching = null;
      spread = event.touches.length === 2 ? apart(event.touches) : 0;
      drawnBack = 0;
      parting = stage.parted;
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
  },
  { passive: true, capture: true },
);

window.addEventListener(
  "touchmove",
  (event) => {
    if (stage?.away) {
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
          parting &&
          (drawnBack = Math.max(0, drawnBack + du)) > WITHDRAW * 4
        ) {
          spread = 0;
          stage.leave();
        }
      }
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
        if (!(active ? stage!.fingered(touching.target) : finished(touching.target))) {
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
        if (!upright || !(active ? stage!.spent(touching.target, down) : down)) {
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
        current.ask();
        return;
      }
      const du = clamp(Math.log(was / now2), -0.35, 0.35);
      if (!current.active) {
        if (du <= 0) {
          return;
        }
        current.enter();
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
        current.ask();
        return;
      }
      if (!current.active) {
        if (dy <= 0) {
          return;
        }
        current.enter();
      }
      // The first stop is reached in about a third of a screen's height, however far out it is.
      current.pull(dy * Math.max(PULL, current.reach / 320), now, event.timeStamp, true);
    }
  },
  { passive: false, capture: true },
);

/** A finger has lifted, or been taken from the page by the browser. */
const lifted = (event: Event): void => {
  const left = (event as TouchEvent).touches.length;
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
window.addEventListener(
  "gestureend",
  () => {
    if (!squeezed || touching) {
      return;
    }
    squeezed = 0;
    stage?.drop();
    stage?.undraw();
  },
  { capture: true },
);

window.addEventListener(
  "keydown",
  (event) => {
    if (event.key === "Control") {
      ctrlDown = true;
    }
    const active = !!stage?.active;
    // With the handheld in hand, the keyboard is its game's: all of it but the keys that move the
    // camera, which go nearer its screen and back, and put it down. Escape is the game's too, which
    // has a use for it. With the visitors' book open, the keys that move the camera go nearer a
    // page of it and back, and shut it; Escape shuts it; and the rest are the book's, which turns
    // its leaves with some and changes what is in the hand with others.
    if (stage?.away === "notebook") {
      const chord = (isMac ? event.metaKey : event.ctrlKey) && !event.altKey;
      const out = event.key === "-" || event.key === "_" || event.code === "NumpadSubtract";
      const back = event.key === "=" || event.key === "+" || event.code === "NumpadAdd";
      const home = event.key === "0" || event.code === "Numpad0";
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
      return;
    }
    if (stage?.away === "handheld") {
      if ((isMac ? event.metaKey : event.ctrlKey) && !event.altKey) {
        const out = event.key === "-" || event.key === "_" || event.code === "NumpadSubtract";
        const back = event.key === "=" || event.key === "+" || event.code === "NumpadAdd";
        const home = event.key === "0" || event.code === "Numpad0";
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
      return;
    }
    if (event.key === "Escape") {
      // Escape takes the eye from the telescope, if it is at it, and steps back from a poster.
      // Otherwise it first closes whatever the computer has open on top, and with nothing open,
      // goes back to the page.
      if (active) {
        event.preventDefault();
        if (stage!.away) {
          stage!.leave();
        } else if (!stage!.dismiss()) {
          stage!.reset();
        }
      }
      return;
    }
    if (!(isMac ? event.metaKey : event.ctrlKey) || event.altKey) {
      return;
    }
    const out = event.key === "-" || event.key === "_" || event.code === "NumpadSubtract";
    const back = event.key === "=" || event.key === "+" || event.code === "NumpadAdd";
    const home = event.key === "0" || event.code === "Numpad0";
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
        current.ask(1);
        return;
      }
      current.enter();
      current.step(1);
    } else if (active && (back || home)) {
      event.preventDefault();
      if (back) {
        stage!.step(-1);
      } else {
        stage!.reset();
      }
    }
  },
  true,
);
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

/**
 * Shows what a page has at its foot to ask for the room with: a button, which every page comes with
 * hidden, since there may be no room to ask for. It is shown once the room is built, and so is
 * never there to be pressed in vain.
 */
function offer() {
  document.querySelectorAll<HTMLElement>("[data-room-out]").forEach((asking) => {
    asking.hidden = false;
  });
}
// Pressed, it does what scrolling on down from the end of the page does, by a stop: the camera
// draws back from the page. And pressed again on the monitor, where the page still has it, by
// another.
document.addEventListener("click", (event) => {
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
    current.ask(1);
    return;
  }
  current.enter();
  current.step(1);
});

window.addEventListener("resize", () => {
  if (stage?.active) {
    stage.measure();
  }
});
// A printed or cached page must be the real one, not an empty canvas.
window.addEventListener("beforeprint", () => stage?.exit());
window.addEventListener("pagehide", () => stage?.exit());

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
