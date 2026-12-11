import { BEZEL, MONITOR } from "./monitor.ts";
import type { Rect } from "./types.ts";

/**
 * Chrome metrics in retro pixels. `desktop.css` uses the same numbers, so the
 * page area lands exactly where this module says it does.
 */
export const CHROME = {
  frame: 4,
  title: 18,
  menu: 20,
  toolbar: 38,
  address: 24,
  sunken: 2,
  statusGap: 2,
  status: 20,
  taskbar: 28,
  margin: 10,
  /** Width kept clear on the left for the desktop shortcuts. */
  shortcuts: 84,
} as const;

/** Retro pixels above, below, and beside the page inside its window. */
export const INSET = {
  top: CHROME.frame + CHROME.title + CHROME.menu + CHROME.toolbar + CHROME.address + CHROME.sunken,
  bottom: CHROME.sunken + CHROME.statusGap + CHROME.status + CHROME.frame,
  side: CHROME.frame + CHROME.sunken,
} as const;

/** Width, in retro pixels, of the scrollbar the browser window draws beside the page. */
export const SCROLLBAR = 16;

/** The desktop is sized as if the monitor were running at about this width. */
const NOMINAL_WIDTH = 1024;
const ASPECT = 4 / 3;

export interface DeskLayout {
  /** CSS pixels per retro pixel; always a whole number of device pixels. */
  unit: number;
  desk: { w: number; h: number };
  window: Rect;
  /** Where the page sits on the desktop. Its size is the visitor's viewport. */
  site: Rect;
  /** Room kept to the right of the page for the window's own scrollbar, in CSS pixels. */
  scrollbar: number;
  /** Outer edge of the monitor housing, in desktop pixels. */
  monitor: Rect;
  /**
   * Zoom level (see `viewAt`) at which the screen fills the viewport: where the computer is
   * comfortable to use.
   */
  screen: number;
  /** Zoom level at which the whole monitor fits the viewport. */
  far: number;
}

/**
 * Lays out a 4:3 desktop around a page that keeps the visitor's viewport size,
 * so the page never reflows. Every edge falls on a device pixel: the page then
 * rasterises exactly as it does outside the canvas.
 *
 * `scrollbar` is the width, in retro pixels, of a scrollbar drawn beside the
 * page. It is wanted where the visitor's own scrollbars float over the page and
 * take no room; where they do take room, the page already has one inside it.
 */
export function solveLayout(viewW: number, viewH: number, dpr: number, scrollbar = 0): DeskLayout {
  const kx = 2 * INSET.side + scrollbar + CHROME.shortcuts + CHROME.margin;
  const ky = INSET.top + INSET.bottom + CHROME.taskbar + 2 * CHROME.margin;
  const nominal = Math.max(
    viewW / (1 - kx / NOMINAL_WIDTH),
    viewH / (1 / ASPECT - ky / NOMINAL_WIDTH),
  );
  const unit = Math.max(1, Math.round((nominal / NOMINAL_WIDTH) * dpr)) / dpr;
  const up = (value: number) => Math.ceil(value * dpr - 1e-6) / dpr;
  const down = (value: number) => Math.floor(value * dpr + 1e-6) / dpr;

  const deskW = up(Math.max(viewW + kx * unit, (viewH + ky * unit) * ASPECT));
  const deskH = up(deskW / ASPECT);
  const winW = viewW + (2 * INSET.side + scrollbar) * unit;
  const winH = viewH + (INSET.top + INSET.bottom) * unit;
  const winX = down(
    CHROME.shortcuts * unit + (deskW - winW - (CHROME.shortcuts + CHROME.margin) * unit) / 2,
  );
  const winY = down((deskH - CHROME.taskbar * unit - winH) / 2);

  const perMetre = deskW / MONITOR.pictureW;
  const edge = BEZEL.edge * perMetre;
  const monitor = {
    x: -edge,
    y: -edge,
    w: deskW + 2 * edge,
    h: deskH + edge + BEZEL.chin * perMetre,
  };
  const fit = Math.min((viewW * 0.94) / monitor.w, (viewH * 0.94) / monitor.h);

  return {
    unit,
    desk: { w: deskW, h: deskH },
    window: { x: winX, y: winY, w: winW, h: winH },
    site: { x: winX + INSET.side * unit, y: winY + INSET.top * unit, w: viewW, h: viewH },
    scrollbar: scrollbar * unit,
    monitor,
    screen: -Math.log(Math.min(viewW / deskW, viewH / deskH)),
    far: -Math.log(fit),
  };
}

/**
 * The same layout with the browser window moved to (x, y). The window stays
 * wholly on the screen, above the taskbar, and on whole device pixels, so the
 * page inside it can still be handed back exactly.
 */
export function placeWindow(layout: DeskLayout, x: number, y: number, dpr: number): DeskLayout {
  const snap = (value: number, most: number) =>
    Math.round(Math.min(Math.max(value, 0), Math.max(0, most)) * dpr) / dpr;
  const left = snap(x, layout.desk.w - layout.window.w);
  const top = snap(y, layout.desk.h - CHROME.taskbar * layout.unit - layout.window.h);
  return {
    ...layout,
    window: { ...layout.window, x: left, y: top },
    site: {
      ...layout.site,
      x: left + (layout.site.x - layout.window.x),
      y: top + (layout.site.y - layout.window.y),
    },
  };
}

/** Where the desktop is drawn: canvas px = scale * desktop px + (x, y), in CSS pixels. */
export interface View {
  scale: number;
  x: number;
  y: number;
}

const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/**
 * The camera for zoom level `u`: 0 shows the page at exactly 1:1, and each unit
 * of `u` shrinks it by a factor of e. The centre moves from the page to the
 * middle of the screen as the screen comes to fill the view, and from there to
 * the middle of the monitor.
 */
export function viewAt(layout: DeskLayout, u: number, viewW: number, viewH: number): View {
  const scale = Math.exp(-u);
  const middle = (rect: Rect) => ({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 });
  const page = middle(layout.site);
  const screen = { x: layout.desk.w / 2, y: layout.desk.h / 2 };
  const monitor = middle(layout.monitor);
  const first = smoothstep(0, layout.screen, u);
  const second = smoothstep(layout.screen, layout.far, u);
  const cx = page.x + (screen.x - page.x) * first + (monitor.x - screen.x) * second;
  const cy = page.y + (screen.y - page.y) * first + (monitor.y - screen.y) * second;
  return { scale, x: viewW / 2 - scale * cx, y: viewH / 2 - scale * cy };
}

/** Rounds a resting view to whole device pixels, so text is drawn as sharply as the page itself. */
export function snapView(view: View, dpr: number): View {
  return {
    scale: view.scale,
    x: Math.round(view.x * dpr) / dpr,
    y: Math.round(view.y * dpr) / dpr,
  };
}

/** How strongly the CRT treatment shows: none on the page, full once the monitor is in frame. */
export function crtStrength(layout: DeskLayout, u: number): number {
  return smoothstep(layout.far * 0.25, layout.far * 0.9, u);
}
