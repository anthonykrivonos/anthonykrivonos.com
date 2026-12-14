/** The command prompt's window. What the commands do is in `command.ts`. */
import { Command } from "./command.ts";
import { usedSceneControl } from "../analytics.ts";
import { el } from "./dom.ts";
import type { Os } from "./os.ts";
import type { Win } from "./windows.ts";

export function prompt(os: Os): Win {
  const win = os.windows.open({ title: "Command Prompt", icon: "prompt", width: 640, height: 392 });
  const screen = el("div", "rm-console rm-bars");
  const output = el("div");
  const line = el(
    "div",
    "rm-console-line",
    `<span></span><input spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Command">`,
  );
  const lead = line.querySelector("span")!;
  const input = line.querySelector("input")!;
  screen.append(output, line);
  win.body.append(screen);

  const print = (text: string) => {
    output.append(document.createTextNode(`${text}\n`));
    screen.scrollTop = screen.scrollHeight;
  };
  const command = new Command(
    os.root,
    { print, clear: () => output.replaceChildren(), close: () => win.close() },
    { run: os.run, open: os.open },
  );
  const typed: string[] = [];
  let recalled = 0;

  print(`\n${command.banner}`);
  lead.textContent = command.prompt;

  /** What a key does at the prompt: the arrows recall what was typed before, and Enter has it done. */
  const keyed = async (event: KeyboardEvent) => {
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      recalled = Math.min(typed.length, Math.max(0, recalled + (event.key === "ArrowUp" ? -1 : 1)));
      input.value = typed[recalled] ?? "";
      return;
    }
    if (event.key !== "Enter") {
      return;
    }
    const entered = input.value;
    input.value = "";
    print(`${command.prompt}${entered}`);
    if (entered.trim()) {
      usedSceneControl("desktop_command");
      typed.push(entered);
    }
    recalled = typed.length;
    // Nothing more can be typed until the command has finished, as at a real prompt.
    line.hidden = true;
    await command.execute(entered);
    if (entered.trim()) {
      print("");
    }
    lead.textContent = command.prompt;
    line.hidden = false;
    if (win.el.isConnected && os.windows.active === win) {
      input.focus({ preventScroll: true });
    }
    screen.scrollTop = screen.scrollHeight;
  };
  input.addEventListener("keydown", (event) => void keyed(event));
  // A click anywhere puts the keyboard back on the line, unless it was the end of a selection.
  screen.addEventListener("click", () => {
    if (getSelection()?.isCollapsed !== false) {
      input.focus({ preventScroll: true });
    }
  });
  input.focus({ preventScroll: true });
  return win;
}
