/**
 * What there is to say about the sky: the names of things, how to put a
 * distance or a brightness so that it means something, what is worth looking
 * at tonight, and a sentence or two about the best known of it.
 *
 * Everything said here about a star is worked out from the catalogue, or is
 * something long and well known about it. Distances are the catalogue's, and
 * the further off a star is the less surely its distance is known: which is
 * why they are said roundly.
 */
import { PARSEC, RAD, TURN, type Planet } from "./astro.ts";

const WINDS = [
  "north",
  "north-east",
  "east",
  "south-east",
  "south",
  "south-west",
  "west",
  "north-west",
];
/** Which way a bearing is, in a word. */
export const wind = (bearing: number): string =>
  WINDS[Math.round((((bearing % TURN) + TURN) % TURN) / (TURN / 8)) % 8]!;

const whole = (value: number) => Math.round(value).toLocaleString("en-US");
/** A number said roundly: to two figures, or three under a thousand. */
const roundly = (value: number) => {
  if (value < 10) {
    return value.toFixed(1);
  }
  const figures = value < 1000 ? 3 : 2;
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(value)) + 1 - figures);
  return whole(Math.round(value / unit) * unit);
};

/** How far a star is, in light-years, from its distance in parsecs. */
export const lightYears = (parsecs: number): number => parsecs * PARSEC;
export const far = (years: number): string => `${roundly(years)} light-years`;
/**
 * When the light now arriving left, for something so many light-years off, seen in a given year.
 */
export function lightLeft(years: number, now: number): string {
  if (years < 60) {
    return `in ${Math.round(now - years)}`;
  }
  const when = now - years;
  if (years < 400) {
    return `around ${Math.round(when / 10) * 10}`;
  }
  if (when > 0) {
    return `around AD ${Math.max(100, Math.round(when / 50) * 50)}`;
  }
  if (years < 12000) {
    return `around ${whole(Math.max(100, Math.round(-when / 100) * 100))} BC`;
  }
  return years < 1e6
    ? `about ${roundly(years)} years ago`
    : `about ${roundly(years / 1e6)} million years ago`;
}
/** How much light a star gives out, in Suns, from how bright it looks and how far it is. */
export const suns = (magnitude: number, parsecs: number): number =>
  10 ** (0.4 * (4.83 - (magnitude - 5 * Math.log10(parsecs / 10))));
export const brighter = (times: number): string =>
  times >= 1.5
    ? `${roundly(times)} times the Sun's`
    : times > 0.67
      ? "about the Sun's"
      : `a ${roundly(1 / times)}th of the Sun's`;

const CLASSES: Record<string, string> = {
  O: "A blue star, among the hottest there are",
  B: "A blue-white star, far hotter than the Sun",
  A: "A white star, hotter than the Sun",
  F: "A yellow-white star, a little hotter than the Sun",
  G: "A yellow star, much like the Sun",
  K: "An orange star, cooler than the Sun",
  M: "A red star, cool for a star",
};
const SIZES: [RegExp, string][] = [
  [/Ia|Iab|Ib|(^|[^IV])I(?![IVab])/, "a supergiant: one of the largest stars there are"],
  [/III/, "a giant, swollen with age"],
  [/II/, "a bright giant"],
  [/IV/, "beginning to swell into a giant"],
  [/V/, "in the steady middle of its life, as the Sun is"],
];
/** What kind of star a catalogue's letters make it: "M2Ib" is a red supergiant. */
export function kindOf(letters: string): string | null {
  const colour = CLASSES[letters[0] ?? ""];
  if (!colour) {
    return null;
  }
  const rest = letters.slice(1).replace(/^[0-9.]+/, "");
  const size = SIZES.find(([pattern]) => pattern.test(rest));
  return size ? `${colour}, ${size[1]}.` : `${colour}.`;
}

/**
 * How far round its month the Moon is, in words. `angle` is from the Sun to it along the Earth's
 * path, and a month is 29.53 days.
 */
export function phase(angle: number): { name: string; age: number } {
  const degrees = (((angle / RAD) % 360) + 360) % 360;
  const age = (degrees / 360) * 29.530589;
  const name =
    degrees < 7 || degrees > 353
      ? "New Moon"
      : degrees < 83
        ? "Waxing crescent"
        : degrees < 97
          ? "First quarter"
          : degrees < 173
            ? "Waxing gibbous"
            : degrees < 187
              ? "Full Moon"
              : degrees < 263
                ? "Waning gibbous"
                : degrees < 277
                  ? "Last quarter"
                  : "Waning crescent";
  return { name, age };
}

/** A sentence or two about a star that has a story, by its name. */
export const STORIES: Record<string, string> = {
  Sirius:
    "The brightest star in the night sky, and one of the nearest. A white dwarf the size of the Earth circles it once in fifty years.",
  Canopus: "The second brightest star in the sky. Spacecraft steer by it.",
  "Rigil Kentaurus":
    "The nearest star system to the Sun: two stars much like it, and a small red one, Proxima, nearer still.",
  Toliman:
    "The lesser of the two bright stars of Alpha Centauri, the nearest star system to the Sun.",
  Arcturus:
    "An orange giant, and the brightest star of the northern sky. The curve of the Big Dipper's handle leads to it.",
  Vega: "Twelve thousand years ago this was the pole star, and in twelve thousand more it will be again.",
  Capella:
    "It looks like one star and is four: two yellow giants close together, and two red dwarfs a long way off.",
  Rigel: "A blue supergiant at Orion's foot, tens of thousands of times as bright as the Sun.",
  Procyon: "The Little Dog's star, eleven light-years off: one of the Sun's near neighbours.",
  Betelgeuse:
    "A red supergiant so large that, put where the Sun is, it would reach past Mars. It will end as a supernova: some time in the next hundred thousand years.",
  Achernar:
    "It spins so fast that it bulges: it is much wider across its middle than from pole to pole.",
  Altair: "It turns once in about nine hours, where the Sun takes nearly a month.",
  Aldebaran:
    "The eye of the Bull. The spacecraft Pioneer 10 is drifting its way, and will take two million years over it.",
  Antares:
    "The rival of Mars: that is what its name means, for its colour. A red supergiant at the Scorpion's heart.",
  Spica:
    "Two hot blue stars circling each other every four days, too close together to be told apart.",
  Pollux: "The nearest giant star to the Sun, and one with a planet.",
  Fomalhaut: "A young star with a ring of dust round it, of the kind planets are made from.",
  Deneb: "Among the most luminous stars known, and one of the farthest an eye can see.",
  Regulus:
    "The heart of the Lion. It lies almost on the Sun's path, and the Moon sometimes passes in front of it.",
  Castor: "Six stars, in three pairs, all bound to one another.",
  Polaris:
    "The Pole Star. The Earth's axis points almost at it, so the whole sky seems to turn round it while it stays where it is.",
  Mizar:
    "Look closely: it has a fainter companion, Alcor. Telling the two apart was an old test of eyesight.",
  Alcor: "Mizar's companion. Telling the two apart was an old test of eyesight.",
  Albireo: "Through a telescope, two stars: one gold and one blue.",
  Algol:
    "The Demon Star. Every 2.87 days a dimmer star crosses in front of it, and it fades for a few hours.",
  Mira: "A star that swells and shrinks. Over eleven months it goes from plain sight to far too faint to see, and comes back.",
  Alnitak: "One of the three stars of Orion's Belt.",
  Alnilam: "The middle star of Orion's Belt.",
  Mintaka: "One of the three stars of Orion's Belt.",
  Alcyone: "The brightest of the Pleiades, the Seven Sisters.",
  Dubhe: "One of the two Pointers: a line through them leads to the Pole Star.",
  Merak: "One of the two Pointers: a line through them leads to the Pole Star.",
  Thuban: "The pole star when the pyramids were built.",
  Acrux: "The foot of the Southern Cross.",
  Bellatrix: "Orion's left shoulder, as he faces us: a blue giant.",
  Alphard: "The Solitary One: the only bright star in a wide, dim stretch of sky.",
};

/** The same for the Moon and the planets. */
export const WANDERERS: Record<Planet | "moon", { name: string; story: string }> = {
  moon: {
    name: "The Moon",
    story:
      "The same face is always turned to the Earth. Its dark plains are old lava, and the bright rays on it are what was thrown out where something struck.",
  },
  mercury: {
    name: "Mercury",
    story:
      "The smallest planet and the nearest to the Sun, and never far from it in the sky: it is seen only low down, at dusk or at dawn.",
  },
  venus: {
    name: "Venus",
    story:
      "The brightest thing in the sky after the Sun and the Moon. Through a telescope it has phases as the Moon has, which Galileo saw in 1610.",
  },
  mars: {
    name: "Mars",
    story:
      "Red with rust. It is at its brightest every two years or so, when the Earth overtakes it.",
  },
  jupiter: {
    name: "Jupiter",
    story:
      "The largest planet: eleven Earths across. A small telescope shows its belts of cloud, and the four moons Galileo found in 1610.",
  },
  saturn: {
    name: "Saturn",
    story:
      "Its rings are ice, most of it in pieces smaller than a house, in a sheet 280,000 kilometres across and for the most part only some tens of metres thick.",
  },
  uranus: {
    name: "Uranus",
    story:
      "The first planet to be found with a telescope, by William Herschel in 1781. It is just too faint for most eyes.",
  },
  neptune: {
    name: "Neptune",
    story:
      "Found in 1846 where arithmetic said it would be, from the way it pulled on Uranus. It is never seen without a telescope.",
  },
};

/**
 * Something that is not a star but is worth turning a telescope to: where it is, in degrees on the
 * equator of 2000; how bright; how far; and how wide a view shows it well.
 */
export interface Piece {
  name: string;
  kind: string;
  ra: number;
  dec: number;
  magnitude: number;
  years: number;
  field: number;
  story: string;
}
export const PIECES: Piece[] = [
  {
    name: "Andromeda Galaxy",
    kind: "A galaxy",
    ra: 10.68,
    dec: 41.27,
    magnitude: 3.4,
    years: 2.5e6,
    field: 8,
    story:
      "The farthest thing most eyes can see: a galaxy of a trillion stars, in whose sky ours looks much as it does in ours.",
  },
  {
    name: "Orion Nebula",
    kind: "A cloud where stars are forming",
    ra: 83.82,
    dec: -5.39,
    magnitude: 4,
    years: 1340,
    field: 5,
    story:
      "A cloud of gas in which stars are being made now. To the eye it is the middle star of Orion's Sword, and not quite a star.",
  },
  {
    name: "Pleiades",
    kind: "A cluster of stars",
    ra: 56.75,
    dec: 24.12,
    magnitude: 1.6,
    years: 444,
    field: 6,
    story:
      "The Seven Sisters: a cluster of young blue stars, a hundred million years old. Most eyes see six of them.",
  },
  {
    name: "Hyades",
    kind: "A cluster of stars",
    ra: 66.75,
    dec: 15.87,
    magnitude: 0.5,
    years: 153,
    field: 14,
    story:
      "The nearest cluster of stars: the V of the Bull's face. Aldebaran is not one of them, but stands in front.",
  },
  {
    name: "Beehive Cluster",
    kind: "A cluster of stars",
    ra: 130.1,
    dec: 19.98,
    magnitude: 3.7,
    years: 610,
    field: 6,
    story:
      "A swarm of stars in the Crab, and to the eye a smudge. Galileo was the first to see that it was stars.",
  },
  {
    name: "Double Cluster",
    kind: "Two clusters of stars",
    ra: 35,
    dec: 57.13,
    magnitude: 4.3,
    years: 7500,
    field: 5,
    story:
      "Two clusters of stars side by side, in Perseus: young, and far out along the Milky Way.",
  },
  {
    name: "Hercules Cluster",
    kind: "A globe of stars",
    ra: 250.42,
    dec: 36.46,
    magnitude: 5.8,
    years: 22200,
    field: 3,
    story:
      "A ball of several hundred thousand old stars. In 1974 a message was sent to it by radio, which will arrive in 25,000 years.",
  },
  {
    name: "Lagoon Nebula",
    kind: "A cloud where stars are forming",
    ra: 270.9,
    dec: -24.38,
    magnitude: 6,
    years: 4100,
    field: 4,
    story: "A cloud of gas lit from inside by the young stars it has made.",
  },
  {
    name: "Ring Nebula",
    kind: "The remains of a star",
    ra: 283.4,
    dec: 33.03,
    magnitude: 8.8,
    years: 2300,
    field: 1.5,
    story:
      "The shell a dying star has thrown off. The Sun will do the same, in five billion years.",
  },
  {
    name: "Whirlpool Galaxy",
    kind: "A galaxy",
    ra: 202.47,
    dec: 47.2,
    magnitude: 8.4,
    years: 2.8e7,
    field: 2,
    story: "A spiral galaxy seen face on, pulling at a smaller one that is passing it.",
  },
  {
    name: "Omega Centauri",
    kind: "A globe of stars",
    ra: 201.7,
    dec: -47.48,
    magnitude: 3.9,
    years: 17000,
    field: 4,
    story: "The largest globe of stars the Milky Way has: ten million of them.",
  },
  {
    name: "Large Magellanic Cloud",
    kind: "A galaxy",
    ra: 80.9,
    dec: -69.75,
    magnitude: 0.9,
    years: 163000,
    field: 16,
    story:
      "A small galaxy that keeps ours company. In 1987 a star in it blew up, and was seen without a telescope.",
  },
  {
    name: "Small Magellanic Cloud",
    kind: "A galaxy",
    ra: 13.2,
    dec: -72.83,
    magnitude: 2.7,
    years: 200000,
    field: 10,
    story: "A small galaxy that keeps ours company, with its larger neighbour.",
  },
  {
    name: "47 Tucanae",
    kind: "A globe of stars",
    ra: 6.02,
    dec: -72.08,
    magnitude: 4.1,
    years: 14500,
    field: 3,
    story:
      "A globe of old stars, so crowded at its middle that the stars there are a tenth of a light-year apart.",
  },
  {
    name: "Carina Nebula",
    kind: "A cloud where stars are forming",
    ra: 161.3,
    dec: -59.87,
    magnitude: 1,
    years: 8500,
    field: 6,
    story:
      "One of the largest clouds of the kind in the sky, with some of the heaviest stars known inside it.",
  },
  {
    name: "Jewel Box",
    kind: "A cluster of stars",
    ra: 193.4,
    dec: -60.37,
    magnitude: 4.2,
    years: 6400,
    field: 2,
    story: "A small cluster of blue stars beside the Southern Cross, with one red one among them.",
  },
  {
    name: "Ptolemy's Cluster",
    kind: "A cluster of stars",
    ra: 268.5,
    dec: -34.8,
    magnitude: 3.3,
    years: 980,
    field: 5,
    story: "Known since antiquity: Ptolemy wrote of it in the year 130.",
  },
  {
    name: "Wild Duck Cluster",
    kind: "A cluster of stars",
    ra: 282.8,
    dec: -6.27,
    magnitude: 6.3,
    years: 6200,
    field: 2,
    story: "Nearly three thousand stars, in the shape of a flight of ducks.",
  },
  {
    name: "Centre of the Milky Way",
    kind: "The middle of our galaxy",
    ra: 266.42,
    dec: -29,
    magnitude: 99,
    years: 26700,
    field: 30,
    story:
      "The middle of the Milky Way is this way, behind dust. A black hole as heavy as four million Suns is there.",
  },
];

/**
 * A shower of meteors: where the Sun is along its path when the shower is at its best, in degrees;
 * where in the sky the meteors seem to come from; how many an hour, at best, under a dark sky; and
 * what left the dust.
 */
export interface Shower {
  name: string;
  peak: number;
  ra: number;
  dec: number;
  rate: number;
  from: string;
}
export const SHOWERS: Shower[] = [
  { name: "Quadrantids", peak: 283.15, ra: 230, dec: 49, rate: 110, from: "the asteroid 2003 EH1" },
  { name: "Lyrids", peak: 32.32, ra: 271, dec: 34, rate: 18, from: "Comet Thatcher" },
  { name: "Eta Aquariids", peak: 45.5, ra: 338, dec: -1, rate: 50, from: "Halley's Comet" },
  {
    name: "Southern Delta Aquariids",
    peak: 127,
    ra: 340,
    dec: -16,
    rate: 25,
    from: "Comet Machholz",
  },
  { name: "Perseids", peak: 140, ra: 48, dec: 58, rate: 100, from: "Comet Swift-Tuttle" },
  { name: "Orionids", peak: 208, ra: 95, dec: 16, rate: 20, from: "Halley's Comet" },
  { name: "Leonids", peak: 235.27, ra: 152, dec: 22, rate: 15, from: "Comet Tempel-Tuttle" },
  { name: "Geminids", peak: 262.2, ra: 112, dec: 33, rate: 150, from: "the asteroid Phaethon" },
  { name: "Ursids", peak: 270.7, ra: 217, dec: 76, rate: 10, from: "Comet Tuttle" },
];
/**
 * The shower that is nearest its best, if one is within a week of it. `sun` is where the Sun is
 * along its path, in degrees, measured as the showers' tables measure it, from where it crossed the
 * equator in the year 2000. It moves about a degree a day.
 */
export function shower(sun: number): { shower: Shower; days: number } | null {
  let best: { shower: Shower; days: number } | null = null;
  for (const candidate of SHOWERS) {
    const days = (((((candidate.peak - sun) % 360) + 540) % 360) - 180) / 0.9856;
    if (Math.abs(days) <= 7 && (!best || Math.abs(days) < Math.abs(best.days))) {
      best = { shower: candidate, days };
    }
  }
  return best;
}
/** In so many days, or so many days ago, said as people say it. */
export function within(days: number): string {
  const nights = Math.round(days);
  return nights === 0
    ? "tonight"
    : nights === 1
      ? "tomorrow night"
      : nights === -1
        ? "last night"
        : nights > 0
          ? `in ${nights} nights`
          : `${-nights} nights ago`;
}

/**
 * Something worth looking at tonight: what it is called, a line about it, and where to turn the
 * telescope and how wide to open it.
 */
export interface Sight {
  id: string;
  name: string;
  line: string;
  field: number;
}

export const ordinal = (n: number): string =>
  `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : Math.min(n % 10, 4) % 4]}`;
