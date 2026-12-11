/**
 * Makes the telescope's sky from the public data it is drawn from.
 *
 *   bun run sky:fetch     sends for the data, into .cache/sky/
 *   bun run sky:catalog   makes public/sky/ from it
 *
 * This is run by hand when the data is taken in afresh, not when the site is
 * built: what it writes is committed, and nothing reads the sources when the
 * site runs. Nor does the sky go stale between runs. A star is where it was,
 * and where the planets and the Moon are is worked out, when someone looks,
 * from theories of their motion that hold for centuries.
 *
 * What is written is as small as it can be made without telling:
 *
 *   stars.bin     every star to magnitude 6.5, which is every star an eye can
 *                 see, brightest first: where it is, how it moves, how bright,
 *                 what colour, how far, and which constellation it is in
 *   faint.bin     the stars a small telescope adds, to magnitude 8.5: where,
 *                 how bright and what colour
 *   names.json    what the stars that have names are called
 *   figures.json  the constellations: their names and their lines
 *   orbits.json   the planets and the Moon, as the larger waves of the
 *                 theories VSOP87 and ELP 2000-82B
 *   places.json   the chief town of every time zone, and where it is
 *   milkyway.jpg  the Milky Way, as a map of the whole sky
 *   moon.jpg      the face of the Moon
 *   sky.json      what all of that was made from, and how much of it there is
 *   CREDITS.md    whose work it is, and on what terms
 */
import { mkdir } from "node:fs/promises";
import { CACHE, SOURCES, sha256, source } from "./sky-fetch.ts";

const out = `${(
  process.argv.find((arg) => arg.startsWith("--out="))?.slice(6) ??
  new URL("../public/sky", import.meta.url).pathname
).replace(/\/$/, "")}/`;
await mkdir(out, { recursive: true });

const text = async (file: string) => new TextDecoder().decode(await source(file));
const RAD = Math.PI / 180;
/** The faintest star an eye can see on a dark night, and the faintest the telescope is given. */
const EYE = 6.5;
const GLASS = 8.5;

// ------------------------------------------------------------------ the stars
/** A row of a CSV file, whose quoted fields may hold commas. */
function fields(line: string): string[] {
  const row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        value += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        value += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(value);
      value = "";
    } else {
      value += c;
    }
  }
  row.push(value);
  return row;
}

interface Star {
  hip: number;
  ra: number;
  dec: number;
  pmra: number;
  pmdec: number;
  mag: number;
  bv: number | null;
  parsecs: number | null;
  con: string;
  proper: string;
  bayer: string;
  flam: string;
  spect: string;
  variable: string;
}

const hyg = new TextDecoder()
  .decode(Bun.gunzipSync(await source("hyg_v44.csv.gz")))
  .split("\n")
  .filter(Boolean);
const column = Object.fromEntries(fields(hyg[0]!).map((name, index) => [name, index]));
const stars: Star[] = [];
for (const line of hyg.slice(1)) {
  const row = fields(line);
  const at = (name: string) => row[column[name]!] ?? "";
  // The first row is the Sun, which is not in the night sky.
  if (at("id") === "0") {
    continue;
  }
  const parsecs = Number(at("dist"));
  stars.push({
    hip: Number(at("hip")) || 0,
    ra: Number(at("ra")) * 15 * RAD,
    dec: Number(at("dec")) * RAD,
    pmra: Number(at("pmra")),
    pmdec: Number(at("pmdec")),
    mag: Number(at("mag")),
    bv: at("ci") === "" ? null : Number(at("ci")),
    // A distance of 100,000 parsecs is the catalogue's way of saying that it is not known.
    parsecs: parsecs > 0 && parsecs < 100000 ? parsecs : null,
    con: at("con"),
    proper: at("proper"),
    bayer: at("bayer"),
    flam: at("flam"),
    spect: at("spect").trim(),
    variable: at("var"),
  });
}

// ------------------------------------------------------------------ the figures
interface Culture {
  constellations: {
    id: string;
    lines: number[][];
    common_name: { english?: string; native?: string; byname?: string };
  }[];
  asterisms: {
    id: string;
    lines: number[][];
    is_ray_helper?: boolean;
    common_name?: { english?: string };
  }[];
}
const culture = JSON.parse(await text("stellarium-modern.json")) as Culture;
/**
 * The groups of stars that are known by sight, of the many that have been given names; and what
 * each is called here.
 */
const GROUPS: Record<string, string> = {
  "Big Dipper (Plough)": "Big Dipper",
  "Little Dipper": "Little Dipper",
  "The Pointers": "The Pointers",
  "Summer Triangle": "Summer Triangle",
  "Winter Triangle": "Winter Triangle",
  "Winter Hexagon (Winter Circle)": "Winter Hexagon",
  "Spring Triangle": "Spring Triangle",
  "Great Square of Pegasus": "Great Square of Pegasus",
  "Northern Cross": "Northern Cross",
  W: "The W",
  Keystone: "Keystone",
  "Orion's Belt": "Orion's Belt",
  "Orion's Sword": "Orion's Sword",
  Teapot: "Teapot",
  "False Cross": "False Cross",
  Sickle: "Sickle",
  "V of Taurus": "The V of Taurus",
  Circlet: "Circlet",
  Coathanger: "Coathanger",
};
const groups = culture.asterisms.filter(
  (figure) => !figure.is_ray_helper && GROUPS[figure.common_name?.english ?? ""],
);
const hops = culture.asterisms.filter((figure) => figure.is_ray_helper);
const drawn = new Set<number>(
  [...culture.constellations, ...groups, ...hops].flatMap((figure) => figure.lines.flat()),
);

// Every star an eye can see, and any fainter one that a figure is drawn to.
const byBrightness = (a: Star, b: Star) => a.mag - b.mag || a.hip - b.hip;
const bright = stars.filter((star) => star.mag <= EYE || drawn.has(star.hip)).sort(byBrightness);
const faint = stars
  .filter((star) => star.mag > EYE && star.mag <= GLASS && !drawn.has(star.hip))
  .sort(byBrightness);
const indexOf = new Map<number, number>();
bright.forEach((star, index) => {
  if (star.hip && !indexOf.has(star.hip)) {
    indexOf.set(star.hip, index);
  }
});

const constellations = [...culture.constellations].sort((a, b) => a.id.localeCompare(b.id));
const abbreviation = (id: string) => id.split(" ").pop()!;
const conIndex = new Map(constellations.map((figure, index) => [abbreviation(figure.id), index]));
let missing = 0;
/**
 * A figure's lines, from star to star, as places in the list of stars. A star that is not in the
 * catalogue breaks the line there.
 */
const traced = (lines: number[][]) =>
  lines.flatMap((line) => {
    const pieces: number[][] = [[]];
    for (const hip of line) {
      const index = indexOf.get(hip);
      if (index === undefined) {
        missing++;
        pieces.push([]);
      } else {
        pieces[pieces.length - 1]!.push(index);
      }
    }
    return pieces.filter((piece) => piece.length > 1);
  });
/** The middle of a figure: where its name is written. */
const middle = (lines: number[][]) => {
  const sum = [0, 0, 0];
  for (const index of new Set(lines.flat())) {
    const star = bright[index]!;
    sum[0]! += Math.cos(star.dec) * Math.cos(star.ra);
    sum[1]! += Math.cos(star.dec) * Math.sin(star.ra);
    sum[2]! += Math.sin(star.dec);
  }
  const length = Math.hypot(sum[0]!, sum[1]!, sum[2]!);
  const ra = Math.atan2(sum[1]!, sum[0]!);
  return [
    Number((ra < 0 ? ra + 2 * Math.PI : ra).toFixed(4)),
    Number(Math.asin(sum[2]! / length).toFixed(4)),
  ];
};
const figures = {
  constellations: constellations.map((figure) => {
    const lines = traced(figure.lines);
    const { native, english, byname } = figure.common_name;
    return {
      id: abbreviation(figure.id),
      name: native ?? english ?? abbreviation(figure.id),
      english: byname ?? (english !== native ? english : undefined),
      at: middle(lines),
      lines,
    };
  }),
  asterisms: groups.map((figure) => {
    const lines = traced(figure.lines);
    return { name: GROUPS[figure.common_name!.english!]!, at: middle(lines), lines };
  }),
  // The lines that lead the eye from one group of stars to the next: from the Plough's pointers to
  // the Pole Star, and the like.
  hops: hops.flatMap((figure) => traced(figure.lines)),
};

// ------------------------------------------------------------------ the files of stars
const scaled = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, Math.round(value)));
const starFile = new DataView(new ArrayBuffer(bright.length * 18));
bright.forEach((star, index) => {
  const at = index * 18;
  starFile.setFloat32(at, star.ra, true);
  starFile.setFloat32(at + 4, star.dec, true);
  // How it moves across the sky, in quarters of a thousandth of a second of arc a year: east, as
  // seen, and north.
  starFile.setInt16(at + 8, scaled(star.pmra * 4, -32767, 32767), true);
  starFile.setInt16(at + 10, scaled(star.pmdec * 4, -32767, 32767), true);
  starFile.setInt16(at + 12, scaled(star.mag * 100, -32767, 32767), true);
  // How far, as ten thousand times the logarithm of its distance in parsecs; nothing, if that is
  // not known.
  starFile.setUint16(
    at + 14,
    star.parsecs ? scaled(10000 * Math.log10(star.parsecs), 1, 65535) : 0,
    true,
  );
  // Its colour, as fifty times how much brighter it is in yellow light than in blue; 127 if that is
  // not known.
  starFile.setInt8(at + 16, star.bv === null ? 127 : scaled(star.bv * 50, -126, 126));
  starFile.setUint8(at + 17, conIndex.get(star.con) ?? 255);
});
const faintFile = new DataView(new ArrayBuffer(faint.length * 8));
const three = (view: DataView, at: number, value: number) => {
  view.setUint16(at, value & 0xffff, true);
  view.setUint8(at + 2, value >>> 16);
};
faint.forEach((star, index) => {
  const at = index * 8;
  const whole = 0xffffff;
  three(faintFile, at, scaled((star.ra / (2 * Math.PI)) * whole, 0, whole));
  three(faintFile, at + 3, scaled((star.dec / Math.PI + 0.5) * whole, 0, whole));
  faintFile.setUint8(at + 6, scaled((star.mag - EYE) * 100, 0, 255));
  faintFile.setInt8(at + 7, star.bv === null ? 127 : scaled(star.bv * 50, -126, 126));
});

const GREEK: Record<string, string> = {
  Alp: "α",
  Bet: "β",
  Gam: "γ",
  Del: "δ",
  Eps: "ε",
  Zet: "ζ",
  Eta: "η",
  The: "θ",
  Iot: "ι",
  Kap: "κ",
  Lam: "λ",
  Mu: "μ",
  Nu: "ν",
  Xi: "ξ",
  Omi: "ο",
  Pi: "π",
  Rho: "ρ",
  Sig: "σ",
  Tau: "τ",
  Ups: "υ",
  Phi: "φ",
  Chi: "χ",
  Psi: "ψ",
  Ome: "ω",
};
const RAISED = "⁰¹²³⁴⁵⁶⁷⁸⁹";
/**
 * What a star is called by its place in its constellation: its Greek letter if it has one, or its
 * number.
 */
function designation(star: Star): string {
  if (star.bayer) {
    const [letter = "", number] = star.bayer.split("-");
    return `${GREEK[letter] ?? letter}${number ? Array.from(number, (digit) => RAISED[Number(digit)] ?? digit).join("") : ""} ${star.con}`;
  }
  return star.flam ? `${star.flam} ${star.con}` : "";
}
const names = bright.flatMap((star, index) => {
  const called = designation(star);
  return star.proper || called
    ? [[index, star.proper, called, star.spect, star.hip, star.variable]]
    : [];
});

// ------------------------------------------------------------------ the planets
interface Series {
  A: number;
  B: number;
  C: number;
}
type Theory = Series[][][];
/**
 * Reads a planet's theory: for each of its longitude, latitude and distance, and each power of the
 * time, a list of waves.
 */
async function theory(planet: string): Promise<Theory> {
  const parts: Theory = [[], [], []];
  let into: Series[] | null = null;
  for (const line of (await text(`VSOP87D.${planet}`)).split("\n")) {
    const head = /VARIABLE (\d) \(LBR\)\s+\*T\*\*(\d)/.exec(line);
    if (head) {
      into = [];
      parts[Number(head[1]) - 1]![Number(head[2])] = into;
    } else if (into && line.trim()) {
      const numbers = line.trim().split(/\s+/).slice(-3).map(Number);
      into.push({ A: numbers[0]!, B: numbers[1]!, C: numbers[2]! });
    }
  }
  return parts;
}
/**
 * A planet's longitude, latitude and distance at a time, in thousands of years from the year 2000.
 */
const placed = (parts: Theory, tau: number) =>
  parts.map((powers) =>
    powers.reduce(
      (sum, waves, power) =>
        sum + tau ** power * waves.reduce((s, w) => s + w.A * Math.cos(w.B + w.C * tau), 0),
      0,
    ),
  );
/**
 * The waves of a theory that are larger than `least`, in the years 1900 to 2100, for each of
 * longitude, latitude and distance.
 */
const larger = (parts: Theory, least: number[]) =>
  parts.map((powers, part) =>
    powers.map((waves, power) => waves.filter((wave) => wave.A * 0.1 ** power >= least[part]!)),
  );
const PLANETS = {
  mercury: "mer",
  venus: "ven",
  earth: "ear",
  mars: "mar",
  jupiter: "jup",
  saturn: "sat",
  uranus: "ura",
  neptune: "nep",
} as const;
/**
 * How far the shortened theory may be from the whole of it, in radians, as the Sun sees it: a
 * second of arc.
 */
const CLOSE = RAD / 3600;
const planets: Record<string, number[][][]> = {};
const kept = { waves: 0, of: 0, worst: 0 };
for (const [name, file] of Object.entries(PLANETS)) {
  const whole = await theory(file);
  // Fewer and fewer waves are left out until what is left is close enough, at every tenth day of
  // two hundred years.
  let least = [4e-6, 4e-6, 4e-6];
  let short = larger(whole, least);
  let worst = Infinity;
  for (let round = 0; round < 30; round++) {
    worst = 0;
    for (let tau = -0.1; tau <= 0.1; tau += 40 / 365250) {
      const [l, b, r] = placed(whole, tau);
      const [l2, b2, r2] = placed(short, tau);
      worst = Math.max(
        worst,
        Math.abs(l! - l2!) * Math.cos(b!),
        Math.abs(b! - b2!),
        Math.abs(r! - r2!) / r!,
      );
    }
    if (worst <= CLOSE) {
      break;
    }
    least = least.map((value) => value * 0.7);
    short = larger(whole, least);
  }
  planets[name] = short.map((powers) =>
    powers.map((waves) => waves.flatMap((wave) => [wave.A, wave.B, wave.C])),
  );
  kept.waves += short.flat(2).length;
  kept.of += whole.flat(2).length;
  kept.worst = Math.max(kept.worst, worst / CLOSE);
}

// ------------------------------------------------------------------ the Moon
/**
 * The waves of the Moon's motion that are larger than `least`: each as how many times four angles
 * enter into it, and its size.
 */
async function lunar(file: string, least: number) {
  const waves: number[][] = [];
  for (const line of (await text(file)).split("\n").slice(1)) {
    const numbers = line.trim().split(/\s+/).map(Number);
    if (numbers.length >= 5 && Math.abs(numbers[4]!) >= least) {
      waves.push(numbers.slice(0, 5));
    }
  }
  return waves.sort((a, b) => Math.abs(b[4]!) - Math.abs(a[4]!));
}
// In seconds of arc for where it is, and in kilometres for how far.
const moon = {
  longitude: await lunar("ELP1", 0.5),
  latitude: await lunar("ELP2", 0.5),
  distance: await lunar("ELP3", 1),
};
const moonOf = (await Promise.all(["ELP1", "ELP2", "ELP3"].map(text))).reduce(
  (sum, file) => sum + file.split("\n").filter((line) => line.trim()).length - 1,
  0,
);

// ------------------------------------------------------------------ the places
const TIDIER: Record<string, string> = {
  "Britain (UK)": "United Kingdom",
  "Korea (South)": "South Korea",
  "Korea (North)": "North Korea",
  "Czech Republic": "Czechia",
  "Congo (Dem. Rep.)": "DR Congo",
  "Congo (Rep.)": "Congo",
  Russia: "Russia",
};
const countries = new Map(
  (await text("iso3166.tab"))
    .split("\n")
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split("\t") as [string, string]),
);
/**
 * A place as the time zones give it: degrees and minutes, and sometimes seconds, north and east.
 */
function coordinates(written: string): [number, number] {
  const match = /^([+-])(\d{2})(\d{2})(\d{2})?([+-])(\d{3})(\d{2})(\d{2})?$/.exec(written);
  if (!match) {
    throw new Error(`Not a place: ${written}`);
  }
  const angle = (sign: string, degrees: string, minutes: string, seconds = "0") =>
    (sign === "-" ? -1 : 1) * (Number(degrees) + Number(minutes) / 60 + Number(seconds) / 3600);
  return [
    Number(angle(match[1]!, match[2]!, match[3]!, match[4]).toFixed(2)),
    Number(angle(match[5]!, match[6]!, match[7]!, match[8]).toFixed(2)),
  ];
}
const zones = (await text("zone.tab"))
  .split("\n")
  .filter((line) => line && !line.startsWith("#"))
  .map((line) => {
    const [country = "", where = "", zone = ""] = line.split("\t");
    const land = countries.get(country) ?? country;
    return [
      zone,
      zone.split("/").pop()!.replace(/_/g, " "),
      TIDIER[land] ?? land,
      ...coordinates(where),
    ] as const;
  })
  .sort((a, b) => a[0].localeCompare(b[0]));
const known = new Set(zones.map((zone) => zone[0]));
// A browser may give a zone its old name.
const aliases = Object.fromEntries(
  (await text("backward")).split("\n").flatMap((line) => {
    const [kind, target, alias] = line.split(/\s+/);
    return kind === "Link" && target && alias && !known.has(alias) && known.has(target)
      ? [[alias, target]]
      : [];
  }),
);

// ------------------------------------------------------------------ the pictures
function ffmpeg(args: string[], given?: Uint8Array) {
  const done = Bun.spawnSync(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", ...args], {
    stdin: given,
    maxBuffer: 1 << 28,
  });
  if (done.exitCode !== 0) {
    throw new Error(`ffmpeg ${args.join(" ")}: ${done.stderr.toString()}`);
  }
  return done.stdout;
}
await source("milkyway_2020_4k.exr");
// The map is kept as light is counted, which is far darker than it looks, and in more shades than a
// picture has. It is made smaller as light, and then written as a picture is: each shade the 2.2th
// root of the light it stands for, which gives the dark parts of it the shades they need. Whoever
// draws it raises it to that power again.
const MILKY = [2048, 1024] as const;
const pixels = MILKY[0] * MILKY[1];
// It is blurred a little on the way: its faintest stars are specks in it, and it is wanted as the
// glow they make together.
const light = ffmpeg([
  "-i",
  `${CACHE}milkyway_2020_4k.exr`,
  "-vf",
  `scale=${MILKY[0]}:${MILKY[1]}:flags=area,gblur=sigma=1.1`,
  "-pix_fmt",
  "gbrpf32le",
  "-f",
  "rawvideo",
  "-",
]);
const planes = new Float32Array(light.buffer, light.byteOffset, pixels * 3);
const shades = new Uint8Array(pixels * 3);
// Green, blue and red, each in a sheet of its own.
[2, 0, 1].forEach((plane, colour) => {
  for (let i = 0; i < pixels; i++) {
    shades[i * 3 + colour] = Math.round(
      255 * Math.min(1, Math.max(0, planes[plane * pixels + i]!)) ** (1 / 2.2),
    );
  }
});
ffmpeg(
  [
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgb24",
    "-s",
    MILKY.join("x"),
    "-i",
    "-",
    "-q:v",
    "2",
    `${out}milkyway.jpg`,
  ],
  shades,
);
await Bun.write(`${out}moon.jpg`, await source("lroc_color_poles_1k.jpg"));

// ------------------------------------------------------------------ and what it all is
const round = (value: number) => Number(value.toPrecision(12));
await Bun.write(`${out}stars.bin`, starFile.buffer);
await Bun.write(`${out}faint.bin`, faintFile.buffer);
await Bun.write(`${out}names.json`, JSON.stringify(names));
await Bun.write(`${out}figures.json`, JSON.stringify(figures));
await Bun.write(
  `${out}orbits.json`,
  JSON.stringify({ planets, moon }, (_, value: unknown) =>
    typeof value === "number" ? round(value) : value,
  ),
);
await Bun.write(`${out}places.json`, JSON.stringify({ zones, aliases }));

const files: Record<string, [name: string, bytes: number, version: string]> = {};
for (const name of [
  "stars.bin",
  "faint.bin",
  "names.json",
  "figures.json",
  "orbits.json",
  "places.json",
  "milkyway.jpg",
  "moon.jpg",
]) {
  const bytes = await Bun.file(out + name).arrayBuffer();
  files[name.split(".")[0]!] = [name, bytes.byteLength, sha256(bytes).slice(0, 8)];
}
const sources = [
  ...new Map(
    SOURCES.map((entry) => [
      entry.home,
      { what: entry.what, credit: entry.credit, licence: entry.licence, home: entry.home },
    ]),
  ).values(),
];
const sky = {
  files,
  stars: {
    edition: "HYG 4.4",
    all: stars.length,
    bright: bright.length,
    faint: faint.length,
    limits: [EYE, GLASS],
    named: names.length,
  },
  figures: {
    constellations: figures.constellations.length,
    asterisms: figures.asterisms.length,
    hops: figures.hops.length,
  },
  planets: {
    theory: "VSOP87D",
    kept: kept.waves,
    of: kept.of,
    within: Number(kept.worst.toFixed(2)),
  },
  moon: {
    theory: "ELP 2000-82B",
    kept: moon.longitude.length + moon.latitude.length + moon.distance.length,
    of: moonOf,
  },
  places: zones.length,
  sources,
};
await Bun.write(`${out}sky.json`, `${JSON.stringify(sky, null, 2)}\n`);

await Bun.write(
  `${out}CREDITS.md`,
  `# The telescope's sky

Everything in this folder is made from public data by \`scripts/sky-catalog.ts\`,
and is drawn by the telescope in the room (see \`docs/room.md\`).

${sources.map((entry) => `- **${entry.credit}.** ${entry.what} ${entry.licence}. <${entry.home}>`).join("\n")}

\`stars.bin\`, \`faint.bin\` and \`names.json\` are made from the HYG Database, and
\`figures.json\` from Stellarium's modern sky culture. Both are published under
the Creative Commons Attribution-ShareAlike 4.0 licence, and so are these four
files: <https://creativecommons.org/licenses/by-sa/4.0/>.
`,
);

const size = (name: string) => `${(files[name]![1] / 1024).toFixed(0)} KB`;
console.log(
  `Stars: ${bright.length.toLocaleString()} to magnitude ${EYE} (${size("stars")}), ${faint.length.toLocaleString()} more to ${GLASS} (${size("faint")}), of ${stars.length.toLocaleString()}; ${names.length.toLocaleString()} with names (${size("names")}).`,
);
console.log(
  `Figures: ${figures.constellations.length} constellations, ${figures.asterisms.length} groups, ${figures.hops.length} lines that lead from one to another (${size("figures")})${missing ? `; ${missing} of their stars are not in the catalogue` : ""}.`,
);
console.log(
  `Planets: ${kept.waves.toLocaleString()} waves of ${kept.of.toLocaleString()}, within ${kept.worst.toFixed(2)} seconds of arc of the whole theory. Moon: ${sky.moon.kept} of ${moonOf.toLocaleString()} (${size("orbits")}).`,
);
console.log(
  `Places: ${zones.length} (${size("places")}). Milky Way ${size("milkyway")}, Moon ${size("moon")}.`,
);
