/**
 * What the game on the handheld takes for a terminal, as far as it can be said
 * without a browser: how the frames it prints are read, what a key says to
 * it, and how many columns and rows it is given to print in.
 *
 * The game is Slay the CLI, which is played in a terminal. It prints a whole
 * frame at a time: lines of plain ASCII, with the colour and weight of each
 * stretch of them marked in the way terminals have understood since the
 * 1970s. And it is told of keys as the bytes a terminal sends for them.
 */
import type { Button } from "./host.ts";

/**
 * A stretch of a line that is all of one kind: where it begins, what it says, and how it is to be
 * drawn. `colour` is one of a terminal's 256, or null for its own.
 */
export interface Run {
  col: number;
  text: string;
  colour: number | null;
  bold: boolean;
  dim: boolean;
  inverse: boolean;
}

// eslint-disable-next-line no-control-regex -- the escape that begins each of them is what is looked for
const MARK = /\x1b\[([0-9;?]*)([A-Za-z])/g;

/**
 * Reads a frame as the game prints it: a row of runs for each of its lines. What a terminal would
 * do with the marks in it is done here: a mark of 0 puts everything back as it was, 1 is bold, 2 is
 * dim, 7 is the colours the other way round, and 38;5;n is the nth of the 256 colours. Marks that
 * move the cursor or clear to the end of a line are for a terminal that keeps what was there
 * before, and mean nothing to one that is given every frame whole.
 */
export function read(frame: string): Run[][] {
  return frame.split("\r\n").map((line) => {
    const runs: Run[] = [];
    let colour: number | null = null;
    let bold = false;
    let dim = false;
    let inverse = false;
    let col = 0;
    let last = 0;
    const push = (text: string) => {
      if (!text) {
        return;
      }
      runs.push({ col, text, colour, bold, dim, inverse });
      col += text.length;
    };
    MARK.lastIndex = 0;
    for (let mark = MARK.exec(line); mark; mark = MARK.exec(line)) {
      push(line.slice(last, mark.index));
      last = mark.index + mark[0].length;
      if (mark[2] !== "m") {
        continue;
      }
      const codes = mark[1]!.split(";").map((code) => Number.parseInt(code || "0", 10));
      for (let i = 0; i < codes.length; i++) {
        const code = codes[i]!;
        if (code === 0) {
          colour = null;
          bold = dim = inverse = false;
        } else if (code === 1) {
          bold = true;
        } else if (code === 2) {
          dim = true;
        } else if (code === 7) {
          inverse = true;
        } else if (code === 22) {
          bold = dim = false;
        } else if (code === 27) {
          inverse = false;
        } else if (code === 39) {
          colour = null;
        } else if (code === 38 && codes[i + 1] === 5) {
          colour = codes[i + 2] ?? null;
          i += 2;
        } else if (code >= 30 && code <= 37) {
          colour = code - 30;
        } else if (code >= 90 && code <= 97) {
          colour = code - 82;
        }
      }
    }
    push(line.slice(last));
    return runs;
  });
}

/** What a frame says, with nothing of how it looks: its lines, one under another. */
export const plain = (frame: string): string =>
  frame
    .split("\r\n")
    .map((line) => line.replace(MARK, ""))
    .join("\n");

/**
 * The sixteen colours terminals began with, as xterm has them; the levels of the six-by-six-by-six
 * cube that follows; and after it twenty-four greys.
 */
const FIRST = [
  0x000000, 0xcd0000, 0x00cd00, 0xcdcd00, 0x0000ee, 0xcd00cd, 0x00cdcd, 0xe5e5e5, 0x7f7f7f,
  0xff0000, 0x00ff00, 0xffff00, 0x5c5cff, 0xff00ff, 0x00ffff, 0xffffff,
];
const LEVELS = [0, 95, 135, 175, 215, 255];

/** One of a terminal's 256 colours, as red, green and blue out of 255. */
export function colourOf(index: number): [number, number, number] {
  const n = Math.min(255, Math.max(0, Math.round(index)));
  if (n < 16) {
    return [(FIRST[n]! >> 16) & 255, (FIRST[n]! >> 8) & 255, FIRST[n]! & 255];
  }
  if (n < 232) {
    return [
      LEVELS[Math.floor((n - 16) / 36)]!,
      LEVELS[Math.floor((n - 16) / 6) % 6]!,
      LEVELS[(n - 16) % 6]!,
    ];
  }
  const grey = 8 + 10 * (n - 232);
  return [grey, grey, grey];
}

/** What a terminal sends for the keys that are not letters. */
const SENT: Record<string, number[]> = {
  Enter: [0x0d],
  Escape: [0x1b],
  Backspace: [0x7f],
  Tab: [0x09],
  ArrowUp: [0x1b, 0x5b, 0x41],
  ArrowDown: [0x1b, 0x5b, 0x42],
  ArrowRight: [0x1b, 0x5b, 0x43],
  ArrowLeft: [0x1b, 0x5b, 0x44],
};
const BACK_TAB = [0x1b, 0x5b, 0x5a];

/** A key as a browser tells of it: which it is, and what was held down with it. */
export interface Struck {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

/**
 * The bytes a terminal would send the game for a key, or null if it would send none the game could
 * use. A key pressed with Control, Alt or the Command key is the browser's, or the machine's, and
 * is left to it: which is also why Control and C, that would quit the game from a terminal, does
 * nothing to it here.
 */
export function bytesFor({ key, shiftKey, ctrlKey, metaKey, altKey }: Struck): Uint8Array | null {
  if (ctrlKey || metaKey || altKey) {
    return null;
  }
  if (key === "Tab" && shiftKey) {
    return new Uint8Array(BACK_TAB);
  }
  const sent = SENT[key];
  if (sent) {
    return new Uint8Array(sent);
  }
  if (key.length !== 1) {
    return null;
  }
  const code = key.charCodeAt(0);
  return code >= 0x20 && code <= 0x7e ? new Uint8Array([code]) : null;
}

/**
 * What each of the handheld's own buttons says to the game, as the key that does the same: its
 * cross moves the cursor, as the arrow keys do; A takes whatever the cursor is on, B puts the
 * cursor away or closes what is open; START ends the turn, which is the one thing in a fight that
 * the cursor cannot reach; and SELECT reads whatever the cursor is on, in full.
 */
export const BUTTONS: Record<Button, Struck> = {
  up: { key: "ArrowUp" },
  down: { key: "ArrowDown" },
  left: { key: "ArrowLeft" },
  right: { key: "ArrowRight" },
  a: { key: "Enter" },
  b: { key: "Escape" },
  start: { key: "e" },
  select: { key: "i" },
};

/**
 * The button that does what a key does, if one does: so that it can be seen to go down when the key
 * is pressed.
 */
export function buttonFor(struck: Struck): Button | null {
  if (struck.ctrlKey || struck.metaKey || struck.altKey) {
    return null;
  }
  for (const button of Object.keys(BUTTONS) as Button[]) {
    if (BUTTONS[button].key === struck.key) {
      return button;
    }
  }
  return null;
}

/** The fewest columns and rows the game will print in. */
export const LEAST = { cols: 80, rows: 36 } as const;
/**
 * The sizes it is given to print in, the largest first. Its screen is ten wide to nine tall, and a
 * letter in a terminal is twice as tall as it is wide: so each has nine rows to every twenty
 * columns, as near as can be. At 120 columns and more the game draws its creatures and gives its
 * cards their shape; under that it is terser.
 */
const SIZES: readonly { cols: number; rows: number }[] = [
  { cols: 132, rows: 59 },
  { cols: 120, rows: 54 },
  { cols: 100, rows: 45 },
  LEAST,
];
/**
 * The narrowest a letter is made, in CSS pixels, for the sake of more of them: narrower than this
 * is hard to read.
 */
const LEGIBLE = 7.5;

/**
 * How many columns and rows the game is given, for a screen that will be seen `wide` CSS pixels
 * across: the most that leave its letters wide enough to read, and never fewer than the game needs,
 * however small that makes them.
 */
export function gridFor(wide: number): { cols: number; rows: number } {
  return SIZES.find(({ cols }) => wide / cols >= LEGIBLE) ?? LEAST;
}

/**
 * How large the picture on the screen is made, in the screen's own pixels, for a screen seen `wide`
 * CSS pixels across on a display with `dpr` of its pixels to each: its columns and rows, the whole
 * number of pixels each letter is wide, which makes it twice that tall, and the size of the whole,
 * which is ten wide to nine tall. It is never wider than it was asked to be, and is as much
 * narrower as makes every letter the same width.
 */
export function fitted(
  wide: number,
  dpr: number,
): { cols: number; rows: number; cell: number; width: number; height: number } {
  const { cols, rows } = gridFor(wide);
  const cell = Math.max(1, Math.floor((wide * dpr) / cols));
  const width = cols * cell;
  return { cols, rows, cell, width, height: Math.max(rows * cell * 2, Math.round(width * 0.9)) };
}
