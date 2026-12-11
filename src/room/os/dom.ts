/** Small helpers for building the computer's interface out of DOM. */

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  html = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (html) {
    node.innerHTML = html;
  }
  return node;
}

export const escape = (text: string): string =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A label as markup, with the letter after `&` underlined, as menus mark their shortcuts. */
export const label = (text: string): string => escape(text).replace(/&amp;(\w)/, "<u>$1</u>");

/** A length in retro pixels, as CSS. */
export const retro = (pixels: number): string => `calc(var(--r) * ${pixels})`;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Where an element is on the desktop, in the desktop's own pixels. The screen is
 * drawn through a camera, so the browser's viewport rectangles are no use here.
 */
export function boxOf(node: HTMLElement, desk: HTMLElement): Box {
  let x = 0;
  let y = 0;
  for (
    let at: HTMLElement | null = node;
    at && at !== desk;
    at = at.offsetParent as HTMLElement | null
  ) {
    x += at.offsetLeft;
    y += at.offsetTop;
  }
  return { x, y, w: node.offsetWidth, h: node.offsetHeight };
}

/** Runs `handler` for clicks on, or inside, elements matching `selector`. */
export function on<E extends keyof HTMLElementEventMap>(
  root: HTMLElement,
  type: E,
  selector: string,
  handler: (target: HTMLElement, event: HTMLElementEventMap[E]) => void,
  capture = false,
): void {
  root.addEventListener(
    type,
    (event) => {
      const target = (event.target as Element | null)?.closest<HTMLElement>(selector);
      if (target && root.contains(target)) {
        handler(target, event);
      }
    },
    capture,
  );
}
