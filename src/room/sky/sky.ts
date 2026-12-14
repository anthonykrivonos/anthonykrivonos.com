/**
 * The telescope's sky: what is seen with an eye to the telescope in the room.
 *
 * It is the sky as it is, over a place, at an hour: tonight's, over the chief
 * town of the visitor's time zone, unless they ask for another. The stars
 * are from a catalogue, and the Sun, the Moon and the planets are worked out
 * (`astro.ts`); how all of it is drawn is in `view.ts`, and what is laid
 * over it, to say what things are, in `hud.ts`. This is what holds them
 * together: where the telescope is turned and how far it magnifies, what
 * hour it is in the sky, what has been chosen, and what is worth choosing.
 *
 * It is sent for when someone goes to the telescope, and by nobody else.
 */
import { usedSceneControl } from "../analytics.ts";
import {
  AU,
  Heavens,
  PLANETS,
  RAD,
  TURN,
  aloft,
  apply,
  bearing,
  between,
  centuries,
  cross,
  days,
  direction,
  dot,
  glow,
  height,
  length,
  lifted,
  monthAngle,
  multiply,
  obliquity,
  overhead,
  precession,
  seenFrom,
  sidereal,
  temperature,
  transpose,
  unit,
  type Body,
  type Mat3,
  type Place,
  type Planet,
  type Vec3,
} from "./astro.ts";
import {
  SKY,
  keep,
  picture,
  readFaint,
  type Described,
  type Kept,
  type Named,
  type Town,
} from "./catalog.ts";
import type { Sky, SkyHost } from "./host.ts";
import { Hud, type Card, type Drawn, type Name } from "./hud.ts";
import {
  PIECES,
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
  type Piece,
} from "./tonight.ts";
import { KINDS, View, laid, raised, type Disc, type Frame } from "./view.ts";

/** How wide the view is at its widest, at its narrowest, and when the shutter opens. */
const WIDEST = 72 * RAD;
const NARROWEST = 0.4 * RAD;
const FIRST = 48 * RAD;
/** How low the telescope can be turned, and how high. */
const LOWEST = -5 * RAD;
const HIGHEST = 89.5 * RAD;
/** How many seconds of the night go by in one, when it is let go by. */
const LAPSE = 720;
const DAY = 86400000;
const HOUR = 3600000;
/** Where what the visitor chose is kept from one visit to the next. */
const KEPT = "room.sky";

/**
 * Which way each planet's north pole points, as its place on the equator of 2000, in degrees: which
 * is how its belts and its rings lie.
 */
const POLES: Record<Planet | "sun", [number, number]> = {
  sun: [286.13, 63.87],
  mercury: [281.01, 61.41],
  venus: [272.76, 67.16],
  mars: [317.68, 52.89],
  jupiter: [268.06, 64.5],
  saturn: [40.59, 83.54],
  uranus: [257.31, -15.18],
  neptune: [299.36, 43.46],
};

/** Something in the sky that can be chosen. */
type Thing =
  | { kind: "star"; index: number }
  | { kind: "wanderer"; name: Planet | "moon" }
  | { kind: "piece"; piece: Piece }
  | { kind: "point"; at: Vec3; name: string; line: string };
interface Sight {
  name: string;
  line: string;
  thing: Thing;
  field: number;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const css = ([r, g, b]: Vec3) =>
  `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;

export async function createSky(host: SkyHost): Promise<Sky> {
  if (!SKY) {
    throw new Error("This site has no sky for its telescope");
  }
  return new Observatory(host, SKY, await keep(SKY));
}

class Observatory implements Sky {
  private readonly view: View;
  private readonly hud: Hud;
  private readonly heavens: Heavens;
  private readonly called = new Map<number, Named>();
  /**
   * The stars that have names of their own, brightest first; and where each star is on the equator
   * of 2000.
   */
  private readonly namedStars: number[] = [];
  private readonly starAt: Float32Array;

  /** Where the sky is seen from. */
  private town!: Town;
  private place!: Place;
  /**
   * The hour in the sky: what it was at a moment of the page's clock, and how fast it goes from
   * there. A rate of 1 that began at the real hour is the real hour.
   */
  private clock = { base: Date.now(), since: performance.now(), rate: 1, live: true };
  private night = { from: 0, to: 0, sets: NaN, rises: NaN, drawn: "" };
  /**
   * Where the telescope is turned, how it is still turning of itself, and where it is being turned
   * to.
   */
  private aim = { bearing: Math.PI, height: 35 * RAD };
  private spin = { bearing: 0, height: 0 };
  private slew: {
    from: Vec3;
    thing: Thing;
    began: number;
    lasts: number;
    wide: number;
    fieldFrom: number;
    fieldTo: number;
  } | null = null;
  private field = FIRST;
  private fieldTo = FIRST;
  /**
   * The shutter: how open it is, which way it is going, and who is waiting for it to shut. And how
   * used to the dark the eye is.
   */
  private iris = 0;
  private opening = 0;
  private shut: (() => void) | null = null;
  private adapted = 0;
  private drawn: Record<Drawn, boolean> = {
    figures: true,
    names: true,
    grid: false,
    hops: false,
    red: false,
  };
  private readonly shownLines = { figures: 0, groups: 0, hops: 0, grid: 0 };
  private chosen: Thing | null = null;
  private sights: Sight[] = [];
  private tour: { at: number; next: number } | null = null;
  /** Where the round field is in the window, in CSS pixels. */
  private round = { x: 0, y: 0, r: 1, width: 0, height: 0, dpr: 1, tall: false };
  private last = 0;
  private readonly said = { sights: -Infinity, words: -Infinity, counted: 0 };
  /** What the last frame was drawn from: the turnings, and the wanderers as they stood. */
  private readonly now = {
    d: 0,
    toHorizon: [1, 0, 0, 0, 1, 0, 0, 0, 1] as Mat3,
    toView: [1, 0, 0, 0, 1, 0, 0, 0, 1] as Mat3,
    limit: 6,
    bodies: new Map<Planet | "moon" | "sun", { body: Body; local: Vec3 }>(),
  };
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private hold: { x: number; y: number; moved: number; at: number } | null = null;
  private pinched = 0;
  private pressed = { at: -Infinity, x: 0, y: 0 };
  private pulled = { by: 0, at: 0 };
  private readonly wants = { faint: false, face: false };
  private touched = false;

  constructor(
    private readonly host: SkyHost,
    private readonly described: Described,
    private readonly kept: Kept,
  ) {
    const { stars, names, figures, places } = kept;
    this.view = new View(host.gl, stars, figures, kept.milkyway);
    this.heavens = new Heavens(kept.orbits);
    for (const named of names) {
      this.called.set(named[0], named);
    }
    this.namedStars = names
      .filter((named) => named[1])
      .map((named) => named[0])
      .sort((a, b) => stars.magnitude[a]! - stars.magnitude[b]!);
    this.starAt = new Float32Array(stars.count * 3);
    for (let i = 0; i < stars.count; i++) {
      this.starAt.set(direction(stars.ra[i]!, stars.dec[i]!), i * 3);
    }

    let saved: { zone?: string; drawn?: Partial<Record<Drawn, boolean>> } = {};
    try {
      saved = (JSON.parse(localStorage.getItem(KEPT) ?? "{}") as typeof saved | null) ?? {};
    } catch {
      /* Then nothing was kept. */
    }
    Object.assign(this.drawn, saved.drawn);
    this.hud = new Hud(described, places.zones, {
      leave: () => host.leave(),
      sight: (index) => {
        usedSceneControl("telescope_sight");
        this.tour = null;
        this.turnTo(this.sights[index]);
      },
      tour: () => this.showRound(),
      draw: (what, on) => {
        usedSceneControl("telescope_overlay");
        this.drawn[what] = on;
        this.hud.drawn(what, on);
        this.keepChoices();
      },
      now: () => {
        usedSceneControl("telescope_time");
        if (this.clock.live && this.sunHeight(Date.now()) > -6 * RAD) {
          this.tonight();
        } else {
          this.atPresent();
        }
      },
      lapse: () => {
        usedSceneControl("telescope_time");
        this.letGoBy();
      },
      day: (by) => {
        usedSceneControl("telescope_time");
        this.hourIs(this.hour() + by * DAY);
      },
      date: (value) => {
        usedSceneControl("telescope_time");
        this.dateIs(value);
      },
      hour: (share) => {
        usedSceneControl("telescope_time");
        this.hourIs(this.night.from + share * (this.night.to - this.night.from));
      },
      place: (zone) => {
        usedSceneControl("telescope_place");
        this.seenFrom(zone);
        this.keepChoices();
      },
      drop: () => this.choose(null),
      closer: () => {
        if (this.chosen) {
          this.turnTo({
            name: "",
            line: "",
            thing: this.chosen,
            field: this.closeFor(this.chosen),
          });
        }
      },
    });
    for (const what of Object.keys(this.drawn) as Drawn[]) {
      this.hud.drawn(what, this.drawn[what]);
    }
    // The sky is put over the town the visitor chose before, or over the chief town of their time
    // zone.
    let zone = saved.zone;
    try {
      zone ??= Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      /* Then it is the site's own. */
    }
    this.seenFrom(zone ?? described.home);
    this.listen();
  }

  // ------------------------------------------------------------------ the place and the hour

  private seenFrom(zone: string) {
    const { zones, aliases } = this.kept.places;
    const find = (name: string) => zones.find((town) => town[0] === name);
    this.town = find(zone) ?? find(aliases[zone] ?? "") ?? find(this.described.home) ?? zones[0]!;
    this.place = { latitude: this.town[3] * RAD, longitude: this.town[4] * RAD };
    this.hud.chosen(this.town[0]);
    this.night.to = 0;
    this.said.sights = this.said.words = -Infinity;
  }
  private keepChoices() {
    try {
      localStorage.setItem(KEPT, JSON.stringify({ zone: this.town[0], drawn: this.drawn }));
    } catch {
      /* Then they are kept until the page is left. */
    }
  }

  /** The hour in the sky, at a moment of the page's clock. */
  private hour(now = performance.now()) {
    return this.clock.base + (now - this.clock.since) * this.clock.rate;
  }
  private hourIs(hour: number, rate = 0) {
    this.clock = { base: hour, since: performance.now(), rate, live: false };
    this.said.sights = this.said.words = -Infinity;
  }
  private atPresent() {
    this.clock = { base: Date.now(), since: performance.now(), rate: 1, live: true };
    this.said.sights = this.said.words = -Infinity;
  }
  private letGoBy() {
    if (this.clock.rate > 1) {
      this.hourIs(this.hour());
    } else {
      this.hourIs(this.hour(), LAPSE);
    }
  }
  /** The same hour of another day, by the calendar of the place. */
  private dateIs(value: string) {
    const wanted = Date.parse(`${value}T00:00:00Z`);
    const have = Date.parse(`${this.calendar(this.hour())}T00:00:00Z`);
    if (Number.isFinite(wanted) && Number.isFinite(have)) {
      this.hourIs(this.hour() + Math.round((wanted - have) / DAY) * DAY);
    }
  }
  /** The date at the place, at an hour: as a calendar writes it. */
  private calendar(hour: number) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: this.town[0],
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      })
        .formatToParts(hour)
        .map((part) => [part.type, part.value]),
    );
    return `${parts.year}-${parts.month}-${parts.day}`;
  }
  private written(hour: number, how: Intl.DateTimeFormatOptions) {
    try {
      return new Intl.DateTimeFormat("en-GB", { timeZone: this.town[0], ...how }).format(hour);
    } catch {
      return new Date(hour).toISOString();
    }
  }
  private oclock(hour: number) {
    return this.written(hour, { hour: "numeric", minute: "2-digit", hour12: true }).replace(
      /\s/g,
      " ",
    );
  }

  /** How high the Sun is at the place, at an hour. */
  private sunHeight(hour: number) {
    const d = days(hour);
    return height(apply(overhead(this.place, d), this.heavens.sun(d).at));
  }
  /**
   * Finds the night an hour belongs to: from the sunset before the middle of it to the sunrise
   * after, with a little of the day at each end; or the whole day round, where the Sun does not
   * set, or does not rise.
   */
  private nightOf(hour: number) {
    // The middle of the night is when the Sun is under the place: the nearest such moment, or the
    // next if it is day now.
    const d = days(hour);
    const sun = this.heavens.sun(d).at;
    const turned = sidereal(d) + this.place.longitude;
    const past = ((((turned - Math.atan2(sun[1], sun[0]) - Math.PI) % TURN) + TURN) % TURN) / TURN;
    const up = this.sunHeight(hour) > -0.833 * RAD;
    const middle = hour + (up ? 1 - past : past > 0.5 ? 1 - past : -past) * DAY;
    const crossing = (way: 1 | -1) => {
      let before = this.sunHeight(middle);
      if (before > -0.833 * RAD) {
        return NaN;
      }
      for (let step = 1; step <= 144; step++) {
        const at = middle + way * step * 300000;
        const after = this.sunHeight(at);
        if (after > -0.833 * RAD) {
          return at - way * 300000 * ((after + 0.833 * RAD) / (after - before));
        }
        before = after;
      }
      return NaN;
    };
    const sets = crossing(-1);
    const rises = crossing(1);
    const from = Number.isNaN(sets) ? middle - 12 * HOUR : sets - HOUR;
    const to = Number.isNaN(rises) ? middle + 12 * HOUR : rises + HOUR;
    // The hours as a strip of colour: day, dusk, and the dark.
    const stops: string[] = [];
    for (let i = 0; i <= 24; i++) {
      const high = this.sunHeight(from + ((to - from) * i) / 24) / RAD;
      const colour =
        high > 0
          ? "#7fb0e6"
          : high > -6
            ? `color-mix(in srgb, #d98a55 ${Math.round((1 + high / 6) * 100)}%, #2c477e)`
            : high > -12
              ? "#1a2c55"
              : high > -18
                ? "#0d1730"
                : "#060a14";
      stops.push(`${colour} ${((i / 24) * 100).toFixed(1)}%`);
    }
    this.night = { from, to, sets, rises, drawn: `linear-gradient(90deg, ${stops.join(", ")})` };
  }

  /**
   * The hour the sky is first shown at: now, if it is dark; and if it is not, the coming night,
   * once it is. An hour can be asked for instead, written as `2026-12-10T03:00:00Z` under
   * `room.sky.at` where the page keeps things: which is how the sky is checked against what is
   * known of it.
   */
  private firstHour() {
    let asked = NaN;
    try {
      asked = Date.parse(localStorage.getItem(`${KEPT}.at`) ?? "");
    } catch {
      /* Then none was. */
    }
    if (Number.isFinite(asked)) {
      this.hourIs(asked);
      return;
    }
    if (this.sunHeight(Date.now()) < -6 * RAD) {
      this.atPresent();
    } else {
      this.tonight();
    }
  }
  /**
   * Goes to the coming night, at the hour it is first properly dark: or stays with the present,
   * where no night is coming.
   */
  private tonight() {
    this.nightOf(Date.now());
    let dark = this.night.from;
    for (let step = 0; step < 60 && this.sunHeight(dark) > -12 * RAD; step++) {
      dark += 300000;
    }
    if (Number.isNaN(this.night.sets) || dark >= this.night.to) {
      this.atPresent();
    } else {
      this.hourIs(dark);
    }
  }

  // ------------------------------------------------------------------ where things are

  /**
   * Which way a thing lies in the sky of the place, as the air shows it. Null if it cannot be said.
   */
  private whereIs(thing: Thing): Vec3 | null {
    let local: Vec3;
    if (thing.kind === "wanderer") {
      const body = this.now.bodies.get(thing.name);
      if (!body) {
        return null;
      }
      local = body.local;
    } else {
      const at: Vec3 =
        thing.kind === "star"
          ? [
              this.starAt[thing.index * 3]!,
              this.starAt[thing.index * 3 + 1]!,
              this.starAt[thing.index * 3 + 2]!,
            ]
          : thing.kind === "piece"
            ? direction(thing.piece.ra * RAD, thing.piece.dec * RAD)
            : thing.at;
      local = apply(this.now.toHorizon, at);
    }
    const high = height(local);
    return aloft(bearing(local), high + (high > -1.5 * RAD ? lifted(high) : 0));
  }
  /**
   * Where a direction in the sky of the place falls in the window, in CSS pixels; and how far from
   * the middle of the field, in its radii.
   */
  private onWindow(local: Vec3): { x: number; y: number; out: number } | null {
    const flat = laid(apply(this.now.toView, local), this.field);
    return (
      flat && {
        x: this.round.x + flat[0] * this.round.r,
        y: this.round.y - flat[1] * this.round.r,
        out: Math.hypot(flat[0], flat[1]),
      }
    );
  }
  /** The direction in the sky of the place that a point of the window shows. */
  private behind(x: number, y: number): Vec3 {
    return apply(
      transpose(this.now.toView),
      raised((x - this.round.x) / this.round.r, -(y - this.round.y) / this.round.r, this.field),
    );
  }
  private get forward(): Vec3 {
    return aloft(this.aim.bearing, this.aim.height);
  }
  /**
   * The turning from the sky of the place to the telescope's view: its right, its up, and behind
   * it.
   */
  private turning(): Mat3 {
    const f = this.forward;
    const r = unit(cross(f, [0, 1, 0]));
    const u = cross(r, f);
    return [r[0], r[1], r[2], u[0], u[1], u[2], -f[0], -f[1], -f[2]];
  }
  /** A direction as it is seen at a thing's place in the field: across, up, and towards the eye. */
  private asSeen(n: Vec3, at: Vec3): Vec3 {
    const along = dot(n, at);
    const flat: Vec3 = [n[0] - at[0] * along, n[1] - at[1] * along, n[2] - at[2] * along];
    const size = length(flat);
    if (size < 1e-6) {
      return [0, 0, along > 0 ? -1 : 1];
    }
    const here = laid(apply(this.now.toView, at), this.field);
    const k = 1e-3 / size;
    const there = laid(
      apply(this.now.toView, unit([at[0] + flat[0] * k, at[1] + flat[1] * k, at[2] + flat[2] * k])),
      this.field,
    );
    if (!here || !there) {
      return [0, 0, -along];
    }
    const dx = there[0] - here[0];
    const dy = there[1] - here[1];
    const long = Math.hypot(dx, dy) || 1;
    return [(dx / long) * size, (dy / long) * size, -along];
  }

  // ------------------------------------------------------------------ choosing, and turning to
  // what is chosen

  private nameOf(thing: Thing): string {
    if (thing.kind === "wanderer") {
      return WANDERERS[thing.name].name;
    }
    if (thing.kind === "piece") {
      return thing.piece.name;
    }
    if (thing.kind === "point") {
      return thing.name;
    }
    const named = this.called.get(thing.index);
    return named?.[1] || named?.[2] || (named?.[4] ? `HIP ${named[4]}` : "A star");
  }
  /** How wide a view shows a thing well. */
  private closeFor(thing: Thing): number {
    if (thing.kind === "piece") {
      return thing.piece.field * RAD;
    }
    if (thing.kind === "wanderer") {
      return thing.name === "moon"
        ? 1.6 * RAD
        : (this.now.bodies.get(thing.name)?.body.radius ?? 1e-4) * 40;
    }
    return thing.kind === "point" ? 50 * RAD : 6 * RAD;
  }
  private choose(thing: Thing | null) {
    this.chosen = thing;
    this.hud.card(thing ? this.cardFor(thing) : null);
    if (thing?.kind === "wanderer" && thing.name === "moon") {
      this.wantFace();
    }
  }
  /**
   * Turns the telescope to a sight: along the shortest way there, drawing back first if it is a
   * long way, and in again on arriving.
   */
  private turnTo(sight: Sight | undefined) {
    const to = sight && this.whereIs(sight.thing);
    if (!sight || !to) {
      return;
    }
    const from = this.forward;
    const angle = between(from, to);
    const fieldTo = clamp(sight.field, NARROWEST, WIDEST);
    this.spin = { bearing: 0, height: 0 };
    this.slew = {
      from,
      thing: sight.thing,
      began: performance.now(),
      lasts: clamp(0.7 + angle * 0.85, 0.8, 2.8),
      wide:
        angle > this.field * 0.8
          ? Math.min(WIDEST, Math.max(this.field, fieldTo, angle * 1.15))
          : 0,
      fieldFrom: this.field,
      fieldTo,
    };
    this.choose(sight.thing);
  }
  private showRound() {
    if (this.tour) {
      this.tour = null;
      this.hud.touring(false);
      return;
    }
    if (!this.sights.length) {
      return;
    }
    this.tour = { at: 0, next: performance.now() + 7500 };
    usedSceneControl("telescope_tour");
    this.hud.touring(true);
    this.turnTo(this.sights[0]);
  }

  /**
   * Where the bright stars are thickest, of the parts of the sky that are well up: which is where
   * to look first.
   */
  private richest(): { bearing: number; height: number } {
    const { stars } = this.kept;
    const up: { at: Vec3; light: number }[] = [];
    for (let i = 0; i < 400; i++) {
      const at = this.whereIs({ kind: "star", index: i });
      if (at && at[1] > 0.1) {
        up.push({ at, light: 10 ** (-0.4 * stars.magnitude[i]!) });
      }
    }
    for (const name of PLANETS) {
      const at = this.whereIs({ kind: "wanderer", name });
      const body = this.now.bodies.get(name)!.body;
      if (at && at[1] > 0.1 && body.magnitude < 2) {
        up.push({ at, light: 10 ** (-0.4 * Math.max(-1.5, body.magnitude)) });
      }
    }
    let best = { bearing: this.place.latitude > 0 ? Math.PI : 0, height: 32 * RAD };
    let most = 0;
    for (const { at } of up.slice(0, 60)) {
      const high = height(at);
      if (high < 16 * RAD || high > 66 * RAD) {
        continue;
      }
      let light = 0;
      for (const other of up) {
        light += other.light * Math.max(0, 1 - between(at, other.at) / (26 * RAD));
      }
      if (light > most) {
        most = light;
        best = { bearing: bearing(at), height: high };
      }
    }
    return best;
  }

  /** What is at a point of the window, if anything that can be chosen is near enough to it. */
  private pick(x: number, y: number): Thing | null {
    const { round, now } = this;
    if (Math.hypot(x - round.x, y - round.y) > round.r) {
      return null;
    }
    const local = this.behind(x, y);
    const reach =
      (14 / round.r) *
      2 *
      Math.tan(this.field / 4) *
      (1 +
        (((x - round.x) ** 2 + (y - round.y) ** 2) / round.r ** 2) * Math.tan(this.field / 4) ** 2);
    let best: Thing | null = null;
    let nearest = reach;
    for (const [name, { body, local: at }] of now.bodies) {
      if (name === "sun" || at[1] < 0 || body.magnitude > now.limit + 1) {
        continue;
      }
      const off = between(local, this.whereIs({ kind: "wanderer", name })!) - body.radius;
      if (off < nearest) {
        nearest = Math.max(0, off) * 0.5;
        best = { kind: "wanderer", name };
      }
    }
    if (best) {
      return best;
    }
    // Among the stars near enough, the brightest: it is what was meant.
    const { stars } = this.kept;
    const sky = apply(transpose(now.toHorizon), local);
    const close = Math.cos(reach * 1.3);
    let brightest = Infinity;
    for (let i = 0; i < stars.count && stars.magnitude[i]! <= now.limit + 0.6; i++) {
      if (
        this.starAt[i * 3]! * sky[0] +
          this.starAt[i * 3 + 1]! * sky[1] +
          this.starAt[i * 3 + 2]! * sky[2] <
        close
      ) {
        continue;
      }
      const at = this.whereIs({ kind: "star", index: i });
      if (!at || at[1] < 0 || between(local, at) > reach) {
        continue;
      }
      if (stars.magnitude[i]! < brightest) {
        brightest = stars.magnitude[i]!;
        best = { kind: "star", index: i };
      }
    }
    if (best) {
      return best;
    }
    for (const piece of PIECES) {
      const thing: Thing = { kind: "piece", piece };
      const at = this.whereIs(thing);
      if (
        at &&
        at[1] > 0 &&
        between(local, at) <
          Math.max(reach * 1.5, Math.min(piece.field * RAD * 0.2, this.field * 0.06))
      ) {
        return thing;
      }
    }
    return null;
  }

  // ------------------------------------------------------------------ what there is to say

  /**
   * When a thing next sets, if it is up, or next rises, if it is not: by watching it through the
   * day to come.
   */
  private comings(thing: Thing): string {
    const hour = this.hour();
    const heightAt = (at: number) => {
      const d = days(at);
      const up = overhead(this.place, d);
      if (thing.kind === "wanderer") {
        return height(apply(up, seenFrom(this.heavens.body(thing.name, d), this.place, d)));
      }
      const sky: Vec3 =
        thing.kind === "star"
          ? [
              this.starAt[thing.index * 3]!,
              this.starAt[thing.index * 3 + 1]!,
              this.starAt[thing.index * 3 + 2]!,
            ]
          : thing.kind === "piece"
            ? direction(thing.piece.ra * RAD, thing.piece.dec * RAD)
            : thing.at;
      return height(apply(multiply(up, precession(centuries(d))), sky));
    };
    const line = -0.57 * RAD;
    const up = heightAt(hour) > line;
    let before = heightAt(hour);
    for (let step = 1; step <= 144; step++) {
      const at = hour + step * 600000;
      const after = heightAt(at);
      if (after > line !== up) {
        return `${up ? "Sets" : "Rises"} at ${this.oclock(at - 600000 * ((after - line) / (after - before)))}`;
      }
      before = after;
    }
    return up ? "Does not set from here" : "Does not rise from here";
  }

  private cardFor(thing: Thing): Card {
    const year = new Date(this.hour()).getUTCFullYear();
    const facts: [string, string][] = [];
    const seen = this.whereIs(thing);
    const high = seen ? height(seen) : 0;
    const whereabouts =
      seen && high > 0
        ? `${Math.round(high / RAD)}° up, in the ${wind(bearing(seen))}`
        : "Below the horizon";
    if (thing.kind === "star") {
      const { stars, figures } = this.kept;
      const i = thing.index;
      const named = this.called.get(i);
      const magnitude = stars.magnitude[i]!;
      const parsecs = stars.parsecs[i]!;
      const group = figures.constellations[stars.constellation[i]!];
      facts.push([
        "Brightness",
        `Magnitude ${magnitude.toFixed(2)}${i === 0 ? ": the brightest star in the night sky" : i < 25 ? `: the ${ordinal(i + 1)} brightest star` : magnitude > 6 ? ": at the edge of what an eye can see" : ""}`,
      ]);
      if (parsecs) {
        const years = lightYears(parsecs);
        facts.push(
          ["Distance", far(years)],
          ["Its light left", lightLeft(years, year)],
          ["Gives out", `${brighter(suns(magnitude, parsecs))} light`],
        );
      }
      const colour = stars.colour[i]!;
      if (!Number.isNaN(colour)) {
        facts.push([
          "Surface",
          `About ${(Math.round(temperature(colour) / 100) * 100).toLocaleString("en-US")} K`,
        ]);
      }
      facts.push(["Now", whereabouts], ["Tonight", this.comings(thing)]);
      const story =
        STORIES[named?.[1] ?? ""] ??
        [kindOf(named?.[3] ?? ""), named?.[5] ? "Its light varies." : ""].filter(Boolean).join(" ");
      return {
        title: this.nameOf(thing),
        under: [
          named?.[1] ? named[2] : "",
          group ? `in ${group.name}${group.english ? `, the ${group.english}` : ""}` : "",
        ]
          .filter(Boolean)
          .join(" · "),
        facts,
        story: story || "One of the stars an eye can see on a dark night.",
        tint: css(glow(temperature(Number.isNaN(colour) ? 0.6 : colour))),
        closer: this.field > 9 * RAD,
      };
    }
    if (thing.kind === "wanderer") {
      const body = this.now.bodies.get(thing.name)!.body;
      const { name, story } = WANDERERS[thing.name];
      facts.push(["Brightness", `Magnitude ${body.magnitude.toFixed(1)}`]);
      if (thing.name === "moon") {
        const sun = this.now.bodies.get("sun")!.body;
        const month = phase(monthAngle(sun.at, body.at, centuries(this.now.d)));
        facts.push(
          ["Phase", `${month.name}, ${Math.round(body.lit * 100)}% lit`],
          ["Age", `${month.age.toFixed(1)} days since new`],
          [
            "Distance",
            `${Math.round(body.far).toLocaleString("en-US")} km: its light is ${(body.far / 299792.458).toFixed(2)} seconds old`,
          ],
        );
      } else {
        const minutes = body.far / 299792.458 / 60;
        facts.push([
          "Distance",
          `${Math.round(body.far / 1e6).toLocaleString("en-US")} million km: its light is ${minutes < 90 ? `${Math.round(minutes)} minutes` : `${(minutes / 60).toFixed(1)} hours`} old`,
        ]);
        facts.push([
          "Size",
          `${(((body.radius * 2) / RAD) * 3600).toFixed(1)} seconds of arc across${body.lit < 0.97 ? `, ${Math.round(body.lit * 100)}% lit` : ""}`,
        ]);
      }
      facts.push(["Now", whereabouts], ["Tonight", this.comings(thing)]);
      return {
        title: name,
        under:
          thing.name === "moon"
            ? "The Earth's moon"
            : `A planet, ${(body.fromSun / AU).toFixed(2)} times as far from the Sun as the Earth is`,
        facts,
        story,
        tint: "#ffd9a3",
        closer: true,
      };
    }
    if (thing.kind === "piece") {
      const { piece } = thing;
      if (piece.magnitude < 50) {
        facts.push([
          "Brightness",
          piece.magnitude <= 6
            ? `Magnitude ${piece.magnitude.toFixed(1)}: an eye can see it on a dark night`
            : `Magnitude ${piece.magnitude.toFixed(1)}: it takes a telescope`,
        ]);
      }
      facts.push(
        ["Distance", far(piece.years)],
        ["Its light left", lightLeft(piece.years, year)],
        ["Now", whereabouts],
        ["Tonight", this.comings(thing)],
      );
      return {
        title: piece.name,
        under: piece.kind,
        facts,
        story: piece.story,
        tint: "#9fc4d8",
        closer: this.field > piece.field * RAD * 1.3,
      };
    }
    return {
      title: thing.name,
      under: "",
      facts: [
        ["Now", whereabouts],
        ["Tonight", this.comings(thing)],
      ],
      story: thing.line,
      tint: "#9fc4d8",
      closer: false,
    };
  }

  /** What is worth turning the telescope to, at this hour, from here. */
  private worthSeeing(): Sight[] {
    const sights: Sight[] = [];
    const { bodies, limit } = this.now;
    const T = centuries(this.now.d);
    const placed = (thing: Thing) => {
      const at = this.whereIs(thing);
      return at && { high: height(at) / RAD, way: wind(bearing(at)) };
    };
    const sun = bodies.get("sun")!.body;
    const moon = bodies.get("moon")!;
    const moonAt = placed({ kind: "wanderer", name: "moon" });
    if (moonAt && moonAt.high > 3) {
      sights.push({
        name: "The Moon",
        line: `${phase(monthAngle(sun.at, moon.body.at, T)).name}, ${Math.round(moon.body.lit * 100)}% lit, in the ${moonAt.way}`,
        thing: { kind: "wanderer", name: "moon" },
        field: 2.2 * RAD,
      });
    }
    const planets = PLANETS.map((name) => ({
      name,
      body: bodies.get(name)!.body,
      at: placed({ kind: "wanderer", name }),
    }))
      .filter(({ body, at }) => at && at.high > 6 && body.magnitude < Math.min(2.4, limit + 0.5))
      .sort((a, b) => a.body.magnitude - b.body.magnitude);
    for (const { name, body, at } of planets) {
      sights.push({
        name: WANDERERS[name].name,
        line: `${body.magnitude < -1.5 ? "Brighter than any star" : body.magnitude < 0.5 ? "As bright as the brightest stars" : "A steady point of light"}: ${Math.round(at!.high)}° up in the ${at!.way}`,
        thing: { kind: "wanderer", name },
        field: 14 * RAD,
      });
    }
    // A shower of meteors, if one is near its best. The Sun's place is counted from where it was in
    // 2000, as the tables count it.
    const sunAlong =
      (Math.atan2(
        sun.at[1] * Math.cos(obliquity(T)) + sun.at[2] * Math.sin(obliquity(T)),
        sun.at[0],
      ) /
        RAD +
        360 -
        1.397 * T) %
      360;
    const falling = shower(sunAlong);
    if (falling) {
      const from: Thing = {
        kind: "point",
        at: direction(falling.shower.ra * RAD, falling.shower.dec * RAD),
        name: falling.shower.name,
        line: `Meteors that all seem to come from this part of the sky: dust left by ${falling.shower.from}, which the Earth runs into at this time every year. They are at their best ${within(falling.days)}, with up to ${falling.shower.rate} an hour under a dark sky.`,
      };
      const at = placed(from);
      if (at && at.high > 0 && limit > 3) {
        sights.push({
          name: `The ${falling.shower.name}`,
          line: `Meteors, at their best ${within(falling.days)}: they come from the ${at.way}`,
          thing: from,
          field: 60 * RAD,
        });
      }
    }
    if (limit > 1.5) {
      for (let i = 0; i < 40; i++) {
        const at = placed({ kind: "star", index: i });
        if (at && at.high > 8) {
          sights.push({
            name: this.nameOf({ kind: "star", index: i }),
            line: `The brightest star up now, ${Math.round(at.high)}° up in the ${at.way}`,
            thing: { kind: "star", index: i },
            field: 30 * RAD,
          });
          break;
        }
      }
    }
    // The star the sky turns round, where there is one to see.
    const pole = this.namedStars.find(
      (index) => this.called.get(index)?.[1] === (this.place.latitude > 0 ? "Polaris" : "Acrux"),
    );
    if (
      pole !== undefined &&
      limit > 2.5 &&
      Math.abs(this.place.latitude) > 12 * RAD &&
      !sights.some((sight) => sight.thing.kind === "star" && sight.thing.index === pole)
    ) {
      sights.push({
        name: this.place.latitude > 0 ? "Polaris" : "The Southern Cross",
        line:
          this.place.latitude > 0
            ? "The Pole Star: the sky turns round it"
            : "It points the way to the sky's southern pole",
        thing: { kind: "star", index: pole },
        field: 40 * RAD,
      });
    }
    const pieces = PIECES.map((piece) => ({ piece, at: placed({ kind: "piece", piece }) }))
      .filter(({ piece, at }) => at && at.high > 22 && piece.magnitude < Math.min(6.2, limit))
      .sort((a, b) => a.piece.magnitude - b.piece.magnitude);
    for (const { piece, at } of pieces.slice(0, 7 - Math.min(5, sights.length))) {
      sights.push({
        name: piece.name,
        line: `${piece.kind}, ${far(piece.years)} off: ${Math.round(at!.high)}° up in the ${at!.way}`,
        thing: { kind: "piece", piece },
        field: piece.field * RAD,
      });
    }
    return sights.slice(0, 7);
  }

  /**
   * The words round the sky: where and when it is, how much of it there is, and what is to be made
   * of it.
   */
  private words() {
    const hour = this.hour();
    const { hud, town } = this;
    const sun = this.sunHeight(hour) / RAD;
    const today = this.calendar(Date.now());
    const shown = this.calendar(hour);
    const near = Math.abs(hour - Date.now()) < 20 * HOUR;
    hud.title(
      near
        ? "Tonight’s sky"
        : `The sky on ${this.written(hour, { day: "numeric", month: "long", year: "numeric" })}`,
    );
    hud.where(
      town[1],
      `${this.written(hour, { weekday: "short", day: "numeric", month: "short" })} · ${this.oclock(hour)}`,
    );
    hud.clock(this.clock.live, this.clock.rate > 1, shown);
    let above = 0;
    const { stars } = this.kept;
    const m = this.now.toHorizon;
    for (let i = 0; i < stars.count && stars.magnitude[i]! <= 6.5; i++) {
      if (
        m[3] * this.starAt[i * 3]! +
          m[4] * this.starAt[i * 3 + 1]! +
          m[5] * this.starAt[i * 3 + 2]! >
        0
      ) {
        above++;
      }
    }
    this.said.counted = above;
    hud.count(
      sun > -6 ? "The Sun is up" : `${above.toLocaleString("en-US")} stars above the horizon`,
    );
    const lightNow = this.sunHeight(Date.now()) > -6 * RAD;
    if (this.clock.live && sun > -6) {
      hud.note(
        `It is day in ${town[1]}. The stars are there all the same, behind the daylight.`,
        "Show tonight",
      );
    } else if (this.clock.live) {
      hud.note(
        this.touched
          ? "The sky as it is at this moment."
          : "Clouds over the house tonight. This is what is above them.",
      );
    } else if (this.clock.rate > 1) {
      hud.note("The night going by. The sky turns once in a day, round the pole.", "Back to now");
    } else if (near && lightNow && hour > Date.now() && sun <= -6) {
      hud.note(
        `It is still light in ${town[1]}. This is tonight, once it is dark.`,
        "Show it as it is now",
      );
    } else if (near) {
      hud.note(sun > -6 ? `Day, in ${town[1]}.` : "The sky at another hour.", "Back to now");
    } else {
      hud.note(
        today === shown ? "The sky at another hour." : "The sky of another night.",
        "Back to now",
      );
    }

    if (hour < this.night.from || hour > this.night.to || !this.night.to) {
      this.nightOf(hour);
    }
    const { from, to, sets, rises, drawn } = this.night;
    hud.night({
      hours: drawn,
      hand: (hour - from) / (to - from),
      at: this.oclock(hour),
      from: Number.isNaN(sets) ? "" : `Sunset ${this.oclock(sets)}`,
      to: Number.isNaN(rises) ? "" : `Sunrise ${this.oclock(rises)}`,
    });
  }

  /**
   * The names written on the sky: fewer when it is wide, more as it narrows, and none on top of
   * another.
   */
  private namesNow(): Name[] {
    const names: Name[] = [];
    const taken: [number, number, number, number][] = [];
    const { stars, figures } = this.kept;
    const write = (text: string, local: Vec3 | null, kind: Name["kind"], edge = 0.94) => {
      const at = local && this.onWindow(local);
      if (!at || at.out > edge || local[1] < (kind === "wind" ? -1 : 0.005)) {
        return;
      }
      const wide = text.length * (kind === "group" ? 8.4 : 6.4) + 14;
      const left = kind === "group" || kind === "wind" ? at.x - wide / 2 : at.x + 4;
      const box: [number, number, number, number] = [left, at.y - 8, left + wide, at.y + 8];
      if (
        taken.some(
          (other) =>
            box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1],
        )
      ) {
        return;
      }
      taken.push(box);
      names.push({ text, x: Math.round(at.x * 2) / 2, y: Math.round(at.y * 2) / 2, kind });
    };
    for (const [name, { body }] of this.now.bodies) {
      if (name !== "sun" && body.magnitude < this.now.limit + 0.5) {
        write(WANDERERS[name].name, this.whereIs({ kind: "wanderer", name }), "wanderer");
      }
    }
    if (this.chosen && this.chosen.kind !== "wanderer") {
      write(
        this.nameOf(this.chosen),
        this.whereIs(this.chosen),
        this.chosen.kind === "star" ? "star" : "piece",
      );
    }
    // The points of the compass, along the roofs.
    if (this.aim.height - this.field / 2 < 6 * RAD) {
      for (let i = 0; i < 8; i++) {
        write(
          wind((i * TURN) / 8).replace(/^./, (first) => first.toUpperCase()),
          aloft((i * TURN) / 8, 0.9 * RAD),
          "wind",
          0.97,
        );
      }
    }
    const faintest = Math.min(this.now.limit - 0.3, 1.9 + 1.7 * Math.log2(FIRST / this.field));
    for (const index of this.namedStars) {
      if (stars.magnitude[index]! > faintest || names.length > 46) {
        break;
      }
      write(this.called.get(index)![1], this.whereIs({ kind: "star", index }), "star");
    }
    if (this.field > 9 * RAD && this.now.limit > 3) {
      for (const figure of figures.constellations) {
        write(
          figure.name,
          this.whereIs({
            kind: "point",
            at: direction(figure.at[0], figure.at[1]),
            name: "",
            line: "",
          }),
          "group",
          0.86,
        );
      }
    }
    if (this.now.limit > 4.5) {
      for (const piece of PIECES) {
        if (piece.magnitude < 50 && (this.field < 34 * RAD || piece.magnitude < 4.5)) {
          write(piece.name, this.whereIs({ kind: "piece", piece }), "piece", 0.9);
        }
      }
    }
    return names;
  }

  // ------------------------------------------------------------------ the hands on it

  private listen() {
    const { field } = this.hud;
    const at = (event: PointerEvent) => ({ x: event.clientX, y: event.clientY });
    const apart = () => {
      const [a, b] = [...this.pointers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    field.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || this.iris < 0.9) {
        return;
      }
      field.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, at(event));
      this.interrupt();
      if (this.pointers.size === 1) {
        this.hold = { ...at(event), moved: 0, at: performance.now() };
        field.dataset.held = "true";
      } else {
        this.hold = null;
        this.pinched = apart();
      }
      event.preventDefault();
    });
    field.addEventListener("pointermove", (event) => {
      const was = this.pointers.get(event.pointerId);
      const now = at(event);
      if (!was) {
        // A pointer that is only passing over: is there anything under it to press?
        if (event.pointerType === "mouse" && this.iris > 0.9) {
          field.dataset.over = String(!!this.pick(now.x, now.y));
        }
        return;
      }
      this.pointers.set(event.pointerId, now);
      if (this.pointers.size >= 2) {
        // Two fingers drawn apart magnify, and drawn together draw back.
        const span = apart();
        if (this.pinched > 0 && span > 0) {
          this.magnify(Math.log(span / this.pinched), true);
        }
        this.pinched = span;
        return;
      }
      if (!this.hold) {
        return;
      }
      const dx = now.x - was.x;
      const dy = now.y - was.y;
      const turn = (2 * Math.tan(this.field / 4)) / this.round.r;
      this.hold.moved += Math.hypot(dx, dy);
      // The sky is taken hold of and moved: the telescope turns the other way.
      const by = {
        bearing: (-dx * turn) / Math.max(0.25, Math.cos(this.aim.height)),
        height: dy * turn,
      };
      this.aim.bearing = (this.aim.bearing + by.bearing + TURN) % TURN;
      this.aim.height = clamp(this.aim.height + by.height, LOWEST, HIGHEST);
      const dt = Math.max(0.004, (performance.now() - this.last) / 1000);
      this.spin = {
        bearing: this.spin.bearing * 0.6 + (by.bearing / dt) * 0.4,
        height: this.spin.height * 0.6 + (by.height / dt) * 0.4,
      };
    });
    const released = (event: PointerEvent) => {
      const held = this.hold;
      if (!this.pointers.delete(event.pointerId)) {
        return;
      }
      this.pinched = 0;
      if (this.pointers.size) {
        return;
      }
      this.hold = null;
      field.dataset.held = "false";
      if (!held || event.type === "pointercancel") {
        this.spin = { bearing: 0, height: 0 };
        return;
      }
      const now = performance.now();
      if (held.moved < 7 && now - held.at < 600) {
        // A press, not a drag: on a thing, it is chosen; twice on it, it is looked at closely.
        this.spin = { bearing: 0, height: 0 };
        const thing = this.pick(event.clientX, event.clientY);
        const twice =
          now - this.pressed.at < 380 &&
          Math.hypot(event.clientX - this.pressed.x, event.clientY - this.pressed.y) < 24;
        this.pressed = { at: now, x: event.clientX, y: event.clientY };
        if (thing && twice) {
          this.turnTo({ name: "", line: "", thing, field: this.closeFor(thing) });
        } else {
          this.choose(thing);
        }
      } else if (now - this.last > 80) {
        this.spin = { bearing: 0, height: 0 };
      }
    };
    field.addEventListener("pointerup", released);
    field.addEventListener("pointercancel", released);
    field.addEventListener("pointerleave", () => {
      field.dataset.over = "false";
    });
    // Keys: the arrows turn it, and plus and minus magnify.
    window.addEventListener("keydown", (event: KeyboardEvent) => {
      if (
        !this.opening ||
        this.iris < 0.9 ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        (event.target instanceof Element && event.target.closest("input, select, textarea"))
      ) {
        return;
      }
      const step = this.field / 7;
      const key = event.key;
      if (key === "ArrowLeft") {
        this.aim.bearing =
          (this.aim.bearing - step / Math.max(0.25, Math.cos(this.aim.height)) + TURN) % TURN;
      } else if (key === "ArrowRight") {
        this.aim.bearing =
          (this.aim.bearing + step / Math.max(0.25, Math.cos(this.aim.height))) % TURN;
      } else if (key === "ArrowUp") {
        this.aim.height = clamp(this.aim.height + step, LOWEST, HIGHEST);
      } else if (key === "ArrowDown") {
        this.aim.height = clamp(this.aim.height - step, LOWEST, HIGHEST);
      } else if (key === "+" || key === "=") {
        this.magnify(0.3);
      } else if (key === "-" || key === "_") {
        this.magnify(-0.3);
      } else {
        return;
      }
      this.interrupt();
      event.preventDefault();
    });
  }
  /** The visitor has taken hold: whatever the telescope was doing of itself, it stops. */
  private interrupt() {
    this.slew = null;
    if (this.tour) {
      this.tour = null;
      this.hud.touring(false);
    }
    if (!this.touched) {
      usedSceneControl("telescope_explore");
      this.touched = true;
      this.said.words = -Infinity;
    }
  }

  magnify(by: number, held = false) {
    if (this.iris < 0.9) {
      return;
    }
    if (!held) {
      this.interrupt();
    }
    // Asked to draw back from as far back as it goes, and asked again, it is the eye that is drawn
    // back: to the room.
    if (by < 0 && this.fieldTo >= WIDEST - 1e-6 && !held) {
      const now = performance.now();
      this.pulled = { by: now - this.pulled.at > 900 ? -by : this.pulled.by - by, at: now };
      if (this.pulled.by > 1.1) {
        this.pulled.by = 0;
        this.host.leave();
      }
      return;
    }
    this.fieldTo = clamp(this.fieldTo * Math.exp(-by), NARROWEST, WIDEST);
    if (held) {
      this.field = this.fieldTo;
    }
    if (this.fieldTo < 26 * RAD) {
      this.wantFaint();
    }
  }

  private wantFaint() {
    if (this.wants.faint) {
      return;
    }
    this.wants.faint = true;
    void fetch(this.described.files.faint)
      .then((response) =>
        response.ok ? response.arrayBuffer() : Promise.reject(new Error(response.statusText)),
      )
      .then((file) => this.view.add(readFaint(file, this.described.stars.limits[0])))
      .catch(() => {
        this.wants.faint = false;
      });
  }
  private wantFace() {
    if (this.wants.face) {
      return;
    }
    this.wants.face = true;
    void picture(this.described.files.moon).then((face) => {
      if (face) {
        this.view.moon(face);
      }
    });
  }

  // ------------------------------------------------------------------ what the room asks

  open() {
    this.hud.mount(true);
    this.resize();
    this.firstHour();
    this.opening = 1;
    this.iris = 0;
    this.adapted = 0;
    this.touched = false;
    this.field = this.fieldTo = FIRST;
    this.slew = null;
    this.chosen = null;
    this.hud.card(null);
    this.said.sights = this.said.words = -Infinity;
    this.last = performance.now();
    // It opens on the richest part of the sky that is well up: where the bright stars are thickest.
    this.frame(performance.now());
    this.aim = this.richest();
    this.host.heard("open");
  }

  close() {
    this.opening = -1;
    this.tour = null;
    this.hud.touring(false);
    this.hud.show(false);
    this.host.heard("close");
    return new Promise<void>((resolve) => {
      this.shut = resolve;
    });
  }

  resize() {
    const { width, height: tall, dpr } = this.host.view();
    const narrow = width < tall * 0.85;
    // The field is as large as leaves room for what is under it, and at the sides of it or above.
    const r = Math.max(
      60,
      narrow
        ? Math.min(width * 0.5 - 6, (tall - 330) * 0.5)
        : Math.min(width * 0.5 - 24, (tall - 172) * 0.5),
    );
    this.round = {
      x: width / 2,
      y: narrow ? 76 + r : (tall - 160) / 2 + 6,
      r,
      width,
      height: tall,
      dpr,
      tall: narrow,
    };
    this.hud.place(this.round.x, this.round.y, this.round.r, narrow);
  }

  rest() {
    this.opening = 0;
    this.iris = 0;
    this.shut?.();
    this.shut = null;
    this.hud.show(false);
    this.hud.mount(false);
  }

  /** Works out everything a frame is drawn from, for a moment of the page's clock. */
  private frame(now: number): Frame {
    const hour = this.hour(now);
    const d = days(hour);
    const T = centuries(d);
    const up = overhead(this.place, d);
    const toHorizon = multiply(up, precession(T));
    this.now.d = d;
    this.now.toHorizon = toHorizon;
    this.view.epoch(2000 + d / 365.25);
    for (const name of ["sun", "moon", ...PLANETS] as const) {
      const body = this.heavens.body(name, d);
      this.now.bodies.set(name, { body, local: apply(up, seenFrom(body, this.place, d)) });
    }
    this.now.toView = this.turning();
    const sun = this.now.bodies.get("sun")!;
    const moon = this.now.bodies.get("moon")!;
    const sunHigh = height(sun.local);
    const moonHigh = height(moon.local);
    // The faintest star to be seen: fainter the more the view is magnified, and brighter by far
    // while there is daylight, or a Moon.
    this.now.limit =
      6.35 +
      1.9 * Math.log10(FIRST / this.field) -
      7.6 * smooth(-14 * RAD, -1 * RAD, sunHigh) -
      0.9 * moon.body.lit * smooth(0, 10 * RAD, moonHigh) -
      (1 - this.adapted) * 4.5;
    // The Sun's light on each of them, and the way each one's pole lies, as they are seen.
    const lean = obliquity(T);
    const sunAt: Vec3 = [
      sun.body.at[0] * sun.body.far,
      sun.body.at[1] * sun.body.far,
      sun.body.at[2] * sun.body.far,
    ];
    const discs: Disc[] = [];
    for (const [name, { body }] of this.now.bodies) {
      const at = this.whereIs(
        name === "sun"
          ? { kind: "point", at: apply(transpose(toHorizon), sun.local), name: "", line: "" }
          : { kind: "wanderer", name },
      );
      if (!at || at[1] < -0.02) {
        continue;
      }
      const light =
        name === "sun"
          ? ([0, 0, 1] as Vec3)
          : apply(
              up,
              unit([
                sunAt[0] - body.at[0] * body.far,
                sunAt[1] - body.at[1] * body.far,
                sunAt[2] - body.at[2] * body.far,
              ]),
            );
      const pole = apply(
        up,
        name === "moon"
          ? [0, -Math.sin(lean), Math.cos(lean)]
          : apply(precession(T), direction(POLES[name][0] * RAD, POLES[name][1] * RAD)),
      );
      discs.push({
        kind: KINDS[name],
        at,
        radius: body.radius,
        magnitude: body.magnitude,
        light: name === "sun" ? light : this.asSeen(light, at),
        pole: this.asSeen(pole, at),
      });
    }
    const { round } = this;
    const k = round.dpr;
    return {
      centre: [round.x * k, (round.height - round.y) * k],
      radius: round.r * k,
      field: this.field,
      toHorizon,
      toView: this.now.toView,
      limit: this.now.limit,
      adapted: this.adapted,
      time: now / 1000,
      dpr: k,
      sun: sun.local,
      moon: this.whereIs({ kind: "wanderer", name: "moon" }) ?? moon.local,
      moonLit: moon.body.lit,
      iris: this.iris,
      figures: this.shownLines.figures,
      groups: this.shownLines.groups,
      hops: this.shownLines.hops,
      grid: this.shownLines.grid,
      discs,
    };
  }

  render(now: number) {
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    // The shutter, and the eye getting used to the dark behind it.
    if (this.opening > 0) {
      this.iris = Math.min(1, this.iris + dt / 0.85);
      if (this.iris > 0.45 && this.hud.root.dataset.on !== "true") {
        this.hud.show(true);
      }
      if (this.iris > 0.25) {
        this.adapted = Math.min(1, this.adapted + dt / 2.6);
      }
    } else if (this.opening < 0) {
      this.iris = Math.max(0, this.iris - dt / 0.42);
      if (this.iris <= 0) {
        this.opening = 0;
        this.shut?.();
        this.shut = null;
      }
    }
    // The night going by comes round again at morning.
    if (this.clock.rate > 1 && this.night.to && this.hour(now) > this.night.to) {
      this.hourIs(this.night.from, LAPSE);
    }

    // Where the telescope is turned: to something, if it has been sent; or on, a little, as it was
    // let go.
    const slew = this.slew;
    if (slew) {
      const to = this.whereIs(slew.thing);
      const t = clamp((now - slew.began) / 1000 / slew.lasts, 0, 1);
      const e = ease(t);
      if (to) {
        const angle = between(slew.from, to);
        const at: Vec3 =
          angle < 1e-5
            ? to
            : unit(
                [0, 1, 2].map(
                  (i) =>
                    (Math.sin((1 - e) * angle) * slew.from[i]! + Math.sin(e * angle) * to[i]!) /
                    Math.sin(angle),
                ) as Vec3,
              );
        this.aim = { bearing: bearing(at), height: clamp(height(at), LOWEST, HIGHEST) };
      }
      // On a long way round it draws back, to show the way, and goes in again.
      const straight = Math.exp(
        Math.log(slew.fieldFrom) + (Math.log(slew.fieldTo) - Math.log(slew.fieldFrom)) * e,
      );
      this.field = this.fieldTo = slew.wide
        ? Math.exp(
            Math.log(straight) +
              (Math.log(slew.wide) - Math.log(straight)) * Math.sin(Math.PI * t) ** 2 * 0.85,
          )
        : straight;
      if (this.fieldTo < 26 * RAD) {
        this.wantFaint();
      }
      if (t >= 1) {
        this.slew = null;
      }
    } else {
      if (!this.hold && (this.spin.bearing || this.spin.height)) {
        this.aim.bearing = (this.aim.bearing + this.spin.bearing * dt + TURN) % TURN;
        this.aim.height = clamp(this.aim.height + this.spin.height * dt, LOWEST, HIGHEST);
        const slows = Math.exp(-dt * 4.5);
        this.spin = { bearing: this.spin.bearing * slows, height: this.spin.height * slows };
        if (Math.abs(this.spin.bearing) + Math.abs(this.spin.height) < 2e-4) {
          this.spin = { bearing: 0, height: 0 };
        }
      }
      this.field += (this.fieldTo - this.field) * (1 - Math.exp(-dt * 10));
    }
    if (this.tour && now > this.tour.next && !this.slew) {
      this.tour.at++;
      if (this.tour.at >= this.sights.length) {
        this.tour = null;
        this.hud.touring(false);
      } else {
        this.tour.next = now + 7500;
        this.turnTo(this.sights[this.tour.at]);
      }
    }
    for (const [what, wanted] of [
      ["figures", this.drawn.figures],
      ["groups", this.drawn.hops],
      ["hops", this.drawn.hops],
      ["grid", this.drawn.grid],
    ] as const) {
      this.shownLines[what] += ((wanted ? 1 : 0) - this.shownLines[what]) * (1 - Math.exp(-dt * 7));
    }

    this.view.draw(this.frame(now));

    // And what is written over it.
    if (this.iris < 0.4) {
      return;
    }
    const { hud } = this;
    const hour = this.hour(now);
    if (now - this.said.words > (this.clock.rate > 1 ? 120 : 900)) {
      this.said.words = now;
      this.words();
    }
    if (now - this.said.sights > (this.clock.rate > 1 ? 1500 : 20000)) {
      this.said.sights = now;
      this.sights = this.worthSeeing();
      hud.tonight(
        Math.abs(hour - Date.now()) < 20 * HOUR ? "Tonight" : "That night",
        this.sights,
        -1,
      );
      if (this.chosen) {
        hud.card(this.cardFor(this.chosen));
      }
    }
    const high = this.aim.height / RAD;
    const wide = this.field / RAD;
    // Until the sky has been taken hold of, it is said how that is done; and after that, where the
    // telescope is turned.
    hud.looking(
      !this.touched
        ? this.round.tall
          ? "Drag to look about · Pinch to magnify · Tap a star"
          : "Drag to look about · Scroll to magnify · Press a star"
        : `Looking ${wind(this.aim.bearing)} · ${Math.round(high)}° up · ${wide >= 10 ? Math.round(wide) : wide.toFixed(1)}° across · ×${Math.max(1, Math.round(FIRST / this.field))}`,
    );
    hud.written(this.namesNow(), this.drawn.names);
    const marked = this.chosen && this.whereIs(this.chosen);
    const on = marked && this.onWindow(marked);
    hud.mark(on?.x ?? 0, on?.y ?? 0, !!on && on.out < 0.98 && marked[1] > 0);
    if (this.now.bodies.get("moon")!.local[1] > 0 && this.field < 12 * RAD) {
      this.wantFace();
    }
  }
}
