/**
 * What is written in the visitors' book, as it is kept: by the page, and on
 * each page by whoever wrote it. Nothing here draws anything or asks anything
 * of a browser: it is what the book and the server that keeps it have to
 * agree on (see `src/guestbook.ts`).
 *
 * A page is measured from its top left corner, in twentieths of a millimetre.
 * A line is where a pencil went and how hard it was pressed; a rubbing is
 * where an eraser went. Each is its points one after another, three numbers
 * to a point: how far across the page, how far down it, and how hard, out of
 * a hundred. The first point is given outright and the rest as how far each
 * is from the one before, which is what keeps them short.
 *
 * Each has a number of its own, which is when it was made: so that what one
 * visitor did to a page can be put in the order they did it, wherever it was
 * done from, and so that any of it can be taken back by its number.
 */

/** How many steps there are to a millimetre of a page. */
export const UNIT = 20;
/** How wide a page is and how long, in millimetres. */
export const SHEET = { wide: 148, long: 210 } as const;
/**
 * How many pages the book has to write on: the two sides of each of its five leaves that turn, and
 * the page that is come to after the last of them, which is the uppermost of the leaves that do
 * not.
 */
export const PAGES = 11;

/**
 * A line drawn with the pencil, `p`, or a rubbing with the eraser, `e`: its number, and its points.
 */
export interface Stroke {
  i: number;
  t: "p" | "e";
  d: number[];
}
/**
 * What one visitor has put on one page: who, by a mark that says nothing else of them; when they
 * began; and all of it, in the order they did it.
 */
export interface Entry {
  id: string;
  at: number;
  ops: Stroke[];
}
/**
 * A page as the keeper gives it out: what each visitor has put there, and whether there is room on
 * it for more.
 */
export interface Leafful {
  entries: Entry[];
  full: boolean;
}

/**
 * The most that is taken: points to a line; lines and rubbings to what one visitor puts on one
 * page, and numbers in all of that; visitors to a page; and numbers on a page altogether, after
 * which the page is full.
 */
export const LIMITS = {
  points: 2000,
  ops: 600,
  weight: 120_000,
  entries: 300,
  page: 600_000,
} as const;

/** Whether something is a number that a line or a rubbing could have for its own. */
export const numbered = (i: unknown): i is number => Number.isSafeInteger(i) && (i as number) > 0;

/**
 * Whether something is a line or a rubbing that could be on a page: every point of it on the page,
 * and not too many of them.
 */
export function sound(op: unknown): op is Stroke {
  if (typeof op !== "object" || op === null) {
    return false;
  }
  const { i, t, d } = op as { i?: unknown; t?: unknown; d?: unknown };
  if (
    !numbered(i) ||
    (t !== "p" && t !== "e") ||
    !Array.isArray(d) ||
    d.length < 3 ||
    d.length % 3 !== 0 ||
    d.length > LIMITS.points * 3
  ) {
    return false;
  }
  let x = 0;
  let y = 0;
  for (let at = 0; at < d.length; at += 3) {
    const dx: unknown = d[at];
    const dy: unknown = d[at + 1];
    const hard: unknown = d[at + 2];
    if (
      !Number.isInteger(dx) ||
      !Number.isInteger(dy) ||
      !Number.isInteger(hard) ||
      (hard as number) < 0 ||
      (hard as number) > 100
    ) {
      return false;
    }
    x += dx as number;
    y += dy as number;
    // A point may be a little off the paper: a hand runs off the edge of a page.
    if (
      x < -UNIT * 4 ||
      y < -UNIT * 4 ||
      x > (SHEET.wide + 4) * UNIT ||
      y > (SHEET.long + 4) * UNIT
    ) {
      return false;
    }
  }
  return true;
}

/** How many numbers there are in a list of lines and rubbings: what it weighs. */
export const weigh = (ops: readonly Stroke[]): number =>
  ops.reduce((sum, op) => sum + op.d.length, 0);

/**
 * The points of a line or a rubbing, each as [across, down, hard] with nothing left to add up:
 * across and down in millimetres, and hard from 0 to 1.
 */
export function* points(op: Stroke): Generator<[number, number, number]> {
  let x = 0;
  let y = 0;
  for (let i = 0; i + 2 < op.d.length; i += 3) {
    x += op.d[i]!;
    y += op.d[i + 1]!;
    yield [x / UNIT, y / UNIT, op.d[i + 2]! / 100];
  }
}

/**
 * The corners of the box a line or a rubbing lies in, as [left, top, right, bottom], in
 * millimetres.
 */
export function reach(op: Stroke): [number, number, number, number] {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const [x, y] of points(op)) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return [left, top, right, bottom];
}

/**
 * A number for something made now: when, to the millisecond, and a little more that two things made
 * in the same millisecond will not share. It is never less than `after`, the number of the last
 * thing before it.
 */
export const stamp = (now: number, after = 0): number =>
  Math.max(Math.floor(now) * 1024 + Math.floor(Math.random() * 1024), after + 1);

/** Puts what one visitor has done to a page in the order they did it. */
export const inOrder = (ops: Stroke[]): Stroke[] => ops.sort((a, b) => a.i - b.i);
