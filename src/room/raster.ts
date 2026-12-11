import type { View } from "./layout.ts";

/** The part of the desktop held in the texture, and how finely it was drawn. */
export interface Raster {
  /** Desktop-space rectangle covered by the texture. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Texels per desktop pixel. */
  scale: number;
  /** Texture size in texels. */
  width: number;
  height: number;
  /** True when every texel sits exactly on one device pixel. */
  exact: boolean;
  /** Device pixel of texel (0, 0) when `exact`. */
  ox: number;
  oy: number;
}

export interface RasterOptions {
  viewW: number;
  viewH: number;
  dpr: number;
  desk: { w: number; h: number };
  /** The camera is at rest, so the texture can be drawn pixel for pixel. */
  settled: boolean;
  zoomingIn: boolean;
  maxPixels: number;
  maxSize: number;
}

const same = (a: Raster, b: Raster) =>
  a.exact === b.exact &&
  a.width === b.width &&
  a.height === b.height &&
  a.ox === b.ox &&
  a.oy === b.oy &&
  Math.abs(a.x - b.x) < 1e-7 &&
  Math.abs(a.y - b.y) < 1e-7 &&
  Math.abs(a.scale - b.scale) < 1e-9;

/**
 * Decides what to rasterise for a view. Only the visible part of the desktop is
 * drawn, at the resolution it is displayed at, so the texture never grows much
 * beyond the canvas however large the window is. At rest the texture is aligned
 * to device pixels and is as sharp as the page drawn normally; in motion it has
 * some slack so it can be reused across frames.
 */
export function planRaster(view: View, options: RasterOptions, current: Raster | null): Raster {
  const { viewW, viewH, dpr, desk } = options;
  const need = view.scale * dpr;
  const x0 = Math.max(0, -view.x / view.scale);
  const x1 = Math.min(desk.w, (viewW - view.x) / view.scale);
  const y0 = Math.max(0, -view.y / view.scale);
  const y1 = Math.min(desk.h, (viewH - view.y) / view.scale);
  if (x1 <= x0 || y1 <= y0) {
    return (
      current ?? {
        x: 0,
        y: 0,
        w: 1,
        h: 1,
        scale: 1,
        width: 1,
        height: 1,
        exact: false,
        ox: 0,
        oy: 0,
      }
    );
  }

  if (options.settled) {
    const dx = view.x * dpr;
    const dy = view.y * dpr;
    const i0 = Math.floor(dx + x0 * need + 1e-4);
    const i1 = Math.ceil(dx + x1 * need - 1e-4);
    const j0 = Math.floor(dy + y0 * need + 1e-4);
    const j1 = Math.ceil(dy + y1 * need - 1e-4);
    const width = Math.max(1, i1 - i0);
    const height = Math.max(1, j1 - j0);
    if (width <= options.maxSize && height <= options.maxSize) {
      const next: Raster = {
        x: (i0 - dx) / need,
        y: (j0 - dy) / need,
        w: width / need,
        h: height / need,
        scale: need,
        width,
        height,
        exact: true,
        ox: i0,
        oy: j0,
      };
      return current && same(current, next) ? current : next;
    }
  }

  const slack = 0.5 / need;
  if (
    current &&
    !current.exact &&
    current.x <= x0 + slack &&
    current.y <= y0 + slack &&
    current.x + current.w >= x1 - slack &&
    current.y + current.h >= y1 - slack &&
    current.scale >= need * 0.98 &&
    current.scale <= need * 1.6
  ) {
    return current;
  }

  const pad = 0.12 * Math.max(x1 - x0, y1 - y0);
  const px0 = Math.max(0, x0 - pad);
  const py0 = Math.max(0, y0 - pad);
  const pw = Math.min(desk.w, x1 + pad) - px0;
  const ph = Math.min(desk.h, y1 + pad) - py0;
  let scale = options.zoomingIn ? Math.min(dpr, need * 1.3) : need;
  // Within a hair of the page's own size, draw at exactly that size. Anything else is drawn from a
  // rectangle that does not fall on whole pixels, and the browser may then come out a texel wide or
  // narrow: enough, with the page barely moving, to show as a shiver in the text.
  if (need > dpr * 0.98) {
    scale = dpr;
  }
  scale = Math.min(
    scale,
    Math.sqrt(options.maxPixels / (pw * ph)),
    options.maxSize / (pw + 1),
    options.maxSize / (ph + 1),
  );
  // Start on a whole texel, so text keeps the sub-pixel placement it has on the page.
  const rx0 = Math.floor(px0 * scale + 1e-6) / scale;
  const ry0 = Math.floor(py0 * scale + 1e-6) / scale;
  const width = Math.max(1, Math.ceil((px0 + pw - rx0) * scale - 1e-6));
  const height = Math.max(1, Math.ceil((py0 + ph - ry0) * scale - 1e-6));
  return {
    x: rx0,
    y: ry0,
    w: width / scale,
    h: height / scale,
    scale,
    width,
    height,
    exact: false,
    ox: 0,
    oy: 0,
  };
}

/**
 * The plan when the screen is seen at an angle, which only happens once the
 * whole monitor is in view. The whole desktop is drawn, at the resolution of its
 * most magnified corner, and reused until the camera has moved a fair way.
 */
export function planWhole(
  magnification: number,
  options: RasterOptions,
  current: Raster | null,
): Raster {
  const { desk, dpr } = options;
  // Seen at no size at all, or at none that can be said, it is still drawn at some: a texture has
  // to have a size.
  const need = Math.min(dpr, Math.max(1e-3, magnification || 0) * dpr);
  if (
    current &&
    !current.exact &&
    current.x === 0 &&
    current.y === 0 &&
    current.w >= desk.w - 1e-6 &&
    current.h >= desk.h - 1e-6 &&
    current.scale >= need * 0.98 &&
    current.scale <= need * 1.5
  ) {
    return current;
  }
  let scale = Math.min(dpr, need * (options.zoomingIn ? 1.3 : 1.1));
  scale = Math.min(
    scale,
    Math.sqrt(options.maxPixels / (desk.w * desk.h)),
    options.maxSize / (desk.w + 1),
    options.maxSize / (desk.h + 1),
  );
  const width = Math.max(1, Math.ceil(desk.w * scale - 1e-6));
  const height = Math.max(1, Math.ceil(desk.h * scale - 1e-6));
  return {
    x: 0,
    y: 0,
    w: width / scale,
    h: height / scale,
    scale,
    width,
    height,
    exact: false,
    ox: 0,
    oy: 0,
  };
}
