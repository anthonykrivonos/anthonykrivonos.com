/**
 * Pop-up menus: the Start menu, the menus along the top of a window, and the lists that drop from a
 * button.
 */
import { icon, type IconName } from "../icons.ts";
import { boxOf, el, label } from "./dom.ts";

export type Item =
  | "-"
  | {
      /** `&` marks the letter to underline. */
      label: string;
      icon?: IconName;
      action?: () => void;
      /** A further menu. Given as a function, it is worked out each time it opens. */
      items?: Item[] | (() => Item[]);
      disabled?: boolean;
      checked?: boolean;
    };

export interface Anchor {
  /** The corner the menu grows from, in desktop pixels. */
  x: number;
  y: number;
  /** Grow upwards from the corner, as the Start menu does. */
  up?: boolean;
  /** Large rows and a banner down the side. */
  start?: boolean;
}

const MORE = `<svg class="rm-mi-more" viewBox="0 0 4 7" shape-rendering="crispEdges" aria-hidden="true"><path d="M0 0h1v1h1v1h1v1h1v1H3v1H2v1H1v1H0z" fill="currentColor"/></svg>`;
const CHECK = `<svg class="rm-icon" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true"><path d="M4 8h1v1h1v1h1V9h1V8h1V7h1V6h1V5h1v2h-1v1h-1v1H9v1H8v1H7v1H6v-1H5v-1H4z" fill="currentColor"/></svg>`;

export class Menus {
  /** Open menus, outermost first. */
  private readonly stack: HTMLElement[] = [];
  /** The control the open menu hangs from. It looks pressed while the menu is open. */
  private owner: HTMLElement | null = null;

  /** `unit` gives the size of a retro pixel, in desktop pixels. */
  constructor(
    private readonly desk: HTMLElement,
    private readonly banner: string,
    private readonly unit: () => number,
  ) {
    desk.addEventListener(
      "pointerdown",
      (event) => {
        const target = event.target as Element;
        if (
          this.stack.length &&
          !target.closest(".rm-popup") &&
          !(this.owner && this.owner.contains(target))
        ) {
          this.close();
        }
      },
      true,
    );
  }

  get open(): boolean {
    return this.stack.length > 0;
  }

  /** True if the open menu hangs from `control`. */
  from(control: HTMLElement): boolean {
    return this.open && this.owner === control;
  }

  /** Closes every open menu. False if none was open. */
  close(): boolean {
    if (!this.stack.length) {
      return false;
    }
    this.trim(0);
    this.owner?.classList.remove("rm-pressed");
    this.owner = null;
    return true;
  }

  /** Opens a menu, replacing any that is open. */
  show(items: Item[], at: Anchor, owner?: HTMLElement): void {
    this.close();
    this.owner = owner ?? null;
    owner?.classList.add("rm-pressed");
    this.popup(items, at);
  }

  /**
   * Opens `items` below `control`, or closes it if it is already open: what a menu's heading does
   * when clicked.
   */
  toggle(control: HTMLElement, items: () => Item[]): void {
    if (this.from(control)) {
      this.close();
      return;
    }
    const box = boxOf(control, this.desk);
    this.show(items(), { x: box.x, y: box.y + box.h }, control);
  }

  private trim(depth: number) {
    for (const menu of this.stack.splice(depth)) {
      menu.remove();
    }
    this.stack[depth - 1]?.querySelector(".rm-mi-open")?.classList.remove("rm-mi-open");
  }

  private popup(items: Item[], at: Anchor) {
    const depth = this.stack.length;
    const menu = el("div", `rm-popup rm-raised rm-ui${at.start ? " rm-start-menu" : ""}`);
    if (at.start) {
      menu.append(el("div", "rm-start-banner", `<span>${this.banner}</span>`));
    }
    const list = el("div", "rm-popup-items");
    menu.append(list);
    const marks = items.some((item) => item !== "-" && (item.icon || item.checked !== undefined));
    for (const item of items) {
      if (item === "-") {
        list.append(el("div", "rm-mi-rule"));
        continue;
      }
      const mark = item.checked
        ? CHECK
        : item.icon
          ? icon(item.icon)
          : marks
            ? `<span class="rm-icon"></span>`
            : "";
      const row = el(
        "div",
        `rm-mi${item.disabled ? " rm-mi-disabled" : ""}`,
        `${mark}<span class="rm-mi-label">${label(item.label)}</span>${item.items ? MORE : ""}`,
      );
      row.addEventListener("pointerenter", () => {
        if (row.classList.contains("rm-mi-open")) {
          return;
        }
        this.trim(depth + 1);
        if (!item.items || item.disabled) {
          return;
        }
        row.classList.add("rm-mi-open");
        const box = boxOf(row, this.desk);
        const frame = boxOf(menu, this.desk);
        this.popup(typeof item.items === "function" ? item.items() : item.items, {
          x: frame.x + frame.w - 3 * this.unit(),
          y: box.y - 3 * this.unit(),
        });
      });
      row.addEventListener("click", () => {
        if (item.disabled || item.items) {
          return;
        }
        this.close();
        item.action?.();
      });
      list.append(row);
    }
    this.desk.append(menu);
    this.stack.push(menu);

    // Keep it on the screen: a submenu that would run off the right opens to the left of its parent
    // instead.
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const parent = this.stack[depth - 1];
    let x = at.x;
    let y = at.up ? at.y - height : at.y;
    if (x + width > this.desk.offsetWidth) {
      x = parent
        ? boxOf(parent, this.desk).x - width + 3 * this.unit()
        : this.desk.offsetWidth - width;
    }
    if (y + height > this.desk.offsetHeight) {
      y = this.desk.offsetHeight - height;
    }
    menu.style.left = `${Math.max(0, x)}px`;
    menu.style.top = `${Math.max(0, y)}px`;
  }
}

/**
 * Makes a row of headings into a menu bar: a click opens the menu under a
 * heading, and while one is open, moving to another heading opens that instead.
 */
export function menuBar(bar: HTMLElement, menus: Menus, items: (name: string) => Item[]): void {
  const headings = Array.from(bar.querySelectorAll<HTMLElement>("[data-menu]"));
  for (const heading of headings) {
    heading.addEventListener("click", () =>
      menus.toggle(heading, () => items(heading.dataset.menu!)),
    );
    heading.addEventListener("pointerenter", () => {
      if (menus.open && !menus.from(heading) && headings.some((other) => menus.from(other))) {
        menus.toggle(heading, () => items(heading.dataset.menu!));
      }
    });
  }
}
