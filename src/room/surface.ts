/**
 * What the page is shown on once it has left the page: the glass of the
 * monitor, with the room around it.
 *
 * There are two ways of doing it. Where the browser can draw a page's elements
 * into a canvas, they are drawn there, as a picture on the glass, by the same
 * hand that draws the room (`Painted`). Where it cannot, the elements stay
 * what they are and are tilted into place with CSS, over a canvas that holds
 * only the room (`Tilted`). The first is the truer: its picture bows with the
 * glass, and nothing of it can be told from the rest of the room. The second
 * runs where the first does not.
 */
import { inSight, invert, magnification, type Mat3, type Pose } from "./camera.ts";
import type { Desktop } from "./desktop.ts";
import type { DeskLayout } from "./layout.ts";
import { MONITOR } from "./monitor.ts";
import { planRaster, planWhole, type Raster } from "./raster.ts";
import { ScreenRenderer } from "./renderer.ts";
import { LIT, type Tube } from "./tube.ts";
import type { DrawableCanvas, ElementGL } from "./types.ts";

/** A frame: where the camera is, and what it needs to be shown as it should be. */
export interface Shown {
  layout: DeskLayout;
  pose: Pose;
  viewW: number;
  viewH: number;
  dpr: number;
  /** How strongly the glass shows as glass, from 0 on the page to 1 with the monitor in view. */
  fx: number;
  /** The view is at rest on the page, which is then all there is to see. */
  exact: boolean;
  /** The camera has stopped, and which way it was last going. */
  settled: boolean;
  zoomingIn: boolean;
  /** The page's colour, as the screen shines it. */
  glow: [number, number, number];
  /**
   * The camera has its eye to the telescope: there is no room to see, and nothing of the page is
   * shown.
   */
  away?: boolean;
  /**
   * The picture as the monitor's tube has it, if its display is not simply on: going out, out, or
   * coming on again.
   */
  tube?: Tube;
}

export interface Surface {
  /** What is put into the page, and taken out of it again. The desktop is somewhere inside it. */
  readonly root: HTMLElement;
  /** Where the room is drawn, and through what. */
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  /** True once the graphics card has let go of it. It cannot be used again. */
  readonly lost: boolean;
  /**
   * True if the page's elements reach the screen a frame or two after they are moved in, so that a
   * still of the page has to cover for them until they do.
   */
  readonly late: boolean;
  /**
   * Whether a pointer that is on `target` is on the room itself, and on nothing of the computer's.
   */
  bare: (target: EventTarget | null) => boolean;
  /** Sizes it for the viewport, in CSS pixels, at so many device pixels to each. */
  resize: (viewW: number, viewH: number, dpr: number) => void;
  /** Asks to be drawn on before the next frame: what it was made with is then called. */
  request: () => void;
  /**
   * Says that the desktop has changed shape, so that nothing kept of how it looked is of any use.
   */
  reset: () => void;
  /** Shows a frame. `room` draws the room, and is called when it is the room's turn. */
  show: (shown: Shown, room: () => void) => void;
}

/**
 * True where the browser can draw a page's elements into a canvas, and move them there without
 * disturbing them.
 */
export function paintable(): boolean {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("content", "drawable");
  return (
    (canvas as { content?: string }).content === "drawable" &&
    "updateElementGeometry" in canvas &&
    "requestPaint" in canvas &&
    typeof WebGL2RenderingContext === "function" &&
    "texElementSubImage2D" in WebGL2RenderingContext.prototype
  );
}

/**
 * The page as a picture on the glass. Its elements are children of a `<canvas content="drawable">`;
 * each frame they are drawn into a texture, the texture is drawn onto the glass over the room, and
 * the browser is told where they have ended up, so that it goes on finding them under the pointer.
 */
export class Painted implements Surface {
  readonly canvas = document.createElement("canvas") as DrawableCanvas;
  readonly late = true;
  private readonly renderer: ScreenRenderer;
  private raster: Raster | null = null;

  constructor(
    private readonly desktop: Desktop,
    draw: () => void,
  ) {
    this.canvas.className = "rm-canvas";
    this.canvas.setAttribute("content", "drawable");
    this.canvas.append(desktop.root);
    this.renderer = new ScreenRenderer(this.canvas);
    this.canvas.addEventListener("paint", draw);
  }

  get root(): DrawableCanvas {
    return this.canvas;
  }
  get gl(): ElementGL {
    return this.renderer.gl;
  }
  get lost(): boolean {
    return this.renderer.lost;
  }
  bare(target: EventTarget | null): boolean {
    return target === this.canvas;
  }

  resize(viewW: number, viewH: number, dpr: number): void {
    this.canvas.width = Math.round(viewW * dpr);
    this.canvas.height = Math.round(viewH * dpr);
    this.canvas.style.width = `${viewW}px`;
    this.canvas.style.height = `${viewH}px`;
    this.raster = null;
  }

  request(): void {
    this.canvas.requestPaint();
  }
  reset(): void {
    this.raster = null;
  }

  show(
    {
      layout,
      pose,
      viewW,
      viewH,
      dpr,
      fx,
      exact,
      settled,
      zoomingIn,
      glow,
      away,
      tube = LIT,
    }: Shown,
    room: () => void,
  ): void {
    if (away) {
      room();
      return;
    }
    // From where the camera stands to look at some other things the monitor cannot be seen, and on
    // the way there it may be beside the camera, with none of the page in front of it to be seen at
    // any size. The page is then not drawn at all: only the room, and the dark that the glass's own
    // pass lays on the corners of it.
    const size = pose.flat ? pose.flat.scale : magnification(pose, layout);
    if (!(size > 0) || !inSight(pose, layout, viewW, viewH)) {
      room();
      this.renderer.dusk(fx);
      return;
    }
    const options = {
      viewW,
      viewH,
      dpr,
      desk: layout.desk,
      settled,
      zoomingIn,
      maxPixels: this.canvas.width * this.canvas.height * 2.4,
      maxSize: this.renderer.maxTextureSize,
    };
    this.raster = pose.flat
      ? planRaster(pose.flat, options, this.raster)
      : planWhole(size, options, this.raster);
    // With its display out there is no picture to draw the page for: only the dark glass, and what
    // it reflects.
    if (tube.bright > 0) {
      this.renderer.upload(this.desktop.root, this.raster);
    }
    room();
    this.renderer.draw({ layout, pose, raster: this.raster, dpr, fx, exact, glow, tube });
    const m = pose.toCanvas;
    this.canvas.updateElementGeometry(this.desktop.root, {
      canvasTransform: new DOMMatrix([
        m[0],
        m[3],
        0,
        m[6],
        m[1],
        m[4],
        0,
        m[7],
        0,
        0,
        1,
        0,
        m[2],
        m[5],
        0,
        m[8],
      ]),
    });
  }
}

const times = (a: Mat3, b: Mat3): Mat3 => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
  a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
  a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
  a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
  a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
  a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
  a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
  a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
  a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
];
/** The same mapping, of something whose corner is at (x, y) of what `m` maps. */
const from = (m: Mat3, x: number, y: number): Mat3 => times(m, [1, 0, x, 0, 1, y, 0, 0, 1]);
/**
 * A mapping of a plane as CSS has it: the same numbers, in the order and the four-by-four shape
 * `matrix3d` takes.
 */
export function tilt(m: Mat3): string {
  const k = 1 / m[8];
  return `matrix3d(${[m[0] * k, m[3] * k, 0, m[6] * k, m[1] * k, m[4] * k, 0, m[7] * k, 0, 0, 1, 0, m[2] * k, m[5] * k, 0, 1].join(",")})`;
}

/**
 * The page as itself, tilted. Its elements stay elements. They sit in a stack of three: the opening
 * in the monitor's bezel, which is what hides the edge of the picture when the monitor is seen from
 * one side; the glass behind that; and the desktop on the glass. Each is laid where the camera sees
 * it by a CSS transform, over a canvas with the room on it.
 *
 * What is laid over the picture, to make glass of it, is laid over it here too, as far as CSS can:
 * the dark at its corners, the shine, and the lines it is drawn in. It cannot be bowed.
 */
export class Tilted implements Surface {
  readonly root = document.createElement("div");
  readonly canvas = document.createElement("canvas");
  readonly gl: WebGL2RenderingContext;
  readonly late = false;
  lost = false;
  private readonly opening = document.createElement("div");
  private readonly glass = document.createElement("div");
  private readonly tube = document.createElement("div");
  private readonly dusk = document.createElement("div");
  private asked = false;

  constructor(
    private readonly desktop: Desktop,
    private readonly draw: () => void,
  ) {
    this.root.className = "rm-canvas rm-tilted";
    this.canvas.className = "rm-scene";
    this.dusk.className = "rm-dusk";
    this.opening.className = "rm-opening";
    this.glass.className = "rm-glass";
    this.tube.className = "rm-tube";
    this.glass.append(desktop.root, this.tube);
    this.opening.append(this.glass);
    this.root.append(this.canvas, this.dusk, this.opening);
    const gl = this.canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
    });
    if (!gl) {
      throw new Error("WebGL 2 is unavailable");
    }
    this.gl = gl;
    this.canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      this.lost = true;
    });
  }

  bare(target: EventTarget | null): boolean {
    return (
      target === this.canvas ||
      target === this.opening ||
      target === this.glass ||
      target === this.root
    );
  }

  resize(viewW: number, viewH: number, dpr: number): void {
    this.canvas.width = Math.round(viewW * dpr);
    this.canvas.height = Math.round(viewH * dpr);
    this.root.style.width = `${viewW}px`;
    this.root.style.height = `${viewH}px`;
  }

  request(): void {
    if (this.asked) {
      return;
    }
    this.asked = true;
    requestAnimationFrame(() => {
      this.asked = false;
      this.draw();
    });
  }

  reset(): void {
    // Nothing is kept here of how the desktop looked.
  }

  show({ layout, pose, viewW, viewH, fx, away, tube = LIT }: Shown, room: () => void): void {
    room();
    // With an eye to the telescope there is no room, and nothing is laid over it. From where the
    // monitor cannot be seen there is the room, and the dark at its corners, and no page.
    const seen = !away && inSight(pose, layout, viewW, viewH);
    this.dusk.style.visibility = away ? "hidden" : "";
    this.opening.style.visibility = seen ? "" : "hidden";
    this.dusk.style.opacity = String(fx);
    if (!seen) {
      return;
    }
    const perMetre = layout.desk.w / MONITOR.pictureW;
    const px = (value: number) => `${value}px`;
    const margin = MONITOR.margin * perMetre;
    const flare = MONITOR.flare * perMetre;
    const { w, h } = layout.desk;
    // The opening, in its own plane, a little in front of the glass: that much larger than the
    // glass all round.
    const opening = from(pose.lipToCanvas, -margin - flare, -margin - flare);
    Object.assign(this.opening.style, {
      width: px(w + 2 * (margin + flare)),
      height: px(h + 2 * (margin + flare)),
      borderRadius: px(MONITOR.openRadius * perMetre),
      transform: tilt(opening),
    });
    // The glass, as it is seen through the opening, with the picture inside its dark edge.
    const glass = times(invert(opening), from(pose.toCanvas, -margin, -margin));
    Object.assign(this.glass.style, {
      width: px(w + 2 * margin),
      height: px(h + 2 * margin),
      borderRadius: px(MONITOR.glassRadius * perMetre),
      transform: tilt(glass),
    });
    const corner = px(w * 0.02 * fx);
    // The picture as the tube has it: all of the glass and as it is, unless its display is going
    // out or coming on. Round what picture there is, the glass is then seen as the room has drawn
    // it, underneath: this is laid over that only as far as the picture is still all there (see the
    // shader in renderer.ts, which does the same).
    const whole = tube.wide === 1 && tube.tall === 1 && tube.bright === 1;
    const cover =
      Math.min(1, tube.bright) * Math.min(1, Math.max(0, Math.min(tube.wide, tube.tall)));
    this.glass.style.backgroundColor = whole ? "" : `rgba(3, 3, 4, ${cover})`;
    Object.assign(this.desktop.root.style, {
      left: px(margin),
      top: px(margin),
      borderRadius: corner,
      visibility: tube.bright > 0 ? "" : "hidden",
      transform: whole ? "" : `scale(${tube.wide}, ${tube.tall})`,
      opacity: whole ? "" : String(Math.min(1, tube.bright)),
      filter: whole ? "" : `brightness(${1 + tube.hot * 3})`,
    });
    Object.assign(this.tube.style, {
      left: px(margin),
      top: px(margin),
      width: px(w),
      height: px(h),
      borderRadius: corner,
      opacity: String(fx * cover),
      boxShadow: `inset 0 0 ${px(margin * 2)} rgba(0, 0, 0, 0.5)`,
    });
    // Its lines are drawn only where they would be seen: a few pixels apart on the screen, at the
    // least.
    const pitch = (h / 262) * Math.max(magnification(pose, layout), 1e-6);
    this.tube.style.setProperty("--lines", String(Math.min(1, Math.max(0, (pitch - 2) / 1.5))));
    this.tube.style.setProperty("--pitch", px(h / 262));
  }
}
