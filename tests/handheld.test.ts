import { describe, expect, test } from "bun:test";
import { runApp } from "slay-the-cli/src/cli/app";
import { hexToAnsi256, C } from "slay-the-cli/src/cli/render/theme";
import { parseKeys } from "slay-the-cli/src/cli/term/keys";
import type { TerminalPort } from "slay-the-cli/src/cli/term/terminal";
import {
  ROOM_SPAN,
  poseAt,
  poseOf,
  project,
  seen,
  type Shot,
  type Vec3,
} from "../src/room/camera.ts";
import { descend, over } from "../src/room/flight.ts";
import type { Button } from "../src/room/handheld/host.ts";
import { KEPT, savesOn, type Shelf } from "../src/room/handheld/saves.ts";
import {
  BUTTONS,
  LEAST,
  buttonFor,
  bytesFor,
  colourOf,
  fitted,
  gridFor,
  plain,
  read,
} from "../src/room/handheld/terminal.ts";
import { solveLayout } from "../src/room/layout.ts";
import { DESK, DESK_TOP, HANDHELD, LAMP, ROOM } from "../src/room/scene/plan.ts";

const WINDOWS: [number, number][] = [
  [1440, 900],
  [1920, 1080],
  [2560, 1080],
  [1024, 1366],
  [390, 844],
  [320, 900],
];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const long = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vec3): Vec3 => {
  const l = long(a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
/**
 * Whether two places, or two ways, are the same: to within what the arithmetic that got there can
 * tell.
 */
const same = (a: readonly number[] | undefined, b: readonly number[]) => {
  expect(a).toBeDefined();
  b.forEach((value, i) => expect(a![i]).toBeCloseTo(value, 9));
};

/** A shelf that keeps what it is given, as a browser's storage does: and one that takes nothing. */
function shelfOf(kept = new Map<string, string>()): Shelf & { kept: Map<string, string> } {
  return {
    kept,
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => {
      kept.set(key, value);
    },
    removeItem: (key) => {
      kept.delete(key);
    },
  };
}
const refusing: Shelf = {
  getItem() {
    throw new Error("no");
  },
  setItem() {
    throw new Error("no");
  },
  removeItem() {
    throw new Error("no");
  },
};

/**
 * The game, run as the handheld runs it: with a terminal of so many columns and rows, and somewhere
 * to keep a run.
 */
function played(cols: number, rows: number, kept: Shelf | null = shelfOf()) {
  const printed: string[] = [];
  let typed: ((chunk: Uint8Array) => void) | null = null;
  let ended = false;
  const resized: (() => void)[] = [];
  const size = { cols, rows };
  const terminal: TerminalPort = {
    isTTY: () => true,
    cols: () => size.cols,
    rows: () => size.rows,
    write: (frame) => {
      printed.push(frame);
    },
    onData: (heard) => {
      typed = heard;
    },
    onResize: (heard) => {
      resized.push(heard);
    },
    // There is no terminal here to be put into its raw mode, or back out of it.
    setup: () => undefined,
    restore: () => undefined,
  };
  void runApp({ term: terminal, saves: savesOn(kept), update: null }).then(() => {
    ended = true;
  });
  return {
    printed,
    get last() {
      return printed[printed.length - 1]!;
    },
    get over() {
      return ended;
    },
    /** Presses a key, as a browser tells of it. False if the game is not told of it. */
    press(
      key: string,
      held: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean } = {},
    ) {
      const bytes = bytesFor({ key, ...held });
      if (!bytes || !typed) {
        return false;
      }
      typed(bytes);
      return true;
    },
    resize(to: { cols: number; rows: number }) {
      Object.assign(size, to);
      for (const heard of resized) {
        heard();
      }
    },
  };
}

describe("what the game prints, read as a terminal reads it", () => {
  test("a line is cut into stretches of one colour and weight, each where it begins", () => {
    const line =
      "plain \x1b[38;5;203mred\x1b[0m \x1b[1mbold\x1b[0m\x1b[2m dim\x1b[0m \x1b[7mturned\x1b[0m.";
    expect(read(line)).toEqual([
      [
        { col: 0, text: "plain ", colour: null, bold: false, dim: false, inverse: false },
        { col: 6, text: "red", colour: 203, bold: false, dim: false, inverse: false },
        { col: 9, text: " ", colour: null, bold: false, dim: false, inverse: false },
        { col: 10, text: "bold", colour: null, bold: true, dim: false, inverse: false },
        { col: 14, text: " dim", colour: null, bold: false, dim: true, inverse: false },
        { col: 18, text: " ", colour: null, bold: false, dim: false, inverse: false },
        { col: 19, text: "turned", colour: null, bold: false, dim: false, inverse: true },
        { col: 25, text: ".", colour: null, bold: false, dim: false, inverse: false },
      ],
    ]);
  });

  test("marks add up until one puts everything back, as they do in a terminal", () => {
    // Bold, and then a colour inside it: both, until the first mark of nothing, which ends both.
    const [runs] = read(
      "\x1b[1m\x1b[38;5;114mboth\x1b[0m\x1b[0m neither \x1b[1;38;5;9mtogether\x1b[0m",
    );
    expect(runs!.map(({ text, colour, bold }) => [text, colour, bold])).toEqual([
      ["both", 114, true],
      [" neither ", null, false],
      ["together", 9, true],
    ]);
    // What moves the cursor, or clears to the end of a line, says nothing about how anything looks.
    expect(
      read("\x1b[?2026h\x1b[Hone\x1b[K\r\ntwo\x1b[K\x1b[?2026l").map((row) =>
        row.map((run) => run.text).join(""),
      ),
    ).toEqual(["one", "two"]);
    expect(
      plain("\x1b[?2026h\x1b[H\x1b[2mone\x1b[0m\x1b[K\r\n\x1b[38;5;7mtwo\x1b[0m\x1b[K\x1b[?2026l"),
    ).toBe("one\ntwo");
  });

  test("its 256 colours are the ones every terminal has", () => {
    expect(colourOf(0)).toEqual([0, 0, 0]);
    expect(colourOf(9)).toEqual([255, 0, 0]);
    expect(colourOf(15)).toEqual([255, 255, 255]);
    expect(colourOf(16)).toEqual([0, 0, 0]);
    expect(colourOf(196)).toEqual([255, 0, 0]);
    expect(colourOf(46)).toEqual([0, 255, 0]);
    expect(colourOf(21)).toEqual([0, 0, 255]);
    expect(colourOf(231)).toEqual([255, 255, 255]);
    expect(colourOf(232)).toEqual([8, 8, 8]);
    expect(colourOf(255)).toEqual([238, 238, 238]);
    // Out of range, it is the nearest that is in it.
    expect(colourOf(-3)).toEqual(colourOf(0));
    expect(colourOf(999)).toEqual(colourOf(255));
    // And every colour the game asks for comes out near the one it meant: it picks the nearest of
    // the 256 itself, which are never more than half a step of the cube from anything.
    for (const hex of Object.values(C)) {
      const meant = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
      const got = colourOf(hexToAnsi256(hex));
      meant.forEach((value, i) => expect(Math.abs(got[i]! - value)).toBeLessThanOrEqual(48));
    }
  });
});

describe("what a key says to the game", () => {
  test("letters, digits and marks are themselves, and the rest are what a terminal sends for them", () => {
    const sent = (key: string, held = {}) => {
      const bytes = bytesFor({ key, ...held });
      return bytes && parseKeys(bytes);
    };
    expect(sent("e")).toEqual([{ kind: "char", ch: "e" }]);
    expect(sent("S")).toEqual([{ kind: "char", ch: "S" }]);
    expect(sent("7")).toEqual([{ kind: "char", ch: "7" }]);
    expect(sent("+")).toEqual([{ kind: "char", ch: "+" }]);
    expect(sent(" ")).toEqual([{ kind: "char", ch: " " }]);
    expect(sent("Enter")).toEqual([{ kind: "enter" }]);
    expect(sent("Escape")).toEqual([{ kind: "esc" }]);
    expect(sent("Backspace")).toEqual([{ kind: "backspace" }]);
    expect(sent("Tab")).toEqual([{ kind: "tab" }]);
    expect(sent("Tab", { shiftKey: true })).toEqual([{ kind: "shiftTab" }]);
    expect(sent("ArrowUp")).toEqual([{ kind: "up" }]);
    expect(sent("ArrowDown")).toEqual([{ kind: "down" }]);
    expect(sent("ArrowLeft")).toEqual([{ kind: "left" }]);
    expect(sent("ArrowRight")).toEqual([{ kind: "right" }]);
  });

  test("keys that are the browser's, or mean nothing in a terminal, are not sent", () => {
    for (const key of [
      "Shift",
      "Control",
      "Meta",
      "Alt",
      "CapsLock",
      "F5",
      "Home",
      "PageDown",
      "Dead",
      "é",
      "→",
      "Unidentified",
      "",
    ]) {
      expect(bytesFor({ key })).toBeNull();
    }
    // With Control, Alt or Command it is a shortcut, and somebody else's: so nothing here can quit
    // the game the way Control and C does in a terminal.
    for (const held of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      for (const key of ["c", "r", "w", "0", "Enter", "ArrowLeft"]) {
        expect(bytesFor({ key, ...held })).toBeNull();
      }
    }
  });

  test("each of the handheld's buttons is a key the game knows, and the key is seen as the button", () => {
    const kinds = Object.fromEntries(
      (Object.keys(BUTTONS) as Button[]).map((button) => [
        button,
        parseKeys(bytesFor(BUTTONS[button])!),
      ]),
    );
    expect(kinds).toEqual({
      up: [{ kind: "up" }],
      down: [{ kind: "down" }],
      left: [{ kind: "left" }],
      right: [{ kind: "right" }],
      a: [{ kind: "enter" }],
      b: [{ kind: "esc" }],
      start: [{ kind: "char", ch: "e" }],
      select: [{ kind: "char", ch: "i" }],
    });
    for (const button of Object.keys(BUTTONS) as Button[]) {
      expect(buttonFor(BUTTONS[button])).toBe(button);
    }
    expect(buttonFor({ key: "x" })).toBeNull();
    expect(buttonFor({ key: "e", metaKey: true })).toBeNull();
    // A capital is another key, with another meaning in the game.
    expect(buttonFor({ key: "E" })).toBeNull();
  });
});

describe("how much room the game is given", () => {
  test("as many columns as can be read, and never fewer than it needs", () => {
    expect(gridFor(1200)).toEqual({ cols: 132, rows: 59 });
    expect(gridFor(990)).toEqual({ cols: 132, rows: 59 });
    expect(gridFor(960)).toEqual({ cols: 120, rows: 54 });
    expect(gridFor(800)).toEqual({ cols: 100, rows: 45 });
    expect(gridFor(700)).toEqual({ cols: 80, rows: 36 });
    expect(gridFor(360)).toEqual(LEAST);
    expect(gridFor(0)).toEqual(LEAST);
    // The game says for itself how little it can do with.
    expect(LEAST.cols).toBeGreaterThanOrEqual(80);
    expect(LEAST.rows).toBeGreaterThanOrEqual(24);
  });

  test.each([
    [960, 1],
    [960, 2],
    [1188, 1],
    [747, 2],
    [360, 3],
    [355.2, 2.625],
    [100, 1],
    [3000, 2],
  ])(
    "a screen %d CSS pixels across, at %d to the pixel, is cut into whole pixels and keeps its shape",
    (wide, dpr) => {
      const { cols, rows, cell, width, height } = fitted(wide, dpr);
      expect(Number.isInteger(cell)).toBe(true);
      expect(cell).toBeGreaterThanOrEqual(1);
      expect(width).toBe(cols * cell);
      // Never wider than it was asked to be, and by less than a letter's width of each row
      // narrower: unless it is too small for the game at a pixel a letter, when it is as small as
      // that is.
      if (wide * dpr >= cols) {
        expect(width).toBeLessThanOrEqual(wide * dpr);
        expect(width).toBeGreaterThan(wide * dpr - cols);
      }
      // Ten wide to nine tall, which is the shape of the screen it is on: and tall enough for every
      // row.
      expect(height / width).toBeCloseTo(0.9, 2);
      expect(height).toBeGreaterThanOrEqual(rows * cell * 2);
      expect(height - rows * cell * 2).toBeLessThan(cell * 2);
    },
  );
});

describe("the game itself, on the handheld's terms", () => {
  test.each([
    [80, 36],
    [100, 45],
    [120, 54],
    [132, 59],
  ])(
    "at %d by %d it prints a frame of exactly that size, in plain ASCII, before a key is pressed",
    (cols, rows) => {
      const game = played(cols, rows);
      expect(game.printed).toHaveLength(1);
      const lines = plain(game.last).split("\n");
      expect(lines).toHaveLength(rows);
      for (const line of lines) {
        expect(line.length).toBe(cols);
      }
      expect(/^[\x20-\x7e\n]*$/.test(lines.join("\n"))).toBe(true);
      expect(lines.join("\n")).toContain("NEW RUN");
      // Every stretch of it is within the frame, and its colours are ones a terminal has.
      for (const row of read(game.last)) {
        for (const run of row) {
          expect(run.col + run.text.length).toBeLessThanOrEqual(cols);
          if (run.colour !== null) {
            expect(run.colour).toBeGreaterThanOrEqual(0);
            expect(run.colour).toBeLessThanOrEqual(255);
          }
        }
      }
    },
  );

  test("a run is kept after every move, and is there to be gone on with the next time the handheld is picked up", async () => {
    const shelf = shelfOf();
    const game = played(120, 54, shelf);
    expect(shelf.kept.has(KEPT.run)).toBe(false);
    expect(game.press("n")).toBe(true);
    expect(shelf.kept.has(KEPT.run)).toBe(true);
    // How the menu was left is kept too.
    expect(JSON.parse(shelf.kept.get(KEPT.menu)!)).toMatchObject({
      character: "IRONCLAD",
      ascension: 0,
    });
    const begun = shelf.kept.get(KEPT.run)!;
    game.press("1");
    expect(shelf.kept.get(KEPT.run)).not.toBe(begun);
    const left = plain(game.last);
    // Quit, with the question that asks, it is over: and what was kept is still there.
    game.press("q");
    expect(game.over).toBe(false);
    game.press("y");
    await Promise.resolve();
    expect(game.over).toBe(true);
    // Nothing more is heard of keys once it is over.
    const frames = game.printed.length;
    game.press("n");
    expect(game.printed.length).toBe(frames);
    const kept = shelf.kept.get(KEPT.run)!;
    // Picked up again, it offers to go on, and goes on from where it was left.
    const again = played(120, 54, shelf);
    expect(plain(again.last)).toContain("CONTINUE");
    again.press("c");
    expect(plain(again.last).split("\n")[0]).toBe(left.split("\n")[0]);
    expect(plain(again.last)).not.toContain("NEW RUN");
    expect(shelf.kept.get(KEPT.run)).toBe(kept);
  });

  test("what is on the shelf is not believed unless the game would have written it", () => {
    for (const rubbish of ["", "{", "null", "[]", '{"seed":1}', '"a run"']) {
      const shelf = shelfOf(
        new Map([
          [KEPT.run, rubbish],
          [KEPT.menu, rubbish],
        ]),
      );
      expect(savesOn(shelf).readSave()).toBeNull();
      expect(savesOn(shelf).readPrefs()).toEqual({});
      expect(plain(played(80, 36, shelf).last)).not.toContain("CONTINUE");
    }
    // What of the menu makes sense is taken, and the rest of it left.
    const some = shelfOf(
      new Map([
        [
          KEPT.menu,
          JSON.stringify({
            seed: "  ",
            character: "NOBODY",
            ascension: 99,
            vimKeys: true,
            color: "yes",
          }),
        ],
      ]),
    );
    expect(savesOn(some).readPrefs()).toEqual({ ascension: 20, vimKeys: true });
  });

  test("with nowhere to keep a run, or a shelf that will take nothing, it is played all the same", () => {
    for (const shelf of [null, refusing]) {
      const game = played(100, 45, shelf);
      expect(game.press("n")).toBe(true);
      expect(plain(game.last)).not.toContain("NEW RUN");
      game.press("1");
      expect(savesOn(shelf).readSave()).toBeNull();
      expect(() => savesOn(shelf).deleteSave()).not.toThrow();
    }
  });

  test("given more room or less, it prints itself again to fit", () => {
    const game = played(120, 54);
    game.press("n");
    const before = game.printed.length;
    game.resize({ cols: 80, rows: 36 });
    expect(game.printed.length).toBe(before + 1);
    const lines = plain(game.last).split("\n");
    expect(lines).toHaveLength(36);
    for (const line of lines) {
      expect(line.length).toBe(80);
    }
  });
});

describe("the camera over the handheld", () => {
  test("it lies on the desk, clear of the edges of it, and under the lamp's arm", () => {
    const reach = Math.hypot(HANDHELD.wide, HANDHELD.long) / 2;
    expect(HANDHELD.at[1]).toBe(DESK_TOP);
    expect(Math.abs(HANDHELD.at[0]) + reach).toBeLessThan(DESK.half);
    expect(HANDHELD.at[2] + reach).toBeLessThan(DESK.front);
    expect(HANDHELD.at[2] - reach).toBeGreaterThan(ROOM.back);
    // Its own right and its own top are level, square to one another, and of length one.
    expect(long(HANDHELD.right)).toBeCloseTo(1, 12);
    expect(long(HANDHELD.top)).toBeCloseTo(1, 12);
    expect(dot(HANDHELD.right, HANDHELD.top)).toBeCloseTo(0, 12);
    expect(HANDHELD.right[1]).toBe(0);
    expect(HANDHELD.top[1]).toBe(0);
    // Its top end is the end away from whoever sits at the desk.
    expect(HANDHELD.top[2]).toBeLessThan(0);
    // Its screen is ten wide to nine tall, and everything on its face is on its face.
    expect(HANDHELD.screen.size[0] / HANDHELD.screen.size[1]).toBeCloseTo(10 / 9, 2);
    for (const [across, up] of [
      HANDHELD.lamp,
      HANDHELD.cross.at,
      HANDHELD.a,
      HANDHELD.b,
      HANDHELD.select,
      HANDHELD.start,
      HANDHELD.grille.at,
      HANDHELD.screen.at,
      HANDHELD.lens.at,
    ]) {
      expect(Math.abs(across)).toBeLessThan(HANDHELD.wide / 2 - 0.004);
      expect(Math.abs(up)).toBeLessThan(HANDHELD.long / 2 - 0.004);
    }
    expect(HANDHELD.onFace(0, 0)).toEqual([
      HANDHELD.at[0],
      DESK_TOP + HANDHELD.thick,
      HANDHELD.at[2],
    ]);
  });

  test.each(WINDOWS)(
    "in a %dx%d window it looks straight down, the handheld the right way up, and the whole of it in the picture",
    (w, h) => {
      const shot = over(w, h, 1, 0.96 * Math.min(w, (h * 10) / 9));
      expect(unit(sub(shot.target, shot.position))).toEqual([0, -1, 0]);
      expect(shot.up).toEqual(HANDHELD.top);
      // Where its four corners come in the picture: all inside it, its long way up and down.
      const m = seen(
        shot,
        w,
        h,
        HANDHELD.onFace(-HANDHELD.wide / 2, HANDHELD.long / 2),
        HANDHELD.right,
        [-HANDHELD.top[0], 0, -HANDHELD.top[2]],
      );
      const [left, top] = project(m, 0, 0);
      const [right, bottom] = project(m, HANDHELD.wide, HANDHELD.long);
      expect(left).toBeGreaterThan(0);
      expect(right).toBeLessThan(w);
      expect(top).toBeGreaterThan(0);
      expect(bottom).toBeLessThan(h);
      expect((left + right) / 2).toBeCloseTo(w / 2, 6);
      expect((top + bottom) / 2).toBeCloseTo(h / 2, 6);
      // It fills about three quarters of the height, unless the window is too narrow for that: then
      // most of the width.
      const tall = (bottom - top) / h;
      const wide = (right - left) / w;
      expect(Math.max(tall / 0.72, wide / 0.8)).toBeCloseTo(1, 1);
      expect(tall).toBeLessThanOrEqual(0.74);
      expect(wide).toBeLessThanOrEqual(0.82);
      // And it is clear of the lamp that hangs over that end of the desk.
      expect(shot.position[1]).toBeLessThan(LAMP.head[1] + 0.3);
      expect(long(sub(shot.position, LAMP.head))).toBeGreaterThan(0.12);
    },
  );

  test.each(WINDOWS)(
    "come down to its screen in a %dx%d window, the picture on the screen is exactly as wide as it was asked to be",
    (w, h) => {
      for (const dpr of [1, 2, 3]) {
        const most = 0.96 * Math.min(w, (h * 10) / 9);
        const fit = fitted(most, dpr);
        const wide = fit.width / dpr;
        const tall = fit.height / dpr;
        const shot = over(w, h, 0, wide);
        const { screen } = HANDHELD;
        const corner = HANDHELD.onFace(
          screen.at[0] - screen.size[0] / 2,
          screen.at[1] + screen.size[1] / 2,
          screen.lift,
        );
        const m = seen(
          shot,
          w,
          h,
          corner,
          [
            (HANDHELD.right[0] * screen.size[0]) / wide,
            0,
            (HANDHELD.right[2] * screen.size[0]) / wide,
          ],
          [
            (-HANDHELD.top[0] * screen.size[1]) / tall,
            0,
            (-HANDHELD.top[2] * screen.size[1]) / tall,
          ],
        );
        // A pixel of it to a pixel of the window, square, and in the middle.
        const [x0, y0] = project(m, 0, 0);
        const [x1, y1] = project(m, wide, tall);
        const [, y2] = project(m, wide, 0);
        expect(x1 - x0).toBeCloseTo(wide, 6);
        // Its height is nine tenths of that to within the pixel it is rounded to.
        expect(Math.abs(y1 - y0 - tall) * dpr).toBeLessThan(0.51);
        expect(y2).toBeCloseTo(y0, 6);
        expect((x0 + x1) / 2).toBeCloseTo(w / 2, 6);
        expect((y0 + y1) / 2).toBeCloseTo(h / 2, 6);
        expect(x0).toBeGreaterThanOrEqual(0);
        expect(y0).toBeGreaterThanOrEqual(0);
        // It is far enough off to see it at all, and its lens is on it.
        expect(shot.position[1] - shot.target[1]).toBeGreaterThan(0.05);
        expect(shot.focus).toBeCloseTo(shot.position[1] - shot.target[1], 12);
      }
    },
  );

  test("between the two it comes down evenly, as a lens is zoomed, and never goes up again", () => {
    const [w, h] = [1440, 900];
    const wide = 960;
    let before = over(w, h, 1, wide);
    const span = (shot: Shot) => 2 * (shot.position[1] - shot.target[1]) * Math.tan(shot.fov / 2);
    const ratio = span(over(w, h, 0.9, wide)) / span(before);
    for (let near = 0.9; near >= -1e-9; near -= 0.1) {
      const now = over(w, h, Math.max(0, near), wide);
      expect(span(now) / span(before)).toBeCloseTo(ratio, 9);
      expect(now.position[1]).toBeLessThan(before.position[1]);
      expect(now.fov).toBeLessThanOrEqual(before.fov);
      before = now;
    }
    // Asked for nearer than nearest, or further than furthest, it is at the nearest and the
    // furthest.
    expect(over(w, h, -1, wide)).toEqual(over(w, h, 0, wide));
    expect(over(w, h, 2, wide)).toEqual(over(w, h, 1, wide));
  });

  test.each(WINDOWS)(
    "on the way to it from the room, in a %dx%d window, nothing turns over",
    (w, h) => {
      const layout = solveLayout(w, h, 2);
      for (const look of [
        { yaw: 0, pitch: 0 },
        { yaw: -0.6, pitch: 0.1 },
        { yaw: 0.1, pitch: -0.08 },
      ]) {
        const home = poseAt(layout, layout.far + ROOM_SPAN, w, h, { look });
        const to = over(w, h, 1, 0.96 * Math.min(w, (h * 10) / 9));
        // It begins where the room's camera is, and as it is; and ends over the handheld.
        const first = descend(home, to, 0);
        const last = descend(home, to, 1);
        same(first.position, home.position);
        same(first.target, home.target);
        same(first.up, [0, 1, 0]);
        same(last.position, to.position);
        same(last.target, to.target);
        same(last.up, HANDHELD.top);
        let down = -Infinity;
        for (let part = 0; part <= 1 + 1e-9; part += 0.02) {
          const shot = descend(home, to, Math.min(1, part));
          const ahead = unit(sub(shot.target, shot.position));
          const up = unit(shot.up!);
          // Which way is up is never the way it is looking, so there is always a picture to be had.
          expect(Math.abs(dot(ahead, up))).toBeLessThan(0.985);
          // The room stays level in the picture: the camera's own right never tips more than a few
          // degrees.
          const right = unit(cross(ahead, up));
          expect(Math.abs(right[1])).toBeLessThan(0.06);
          // It stays inside the room, above the desk, and does not go through the lamp.
          expect(shot.position[1]).toBeGreaterThan(DESK_TOP + 0.2);
          expect(shot.position[1]).toBeLessThan(ROOM.height - 0.3);
          expect(shot.position[0]).toBeGreaterThan(ROOM.left + 0.2);
          expect(shot.position[2]).toBeLessThan(ROOM.front);
          expect(long(sub(shot.position, LAMP.head))).toBeGreaterThan(0.12);
          // And it looks further and further down as it goes, once it has begun to.
          const steep = -ahead[1];
          if (part > 0.3) {
            expect(steep).toBeGreaterThanOrEqual(down - 1e-6);
          }
          down = Math.max(down, steep);
        }
        // What it ends by seeing at the top of its picture is the handheld's top end.
        const nearly = descend(home, to, 0.97);
        const across = sub(nearly.target, nearly.position);
        expect(dot(unit([across[0], 0, across[2]]), HANDHELD.top)).toBeGreaterThan(0.98);
        // The camera so placed is one the room can draw.
        expect(poseOf(layout, nearly, w, h).up).toEqual(nearly.up);
      }
    },
  );
});
