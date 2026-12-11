/**
 * The page, as the stage has to do with it: moving what is on it without disturbing it, telling how
 * far it and the things on it have been scrolled, and showing what it has to ask for the room with.
 */
import type { Movable } from "../types.ts";

/** Let the room paint to the safe-area edges; restore this page's viewport when it comes back. */
export function useRoomViewport(): (() => void) | undefined {
  if (!matchMedia("(any-pointer: coarse)").matches) {
    return undefined;
  }
  const viewport = document.head.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  const content = viewport?.content;
  if (viewport) {
    viewport.content += ", viewport-fit=cover";
  }
  // Some toolbar pixels belong to the browser. Give those the room's backdrop too.
  const theme = document.createElement("meta");
  theme.name = "theme-color";
  theme.content = getComputedStyle(document.documentElement).backgroundColor;
  document.head.prepend(theme);
  return () => {
    theme.remove();
    if (viewport && content !== undefined) {
      viewport.content = content;
    }
  };
}

/**
 * Moves an element without disturbing it, where the browser can: its focus, its scrolling and what
 * is playing in it stay as they were.
 */
export const move = (parent: Element, node: Node, sibling: Node | null): void => {
  if ("moveBefore" in parent) {
    (parent as unknown as Movable).moveBefore(node, sibling);
  } else {
    parent.insertBefore(node, sibling);
  }
};

/**
 * True for the elements of `<body>` that are the page itself, rather than its scripts and styles.
 */
export const isContent = (node: Element): boolean =>
  !/^(SCRIPT|STYLE|LINK|TEMPLATE|NOSCRIPT)$/.test(node.tagName) && node.id !== "__dev-build-error";

/**
 * True if an element has been scrolled to its end, or has nowhere to scroll to. The page itself is
 * as tall as what is seen of it, which on a phone is more than it says once the browser's own bars
 * have slid away.
 */
export const ended = (node: Element): boolean => {
  const visible =
    node === document.documentElement && visualViewport
      ? Math.max(node.clientHeight, visualViewport.height * visualViewport.scale)
      : node.clientHeight;
  return node.scrollHeight - node.scrollTop - visible < 1.5;
};

/** True if an element can still be scrolled the way the wheel is turning. */
export function scrolls(node: Element, down: boolean): boolean {
  if (node.scrollHeight <= node.clientHeight) {
    return false;
  }
  const overflow = getComputedStyle(node).overflowY;
  return (
    (overflow === "auto" || overflow === "scroll") && (down ? !ended(node) : node.scrollTop > 0.5)
  );
}

/**
 * Whether the page has been scrolled as far down as it goes, with nothing under `target` that could
 * be scrolled further instead.
 */
export function finished(target: EventTarget | null): boolean {
  if ((visualViewport?.scale ?? 1) > 1.01) {
    return false;
  }
  // Anything smaller under the pointer that scrolls comes first, as it would without the room.
  const root = document.documentElement;
  for (
    let node = target instanceof Element ? target : null;
    node && node !== document.body && node !== root;
    node = node.parentElement
  ) {
    if (scrolls(node, true)) {
      return false;
    }
  }
  return ended(root);
}

/**
 * True where scrollbars float over the content and take no room in the layout, so that the
 * computer's window has to show one of its own; and where one of its own would be drawn. A phone's
 * browser may draw none whatever it is told, and the window is then better without the room for
 * one.
 */
export function overlayScrollbars(): boolean {
  const probe = document.createElement("div");
  const drawn = document.createElement("style");
  probe.style.cssText = "position:absolute;top:-999px;width:50px;height:50px;overflow:scroll";
  drawn.textContent = ".rm-probe::-webkit-scrollbar{width:16px}";
  document.body.append(probe, drawn);
  const overlay = probe.offsetWidth === probe.clientWidth;
  probe.className = "rm-probe";
  const own = probe.offsetWidth !== probe.clientWidth;
  probe.remove();
  drawn.remove();
  return overlay && own;
}

/**
 * Shows what a page has at its foot to ask for the room with: a button, which every page comes with
 * hidden, since there may be no room to ask for. It is shown once the room is built, and so is
 * never there to be pressed in vain.
 */
export function offer(): void {
  document.querySelectorAll<HTMLElement>("[data-room-out]").forEach((asking) => {
    asking.hidden = false;
  });
}
