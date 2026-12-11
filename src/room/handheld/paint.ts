/**
 * How a frame of the game is drawn on the handheld's screen: as a terminal
 * would draw it, a letter to a cell, each cell a whole number of the screen's
 * own pixels wide and twice that tall.
 */
import { colourOf, type Run } from "./terminal.ts";

/** The game's own paper and ink: what its pictures of itself are printed in. */
export const PAPER = "#12121b";
export const INK = "#c9d0e0";
/** How much of its ink a dim stretch is drawn in. */
const FAINT = 0.55;
/**
 * The kind of type a terminal sets in: whichever of these the machine has. Every frame is plain
 * ASCII, so any of them has all of it.
 */
const FAMILY = `ui-monospace, SFMono-Regular, Menlo, Consolas, "DejaVu Sans Mono", monospace`;

/**
 * Type cut to fit a cell: how large it is set, in pixels, and how far below the top of a cell its
 * letters stand.
 */
export interface Type {
  size: number;
  foot: number;
}

/**
 * The type that fits cells `cell` pixels wide: as large as lets a letter fill its cell from side to
 * side, unless that would make it taller than a cell. Different machines have different type, of
 * different widths, and this is where that is taken up.
 */
export function typeFor(ctx: CanvasRenderingContext2D, cell: number): Type {
  ctx.font = `100px ${FAMILY}`;
  const advance = ctx.measureText("M").width / 100 || 0.6;
  const size = Math.min(cell / advance, (cell * 2) / 1.17);
  ctx.font = `${size}px ${FAMILY}`;
  const measured = ctx.measureText("Mg|");
  const above = measured.fontBoundingBoxAscent || size * 0.8;
  const below = measured.fontBoundingBoxDescent || size * 0.2;
  return { size, foot: Math.round((cell * 2 - (above + below)) / 2 + above) };
}

const inks = new Map<number, string>();
const inkOf = (colour: number | null) => {
  if (colour === null) {
    return INK;
  }
  let ink = inks.get(colour);
  if (!ink) {
    inks.set(colour, (ink = `rgb(${colourOf(colour).join(",")})`));
  }
  return ink;
};

/**
 * Draws a frame: its rows of runs, in cells `cell` pixels wide, beginning `left` pixels in and
 * `top` pixels down, over the game's paper. A run drawn the other way round is a block of its ink
 * with the paper showing through as letters.
 */
export function draw(
  ctx: CanvasRenderingContext2D,
  rows: Run[][],
  cell: number,
  type: Type,
  left = 0,
  top = 0,
): void {
  ctx.globalAlpha = 1;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  let bold: boolean | null = null;
  rows.forEach((runs, row) => {
    const y = top + row * cell * 2;
    for (const run of runs) {
      const x = left + run.col * cell;
      const ink = inkOf(run.colour);
      if (run.inverse) {
        ctx.globalAlpha = 1;
        ctx.fillStyle = ink;
        ctx.fillRect(x, y, run.text.length * cell, cell * 2);
      } else if (run.text.trim() === "") {
        continue;
      }
      if (run.bold !== bold) {
        bold = run.bold;
        ctx.font = `${bold ? 700 : 400} ${type.size}px ${FAMILY}`;
      }
      ctx.globalAlpha = run.dim ? FAINT : 1;
      ctx.fillStyle = run.inverse ? PAPER : ink;
      for (let i = 0; i < run.text.length; i++) {
        const letter = run.text[i]!;
        if (letter !== " ") {
          ctx.fillText(letter, x + i * cell + cell / 2, y + type.foot);
        }
      }
    }
  });
  ctx.globalAlpha = 1;
}
