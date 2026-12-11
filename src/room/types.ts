/** HTML-in-Canvas members that TypeScript's DOM library does not describe yet. */

export interface ElementImageConfig {
  /** Source rectangle, in CSS pixels of the element. */
  sx?: number;
  sy?: number;
  swidth?: number;
  sheight?: number;
  /** Destination size, in texels. */
  width?: number;
  height?: number;
}

export interface CanvasPaintEvent extends Event {
  readonly changedElements: readonly Element[];
}

export interface DrawableCanvas extends HTMLCanvasElement {
  requestPaint: () => void;
  updateElementGeometry: (
    element: Element,
    options?: { canvasTransform?: DOMMatrixInit; preserveHitTestOrder?: boolean },
  ) => void;
}

export interface ElementGL extends WebGL2RenderingContext {
  texElementSubImage2D: (
    target: number,
    level: number,
    xoffset: number,
    yoffset: number,
    element: Element,
    config?: ElementImageConfig,
  ) => void;
}

/** `moveBefore` relocates a node without resetting its state (focus, scroll, animations). */
export type Movable = Element & { moveBefore: (node: Node, child: Node | null) => void };

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The parts of the Navigation API used here, which TypeScript's DOM library does not describe yet.
 */
export interface NavigateEvent extends Event {
  readonly canIntercept: boolean;
  readonly hashChange: boolean;
  readonly downloadRequest: string | null;
  readonly formData: FormData | null;
  readonly navigationType: "push" | "replace" | "reload" | "traverse";
  readonly destination: {
    readonly url: string;
    readonly key: string;
    readonly sameDocument: boolean;
  };
  readonly signal: AbortSignal;
  intercept: (options: {
    handler?: () => Promise<void>;
    scroll?: "manual" | "after-transition";
    focusReset?: "manual" | "after-transition";
  }) => void;
}

interface NavigationResult {
  committed: Promise<unknown>;
  finished: Promise<unknown>;
}

export interface Navigation extends EventTarget {
  readonly currentEntry: NavigationHistoryEntry | null;
  entries: () => NavigationHistoryEntry[];
  navigate: (url: string, options?: { history?: "auto" | "push" | "replace" }) => NavigationResult;
  reload: () => NavigationResult;
  back: () => NavigationResult;
  forward: () => NavigationResult;
  traverseTo: (key: string) => NavigationResult;
}
