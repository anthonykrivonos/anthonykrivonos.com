/**
 * The game on the handheld: Slay the CLI, which is the site's author's own,
 * and is played in a terminal (see github.com/anthonykrivonos/slay-the-cli).
 * It is the game itself that runs here, not a likeness of it. It asks two
 * things of whatever runs it, a terminal to print on and be typed at and
 * somewhere to keep a run, and here it is given a canvas for the one and the
 * browser's storage for the other.
 *
 * It is a good deal of code, and few who come to the site will pick the
 * handheld up: so it is fetched when someone goes to.
 */
import { runApp } from "slay-the-cli/src/cli/app";
import { usedSceneControl } from "../analytics.ts";
import type { TerminalPort } from "slay-the-cli/src/cli/term/terminal";
import type { Button, Handheld, HandheldHost } from "./host.ts";
import { draw, typeFor, type Type } from "./paint.ts";
import { savesOn, shelf } from "./saves.ts";
import { BUTTONS, buttonFor, bytesFor, fitted, plain, read, type Struck } from "./terminal.ts";

/**
 * The most pixels across that the picture shown in the room itself is given: it is never seen there
 * at more.
 */
const ACROSS = 1024;

export function createHandheld(host: HandheldHost): Handheld {
  const face = document.createElement("canvas");
  const picture = document.createElement("canvas");
  face.setAttribute("role", "img");
  face.setAttribute("aria-label", "Slay the CLI");
  const pen = face.getContext("2d", { alpha: false })!;
  const copy = picture.getContext("2d", { alpha: false })!;
  const saves = savesOn(shelf());
  let size = fitted(640, 1);
  let type: Type | null = null;
  let printed = "";
  let running = false;
  // What the game has asked to be told: of keys, and of a change in how much room it has.
  let typed: ((chunk: Uint8Array) => void) | null = null;
  let resized: (() => void)[] = [];

  const lay = () => {
    face.width = size.width;
    face.height = size.height;
    picture.width = Math.min(ACROSS, size.width);
    picture.height = Math.round((picture.width * size.height) / size.width);
    type = typeFor(pen, size.cell);
  };
  /** Draws what the game last printed: sharp, and then smaller for the room. */
  const paint = () => {
    // A frame that is a few rows short of the screen, as the largest is, stands in the middle of
    // it.
    draw(
      pen,
      read(printed),
      size.cell,
      (type ??= typeFor(pen, size.cell)),
      0,
      Math.floor((size.height - size.rows * size.cell * 2) / 2),
    );
    copy.imageSmoothingQuality = "high";
    copy.drawImage(face, 0, 0, picture.width, picture.height);
    face.textContent = plain(printed);
    host.shown();
  };
  lay();

  const terminal: TerminalPort = {
    isTTY: () => true,
    cols: () => size.cols,
    rows: () => size.rows,
    write(frame) {
      printed = frame;
      paint();
    },
    onData(heard) {
      typed = heard;
    },
    onResize(heard) {
      resized.push(heard);
    },
    setup() {
      // A terminal is put into its raw mode here. A screen that is painted has no modes.
    },
    restore() {
      // And so none to be put back out of.
    },
  };
  const send = (struck: Struck): boolean => {
    const bytes = running ? bytesFor(struck) : null;
    if (!bytes || !typed) {
      return false;
    }
    typed(bytes);
    usedSceneControl("handheld_play");
    return true;
  };

  return {
    face,
    picture,
    get running() {
      return running;
    },
    start() {
      if (running) {
        return;
      }
      running = true;
      typed = null;
      resized = [];
      // It has no newer version to tell of here: the site is built with the one it has.
      void runApp({ term: terminal, saves, update: null }).then(() => {
        running = false;
        host.quit();
      });
    },
    fit(wide, dpr) {
      const next = fitted(wide, dpr);
      const same = next.cols === size.cols && next.rows === size.rows;
      if (next.width !== size.width || next.height !== size.height || !same) {
        size = next;
        lay();
        // Given more room or less, the game prints itself afresh to fit. Given the same room in
        // more pixels, what it last printed is drawn again.
        if (same || !running) {
          if (printed) {
            paint();
          }
        } else {
          for (const heard of resized) {
            heard();
          }
        }
      }
      return { wide: size.width / dpr, tall: size.height / dpr };
    },
    key(event) {
      if (!send(event)) {
        return false;
      }
      const button = buttonFor(event);
      if (button) {
        host.pressed(button);
      }
      return true;
    },
    press(button: Button) {
      if (send(BUTTONS[button])) {
        host.pressed(button);
      }
    },
  };
}
