/**
 * Shutting the computer down and starting it up again. The room is lit by the screen, so it follows
 * along.
 */
import { icon } from "../icons.ts";
import { el, escape } from "./dom.ts";
import { COMPUTER, OS_NAME } from "./files.ts";
import type { Host } from "./host.ts";

const BIOS = [
  `${COMPUTER} Turbo BIOS v1.07`,
  "Copyright (C) 1993-97",
  "",
  "80486DX2 CPU at 66MHz",
  "Memory Test :  16384K OK",
  "",
  "Detecting IDE drives ...",
  "  Primary Master   : 540MB Hard Disk",
  "  Secondary Master : 24X CD-ROM",
  "",
  `Starting ${OS_NAME}...`,
];

const [first, ...rest] = OS_NAME.split(" ");
const SPLASH = `${icon("logo")}<span><b>${escape(first!)}</b> <span>${escape(rest.join(" "))}</span></span><div class="rm-power-bar"></div>`;

export class Power {
  /** "off" once it is safe to turn off: the next click or key starts it again. */
  state: "on" | "off" | "busy" = "on";
  private readonly screen = el("div", "rm-power");
  private timers: number[] = [];

  constructor(private readonly host: Host) {
    host.desk.append(this.screen);
    this.screen.addEventListener("click", () => this.wake());
  }

  /** Starts the computer if it is off. */
  wake(): void {
    if (this.state === "off") {
      this.boot();
    }
  }

  private later(ms: number, then: () => void) {
    this.timers.push(window.setTimeout(then, ms));
  }

  private show(html: string, level: number) {
    this.screen.classList.add("rm-on");
    this.screen.innerHTML = html;
    this.host.shine(level);
  }

  shutDown(restart: boolean): void {
    this.cancel();
    this.state = "busy";
    this.show(
      `<div class="rm-power-safe" style="color:#c0c0c0">${escape(OS_NAME)} is shutting down...</div>`,
      0.3,
    );
    this.later(1500, () => {
      if (restart) {
        this.boot();
        return;
      }
      this.state = "off";
      this.show(
        `<div class="rm-power-safe">It is now safe to turn off<br>your computer.</div>`,
        0.04,
      );
    });
  }

  private boot() {
    this.cancel();
    this.state = "busy";
    this.show(`<div class="rm-power-text"></div>`, 0.12);
    const text = this.screen.firstElementChild!;
    BIOS.forEach((line, i) =>
      this.later(250 + i * 190, () => {
        text.textContent += `${line}\n`;
      }),
    );
    const counted = 250 + BIOS.length * 190 + 500;
    this.later(counted, () => this.show(`<div class="rm-power-splash">${SPLASH}</div>`, 0.85));
    this.later(counted + 2200, () => this.on());
  }

  private cancel() {
    for (const timer of this.timers) {
      clearTimeout(timer);
    }
    this.timers = [];
  }

  /** Goes straight to the desktop, whatever was happening. */
  on(): void {
    if (this.state === "on") {
      return;
    }
    this.cancel();
    this.state = "on";
    this.screen.classList.remove("rm-on");
    this.screen.replaceChildren();
    this.host.shine(1);
  }
}
