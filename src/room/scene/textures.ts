/**
 * The pictures in the room: everything that is printed, lettered or lit, as
 * distinct from what things are made of (see `materials.ts`). They are drawn
 * here on 2D canvases when the room is built. The two posters, the print on
 * the blanket and the photograph on the desk are the only pictures that are
 * fetched.
 */
import { CanvasTexture, DataTexture, NoColorSpace, SRGBColorSpace, Texture } from "three";
import type { Jotted } from "./jotted.ts";

/** A repeatable random stream, so the room looks the same on every visit. */
export function random(seed: number) {
  let state = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Painter = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

function canvas(width: number, height: number, painter: Painter) {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  painter(element.getContext("2d")!, width, height);
  return element;
}

/** A drawn picture. `data` marks one that is measurements rather than colours: heights, say. */
function paint(width: number, height: number, painter: Painter, data = false): CanvasTexture {
  const texture = new CanvasTexture(canvas(width, height, painter));
  texture.colorSpace = data ? NoColorSpace : SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** A single colour, to stand where a picture will be once it has arrived. */
export function blank(r: number, g: number, b: number): Texture {
  const texture = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Fetches a picture, unless it has been `sent` for already, and decodes it off the main thread.
 * Null if it cannot be had.
 */
export async function picture(
  url: string,
  sent?: Promise<Response | null>,
): Promise<Texture | null> {
  try {
    const response = (await sent) ?? (await fetch(url));
    if (!response.ok) {
      return null;
    }
    // Turned the right way up here, because the graphics card will not do it for a decoded bitmap.
    const bitmap = await createImageBitmap(await response.blob(), {
      imageOrientation: "flipY",
      premultiplyAlpha: "none",
    });
    const texture = new Texture(bitmap);
    texture.flipY = false;
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;
    return texture;
  } catch {
    return null;
  }
}

function speckle(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  rand: () => number,
  count: number,
  alpha: number,
) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle =
      rand() < 0.5 ? `rgba(0,0,0,${alpha * rand()})` : `rgba(255,255,255,${alpha * rand()})`;
    ctx.fillRect(rand() * w, rand() * h, 1 + rand() * 2, 1 + rand() * 2);
  }
}

const label = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  colour: string,
  spacing = 0,
  font = `900 ${size}px "Arial Black", Impact, Verdana, sans-serif`,
) => {
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.fillStyle = colour;
  (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${spacing}px`;
  ctx.fillText(text, x, y);
};

/**
 * The sky beyond the window, at the blue end of the evening: a pale moon behind thin cloud, and the
 * town under it, with a little pink still low in the sky.
 */
export function eveningSky(seed: number): CanvasTexture {
  const texture = paint(1024, 1024, (ctx, w, h) => {
    const rand = random(seed);
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#46a8f5");
    sky.addColorStop(0.45, "#58baff");
    sky.addColorStop(0.72, "#7fd0ff");
    sky.addColorStop(0.86, "#d9d3f3");
    sky.addColorStop(1, "#f7c1d9");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) {
      const bright = rand();
      ctx.fillStyle = `rgba(${220 + rand() * 35},${225 + rand() * 30},255,${0.05 + bright * bright * 0.4})`;
      const size = bright > 0.94 ? 2.6 : bright > 0.7 ? 1.6 : 1;
      ctx.fillRect(rand() * w, rand() * h * 0.74, size, size);
    }
    const mx = w * 0.5;
    const my = h * 0.33;
    for (const [reach, strength] of [
      [420, 0.1],
      [240, 0.2],
      [110, 0.42],
    ] as const) {
      const halo = ctx.createRadialGradient(mx, my, 20, mx, my, reach);
      halo.addColorStop(0, `rgba(190,208,255,${strength})`);
      halo.addColorStop(1, "rgba(120,150,255,0)");
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h);
    }
    const face = ctx.createRadialGradient(mx - 12, my - 12, 4, mx, my, 48);
    face.addColorStop(0, "#ffffff");
    face.addColorStop(0.8, "#eef2ff");
    face.addColorStop(1, "#cfd8f6");
    ctx.fillStyle = face;
    ctx.beginPath();
    ctx.arc(mx, my, 46, 0, 6.3);
    ctx.fill();
    ctx.fillStyle = "rgba(150,168,214,0.42)";
    for (const [dx, dy, r] of [
      [-15, -9, 11],
      [12, 9, 8],
      [-5, 19, 6],
      [19, -17, 6],
      [-22, 12, 5],
      [4, -24, 4],
    ] as const) {
      ctx.beginPath();
      ctx.ellipse(mx + dx, my + dy, r, r * 0.8, 0.5, 0, 6.3);
      ctx.fill();
    }
    // Cloud: long soft streaks, lit from behind where they cross the moon.
    for (let i = 0; i < 46; i++) {
      const x = rand() * w;
      const y = h * (0.08 + rand() * 0.6);
      const rx = 120 + rand() * 260;
      const ry = 12 + rand() * 34;
      const near = Math.max(0, 1 - Math.hypot(x - mx, (y - my) * 2) / 420);
      const cloud = ctx.createRadialGradient(x, y, 0, x, y, rx);
      cloud.addColorStop(
        0,
        `rgba(255,${232 + near * 20},${242 + near * 12},${0.08 + near * 0.14})`,
      );
      cloud.addColorStop(1, "rgba(255,232,242,0)");
      ctx.save();
      ctx.translate(0, y);
      ctx.scale(1, ry / rx);
      ctx.translate(0, -y);
      ctx.fillStyle = cloud;
      ctx.fillRect(x - rx, y - rx, rx * 2, rx * 2);
      ctx.restore();
    }
    // Two rows of rooftops: the further one paler, lost in the haze.
    for (const [base, tall, tone, lit] of [
      [0.84, 110, "#6f97c9", 0.14],
      [1, 200, "#34527f", 0.26],
    ] as const) {
      let x = -20;
      while (x < w) {
        const width = 46 + rand() * 120;
        const height = tall * (0.45 + rand() * 0.75);
        const top = h * base - height;
        ctx.fillStyle = tone;
        ctx.fillRect(x, top, width, h - top);
        const roof = rand();
        ctx.beginPath();
        if (roof < 0.4) {
          ctx.moveTo(x - 6, top);
          ctx.lineTo(x + width / 2, top - 24 - rand() * 30);
          ctx.lineTo(x + width + 6, top);
        } else if (roof < 0.6) {
          ctx.rect(x + width * 0.3, top - 26, width * 0.22, 26); // a water tank
          ctx.rect(x + width * 0.4, top - 40, 2, 14);
        } else if (roof < 0.75) {
          ctx.rect(x + width * 0.7, top - 46 - rand() * 30, 2, 80);
        } // an aerial
        ctx.fill();
        for (let wy = top + 18; wy < h * base - 14; wy += 30) {
          for (let wx = x + 10; wx < x + width - 16; wx += 24) {
            if (rand() > lit) {
              continue;
            }
            ctx.fillStyle =
              rand() < 0.72
                ? `rgba(255,${180 + rand() * 40},${90 + rand() * 50},0.95)`
                : "rgba(150,200,255,0.9)";
            ctx.fillRect(wx, wy, 11, 15);
          }
        }
        x += width + rand() * 12;
      }
    }
  });
  texture.generateMipmaps = true;
  return texture;
}

/** A wireframe globe: the web, as promised in 1996. */
export const posterWeb = (): CanvasTexture =>
  paint(560, 800, (ctx, w, h) => {
    ctx.fillStyle = "#0e3b43";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#57f2c8";
    ctx.lineWidth = 4;
    const cx = w / 2;
    const cy = h * 0.42;
    const r = 184;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 6.3);
    ctx.stroke();
    for (const k of [0.2, 0.5, 0.82]) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * k, r, 0, 0, 6.3);
      ctx.stroke();
    }
    for (const k of [-0.6, -0.25, 0.25, 0.6]) {
      const y = cy + r * k;
      const half = Math.sqrt(r * r - (r * k) ** 2);
      ctx.beginPath();
      ctx.ellipse(cx, y, half, half * 0.16, 0, 0, 6.3);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
    ctx.stroke();
    label(ctx, "GET", w / 2, h - 200, 86, "#ffd23f", 8);
    label(ctx, "CONNECTED", w / 2, h - 122, 66, "#f4f1e8", 4);
    label(ctx, "56K · WORLD WIDE", w / 2, h - 72, 27, "#57f2c8", 4);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, w - 18, h - 18);
  });

/**
 * A basketball's colour: orange, with the black channels between its eight panels. The picture goes
 * round the ball as a map goes round the world. Two of the channels are great circles: the equator,
 * and one through both poles. The other two are loops, one round each side of the ball, where a
 * cylinder standing off to that side would cut it. Seen from where the circles cross, they are the
 * two arcs that bow in towards the middle.
 */
export const basketball = (): CanvasTexture =>
  paint(1024, 512, (ctx, w, h) => {
    const rand = random(5);
    ctx.fillStyle = "#c2531b";
    ctx.fillRect(0, 0, w, h);
    // Worn darker where hands have been, paler where it has scuffed the floor.
    for (let i = 0; i < 60; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 40 + rand() * 120;
      const patch = ctx.createRadialGradient(x, y, 0, x, y, r);
      patch.addColorStop(0, rand() < 0.6 ? "rgba(70,25,5,0.14)" : "rgba(240,170,110,0.1)");
      patch.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = patch;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Each point of the picture is a point on the ball, and is inked by how far it lies from the
    // nearest channel, measured over the ball: a line of one width on the picture would thin to
    // nothing towards the poles.
    const WIDTH = 0.052; // of a channel, as an angle at the middle of the ball
    const AXIS = 1.5;
    const REACH = 1.05; // where each cylinder's axis stands and how far it reaches, in ball radii
    const INK = [0x12, 0x0e, 0x0c];
    const image = ctx.getImageData(0, 0, w, h);
    const pixels = image.data;
    const soft = Math.PI / h;
    const across = Array.from({ length: w }, (_, i) =>
      Math.abs(Math.sin(((i + 0.5) / w) * 2 * Math.PI)),
    );
    for (let j = 0; j < h; j++) {
      const latitude = (0.5 - (j + 0.5) / h) * Math.PI;
      const up = Math.sin(latitude);
      const out = Math.cos(latitude);
      for (let i = 0; i < w; i++) {
        // How far out to its side of the ball this point is. Both sides are alike, so both loops
        // are drawn at once.
        const side = out * across[i]!;
        let away = Math.min(Math.abs(latitude), side < 0.2 ? Math.asin(side) : 1);
        const dx = AXIS - side;
        const from = Math.sqrt(dx * dx + up * up);
        // The cylinder's wall is met at a slant, and the more aslant, the further off over the ball
        // it really is.
        const slant = (up * up - dx * side) / from;
        away = Math.min(
          away,
          Math.abs(from - REACH) / Math.sqrt(Math.max(1 - slant * slant, 0.04)),
        );
        const ink = 0.5 - (away - WIDTH / 2) / soft;
        if (ink <= 0) {
          continue;
        }
        const at = (j * w + i) * 4;
        for (let k = 0; k < 3; k++) {
          pixels[at + k] = pixels[at + k]! + (INK[k]! - pixels[at + k]!) * Math.min(1, ink);
        }
      }
    }
    ctx.putImageData(image, 0, 0);
  });

/** A square of paper, a little darker where it is stuck down and lighter where it lifts. */
function sheetOf(ctx: CanvasRenderingContext2D, w: number, paper: string) {
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, w);
  const shade = ctx.createLinearGradient(0, 0, 0, w);
  shade.addColorStop(0, "rgba(0,0,0,0.08)");
  shade.addColorStop(0.14, "rgba(0,0,0,0)");
  shade.addColorStop(1, "rgba(255,255,255,0.06)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, w);
}

/**
 * Lines written too fast to be read: what a note says before anything has been written on it that
 * can be.
 */
function scrawled(
  ctx: CanvasRenderingContext2D,
  w: number,
  ink: string,
  seed: number,
  rows: number,
) {
  const rand = random(seed);
  ctx.strokeStyle = ink;
  ctx.lineWidth = w * 0.0235;
  ctx.lineCap = ctx.lineJoin = "round";
  for (let row = 0; row < rows; row++) {
    const y = w * 0.32 + (row * w * 0.5) / rows;
    const end = w * (0.86 - rand() * 0.35);
    ctx.beginPath();
    for (let x = w * 0.12; x < end; x += w * (0.035 + rand() * 0.023)) {
      ctx.lineTo(x, y + (rand() - 0.5) * w * 0.07);
    }
    ctx.stroke();
  }
}

/** A sticky note, and what writes on it: see `writtenNote`. */
export interface Note {
  texture: CanvasTexture;
  write: (lines: Jotted[], hand: string) => void;
}

/**
 * A sticky note that is written on by hand, and can be written on afresh. Until it has been, it has
 * a scrawl on it. `write` puts lines on it in the hand given, which is a family of type: each where
 * it is said to go, as large as it is said to be, and no wider than the note. Nobody writes quite
 * straight, or quite the same way twice.
 */
export function writtenNote(paper: string, ink: string, seed: number): Note {
  const element = canvas(512, 512, (ctx, w) => {
    sheetOf(ctx, w, paper);
    scrawled(ctx, w, ink, seed, 3);
  });
  const ctx = element.getContext("2d")!;
  const w = element.width;
  const texture = new CanvasTexture(element);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return {
    texture,
    write(lines, hand) {
      const rand = random(seed + 7);
      sheetOf(ctx, w, paper);
      ctx.fillStyle = ctx.strokeStyle = ink;
      ctx.textBaseline = "alphabetic";
      ctx.lineCap = "round";
      for (const { text, size, at, under } of lines) {
        ctx.font = `600 ${Math.round(size * w)}px ${hand}`;
        // Letters as tall as asked, unless the line would then run off the paper.
        const wide = ctx.measureText(text).width;
        const fits = Math.min(1, (w * 0.84) / wide);
        const left = w * (0.09 + rand() * 0.03);
        ctx.save();
        ctx.translate(left, at * w);
        ctx.rotate((rand() - 0.5) * 0.05);
        ctx.scale(fits, fits);
        ctx.globalAlpha = 0.93;
        ctx.fillText(text, 0, 0);
        if (under) {
          // A stroke under it, which is not straight either.
          ctx.lineWidth = size * w * 0.045;
          ctx.beginPath();
          ctx.moveTo(-size * w * 0.05, size * w * 0.2);
          ctx.quadraticCurveTo(
            wide * 0.5,
            size * w * (0.14 + rand() * 0.1),
            wide + size * w * 0.1,
            size * w * 0.17,
          );
          ctx.stroke();
        }
        ctx.restore();
      }
      texture.needsUpdate = true;
    },
  };
}

/** Which of the seven bars, a to g, light up for each digit. */
const BARS = [
  "abcdef",
  "bc",
  "abged",
  "abgcd",
  "fgbc",
  "afgcd",
  "afgedc",
  "abc",
  "abcdefg",
  "abcdfg",
];

/** The face of a clock radio, and what sets it: see `clockFace`. */
export interface Clock {
  texture: CanvasTexture;
  show: (time: Date) => void;
}

/** The face of a clock radio. `show` redraws it for a given time. */
export function clockFace(): Clock {
  const element = canvas(256, 96, () => {
    // Blank, until it is shown a time.
  });
  const ctx = element.getContext("2d")!;
  const texture = new CanvasTexture(element);
  texture.colorSpace = SRGBColorSpace;
  const digit = (x: number, value: number) => {
    const w = 40;
    const h = 64;
    const t = 9;
    const y = 16;
    const lit = BARS[value]!;
    const bar = (name: string, bx: number, by: number, bw: number, bh: number) => {
      if (lit.includes(name)) {
        ctx.fillRect(x + bx, y + by, bw, bh);
      }
    };
    bar("a", t / 2, 0, w - t, t);
    bar("g", t / 2, (h - t) / 2, w - t, t);
    bar("d", t / 2, h - t, w - t, t);
    bar("f", 0, t / 2, t, (h - t) / 2);
    bar("b", w - t, t / 2, t, (h - t) / 2);
    bar("e", 0, h / 2, t, (h - t) / 2);
    bar("c", w - t, h / 2, t, (h - t) / 2);
  };
  return {
    texture,
    /**
     * Shows the time. The two dots between the hours and the minutes are lit for the first half of
     * every second.
     */
    show(time: Date) {
      const hours = time.getHours() % 12 || 12;
      const minutes = time.getMinutes();
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, element.width, element.height);
      ctx.fillStyle = "#ff3b1f";
      if (hours >= 10) {
        digit(18, 1);
      }
      digit(70, hours % 10);
      if (time.getMilliseconds() < 500) {
        ctx.fillRect(122, 34, 9, 9);
        ctx.fillRect(122, 56, 9, 9);
      }
      digit(144, Math.floor(minutes / 10));
      digit(196, minutes % 10);
      texture.needsUpdate = true;
    },
  };
}

/**
 * A printed thing with relief: its colours, and its heights with white standing proud and black
 * sunk.
 */
export interface Moulded {
  colour: CanvasTexture;
  heights: CanvasTexture;
}

function moulded(
  width: number,
  height: number,
  draw: (
    colour: CanvasRenderingContext2D,
    heights: CanvasRenderingContext2D,
    w: number,
    h: number,
  ) => void,
): Moulded {
  let heights!: CanvasTexture;
  const colour = paint(width, height, (ctx, w, h) => {
    heights = paint(
      width,
      height,
      (relief) => {
        relief.fillStyle = "#808080";
        relief.fillRect(0, 0, w, h);
        draw(ctx, relief, w, h);
      },
      true,
    );
  });
  return { colour, heights };
}

/** The front of the computer: drive bays, vents and a badge. */
export const casePanel = (): Moulded =>
  moulded(1760, 460, (ctx, relief, w, h) => {
    const rand = random(21);
    ctx.fillStyle = "#d6cfbd";
    ctx.fillRect(0, 0, w, h);
    const yellowed = ctx.createLinearGradient(0, 0, 0, h);
    yellowed.addColorStop(0, "rgba(255,244,214,0.16)");
    yellowed.addColorStop(1, "rgba(120,96,48,0.14)");
    ctx.fillStyle = yellowed;
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, rand, 5000, 0.02);
    // A sunken bay with a door standing a little proud of its floor.
    const bay = (x: number, y: number, bw: number, bh: number) => {
      ctx.fillStyle = "#b3ac99";
      ctx.fillRect(x - 6, y - 6, bw + 12, bh + 12);
      ctx.fillStyle = "#cfc8b6";
      ctx.fillRect(x, y, bw, bh);
      relief.fillStyle = "#3a3a3a";
      relief.fillRect(x - 6, y - 6, bw + 12, bh + 12);
      relief.fillStyle = "#909090";
      relief.fillRect(x, y, bw, bh);
    };
    const sunk = (
      x: number,
      y: number,
      bw: number,
      bh: number,
      colour: string,
      depth = "#101010",
    ) => {
      ctx.fillStyle = colour;
      ctx.fillRect(x, y, bw, bh);
      relief.fillStyle = depth;
      relief.fillRect(x, y, bw, bh);
    };
    // CD-ROM drive: a tray, a button, an activity light and a headphone socket.
    bay(940, 68, 660, 148);
    sunk(964, 130, 612, 5, "#a39c8a", "#505050");
    sunk(1484, 168, 68, 24, "#9a9381", "#b8b8b8");
    sunk(1000, 172, 16, 16, "#1c1a17");
    ctx.fillStyle = "#6b6557";
    ctx.font = "bold 24px Arial, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("24X MAX", 1040, 192);
    ctx.font = "italic bold 22px Arial, sans-serif";
    ctx.fillText("COMPACT DISC", 1180, 192);
    // Floppy drive: its slot, its button.
    bay(940, 264, 660, 116);
    sunk(1000, 306, 460, 20, "#22201c");
    sunk(1000, 300, 460, 6, "#bcb5a3", "#606060");
    sunk(1496, 334, 60, 26, "#9a9381", "#b8b8b8");
    // Vents.
    for (let i = 0; i < 11; i++) {
      sunk(80, 236 + i * 17, 380, 8, "#8c8573");
    }
    // Badge.
    ctx.fillStyle = "#2b3a67";
    ctx.fillRect(80, 76, 244, 84);
    const sheen = ctx.createLinearGradient(80, 76, 324, 160);
    sheen.addColorStop(0, "rgba(255,255,255,0.22)");
    sheen.addColorStop(0.5, "rgba(255,255,255,0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(80, 76, 244, 84);
    relief.fillStyle = "#c8c8c8";
    relief.fillRect(80, 76, 244, 84);
    ctx.fillStyle = "#f4f1e8";
    ctx.font = "italic 900 50px Arial, sans-serif";
    ctx.fillText("AK 486", 102, 136);
    ctx.fillStyle = "#6b6557";
    ctx.font = "bold 22px Arial, sans-serif";
    ctx.fillText("TURBO", 548, 392);
    ctx.fillText("RESET", 676, 392);
    ctx.fillText("POWER", 520, 138);
    // The seam where the front panel meets the case.
    relief.strokeStyle = "#404040";
    relief.lineWidth = 6;
    relief.strokeRect(3, 3, w - 6, h - 6);
  });

/** The front of a radiator cover: painted metal, with two bands of slots for the warm air. */
/**
 * The shell of a mouse, laid out flat as a cloth draped over it would lie: its top in the middle,
 * seen from above with the buttons at the bottom of the picture, and its sides folded out all
 * round. `inset` is how far in from each edge the top begins, and `round` how round its corners
 * are, as shares of the picture's width.
 */
export const mouseShell = (inset: number, round: number): Moulded =>
  moulded(268, 356, (ctx, relief, w, h) => {
    const rand = random(33);
    const edge = inset * w;
    const corner = round * w;
    // Its lower half is a separate moulding, a shade darker; the join runs all the way round, most
    // of the way down.
    const join = edge * 0.66;
    const shellPath = () => {
      ctx.beginPath();
      ctx.roundRect(
        edge - join,
        edge - join,
        w - 2 * (edge - join),
        h - 2 * (edge - join),
        corner + join,
      );
    };
    ctx.fillStyle = "#b9b19d";
    ctx.fillRect(0, 0, w, h);
    shellPath();
    ctx.fillStyle = "#d8d1be";
    ctx.fill();
    const yellowed = ctx.createLinearGradient(0, 0, 0, h);
    yellowed.addColorStop(0, "rgba(255,240,205,0.12)");
    yellowed.addColorStop(1, "rgba(130,104,56,0.1)");
    ctx.fillStyle = yellowed;
    ctx.fillRect(0, 0, w, h);
    // Where two fingers have rested for years, the plastic has worn smooth and a little pale.
    for (const x of [w * 0.36, w * 0.64]) {
      const worn = ctx.createRadialGradient(x, h * 0.66, 2, x, h * 0.66, w * 0.16);
      worn.addColorStop(0, "rgba(255,252,240,0.2)");
      worn.addColorStop(1, "rgba(255,252,240,0)");
      ctx.fillStyle = worn;
      ctx.fillRect(0, 0, w, h);
    }
    speckle(ctx, w, h, rand, 900, 0.025);
    // The gaps: round the join, between the buttons and the palm, and between one button and the
    // other.
    const hinge = h * 0.56;
    const front = h - (edge - join);
    const gaps = (target: CanvasRenderingContext2D) => {
      target.beginPath();
      target.roundRect(
        edge - join,
        edge - join,
        w - 2 * (edge - join),
        h - 2 * (edge - join),
        corner + join,
      );
      target.moveTo(edge - join, hinge + 8);
      target.quadraticCurveTo(w / 2, hinge - 12, w - (edge - join), hinge + 8);
      target.moveTo(w / 2, hinge - 2);
      target.lineTo(w / 2, front);
      target.stroke();
    };
    ctx.lineCap = relief.lineCap = "butt";
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 6;
    gaps(ctx);
    ctx.strokeStyle = "#3d382c";
    ctx.lineWidth = 2.6;
    gaps(ctx);
    relief.strokeStyle = "#000";
    relief.lineWidth = 3.6;
    gaps(relief);
  });

export const radiatorFront = (): Moulded =>
  moulded(1024, 512, (ctx, relief, w, h) => {
    ctx.fillStyle = "#e9e6dc";
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, random(61), 2600, 0.02);
    for (const top of [h * 0.18, h * 0.34]) {
      for (let x = 28; x < w - 28; x += 17) {
        ctx.fillStyle = "#16140f";
        ctx.fillRect(x, top, 7, h * 0.11);
        // The cut edge of the sheet catches a little light along one side.
        ctx.fillStyle = "rgba(255,255,255,0.35)";
        ctx.fillRect(x + 7, top, 1, h * 0.11);
        relief.fillStyle = "#000";
        relief.fillRect(x, top, 7, h * 0.11);
      }
    }
    // Seams where its panels meet, and the recess at its foot.
    for (const x of [w / 3, (2 * w) / 3]) {
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.fillRect(x - 1, 0, 2, h);
      relief.fillStyle = "#202020";
      relief.fillRect(x - 1.5, 0, 3, h);
    }
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fillRect(0, h * 0.87, w, 3);
    relief.fillStyle = "#202020";
    relief.fillRect(0, h * 0.87 - 1, w, 4);
  });

/**
 * Where each key of the keyboard goes: column, row, and whether it is one of the darker keys round
 * the edge.
 */
export type Key = [column: number, row: number, dark: number];

/** What is printed on each key, row by row. Columns 15 and 19 are the gaps between the blocks. */
const LEGENDS = [
  "Esc||F1|F2|F3|F4||F5|F6|F7|F8||F9|F10|F11||Prt|Scr|Brk||||",
  "`|1|2|3|4|5|6|7|8|9|0|-|=|\\|←||Ins|Hm|PgU||Num|/|*",
  "Tab|Q|W|E|R|T|Y|U|I|O|P|[|]|||| Del|End|PgD||7|8|9",
  "Caps|A|S|D|F|G|H|J|K|L|;|\x27||↵|||||||4|5|6",
  "⇧|Z|X|C|V|B|N|M|,|.|/|||⇧||||↑|||1|2|3",
  "Ctrl||Alt||||||||Alt|||Ctrl|||←|↓|→||0||.",
].map((row) => row.split("|").map((text) => text.trim()));

/**
 * The letters on the keys, as one sheet laid over all of them. `pitch` is the distance between keys
 * in pixels, and `lift` how far the top row stands off from the rest, in keys. The sheet has half a
 * key of margin above.
 */
export const keyLegends = (
  keys: Key[],
  columns: number,
  rows: number,
  lift: number,
  pitch = 64,
): CanvasTexture => {
  const texture = paint(columns * pitch, (rows + 0.5) * pitch, (ctx) => {
    ctx.fillStyle = "#3a352c";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    for (const [column, row] of keys) {
      const text = LEGENDS[row]?.[column] ?? "";
      if (!text) {
        continue;
      }
      ctx.font = `${text.length > 1 ? "600 15" : "600 22"}px Arial, Helvetica, sans-serif`;
      ctx.fillText(text, column * pitch + 12, (row + 0.5 - (row ? 0 : lift)) * pitch + 11);
    }
  });
  texture.generateMipmaps = true;
  return texture;
};

/** The world, more or less: enough land in enough of the right places to read as a globe. */
export const globeMap = (): CanvasTexture =>
  paint(1024, 512, (ctx, w, h) => {
    const rand = random(8);
    const sea = ctx.createLinearGradient(0, 0, 0, h);
    sea.addColorStop(0, "#2a5f9e");
    sea.addColorStop(0.5, "#2f72b8");
    sea.addColorStop(1, "#2a5f9e");
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, w, h);
    const land = (cx: number, cy: number, rx: number, ry: number, colour: string) => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      for (let i = 0; i <= 26; i++) {
        const angle = (i / 26) * Math.PI * 2;
        const wobble = 0.72 + rand() * 0.5;
        ctx.lineTo(cx + Math.cos(angle) * rx * wobble, cy + Math.sin(angle) * ry * wobble);
      }
      ctx.closePath();
      ctx.fill();
    };
    const greens = ["#8fae5b", "#c9b676", "#a3b56a", "#d8c38a", "#7fa35a"];
    for (const [x, y, rx, ry] of [
      [0.2, 0.3, 0.1, 0.14],
      [0.27, 0.66, 0.05, 0.16],
      [0.52, 0.28, 0.07, 0.1],
      [0.55, 0.58, 0.06, 0.15],
      [0.72, 0.3, 0.15, 0.14],
      [0.84, 0.7, 0.05, 0.06],
      [0.4, 0.1, 0.05, 0.04],
    ] as const) {
      land(x * w, y * h, rx * w, ry * h, greens[Math.floor(rand() * greens.length)]!);
      land(
        (x + 0.03) * w,
        (y + 0.02) * h,
        rx * w * 0.6,
        ry * h * 0.6,
        greens[Math.floor(rand() * greens.length)]!,
      );
    }
    ctx.fillStyle = "#eef3f6";
    ctx.fillRect(0, 0, w, h * 0.045);
    ctx.fillRect(0, h * 0.94, w, h * 0.06);
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1.5;
    for (let i = 1; i < 12; i++) {
      ctx.beginPath();
      ctx.moveTo((i / 12) * w, 0);
      ctx.lineTo((i / 12) * w, h);
      ctx.stroke();
    }
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(0, (i / 6) * h);
      ctx.lineTo(w, (i / 6) * h);
      ctx.stroke();
    }
  });

/** A mouse mat's print: a block of pale marks in one corner, as a logo would be. */
export const matPrint = (): CanvasTexture =>
  paint(512, 448, (ctx, w, h) => {
    ctx.fillStyle = "#1c4fc0";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(238,243,255,0.92)";
    ctx.beginPath();
    ctx.roundRect(w * 0.1, h * 0.58, w * 0.3, h * 0.3, 18);
    ctx.fill();
    ctx.fillStyle = "#1c4fc0";
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(w * 0.14, h * (0.64 + i * 0.07), w * (0.22 - i * 0.05), h * 0.035);
    }
  });

/** The label on a book's spine: rules, and a title too small to read from across a room. */
export const spineLabel = (seed: number): CanvasTexture =>
  paint(64, 256, (ctx, w, h) => {
    const rand = random(seed);
    ctx.fillStyle = seed % 2 ? "#efe9da" : "#c9a84e";
    if (rand() < 0.7) {
      ctx.fillRect(6, 16, w - 12, 3);
      ctx.fillRect(6, h - 19, w - 12, 3);
    }
    const lines = rand() < 0.5 ? 1 : 2;
    for (let line = 0; line < lines; line++) {
      const x = w / 2 + (lines === 2 ? (line ? 5 : -12) : -5);
      const bottom = h - 60 - rand() * 30;
      let y = 44 + rand() * 20;
      while (y < bottom) {
        const word = 12 + rand() * 30;
        ctx.fillRect(x, y, lines === 2 ? 7 : 10, Math.min(word, bottom - y));
        y += word + 6;
      }
    }
    if (rand() < 0.5) {
      ctx.beginPath();
      ctx.arc(w / 2, h - 38, 6, 0, 6.3);
      ctx.fill();
    }
  });

/** A soft shadow, to lie behind something that hangs a little off the wall. */
export const softShadow = (): CanvasTexture =>
  paint(128, 128, (ctx) => {
    // It is drawn as the shadow of a square that is itself off the picture: not every browser will
    // blur what is drawn on a canvas, but every one of them will blur a shadow.
    ctx.shadowColor = "#000";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetX = 256;
    ctx.fillStyle = "#000";
    ctx.fillRect(18 - 256, 18, 92, 92);
  });

/** What is printed on the handheld, in the blue its maker used: slanted capitals, small. */
const lettered = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  turn = 0,
  colour = "#2b2f6f",
  align: CanvasTextAlign = "center",
) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.font = `italic 800 ${size}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillStyle = colour;
  (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${size * 0.08}px`;
  ctx.fillText(text, 0, 0);
  ctx.restore();
};

/**
 * A place on the face of the handheld: across from the middle of it to its right, and up towards
 * its top end, in metres.
 */
type OnFace = readonly [across: number, up: number];

/**
 * Where things are on the face of the handheld: see `HANDHELD` in plan.ts, whose words these are.
 */
export interface Faced {
  wide: number;
  long: number;
  lens: { at: OnFace; size: readonly [number, number] };
  screen: { at: OnFace; size: readonly [number, number] };
  lamp: OnFace;
  cross: { at: OnFace; reach: number };
  a: OnFace;
  b: OnFace;
  round: number;
  select: OnFace;
  start: OnFace;
  pill: readonly [number, number];
  slant: number;
  grille: { at: OnFace; slots: number; pitch: number; reach: number; slant: number };
}

/**
 * The face of the handheld: grey plastic gone a little yellow, with the hollows its buttons sit in,
 * the slots over its speaker, and what is printed on it. Where its maker's name would be it has the
 * name of the one game it plays, and by each button what that button does in the game. `perMetre`
 * is how many pixels there are to a metre.
 */
export const handheldFace = (face: Faced, perMetre = 10000): Moulded =>
  moulded(
    Math.round(face.wide * perMetre),
    Math.round(face.long * perMetre),
    (ctx, relief, w, h) => {
      const rand = random(57);
      const mm = perMetre / 1000;
      /** A point of the face, in pixels. */
      const px = ([across, up]: OnFace): [number, number] => [
        w / 2 + across * perMetre,
        h / 2 - up * perMetre,
      ];
      ctx.fillStyle = "#c9c6bc";
      ctx.fillRect(0, 0, w, h);
      const aged = ctx.createLinearGradient(0, 0, w, h);
      aged.addColorStop(0, "rgba(255,250,236,0.10)");
      aged.addColorStop(1, "rgba(118,104,70,0.10)");
      ctx.fillStyle = aged;
      ctx.fillRect(0, 0, w, h);
      speckle(ctx, w, h, rand, 9000, 0.022);
      /**
       * A hollow with soft sides: darker for being turned from the light, and sunk. `trace` draws
       * its outline.
       */
      const hollow = (
        trace: (target: CanvasRenderingContext2D) => void,
        shade: number,
        depth: string,
      ) => {
        for (const [target, fill, soft] of [
          [ctx, `rgba(60,56,46,${shade})`, 0.5 * mm],
          [relief, depth, 0.7 * mm],
        ] as const) {
          target.save();
          target.filter = `blur(${soft}px)`;
          target.fillStyle = fill;
          target.beginPath();
          trace(target);
          target.fill();
          target.restore();
        }
      };
      /** The outline of a lozenge: a slot with round ends, about a point, turned. */
      const lozenge = (
        target: CanvasRenderingContext2D,
        x: number,
        y: number,
        long: number,
        broad: number,
        turn: number,
      ) => {
        target.save();
        target.translate(x, y);
        target.rotate(turn);
        target.roundRect(-long / 2, -broad / 2, long, broad, broad / 2);
        target.restore();
      };
      // The two fine grooves across the top of it, with the switch's two words over one end of
      // them.
      for (const down of [9.2, 11.4]) {
        ctx.fillStyle = "rgba(70,66,56,0.55)";
        ctx.fillRect(0, down * mm, w, 0.45 * mm);
        relief.fillStyle = "#383838";
        relief.fillRect(0, down * mm, w, 0.45 * mm);
      }
      lettered(ctx, "OFF", 9 * mm, 5.6 * mm, 1.9 * mm, 0, "#6b6a72");
      lettered(ctx, "ON", 21 * mm, 5.6 * mm, 1.9 * mm, 0, "#6b6a72");
      ctx.fillStyle = "#6b6a72";
      ctx.beginPath();
      ctx.arc(15 * mm, 5.6 * mm, 0.45 * mm, 0, Math.PI * 2);
      ctx.fill();
      // The plate the screen is behind lies in a shallow bed.
      const [lx, ly] = px(face.lens.at);
      const lw = face.lens.size[0] * perMetre;
      const lh = face.lens.size[1] * perMetre;
      hollow(
        (target) =>
          target.roundRect(
            lx - lw / 2 - 0.5 * mm,
            ly - lh / 2 - 0.5 * mm,
            lw + mm,
            lh + mm,
            2.6 * mm,
          ),
        0.5,
        "#404040",
      );
      // Its name, under the plate.
      lettered(
        ctx,
        "SLAY THE CLI",
        lx - lw / 2 + 0.8 * mm,
        ly + lh / 2 + 6.4 * mm,
        5.1 * mm,
        0,
        "#2b2f6f",
        "left",
      );
      // The round hollow its cross turns in.
      const [cx, cy] = px(face.cross.at);
      hollow(
        (target) => target.arc(cx, cy, (face.cross.reach + 0.0026) * perMetre, 0, Math.PI * 2),
        0.16,
        "#5c5c5c",
      );
      // The slanted one its two round buttons share, and under each of them what it does.
      const [ax, ay] = px(face.a);
      const [bx, by] = px(face.b);
      const along = Math.atan2(ay - by, ax - bx);
      const deep = (face.round + 0.0024) * perMetre;
      hollow(
        (target) =>
          lozenge(
            target,
            (ax + bx) / 2,
            (ay + by) / 2,
            Math.hypot(ax - bx, ay - by) + 2 * deep,
            2 * deep,
            along,
          ),
        0.2,
        "#565656",
      );
      const under = (x: number, y: number, turn: number, far: number): [number, number] => [
        x - Math.sin(turn) * far,
        y + Math.cos(turn) * far,
      ];
      lettered(ctx, "ENTER", ...under(ax, ay, along, deep + 2.5 * mm), 2.1 * mm, along);
      lettered(ctx, "ESC", ...under(bx, by, along, deep + 2.5 * mm), 2.1 * mm, along);
      // The two small ones, each in a slot of its own.
      const pw = face.pill[0] * perMetre + 1.2 * mm;
      const ph = face.pill[1] * perMetre + 1.2 * mm;
      for (const [at, says] of [
        [face.select, "INSPECT"],
        [face.start, "END TURN"],
      ] as const) {
        const [sx, sy] = px(at);
        hollow((target) => lozenge(target, sx, sy, pw, ph, -face.slant), 0.3, "#4a4a4a");
        lettered(
          ctx,
          says,
          ...under(sx, sy, -face.slant, ph / 2 + 2.3 * mm),
          1.75 * mm,
          -face.slant,
        );
      }
      // The slots over its speaker, cut through.
      const [gx, gy] = px(face.grille.at);
      for (const target of [ctx, relief]) {
        target.fillStyle = target === ctx ? "#34332f" : "#000000";
        target.beginPath();
        for (let i = 0; i < face.grille.slots; i++) {
          const across = (i - (face.grille.slots - 1) / 2) * face.grille.pitch * perMetre;
          const lean = -face.grille.slant;
          lozenge(
            target,
            gx + across * Math.cos(lean),
            gy + across * Math.sin(lean),
            1.4 * mm,
            face.grille.reach * perMetre,
            lean,
          );
        }
        target.fill();
      }
    },
  );

/**
 * The dark plate over the handheld's screen, with the window in it that the picture is seen
 * through, the two coloured lines across the top of it, and what it says of itself between them:
 * which is what the game says of itself.
 */
export const handheldLens = (face: Faced, perMetre = 12000): CanvasTexture =>
  paint(
    Math.round(face.lens.size[0] * perMetre),
    Math.round(face.lens.size[1] * perMetre),
    (ctx, w, h) => {
      const mm = perMetre / 1000;
      /** A point of the face, in pixels of the plate. */
      const px = ([across, up]: OnFace): [number, number] => [
        w / 2 + (across - face.lens.at[0]) * perMetre,
        h / 2 - (up - face.lens.at[1]) * perMetre,
      ];
      ctx.fillStyle = "#4d5059";
      ctx.fillRect(0, 0, w, h);
      const sheen = ctx.createLinearGradient(0, 0, w, h);
      sheen.addColorStop(0, "rgba(255,255,255,0.05)");
      sheen.addColorStop(1, "rgba(0,0,0,0.12)");
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, w, h);
      // The window, and the thin edge of the cut in the paint round it.
      const [sx, sy] = px(face.screen.at);
      const sw = face.screen.size[0] * perMetre;
      const sh = face.screen.size[1] * perMetre;
      ctx.fillStyle = "#1a1c20";
      ctx.fillRect(sx - sw / 2 - 0.5 * mm, sy - sh / 2 - 0.5 * mm, sw + mm, sh + mm);
      ctx.fillStyle = "#0b0c0e";
      ctx.fillRect(sx - sw / 2, sy - sh / 2, sw, sh);
      // The lines, broken for the words.
      const says = "PLAIN ASCII WITH ANSI COLOR";
      const line = (sy - sh / 2) / 2;
      ctx.font = `700 ${1.75 * mm}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
        `${0.18 * mm}px`;
      const long = ctx.measureText(says).width;
      const begins = w - 12.5 * mm - long;
      for (const [colour, down] of [
        ["#a02a66", line - 0.8 * mm],
        ["#2f3587", line + 0.4 * mm],
      ] as const) {
        ctx.fillStyle = colour;
        ctx.fillRect(3 * mm, down, begins - 4.4 * mm, 0.5 * mm);
        ctx.fillRect(
          begins + long + 1.2 * mm,
          down,
          w - 3 * mm - (begins + long + 1.2 * mm),
          0.5 * mm,
        );
      }
      ctx.fillStyle = "#c6c7cd";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(says, begins, line + 0.1 * mm);
      // And the word under its lamp.
      const [mx, my] = px(face.lamp);
      ctx.font = `700 ${1.45 * mm}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("POWER", mx, my + 3 * mm);
    },
  );
