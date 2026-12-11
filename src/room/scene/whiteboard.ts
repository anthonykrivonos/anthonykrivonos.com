/**
 * The whiteboard on the shelf over the desk: a small one in a frame of
 * aluminium, stood on the shelf with its top leant against the wall. On it,
 * in marker and by hand, is a chart of something that is kept count of from
 * one day to another (see `charted.ts`): how it has gone, with each reading
 * marked and what it was written beside it, and what it is making for as a
 * line across the top, with a flag at the end of it.
 *
 * It is drawn as a marker draws. Its lines are no straighter than a hand
 * makes them, as broad as the marker's tip and round at their ends; the ink
 * is thin in streaks where the tip was going dry, and darker where it first
 * touched the board; and the board has the grey on it of what was wiped off
 * it before. What is written on it is in the hand the note on the monitor is
 * written in, and is put there when that hand has come: until then it is a
 * chart with nothing written on it.
 */
import {
  CanvasTexture,
  Color,
  Group,
  MeshStandardMaterial,
  SRGBColorSpace,
  type Object3D,
} from "three";
import {
  ACROSS,
  charted,
  framed,
  laid,
  type Charted,
  type Point,
  type Tracked,
} from "./charted.ts";
import { metal, plain, plastic } from "./materials.ts";
import { beacon, box, panel, type Beacon } from "./parts.ts";
import { BOARD, ROOM, SHELF } from "./plan.ts";
import { random } from "./textures.ts";

export interface Whiteboard {
  /** The sign that it can be gone up to. */
  sign: Beacon;
  /** Writes on it what is to be written, in a hand, which is a family of type. */
  write: (hand: string) => void;
}

declare const ROOM_BOARD: Tracked | null | undefined;
/** What the site has said is kept count of on it, if it has said. */
const TRACKED = typeof ROOM_BOARD === "object" && ROOM_BOARD ? ROOM_BOARD : null;

type Pen = CanvasRenderingContext2D;

/**
 * How broad its frame is, seen from in front, in metres; and how much light the board gives back of
 * its own accord.
 */
const BAR = 0.009;
const GIVEN = 0.11;
/**
 * The markers there are to draw on it with. Its picture has as many pixels across as its chart is
 * laid out for (see `charted.ts`).
 */
const INK = { black: "#1e2026", red: "#c9271f", blue: "#1f4db3" } as const;

/**
 * The way a hand takes a marker through some points: not straight, but in two slow waves, out of
 * step with one another.
 */
function byHand(points: readonly Point[], rand: () => number, wobble: number): Point[] {
  const way: Point[] = [];
  const a = rand() * 6.28;
  const b = rand() * 6.28;
  const long = 110 + rand() * 90;
  const short = 33 + rand() * 24;
  let gone = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[i + 1]!;
    const far = Math.hypot(x1 - x0, y1 - y0) || 1;
    const steps = Math.max(1, Math.ceil(far / 6));
    const nx = -(y1 - y0) / far;
    const ny = (x1 - x0) / far;
    for (let step = i ? 1 : 0; step <= steps; step++) {
      const t = step / steps;
      const along = gone + far * t;
      const off =
        wobble *
        (0.7 * Math.sin((along / long) * 6.28 + a) + 0.3 * Math.sin((along / short) * 6.28 + b));
      way.push([x0 + (x1 - x0) * t + nx * off, y0 + (y1 - y0) * t + ny * off]);
    }
    gone += far;
  }
  return way;
}

/** A line in marker, through some points. */
function line(
  ink: Pen,
  points: readonly Point[],
  colour: string,
  wide: number,
  rand: () => number,
  wobble = wide * 0.17,
) {
  const way = byHand(points, rand, wobble);
  const trace = (shift: number) => {
    ink.beginPath();
    way.forEach(([x, y], i) =>
      i ? ink.lineTo(x + shift, y + shift * 0.6) : ink.moveTo(x + shift, y + shift * 0.6),
    );
  };
  ink.save();
  ink.lineCap = ink.lineJoin = "round";
  ink.strokeStyle = ink.fillStyle = colour;
  ink.globalAlpha = 0.9;
  ink.lineWidth = wide;
  trace(0);
  ink.stroke();
  // Where its tip first touched the board it left more.
  ink.globalAlpha = 0.3;
  ink.beginPath();
  ink.arc(way[0]![0], way[0]![1], wide * 0.5, 0, 6.3);
  ink.fill();
  // And along the way, where it was going dry, less: in streaks.
  ink.globalCompositeOperation = "destination-out";
  for (let streak = 0; streak < 3; streak++) {
    ink.globalAlpha = 0.14 + rand() * 0.2;
    ink.lineWidth = wide * (0.07 + rand() * 0.07);
    ink.setLineDash([24 + rand() * 90, 16 + rand() * 70]);
    ink.lineDashOffset = rand() * 120;
    trace((rand() - 0.5) * wide * 0.6);
    ink.stroke();
  }
  ink.restore();
}

/**
 * Something written in marker: with its left end, its middle or its right end at a place, on a line
 * that is not quite level. Says how wide it came out.
 */
function word(
  ink: Pen,
  text: string,
  [x, y]: Point,
  size: number,
  colour: string,
  hand: string,
  rand: () => number,
  align: CanvasTextAlign = "left",
): number {
  ink.save();
  ink.translate(x, y);
  ink.rotate((rand() - 0.5) * 0.05);
  ink.font = `600 ${Math.round(size)}px ${hand}`;
  ink.textAlign = align;
  ink.textBaseline = "alphabetic";
  ink.fillStyle = ink.strokeStyle = colour;
  ink.lineJoin = ink.lineCap = "round";
  // A marker's tip is broader than a pen's: the letters are filled out to it.
  ink.lineWidth = size * 0.04;
  ink.globalAlpha = 0.9;
  ink.fillText(text, 0, 0);
  ink.strokeText(text, 0, 0);
  const wide = ink.measureText(text).width;
  ink.restore();
  return wide;
}

/**
 * A ring drawn round a place, as a hand rings something: once round and a little more, and not
 * closing on itself.
 */
function ringed(
  ink: Pen,
  [x, y]: Point,
  [rx, ry]: Point,
  colour: string,
  wide: number,
  rand: () => number,
) {
  const from = -2.5 + rand() * 0.4;
  const round: Point[] = [];
  for (let i = 0; i <= 44; i++) {
    const turn = from + (i / 44) * 6.9;
    const out = 1 + 0.06 * (i / 44) - 0.03 * Math.sin(turn * 2 + 1);
    round.push([x + Math.cos(turn) * rx * out, y + Math.sin(turn) * ry * out]);
  }
  line(ink, round, colour, wide, rand, wide * 0.08);
}

/**
 * The board as it is with nothing on it: white, glossier some ways than others, and grey where a
 * great deal has been wiped off it.
 */
function wiped(ctx: Pen, w: number, h: number, rand: () => number) {
  ctx.fillStyle = "#f5f6f3";
  ctx.fillRect(0, 0, w, h);
  const sheen = ctx.createLinearGradient(0, 0, w, h);
  sheen.addColorStop(0, "rgba(255, 255, 255, 0.55)");
  sheen.addColorStop(0.55, "rgba(255, 255, 255, 0)");
  sheen.addColorStop(1, "rgba(198, 205, 212, 0.26)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);
  // The sweeps of the eraser, each of which left a little of what it took off: broad, soft at their
  // edges, and one over another.
  ctx.lineCap = "round";
  for (let sweep = 0; sweep < 11; sweep++) {
    const x = w * (0.08 + rand() * 0.84);
    const y = h * (0.12 + rand() * 0.76);
    const reach = w * (0.12 + rand() * 0.2);
    const tilt = (rand() - 0.5) * 1.3;
    const bow = (rand() - 0.5) * 90;
    const [dx, dy] = [Math.cos(tilt) * reach, Math.sin(tilt) * reach];
    const broad = 46 + rand() * 70;
    for (let soft = 0; soft < 4; soft++) {
      ctx.strokeStyle = `rgba(62, 70, 96, ${0.007 + rand() * 0.004})`;
      ctx.lineWidth = broad * (1 - soft * 0.2);
      ctx.beginPath();
      ctx.moveTo(x - dx, y - dy);
      ctx.quadraticCurveTo(x - dy * 0.2, y + bow, x + dx, y + dy);
      ctx.stroke();
    }
  }
  // And what was under them, of which there is the ghost of a line or two.
  for (let ghost = 0; ghost < 5; ghost++) {
    const x = w * (0.15 + rand() * 0.7);
    const y = h * (0.25 + rand() * 0.6);
    ctx.strokeStyle = `rgba(40, 52, 120, ${0.022 + rand() * 0.02})`;
    ctx.lineWidth = 7 + rand() * 4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(
      x + 60 + rand() * 80,
      y - 70 * rand(),
      x + 120 + rand() * 60,
      y + 50 * (rand() - 0.5),
      x + 190 + rand() * 120,
      y - 90 * rand(),
    );
    ctx.stroke();
  }
}

/**
 * Draws the chart on the board. Its ink is laid on a sheet of its own first, so that a marker going
 * dry takes ink off what it has drawn and nothing off the board. Without a `hand` nothing is
 * written on it. `under` is what the number is, if the board is to say: it is written smaller,
 * across from what the chart is called.
 */
function drawn(ctx: Pen, chart: Charted, title: string, under: string | null, hand: string | null) {
  const { width: w, height: h } = ctx.canvas;
  const rand = random(4127);
  const frame = framed(w, h);
  const { k, corner, right, top } = frame;
  const tip = 10.5 * k;
  wiped(ctx, w, h, random(977));
  const ink = Object.assign(document.createElement("canvas"), { width: w, height: h }).getContext(
    "2d",
  )!;
  /**
   * How long something comes out, written at a size in the hand: or about how long it will, until
   * the hand has come, so that the chart is drawn then as near as may be where it will be when it
   * is written on.
   */
  const span = (says: string, size: number) => {
    if (!hand) {
      return says.length * size * 0.45;
    }
    ink.save();
    ink.font = `600 ${Math.round(size)}px ${hand}`;
    const wide = ink.measureText(says).width;
    ink.restore();
    return wide;
  };
  // Where everything on the chart goes is worked out before any of it is drawn (see `laid`).
  const { across, up, every, notch, sought, marked, spots, dots, spot, last, said } = laid(
    chart,
    frame,
    span,
  );
  // And what goes over all of it: what it is a chart of, and across from that, what the number is,
  // if that is to be said, or else the year, or the years. Both are written smaller if they would
  // not go on one line as they are; and if they would not go on one even so, what the chart is
  // called has the line to itself.
  const head: Point = [w * 0.058, h * 0.165];
  const reach = w * 0.95 - head[0];
  const beside = under ?? chart.years;
  const sizes = [126 * k, (under ? 76 : 84) * k] as const;
  const both = (reach - 64 * k) / (span(title, sizes[0]) + span(beside, sizes[1]));
  const shared = both >= 0.7;
  const fit = Math.min(1, shared ? both : reach / span(title, sizes[0]));

  // Its two sides: each drawn in one go, past the corner at one end and to an arrow's head at the
  // other.
  line(
    ink,
    [
      [corner[0] - 4 * k, top - 8 * k],
      [corner[0] + 3 * k, corner[1] + 16 * k],
    ],
    INK.black,
    tip,
    rand,
  );
  line(
    ink,
    [
      [corner[0] - 18 * k, corner[1] - 2 * k],
      [right, corner[1] + 5 * k],
    ],
    INK.black,
    tip,
    rand,
  );
  line(
    ink,
    [
      [corner[0] - 22 * k, top + 22 * k],
      [corner[0] - 4 * k, top - 10 * k],
      [corner[0] + 17 * k, top + 20 * k],
    ],
    INK.black,
    tip * 0.9,
    rand,
    0.6 * k,
  );
  line(
    ink,
    [
      [right - 30 * k, corner[1] - 16 * k],
      [right + 2 * k, corner[1] + 5 * k],
      [right - 27 * k, corner[1] + 25 * k],
    ],
    INK.black,
    tip * 0.9,
    rand,
    0.6 * k,
  );

  // The marks up the side, and along the bottom: and by each, what it stands for.
  const small = 60 * k;
  for (let mark = 1; mark * chart.step <= chart.top + 1e-9; mark++) {
    const y = up((mark * chart.step) / chart.top);
    line(
      ink,
      [
        [corner[0] - 15 * k, y + rand() * 3 * k],
        [corner[0] + 13 * k, y - rand() * 3 * k],
      ],
      INK.black,
      tip * 0.8,
      rand,
      0.5 * k,
    );
    // A mark that what is made for comes close by, without being it, gives up its place to that.
    if (hand && (sought === null || marked || Math.abs(y - sought) > small * 0.85)) {
      word(
        ink,
        `${+(mark * chart.step).toFixed(2)}`,
        [corner[0] - 30 * k, y + small * 0.3],
        small,
        INK.black,
        hand,
        rand,
        "right",
      );
    }
  }
  let dated = !under && shared ? chart.months[0]!.year : NaN;
  chart.months.forEach(({ name, year }, i) => {
    const x = across(i);
    if (i % notch === 0) {
      line(
        ink,
        [
          [x + rand() * 3 * k, corner[1] - 12 * k],
          [x - rand() * 3 * k, corner[1] + 15 * k],
        ],
        INK.black,
        tip * 0.8,
        rand,
        0.5 * k,
      );
    }
    if (!hand || i % every) {
      return;
    }
    word(ink, name, [x, corner[1] + 72 * k], small, INK.black, hand, rand, "center");
    // A year is said under the first of its months that is named: but not the year the chart begins
    // in, where the years are said at the head of it.
    if (year !== dated) {
      word(
        ink,
        `'${String(year % 100).padStart(2, "0")}`,
        [x, corner[1] + 122 * k],
        small * 0.8,
        INK.blue,
        hand,
        rand,
        "center",
      );
    }
    dated = year;
  });

  // What it is making for is a line of dashes across the chart, with a flag where it ends: the
  // readings are drawn over it afterwards. If the side has no mark at that height, what it is, is
  // written there.
  if (sought !== null) {
    const pole = right - 62 * k;
    const to = pole - 22 * k;
    for (let x = corner[0] + 30 * k; x < to - 12 * k; x += 76 * k) {
      line(
        ink,
        [
          [x, sought + (rand() - 0.5) * 5 * k],
          [Math.min(to, x + 44 * k), sought + (rand() - 0.5) * 5 * k],
        ],
        INK.blue,
        tip * 0.78,
        rand,
        0.5 * k,
      );
    }
    const flag: Point[] = [
      [pole + 1 * k, sought - 96 * k],
      [pole + 62 * k, sought - 74 * k],
      [pole + 2 * k, sought - 50 * k],
    ];
    ink.save();
    ink.fillStyle = INK.red;
    ink.globalAlpha = 0.86;
    ink.beginPath();
    flag.forEach(([x, y], i) => (i ? ink.lineTo(x, y) : ink.moveTo(x, y)));
    ink.fill();
    ink.restore();
    line(ink, [...flag, flag[0]!], INK.red, tip * 0.7, rand, 0.5 * k);
    line(
      ink,
      [
        [pole + 3 * k, sought + 12 * k],
        [pole - 1 * k, sought - 100 * k],
      ],
      INK.black,
      tip * 0.85,
      rand,
      0.6 * k,
    );
    if (hand && !marked) {
      word(
        ink,
        `${chart.goal!.value}`,
        [corner[0] - 30 * k, sought + small * 0.3],
        small,
        INK.blue,
        hand,
        rand,
        "right",
      );
    }
  }

  // How it has gone: a line from each reading to the next, in red, and a spot at each that has one.
  if (spots.length > 1) {
    line(ink, spots, INK.red, tip * 1.25, rand, 2.2 * k);
  }
  for (const dot of dots) {
    const [x, y] = spots[dot]!;
    ink.save();
    ink.fillStyle = INK.red;
    ink.globalAlpha = 0.93;
    ink.beginPath();
    ink.ellipse(
      x + (rand() - 0.5) * 3 * k,
      y + (rand() - 0.5) * 3 * k,
      17 * k * spot,
      15.5 * k * spot,
      rand() * 3,
      0,
      6.3,
    );
    ink.fill();
    ink.restore();
  }
  if (hand) {
    // What the last reading was, with a ring round it; and what the others were, of those there is
    // room to say.
    word(ink, last.says, last.at, last.size, INK.red, hand, rand);
    ringed(
      ink,
      [last.at[0] + last.wide / 2, last.at[1] - last.size * 0.27],
      [last.wide * 0.5 + 34 * k, last.size * 0.52],
      INK.blue,
      tip * 0.85,
      rand,
    );
    for (const reading of said) {
      word(ink, reading.says, reading.at, reading.size, INK.blue, hand, rand);
    }
    // And over all of it, what it is a chart of, with a line under that, and what goes across from
    // it.
    const long = word(ink, title, head, sizes[0] * fit, INK.black, hand, rand);
    line(
      ink,
      [
        [head[0] - 6 * k, head[1] + 30 * k],
        [head[0] + long * 0.5, head[1] + 24 * k],
        [head[0] + long + 14 * k, head[1] + 27 * k],
      ],
      INK.red,
      tip,
      rand,
      1.6 * k,
    );
    if (shared) {
      word(ink, beside, [w * 0.95, h * 0.15], sizes[1] * fit, INK.blue, hand, rand, "right");
    }
  }

  // A marker that has been used a good deal leaves its ink thin all over, in specks: more of them
  // some places than others.
  const dry = random(61);
  ink.save();
  ink.globalCompositeOperation = "destination-out";
  for (let speck = 0; speck < 5200; speck++) {
    ink.globalAlpha = 0.1 + dry() * 0.26;
    ink.fillRect(dry() * w, dry() * h, (1 + dry() * 2.4) * k, (1 + dry() * 5) * k);
  }
  ink.restore();
  ctx.drawImage(ink.canvas, 0, 0);
}

/**
 * Stands the whiteboard on the shelf, with a chart on it of what is kept count of: or does nothing,
 * and says so, if there is nothing to keep count of.
 */
export function whiteboard(scene: Object3D, tracked: Tracked | null = TRACKED): Whiteboard | null {
  const chart = tracked && charted(tracked.readings, tracked.goal);
  if (!tracked || !chart) {
    return null;
  }
  const [wide, tall] = BOARD.size;
  const thick = BOARD.thick;
  // It is made standing up, with the foot of its back at the origin, and leant back from there
  // until its top meets the wall.
  const group = new Group();
  group.position.set(BOARD.x, SHELF.top, ROOM.back + BOARD.foot);
  group.rotation.x = -BOARD.lean;
  scene.add(group);

  const face = Object.assign(document.createElement("canvas"), {
    width: ACROSS,
    height: Math.round((ACROSS * (tall - 2 * BAR)) / (wide - 2 * BAR)),
  }).getContext("2d")!;
  const picture = new CanvasTexture(face.canvas);
  picture.colorSpace = SRGBColorSpace;
  picture.anisotropy = 8;
  drawn(face, chart, tracked.title, tracked.subtitle ?? null, null);

  // The board, which is steel under white enamel, and shines; what backs it; and round it a frame
  // of aluminium, with a cap of plastic at each corner. It is up under the ceiling, where little of
  // the room's light comes, and is white on a white wall: it gives back a little more light than
  // falls on it, to be read by.
  box(group, [wide - 0.004, tall - 0.004, thick - 0.005], plain(0x8b8d8a, 0.9), {
    y: tall / 2,
    z: (thick - 0.005) / 2 + 0.0004,
    radius: 0.001,
  });
  const enamelled = new MeshStandardMaterial({
    map: picture,
    roughness: 0.3,
    metalness: 0,
    envMapIntensity: 0.55,
    emissive: new Color(0xffffff),
    emissiveMap: picture,
    emissiveIntensity: GIVEN,
  });
  panel(group, [wide - 2 * BAR + 0.002, tall - 2 * BAR + 0.002], enamelled, {
    y: tall / 2,
    z: thick - 0.0038,
    shadow: false,
  });
  const aluminium = metal(0xc4c7cb, 0.42);
  const cap = plastic(0x2b2d31, 0.5);
  for (const side of [-1, 1]) {
    box(group, [wide - 0.006, BAR, thick], aluminium, {
      y: tall / 2 + (side * (tall - BAR)) / 2,
      z: thick / 2,
      radius: 0.0016,
    });
    box(group, [BAR, tall - 0.006, thick], aluminium, {
      x: (side * (wide - BAR)) / 2,
      y: tall / 2,
      z: thick / 2,
      radius: 0.0016,
    });
    for (const end of [-1, 1]) {
      box(group, [BAR + 0.005, BAR + 0.005, thick + 0.0012], cap, {
        x: (side * (wide - BAR - 0.004)) / 2,
        y: tall / 2 + (end * (tall - BAR - 0.004)) / 2,
        z: thick / 2,
        radius: 0.0022,
      });
    }
  }

  return {
    // Its sign is in the middle of its face, just clear of it, and faces the room as it does.
    sign: beacon(
      scene,
      { x: BOARD.at[0], y: BOARD.at[1], z: BOARD.at[2] + 0.004, rx: -BOARD.lean },
      0.86,
    ),
    write(hand) {
      drawn(face, chart, tracked.title, tracked.subtitle ?? null, hand);
      picture.needsUpdate = true;
    },
  };
}
