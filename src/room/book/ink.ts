/**
 * What is written in the visitors' book, drawn: each page as a picture of
 * its paper with the pencil on it.
 *
 * A pencil does not make a line. It leaves graphite where it has been, more
 * of it the harder it is pressed, and the paper's own tooth takes it
 * unevenly: so a line is laid down as a great many small soft marks, one
 * after another along the way the point went, and what shows of them is
 * broken up by a grain that belongs to the paper, and is the same wherever
 * on the paper a line happens to cross it. A hand does not go from point to
 * point in straight lines either, and the way between the points it is known
 * to have been at is rounded. An eraser takes graphite off the same way, a
 * soft mark at a time: nearly all of it the first time it goes over, and
 * what is left the second.
 *
 * Each visitor's writing is a layer of its own. An eraser rubs out only what
 * its own hand wrote: so the layers are drawn apart, each with its lines and
 * its rubbings in the order they were made, and then laid on the paper
 * together. The page that is being written on is kept in two parts, what
 * everybody else has written and what its writer has, so that a line can be
 * added to the one, or rubbed out of it, without the other being drawn again.
 *
 * What the reader has written themselves is in a pencil a little bluer than
 * everybody else's, so that they can tell which of it is theirs. Only they
 * see it so: to everybody else it is pencil like the rest.
 *
 * A page that many have written on is a good deal of drawing. It is done a
 * little at a time, between one frame and the next, and shown when it is done.
 */
import { NOTEBOOK } from "../scene/plan.ts";
import { paper, steady } from "./paper.ts";
import {
  LIMITS,
  PAGES,
  SHEET,
  UNIT,
  points,
  reach,
  stamp,
  weigh,
  type Entry,
  type Stroke,
} from "./strokes.ts";

export interface InkHost {
  /** Gives a page its picture, or takes it away: a page with nothing on it needs none. */
  page: (page: number, picture: HTMLCanvasElement | null) => void;
  /** A page's picture has been drawn on, within so much of it. */
  wrote: (page: number, x: number, y: number, wide: number, tall: number) => void;
}

/**
 * How wide the pencil's line is, in millimetres, pressed not at all and as hard as can be; and how
 * dark.
 */
const LINE = { fine: 0.3, broad: 0.76, faint: 0.4, dark: 0.95 };
/**
 * How wide the eraser rubs, in millimetres, pressed not at all and hard; and how much of the
 * graphite under it one pass takes: nearly all.
 */
const RUB = { fine: 7, broad: 12, takes: 0.97 };
/**
 * The colour of pencil on the page, as red, green and blue out of 255: everybody's, and the
 * reader's own, which is the colour of the lead of the pencil they hold.
 */
const GRAPHITE = [58, 57, 62] as const;
const OWN = NOTEBOOK.pencil.lead;
/**
 * How many pages are kept drawn at once: the two that are open, and those beyond them on either
 * side.
 */
const KEPT = 6;
/**
 * How long drawing the pages that are waiting to be drawn may take out of one frame, in
 * milliseconds.
 */
const SPARE = 6;

type Tool = Stroke["t"];
type Box = [left: number, top: number, right: number, bottom: number];
interface Point {
  x: number;
  y: number;
  hard: number;
}
const canvasOf = (wide: number, tall: number) =>
  Object.assign(document.createElement("canvas"), { width: wide, height: tall });

/**
 * A soft round mark, to be laid down over and over: solid to `hard` of the way out from its middle,
 * and gone at its edge.
 */
function mark(hard: number): HTMLCanvasElement {
  const canvas = canvasOf(48, 48);
  const ctx = canvas.getContext("2d")!;
  const fade = ctx.createRadialGradient(24, 24, 0, 24, 24, 24);
  fade.addColorStop(0, "rgba(0, 0, 0, 1)");
  fade.addColorStop(hard, "rgba(0, 0, 0, 1)");
  fade.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 48, 48);
  return canvas;
}

/**
 * Something that goes along a line, leaving marks: a pencil or an eraser, on a layer, or on more
 * than one at once. It is given the line a point at a time, and keeps count of how much of the
 * layer it has touched.
 */
class Trail {
  /**
   * The last point it was given, and where it has drawn to: half way between that and the one
   * before.
   */
  private last: Point | null = null;
  private reached: Point | null = null;
  /** How far it has gone since its last mark, in pixels. */
  private gone = 0;
  /** How much of the layer it has touched since it was last asked. */
  private box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  /** How many marks it has left. */
  marks = 0;

  constructor(
    private readonly layers: CanvasRenderingContext2D[],
    private readonly scale: number,
    private readonly tool: Tool,
    private readonly dab: HTMLCanvasElement,
  ) {
    for (const ctx of layers) {
      ctx.globalCompositeOperation = tool === "e" ? "destination-out" : "source-over";
    }
  }

  private wide(hard: number) {
    return (
      (this.tool === "e"
        ? RUB.fine + (RUB.broad - RUB.fine) * hard
        : LINE.fine + (LINE.broad - LINE.fine) * hard) * this.scale
    );
  }

  private stamp(x: number, y: number, hard: number, every: number) {
    const wide = Math.max(1.7, this.wide(hard));
    const half = wide / 2 + 1;
    // Marks that lie over one another add up: each is as faint as it takes for the line they make
    // to be as dark as it should.
    const dark = this.tool === "e" ? RUB.takes : LINE.faint + (LINE.dark - LINE.faint) * hard;
    const alpha = 1 - (1 - dark) ** Math.min(1, (every / wide) * 1.3);
    for (const ctx of this.layers) {
      ctx.globalAlpha = alpha;
      ctx.drawImage(this.dab, x - wide / 2, y - wide / 2, wide, wide);
    }
    this.marks++;
    const box = this.box;
    if (x - half < box[0]) {
      box[0] = x - half;
    }
    if (y - half < box[1]) {
      box[1] = y - half;
    }
    if (x + half > box[2]) {
      box[2] = x + half;
    }
    if (y + half > box[3]) {
      box[3] = y + half;
    }
  }

  /** Marks the way from one place straight to another. */
  private straight(from: Point, to: Point) {
    const far = Math.hypot(to.x - from.x, to.y - from.y);
    let at = -this.gone;
    for (;;) {
      const share = far > 0 ? Math.max(0, at) / far : 1;
      const pressed = from.hard + (to.hard - from.hard) * share;
      const every = Math.max(0.8, this.wide(pressed) * (this.tool === "e" ? 0.14 : 0.3));
      at += every;
      if (at > far) {
        this.gone = far - (at - every);
        return;
      }
      const t = at / far;
      this.stamp(
        from.x + (to.x - from.x) * t,
        from.y + (to.y - from.y) * t,
        from.hard + (to.hard - from.hard) * t,
        every,
      );
    }
  }

  /** Marks a rounded way from one place to another, bent towards a third that lies between them. */
  private round(from: Point, bend: Point, to: Point) {
    const steps = Math.max(
      1,
      Math.ceil(
        (Math.hypot(bend.x - from.x, bend.y - from.y) + Math.hypot(to.x - bend.x, to.y - bend.y)) /
          2.5,
      ),
    );
    let before = from;
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      const a = (1 - t) * (1 - t);
      const b = 2 * t * (1 - t);
      const c = t * t;
      const next = {
        x: a * from.x + b * bend.x + c * to.x,
        y: a * from.y + b * bend.y + c * to.y,
        hard: a * from.hard + b * bend.hard + c * to.hard,
      };
      this.straight(before, next);
      before = next;
    }
  }

  /**
   * Goes on to a point, in pixels of the layer. What is drawn stops half way to it, until it is
   * known where the line goes next.
   */
  to(x: number, y: number, hard: number) {
    const next = { x, y, hard };
    if (!this.last || !this.reached) {
      this.stamp(x, y, hard, this.wide(hard) * 0.6);
      this.last = this.reached = next;
      return;
    }
    const middle = {
      x: (this.last.x + x) / 2,
      y: (this.last.y + y) / 2,
      hard: (this.last.hard + hard) / 2,
    };
    this.round(this.reached, this.last, middle);
    this.last = next;
    this.reached = middle;
  }

  /** The line has ended: it is drawn out to its last point. */
  done() {
    if (this.last && this.reached) {
      this.straight(this.reached, this.last);
    }
    this.reached = this.last;
    for (const ctx of this.layers) {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
  }

  /** What it has touched since this was last asked, or null if nothing. */
  touched(): Box | null {
    const box = this.box;
    this.box = [Infinity, Infinity, -Infinity, -Infinity];
    return box[2] >= box[0] ? box : null;
  }
}

export interface Ink {
  /** Says what is on a page: what others have written there, and what its reader has. */
  set: (page: number, others: Entry[], own: Stroke[]) => void;
  /**
   * Says which pages are to be seen, or are about to be: they are drawn, if they are not, and the
   * rest may be let go.
   */
  need: (pages: number[]) => void;
  /**
   * Gets a page ready to be written on, if it is not. False until it is: which, on a page that many
   * have written on, takes a moment.
   */
  ready: (page: number) => boolean;
  /**
   * Gets on with drawing whatever pages are waiting to be drawn, for a moment. True while there is
   * more of it to do.
   */
  tick: () => boolean;
  /** Whether a line or a rubbing is being made. */
  readonly going: boolean;
  /**
   * Begins a line with the pencil, or a rubbing with the eraser, on a page that is ready: at a
   * point of it in millimetres from its top left corner, pressed so hard, from 0 to 1. An eraser
   * that rubs out `all` takes everybody's writing with it, and not only its own hand's. False if
   * the page would not take it.
   */
  begin: (page: number, tool: Tool, x: number, y: number, hard: number, all?: boolean) => boolean;
  /**
   * Takes it on to another point. False if it is as long as a line may be, and can be taken no
   * further.
   */
  extend: (x: number, y: number, hard: number) => boolean;
  /**
   * Ends it, and says what it was: unless it was a rubbing that went over nothing the reader had
   * written, which is nothing. And, if it rubbed out everybody's writing, whose it went over
   * besides the reader's own, with the rubbing as it now stands among what each of them did.
   */
  end: () => { page: number; op: Stroke | null; others: { id: string; op: Stroke }[] } | null;
  /**
   * Takes back the last thing the reader did to a page, and says what it was: or null, if there was
   * nothing, or the page is not ready.
   */
  undo: (page: number) => Stroke | null;
  /** Whether a page has room on it for more of the reader's writing. */
  room: (page: number) => boolean;
}

/** `scale` is how many pixels a page's picture has to the metre of paper. */
export function createInk(scale: number, host: InkHost): Ink {
  const each = scale / 1000;
  const wide = Math.round(SHEET.wide * each);
  const tall = Math.round(SHEET.long * each);
  /**
   * Something that is made when it is first wanted, and not before: the sheets here are large, and
   * a book that is never written in needs few of them.
   */
  const once = <T>(make: () => T) => {
    let made: T | undefined;
    return () => (made ??= make());
  };
  const blank = once(() => paper(scale));
  // The grain: graphite, more of it here and less there, as paper with a tooth takes it. It is one
  // small piece of paper's worth, laid end to end: and it is the paper's, so it is the same for a
  // pencil of either colour.
  const random = steady(907);
  const coarse = Array.from({ length: 24 * 24 }, () => random());
  const taken = Array.from({ length: 192 * 192 }, (_, i) =>
    Math.round(
      255 *
        Math.min(
          1,
          0.52 +
            0.32 * random() +
            0.24 *
              coarse[
                (Math.floor(Math.floor(i / 192) / 8) % 24) * 24 + (Math.floor((i % 192) / 8) % 24)
              ]!,
        ),
    ),
  );
  const grain = ([red, green, blue]: readonly [number, number, number]) => {
    const canvas = canvasOf(192, 192);
    const ctx = canvas.getContext("2d")!;
    const pixels = ctx.createImageData(192, 192);
    for (let i = 0; i < 192 * 192; i++) {
      pixels.data.set([red, green, blue, taken[i]!], i * 4);
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas;
  };
  const soft = { p: mark(0.6), e: mark(0.62) };
  const sheet = () =>
    once(() => {
      const canvas = canvasOf(wide, tall);
      return { canvas, ctx: canvas.getContext("2d")! };
    });
  // Sheets to work on, each the size of a page: one for everybody's writing together, one for one
  // visitor's by itself, and one for writing turned to graphite before it is laid on the paper.
  const together = sheet();
  const alone = sheet();
  const tinted = sheet();
  const toothed = {
    theirs: once(() => tinted().ctx.createPattern(grain(GRAPHITE), "repeat")!),
    mine: once(() => tinted().ctx.createPattern(grain(OWN), "repeat")!),
  };
  // And for the page that is being written on: its writer's own writing, and what is under that,
  // which is the paper with everybody else's on it. For one who rubs out everybody's it is
  // everybody else's writing by itself.
  const own = sheet();
  const under = sheet();

  const others: Entry[][] = Array.from({ length: PAGES }, () => []);
  const mine: Stroke[][] = Array.from({ length: PAGES }, () => []);
  const told: string[] = Array.from({ length: PAGES }, () => "");
  /** The pages that have pictures, and when each was last wanted. */
  const drawn = new Map<
    number,
    { picture: HTMLCanvasElement; ctx: CanvasRenderingContext2D; used: number }
  >();
  let wanted: number[] = [];
  let clock = 0;
  /**
   * The page that is being written on; whether what is under its writer's writing is everybody
   * else's by itself; and whether it is ready.
   */
  let live: { page: number; bare: boolean; ready: boolean } | null = null;
  /** The pages waiting to be drawn, and the one that is being. */
  const waiting: number[] = [];
  let drawing: { page: number; steps: Generator<void, void> } | null = null;
  let going: {
    page: number;
    trail: Trail;
    op: Stroke;
    last: [number, number];
    all: boolean;
  } | null = null;
  /**
   * What was said to be on a page while a line was being drawn on it: it is taken note of when the
   * line is done.
   */
  const put = new Map<number, { others: Entry[]; own: Stroke[] }>();

  /**
   * Lays what is on a sheet on a page's picture as graphite, within so much of it: in the reader's
   * own pencil, if it is `mine`.
   */
  const lay = (
    onto: CanvasRenderingContext2D,
    from: HTMLCanvasElement,
    x: number,
    y: number,
    w: number,
    h: number,
    mine = false,
  ) => {
    const tint = tinted().ctx;
    // Kept to the part that is wanted: some of what is done here would otherwise be done to the
    // whole sheet.
    tint.save();
    tint.beginPath();
    tint.rect(x, y, w, h);
    tint.clip();
    tint.clearRect(x, y, w, h);
    tint.fillStyle = mine ? toothed.mine() : toothed.theirs();
    tint.fillRect(x, y, w, h);
    tint.globalCompositeOperation = "destination-in";
    tint.drawImage(from, x, y, w, h, x, y, w, h);
    tint.restore();
    onto.drawImage(tinted().canvas, x, y, w, h, x, y, w, h);
  };
  /** What is on a page, in few enough words to tell whether it is what was there before. */
  const sign = (theirs: readonly Entry[], written: readonly Stroke[]) =>
    `${theirs.map((entry) => `${entry.id}:${entry.ops.length}:${entry.ops.at(-1)?.i ?? 0}`).join("|")}#${written.length}:${written.at(-1)?.i ?? 0}`;
  /**
   * Draws lines and rubbings on a sheet, in the order they are given: stopping now and then, so
   * that it need not all be done at once.
   */
  function* write(ctx: CanvasRenderingContext2D, ops: readonly Stroke[]): Generator<void, void> {
    for (const op of ops) {
      const trail = new Trail([ctx], each, op.t, soft[op.t]);
      let count = 0;
      for (const [x, y, hard] of points(op)) {
        trail.to(x * each, y * each, hard);
        if (++count % 240 === 0) {
          yield;
        }
      }
      trail.done();
      yield;
    }
  }
  const all = (steps: Generator<void, void>) => {
    for (const _ of steps) {
      /* All of it, now. */
    }
  };
  const empty = (page: number) => !others[page]!.length && !mine[page]!.length;
  const pictured = (page: number) => {
    let has = drawn.get(page);
    if (!has) {
      const { canvas, ctx } = (() => {
        const canvas = canvasOf(wide, tall);
        return { canvas, ctx: canvas.getContext("2d", { alpha: false })! };
      })();
      ctx.drawImage(blank(), 0, 0);
      drawn.set(page, (has = { picture: canvas, ctx, used: ++clock }));
      host.page(page, canvas);
    }
    return has;
  };
  const forget = (page: number) => {
    if (!drawn.delete(page)) {
      return;
    }
    host.page(page, null);
  };

  /**
   * Puts the page that is being written on together again from its two parts, within so much of it.
   */
  const compose = (x: number, y: number, w: number, h: number) => {
    if (!live) {
      return;
    }
    const { ctx } = pictured(live.page);
    if (live.bare) {
      ctx.drawImage(blank(), x, y, w, h, x, y, w, h);
      lay(ctx, under().canvas, x, y, w, h);
    } else {
      ctx.drawImage(under().canvas, x, y, w, h, x, y, w, h);
    }
    lay(ctx, own().canvas, x, y, w, h, true);
    host.wrote(live.page, x, y, w, h);
  };

  /**
   * Draws a page from nothing: everybody else's writing first, a visitor at a time, then its
   * reader's own. It is shown when all of it is done, and not before: a page is not seen to be
   * written by nobody.
   */
  function* draw(page: number): Generator<void, void> {
    const sheet = together().ctx;
    sheet.clearRect(0, 0, wide, tall);
    // Those who rubbed nothing out can share a sheet: nothing of theirs takes anything of anybody's
    // away.
    const plain = others[page]!.filter((entry) => entry.ops.every((op) => op.t === "p"));
    const rubbed = others[page]!.filter((entry) => !plain.includes(entry));
    for (const entry of plain) {
      yield* write(sheet, entry.ops);
    }
    for (const entry of rubbed) {
      alone().ctx.clearRect(0, 0, wide, tall);
      yield* write(alone().ctx, entry.ops);
      sheet.drawImage(alone().canvas, 0, 0);
    }
    const mid = live?.page === page ? live : null;
    if (!mid && mine[page]!.length) {
      alone().ctx.clearRect(0, 0, wide, tall);
      yield* write(alone().ctx, mine[page]!);
    }
    // All of it is drawn: from here it is put on the page in one go.
    if (empty(page) && !mid) {
      forget(page);
      return;
    }
    const fresh = !drawn.has(page);
    const { ctx } = pictured(page);
    ctx.drawImage(blank(), 0, 0);
    lay(ctx, together().canvas, 0, 0, wide, tall);
    if (mid) {
      const below = under().ctx;
      below.globalCompositeOperation = "copy";
      below.drawImage(mid.bare ? together().canvas : drawn.get(page)!.picture, 0, 0);
      below.globalCompositeOperation = "source-over";
      mid.ready = true;
      lay(ctx, own().canvas, 0, 0, wide, tall, true);
    } else if (mine[page]!.length) {
      lay(ctx, alone().canvas, 0, 0, wide, tall, true);
    }
    if (!fresh) {
      host.wrote(page, 0, 0, wide, tall);
    }
  }
  /**
   * Draws a page from nothing, all of it, now: whatever page was being drawn a little at a time is
   * begun again afterwards.
   */
  const redraw = (page: number) => {
    const was = drawing?.page;
    drawing = null;
    const at = waiting.indexOf(page);
    if (at >= 0) {
      waiting.splice(at, 1);
    }
    all(draw(page));
    if (was !== undefined && was !== page && !waiting.includes(was)) {
      waiting.unshift(was);
    }
  };
  /** Sees that a page is drawn, sooner or later: `first`, before any other that is waiting. */
  const queue = (page: number, first = false) => {
    if (drawing?.page === page) {
      drawing = null;
    }
    const at = waiting.indexOf(page);
    if (at >= 0) {
      waiting.splice(at, 1);
    }
    if (first) {
      waiting.unshift(page);
    } else {
      waiting.push(page);
    }
  };
  const queued = (page: number) => drawing?.page === page || waiting.includes(page);
  /** Draws the reader's own writing on the page that is being written on, on its sheet, afresh. */
  const rewrite = (page: number) => {
    own().ctx.clearRect(0, 0, wide, tall);
    all(write(own().ctx, mine[page]!));
  };

  const ink: Ink = {
    set(page, theirs, written) {
      if (page < 0 || page >= PAGES) {
        return;
      }
      if (going?.page === page) {
        put.set(page, { others: theirs, own: written });
        return;
      }
      const says = sign(theirs, written);
      if (says === told[page]) {
        return;
      }
      told[page] = says;
      others[page] = theirs;
      mine[page] = written;
      if (live?.page === page) {
        rewrite(page);
        live.ready = false;
        queue(page, true);
      } else if (drawn.has(page) || wanted.includes(page)) {
        if (empty(page)) {
          forget(page);
        } else {
          queue(page, wanted.includes(page) && wanted.indexOf(page) < 2);
        }
      }
    },

    need(pages) {
      wanted = pages.filter((page) => page >= 0 && page < PAGES);
      for (const page of wanted) {
        const has = drawn.get(page);
        if (has) {
          has.used = ++clock;
        } else if (!empty(page) && !queued(page)) {
          queue(page);
        }
      }
      // The longest unlooked-at are let go of, once there are more than enough.
      const spare = [...drawn]
        .filter(([page]) => !wanted.includes(page) && live?.page !== page && !queued(page))
        .sort((a, b) => a[1].used - b[1].used);
      while (drawn.size > KEPT && spare.length) {
        forget(spare.shift()![0]);
      }
    },

    ready(page) {
      if (page < 0 || page >= PAGES) {
        return false;
      }
      if (live?.page === page) {
        return live.ready;
      }
      if (going) {
        return false;
      }
      live = { page, bare: false, ready: false };
      rewrite(page);
      const has = drawn.get(page);
      // A page that is still to be drawn, or to be drawn again, is ready when it has been: and it
      // is seen to first.
      if (queued(page) || (!has && !empty(page))) {
        queue(page, true);
        return false;
      }
      if (!mine[page]!.length) {
        // The reader has written nothing here: what is under what they are about to write is the
        // page as it is.
        under().ctx.drawImage(has?.picture ?? blank(), 0, 0);
        pictured(page);
        live.ready = true;
      } else if (!others[page]!.length) {
        // Nobody else has: under the reader's writing there is the paper.
        under().ctx.drawImage(blank(), 0, 0);
        live.ready = true;
      } else {
        queue(page, true);
      }
      return live.ready;
    },

    tick() {
      const began = performance.now();
      while (performance.now() - began < SPARE) {
        if (!drawing) {
          const page = waiting.shift();
          if (page === undefined) {
            return false;
          }
          drawing = { page, steps: draw(page) };
        }
        const now = drawing;
        // A line that is being drawn on the page has the sheets that drawing the page would want:
        // the page waits.
        if (going?.page === now.page) {
          return true;
        }
        if (now.steps.next().done && drawing === now) {
          drawing = null;
        }
      }
      return !!drawing || waiting.length > 0;
    },

    get going() {
      return !!going;
    },

    begin(page, tool, x, y, hard, everybody = false) {
      if (going || !ink.ready(page) || !live) {
        return false;
      }
      // One who rubs out everybody's writing has it by itself to rub out: which is drawn so now,
      // once.
      if (everybody && tool === "e" && !live.bare && others[page]!.length) {
        live.bare = true;
        redraw(page);
      }
      const layers =
        everybody && tool === "e" && live.bare ? [own().ctx, under().ctx] : [own().ctx];
      const qx = Math.round(x * UNIT);
      const qy = Math.round(y * UNIT);
      const qh = Math.round(Math.min(1, Math.max(0, hard)) * 100);
      const before = mine[page]!.at(-1)?.i ?? 0;
      going = {
        page,
        trail: new Trail(layers, each, tool, soft[tool]),
        op: { i: stamp(Date.now(), before), t: tool, d: [qx, qy, qh] },
        last: [qx, qy],
        all: layers.length > 1,
      };
      going.trail.to((qx / UNIT) * each, (qy / UNIT) * each, qh / 100);
      const box = going.trail.touched();
      if (box) {
        shown(box);
      }
      return true;
    },

    extend(x, y, hard) {
      if (!going) {
        return false;
      }
      const qx = Math.round(x * UNIT);
      const qy = Math.round(y * UNIT);
      const qh = Math.round(Math.min(1, Math.max(0, hard)) * 100);
      // A point is kept if the pencil has gone anywhere since the last one: a fifth of a millimetre
      // is somewhere.
      if (Math.hypot(qx - going.last[0], qy - going.last[1]) < UNIT / 5) {
        return true;
      }
      if (going.op.d.length >= LIMITS.points * 3) {
        return false;
      }
      going.op.d.push(qx - going.last[0], qy - going.last[1], qh);
      going.last = [qx, qy];
      going.trail.to((qx / UNIT) * each, (qy / UNIT) * each, qh / 100);
      const box = going.trail.touched();
      if (box) {
        shown(box);
      }
      return true;
    },

    end() {
      if (!going) {
        return null;
      }
      const { page, op, trail, all: everybody } = going;
      trail.done();
      const box = trail.touched();
      if (box) {
        shown(box);
      }
      going = null;
      // A rubbing is something done to a hand's writing only if it went over some of it: an eraser
      // that has been drawn across bare paper, or across somebody else's writing, has done nothing
      // that need be kept. The points of a line that was drawn fast are far apart, and an eraser
      // can go between two of them: so it is reckoned to reach further than it does.
      const [left, top, right, bottom] = reach(op);
      const far = RUB.broad / 2 + 3;
      const path = op.t === "e" ? [...points(op)] : [];
      const over = (ops: readonly Stroke[]) =>
        ops.some((other) => {
          if (other.t !== "p") {
            return false;
          }
          const [l, t, r, b] = reach(other);
          if (l > right + far || r < left - far || t > bottom + far || b < top - far) {
            return false;
          }
          for (const [x, y] of points(other)) {
            for (const [px, py] of path) {
              if ((x - px) ** 2 + (y - py) ** 2 < far * far) {
                return true;
              }
            }
          }
          return false;
        });
      const kept = op.t === "p" || over(mine[page]!);
      if (kept) {
        mine[page]!.push(op);
      }
      // Whose writing an eraser that took everybody's went over: theirs has the rubbing in it too,
      // from now on.
      const rubbed: { id: string; op: Stroke }[] = [];
      if (everybody) {
        for (const entry of others[page]!) {
          if (!over(entry.ops)) {
            continue;
          }
          const theirs = { ...op, i: Math.max(op.i, (entry.ops.at(-1)?.i ?? 0) + 1) };
          entry.ops.push(theirs);
          rubbed.push({ id: entry.id, op: theirs });
        }
      }
      told[page] = sign(others[page]!, mine[page]!);
      const late = put.get(page);
      put.delete(page);
      if (late) {
        ink.set(page, late.others, late.own);
      }
      return { page, op: kept ? op : null, others: rubbed };
    },

    undo(page) {
      if (going || !mine[page]?.length || !ink.ready(page)) {
        return null;
      }
      const op = mine[page].pop()!;
      told[page] = sign(others[page]!, mine[page]);
      rewrite(page);
      compose(0, 0, wide, tall);
      return op;
    },

    room: (page) =>
      (mine[page]?.length ?? 0) < LIMITS.ops - 1 &&
      weigh(mine[page] ?? []) < LIMITS.weight - LIMITS.points * 3,
  };

  /** Shows so much of the page that is being written on as a line has just touched. */
  function shown([left, top, right, bottom]: Box) {
    const x = Math.max(0, Math.floor(left) - 1);
    const y = Math.max(0, Math.floor(top) - 1);
    const w = Math.min(wide, Math.ceil(right) + 1) - x;
    const h = Math.min(tall, Math.ceil(bottom) + 1) - y;
    if (w > 0 && h > 0) {
      compose(x, y, w, h);
    }
  }
  return ink;
}
