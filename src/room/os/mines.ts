/**
 * Mines, the game. The rules are in `minefield.ts`; this is the board, the counters and the face.
 */
import { icon, type IconName } from "../icons.ts";
import { usedSceneControl } from "../analytics.ts";
import { el } from "./dom.ts";
import { message } from "./dialogs.ts";
import { Minefield } from "./minefield.ts";
import type { Os } from "./os.ts";
import type { Win } from "./windows.ts";

const LEVELS = { Beginner: [9, 9, 10], Intermediate: [16, 16, 40], Expert: [30, 16, 99] } as const;
type Level = keyof typeof LEVELS;

/**
 * The seven bars of a counter's digit, as rectangles on a 13 by 23 grid, and which of them each
 * character lights.
 */
const BARS: Record<string, string> = {
  a: "M3 1h7v2H3z",
  b: "M10 3h2v8h-2z",
  c: "M10 12h2v8h-2z",
  d: "M3 20h7v2H3z",
  e: "M1 12h2v8H1z",
  f: "M1 3h2v8H1z",
  g: "M3 10.5h7v2H3z",
};
const LIT: Record<string, string> = {
  0: "abcdef",
  1: "bc",
  2: "abged",
  3: "abgcd",
  4: "fgbc",
  5: "afgcd",
  6: "afgedc",
  7: "abc",
  8: "abcdefg",
  9: "abcdfg",
  "-": "g",
};

/** A three-figure counter in red bars. */
function counter(value: number): string {
  const text =
    value < 0
      ? `-${String(Math.min(99, -value)).padStart(2, "0")}`
      : String(Math.min(999, value)).padStart(3, "0");
  return Array.from(
    text,
    (char) =>
      `<svg viewBox="0 0 13 23" aria-hidden="true">${Object.entries(BARS)
        .map(
          ([bar, path]) =>
            `<path d="${path}" fill="${LIT[char]!.includes(bar) ? "#ff0000" : "#4a0000"}"/>`,
        )
        .join("")}</svg>`,
  ).join("");
}

export function mines(os: Os): Win {
  let level: Level = "Beginner";
  let timer = 0;
  const win = os.windows.open({
    title: "Mines",
    icon: "mine",
    width: 0,
    height: 0,
    fixed: true,
    only: "mines",
    onClose: () => clearInterval(timer),
    menu: [
      [
        "Game",
        () => [
          { label: "&New", action: () => start() },
          "-",
          ...(Object.keys(LEVELS) as Level[]).map((name) => ({
            label: `&${name}`,
            checked: name === level,
            action: () => start(name),
          })),
          "-",
          { label: "E&xit", action: () => win.close() },
        ],
      ],
      [
        "Help",
        () => [
          {
            label: "&About Mines",
            action: () =>
              void message(os, {
                title: "About Mines",
                icon: "mine",
                text: "Mines\n\nOpen every square that does not hide a mine. A number says how many mines touch that square.\n\nRight-click marks a mine. Double-click a number to open the squares around it.",
              }),
          },
        ],
      ],
    ],
  });
  if (win.body.childElementCount) {
    return win;
  }
  // The window takes the size of the board.
  win.body.style.width = win.body.style.height = "";
  const panel = el(
    "div",
    "rm-mines",
    `<div class="rm-mines-top"><div class="rm-led"></div><div class="rm-face rm-raised" role="button" aria-label="New game"></div><div class="rm-led"></div></div>`,
  );
  const [left, face, clock] = Array.from(panel.querySelector(".rm-mines-top")!.children) as [
    HTMLElement,
    HTMLElement,
    HTMLElement,
  ];
  const grid = el("div", "rm-field-grid");
  panel.append(grid);
  win.body.append(panel);

  let field!: Minefield;
  let cells: HTMLElement[] = [];
  let seconds = 0;
  const setFace = (name: IconName) => {
    face.innerHTML = icon(name);
  };
  const stop = () => {
    clearInterval(timer);
    timer = 0;
  };

  function draw() {
    const over = field.state === "won" || field.state === "lost";
    field.cells.forEach((cell, index) => {
      const node = cells[index]!;
      const shows = cell.open || (field.state === "lost" && cell.mine && !cell.flag);
      node.className = `rm-cell${shows ? " rm-open" : ""}${cell.flag ? " rm-flag" : ""}${index === field.struck ? " rm-hit" : ""}${shows && !cell.mine && cell.around ? ` rm-n${cell.around}` : ""}`;
      node.innerHTML = cell.flag
        ? icon("flag")
        : shows && cell.mine
          ? icon("mine")
          : shows && cell.around
            ? String(cell.around)
            : "";
    });
    left.innerHTML = counter(field.mines - field.flags);
    clock.innerHTML = counter(seconds);
    grid.classList.toggle("rm-armed", !over);
    setFace(field.state === "won" ? "faceWon" : field.state === "lost" ? "faceLost" : "face");
    if (over) {
      stop();
    } else if (field.state === "playing" && !timer) {
      usedSceneControl("mines_play");
      timer = window.setInterval(() => {
        clock.innerHTML = counter(++seconds);
      }, 1000);
    }
  }

  function start(next: Level = level) {
    level = next;
    const [width, height, count] = LEVELS[level];
    field = new Minefield(width, height, count);
    stop();
    seconds = 0;
    grid.style.gridTemplateColumns = `repeat(${width}, auto)`;
    cells = field.cells.map(() => el("div"));
    grid.replaceChildren(...cells);
    draw();
    os.windows.keepOnScreen(win);
  }

  const indexOf = (event: Event) =>
    cells.indexOf((event.target as Element).closest<HTMLElement>(".rm-cell")!);
  grid.addEventListener("click", (event) => {
    const index = indexOf(event);
    if (index < 0) {
      return;
    }
    field.reveal(index);
    draw();
  });
  grid.addEventListener("dblclick", (event) => {
    field.chord(indexOf(event));
    draw();
  });
  grid.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    field.flag(indexOf(event));
    draw();
  });
  // The face holds its breath while a square is being pressed.
  grid.addEventListener("pointerdown", (event) => {
    if (event.button === 0 && grid.classList.contains("rm-armed")) {
      setFace("faceWow");
    }
  });
  win.el.addEventListener("pointerup", () => {
    if (grid.classList.contains("rm-armed")) {
      setFace("face");
    }
  });
  face.addEventListener("click", () => start());
  start();
  return win;
}
