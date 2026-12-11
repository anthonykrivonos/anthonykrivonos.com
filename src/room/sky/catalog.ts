/**
 * The telescope's sky as it is kept: the files `scripts/sky-catalog.ts` makes
 * from public data, and how each is read. The build says where they are.
 */
import type { Orbits } from "./astro.ts";

/**
 * What the sky is made of, as the catalogue's maker describes it, with where each of its files is.
 */
export interface Described {
  files: Record<
    "stars" | "faint" | "names" | "figures" | "orbits" | "places" | "milkyway" | "moon",
    string
  >;
  stars: {
    edition: string;
    all: number;
    bright: number;
    faint: number;
    limits: [number, number];
    named: number;
  };
  figures: { constellations: number; asterisms: number; hops: number };
  planets: { theory: string; kept: number; of: number; within: number };
  moon: { theory: string; kept: number; of: number };
  places: number;
  sources: { what: string; credit: string; licence: string; home: string }[];
  /** The time zone the sky is put over for a visitor whose own is not known. */
  home: string;
}
declare const ROOM_SKY: Described | null | undefined;
export const SKY = typeof ROOM_SKY === "object" ? ROOM_SKY : null;

/**
 * The stars an eye can see, brightest first. Angles in radians on the equator of 2000; motions in
 * radians a year.
 */
export interface Stars {
  count: number;
  ra: Float32Array;
  dec: Float32Array;
  /** How it moves: east, as seen, and north. */
  east: Float32Array;
  north: Float32Array;
  magnitude: Float32Array;
  /**
   * How much brighter it is in yellow light than in blue, which is its colour: not a number if that
   * is not known.
   */
  colour: Float32Array;
  /** How far, in parsecs: nothing if that is not known. */
  parsecs: Float32Array;
  /** Which constellation it is in, as a place in the list of them: 255 for none. */
  constellation: Uint8Array;
}
/** The stars a small telescope adds, brightest first. */
export interface Faint {
  count: number;
  ra: Float32Array;
  dec: Float32Array;
  magnitude: Float32Array;
  colour: Float32Array;
}

const QUARTER_MAS = Math.PI / 180 / 3600 / 4000;

export function readStars(file: ArrayBuffer): Stars {
  const view = new DataView(file);
  const count = Math.floor(file.byteLength / 18);
  const stars: Stars = {
    count,
    ra: new Float32Array(count),
    dec: new Float32Array(count),
    east: new Float32Array(count),
    north: new Float32Array(count),
    magnitude: new Float32Array(count),
    colour: new Float32Array(count),
    parsecs: new Float32Array(count),
    constellation: new Uint8Array(count),
  };
  for (let i = 0, at = 0; i < count; i++, at += 18) {
    stars.ra[i] = view.getFloat32(at, true);
    stars.dec[i] = view.getFloat32(at + 4, true);
    stars.east[i] = view.getInt16(at + 8, true) * QUARTER_MAS;
    stars.north[i] = view.getInt16(at + 10, true) * QUARTER_MAS;
    stars.magnitude[i] = view.getInt16(at + 12, true) / 100;
    const far = view.getUint16(at + 14, true);
    const colour = view.getInt8(at + 16);
    stars.parsecs[i] = far ? 10 ** (far / 10000) : 0;
    stars.colour[i] = colour === 127 ? NaN : colour / 50;
    stars.constellation[i] = view.getUint8(at + 17);
  }
  return stars;
}

export function readFaint(file: ArrayBuffer, brightest: number): Faint {
  const view = new DataView(file);
  const count = Math.floor(file.byteLength / 8);
  const whole = 0xffffff;
  const faint: Faint = {
    count,
    ra: new Float32Array(count),
    dec: new Float32Array(count),
    magnitude: new Float32Array(count),
    colour: new Float32Array(count),
  };
  const three = (at: number) => view.getUint16(at, true) | (view.getUint8(at + 2) << 16);
  for (let i = 0, at = 0; i < count; i++, at += 8) {
    faint.ra[i] = (three(at) / whole) * 2 * Math.PI;
    faint.dec[i] = (three(at + 3) / whole - 0.5) * Math.PI;
    faint.magnitude[i] = brightest + view.getUint8(at + 6) / 100;
    const colour = view.getInt8(at + 7);
    faint.colour[i] = colour === 127 ? NaN : colour / 50;
  }
  return faint;
}

/**
 * A star that is called something: which star, its name, its place in its constellation, what kind
 * of star it is, its number in the Hipparcos catalogue, and how it is known if its light varies.
 */
export type Named = [
  star: number,
  name: string,
  place: string,
  kind: string,
  hipparcos: number,
  varies: string,
];

export interface Figure {
  name: string;
  at: [ra: number, dec: number];
  lines: number[][];
}
export interface Figures {
  constellations: (Figure & { id: string; english?: string })[];
  asterisms: Figure[];
  hops: number[][];
}

/**
 * The chief town of each time zone: the zone, the town, its country, and how far north and east it
 * is, in degrees.
 */
export type Town = [zone: string, town: string, country: string, north: number, east: number];
export interface Places {
  zones: Town[];
  aliases: Record<string, string>;
}

export interface Kept {
  stars: Stars;
  names: Named[];
  figures: Figures;
  orbits: Orbits;
  places: Places;
  milkyway: ImageBitmap | HTMLImageElement | null;
}

const had = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url}: ${response.status}`);
  }
  return response;
};
/**
 * A picture, to be drawn with: null if it cannot be had, since the sky is still the sky without it.
 */
export async function picture(url: string): Promise<ImageBitmap | HTMLImageElement | null> {
  try {
    const blob = await (await had(url)).blob();
    if ("createImageBitmap" in globalThis) {
      return await createImageBitmap(blob);
    }
    const image = new Image();
    image.src = URL.createObjectURL(blob);
    await image.decode();
    return image;
  } catch {
    return null;
  }
}

/** Sends for everything the sky is first drawn from. */
export async function keep(described: Described): Promise<Kept> {
  const { files } = described;
  const [stars, names, figures, orbits, places, milkyway] = await Promise.all([
    had(files.stars)
      .then((r) => r.arrayBuffer())
      .then(readStars),
    had(files.names).then((r) => r.json() as Promise<Named[]>),
    had(files.figures).then((r) => r.json() as Promise<Figures>),
    had(files.orbits).then((r) => r.json() as Promise<Orbits>),
    had(files.places).then((r) => r.json() as Promise<Places>),
    picture(files.milkyway),
  ]);
  return { stars, names, figures, orbits, places, milkyway };
}
