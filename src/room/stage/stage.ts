/**
 * The stage: the page moved onto the monitor's glass, the camera that draws back from it into the
 * room, and everything in the room the camera can be sent to. What all of this is for is said in
 * `../stage.ts`, which is where it is begun from.
 */
import { track } from "@vercel/analytics";
import {
  sceneClosed,
  sceneRequested,
  sceneShown,
  usedSceneControl,
  type EntryMethod,
} from "../analytics.ts";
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
} from "../camera.ts";
import css from "../desktop.css" with { type: "text" };
import { Desktop } from "../desktop.ts";
import type { Book, Over, View } from "../book/host.ts";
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
} from "../flight.ts";
import { drawnInSoftware } from "../guard.ts";
import type { Button, Handheld } from "../handheld/host.ts";
import { SCROLLBAR, crtStrength, placeWindow, solveLayout, type DeskLayout } from "../layout.ts";
import type { Host, Software } from "../os/host.ts";
import { HANDHELD, NOTEBOOK, POSTERS } from "../scene/plan.ts";
import type { Pressed, Room } from "../scene/scene.ts";
import type { Sky } from "../sky/host.ts";
import { Painted, Tilted, paintable, tilt, type Surface } from "../surface.ts";
import { COMES_ON, GOES_OUT, thrown, tube } from "../tube.ts";
import { Zoom } from "../zoom.ts";
import { clamp } from "./number.ts";
import { unhindered, unhurried } from "./pace.ts";
import {
  ended,
  isContent,
  move,
  offer,
  overlayScrollbars,
  scrolls,
  useRoomViewport,
} from "./page.ts";
import { isMac, means } from "./platform.ts";
import { send } from "./send.ts";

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
 * How far along the camera's approach to request opening the book. The book then holds its cover
 * on display before swinging it open.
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
 * How long after a key has asked for a room that was not there yet the room can still arrive and be
 * its answer, in milliseconds.
 */
const OWED = 1500;

export class Stage {
  active = false;
  private readonly desktop: Desktop;
  /** The glass the page is shown on, and the room round it. */
  private readonly surface: Surface;
  private zoom = new Zoom([0, 1]);
  private layout!: DeskLayout;
  private moved: Element[] = [];
  private readonly anchor = document.createComment("room");
  private restoreViewport?: () => void;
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
  private owed: { stops: number; by: number; method: EntryMethod } | null = null;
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

  /** Says that the room could not be drawn, and has been put away for good. */
  private readonly failed: () => void;

  constructor(failed: () => void) {
    this.failed = failed;
    this.style.textContent = css;
    // Marked as the room's, so that it stays when one page is swapped for another.
    this.style.dataset.room = "style";
    document.head.append(this.style);
    this.desktop = new Desktop(this.ownScrollbar);
    const draw = () => this.paint();
    this.surface = paintable() ? new Painted(this.desktop, draw) : new Tilted(this.desktop, draw);
    this.desktop.onMaximise(() => this.reset());
    this.watchSize();
    this.listen();
  }

  /**
   * Has the canvas measured again whenever it comes to cover a different number of the screen's own
   * pixels.
   */
  private watchSize() {
    const { canvas } = this.surface;
    const sized = new ResizeObserver(([entry]) => {
      // Not every browser's entries have this: see below.
      const size = (entry as Partial<ResizeObserverEntry> | undefined)
        ?.devicePixelContentBoxSize?.[0];
      if (
        this.active &&
        size &&
        (size.inlineSize !== canvas.width || size.blockSize !== canvas.height)
      ) {
        this.measure(true);
      }
    });
    // Not every browser will say how many of the screen's own pixels a thing covers. One that will
    // not is left to say when its window changes.
    try {
      sized.observe(canvas, { box: "device-pixel-content-box" });
    } catch {
      /* The window's resizing is listened for as well. */
    }
  }

  /** Listens to what a pointer does on the glass, and on the room round it. */
  private listen() {
    const { root } = this.surface;
    root.addEventListener("pointerdown", (event) => this.pointerDown(event));
    root.addEventListener("pointerup", (event) => this.pointerUp(event));
    root.addEventListener("pointercancel", () => {
      this.release();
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
    root.addEventListener("pointermove", (event) => this.pointerMoved(event));
    // From across the room the page is too small to use, and nothing on it answers a click. A press
    // on the monitor has walked up to it by now; a click made some other way, with a key, does so
    // here. Nor does anything on it answer one while the camera is away from the room, looking at
    // something else.
    root.addEventListener("click", (event) => this.clicked(event), true);
    // Nor is anything on it picked up and carried off, when it is the room that is being turned.
    root.addEventListener("dragstart", (event) => {
      if (this.distant || this.dragging) {
        event.preventDefault();
      }
    });
  }

  /** Lets go of what a pointer had hold of: the room it was turning, and whatever it had pressed. */
  private release() {
    this.dragging = false;
    this.pressed = null;
    this.surface.root.classList.remove("rm-dragging");
  }

  /** A pointer has gone down on the glass, or on the room. */
  private pointerDown(event: PointerEvent) {
    const { root } = this.surface;
    // On the way to the telescope or back from it, a press is impatience, and is indulged. In
    // front of a poster, or on the way to one or back from it, it is the first half of a click,
    // and the click says what is wanted.
    if (this.visit) {
      if (this.visit.to === "notebook") {
        this.pressBook(event, this.visit);
        return;
      }
      if (this.visit.to === "telescope") {
        this.hurry();
      } else if (!event.isPrimary) {
        this.release();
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
      this.release();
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
  }

  /** A pointer has gone down while the camera is at the visitors' book, or on its way to it. */
  private pressBook(event: PointerEvent, visit: Visit) {
    // Over the visitors' book a press is the pencil coming down, or a hand taking hold of a
    // leaf: and a second finger is the beginning of a pinch, which writes nothing.
    if (!event.isPrimary) {
      this.book?.cancel();
      this.scribing = false;
      this.release();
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
    if (visit.leg !== "there" || !this.book || !this.onBook) {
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
    this.surface.root.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  /** A pointer has come up. */
  private pointerUp(event: PointerEvent) {
    const pressed = this.pressed;
    const thumbed = this.thumb;
    if (!event.isPrimary || !pressed) {
      return;
    }
    const dragged = this.dragging;
    this.release();
    this.lifted = performance.now();
    this.push(null);
    // Over the visitors' book the pencil is lifted, or the leaf let go: and a click that was on
    // none of the book was on the desk, and shuts it. On the way down to it, a click goes back.
    if (this.visit?.to === "notebook") {
      this.liftFromBook(event, pressed);
      return;
    }
    // A press that did not turn into a drag is a click on whatever is under it: something in the
    // room; or, from across the room, the monitor, which is walked up to.
    if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) >= STEADY) {
      if (dragged) {
        usedSceneControl("look_around");
      }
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
  }

  /** A pointer that went down at `pressed` has come up, with the camera at the visitors' book. */
  private liftFromBook(event: PointerEvent, pressed: { x: number; y: number }) {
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
  }

  /** A pointer has moved. */
  private pointerMoved(event: PointerEvent) {
    const { root } = this.surface;
    if (event.isPrimary && this.visit?.to === "notebook") {
      this.moveOverBook(event, this.visit);
      return;
    }
    if (event.isPrimary && this.visit?.to === "handheld" && this.visit.leg === "there") {
      this.moveOverHandheld(event);
      return;
    }
    // While the camera is away the room is not turned, and nothing in it is offered: until it is
    // on its way back from a poster, when whatever comes into view can be pressed again.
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
  }

  /** A pointer has moved while the camera is at the visitors' book, or on its way to it. */
  private moveOverBook(event: PointerEvent, visit: Visit) {
    if (visit.leg !== "there" || !this.book || !this.onBook) {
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
  }

  /** A pointer has moved while the handheld is in hand. */
  private moveOverHandheld(event: PointerEvent) {
    const { root } = this.surface;
    // Over the handheld the pointer says what it is on: a button or the screen, which do
    // something, or the rest of it, which does not.
    const on = this.room?.pressable(event.clientX / this.viewW, event.clientY / this.viewH) ?? null;
    root.classList.toggle(
      "rm-pressable",
      !!on && on !== "handheld" && !(on === "screen" && this.near.target < 0.5),
    );
    root.classList.toggle("rm-inhand", on === "handheld" || on === "screen");
  }

  /** Something has been clicked, by a pointer or by a key. */
  private clicked(event: MouseEvent) {
    if (this.surface.bare(event.target) || !(this.distant || this.visit)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (!this.visit && performance.now() - this.lifted > 500) {
      this.step(-1);
    }
  }

  get usable(): boolean {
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
      const { createBook } = await import("../book/book.ts");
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
  leafed(way: 1 | -1): void {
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
      const { createHandheld } = await import("../handheld/handheld.ts");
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
  closer(direction: 1 | -1): void {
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
  undraw(): void {
    this.near.drop();
    this.wake();
  }
  /**
   * Whether the camera is over the whole of the handheld, and at rest there: from where drawing
   * back puts it down.
   */
  get parted(): boolean {
    return (
      flat(this.visit) &&
      this.visit.leg === "there" &&
      this.near.target > 1 - 1e-3 &&
      !this.near.gesturing
    );
  }
  /** Whether it is on its way between the handheld's screen and the whole of it. */
  get set(): boolean {
    return this.near.gesturing;
  }

  /** Sends for what the telescope shows, once: the code that draws the sky, and the sky. */
  private prepareSky() {
    return (this.skyWanted ??= (async () => {
      const { createSky } = await import("../sky/sky.ts");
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
    track("scene_switch", { object: "monitor", on });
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
   * and the book opens after a pause. On its way back from it, it turns round; on its way back from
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
  leave(): void {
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
        track("scene_object_viewed", { object: "telescope" });
      }
      shot = flight(home, clamp(visit.at, 0, FLIGHT_SECONDS));
    } else {
      const pace = visit.leg === "out" ? 1 : visit.leg === "back" ? -HOMEWARD : 0;
      visit.pace += (pace - visit.pace) * (1 - Math.exp(-dt / TURNING));
      visit.at = clamp(visit.at + (visit.pace * dt) / visit.takes, 0, 1);
      if (visit.leg === "out" && visit.at >= 1) {
        visit.leg = "there";
        visit.pace = 0;
        // The whiteboard uses the last poster's camera stop.
        const object = visit.to === POSTERS.length - 1 ? "whiteboard" : visit.to;
        track(
          "scene_object_viewed",
          typeof object === "number" ? { object: "poster", poster: object + 1 } : { object },
        );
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
  magnify(by: number): void {
    if (this.shown && this.visit?.leg === "there") {
      this.sky?.magnify(by);
    }
  }

  /**
   * True once the room is built. Until then there is nothing to zoom out to, and the page stays a
   * page.
   */
  get built(): boolean {
    return !!this.room;
  }

  /** True if there will be no room here: it could not be built. */
  get without(): boolean {
    return this.gone;
  }

  /**
   * Takes note that the room has been asked for before it was there, which hurries it. `stops` is
   * how many stops out a key asked to go: gestures are taken up where they have got to when the
   * room arrives, but a key is pressed and done with, and has to be remembered.
   */
  ask(method: EntryMethod | null, stops = 0): void {
    this.awaited = true;
    if (!method) {
      return;
    }
    sceneRequested(method);
    if (!stops) {
      return;
    }
    const now = performance.now();
    this.owed = {
      stops: (this.owed && now < this.owed.by ? this.owed.stops : 0) + stops,
      by: now + OWED,
      method,
    };
  }

  /** True once the camera has pulled back past the monitor. */
  get roomInView(): boolean {
    return this.active && this.zoom.u > this.layout.far + 1e-3;
  }

  /** True when it has pulled back so far that the page is too small to read. */
  get distant(): boolean {
    return this.roomInView && this.zoom.u > this.layout.far + ROOM_SPAN * 0.5;
  }

  /** True when the camera is on the page or bound for it, and has no further in to be sent. */
  get home(): boolean {
    return this.zoom.home;
  }

  /**
   * How far out the first stop is, where the screen fills the view. On a narrow screen that is a
   * long way.
   */
  get reach(): number {
    return this.layout.screen;
  }

  /** Whether `target` is part of the page, as it is shown on the computer. */
  holds(target: EventTarget | null): boolean {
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
  async prepareRoom(): Promise<void> {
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
      const { createRoom } = await import("../scene/scene.ts");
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
    this.enter(owed.method);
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
      const { createShell } = await import("../os/shell.ts");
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
    this.restoreViewport?.();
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
      this.restoreViewport = useRoomViewport();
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
  dismiss(): boolean {
    return this.software?.dismiss() ?? false;
  }

  /** Read the viewport on whole display pixels. Both resize events can report the same change. */
  private readViewport(): boolean {
    const dpr = devicePixelRatio;
    const viewport = window.visualViewport;
    // Retracting toolbars can expose more than innerHeight on iOS. Keep the room anchored at the
    // layout origin for pointer events; let the browser handle native pinch magnification.
    const bottom = viewport?.scale === 1 ? viewport.offsetTop + viewport.height : 0;
    const width = Math.round(innerWidth * dpr) / dpr;
    const height = Math.round(Math.max(innerHeight, bottom) * dpr) / dpr;
    const changed = width !== this.viewW || height !== this.viewH || dpr !== this.dpr;
    this.dpr = dpr;
    this.viewW = width;
    this.viewH = height;
    return changed;
  }

  /** Works out the desktop for the current viewport, and from it where the camera can come to rest. */
  private plan() {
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
  measure(force = false): void {
    if (!this.readViewport() && !force) {
      return;
    }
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
  enter(method: EntryMethod): void {
    if (this.active || this.bridging || !this.room) {
      return;
    }
    sceneRequested(method);
    void this.prepareSoftware();
    // The stops are known before the page has moved: a second step out can arrive while the first
    // is still being bridged.
    this.readViewport();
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
    this.restoreViewport = useRoomViewport();
    this.measure(true);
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
  exit(reason: "return" | "pagehide" | "print" | "unavailable" = "return"): void {
    sceneClosed(reason);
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
    this.restoreViewport?.();
    this.restoreViewport = undefined;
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

  nudge(du: number, now: number, led = false): void {
    this.zoom.nudge(du, now, led);
    this.inward();
    this.wake();
  }
  /** The fingers that were leading the camera have lifted. */
  drop(): void {
    this.zoom.drop();
    this.wake();
  }
  pull(du: number, now: number, stamp: number, led = false): void {
    if (!this.zoom.pull(du, now, stamp, led)) {
      return;
    }
    this.inward();
    this.wake();
  }
  step(direction: 1 | -1): void {
    this.zoom.step(direction);
    this.inward();
    this.wake();
  }
  reset(): void {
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
      this.failed();
      try {
        this.exit("unavailable");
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
      this.exit("unavailable");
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
    const warming = this.warm(dt);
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
    const leafing = this.tend(pose, dt);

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
    if (leisurely) {
      this.sparing = !this.sparing;
      if (this.sparing) {
        this.surface.request();
        return;
      }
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

    if (!this.hold && u >= this.layout.screen * 0.5) {
      sceneShown(this.roomInView);
    }
    const home = settled && !this.hold && u === 0;
    this.resting = home ? this.resting + 1 : 0;
    // The room has rain and flicker, so it keeps drawing while it is in view. So it does while its
    // music plays, wherever the speakers can be seen from.
    const around = pose.room > 0;
    const alive = around || (this.room!.lively && u > this.layout.screen + 1e-3);
    this.mark(around);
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

  /**
   * Brings the monitor's tube on, or lets it go out: which takes a moment, and changes the light in
   * the room as it does. True while it is on its way.
   */
  private warm(dt: number): boolean {
    const warming = this.power !== (this.lit ? 1 : 0);
    if (warming) {
      this.power = clamp(this.power + (this.lit ? dt / COMES_ON : -dt / GOES_OUT), 0, 1);
      this.shine(this.shining);
    }
    return warming;
  }

  /**
   * Keeps the visitors' book as the camera, at `pose`, finds it: it opens as the camera comes down
   * to it, and where a point of the window is on it is worked out afresh, since the camera may have
   * moved. It is shown as it is for as long as anything of it moves. True while a leaf of it is on
   * its way over.
   */
  private tend(pose: Pose, dt: number): boolean {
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
    return leafing;
  }

  /**
   * Marks the glass with where the camera is: in the room, across it, away at something in it, and
   * near that. The pointer is styled by these, and so is what the page may do.
   */
  private mark(around: boolean) {
    const classes = this.surface.root.classList;
    classes.toggle("rm-room", around);
    classes.toggle("rm-distant", this.distant);
    classes.toggle("rm-away", !!this.visit);
    classes.toggle(
      "rm-near",
      !!this.visit && this.visit.to !== "telescope" && this.visit.leg !== "back",
    );
  }
}
