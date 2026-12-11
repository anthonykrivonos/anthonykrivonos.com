import { describe, expect, test } from "bun:test";
import {
  AU,
  Heavens,
  PLANETS,
  RAD,
  TURN,
  air,
  aloft,
  angles,
  apply,
  bearing,
  between,
  centuries,
  clockLag,
  days,
  direction,
  glow,
  height,
  lifted,
  moment,
  monthAngle,
  multiply,
  overhead,
  precession,
  seenFrom,
  sidereal,
  temperature,
  transpose,
  type Mat3,
  type Orbits,
  type Vec3,
  type Wanderer,
} from "../src/room/sky/astro.ts";
import {
  readFaint,
  readStars,
  type Described,
  type Figures,
  type Named,
  type Places,
} from "../src/room/sky/catalog.ts";
import {
  PIECES,
  SHOWERS,
  STORIES,
  WANDERERS,
  brighter,
  far,
  kindOf,
  lightLeft,
  lightYears,
  ordinal,
  phase,
  shower,
  suns,
  wind,
  within,
} from "../src/room/sky/tonight.ts";

/** The sky as it is kept for the telescope: what `bun run sky:catalog` writes. */
const KEPT = "public/sky/";
const described = (await Bun.file(`${KEPT}sky.json`).json()) as Omit<
  Described,
  "files" | "home"
> & { files: Record<string, [name: string, bytes: number, version: string]> };
const orbits = (await Bun.file(`${KEPT}orbits.json`).json()) as Orbits;
const stars = readStars(await Bun.file(`${KEPT}stars.bin`).arrayBuffer());
const names = (await Bun.file(`${KEPT}names.json`).json()) as Named[];
const figures = (await Bun.file(`${KEPT}figures.json`).json()) as Figures;
const places = (await Bun.file(`${KEPT}places.json`).json()) as Places;
/**
 * Where NASA's Horizons service puts the Sun, the Moon and the planets at four moments, seen from
 * New York.
 */
const truth = (await Bun.file("tests/horizons.json").json()) as {
  site: { lon: number; lat: number };
  at: Record<
    string,
    Record<Wanderer, { ra: number; dec: number; au: number; az: number; alt: number; mag: number }>
  >;
};

const ARCSECOND = RAD / 3600;
const at = (when: string) => days(Date.parse(`${when.replace(" ", "T")}:00Z`));
const star = (name: string) => {
  const found = names.find((entry) => entry[1] === name);
  if (!found) {
    throw new Error(`No star is called ${name}`);
  }
  return found[0];
};

describe("the clock and the turning Earth", () => {
  test("moments are counted in days from noon on the first day of 2000", () => {
    expect(days(Date.UTC(2000, 0, 1, 12))).toBe(0);
    expect(days(Date.UTC(2000, 0, 2, 12))).toBe(1);
    expect(moment(days(1765334400000))).toBeCloseTo(1765334400000, 2);
  });

  test("the clocks are about a minute behind the steady time the planets keep, and falling further behind", () => {
    expect(clockLag(at("2000-01-01 12:00"))).toBeCloseTo(63.86, 1);
    expect(clockLag(at("2026-12-10 00:00"))).toBeGreaterThan(68);
    expect(clockLag(at("2026-12-10 00:00"))).toBeLessThan(78);
    expect(clockLag(at("1969-07-20 20:17"))).toBeCloseTo(39.7, 0);
    // A century from 2000 is a century of days, and the lag besides.
    expect(centuries(36525)).toBeCloseTo(1 + clockLag(36525) / 86400 / 36525, 15);
  });

  test("the Earth has turned as far as the almanac says, and once more a day and a little over", () => {
    // 18h 41m 50.548s at noon on 1 January 2000.
    expect(sidereal(0) / RAD).toBeCloseTo(280.46061837, 8);
    const day = (sidereal(1) - sidereal(0) + TURN) % TURN;
    expect(day / RAD).toBeCloseTo(0.98564736629, 6);
  });

  test("the Earth's axis has gone round by as much as it does in a century", () => {
    const identity: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    precession(0).forEach((value, i) => expect(value).toBeCloseTo(identity[i]!, 15));
    const turn = precession(1);
    // It is a turning: it has a way back, which undoes it.
    multiply(turn, transpose(turn)).forEach((value, i) =>
      expect(value).toBeCloseTo(identity[i]!, 12),
    );
    // The point the stars are measured from in 2000 is, by 2100, 1.28 degrees round and 0.56
    // degrees up.
    const [round, up] = angles(apply(turn, [1, 0, 0]));
    expect(round / RAD).toBeCloseTo(1.2812, 3);
    expect(up / RAD).toBeCloseTo(0.5567, 3);
  });

  test("over any place the pole stands due north, as high as the place is far from the equator", () => {
    for (const [latitude, longitude] of [
      [40.7128, -74.006],
      [51.48, 0],
      [1.35, 103.8],
      [-33.87, 151.2],
    ] as const) {
      const place = { latitude: latitude * RAD, longitude: longitude * RAD };
      for (const d of [0, 9840.25, -11123.6]) {
        const pole = apply(overhead(place, d), [0, 0, 1]);
        expect(height(pole) / RAD).toBeCloseTo(latitude, 9);
        expect(Math.abs(Math.sin(bearing(pole)))).toBeLessThan(1e-9);
        // From south of the equator it is due north all the same, and under the ground.
        expect(Math.cos(bearing(pole))).toBeCloseTo(1, 9);
      }
    }
    // What is on the meridian, at the height of the equator, is due south for someone in the north.
    const place = { latitude: 40 * RAD, longitude: 0 };
    const south = apply(overhead(place, 0), direction(sidereal(0), 0));
    expect(bearing(south) / RAD).toBeCloseTo(180, 9);
    expect(height(south) / RAD).toBeCloseTo(50, 9);
  });

  test("a direction in the sky and its bearing and height are the same thing said two ways", () => {
    for (const [around, up] of [
      [0, 0],
      [90, 30],
      [180, 60],
      [270, 5],
      [359, 89],
    ] as const) {
      const local = aloft(around * RAD, up * RAD);
      expect(bearing(local) / RAD).toBeCloseTo(around, 9);
      expect(height(local) / RAD).toBeCloseTo(up, 9);
    }
    // East is x, up is y and south is z.
    aloft(90 * RAD, 0).forEach((value, i) => expect(value).toBeCloseTo([1, 0, 0][i]!, 12));
    aloft(0, 90 * RAD).forEach((value, i) => expect(value).toBeCloseTo([0, 1, 0][i]!, 12));
    aloft(180 * RAD, 0).forEach((value, i) => expect(value).toBeCloseTo([0, 0, 1][i]!, 12));
  });

  test("the air lifts what is low and dims it, and does neither to what is overhead", () => {
    expect((lifted(0) / RAD) * 60).toBeGreaterThan(28);
    expect((lifted(0) / RAD) * 60).toBeLessThan(36);
    expect((lifted(45 * RAD) / RAD) * 60).toBeCloseTo(1, 0);
    expect((lifted(90 * RAD) / RAD) * 60).toBeLessThan(0.01);
    expect(air(90 * RAD)).toBeCloseTo(1, 3);
    expect(air(30 * RAD)).toBeCloseTo(2, 1);
    expect(air(0)).toBeGreaterThan(35);
    expect(air(0)).toBeLessThan(41);
  });
});

describe("the Sun, the Moon and the planets", () => {
  const heavens = new Heavens(orbits);
  const place = { latitude: truth.site.lat * RAD, longitude: truth.site.lon * RAD };
  const moments = Object.keys(truth.at);

  test("the theories are kept as the catalogue's maker says they are", () => {
    expect(Object.keys(orbits.planets).sort()).toEqual(["earth", ...PLANETS].sort());
    const waves = Object.values(orbits.planets)
      .flat(2)
      .reduce((count, list) => count + list.length / 3, 0);
    expect(waves).toBe(described.planets.kept);
    expect(described.planets.kept).toBeLessThan(described.planets.of / 10);
    expect(described.planets.within).toBeLessThan(1);
    expect(
      orbits.moon.longitude.length + orbits.moon.latitude.length + orbits.moon.distance.length,
    ).toBe(described.moon.kept);
  });

  test.each(moments)(
    "at %s they are where NASA has them, to within what a telescope shows",
    (when) => {
      const d = at(when);
      const back = transpose(precession(centuries(d)));
      for (const name of ["sun", "moon", ...PLANETS] as Wanderer[]) {
        const body = heavens.body(name, d);
        const want = truth.at[when]![name];
        // Among the stars, from the middle of the Earth: a planet to a few seconds of arc, and the
        // Moon to under a minute.
        const off =
          between(apply(back, body.at), direction(want.ra * RAD, want.dec * RAD)) / ARCSECOND;
        expect(off).toBeLessThan(name === "moon" ? 60 : 6);
        // In New York's sky, from New York: the Moon is near enough to be seen in a different place
        // from there.
        const local = apply(overhead(place, d), seenFrom(body, place, d));
        const offSky =
          Math.hypot(
            (((bearing(local) / RAD - want.az + 540) % 360) - 180) * Math.cos(want.alt * RAD),
            height(local) / RAD - want.alt,
          ) * 3600;
        expect(offSky).toBeLessThan(40);
        // As far off as they say, and as bright.
        expect(Math.abs(body.far / AU / want.au - 1)).toBeLessThan(name === "moon" ? 1.5e-4 : 1e-5);
        expect(Math.abs(body.magnitude - want.mag)).toBeLessThan(0.35);
      }
    },
  );

  test("each shows a face of the right size, lit as it should be", () => {
    const d = at("2026-12-10 02:30");
    const sun = heavens.sun(d);
    const moon = heavens.moon(d);
    // The Sun and the Moon are each about half a degree across.
    expect((sun.radius * 2) / RAD).toBeGreaterThan(0.52);
    expect((sun.radius * 2) / RAD).toBeLessThan(0.55);
    expect((moon.radius * 2) / RAD).toBeGreaterThan(0.48);
    expect((moon.radius * 2) / RAD).toBeLessThan(0.57);
    // Jupiter is most of a minute of arc across, and always nearly full; Venus goes through phases.
    const jupiter = heavens.planet("jupiter", d);
    const venus = heavens.planet("venus", d);
    expect((jupiter.radius * 2) / ARCSECOND).toBeGreaterThan(30);
    expect((jupiter.radius * 2) / ARCSECOND).toBeLessThan(51);
    expect(jupiter.lit).toBeGreaterThan(0.98);
    expect(venus.lit).toBeGreaterThan(0);
    expect(venus.lit).toBeLessThan(1);
    // Saturn's rings are never open by more than 27 degrees.
    for (let year = 0; year < 30; year++) {
      expect(Math.abs(heavens.rings(d + year * 365.25)) / RAD).toBeLessThan(27.5);
    }
  });

  test("the Moon goes round its month in twenty-nine and a half days, and is full when it is opposite the Sun", () => {
    const start = at("2026-12-10 02:30");
    const T = centuries(start);
    const angle = (d: number) => monthAngle(heavens.sun(d).at, heavens.moon(d).at, centuries(d));
    // New on 9 December 2026, and full on Christmas Eve.
    expect(phase(angle(at("2026-12-09 00:52"))).name).toBe("New Moon");
    expect(phase(angle(at("2026-12-24 01:28"))).name).toBe("Full Moon");
    expect(Math.abs(angle(at("2026-12-24 01:28")) / RAD - 180)).toBeLessThan(0.5);
    const lit = heavens.moon(at("2026-12-24 01:28")).lit;
    expect(lit).toBeGreaterThan(0.99);
    // A month later it is where it was.
    const again = angle(start + 29.530589);
    expect(Math.abs((((again - angle(start)) / RAD + 540) % 360) - 180)).toBeLessThan(8);
    expect(T).toBeGreaterThan(0.26);
  });
});

describe("the stars as they are kept", () => {
  test("every file the sky is drawn from is there, and is as long as its description says", async () => {
    expect(Object.keys(described.files).sort()).toEqual([
      "faint",
      "figures",
      "milkyway",
      "moon",
      "names",
      "orbits",
      "places",
      "stars",
    ]);
    for (const [name, bytes, version] of Object.values(described.files)) {
      const file = Bun.file(`${KEPT}${name}`);
      expect(await file.exists()).toBe(true);
      expect(file.size).toBe(bytes);
      expect(version).toMatch(/^[0-9a-f]{8}$/);
    }
    // Nothing is fetched to be looked through that would keep someone waiting.
    const all = Object.values(described.files).reduce((sum, [, bytes]) => sum + bytes, 0);
    expect(all).toBeLessThan(1.3e6);
  });

  test("the stars an eye can see are all there, brightest first, each where it should be", () => {
    expect(stars.count).toBe(described.stars.bright);
    expect(stars.count).toBeGreaterThan(8000);
    // A star too faint for the eye is kept with them only if a figure is drawn through it, or it
    // has a name.
    const wanted = new Set(
      [...figures.constellations, ...figures.asterisms]
        .flatMap((figure) => figure.lines.flat())
        .concat(
          figures.hops.flat(),
          names.map(([index]) => index),
        ),
    );
    for (let i = 0; i < stars.count; i++) {
      expect(stars.ra[i]!).toBeGreaterThanOrEqual(0);
      expect(stars.ra[i]!).toBeLessThan(TURN + 1e-6);
      expect(Math.abs(stars.dec[i]!)).toBeLessThanOrEqual(Math.PI / 2);
      if (stars.magnitude[i]! > described.stars.limits[0] + 1e-6) {
        expect(wanted.has(i)).toBe(true);
      }
      if (i) {
        expect(stars.magnitude[i]!).toBeGreaterThanOrEqual(stars.magnitude[i - 1]! - 1e-6);
      }
      expect(
        stars.constellation[i] === 255 || stars.constellation[i]! < figures.constellations.length,
      ).toBe(true);
    }
    // The brightest of them is Sirius: where it is, how bright, and how near, which is 8.6
    // light-years.
    const sirius = star("Sirius");
    expect(sirius).toBe(0);
    expect(stars.magnitude[0]).toBeCloseTo(-1.44, 2);
    expect(stars.ra[0]! / RAD).toBeCloseTo(101.287, 2);
    expect(stars.dec[0]! / RAD).toBeCloseTo(-16.716, 2);
    expect(lightYears(stars.parsecs[0]!)).toBeCloseTo(8.6, 1);
    expect(figures.constellations[stars.constellation[0]!]!.id).toBe("CMa");
    // It moves, as near stars do: more than a second of arc a year, mostly south.
    expect(Math.hypot(stars.east[0]!, stars.north[0]!) / ARCSECOND).toBeCloseTo(1.34, 1);
    expect(stars.north[0]!).toBeLessThan(0);
  });

  test("the stars a telescope adds are fainter than those, and no fainter than it shows", async () => {
    const faint = readFaint(
      await Bun.file(`${KEPT}faint.bin`).arrayBuffer(),
      described.stars.limits[0],
    );
    expect(faint.count).toBe(described.stars.faint);
    let dimmest = -Infinity;
    for (let i = 0; i < faint.count; i++) {
      expect(faint.magnitude[i]!).toBeGreaterThanOrEqual(described.stars.limits[0] - 1e-6);
      expect(Math.abs(faint.dec[i]!)).toBeLessThanOrEqual(Math.PI / 2 + 1e-6);
      dimmest = Math.max(dimmest, faint.magnitude[i]!);
    }
    expect(dimmest).toBeLessThanOrEqual(described.stars.limits[1] + 1e-6);
    expect(dimmest).toBeGreaterThan(described.stars.limits[1] - 0.2);
  });

  test("the stars that have names are stars that are there, and the best known are among them", () => {
    expect(names.length).toBe(described.stars.named);
    // Each is called something: by a name of its own, or by its letter in its constellation.
    for (const [index, name, place] of names) {
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(stars.count);
      expect(name.length + place.length).toBeGreaterThan(0);
    }
    expect(names.filter(([, name]) => name).length).toBeGreaterThan(400);
    // Where they are in the sky, to a tenth of a degree: right ascension and declination in
    // degrees.
    for (const [name, ra, dec] of [
      ["Vega", 279.23, 38.78],
      ["Betelgeuse", 88.79, 7.41],
      ["Polaris", 37.95, 89.26],
      ["Canopus", 95.99, -52.7],
      ["Arcturus", 213.92, 19.18],
    ] as const) {
      const index = star(name);
      expect(
        between(direction(stars.ra[index]!, stars.dec[index]!), direction(ra * RAD, dec * RAD)) /
          RAD,
      ).toBeLessThan(0.1);
    }
    // Every star with a story is one that can be found.
    for (const name of Object.keys(STORIES)) {
      expect(names.some((entry) => entry[1] === name)).toBe(true);
    }
  });

  test("the figures are the 88 constellations, each drawn between stars that are there", () => {
    expect(figures.constellations.length).toBe(88);
    expect(figures.constellations.length).toBe(described.figures.constellations);
    expect(figures.asterisms.length).toBe(described.figures.asterisms);
    expect(figures.hops.length).toBe(described.figures.hops);
    expect(new Set(figures.constellations.map((figure) => figure.id)).size).toBe(88);
    for (const figure of [...figures.constellations, ...figures.asterisms]) {
      expect(figure.name.length).toBeGreaterThan(0);
      for (const line of figure.lines) {
        expect(line.length).toBeGreaterThanOrEqual(2);
        for (const index of line) {
          expect(index).toBeGreaterThanOrEqual(0);
          expect(index).toBeLessThan(stars.count);
        }
      }
    }
    for (const hop of figures.hops) {
      for (const index of hop) {
        expect(index).toBeGreaterThanOrEqual(0);
        expect(index).toBeLessThan(stars.count);
      }
    }
    // Orion's figure passes through Betelgeuse and Rigel, and the Plough is drawn within the Great
    // Bear.
    const orion = figures.constellations.find((figure) => figure.id === "Ori")!;
    expect(orion.lines.flat()).toContain(star("Betelgeuse"));
    expect(orion.lines.flat()).toContain(star("Rigel"));
    expect(figures.constellations.some((figure) => figure.id === "UMa")).toBe(true);
  });

  test("there is a town for every time zone a visitor's clock might be set to, and each is somewhere on the Earth", () => {
    expect(places.zones.length).toBe(described.places);
    expect(places.zones.length).toBeGreaterThan(400);
    const zones = new Set(places.zones.map(([zone]) => zone));
    expect(zones.size).toBe(places.zones.length);
    for (const [zone, town, country, north, east] of places.zones) {
      expect(zone).toMatch(/^[A-Za-z_]+\/[A-Za-z0-9_+\-/]+$/);
      expect(town.length).toBeGreaterThan(0);
      expect(country.length).toBeGreaterThan(0);
      expect(Math.abs(north)).toBeLessThanOrEqual(90);
      expect(Math.abs(east)).toBeLessThanOrEqual(180);
    }
    // Older names for a zone lead to the one it has now.
    for (const [old, now] of Object.entries(places.aliases)) {
      expect(zones.has(now)).toBe(true);
      expect(zones.has(old)).toBe(false);
    }
    const [, town, , north, east] = places.zones.find(([zone]) => zone === "America/New_York")!;
    expect(town).toBe("New York");
    expect(north).toBeCloseTo(40.71, 1);
    expect(east).toBeCloseTo(-74.01, 1);
    // The sky a visitor is given when nothing is known of where they are is one of them.
    const site = require("../data/site.json") as { sky?: { home?: string } };
    expect(zones.has(site.sky?.home ?? "America/New_York")).toBe(true);
  });

  test("whoever made what is shown is named, with what it may be used for", async () => {
    const credits = await Bun.file(`${KEPT}CREDITS.md`).text();
    expect(described.sources.length).toBeGreaterThanOrEqual(7);
    for (const source of described.sources) {
      for (const part of [source.what, source.credit, source.licence, source.home]) {
        expect(part.length).toBeGreaterThan(0);
      }
      expect(source.home).toMatch(/^https:\/\//);
      expect(credits).toContain(source.credit);
    }
    expect(credits).toContain("Creative Commons Attribution-ShareAlike 4.0");
  });
});

describe("what is said about the sky", () => {
  test("a bearing is said as a point of the compass", () => {
    expect(
      [0, 44, 90, 135, 180, 225, 270, 315, 359, -90, 720].map((degrees) => wind(degrees * RAD)),
    ).toEqual([
      "north",
      "north-east",
      "east",
      "south-east",
      "south",
      "south-west",
      "west",
      "north-west",
      "north",
      "west",
      "north",
    ]);
  });

  test("distances are said roundly, and so is when the light left", () => {
    expect(far(8.6)).toBe("8.6 light-years");
    expect(far(444)).toBe("444 light-years");
    expect(far(2537000)).toBe("2,500,000 light-years");
    expect(lightLeft(8.6, 2026)).toBe("in 2017");
    expect(lightLeft(250, 2026)).toBe("around 1780");
    expect(lightLeft(1340, 2026)).toBe("around AD 700");
    expect(lightLeft(7500, 2026)).toBe("around 5,500 BC");
    expect(lightLeft(26700, 2026)).toBe("about 27,000 years ago");
    expect(lightLeft(2.5e6, 2026)).toBe("about 2.5 million years ago");
  });

  test("a star's light is said in Suns, and its kind in words", () => {
    // The Sun, from ten parsecs, is a star of magnitude 4.83.
    expect(suns(4.83, 10)).toBeCloseTo(1, 9);
    expect(suns(-1.44, 2.64)).toBeGreaterThan(20);
    expect(suns(-1.44, 2.64)).toBeLessThan(25);
    expect(brighter(1)).toBe("about the Sun's");
    expect(brighter(22.4)).toBe("22 times the Sun's");
    expect(brighter(4.2)).toBe("4.2 times the Sun's");
    expect(brighter(0.1)).toBe("a 10th of the Sun's");
    expect(kindOf("G2V")).toBe(
      "A yellow star, much like the Sun, in the steady middle of its life, as the Sun is.",
    );
    expect(kindOf("M2Ib")).toContain("supergiant");
    expect(kindOf("K1.5III")).toContain("giant, swollen with age");
    expect(kindOf("")).toBeNull();
    // A hot star is blue and a cool one red.
    expect(temperature(0.65)).toBeGreaterThan(5500);
    expect(temperature(0.65)).toBeLessThan(6000);
    expect(glow(25000)[2]).toBe(1);
    expect(glow(3000)[0]).toBe(1);
    expect(glow(3000)[2]).toBeLessThan(0.6);
  });

  test("the Moon's month is said in its eight parts", () => {
    expect(
      [0, 45, 90, 135, 180, 225, 270, 315, 356].map((degrees) => phase(degrees * RAD).name),
    ).toEqual([
      "New Moon",
      "Waxing crescent",
      "First quarter",
      "Waxing gibbous",
      "Full Moon",
      "Waning gibbous",
      "Last quarter",
      "Waning crescent",
      "New Moon",
    ]);
    expect(phase(Math.PI).age).toBeCloseTo(14.77, 1);
  });

  test("a shower of meteors is spoken of in the week it is at its best", () => {
    // The Geminids, when the Sun is 262 degrees along its path: about 14 December.
    expect(shower(262)?.shower.name).toBe("Geminids");
    expect(shower(258.5)?.days).toBeCloseTo(3.75, 1);
    expect(shower(180)).toBeNull();
    // The Quadrantids are at the turn of the year, across where the count of degrees begins again.
    expect(shower(283)?.shower.name).toBe("Quadrantids");
    expect(within(0.2)).toBe("tonight");
    expect(within(1)).toBe("tomorrow night");
    expect(within(-1)).toBe("last night");
    expect(within(3.75)).toBe("in 4 nights");
    expect(within(-2.2)).toBe("2 nights ago");
    for (const { peak, ra, dec, rate } of SHOWERS) {
      expect(peak).toBeGreaterThanOrEqual(0);
      expect(peak).toBeLessThan(360);
      expect(ra).toBeLessThan(360);
      expect(Math.abs(dec)).toBeLessThanOrEqual(90);
      expect(rate).toBeGreaterThan(0);
    }
  });

  test("whatever is worth turning the telescope to is somewhere in the sky, and has something said of it", () => {
    for (const piece of PIECES) {
      expect(piece.ra).toBeGreaterThanOrEqual(0);
      expect(piece.ra).toBeLessThan(360);
      expect(Math.abs(piece.dec)).toBeLessThanOrEqual(90);
      expect(piece.field).toBeGreaterThan(0);
      expect(piece.story.length).toBeGreaterThan(20);
    }
    expect(new Set(PIECES.map((piece) => piece.name)).size).toBe(PIECES.length);
    for (const name of [...PLANETS, "moon"] as const) {
      expect(WANDERERS[name].story.length).toBeGreaterThan(20);
    }
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual([
      "1st",
      "2nd",
      "3rd",
      "4th",
      "11th",
      "12th",
      "13th",
      "21st",
      "22nd",
      "23rd",
      "101st",
      "111th",
    ]);
  });
});
