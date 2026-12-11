/**
 * Sends for the public data the telescope's sky is made from, and checks that
 * each file is the one it was when the sky was last made from it.
 *
 *   bun run sky:fetch
 *
 * The files are kept in `.cache/sky/`, which is not committed: they are large,
 * and each is named here by where it is published and by what it hashes to,
 * which pins it as well as a copy would. What is committed is what is made
 * from them (`bun run sky:catalog`, into `public/sky/`).
 *
 * To take in a newer edition of any of them, change its address here, run this
 * with `--accept` to be told the new hashes, write them in, and make the sky
 * again.
 */
import { mkdir } from "node:fs/promises";

export interface Source {
  /** What it is called in `.cache/sky/`. */
  file: string;
  url: string;
  sha256: string;
  /** What it is, who is to be credited for it, and on what terms it may be used. */
  what: string;
  credit: string;
  licence: string;
  /** Where a reader can find out more about it. */
  home: string;
}

export const CACHE = new URL("../.cache/sky/", import.meta.url).pathname;

const HYG = "53e3df311869e813ace5f1ad2ec4ce909f13256c";
const STELLARIUM = "daace2add6a1bf886e8ee1934f51e9c69f818d18";
const TZ = "cd706278466a3ad431f0ad3934b5e771d72977ac";
const VSOP: [string, string][] = [
  ["mer", "f468481b5a05080a943ad4746ff7ea7e0ff6652b71a46d83c9c636cb69485e34"],
  ["ven", "cb2f3a738289ed45f69fec1845e480baf4b32d481eccc21b8629a2d0d10e8261"],
  ["ear", "8b160c859136d467f2be7fc29efa8a9652e95516dfbde00e4c739d7ddc90ca91"],
  ["mar", "b1184df9553d85ffcf904c16bd437ab668804fa98859f27fe2e7bf6cfa6bc07e"],
  ["jup", "3f3dfbc7d117ecad2b2dadf2fc626b260a3cd5efa98e7d4c6b26cd682fc48090"],
  ["sat", "2e49e19396f24c17298f0b667e7763ee5c28b60d549c89d72a17dfd5f8d46b05"],
  ["ura", "80eb3a778d53f450066d9b13f17e15b979e253437d22f33ec5a4604cdb2872a7"],
  ["nep", "3ff65a5cabc04c411f975888f77268b89e336ece0b75d198a3935090fdde3ae6"],
];
const ELP: [string, string][] = [
  ["ELP1", "ae30cbffb83a7bd4582a83a32a322d08a48ba057a4df7bf9dd5df9f06b1688fa"],
  ["ELP2", "c91e5585b0a9e7bd091304b164ce89a6461acd0e439d47957c890aec1e031e08"],
  ["ELP3", "862a8e4c8e70ce8b28383be4c9f2e2c025a8f633d7b7a811eb3afdab4ed9f354"],
];

export const SOURCES: Source[] = [
  {
    file: "hyg_v44.csv.gz",
    url: `https://codeberg.org/astronexus/hyg/media/commit/${HYG}/data/hyg/CURRENT/hyg_v44.csv.gz`,
    sha256: "00b349893b9a53106dd488d8371e8d2fa586043e500bb3cdb8bff3931682197d",
    what: "The stars: where each is, how bright, what colour, how far, and what it is called. HYG 4.4, which is every star of the Hipparcos, Yale Bright Star and Gliese catalogues.",
    credit: "David Nash, The Astronomy Nexus (HYG Database 4.4)",
    licence: "CC BY-SA 4.0",
    home: "https://codeberg.org/astronexus/hyg",
  },
  {
    file: "stellarium-modern.json",
    url: `https://raw.githubusercontent.com/Stellarium/stellarium/${STELLARIUM}/skycultures/modern/index.json`,
    sha256: "1f2f5ffd6c9e25a7d0dcfdbf1f756e2db03dd3b8ed4ec016a2839b09f6b0fe1e",
    what: "The figures of the 88 constellations, as lines from star to star; the better known groups of stars within them; and the lines that lead from one group to the next.",
    credit: "The Stellarium team (the modern sky culture)",
    licence: "CC BY-SA 4.0",
    home: "https://github.com/Stellarium/stellarium/tree/master/skycultures/modern",
  },
  ...VSOP.map(([planet, sha256]): Source => ({
    file: `VSOP87D.${planet}`,
    url: `https://ftp.imcce.fr/pub/ephem/planets/vsop87/VSOP87D.${planet}`,
    sha256,
    what: "Where a planet is at any time: the theory VSOP87, in its version D, which gives each planet's place as the sum of some thousands of waves.",
    credit:
      "P. Bretagnon and G. Francou, IMCCE, Observatoire de Paris (VSOP87, Astronomy & Astrophysics 202, 309, 1988)",
    licence: "Published for use, with credit",
    home: "https://ftp.imcce.fr/pub/ephem/planets/vsop87/",
  })),
  ...ELP.map(([file, sha256]): Source => ({
    file,
    url: `https://ftp.imcce.fr/pub/ephem/moon/elp82b/${file}`,
    sha256,
    what: "Where the Moon is at any time: the main problem of the lunar theory ELP 2000-82B, as the sum of some hundreds of waves.",
    credit:
      "M. Chapront-Touzé and J. Chapront, IMCCE, Observatoire de Paris (ELP 2000-82B, Astronomy & Astrophysics 124, 50, 1983)",
    licence: "Published for use, with credit",
    home: "https://ftp.imcce.fr/pub/ephem/moon/elp82b/",
  })),
  {
    file: "milkyway_2020_4k.exr",
    url: "https://svs.gsfc.nasa.gov/vis/a000000/a004800/a004851/milkyway_2020_4k.exr",
    sha256: "2eb802d6e68d170b410f766c7fec07f7518619f6b6708fdc81e9302d93e74fdb",
    what: "The Milky Way: the light of 1.7 billion stars too faint to be drawn one by one, as a map of the whole sky.",
    credit:
      "NASA/Goddard Space Flight Center Scientific Visualization Studio (Deep Star Maps 2020). Gaia DR2: ESA/Gaia/DPAC",
    licence: "Free to use, with credit",
    home: "https://svs.gsfc.nasa.gov/4851",
  },
  {
    file: "lroc_color_poles_1k.jpg",
    url: "https://svs.gsfc.nasa.gov/vis/a000000/a004700/a004720/lroc_color_poles_1k.jpg",
    sha256: "b246064f217f8d479df78c49c7c8595a8f5fbda008a72fd539978d2e121e0109",
    what: "The face of the Moon, from the Lunar Reconnaissance Orbiter's camera.",
    credit:
      "NASA's Scientific Visualization Studio (CGI Moon Kit); Lunar Reconnaissance Orbiter Camera",
    licence: "Free to use, with credit",
    home: "https://svs.gsfc.nasa.gov/4720",
  },
  ...(
    [
      ["zone.tab", "e2e8e31c4e10f44576c79345e76060591dbb3eef6ce14e006afc8a373caa9593"],
      ["iso3166.tab", "837c80785080c8433fd9d4ea87e78f161ac7a40389301c5153d4f90198baeb2a"],
      ["backward", "b8296b9ef1ece72d813878132c0f17e2c52b26af6004eeb9c37d049b64cd9401"],
    ] as const
  ).map(([file, sha256]): Source => ({
    file,
    url: `https://raw.githubusercontent.com/eggert/tz/${TZ}/${file}`,
    sha256,
    what: "Where in the world each time zone's chief town is: which is how the sky is put over a visitor without asking where they are.",
    credit: "The IANA Time Zone Database",
    licence: "Public domain",
    home: "https://www.iana.org/time-zones",
  })),
];

export const sha256 = (bytes: ArrayBuffer | Uint8Array): string =>
  new Bun.CryptoHasher("sha256").update(bytes).digest("hex");

/** Reads one of the sources, and refuses one that is not what it was. */
export async function source(file: string): Promise<Uint8Array<ArrayBuffer>> {
  const wanted = SOURCES.find((entry) => entry.file === file);
  if (!wanted) {
    throw new Error(`${file} is not one of the sky's sources`);
  }
  const kept = Bun.file(CACHE + file);
  if (!(await kept.exists())) {
    throw new Error(`${file} has not been sent for: run \`bun run sky:fetch\``);
  }
  const bytes = new Uint8Array(await kept.arrayBuffer());
  if (wanted.sha256 && sha256(bytes) !== wanted.sha256) {
    throw new Error(`${file} is not the file the sky was made from: run \`bun run sky:fetch\``);
  }
  return bytes;
}

if (import.meta.main) {
  const accept = process.argv.includes("--accept");
  await mkdir(CACHE, { recursive: true });
  let wrong = 0;
  for (const entry of SOURCES) {
    const kept = Bun.file(CACHE + entry.file);
    let bytes = (await kept.exists()) ? new Uint8Array(await kept.arrayBuffer()) : null;
    if (!bytes || (entry.sha256 && sha256(bytes) !== entry.sha256 && !accept)) {
      const response = await fetch(entry.url);
      if (!response.ok) {
        console.log(`  FAILED ${entry.file}: ${response.status} from ${entry.url}`);
        wrong++;
        continue;
      }
      bytes = new Uint8Array(await response.arrayBuffer());
      await Bun.write(CACHE + entry.file, bytes);
    }
    const hash = sha256(bytes);
    const right = !entry.sha256 ? accept : hash === entry.sha256;
    if (!right) {
      wrong++;
    }
    console.log(
      `  ${right ? "ok    " : "WRONG "} ${entry.file.padEnd(26)} ${(bytes.length / 1024).toFixed(0).padStart(7)} KB  ${accept || !right ? hash : ""}`,
    );
  }
  if (wrong) {
    console.log(`\n${wrong} of the sky's sources could not be had as they were.`);
    process.exit(1);
  }
  console.log(`\nAll ${SOURCES.length} of the sky's sources are in ${CACHE}`);
}
