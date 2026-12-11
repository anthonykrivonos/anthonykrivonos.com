/**
 * Where things stand, in metres. Left is -x, up is +y, and the monitor faces +z
 * from the middle of a desk against the back wall. The camera never goes behind
 * `front`, so that wall is not built.
 *
 * The room is laid out after the one in the photograph on the home page: the
 * desk close to a wall on its left, with a window in that wall and a radiator
 * beneath it.
 */
export const ROOM = { left: -1.6, right: 2.9, back: -0.52, front: 3.4, height: 2.5 } as const;

export const DESK_TOP = 0.74;
/** The desk's white top: how far it reaches from the back wall, and from side to side. */
export const DESK = { front: 0.24, half: 0.82 } as const;
/**
 * The shelf that pulls out from under the desk for the keyboard and mouse: its top, and where it
 * reaches.
 */
export const TRAY = { top: 0.625, half: 0.44, back: 0.1, front: 0.53 } as const;

/** The opening in the left wall, along z and up y. */
export const WINDOW = { z0: 0.2, z1: 1.4, y0: 1.05, y1: 2.0 } as const;

/** The desk lamp's bulb, the spot on the desk it is pointed at, and the colour of its light. */
export const LAMP = {
  head: [-0.5, 1.22, 0.24] as [number, number, number],
  aim: [-0.08, DESK_TOP, 0.13] as [number, number, number],
  colour: 0xffbc78,
} as const;

/**
 * The shelf on the back wall, over the desk and not far under the ceiling: how high its top is,
 * where its middle is along the wall, how long it is, and how far it comes out from the wall.
 */
export const SHELF = { top: 1.942, x: -0.22, wide: 0.86, deep: 0.2 } as const;

/**
 * The whiteboard that stands on that shelf, with its top leant against the wall: where along the
 * wall its middle is; how wide and how tall it is, frame and all, and how thick; and how far out
 * from the wall its foot stands, which is what leans it. From those, how far it leans, in radians,
 * and where the middle of its face is.
 */
export const BOARD = (() => {
  const x = -0.16;
  const size: [number, number] = [0.33, 0.25];
  const thick = 0.011;
  const foot = 0.022;
  const lean = Math.asin(foot / size[1]);
  const at: [number, number, number] = [
    x,
    SHELF.top + (size[1] / 2) * Math.cos(lean) + thick * Math.sin(lean),
    ROOM.back + foot - (size[1] / 2) * Math.sin(lean) + thick * Math.cos(lean),
  ];
  return { x, size, thick, foot, lean, at } as const;
})();

/**
 * The posters on the walls: the middle of each, how wide and how tall it is, the way it faces, and
 * how far out of true it hangs. Each can be gone up to and looked at, and has a sign in the middle
 * of it that says so. The last is no poster: it is the whiteboard on the shelf, which is gone up to
 * and looked at in the same way, where there is one (see `whiteboard.ts`).
 */
export const POSTERS: readonly {
  at: [number, number, number];
  size: [number, number];
  faces: [number, number, number];
  askew: number;
}[] = [
  { at: [-0.98, 1.52, ROOM.back], size: [0.48, 0.642], faces: [0, 0, 1], askew: 0.012 },
  { at: [0.55, 1.56, ROOM.back], size: [0.46, 0.692], faces: [0, 0, 1], askew: -0.016 },
  { at: [ROOM.right, 1.55, 0.75], size: [0.42, 0.6], faces: [-1, 0, 0], askew: 0 },
  { at: BOARD.at, size: BOARD.size, faces: [0, 0, 1], askew: 0 },
];

/**
 * The handheld games console that lies on the desk: where the middle of it rests, and how far it is
 * turned from square to the desk; how wide, how long and how thick it is; and which ways its own
 * right and its own top end are, in the room.
 *
 * What is on its face is given from the middle of the face, in metres, as [across to its right, up
 * towards its top end]: the dark plate its screen is behind, and the picture on the screen, which
 * is ten wide to nine tall, and stands `lift` metres proud of the face; the lamp that says it is
 * switched on; its cross, with how far each arm reaches and how broad it is; its two round buttons,
 * A the upper, and their radius; the two small ones, SELECT on the left, with their size and how
 * far they slant; and the slots its speaker is behind. `onFace` is where a point of the face is in
 * the room, `lift` metres above it.
 */
export const HANDHELD = (() => {
  const at: [number, number, number] = [-0.6, DESK_TOP, 0.12];
  const turn = -0.5;
  const wide = 0.09;
  const long = 0.148;
  const thick = 0.032;
  const right: [number, number, number] = [Math.cos(turn), 0, -Math.sin(turn)];
  const top: [number, number, number] = [-Math.sin(turn), 0, -Math.cos(turn)];
  const onFace = (across: number, up: number, lift = 0): [number, number, number] => [
    at[0] + right[0] * across + top[0] * up,
    at[1] + thick + lift,
    at[2] + right[2] * across + top[2] * up,
  ];
  return {
    at,
    turn,
    wide,
    long,
    thick,
    right,
    top,
    onFace,
    lens: { at: [0, 0.031], size: [0.066, 0.058] },
    screen: { at: [0, 0.032], size: [0.047, 0.0423], lift: 0.0007 },
    lamp: [-0.0285, 0.041],
    cross: { at: [-0.022, -0.031], reach: 0.0128, broad: 0.0086 },
    a: [0.0315, -0.0262],
    b: [0.0147, -0.0345],
    round: 0.0058,
    select: [-0.0152, -0.0525],
    start: [0.0018, -0.0525],
    pill: [0.0098, 0.0036],
    slant: 0.44,
    grille: { at: [0.0292, -0.0612], slots: 6, pitch: 0.0037, reach: 0.0165, slant: 0.5 },
  } as const;
})();

/**
 * The visitors' book that lies on the desk: a notebook, bound down its left side. `at` is the
 * middle of its spine, on the desk, and `turn` how far it is turned from square to the desk, as a
 * book is that has been put down and not put straight; a page is `wide` by `long`; it has so many
 * `leaves` that are turned, each written on both sides and `leaf` thick, over a good many more that
 * are not, `rest` thick together, between two boards each `board` thick. `right` and `top` are
 * which ways its own right and the top of its pages are, in the room.
 *
 * Shut, it lies to the right of its spine, and it opens to the left of it. Places on it are given
 * from the middle of the spine, in metres, as [across to the right, up towards the top of the
 * page]: `onDesk` is where such a place is in the room, `lift` metres above the desk. `frame` is
 * what the camera takes in from over it, open: both pages, and the pencil and the eraser that lie
 * to the right of it, with a little of the desk all round.
 *
 * How high each thing of it lies above the desk, in metres: its cover `shut`, over its leaves, and
 * `opened`, on the desk; and a leaf, counted from 0, the first, when it lies `onRight`, and when it
 * has been turned and lies `onLeft`.
 */
export const NOTEBOOK = (() => {
  const at: [number, number, number] = [0.578, DESK_TOP, -0.035];
  const turn = 0.24;
  const wide = 0.148;
  const long = 0.21;
  const leaves = 5;
  const leaf = 0.00022;
  const board = 0.0014;
  const rest = 0.0075;
  const thick = 2 * board + rest + leaves * leaf;
  const right: [number, number, number] = [Math.cos(turn), 0, -Math.sin(turn)];
  const top: [number, number, number] = [-Math.sin(turn), 0, -Math.cos(turn)];
  const onDesk = (across: number, up: number, lift = 0): [number, number, number] => [
    at[0] + right[0] * across + top[0] * up,
    at[1] + lift,
    at[2] + right[2] * across + top[2] * up,
  ];
  return {
    at,
    turn,
    wide,
    long,
    leaves,
    leaf,
    board,
    rest,
    right,
    top,
    onDesk,
    thick,
    shut: thick,
    opened: board,
    onRight: (i: number) => board + rest + (leaves - 1 - i) * leaf + leaf / 2,
    onLeft: (i: number) => board + (i + 1) * leaf,
    frame: {
      left: -wide - 0.012,
      right: wide + 0.05,
      up: long / 2 + 0.012,
      down: -long / 2 - 0.012,
    },
    /**
     * Where the pencil and the eraser lie when nobody has them: the middle of each, and how far
     * each is turned from lying along the book. And the colour of the pencil's lead, as red, green
     * and blue out of 255: which is the colour whoever holds it is shown their own writing in, and
     * is blue, where everybody else's is grey.
     */
    pencil: {
      at: [wide + 0.02, 0.022] as [number, number],
      turn: -0.06,
      long: 0.152,
      lead: [38, 62, 150] as [number, number, number],
    },
    eraser: {
      at: [wide + 0.034, -0.062] as [number, number],
      turn: 0.3,
      size: [0.042, 0.011, 0.017] as [number, number, number],
    },
  } as const;
})();

/**
 * The telescope by the window, on its tripod: the point it turns on, and the way it looks, which is
 * up and out at the sky. Places along it are given in metres from that point, forwards. `back` and
 * `front` are the ends of its tube, `lens` is the glass an eye is put to, and `cup` the rim of the
 * rubber round that.
 */
export const TELESCOPE = (() => {
  const hub: [number, number, number] = [-1.18, 0.98, 0.42];
  const long = Math.hypot(0.82, 0.52, 0.22);
  const sight: [number, number, number] = [-0.82 / long, 0.52 / long, 0.22 / long];
  const along = (metres: number): [number, number, number] => [
    hub[0] + sight[0] * metres,
    hub[1] + sight[1] * metres,
    hub[2] + sight[2] * metres,
  ];
  return { hub, sight, along, back: -0.3, front: 0.42, lens: -0.372, cup: -0.39 } as const;
})();

/**
 * The way the moonlight travels: in through the window, across the chair, and onto the floor in
 * front of the desk.
 */
export const MOONLIGHT: [number, number, number] = [1.6, -1, 0.1];

/** Beige computer plastic, and its shadowed parts. */
export const PLASTIC = 0xd3cbb7;
export const PLASTIC_DARK = 0xb8b09c;
