/**
 * What the whiteboard on the shelf keeps count of: a number that is read now
 * and then, on one day or another, and how it has gone since the first of
 * them: and where it is meant to get to, if it is meant to get anywhere.
 * This works out the chart that is drawn of it (see `whiteboard.ts`): which
 * months go along the bottom, how high the side goes and where it is marked,
 * where each reading is, and where what is made for is.
 */

/**
 * What is kept count of: what the chart of it is called; what the number is, which is written
 * smaller beside that; what it is making for, if anything; and each reading of it, as the day it
 * was read on ("2026-08-15"), or the month alone ("2026-08"), which stands for the first day of it,
 * and what it was, in that order. They are taken as the site gives them, from the log it keeps (see
 * `src/elo.ts`), and looked over here.
 */
export interface Tracked {
  title: string;
  subtitle?: string | null;
  goal?: number | null;
  readings: readonly (readonly (string | number)[])[];
}

export interface Charted {
  /**
   * The months along the bottom, every one from the first reading to the last: what each is called,
   * and the year it is in.
   */
  months: { name: string; year: number }[];
  /** How high the side goes, from nothing, and how far apart the marks on it are. */
  top: number;
  step: number;
  /**
   * The readings, earliest first: how many months each is along from the first of the months, and
   * how far into its own month, as a share of that; how far up the side it is, as a share of it;
   * and what was read.
   */
  points: { along: number; up: number; value: number }[];
  /** What it is making for, if it is making for anything: what, and how far up the side that is. */
  goal: { value: number; up: number } | null;
  /** The years it covers, as they are written at the head of it: "2026", or "2026-27". */
  years: string;
}

const NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * A round number to mark the side of a chart by, that puts about five marks on it up to `most`:
 * one, two, two and a half or five, times ten to some power.
 */
function round(most: number): number {
  const rough = most / 5;
  const tens = 10 ** Math.floor(Math.log10(rough));
  const share = rough / tens;
  return (share <= 1 ? 1 : share <= 2 ? 2 : share <= 2.5 ? 2.5 : share <= 5 ? 5 : 10) * tens;
}

/**
 * How many days there are in a month, which is counted from the first month of the year nothing.
 */
const daysIn = (month: number) =>
  new Date(Date.UTC(Math.floor(month / 12), (month % 12) + 1, 0)).getUTCDate();

/**
 * The chart of some readings: or null, if none of them can be read. A reading that is not a day, or
 * a month, and a number is left out; of two for one day the later given is kept; and they are put
 * in order. `goal` is what they are making for, if they are making for anything: the side then goes
 * at least as high as that.
 */
export function charted(readings: Tracked["readings"], goal?: number | null): Charted | null {
  // Each is kept by the day it was read on: with its month, how far through that month the day is,
  // and what was read.
  const read = new Map<number, { month: number; through: number; value: number }>();
  for (const reading of Array.isArray(readings) ? readings : []) {
    if (!Array.isArray(reading)) {
      continue;
    }
    const [day, value] = reading as [unknown, unknown];
    const said = typeof day === "string" ? /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(day) : null;
    if (!said || typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      continue;
    }
    const year = Number(said[1]);
    const ofYear = Number(said[2]);
    if (ofYear < 1 || ofYear > 12) {
      continue;
    }
    const month = year * 12 + ofYear - 1;
    const days = daysIn(month);
    const of = said[3] === undefined ? 1 : Number(said[3]);
    if (of < 1 || of > days) {
      continue;
    }
    read.set(month * 32 + of, { month, through: (of - 1) / days, value });
  }
  if (!read.size) {
    return null;
  }
  const when = [...read.keys()].sort((a, b) => a - b).map((day) => read.get(day)!);
  const first = when[0]!.month;
  const last = when.at(-1)!;
  // The side goes a little higher than the highest of them, to the next mark: there is room over it
  // to write what it was. But with something to make for, it goes as high as that and no higher,
  // until that has been passed: what is made for is the top of the chart for as long as it is
  // ahead.
  const sought = typeof goal === "number" && Number.isFinite(goal) && goal > 0 ? goal : null;
  const highest = Math.max(...when.map((reading) => reading.value));
  const most = sought !== null && highest <= sought ? sought : highest * 1.1;
  const step = most > 0 ? round(most) : 20;
  const top = step * Math.max(1, Math.ceil(most / step - 1e-9));
  // The months go on to the end of the one the last reading was in, unless it was read on the first
  // day of it. And one reading is not much of a chart: it is given the month after as well, to have
  // somewhere to go.
  const months = Array.from(
    { length: Math.max(2, last.month - first + (last.through > 0 ? 2 : 1)) },
    (_, i) => ({ name: NAMES[(first + i) % 12]!, year: Math.floor((first + i) / 12) }),
  );
  const from = Math.floor(first / 12);
  const to = Math.floor(last.month / 12);
  return {
    months,
    top,
    step,
    points: when.map(({ month, through, value }) => ({
      along: month - first + through,
      up: value / top,
      value,
    })),
    goal: sought === null ? null : { value: sought, up: sought / top },
    years:
      from === to
        ? `${from}`
        : Math.floor(from / 100) === Math.floor(to / 100)
          ? `${from}-${String(to % 100).padStart(2, "0")}`
          : `${from}-${to}`,
  };
}

/**
 * A place on the board's picture, across it and down it; and a part of the picture that something
 * takes up: its left, its top, its right and its bottom.
 */
export type Point = [number, number];
export type Box = [number, number, number, number];

const meet = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
/** Whether a place is in a part of the picture, or within so far of it, across and down. */
const by = ([x, y]: Point, box: Box, across: number, down = across) =>
  x > box[0] - across && x < box[2] + across && y > box[1] - down && y < box[3] + down;

/**
 * How many pixels across the board's picture everything here is measured for: a picture of another
 * size has so many of its own to each of them.
 */
export const ACROSS = 1408;

/**
 * Where on the board's picture the chart goes: how many of the picture's pixels there are to one of
 * those it is measured in; the corner its two sides meet at; how far across the bottom one goes,
 * and how far up the board the other; and how far up anything may be written beside a reading,
 * which is to under what the chart is called.
 */
export interface Frame {
  k: number;
  corner: Point;
  right: number;
  top: number;
  ceiling: number;
}
export const framed = (w: number, h: number): Frame => ({
  k: w / ACROSS,
  corner: [w * 0.158, h * 0.842],
  right: w * 0.945,
  top: h * 0.262,
  ceiling: h * 0.205,
});

/**
 * What a reading was, written by it: which reading, what is written, how large, where it begins and
 * the line it stands on, how long it comes out, and the part of the picture it takes up.
 */
export interface Written {
  of: number;
  says: string;
  size: number;
  at: Point;
  wide: number;
  box: Box;
}

/** A chart as it is laid out on the board: where everything on it goes. */
export interface Laid {
  /**
   * Where along the bottom so many months from the first is, and where up the side a share of the
   * way up it is.
   */
  across: (along: number) => number;
  up: (share: number) => number;
  /** Of the months along the bottom, every so many are named; and every so many have a mark. */
  every: number;
  notch: number;
  /**
   * How far down the picture the line of what is made for is, if anything is; and whether the side
   * has a mark at that height already, which says what it is.
   */
  sought: number | null;
  marked: boolean;
  /** The parts of the picture that line takes up, and the flag at the end of it. */
  barred: Box[];
  /**
   * Where each reading is; which of them have a spot, which is not all of them where they come
   * thick; and how large a spot is, as a share of its full size.
   */
  spots: Point[];
  dots: number[];
  spot: number;
  /**
   * What the last reading was, which is written larger than the rest, with a ring round it: the
   * part of the picture it takes up is the ring's. And whether it has that part to itself, as it
   * has unless the readings leave no room anywhere near it.
   */
  last: Written & { clear: boolean };
  /** What the others were: those of them that there is room to say. */
  said: Written[];
}

/**
 * Lays a chart out on the board. `span` says how long something comes out, written at a size.
 *
 * Nothing on it is written over anything else. What a reading was is written over it and to the
 * left, where there is room there, since that is clear of a line that is going up; and if not
 * there, in one of the other places round its spot. Where the readings come so close together that
 * there is no room by one at all, what it was is left to be read off the side. The last is always
 * said, and is found its place before the rest.
 */
export function laid(
  chart: Charted,
  { k, corner, right, top, ceiling }: Frame,
  span: (says: string, size: number) => number,
): Laid {
  // The first of the months stands well clear of the side, to leave room beside its reading for
  // what that was: most of a month's width, or as much as it takes to write that in, where the
  // months are narrower than that.
  const months = chart.months.length;
  const size = 72 * k;
  const needed = Math.min(170 * k, span(`${chart.points[0]!.value}`, size) + 46 * k);
  const lead = Math.max(needed, ((right - corner[0] - 56 * k) / (months - 1 + 1.3)) * 0.85);
  const apart = (right - corner[0] - 56 * k - lead) / (months - 1 + 0.45);
  const start = corner[0] + lead;
  const across = (along: number) => start + along * apart;
  const up = (share: number) => corner[1] - share * (corner[1] - top - 52 * k);
  // Where there are a great many months, not all of them are named: every second, or third, or so
  // on, by a number that goes into a year, so that the same months are named in every year. And
  // where there are more than there is room to mark, not all of them are marked.
  const every = [1, 2, 3, 4, 6, 12, 24, 36, 60].find((step) => (months - 1) / step < 7) ?? 120;
  const notch = months <= 40 ? 1 : months <= 120 ? Math.min(every, 3) : every;
  const sought = chart.goal ? up(chart.goal.up) : null;
  const marked =
    !!chart.goal &&
    Math.abs(chart.goal.value / chart.step - Math.round(chart.goal.value / chart.step)) < 1e-6;
  const barred: Box[] =
    sought === null
      ? []
      : [
          [corner[0], sought - 13 * k, right - 84 * k, sought + 13 * k],
          [right - 72 * k, sought - 106 * k, right + 4 * k, sought + 16 * k],
        ];

  const spots = chart.points.map(({ along, up: share }): Point => [across(along), up(share)]);
  const end = spots.length - 1;
  const [ex, ey] = spots[end]!;
  // The spots are smaller where the readings come thick, and a reading that is all but on top of
  // the one before it has none, so that they stay spots and do not run into a rope. The last always
  // has one.
  const thick = end > 0 ? (ex - spots[0]![0]) / end : Infinity;
  const spot = Math.min(1, Math.max(0.56, thick / (52 * k)));
  const room = 29 * k * spot;
  const dots: number[] = [];
  spots.forEach(([x, y], i) => {
    const before = dots.length ? spots[dots.at(-1)!]! : null;
    if (
      i === end ||
      ((!before || Math.hypot(x - before[0], y - before[1]) >= room) &&
        Math.hypot(ex - x, ey - y) >= room)
    ) {
      dots.push(i);
    }
  });

  // The line, as places along it: what is written is kept clear of every one of them.
  const run: Point[] = spots.flatMap(([x0, y0], i): Point[] => {
    const next = spots[i + 1];
    if (!next) {
      return [[x0, y0]];
    }
    const steps = Math.max(1, Math.ceil(Math.hypot(next[0] - x0, next[1] - y0) / (8 * k)));
    return Array.from({ length: steps }, (_, step): Point => [
      x0 + ((next[0] - x0) * step) / steps,
      y0 + ((next[1] - y0) * step) / steps,
    ]);
  });
  const taken: Box[] = [...barred];
  /**
   * How much is wrong with writing something in a part of the picture: nothing, if it is inside the
   * chart's two sides and has nothing else in it.
   */
  const wrong = (box: Box) =>
    (box[0] > corner[0] + 18 * k &&
    box[2] < right + 10 * k &&
    box[1] > ceiling &&
    box[3] < corner[1] - 16 * k
      ? 0
      : 500) +
    60 * taken.filter((other) => meet(box, other)).length +
    8 * dots.filter((dot) => by(spots[dot]!, box, 20 * k, 19 * k)).length +
    run.filter((place) => by(place, box, 9 * k)).length;

  // The last: its ring is tried over its spot and to the left, then in the other places round the
  // spot, and then in the same places further off. Each is given by the middle of the ring, which
  // is moved in from the chart's sides if it would go over one. If there is room in none of them,
  // it goes wherever on the chart there is room for it, as near its spot as that is: and only if
  // there is none anywhere, where the least is in its way.
  const large = 96 * k;
  const most = `${chart.points[end]!.value}`;
  const length = span(most, large);
  const rx = length / 2 + 44 * k;
  const ry = large * 0.52 + 8 * k;
  const beside = length / 2 + 26 * k;
  const ring = ([cx, cy]: Point): Box => [cx - rx, cy - ry, cx + rx, cy + ry];
  const rings = (
    [
      [ex - beside, ey - 88 * k],
      [ex, ey - 102 * k],
      [ex + beside, ey - 88 * k],
      [ex - beside, ey + 106 * k],
      [ex, ey + 120 * k],
      [ex + beside, ey + 106 * k],
      [ex - rx - 26 * k, ey],
      [ex + rx + 26 * k, ey],
      [ex - beside - 90 * k, ey - 88 * k],
      [ex - beside - 90 * k, ey + 106 * k],
      [ex - beside, ey - 164 * k],
      [ex, ey - 178 * k],
      [ex + beside, ey - 164 * k],
      [ex - beside, ey + 182 * k],
      [ex, ey + 196 * k],
      [ex + beside, ey + 182 * k],
      [ex - rx - 110 * k, ey],
      [ex - beside - 190 * k, ey - 120 * k],
      [ex - beside - 190 * k, ey + 138 * k],
      [ex - beside - 90 * k, ey - 240 * k],
      [ex - beside - 90 * k, ey + 258 * k],
    ] as Point[]
  ).map(([cx, cy]): Point => [
    Math.min(right + 8 * k - rx, Math.max(corner[0] + 20 * k + rx, cx)),
    cy,
  ]);
  const faults = rings.map((middle) => wrong(ring(middle)));
  let least = Math.min(...faults);
  let middle = rings[faults.indexOf(least)]!;
  if (least > 0) {
    const anywhere: Point[] = [];
    for (let cy = ceiling + ry + 2 * k; cy < corner[1] - 16 * k - ry; cy += 22 * k) {
      for (let cx = corner[0] + 20 * k + rx; cx < right + 8 * k - rx; cx += 26 * k) {
        anywhere.push([cx, cy]);
      }
    }
    const far = ([cx, cy]: Point) => Math.hypot(cx - ex, cy - ey);
    const found = anywhere.sort((a, b) => far(a) - far(b)).find((place) => !wrong(ring(place)));
    if (found) {
      [middle, least] = [found, 0];
    }
  }
  const last = {
    of: end,
    says: most,
    size: large,
    at: [middle[0] - length / 2, middle[1] + large * 0.27] as Point,
    wide: length,
    box: ring(middle),
    clear: least === 0,
  };
  taken.push(last.box);

  // And the rest, from the first: each where there is room for it, if there is any, and none within
  // a little way of the one before, nor of the last, which says nearly the same.
  const said: Written[] = [];
  let was = -Infinity;
  for (const dot of dots) {
    const [x, y] = spots[dot]!;
    if (dot === end || x - was < 150 * k || ex - x < 170 * k) {
      continue;
    }
    const says = `${chart.points[dot]!.value}`;
    const wide = span(says, size);
    const box = ([left, line]: Point): Box => [
      left - 6 * k,
      line - size * 0.74,
      left + wide + 6 * k,
      line + size * 0.14,
    ];
    const at = (
      [
        [x - 20 * k - wide, y - 34 * k],
        [x + 22 * k, y - 34 * k],
        [x - wide / 2, y - 46 * k],
        [x + 24 * k, y + 80 * k],
        [x - 22 * k - wide, y + 80 * k],
        [x - wide / 2, y + 94 * k],
      ] as Point[]
    ).find((place) => !wrong(box(place)));
    if (!at) {
      continue;
    }
    was = x;
    said.push({ of: dot, says, size, at, wide, box: box(at) });
    taken.push(box(at));
  }
  return { across, up, every, notch, sought, marked, barred, spots, dots, spot, last, said };
}
