/**
 * The visitors' book on the desk, as something that is read and written in:
 * its cover opening, its leaves being turned by their corners, a pencil and
 * an eraser coming to hand, and what is written going onto its pages and
 * away to be kept (see `ink.ts` and `shelf.ts`).
 *
 * How it looks is the room's business (`../scene/notebook.ts`). This says
 * how it is at every moment, and what a pointer over it is doing. Few who
 * come to the site will open it, so it is fetched when someone goes to.
 */
import { usedSceneControl } from "../analytics.ts";
import type { Held, Posed } from "../scene/notebook.ts";
import { NOTEBOOK } from "../scene/plan.ts";
import type { Book, BookHost, Over, Place, View } from "./host.ts";
import { createInk } from "./ink.ts";
import { edgeAt, overAt, overFor, turnFor } from "./leaf.ts";
import { createShelf } from "./shelf.ts";
import { PAGES, SHEET } from "./strokes.ts";

const { wide: W, long: L, leaves: LEAVES, thick: THICK } = NOTEBOOK;
/**
 * How much of a page's outer corners turns it: a corner is cut off by a line that leaves this much
 * of each edge, in metres.
 */
const CORNER = 0.024;
/**
 * How far over the leaf that is uppermost on either side lies when nothing holds it down: a book
 * that has been opened does not lie quite flat. And how far it comes when a pointer is on the
 * corner of it, to show that it can be turned.
 */
const RESTS = 0.0045;
const PEEKS = 0.032;
/**
 * How high above the paper a pencil is held when it is not writing, in metres; and how each thing
 * leans in the hand, across and down the page.
 */
const HOVERS = 0.007;
const LEAN = { pencil: [0.46, 0.36], eraser: [0.34, 0.3] } as const;
/**
 * How stiffly a leaf and the cover go to where they are going, and how much they are slowed on the
 * way.
 */
const SPRING = { leaf: [46, 10.5], cover: [30, 10] } as const;
/** How long the closed cover stays on display after an opening request, in milliseconds. */
const COVER_PAUSE_MS = 2000;
/**
 * How much further over a leaf has to be than the one under it, at the least, while both are in the
 * air: so that neither is ever in the other.
 */
const APART = 0.035;
/**
 * How long a pencil stays in the hand with no pointer on a page, in seconds: after a mouse has left
 * it, and after a finger has lifted.
 */
const KEEPS = { mouse: 1.5, finger: 3 };
/**
 * How long the point of a pencil takes to catch up with the pointer that leads it, in seconds:
 * which smooths a hand's small tremors out of a line.
 */
const TRAILS = { mouse: 0.022, pen: 0.008 };
/**
 * How far the top of a pencil is left behind by its point, as the point goes: by so much of a lean
 * for every metre a second it is going, and by no more than so much however fast. It is little, and
 * is what a hand does.
 */
const SWAYS = { by: 0.5, most: 0.13 };

type Tool = "pencil" | "eraser";
interface Leaf {
  turn: number;
  speed: number;
  lead: number;
  to: 0 | 1;
  held: boolean;
}
/**
 * A pencil or an eraser: how far it has come to hand, from 0 to 1; where it is over the page, how
 * high the paper is there, how far above that it is held, and how it leans. And where it was a
 * moment ago, and how fast it is going, across the page and up it, in metres a second.
 */
interface Hand {
  taken: number;
  at: Place;
  on: number;
  lift: number;
  lean: [number, number];
  was: Place;
  going: [number, number];
}
/**
 * What a point of the open book is: and, of a corner, which leaf it turns and which way; and of a
 * page, which page, and which side it is on.
 */
interface Zone {
  on: Over;
  leaf?: number;
  way?: 1 | -1;
  page?: number;
  side?: -1 | 1;
}

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/**
 * `sharp` is how many pixels of the display there are to a metre of a page, seen from over the
 * book: its pages are drawn that finely.
 */
export function createBook(host: BookHost, sharp: number): Book {
  const leaves: Leaf[] = Array.from({ length: LEAVES }, () => ({
    turn: 0,
    speed: 0,
    lead: 0,
    to: 0,
    held: false,
  }));
  const hands: Record<Tool, Hand> = {
    pencil: {
      taken: 0,
      at: [W / 2, 0],
      on: THICK,
      lift: HOVERS,
      lean: [...LEAN.pencil],
      was: [W / 2, 0],
      going: [0, 0],
    },
    eraser: {
      taken: 0,
      at: [W / 2, 0],
      on: THICK,
      lift: HOVERS,
      lean: [...LEAN.eraser],
      was: [W / 2, 0],
      going: [0, 0],
    },
  };
  /**
   * Whether the book is wanted open, and how far open it is; what is in use, the pencil or the
   * eraser, or neither, which then both lie beside the book; and the page that is nearer.
   */
  let wanted = false;
  let cover = 0;
  let swing = 0;
  let openAfter = 0;
  let tool: Tool | null = "pencil";
  let side: -1 | 1 = 1;
  /**
   * Where the book is seen from: across it, up it, and above the desk. And how it is being looked
   * at.
   */
  let eye: [number, number, number] = [W / 2, 0, 0.6];
  let view: View = "whole";
  // Where the pointer is, if it is anywhere; whether it is a finger; whether it is pressed; and
  // what it was last said to be on.
  let pointer: Place | null = null;
  let finger = false;
  let pressed = false;
  let stirred = true;
  let said: Over = null;
  let saidHeld = false;
  /**
   * Whether the pencil, or the eraser, is in the hand; and how long it is since a pointer was on a
   * page, in seconds.
   */
  let inHand = false;
  let idle = Infinity;
  let grip: {
    leaf: number;
    way: 1 | -1;
    along: number;
    slack: number;
    from: Place;
    far: number;
    when: number;
  } | null = null;
  let peek: { leaf: number; lead: number } | null = null;
  /** Leaves that have been asked to turn, and are waiting for the hand to be out of their way. */
  const turns: (1 | -1)[] = [];
  // The line being drawn: which page it is on and which side that is, how hard the pencil is
  // pressed, where its point is and when it was there, and how fast it is going.
  let line: {
    page: number;
    side: -1 | 1;
    rubbing: boolean;
    hard: number;
    at: Place;
    began: number;
    when: number;
    felt: boolean;
    fast: number;
  } | null = null;
  let touched: number | null = null;

  const ink = createInk(clamp(sharp, 3500, 8000), { page: host.page, wrote: host.wrote });
  const shelf = createShelf((page, others, own) => {
    ink.set(page, others, own);
    host.moved();
  });

  /** How many leaves are over, or going over. */
  const gone = () => leaves.reduce((sum, leaf) => sum + leaf.to, 0);
  /**
   * Whether a leaf is in the air: further from where it is going than one that only rests, or shows
   * its corner.
   */
  const aloft = (leaf: Leaf) => leaf.held || Math.abs(leaf.turn - leaf.to) > PEEKS + 0.02;
  const steady = () => cover === 1 && !turns.length && !leaves.some(aloft);
  /**
   * Which pages are to be seen, or soon may be: the two that are open, the two of any leaf in the
   * air, and the ones beyond.
   */
  const look = () => {
    const n = gone();
    const pages = [2 * n - 1, 2 * n, 2 * n + 1, 2 * n + 2, 2 * n - 3, 2 * n - 2];
    leaves.forEach((leaf, i) => {
      if (aloft(leaf)) {
        pages.unshift(2 * i - 1, 2 * i, 2 * i + 1, 2 * i + 2);
      }
    });
    const each = [...new Set(pages)].filter((page) => page >= 0 && page < PAGES);
    ink.need(each);
    shelf.want(each);
  };

  /** How high above the desk the paper is that lies open on one side. */
  const paper = (which: -1 | 1) => {
    const n = gone();
    return which > 0
      ? n < LEAVES
        ? NOTEBOOK.onRight(n)
        : NOTEBOOK.board + NOTEBOOK.rest
      : n > 0
        ? NOTEBOOK.onLeft(n - 1)
        : NOTEBOOK.opened;
  };
  /**
   * Where a pointer is on something that is so high above the desk: it is said where it would be on
   * the book shut, and is looked along from the eye.
   */
  const onto = ([a, u]: Place, high: number): Place => {
    const k = (eye[2] - high) / Math.max(0.05, eye[2] - THICK);
    return [eye[0] + (a - eye[0]) * k, eye[1] + (u - eye[1]) * k];
  };
  const zone = (at: Place): Zone => {
    // The pencil and the eraser, where they lie: whichever is lying there.
    const [da, du] = onto(at, 0.005);
    for (const which of ["pencil", "eraser"] as const) {
      const lies = NOTEBOOK[which];
      const cos = Math.cos(lies.turn);
      const sin = Math.sin(lies.turn);
      const x = da - lies.at[0];
      const y = du - lies.at[1];
      const across = Math.abs(x * cos + y * sin);
      const along = Math.abs(-x * sin + y * cos);
      const [half, reach] =
        which === "pencil"
          ? [0.009, NOTEBOOK.pencil.long / 2 + 0.004]
          : [NOTEBOOK.eraser.size[2] / 2 + 0.005, NOTEBOOK.eraser.size[0] / 2 + 0.005];
      if (hands[which].taken < 0.3 && across < half && along < reach) {
        return { on: cover === 1 && tool !== which ? which : "book" };
      }
    }
    const which: -1 | 1 = at[0] > 0 ? 1 : -1;
    const [a, u] = onto(at, paper(which));
    // Off the paper, there is the rest of the book, and the desk beside it that its pencil and its
    // eraser lie on: and beyond those, the desk.
    if (Math.abs(u) > L / 2 || Math.abs(a) > W || a * which < 0) {
      return {
        on:
          Math.abs(at[1]) <= L / 2 + 0.004 && at[0] >= -W - 0.004 && at[0] <= NOTEBOOK.frame.right
            ? "book"
            : null,
      };
    }
    if (cover === 0) {
      return { on: "book" };
    }
    const n = gone();
    const leaf = which > 0 ? n : n - 1;
    // The inside of the cover is not written on, and has no corner to turn. But it has something on
    // it to read, and is gone nearer as a page is, where it is too small in the picture to read
    // from where it is, or is the one beside the one that is being looked at.
    if (leaf < 0) {
      return view === "far" || (view === "page" && which !== side)
        ? { on: "nearer", side: which }
        : { on: "book" };
    }
    // The leaves that do not turn have no corners to turn them by. But the uppermost of them is a
    // page like the rest, the last in the book, and is written on as they are.
    if (leaf < LEAVES && W - Math.abs(a) + L / 2 - Math.abs(u) < CORNER && cover === 1) {
      return { on: "corner", leaf, way: which };
    }
    const page = which > 0 ? 2 * n : 2 * n - 1;
    if (page >= PAGES) {
      return { on: "book" };
    }
    // A page that is too small in the picture to write on is gone nearer: and so is the one beside
    // the one that is being looked at.
    if (view === "far" || (view === "page" && which !== side)) {
      return { on: "nearer", page, side: which };
    }
    // And one is written on only with something to write with.
    return {
      on:
        tool && steady() && !shelf.full(page) && ink.room(page) && ink.ready(page)
          ? "page"
          : "book",
      page,
      side: which,
    };
  };
  /**
   * Which end of a leaf leads when it is held at a point so far up the page: its bottom, held low.
   */
  const leading = (u: number) => clamp((-u / (L / 2)) * 1.25, -1, 1);
  /**
   * A point of the book as a point of one of its pages, in millimetres from the page's top left
   * corner: and no further off the page than a hand runs.
   */
  const onPage = ([a, u]: Place, which: -1 | 1): [number, number] => [
    clamp((which > 0 ? a : a + W) * 1000, -3, SHEET.wide + 3),
    clamp((L / 2 - u) * 1000, -3, SHEET.long + 3),
  ];
  /** Says what the pointer is on, if that is not what it was last said to be on. */
  const say = (on: Over) => {
    const held = !!grip;
    if (on === said && held === saidHeld) {
      return;
    }
    said = on;
    saidHeld = held;
    host.over(on, held);
  };

  /** Lets a leaf go, to fall whichever way it is going. */
  const release = (leaf: Leaf, to: 0 | 1) => {
    leaf.held = false;
    // It is heard to go over: unless it is let go so near where it lay that it has nowhere to go.
    if (Math.abs(leaf.turn - to) > 0.12) {
      host.heard("leaf", Math.abs(leaf.turn - to));
    }
    if (leaf.to !== to) {
      usedSceneControl("guestbook_turn_page");
    }
    leaf.to = to;
    side = to ? -1 : 1;
    look();
  };
  /**
   * Turns the next leaf over, or the last one back: if there is one, and nothing has hold of it.
   */
  const flip = (way: 1 | -1): boolean => {
    const n = gone();
    const leaf = leaves[way > 0 ? n : n - 1];
    if (cover < 0.6 || !leaf || leaf.held) {
      return false;
    }
    leaf.lead = way > 0 ? 0.85 : -0.85;
    leaf.speed += way * 1.6;
    release(leaf, way > 0 ? 1 : 0);
    return true;
  };
  /**
   * Ends the line that is being drawn, and sees that it is kept: or, if it is `unwanted` after all,
   * takes it off the page again.
   */
  const lift = (unwanted = false) => {
    if (!line) {
      return;
    }
    const rubbing = line.rubbing;
    const made = ink.end();
    line = null;
    host.heard("still");
    if (!made) {
      return;
    }
    if (unwanted) {
      if (made.op) {
        ink.undo(made.page);
      }
      return;
    }
    if (made.op) {
      shelf.add(made.page, made.op);
    }
    if (made.op || made.others.length) {
      usedSceneControl(rubbing ? "guestbook_erase" : "guestbook_write");
    }
    for (const { id, op } of made.others) {
      shelf.amend(made.page, id, op);
    }
  };
  /** Begins a line on a page, with whatever is in the hand. */
  const press = (page: number, which: -1 | 1, at: Place, hard: number | null, when: number) => {
    if (!tool) {
      return false;
    }
    const rubbing = tool === "eraser";
    const on = onto(at, paper(which));
    const [x, y] = onPage(on, which);
    // A pencil that cannot say how hard it is pressed comes down lightly and is pressed as it
    // slows. An eraser is leant on.
    const first = hard ?? (rubbing ? 0.75 : 0.34);
    if (!ink.begin(page, rubbing ? "e" : "p", x, y, first, rubbing && shelf.owner)) {
      return false;
    }
    line = {
      page,
      side: which,
      rubbing,
      hard: first,
      at: on,
      began: when,
      when,
      felt: hard !== null,
      fast: 0,
    };
    touched = page;
    return true;
  };

  // What is in the book is asked for as soon as there is a book to put it in: before it is opened,
  // with any luck.
  look();

  const book: Book = {
    get posed(): Posed {
      // A leaf that is over is brought back by the cover as the cover shuts, flat against it: and
      // goes over with it again when it opens.
      const shown = leaves.map((leaf) =>
        leaf.turn > cover
          ? { turn: cover, lead: 0, carried: true }
          : { turn: leaf.turn, lead: leaf.lead },
      );
      const held = (which: Tool): Held | null => {
        const hand = hands[which];
        return hand.taken > 0
          ? { at: hand.at, on: hand.on, lift: hand.lift, lean: hand.lean, taken: hand.taken }
          : null;
      };
      // What lies beside the book to be taken up: whichever of the two is not in use, once it has
      // been put down.
      const offered = (["pencil", "eraser"] as const).filter(
        (which) => cover === 1 && tool !== which && hands[which].taken === 0,
      );
      return { cover, leaves: shown, pencil: held("pencil"), eraser: held("eraser"), offered };
    },
    get side() {
      return side;
    },

    open(on) {
      if (on === wanted) {
        return;
      }
      wanted = on;
      if (on) {
        // Reversing a cover that is still swinging shut need not pause mid-swing.
        openAfter = cover === 0 ? performance.now() + COVER_PAUSE_MS : 0;
        // Whoever opens the book finds its pencil ready to hand, though it was put down the last
        // time.
        tool ??= "pencil";
        look();
      } else {
        book.cancel();
        pointer = null;
        inHand = false;
        turns.length = 0;
        say(null);
        shelf.keep();
      }
      host.moved();
    },

    seen(from, how) {
      eye = from;
      if (how !== view) {
        view = how;
        stirred = true;
      }
    },

    tick(dt) {
      let moving = stirred;
      stirred = false;
      // The cover, which swings.
      const goal = wanted && performance.now() >= openAfter ? 1 : 0;
      if (cover !== goal || swing) {
        swing += (SPRING.cover[0] * (goal - cover) - SPRING.cover[1] * swing) * dt;
        cover = clamp(cover + swing * dt);
        if ((cover === 0 || cover === 1) && cover === goal) {
          swing = 0;
        } else if (Math.abs(goal - cover) < 0.002 && Math.abs(swing) < 0.03) {
          cover = goal;
          swing = 0;
        }
        moving = true;
      }
      // A leaf that was asked to turn while a pencil was over it turns once the pencil is out of
      // its way.
      if (turns.length && hands.pencil.taken < 0.4 && hands.eraser.taken < 0.4) {
        flip(turns.shift()!);
        moving = true;
      }
      // The leaves: each is held, or goes to where it is going, or rests a little short of it if it
      // is the uppermost on its side and nothing presses it flat.
      const n = gone();
      for (const [i, leaf] of leaves.entries()) {
        if (leaf.held) {
          moving = true;
          continue;
        }
        const top = i === (leaf.to ? n - 1 : n);
        const down = line?.side === (leaf.to ? -1 : 1);
        const shows = peek?.leaf === i && !grip ? PEEKS : top && cover === 1 && !down ? RESTS : 0;
        const goes = leaf.to ? 1 - shows : shows;
        // At rest it is the corner nearest the reader that stands up, whichever end of it led on
        // the way over.
        const lies = peek?.leaf === i && !grip ? peek.lead : leaf.to ? -1 : 1;
        if (lies !== leaf.lead && Math.abs(leaf.turn - leaf.to) < 0.1) {
          leaf.lead += (lies - leaf.lead) * (1 - Math.exp(-dt / 0.16));
          if (Math.abs(lies - leaf.lead) < 0.01) {
            leaf.lead = lies;
          }
          moving = true;
        }
        if (leaf.turn === goes && !leaf.speed) {
          continue;
        }
        leaf.speed += (SPRING.leaf[0] * (goes - leaf.turn) - SPRING.leaf[1] * leaf.speed) * dt;
        leaf.turn = clamp(leaf.turn + leaf.speed * dt);
        // It lands, and stays landed: paper does not bounce.
        if (leaf.turn === 0 || leaf.turn === 1) {
          leaf.speed = 0;
        }
        if (Math.abs(goes - leaf.turn) < 0.0008 && Math.abs(leaf.speed) < 0.02) {
          leaf.turn = goes;
          leaf.speed = 0;
        }
        moving = true;
      }
      // No leaf is ever in another: one that is over lies on those that went before it, and one
      // that is not, under them.
      const gap = (turn: number) => APART * Math.sin(Math.PI * clamp(turn));
      for (let i = 1; i < LEAVES; i++) {
        const leaf = leaves[i]!;
        const before = leaves[i - 1]!;
        const most = before.turn - gap(before.turn);
        if (!leaf.held && leaf.turn > most) {
          leaf.turn = Math.max(0, most);
          leaf.speed = Math.min(leaf.speed, before.speed);
        }
      }
      for (let i = LEAVES - 2; i >= 0; i--) {
        const leaf = leaves[i]!;
        const after = leaves[i + 1]!;
        const least = after.turn + gap(after.turn);
        if (!leaf.held && leaf.turn < least) {
          leaf.turn = Math.min(1, least);
          leaf.speed = Math.max(leaf.speed, after.speed);
        }
      }

      // What the pointer is on may have changed without its moving: a leaf has landed, a page has
      // been drawn.
      const here = pointer && !pressed ? zone(pointer) : null;
      if (pointer && !pressed) {
        say(here!.on);
      }
      // The pencil, or the eraser: it comes to the hand when a pointer comes over a page, stays
      // there while it is anywhere about the book, and goes back to where it lies when it has not
      // been wanted for a while, or a leaf is to be turned, or the book is shut.
      const paged = !!line || here?.on === "page";
      idle = paged ? 0 : idle + dt;
      if (paged) {
        inHand = true;
      } else if (
        !steady() ||
        !wanted ||
        here?.on === "corner" ||
        idle > (finger ? KEEPS.finger : KEEPS.mouse)
      ) {
        inHand = false;
      }
      for (const which of ["pencil", "eraser"] as const) {
        const hand = hands[which];
        const take = inHand && tool === which ? 1 : 0;
        if (hand.taken !== take) {
          // It is put down the quicker when there is a leaf waiting to be turned.
          hand.taken = clamp(hand.taken + (take ? dt / 0.26 : -dt / (turns.length ? 0.17 : 0.3)));
          moving = true;
        }
        if (!take) {
          continue;
        }
        // Its point follows the pointer over the page, a moment behind; and is where the line is,
        // while there is one.
        if (line) {
          hand.at = line.at;
          hand.on = paper(line.side);
        } else if (pointer && here?.on === "page") {
          const to = onto(pointer, paper(here.side!));
          const k = 1 - Math.exp(-dt / TRAILS.mouse);
          hand.on = paper(here.side!);
          if (Math.hypot(to[0] - hand.at[0], to[1] - hand.at[1]) > 0.00005) {
            hand.at =
              hand.taken < 0.5
                ? to
                : [hand.at[0] + (to[0] - hand.at[0]) * k, hand.at[1] + (to[1] - hand.at[1]) * k];
            moving = true;
          }
        }
        const high = line ? 0 : HOVERS;
        if (hand.lift !== high) {
          hand.lift += (high - hand.lift) * (1 - Math.exp(-dt / 0.035));
          if (Math.abs(hand.lift - high) < 0.0001) {
            hand.lift = high;
          }
          moving = true;
        }
        // How fast its point is going, and which way: by where it was a moment ago, unless it has
        // only just been put there.
        const [da, du] = [hand.at[0] - hand.was[0], hand.at[1] - hand.was[1]];
        const settled = 1 - Math.exp(-dt / 0.07);
        const fast: Place = dt > 0 && Math.hypot(da, du) < 0.03 ? [da / dt, du / dt] : [0, 0];
        hand.was = hand.at;
        hand.going = [
          hand.going[0] + (fast[0] - hand.going[0]) * settled,
          hand.going[1] + (fast[1] - hand.going[1]) * settled,
        ];
        if (Math.hypot(hand.going[0], hand.going[1]) < 0.0005) {
          hand.going = [0, 0];
        } else {
          moving = true;
        }
        // It leans the way it is held: and a little against the way it is going, as the top of a
        // pencil lags its point. Up the page is away from the reader, which is the way its top
        // leans less.
        const sway = (going: number) => clamp(going * SWAYS.by, -SWAYS.most, SWAYS.most);
        const base = LEAN[which];
        const aim: [number, number] = [
          base[0] - sway(hand.going[0]),
          base[1] + sway(hand.going[1]),
        ];
        const k = 1 - Math.exp(-dt / 0.1);
        if (Math.abs(aim[0] - hand.lean[0]) + Math.abs(aim[1] - hand.lean[1]) > 0.002) {
          hand.lean = [
            hand.lean[0] + (aim[0] - hand.lean[0]) * k,
            hand.lean[1] + (aim[1] - hand.lean[1]) * k,
          ];
          moving = true;
        }
      }
      // A pencil is heard while its point is going over the paper, and not while it rests there.
      if (line) {
        if (performance.now() - line.when > 90) {
          line.fast = 0;
        }
        host.heard(line.rubbing ? "eraser" : "pencil", line.fast);
      }
      // And whatever pages are waiting to be drawn are got on with.
      if (ink.tick()) {
        moving = true;
      }
      return moving;
    },

    point(at) {
      if (pressed) {
        return;
      }
      pointer = at;
      finger = false;
      stirred = true;
      if (!at) {
        peek = null;
        say(null);
        return;
      }
      const here = zone(at);
      peek =
        here.on === "corner"
          ? { leaf: here.leaf!, lead: leading(at[1]) * (here.way! > 0 ? 1 : -1) }
          : null;
      // From over the whole book, the page the pointer is on is the one that would be gone nearer.
      if (here.side && view !== "page") {
        side = here.side;
      }
      say(here.on);
    },

    down(at, hard, touching, rubbing = false) {
      pointer = at;
      finger = touching;
      pressed = stirred = true;
      const here = zone(at);
      const now = performance.now();
      if (here.on === "pencil" || here.on === "eraser") {
        tool = here.on;
        idle = 0;
        // Taken up, it is in the hand at once: and comes to the page when the pointer does.
        inHand = false;
      } else if (here.on === "corner") {
        const leaf = leaves[here.leaf!]!;
        const which = here.way!;
        const [a, u] = onto(at, paper(which));
        leaf.held = true;
        leaf.speed = 0;
        peek = null;
        inHand = false;
        const along = clamp((L / 2 - u) / L);
        grip = {
          leaf: here.leaf!,
          way: which,
          along,
          slack: a - edgeAt(overAt(leaf.turn, leaf.lead, along))[0],
          from: at,
          far: 0,
          when: now,
        };
        look();
      } else if (here.on === "nearer") {
        // The page that was pressed is the one to look at: whoever moves the camera does the rest.
        side = here.side!;
      } else if (here.on === "page") {
        side = here.side!;
        // A pen turned over to rub with is an eraser for as long as it is.
        if (rubbing) {
          tool = "eraser";
        }
        if (press(here.page!, here.side!, at, hard, now) && tool) {
          inHand = true;
          idle = 0;
          // Whatever was in the hand is where the pointer has come down, at once: a finger gives no
          // warning of where that will be.
          const hand = hands[tool];
          hand.at = line!.at;
          hand.on = paper(line!.side);
        }
      }
      say(here.on);
      host.moved();
      return here.on;
    },

    move(through) {
      if (!pressed) {
        return;
      }
      const last = through[through.length - 1];
      if (!last) {
        return;
      }
      stirred = true;
      if (grip) {
        const leaf = leaves[grip.leaf]!;
        const [a, u, , when] = last;
        grip.far = Math.max(grip.far, Math.hypot(a - grip.from[0], u - grip.from[1]));
        // The corner that is held is kept under the pointer: which, once it is off the page, is
        // nearer the eye than the page is, and is looked for along the line from the eye. Not while
        // it has only just left the page: there, lifting it carries it away from the pointer, and
        // looking for it so would have it leap.
        const lead = leading(u) * (grip.way > 0 ? 1 : -1);
        const [, high] = edgeAt(overAt(leaf.turn, leaf.lead, grip.along));
        const flat = onto([a, u], paper(grip.way))[0];
        const raised = onto([a, u], paper(grip.way) + high)[0];
        const far = Math.min(leaf.turn, 1 - leaf.turn);
        const across = flat + (raised - flat) * smooth(0.1, 0.34, far) - grip.slack;
        const turn = turnFor(overFor(clamp(across, -W, W)), lead, grip.along);
        const dt = Math.max(0.004, (when - grip.when) / 1000);
        leaf.speed += ((turn - leaf.turn) / dt - leaf.speed) * 0.5;
        leaf.turn = turn;
        leaf.lead = lead;
        grip.when = when;
      } else if (line) {
        for (const [a, u, felt, when] of through) {
          const to = onto([a, u], paper(line.side));
          const dt = Math.max(0.001, (when - line.when) / 1000);
          // The point trails the pointer by a moment: a pen's by less, which says exactly where it
          // is.
          const k = 1 - Math.exp(-dt / (line.felt ? TRAILS.pen : TRAILS.mouse));
          const at: Place = [
            line.at[0] + (to[0] - line.at[0]) * k,
            line.at[1] + (to[1] - line.at[1]) * k,
          ];
          const fast = Math.hypot(at[0] - line.at[0], at[1] - line.at[1]) / dt;
          line.fast += (fast - line.fast) * Math.min(1, dt / 0.05);
          // How hard: as the pen says, if it does; and if not, harder the slower it goes.
          if (felt !== null && line.felt) {
            line.hard = clamp(felt ** 0.8);
          } else if (!line.rubbing) {
            line.hard +=
              (0.86 - 0.56 * smooth(0.02, 0.5, line.fast) - line.hard) * Math.min(1, dt / 0.05);
          }
          line.at = at;
          line.when = when;
          const [x, y] = onPage(at, line.side);
          // A line that is as long as a line may be is ended, and another begun where it left off.
          if (!ink.extend(x, y, line.hard)) {
            const { page, side: which, hard: pressing } = line;
            lift();
            if (!ink.room(page) || !press(page, which, [a, u], pressing, when)) {
              break;
            }
          }
        }
      }
      pointer = [last[0], last[1]];
      host.moved();
    },

    up() {
      if (!pressed) {
        return;
      }
      pressed = false;
      stirred = true;
      if (grip) {
        const leaf = leaves[grip.leaf]!;
        // A press that went nowhere was a click on the corner, and turns the leaf: once whatever is
        // in the hand is out of its way. One that carried it is let go where it is, to fall the way
        // it was going: which is told by the corner that was held, since that is ahead of the rest
        // of the leaf, and by how fast it was going.
        if (grip.far < 0.004) {
          leaf.held = false;
          turns.push(grip.way);
        } else {
          release(leaf, overAt(leaf.turn, leaf.lead, grip.along) + leaf.speed * 0.18 > 0.5 ? 1 : 0);
        }
        grip = null;
      }
      if (line) {
        // The last of it is drawn out to where the pointer was let go.
        const [x, y] = onPage(pointer ? onto(pointer, paper(line.side)) : line.at, line.side);
        ink.extend(x, y, line.hard * 0.8);
        lift();
      }
      // A finger that has lifted is nowhere.
      if (finger) {
        pointer = null;
        say(null);
      }
      host.moved();
    },

    drop() {
      if (!tool) {
        return false;
      }
      // A line that is being drawn is finished where it is: and the hand is empty.
      lift();
      tool = null;
      inHand = false;
      stirred = true;
      host.moved();
      return true;
    },

    cancel() {
      pressed = false;
      if (grip) {
        release(leaves[grip.leaf]!, leaves[grip.leaf]!.to);
        grip = null;
      }
      // What there is of the line is kept: it is on the paper. Unless it had only just been begun,
      // as the first of two fingers begins one on its way to being a pinch: that was no line, and
      // is taken off again.
      const stray = !!line && performance.now() - line.began < 400;
      lift(stray);
      if (stray) {
        inHand = false;
      }
      host.moved();
    },

    key(event) {
      if (!wanted || event.altKey) {
        return false;
      }
      const chord = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (chord) {
        // Taking back the last thing done, on the page it was done to.
        if (key !== "z" || event.shiftKey || touched === null || line) {
          return false;
        }
        const undone = ink.undo(touched);
        if (!undone) {
          return false;
        }
        shelf.drop(touched, undone.i);
        host.moved();
        return true;
      }
      if (event.key === "ArrowRight" || event.key === "PageDown") {
        return (book.leaf(1), true);
      }
      if (event.key === "ArrowLeft" || event.key === "PageUp") {
        return (book.leaf(-1), true);
      }
      if (key === "e") {
        tool = "eraser";
      } else if (key === "p" || key === "b") {
        tool = "pencil";
      } else {
        return false;
      }
      stirred = true;
      host.moved();
      return true;
    },

    leaf(way) {
      const n = gone() + turns.reduce<number>((sum, each) => sum + each, 0);
      if (cover < 0.6 || grip || line || (way > 0 ? n >= LEAVES : n <= 0)) {
        return false;
      }
      // Whatever is in the hand is put down first: a leaf does not go through a pencil.
      inHand = false;
      idle = Infinity;
      turns.push(way);
      stirred = true;
      host.moved();
      return true;
    },

    keep() {
      shelf.keep(true);
    },
  };
  return book;
}
