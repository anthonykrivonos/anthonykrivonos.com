/**
 * Where things are in the sky, at a given moment, from a given place.
 *
 * The stars are where a catalogue says they were in the year 2000, and are
 * carried from there to the date: the Earth's axis has turned a little since,
 * and the Earth is turned on it to the hour. The Sun and the planets are
 * worked out from the theory VSOP87, and the Moon from the theory ELP 2000-82B,
 * each cut down to its larger waves (`scripts/sky-catalog.ts`). Everything
 * here is arithmetic and nothing else: no page, no clock, no drawing.
 *
 * What is left out is smaller than can be seen through this telescope. The
 * Earth's axis nods as well as turns, and light is tilted by the Earth's own
 * motion, each by a third of a minute of arc at the most. Neither is reckoned.
 *
 * Angles are in radians unless something says otherwise. Times are in days
 * from noon on 1 January 2000 by the world's clock, as `days` gives them.
 */
export type Vec3 = [number, number, number];
/** Three rows of three. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

export const RAD = Math.PI / 180;
export const TURN = 2 * Math.PI;
const SECOND = RAD / 3600;
/**
 * How long the Sun's light takes to go as far as the Earth is from it, in days; that distance in
 * kilometres; and a parsec in light-years.
 */
const LIGHT = 0.0057755183;
export const AU = 149597870.7;
export const PARSEC = 3.261563777;
/**
 * The Earth's radius at its equator, in kilometres, and how much less it is at its poles, as a
 * share.
 */
const EARTH = 6378.137;
const FLATTER = 0.99664719;

/** A moment, as days from noon on 1 January 2000. */
export const days = (ms: number): number => ms / 86400000 - 10957.5;
export const moment = (d: number): number => (d + 10957.5) * 86400000;

/**
 * How far the clocks, which follow the turning Earth, are behind the steady time the planets keep,
 * in seconds. The Earth is slowing, unevenly. These are Espenak and Meeus's fits to what has been
 * measured, and their guess at what will be.
 */
export function clockLag(d: number): number {
  const year = 2000 + d / 365.25;
  const since = (from: number) => year - from;
  let t: number;
  if (year < 1900 || year >= 2150) {
    t = (year - 1820) / 100;
    return -20 + 32 * t * t;
  }
  if (year < 1920) {
    t = since(1900);
    return -2.79 + 1.494119 * t - 0.0598939 * t ** 2 + 0.0061966 * t ** 3 - 0.000197 * t ** 4;
  }
  if (year < 1941) {
    t = since(1920);
    return 21.2 + 0.84493 * t - 0.0761 * t ** 2 + 0.0020936 * t ** 3;
  }
  if (year < 1961) {
    t = since(1950);
    return 29.07 + 0.407 * t - t ** 2 / 233 + t ** 3 / 2547;
  }
  if (year < 1986) {
    t = since(1975);
    return 45.45 + 1.067 * t - t ** 2 / 260 - t ** 3 / 718;
  }
  if (year < 2005) {
    t = since(2000);
    return (
      63.86 +
      0.3345 * t -
      0.060374 * t ** 2 +
      0.0017275 * t ** 3 +
      0.000651814 * t ** 4 +
      0.00002373599 * t ** 5
    );
  }
  if (year < 2050) {
    t = since(2000);
    return 62.92 + 0.32217 * t + 0.005589 * t ** 2;
  }
  return -20 + 32 * ((year - 1820) / 100) ** 2 - 0.5628 * (2150 - year);
}
/** The same moment in centuries from 2000, by the steady time. */
export const centuries = (d: number): number => (d + clockLag(d) / 86400) / 36525;

export const apply = (m: Mat3, v: Vec3): Vec3 => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
];
export const multiply = (a: Mat3, b: Mat3): Mat3 => [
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
/** For a turning, which is all these are, the way back. */
export const transpose = (m: Mat3): Mat3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const length = (v: Vec3): number => Math.hypot(v[0], v[1], v[2]);
export const unit = (v: Vec3): Vec3 => {
  const l = length(v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** A direction from two angles: round the equator, or the horizon, and up from it. */
export const direction = (around: number, up: number): Vec3 => [
  Math.cos(up) * Math.cos(around),
  Math.cos(up) * Math.sin(around),
  Math.sin(up),
];
/** And the two angles of a direction, the first between nothing and a whole turn. */
export const angles = (v: Vec3): [around: number, up: number] => {
  const around = Math.atan2(v[1], v[0]);
  return [
    around < 0 ? around + TURN : around,
    Math.asin(Math.max(-1, Math.min(1, v[2] / (length(v) || 1)))),
  ];
};
/** The angle between two directions. */
export const between = (a: Vec3, b: Vec3): number => Math.atan2(length(cross(a, b)), dot(a, b));

/**
 * How far the Earth has turned: the angle from Greenwich's meridian to the point the stars are
 * measured from.
 */
export function sidereal(d: number): number {
  const T = d / 36525;
  const degrees = 280.46061837 + 360.98564736629 * d + 0.000387933 * T * T - (T * T * T) / 38710000;
  return (((degrees % 360) + 360) % 360) * RAD;
}

/**
 * The turning that carries a star from where the catalogue has it, on the equator of the year 2000,
 * to where it is on the equator of the date. The Earth's axis goes round like a top's, once in
 * 26,000 years.
 */
export function precession(T: number): Mat3 {
  const zeta = (2306.2181 * T + 0.30188 * T * T + 0.017998 * T ** 3) * SECOND;
  const z = (2306.2181 * T + 1.09468 * T * T + 0.018203 * T ** 3) * SECOND;
  const theta = (2004.3109 * T - 0.42665 * T * T - 0.041833 * T ** 3) * SECOND;
  const cz = Math.cos(zeta);
  const sz = Math.sin(zeta);
  const cZ = Math.cos(z);
  const sZ = Math.sin(z);
  const ct = Math.cos(theta);
  const st = Math.sin(theta);
  return [
    cz * ct * cZ - sz * sZ,
    -sz * ct * cZ - cz * sZ,
    -st * cZ,
    cz * ct * sZ + sz * cZ,
    -sz * ct * sZ + cz * cZ,
    -st * sZ,
    cz * st,
    -sz * st,
    ct,
  ];
}

/** How far the Earth's equator leans from the plane it goes round the Sun in. */
export const obliquity = (T: number): number =>
  (84381.448 - 46.815 * T - 0.00059 * T * T + 0.001813 * T ** 3) * SECOND;

/** A place on the Earth: how far north of the equator and how far east of Greenwich. */
export interface Place {
  latitude: number;
  longitude: number;
}

/**
 * The turning that carries a direction on the equator of the date to the sky of a place at a
 * moment: to a frame whose x is east, y straight up and z south.
 */
export function overhead(place: Place, d: number): Mat3 {
  const turned = sidereal(d) + place.longitude;
  const c = Math.cos(turned);
  const s = Math.sin(turned);
  const cl = Math.cos(place.latitude);
  const sl = Math.sin(place.latitude);
  return [-s, c, 0, cl * c, cl * s, sl, sl * c, sl * s, -cl];
}
/**
 * How high a direction in a place's sky is above its horizon, and which way it lies: from north,
 * through east.
 */
export const height = (local: Vec3): number => Math.asin(Math.max(-1, Math.min(1, local[1])));
export const bearing = (local: Vec3): number => {
  const a = Math.atan2(local[0], -local[2]);
  return a < 0 ? a + TURN : a;
};
/** A direction in a place's sky, from which way it lies and how high. */
export const aloft = (bearing: number, height: number): Vec3 => [
  Math.cos(height) * Math.sin(bearing),
  Math.sin(height),
  -Math.cos(height) * Math.cos(bearing),
];

/**
 * How much higher the air makes a thing look than it is, for how high it is: half a degree at the
 * horizon, nothing overhead. Sæmundsson's rule.
 */
export function lifted(height: number): number {
  const degrees = Math.max(-1.9, height / RAD);
  return (1.02 / Math.tan((degrees + 10.3 / (degrees + 5.11)) * RAD) / 60) * RAD;
}
/**
 * How much air a thing is seen through, for how high it looks: one at the zenith, about
 * thirty-eight at the horizon. Kasten and Young's rule.
 */
export function air(height: number): number {
  const degrees = Math.max(0, height / RAD);
  return 1 / (Math.sin(degrees * RAD) + 0.50572 * (degrees + 6.07995) ** -1.6364);
}

/**
 * Where an observer stands from the middle of the Earth, on the equator of the date, in kilometres.
 * The Earth is not quite round.
 */
export function standing(place: Place, d: number): Vec3 {
  const u = Math.atan(FLATTER * Math.tan(place.latitude));
  const turned = sidereal(d) + place.longitude;
  const out = Math.cos(u) * EARTH;
  const up = FLATTER * Math.sin(u) * EARTH;
  return [out * Math.cos(turned), out * Math.sin(turned), up];
}

// ---------------------------------------------------------------------------- the Sun, the Moon
// and the planets

/** The theories, as `scripts/sky-catalog.ts` writes them. */
export interface Orbits {
  /**
   * For each planet: for its longitude, its latitude and its distance, and for each power of the
   * time, waves as size, phase and rate.
   */
  planets: Record<string, number[][][]>;
  /**
   * For the Moon: waves as how many times each of four angles enters, and a size in seconds of arc,
   * or in kilometres.
   */
  moon: { longitude: number[][]; latitude: number[][]; distance: number[][] };
}
export const PLANETS = [
  "mercury",
  "venus",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
] as const;
export type Planet = (typeof PLANETS)[number];
export type Wanderer = Planet | "sun" | "moon";

/** One of them, as it is at a moment. */
export interface Body {
  /**
   * Which way it lies from the middle of the Earth, on the equator of the date; and how far, in
   * kilometres.
   */
  at: Vec3;
  far: number;
  /** How far it is from the Sun, in kilometres. */
  fromSun: number;
  /**
   * How much of the face it turns to the Earth is lit, from 0 to 1, and how bright it is, in
   * magnitudes.
   */
  lit: number;
  magnitude: number;
  /** How large it looks: the angle from its middle to its edge. */
  radius: number;
}

/**
 * How large each looks from as far off as the Earth is from the Sun, in seconds of arc, middle to
 * edge; and how bright, by the Astronomical Almanac's rules.
 */
const LOOKS: Record<Planet, { size: number; bright: (far: number, angle: number) => number }> = {
  mercury: {
    size: 3.36,
    bright: (far, i) => -0.42 + far + 0.038 * i - 0.000273 * i * i + 0.000002 * i ** 3,
  },
  venus: {
    size: 8.41,
    bright: (far, i) => -4.4 + far + 0.0009 * i + 0.000239 * i * i - 0.00000065 * i ** 3,
  },
  mars: { size: 4.68, bright: (far, i) => -1.52 + far + 0.016 * i },
  jupiter: { size: 98.44, bright: (far, i) => -9.4 + far + 0.005 * i },
  saturn: { size: 82.73, bright: (far) => -8.88 + far },
  uranus: { size: 35.02, bright: (far) => -7.19 + far },
  neptune: { size: 33.5, bright: (far) => -6.87 + far },
};

export class Heavens {
  constructor(private readonly orbits: Orbits) {}

  /**
   * A planet's place from the Sun, in the plane the Earth goes round in, as that plane and its
   * starting point are at the date: in AU. `tau` is thousands of years from 2000.
   */
  private round(planet: string, tau: number): Vec3 {
    const [longitude = 0, latitude = 0, far = 1] = this.orbits.planets[planet]!.map((powers) => {
      let sum = 0;
      for (let power = powers.length - 1; power >= 0; power--) {
        const waves = powers[power]!;
        let part = 0;
        for (let i = 0; i < waves.length; i += 3) {
          part += waves[i]! * Math.cos(waves[i + 1]! + waves[i + 2]! * tau);
        }
        sum = sum * tau + part;
      }
      return sum;
    });
    return [
      far * Math.cos(latitude) * Math.cos(longitude),
      far * Math.cos(latitude) * Math.sin(longitude),
      far * Math.sin(latitude),
    ];
  }

  /** From the Earth's plane to its equator. */
  private tilted(v: Vec3, T: number): Vec3 {
    const lean = obliquity(T);
    const c = Math.cos(lean);
    const s = Math.sin(lean);
    return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
  }

  sun(d: number): Body {
    const T = centuries(d);
    const earth = this.round("earth", T / 10);
    const far = length(earth);
    return {
      at: unit(this.tilted([-earth[0], -earth[1], -earth[2]], T)),
      far: far * AU,
      fromSun: 0,
      lit: 1,
      magnitude: -26.74,
      radius: (959.63 / far) * SECOND,
    };
  }

  planet(name: Planet, d: number): Body {
    const T = centuries(d);
    const tau = T / 10;
    const earth = this.round("earth", tau);
    // It is seen where it was when the light left it.
    let from = this.round(name, tau);
    let seen = minus(from, earth);
    from = this.round(name, tau - (length(seen) * LIGHT) / 365250);
    seen = minus(from, earth);
    const far = length(seen);
    const sun = length(from);
    const home = length(earth);
    // The angle at the planet between the Sun and the Earth: how much of its lit half is turned
    // away.
    const angle = Math.acos(
      Math.max(-1, Math.min(1, (sun * sun + far * far - home * home) / (2 * sun * far))),
    );
    let magnitude = LOOKS[name].bright(5 * Math.log10(sun * far), angle / RAD);
    // Saturn's rings, which are most of its light when they are open to us.
    if (name === "saturn") {
      const open = Math.abs(Math.sin(this.ringsOpen(seen, T)));
      magnitude += -2.6 * open + 1.25 * open * open;
    }
    return {
      at: unit(this.tilted(seen, T)),
      far: far * AU,
      fromSun: sun * AU,
      lit: (1 + Math.cos(angle)) / 2,
      magnitude,
      radius: (LOOKS[name].size / far) * SECOND,
    };
  }

  /**
   * How far Saturn's rings are tipped towards the Earth: nothing when they are edge on, 27 degrees
   * at the most. `seen` is Saturn from the Earth, in the Earth's plane.
   */
  private ringsOpen(seen: Vec3, T: number): number {
    const lean = (28.075216 - 0.012998 * T + 0.000004 * T * T) * RAD;
    const node = (169.50847 + 1.394681 * T + 0.000412 * T * T) * RAD;
    const [longitude, latitude] = angles(seen);
    return Math.asin(
      Math.sin(lean) * Math.cos(latitude) * Math.sin(longitude - node) -
        Math.cos(lean) * Math.sin(latitude),
    );
  }
  /** The same, for a moment. */
  rings(d: number): number {
    const T = centuries(d);
    const tau = T / 10;
    const earth = this.round("earth", tau);
    return this.ringsOpen(minus(this.round("saturn", tau), earth), T);
  }

  /**
   * The Moon, from the middle of the Earth. Its place is the mean of its going round, and some
   * hundreds of waves on that: the larger are the Sun pulling it out of a plain ellipse. Three
   * small ones more are Venus, Jupiter and the Earth's own shape, as Meeus gives them.
   */
  moon(d: number): Body {
    const T = centuries(d);
    const { longitude, latitude, distance } = this.orbits.moon;
    const mean =
      (218.3164477 +
        481267.88123421 * T -
        0.0015786 * T * T +
        T ** 3 / 538841 -
        T ** 4 / 65194000) *
      RAD;
    // How far it is from the Sun in the sky; where the Sun is in its year, and the Moon in its
    // month; and how far the Moon is from where it crosses the Earth's plane.
    const D =
      (297.8501921 +
        445267.1114034 * T -
        0.0018819 * T * T +
        T ** 3 / 545868 -
        T ** 4 / 113065000) *
      RAD;
    const M = (357.5291092 + 35999.0502909 * T - 0.0001536 * T * T + T ** 3 / 24490000) * RAD;
    const N =
      (134.9633964 + 477198.8675055 * T + 0.0087414 * T * T + T ** 3 / 69699 - T ** 4 / 14712000) *
      RAD;
    const F =
      (93.272095 + 483202.0175233 * T - 0.0036539 * T * T - T ** 3 / 3526000 + T ** 4 / 863310000) *
      RAD;
    // The Earth's path round the Sun is growing rounder, and the waves that come of its being long
    // grow less with it.
    const rounder = 1 - 0.002516 * T - 0.0000074 * T * T;
    const summed = (waves: number[][], wave: (angle: number) => number) => {
      let sum = 0;
      for (const [d2 = 0, m = 0, n = 0, f = 0, size = 0] of waves) {
        sum +=
          size *
          (m === 0 ? 1 : Math.abs(m) === 1 ? rounder : rounder * rounder) *
          wave(d2 * D + m * M + n * N + f * F);
      }
      return sum;
    };
    const A1 = (119.75 + 131.849 * T) * RAD;
    const A2 = (53.09 + 479264.29 * T) * RAD;
    const A3 = (313.45 + 481266.484 * T) * RAD;
    const along =
      mean +
      summed(longitude, Math.sin) * SECOND +
      (3958 * Math.sin(A1) + 1962 * Math.sin(mean - F) + 318 * Math.sin(A2)) * 1e-6 * RAD;
    const above =
      summed(latitude, Math.sin) * SECOND +
      (-2235 * Math.sin(mean) +
        382 * Math.sin(A3) +
        175 * Math.sin(A1 - F) +
        175 * Math.sin(A1 + F) +
        127 * Math.sin(mean - N) -
        115 * Math.sin(mean + N)) *
        1e-6 *
        RAD;
    const far = summed(distance, Math.cos);
    const at = unit(this.tilted(direction(along, above), T));
    // How much of it is lit: the angle at the Moon between the Earth and the Sun.
    const sun = this.sun(d);
    const toSun = minus(
      [sun.at[0] * sun.far, sun.at[1] * sun.far, sun.at[2] * sun.far],
      [at[0] * far, at[1] * far, at[2] * far],
    );
    const angle = between([-at[0], -at[1], -at[2]], toSun);
    const degrees = angle / RAD;
    return {
      at,
      far,
      fromSun: length(toSun),
      lit: (1 + Math.cos(angle)) / 2,
      magnitude: -12.73 + 0.026 * degrees + 4e-9 * degrees ** 4,
      radius: Math.asin(1737.4 / far),
    };
  }

  body(name: Wanderer, d: number): Body {
    return name === "sun" ? this.sun(d) : name === "moon" ? this.moon(d) : this.planet(name, d);
  }
}

/**
 * Which way a thing lies from a place on the Earth's surface, rather than from its middle: on the
 * equator of the date. Only the Moon is near enough for it to show.
 */
export function seenFrom(body: { at: Vec3; far: number }, place: Place, d: number): Vec3 {
  const here = standing(place, d);
  return unit([
    body.at[0] * body.far - here[0],
    body.at[1] * body.far - here[1],
    body.at[2] * body.far - here[2],
  ]);
}

/**
 * How far round its month the Moon is: the angle from the Sun to it, along the Earth's plane.
 * Nothing at new, half a turn at full.
 */
export function monthAngle(sun: Vec3, moon: Vec3, T: number): number {
  const lean = obliquity(T);
  const c = Math.cos(lean);
  const s = Math.sin(lean);
  const flat = (v: Vec3) => Math.atan2(v[1] * c + v[2] * s, v[0]);
  return (((flat(moon) - flat(sun)) % TURN) + TURN) % TURN;
}

// ---------------------------------------------------------------------------- what a star is like

/**
 * How hot a star's surface is, in kelvin, from how much brighter it is in yellow light than in
 * blue. Ballesteros's rule.
 */
export const temperature = (bv: number): number =>
  4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));

/**
 * The colour of something that glows at a temperature: red, green and blue, the largest of them 1.
 */
export function glow(kelvin: number): Vec3 {
  const t = Math.min(400, Math.max(10, kelvin / 100));
  const red = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const green =
    t <= 66
      ? 99.4708025861 * Math.log(t) - 161.1195681661
      : 288.1221695283 * (t - 60) ** -0.0755148492;
  const blue = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const most = Math.max(red, green, blue);
  return [Math.max(0, red) / most, Math.max(0, green) / most, Math.max(0, blue) / most];
}
