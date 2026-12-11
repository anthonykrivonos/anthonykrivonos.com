import type { DeskLayout } from "../layout.ts";

/** What the computer's software asks of the stage it is drawn on. */
export interface Host {
  /** The screen: the desktop and everything on it. */
  readonly desk: HTMLElement;
  /** The browser's window, and the box inside it that scrolls the page. */
  readonly browser: HTMLElement;
  readonly site: HTMLElement;
  /** True while the page is inside the monitor rather than filling the viewport. */
  readonly active: boolean;
  /** How the desktop is laid out for the present viewport. */
  readonly layout: DeskLayout;
  /**
   * Maps points of the viewport to desktop pixels, for as long as the camera stays where it is now.
   */
  locator: () => (clientX: number, clientY: number) => { x: number; y: number };
  /** Moves the browser window. It stays on the screen and on whole device pixels. */
  moveBrowser: (x: number, y: number) => void;
  /** Zooms in until the page fills the viewport again. */
  toPage: () => void;
  /** Swaps in another page of this site, wherever the page happens to be. */
  showPage: (next: Document) => void;
  /** How brightly the screen shines on the room: 1 when it is on, 0 when the computer is off. */
  shine: (level: number) => void;
}

/** What the stage asks of the software. */
export interface Software {
  /** The desktop has been laid out afresh, or the page in the browser has changed. */
  refresh: () => void;
  /** Makes sure the page can be seen: screen on, browser open and in front, nothing over it. */
  present: () => void;
  /** Closes whatever is open on top, such as a menu. False if there was nothing to close. */
  dismiss: () => boolean;
}

/**
 * The site's own content, written into the bundle when the site is built. It fills the computer's
 * folders and menus.
 */
export interface SiteFiles {
  name: string;
  posts: { title: string; path: string; date: string }[];
  pages: { title: string; path: string }[];
  /** Downloads of the CV, when the site has them. */
  cv?: { pdf: string; text: string };
  links: { title: string; url: string }[];
  news: { title: string; outlet: string; url: string }[];
  projects: { title: string; url: string }[];
}
