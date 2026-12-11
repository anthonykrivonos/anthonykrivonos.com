import { icon, type IconName } from "./icons.ts";
import type { DeskLayout } from "./layout.ts";

export const BROWSER_NAME = "Internet Voyager";

const glyph = (path: string, width: number, height: number) =>
  `<svg viewBox="0 0 ${width} ${height}" shape-rendering="crispEdges" aria-hidden="true"><path d="${path}" fill="#000"/></svg>`;
export const GLYPHS = {
  minimise: glyph("M0 5h6v2H0z", 8, 7),
  maximise: glyph("M0 0h8v7H0zM1 2v4h6V2z", 8, 7),
  restore: glyph("M2 0h6v5H6v2H0V2h2zM3 1v1h3v2h1V1zM1 4v2h4V4z", 8, 7),
  close: glyph("M0 0h2l2 2 2-2h2L5 3.5 8 7H6L4 5 2 7H0l3-3.5z", 8, 7),
  down: glyph("M0 0h7L3.5 4z", 7, 4),
};

const tool = (name: IconName, label: string, dim = false) =>
  `<div class="rm-tool${dim ? " rm-tool-dim" : ""}" data-tool="${name}" role="button">${icon(name)}<span>${label}</span></div>`;
const shortcut = (open: string, name: IconName, label: string) =>
  `<div class="rm-shortcut" data-open="${open}">${icon(name)}<span>${label}</span></div>`;
const menu = (label: string) =>
  `<span data-menu="${label.toLowerCase()}"><u>${label[0]}</u>${label.slice(1)}</span>`;

/**
 * The three buttons at the right of a title bar. `maximise` is the action its middle button
 * performs.
 */
export const titleButtons = (maximise = "max"): string => `
<div class="rm-title-buttons">
  <div class="rm-title-button rm-raised" data-win="min" role="button" aria-label="Minimise">${GLYPHS.minimise}</div>
  <div class="rm-title-button rm-raised" data-win="${maximise}" role="button" aria-label="Maximise">${GLYPHS.maximise}</div>
  <div class="rm-title-button rm-raised" data-win="close" role="button" aria-label="Close">${GLYPHS.close}</div>
</div>`;

const MARKUP = `
<div class="rm-shortcuts rm-ui">
  ${shortcut("computer", "computer", "My Computer")}
  ${shortcut("documents", "folder", "My Documents")}
  ${shortcut("internet", "globe", "The Internet")}
  ${shortcut("bin", "bin", "Recycle Bin")}
  ${shortcut("readme", "document", "Read Me")}
  ${shortcut("prompt", "prompt", "Command Prompt")}
  ${shortcut("mines", "mine", "Mines")}
</div>
<div class="rm-window rm-raised">
  <div class="rm-title rm-ui">
    ${icon("globe")}<span class="rm-title-text"></span>
    ${titleButtons("page")}
  </div>
  <div class="rm-menu rm-ui">${["File", "Edit", "View", "Go", "Favorites", "Help"].map(menu).join("")}</div>
  <div class="rm-toolbar rm-ui rm-groove">
    ${tool("back", "Back", true)}${tool("forward", "Forward", true)}${tool("stop", "Stop", true)}${tool("refresh", "Refresh")}${tool("home", "Home")}
    <div class="rm-divider rm-groove"></div>
    ${tool("search", "Search")}${tool("favorites", "Favorites")}${tool("history", "History")}
    <div class="rm-throbber">${icon("logo")}</div>
  </div>
  <div class="rm-address rm-ui">
    <span>A<u>d</u>dress</span>
    <div class="rm-address-box rm-sunken">${icon("globe")}<input class="rm-address-url" spellcheck="false" autocomplete="off" aria-label="Address"><div class="rm-address-arrow rm-raised" data-tool="addresses" role="button">${GLYPHS.down}</div></div>
  </div>
  <div class="rm-view rm-sunken"><div class="rm-site"><div class="rm-site-body"></div></div></div>
  <div class="rm-status rm-ui">
    <div class="rm-groove rm-status-text">Done</div>
    <div class="rm-groove rm-status-zone">${icon("globe")}Internet zone</div>
  </div>
</div>
<div class="rm-taskbar rm-ui">
  <div class="rm-start rm-raised" role="button">${icon("logo")}Start</div>
  <div class="rm-tasks"><div class="rm-task rm-task-active">${icon("globe")}<span class="rm-task-text"></span></div></div>
  <div class="rm-tray rm-groove">${icon("speaker")}<span class="rm-clock"></span></div>
</div>`;

/**
 * The retro desktop: a browser window around the page, on a 4:3 screen. This is
 * only what it takes to draw it. What makes it work, from the Start menu to the
 * browser's buttons, is loaded separately (see `os/shell.ts`).
 */
export class Desktop {
  /** The drawable root. */
  readonly root = document.createElement("div");
  /** The browser's window. */
  readonly window: HTMLElement;
  /** Scrolls the page, standing in for the browser viewport. */
  readonly site: HTMLElement;
  /** Holds the page's own elements, standing in for `<body>`. */
  readonly body: HTMLElement;
  private readonly address: HTMLInputElement;
  private readonly clock: HTMLElement;
  private timer = 0;

  /**
   * `ownScrollbar` gives the browser window a scrollbar beside the page, for where the visitor's
   * own take no room.
   */
  constructor(ownScrollbar: boolean) {
    this.root.className = "rm-desk";
    this.root.setAttribute("drawable", "");
    this.root.innerHTML = MARKUP;
    const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
      this.root.querySelector<T>(selector)!;
    this.site = find(".rm-site");
    this.body = find(".rm-site-body");
    this.window = find(".rm-window");
    this.address = find<HTMLInputElement>(".rm-address-url");
    this.clock = find(".rm-clock");
    // Where the visitor's scrollbars do take room, the page keeps the one it has, at the width it
    // has.
    for (const name of ["rm-own-scrollbar", "rm-bars"]) {
      this.site.classList.toggle(name, ownScrollbar);
    }
    this.site.tabIndex = -1;
    // Until the software has loaded, the address can be read and copied but not changed.
    this.address.readOnly = true;
  }

  /**
   * Called when the browser window asks to fill the screen: its maximise button, or a double-click
   * on its title bar.
   */
  onMaximise(handler: () => void): void {
    this.window.addEventListener("click", (event) => {
      if ((event.target as Element).closest('[data-win="page"]')) {
        handler();
      }
    });
    this.window.querySelector(".rm-title")!.addEventListener("dblclick", (event) => {
      if (!(event.target as Element).closest(".rm-title-button")) {
        handler();
      }
    });
  }

  apply(layout: DeskLayout): void {
    const px = (value: number) => `${value}px`;
    this.root.style.setProperty("--r", px(layout.unit));
    this.root.style.width = px(layout.desk.w);
    this.root.style.height = px(layout.desk.h);
    Object.assign(this.window.style, {
      left: px(layout.window.x),
      top: px(layout.window.y),
      width: px(layout.window.w),
      height: px(layout.window.h),
    });
    // The scrollbar is outside the page's own width, so the page is laid out exactly as it is in
    // the viewport.
    this.site.style.width = px(layout.site.w + layout.scrollbar);
    this.site.style.height = px(layout.site.h);
  }

  /**
   * Mirrors the real document: its title, its address, and the styles `<body>`
   * gives the page. Returns the page's background colour, which lights the room.
   */
  describe(): [number, number, number] {
    const title = `${document.title} - ${BROWSER_NAME}`;
    this.root.querySelector(".rm-title-text")!.textContent = title;
    const task = this.root.querySelector(".rm-task-text");
    if (task) {
      task.textContent = title;
    }
    this.address.value = location.href;
    const style = getComputedStyle(document.body);
    this.site.style.background = style.backgroundColor;
    this.body.className = `rm-site-body ${document.body.className}`.trim();
    this.body.style.margin = style.margin;
    const [r = 255, g = 255, b = 255] = (style.backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
    return [r / 255, g / 255, b / 255];
  }

  startClock(): void {
    const tick = () => {
      const time = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      if (this.clock.textContent !== time) {
        this.clock.textContent = time;
      }
    };
    tick();
    this.timer = window.setInterval(tick, 1000);
  }
  stopClock(): void {
    clearInterval(this.timer);
  }
}
