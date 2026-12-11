/**
 * How a leaf of the visitors' book lies as it is turned. A leaf is a sheet of
 * paper and bends like one. It is fastened along the spine and goes over from
 * the right to the left: the edge that is held goes first and the paper by
 * the spine follows it, so that half way over the leaf stands in an arch. Its
 * length from the spine to its edge never changes: it is laid out along its
 * own curve, a step at a time.
 *
 * Nothing here draws anything: it is the arithmetic, for whatever draws the
 * book and for whatever says how far a leaf has to be over for its edge to be
 * under a finger.
 */
import { NOTEBOOK } from "../scene/plan.ts";

const { wide: W, long: L } = NOTEBOOK;

/** How finely a leaf is cut up to be bent: across it, and along the spine. */
export const ACROSS = 22;
export const ALONG = 12;
/**
 * How much sooner the end of a leaf that leads is over than its middle, at the most, as a share of
 * the whole way.
 */
const LEADS = 0.42;
/**
 * How much the paper by the spine lags the edge that is held: at 1 not at all, and the leaf goes
 * over flat as a board.
 */
const LAG = 1.9;
/**
 * The rise of the paper where it comes out of the binding, in metres, and how far from the spine it
 * is highest.
 */
const GUTTER = { rise: 0.0011, at: 0.009 };
/**
 * How far over a line of a leaf is before the foot of it starts down, from the paper it lay on to
 * the paper it is going to lie on, which in a book open near its beginning is a good deal lower.
 * Not before: until then the paper by the spine still leans over the leaves it has left, and has
 * them under it.
 */
const DROPS = 0.7;
/**
 * How high above the desk the line is that the cover turns about, and whatever lies flat against
 * the cover with it.
 */
const PIVOT = (NOTEBOOK.shut + NOTEBOOK.opened) / 2;

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => {
  const c = clamp(t);
  return c * c * (3 - 2 * c);
};

/**
 * How far over one line of a sheet is, across it at `along` of the way down the spine, from 0, its
 * top, to 1, when the sheet is `turn` over and `lead` says which end of it leads.
 */
export const overAt = (turn: number, lead: number, along: number): number =>
  clamp(turn + lead * (along - 0.5) * LEADS * Math.sin(Math.PI * clamp(turn)));

/**
 * Which way the sheet runs at `share` of the way from the spine to its edge, as an angle up from
 * lying on the right, when that line of it is `over`.
 */
function angleAt(over: number, share: number): number {
  const spine = over ** LAG;
  const edge = 1 - (1 - over) ** LAG;
  return Math.PI * (spine + (edge - spine) * share ** 1.25);
}

/**
 * Lays a sheet out as it is `turn` of the way over, from 0, lying on the right, to 1, lying on the
 * left: into `position`, as a row of points for each step along the spine, each point three
 * numbers. `lead` is which end of it leads, from -1, its top, to 1, its bottom. A `stiff` sheet is
 * a board, which does not bend. `right` and `left` are how high it lies at rest on either side, in
 * metres.
 */
export function bend(
  position: Float32Array,
  turn: number,
  lead: number,
  stiff: boolean,
  right: number,
  left: number,
): void {
  const step = W / ACROSS;
  if (stiff) {
    // A board, and whatever lies flat against it, goes over as one thing about one line: so that
    // nothing of it passes through anything else of it on the way. It ends as high as it should, by
    // a hair's breadth of slip.
    const part = smooth(turn);
    const angle = Math.PI * part;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const off = right - PIVOT;
    const slip = (left - (2 * PIVOT - right)) * part;
    for (let j = 0; j <= ALONG; j++) {
      for (let i = 0; i <= ACROSS; i++) {
        const at = (j * (ACROSS + 1) + i) * 3;
        const reach = i * step;
        position[at] = reach * cos - off * sin;
        position[at + 1] = PIVOT + reach * sin + off * cos + slip;
        position[at + 2] = (j / ALONG - 0.5) * L;
      }
    }
    return;
  }
  for (let j = 0; j <= ALONG; j++) {
    const along = j / ALONG;
    const z = (along - 0.5) * L;
    const over = overAt(turn, lead, along);
    const flat = 1 - Math.sin(Math.PI * over);
    let x = 0;
    let y = right + (left - right) * smooth((over - DROPS) / (1 - DROPS));
    for (let i = 0; i <= ACROSS; i++) {
      if (i) {
        const angle = angleAt(over, (i - 0.5) / ACROSS);
        x += Math.cos(angle) * step;
        y += Math.sin(angle) * step;
      }
      const s = (i * step) / GUTTER.at;
      const at = (j * (ACROSS + 1) + i) * 3;
      position[at] = x;
      position[at + 1] = y + GUTTER.rise * s * Math.exp(1 - s) * flat;
      position[at + 2] = z;
    }
  }
}

/**
 * Where the edge of a leaf is, along a line of it that is `over`: how far across the book, in
 * metres from the spine and to the right of it, and how far above where the leaf is fastened.
 */
export function edgeAt(over: number): [across: number, above: number] {
  const step = W / ACROSS;
  const turned = clamp(over);
  let x = 0;
  let y = 0;
  for (let i = 1; i <= ACROSS; i++) {
    const angle = angleAt(turned, (i - 0.5) / ACROSS);
    x += Math.cos(angle) * step;
    y += Math.sin(angle) * step;
  }
  return [x, y];
}

/**
 * Something that only ever goes down as what it is given goes from 0 to 1, turned about: what it
 * has to be given to come to `wanted`.
 */
function solve(falling: (t: number) => number, wanted: number): number {
  let low = 0;
  let high = 1;
  for (let i = 0; i < 22; i++) {
    const middle = (low + high) / 2;
    if (falling(middle) > wanted) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return (low + high) / 2;
}

/**
 * How far over a line of a leaf has to be for its edge to be `across` metres to the right of the
 * spine.
 */
export const overFor = (across: number): number => solve((over) => edgeAt(over)[0], across);

/**
 * How far over a leaf has to be, whose `lead` says which end of it leads, for the line of it at
 * `along` to be `over`: `overAt`, turned about.
 */
export const turnFor = (over: number, lead: number, along: number): number =>
  solve((turn) => -overAt(turn, lead, along), -clamp(over));
