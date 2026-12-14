/** The window manager: which windows are open, which is in front, and how they are moved about. */
import { GLYPHS, titleButtons } from "../desktop.ts";
import { track } from "@vercel/analytics";
import { icon, type IconName } from "../icons.ts";
import { CHROME } from "../layout.ts";
import { el, escape, on, retro } from "./dom.ts";
import type { Host } from "./host.ts";
import { menuBar, type Item, type Menus } from "./menus.ts";

/** Anything the manager stacks and the taskbar lists. */
export interface Frame {
  readonly el: HTMLElement;
  readonly title: string;
  readonly icon: IconName;
  /** Whether the taskbar has a button for it. Dialogs do not get one. */
  readonly task: boolean;
  /** Minimised, or closed without being thrown away. */
  hidden: boolean;
  /** Called with where a drag has taken its top left corner, in desktop pixels. */
  moveTo: (x: number, y: number) => void;
  /** Where that corner is now. */
  corner: () => { x: number; y: number };
  minimise: () => void;
  restore: () => void;
  close: () => void;
  /** Fills the screen, or goes back to the size it was. */
  maximise: () => void;
}

export interface WindowSpec {
  title: string;
  icon: IconName;
  /** Size of the window's contents, in retro pixels. */
  width: number;
  height: number;
  /** Menus along the top: each a heading and what drops from it. */
  menu?: [string, () => Item[]][];
  /** A dialog has no minimise or maximise button, and no place on the taskbar. */
  dialog?: boolean;
  /** Its contents cannot usefully grow, so it has no maximise button. */
  fixed?: boolean;
  /** Only one of these is ever open: asking again brings it forward. */
  only?: string;
  onClose?: () => void;
}

export class Win implements Frame {
  readonly el = el("div", "rm-win rm-raised rm-ui");
  /** Where the program puts its interface. */
  readonly body = el("div", "rm-win-body");
  readonly icon: IconName;
  readonly task: boolean;
  hidden = false;
  private x = 0;
  private y = 0;
  private maximised = false;
  private readonly caption: HTMLElement;

  constructor(
    private readonly manager: Windows,
    private readonly spec: WindowSpec,
  ) {
    this.icon = spec.icon;
    this.task = !spec.dialog;
    const buttons = spec.dialog
      ? `<div class="rm-title-buttons"><div class="rm-title-button rm-raised" data-win="close" role="button" aria-label="Close">${GLYPHS.close}</div></div>`
      : titleButtons();
    this.el.innerHTML = `<div class="rm-title">${icon(spec.icon)}<span class="rm-title-text"></span>${buttons}</div>${
      spec.menu
        ? `<div class="rm-menu">${spec.menu.map(([name]) => `<span data-menu="${escape(name)}"><u>${escape(name[0]!)}</u>${escape(name.slice(1))}</span>`).join("")}</div>`
        : ""
    }`;
    this.caption = this.el.querySelector(".rm-title-text")!;
    this.caption.textContent = spec.title;
    if (spec.fixed) {
      this.el.querySelector('[data-win="max"]')?.classList.add("rm-disabled");
    }
    if (spec.menu) {
      menuBar(this.el.querySelector(".rm-menu")!, manager.menus, (name) =>
        spec.menu!.find(([heading]) => heading === name)![1](),
      );
    }
    this.body.style.width = retro(spec.width);
    this.body.style.height = retro(spec.height);
    this.el.append(this.body);
  }

  get title(): string {
    return this.caption.textContent;
  }
  set title(text: string) {
    this.caption.textContent = text;
    this.manager.changed();
  }

  get only(): string | undefined {
    return this.spec.only;
  }

  /** Puts the window at a position given in retro pixels. */
  place(x: number, y: number): void {
    this.x = Math.round(x);
    this.y = Math.round(y);
    this.el.style.left = retro(this.x);
    this.el.style.top = retro(this.y);
  }

  corner(): { x: number; y: number } {
    const unit = this.manager.unit;
    return { x: this.x * unit, y: this.y * unit };
  }

  moveTo(x: number, y: number): void {
    if (this.maximised) {
      return;
    }
    const unit = this.manager.unit;
    const desk = this.manager.host.layout.desk;
    // Enough of the title bar stays on the screen to take hold of again.
    const reach = 40;
    this.place(
      Math.min(Math.max(x / unit, reach - this.el.offsetWidth / unit), desk.w / unit - reach),
      Math.min(Math.max(y / unit, 0), desk.h / unit - CHROME.taskbar - CHROME.title - CHROME.frame),
    );
  }

  minimise(): void {
    this.hidden = true;
    this.el.hidden = true;
  }

  restore(): void {
    this.hidden = false;
    this.el.hidden = false;
  }

  maximise(): void {
    if (this.spec.dialog || this.spec.fixed) {
      return;
    }
    this.maximised = !this.maximised;
    this.el.classList.toggle("rm-max", this.maximised);
    this.el.querySelector('[data-win="max"]')!.innerHTML = this.maximised
      ? GLYPHS.restore
      : GLYPHS.maximise;
  }

  close(): void {
    this.manager.remove(this);
    this.spec.onClose?.();
  }
}

export class Windows {
  /** Every window, in the order they were opened: the order of their taskbar buttons. */
  frames: Frame[] = [];
  /** The window in front, which takes the keyboard. */
  active: Frame | null = null;
  private height = 10;
  private opened = 0;

  /** `changed` is called whenever the taskbar would need redrawing. */
  constructor(
    readonly host: Host,
    readonly menus: Menus,
    readonly changed: () => void,
  ) {}

  /** The size of a retro pixel, in desktop pixels. */
  get unit(): number {
    return this.host.layout.unit;
  }

  /** Takes charge of a window that already exists: the browser's. */
  adopt(frame: Frame): void {
    this.frames.push(frame);
    this.wire(frame);
    this.focus(frame);
  }

  open(spec: WindowSpec): Win {
    const existing = spec.only
      ? this.frames.find((frame): frame is Win => frame instanceof Win && frame.only === spec.only)
      : undefined;
    if (existing) {
      this.focus(existing);
      return existing;
    }
    const win = new Win(this, spec);
    if (!spec.dialog) {
      track("desktop_app_opened", { app: spec.icon });
    }
    this.host.desk.append(win.el);
    this.frames.push(win);
    this.wire(win);
    // Dialogs open in the middle of the screen; other windows step down and across from one
    // another.
    const desk = this.host.layout.desk;
    const unit = this.unit;
    const width = win.el.offsetWidth / unit;
    const height = win.el.offsetHeight / unit;
    const free = { w: desk.w / unit, h: desk.h / unit - CHROME.taskbar };
    if (spec.dialog) {
      this.centre(win);
    } else {
      const step = (this.opened++ % 6) * 22;
      win.place(
        Math.max(0, Math.min(150 + step, free.w - width)),
        Math.max(0, Math.min(60 + step, free.h - height)),
      );
    }
    this.focus(win);
    return win;
  }

  /**
   * Puts a window in the middle of the screen: for dialogs, whose size is known only once they are
   * filled in.
   */
  centre(win: Win): void {
    const desk = this.host.layout.desk;
    const unit = this.unit;
    win.place(
      (desk.w - win.el.offsetWidth) / unit / 2,
      (desk.h / unit - CHROME.taskbar - win.el.offsetHeight / unit) / 2.4,
    );
  }

  /** Brings a window that has changed size back inside the screen. */
  keepOnScreen(win: Win): void {
    const at = win.corner();
    win.moveTo(
      Math.min(at.x, Math.max(0, this.host.layout.desk.w - win.el.offsetWidth)),
      Math.min(
        at.y,
        Math.max(0, this.host.layout.desk.h - CHROME.taskbar * this.unit - win.el.offsetHeight),
      ),
    );
  }

  private wire(frame: Frame) {
    frame.el.addEventListener("pointerdown", () => this.focus(frame), true);
    on(frame.el, "click", "[data-win]", (button) => {
      const action = button.dataset.win;
      if (action === "min") {
        this.minimise(frame);
      } else if (action === "max") {
        frame.maximise();
      } else if (action === "close") {
        frame.close();
      }
    });
    const bar = frame.el.querySelector<HTMLElement>(".rm-title")!;
    bar.addEventListener("dblclick", (event) => {
      if (!(event.target as Element).closest(".rm-title-button")) {
        frame.maximise();
      }
    });
    bar.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || (event.target as Element).closest(".rm-title-button")) {
        return;
      }
      // The camera is taken as it stands, so the window follows the pointer even if the view is at
      // an angle.
      const locate = this.host.locator();
      const grip = locate(event.clientX, event.clientY);
      const from = frame.corner();
      bar.setPointerCapture(event.pointerId);
      const drag = (move: PointerEvent) => {
        const at = locate(move.clientX, move.clientY);
        frame.moveTo(from.x + at.x - grip.x, from.y + at.y - grip.y);
      };
      const drop = () => {
        bar.removeEventListener("pointermove", drag);
        bar.removeEventListener("pointerup", drop);
        bar.removeEventListener("pointercancel", drop);
      };
      bar.addEventListener("pointermove", drag);
      bar.addEventListener("pointerup", drop);
      bar.addEventListener("pointercancel", drop);
      event.preventDefault();
    });
  }

  /** Brings a window to the front, restoring it if it was minimised. */
  focus(frame: Frame): void {
    if (frame.hidden) {
      frame.restore();
    }
    if (this.active !== frame) {
      frame.el.style.zIndex = String(++this.height);
      this.active = frame;
    }
    for (const other of this.frames) {
      other.el.classList.toggle("rm-inactive", other !== frame);
    }
    this.changed();
  }

  minimise(frame: Frame): void {
    frame.minimise();
    this.next(frame);
  }

  /** Forgets a window that has closed, and takes its element off the screen. */
  remove(win: Win): void {
    win.el.remove();
    this.frames = this.frames.filter((frame) => frame !== win);
    this.next(win);
  }

  /** After a window has gone, the one that was behind it comes forward. */
  next(gone: Frame): void {
    if (this.active === gone) {
      this.active = null;
      const behind = this.frames
        .filter((frame) => !frame.hidden)
        .sort((a, b) => Number(b.el.style.zIndex) - Number(a.el.style.zIndex))[0];
      if (behind) {
        this.focus(behind);
        return;
      }
    }
    for (const other of this.frames) {
      other.el.classList.toggle("rm-inactive", other !== this.active);
    }
    this.changed();
  }
}
