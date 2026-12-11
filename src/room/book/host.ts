/**
 * What the room gives the visitors' book to work with, and what it asks of it. Only the shapes of
 * things: nothing here is run.
 */
import type { Posed } from "../scene/notebook.ts";

/**
 * What a pointer is on, over the open book: a page that can be written on; a page that is too far
 * off to be, or is the one beside the one that is being looked at, and can be gone nearer; the
 * corner of a leaf, which turns it; the pencil or the eraser, lying where it is kept and there to
 * be taken up; some of the book that is none of those; or nothing of the book at all, which is the
 * desk.
 */
export type Over = "page" | "nearer" | "corner" | "pencil" | "eraser" | "book" | null;

/**
 * How the book is being looked at: from over the whole of it, with its pages large enough in the
 * picture to be written on, or too small to be; or from over one page of it.
 */
export type View = "whole" | "far" | "page";

/**
 * What of the book can be heard: a leaf going over; a pencil's point going over paper, or an
 * eraser; and either of those stopping.
 */
export type Heard = "leaf" | "pencil" | "eraser" | "still";

/**
 * Where a pointer is, over the book: so far across it and up it, in metres from the middle of its
 * spine, as it would be if the book were as high everywhere as it is shut.
 */
export type Place = [across: number, up: number];
/**
 * Where a pointer that is pressed has got to: where; how hard it is pressed, from 0 to 1, if it can
 * say; and when, in milliseconds.
 */
export type Passed = [across: number, up: number, hard: number | null, when: number];

export interface BookHost {
  /** Something of the book has moved, or has been written on: it is to be looked at again. */
  moved: () => void;
  /**
   * What the pointer is on has changed: which it can without the pointer moving, when the book
   * does.
   */
  over: (on: Over, held: boolean) => void;
  /**
   * Gives a page of the book its picture, drawn on a canvas, or takes it away. Pages are counted
   * from 0.
   */
  page: (page: number, picture: HTMLCanvasElement | null) => void;
  /**
   * A page's picture has been drawn on afresh, within so much of it, in the picture's own pixels.
   */
  wrote: (page: number, x: number, y: number, wide: number, tall: number) => void;
  /**
   * Something of it is to be heard: and, of a pencil or an eraser, how fast it is going, in metres
   * a second.
   */
  heard: (what: Heard, fast?: number) => void;
}

export interface Book {
  /** The book as it is to be shown. */
  readonly posed: Posed;
  /** Which page a reader in a narrow window is nearer: the left, -1, or the right, 1. */
  readonly side: -1 | 1;
  /** Opens it, or shuts it: which takes it a moment. */
  open: (on: boolean) => void;
  /**
   * Says where it is seen from: so far across it and up it from the middle of its spine, and so
   * high above the desk, in metres; and how it is being looked at from there.
   */
  seen: (from: [across: number, up: number, above: number], view: View) => void;
  /**
   * Takes it on by `dt` seconds. True while anything of it is still moving, or still to be drawn.
   */
  tick: (dt: number) => boolean;
  /** Says where a pointer is that is not pressed, or that there is none. */
  point: (at: Place | null) => void;
  /**
   * A pointer has been pressed: there, and so hard, from 0 to 1, if it can say; with a finger, or
   * not; and with the end of a pen that rubs out, or not. Says what it was pressed on.
   */
  down: (at: Place, hard: number | null, finger: boolean, rubbing?: boolean) => Over;
  /** It has moved, pressed: through these places. */
  move: (through: Passed[]) => void;
  /** It has been let go. */
  up: () => void;
  /**
   * Puts down whatever is in the hand, the pencil or the eraser: it lies beside the book again
   * until it is taken up. False if there was nothing in it.
   */
  drop: () => boolean;
  /** Whatever it was doing is not to be done after all. */
  cancel: () => void;
  /** Takes a key. False if the book has no use for it. */
  key: (event: KeyboardEvent) => boolean;
  /**
   * Turns a leaf over, or the last one back, as a swipe across it does. False if there was none to
   * turn.
   */
  leaf: (way: 1 | -1) => boolean;
  /** Sees that what has been written is sent to be kept, now: the book is being left. */
  keep: () => void;
}
