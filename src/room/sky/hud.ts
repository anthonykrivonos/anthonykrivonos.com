/**
 * What is laid over the telescope's sky: its title, the names written on it,
 * the list of what is worth looking at, the card for whatever has been
 * chosen, the hours of the night, and the few controls there are. It is
 * ordinary page, over the canvas the sky is drawn on, and knows nothing about
 * the sky: it is told what to say, and says what was pressed.
 */
import type { Described, Town } from "./catalog.ts";
import css from "./sky.css" with { type: "text" };

/** What can be drawn on the sky, or done to what is laid over it. */
export type Drawn = "figures" | "names" | "grid" | "hops" | "red";

/** What the visitor can ask for. */
export interface Acts {
  leave: () => void;
  /** Turn to one of tonight's sights; or to them all, one after another. */
  sight: (index: number) => void;
  tour: () => void;
  draw: (what: Drawn, on: boolean) => void;
  /**
   * The sky as it is now; the sky turning through the night; another day, by so many days or by its
   * date; another hour, as a share of the way along the night.
   */
  now: () => void;
  lapse: () => void;
  day: (by: number) => void;
  date: (value: string) => void;
  hour: (share: number) => void;
  /** Another place to see it from, by its time zone. */
  place: (zone: string) => void;
  /** Let go of what was chosen; or look at it closely. */
  drop: () => void;
  closer: () => void;
}

export interface Name {
  text: string;
  x: number;
  y: number;
  kind: "star" | "group" | "wanderer" | "piece" | "wind";
}
export interface Card {
  title: string;
  under: string;
  facts: [string, string][];
  story: string;
  tint: string;
  closer: boolean;
}
export interface Night {
  hours: string;
  hand: number;
  at: string;
  from: string;
  to: string;
}

/**
 * What can be had on the sky or not, and what each is called; and, apart from those, the light it
 * is all read by.
 */
const SHOWN: [Drawn, string][] = [
  ["figures", "Figures"],
  ["names", "Names"],
  ["grid", "Grid"],
  ["hops", "Star-hops"],
];
const turned = ([what, label]: [Drawn, string]) =>
  `<button class="rm-sky-switch" data-do="draw" data-what="${what}" role="switch" aria-checked="false"><i></i><span>${label}</span></button>`;

export class Hud {
  readonly root = document.createElement("div");
  /** The whole of the window, under everything else here: where the sky is dragged and pressed. */
  readonly field: HTMLElement;
  private readonly style = document.createElement("style");
  private readonly names: HTMLElement;
  private pool: HTMLSpanElement[] = [];
  private shownNames = 0;
  private part: Record<string, HTMLElement> = {};

  constructor(
    described: Described,
    towns: Town[],
    private readonly acts: Acts,
  ) {
    this.style.textContent = css;
    this.style.dataset.room = "sky";
    const { root } = this;
    root.className = "rm-sky";
    root.dataset.on = "false";
    root.hidden = true;
    root.innerHTML = `
<div class="rm-sky-field"></div>
<div class="rm-sky-names"></div>
<div class="rm-sky-mark"></div>
<header class="rm-sky-title">
  <h1 data-part="title">Tonight’s sky</h1>
  <p class="rm-sky-where"><button class="rm-sky-link" data-do="place" data-part="town" title="See it from somewhere else"></button> · <span data-part="date"></span></p>
  <i class="rm-sky-rule"></i>
  <p class="rm-sky-count" data-part="count"></p>
  <p class="rm-sky-note"><span data-part="note"></span> <button class="rm-sky-link" data-do="now" data-part="back" hidden></button></p>
  <p class="rm-sky-note rm-sky-more"><button class="rm-sky-link" data-do="about">About this sky</button></p>
</header>
<button class="rm-sky-key rm-sky-back" data-do="leave">Back to the room <kbd>Esc</kbd></button>
<nav class="rm-sky-tonight" aria-label="Worth looking at tonight">
  <h2 data-part="heading">Tonight</h2>
  <ol data-part="sights"></ol>
  <button class="rm-sky-key" data-do="tour" data-part="tour">Show me round</button>
</nav>
<aside class="rm-sky-card" data-part="card" data-on="false" aria-live="polite">
  <button class="rm-sky-shut" data-do="drop" aria-label="Close">×</button>
  <h3 data-part="name"></h3>
  <p class="rm-sky-small" data-part="under"></p>
  <i></i>
  <dl data-part="facts"></dl>
  <p data-part="story"></p>
  <button class="rm-sky-key" data-do="closer" data-part="closer">Look closer</button>
</aside>
<footer class="rm-sky-foot">
  <p class="rm-sky-looking" data-part="looking"></p>
  <div class="rm-sky-hours">
    <span class="rm-sky-day"><button data-do="day" data-by="-1" aria-label="The night before">◀</button><input type="date" data-part="day" aria-label="The date"><button data-do="day" data-by="1" aria-label="The night after">▶</button></span>
    <div class="rm-sky-night" data-part="night" role="slider" aria-label="The hour of the night" tabindex="0"><div class="rm-sky-hand" data-part="hand"></div></div>
    <span class="rm-sky-row"><button class="rm-sky-key" data-do="now" data-part="now">Now</button><button class="rm-sky-key" data-do="lapse" data-part="lapse" title="Let the night go by">Play</button></span>
  </div>
  <div class="rm-sky-ends"><span data-part="from"></span><span data-part="to"></span></div>
  <div class="rm-sky-shown" data-part="keys" role="group" aria-label="What is shown on the sky">
    <span>Show</span>${SHOWN.map(turned).join("")}<hr>${turned(["red", "Red light"])}
  </div>
</footer>
<section class="rm-sky-sheet" data-part="about" hidden></section>
<section class="rm-sky-sheet" data-part="places" hidden></section>`;
    root.querySelectorAll<HTMLElement>("[data-part]").forEach((element) => {
      this.part[element.dataset.part!] = element;
    });
    this.field = root.querySelector<HTMLElement>(".rm-sky-field")!;
    this.names = root.querySelector<HTMLElement>(".rm-sky-names")!;

    this.about(described);
    this.places(towns);

    root.addEventListener("click", (event) => {
      const pressed = (event.target as Element).closest<HTMLElement>("[data-do]");
      if (!pressed) {
        return;
      }
      const what = pressed.dataset.do!;
      if (what === "leave") {
        acts.leave();
      } else if (what === "tour") {
        acts.tour();
      } else if (what === "sight") {
        acts.sight(Number(pressed.dataset.index));
      } else if (what === "now") {
        acts.now();
      } else if (what === "lapse") {
        acts.lapse();
      } else if (what === "day") {
        acts.day(Number(pressed.dataset.by));
      } else if (what === "drop") {
        acts.drop();
      } else if (what === "closer") {
        acts.closer();
      } else if (what === "draw") {
        acts.draw(pressed.dataset.what as Drawn, pressed.getAttribute("aria-checked") !== "true");
      } else if (what === "about" || what === "place") {
        this.sheet(what === "about" ? "about" : "places");
      } else if (what === "shut") {
        this.sheet(null);
      }
    });
    this.part.day!.addEventListener("change", () => {
      const value = (this.part.day as HTMLInputElement).value;
      if (value) {
        acts.date(value);
      }
    });
    // The hours of the night are dragged along.
    const night = this.part.night!;
    const along = (event: PointerEvent) => {
      const box = night.getBoundingClientRect();
      acts.hour(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)));
    };
    night.addEventListener("pointerdown", (event) => {
      night.setPointerCapture(event.pointerId);
      along(event);
    });
    night.addEventListener("pointermove", (event) => {
      if (night.hasPointerCapture(event.pointerId)) {
        along(event);
      }
    });
  }

  /** Puts it on the page, or takes it off. */
  mount(on: boolean): void {
    if (on === this.root.isConnected) {
      return;
    }
    if (on) {
      document.head.append(this.style);
      document.body.append(this.root);
    } else {
      this.style.remove();
      this.root.remove();
    }
  }
  /** Lets it be seen, or not: it comes and goes with the shutter. */
  show(on: boolean): void {
    if (on) {
      this.root.hidden = false;
      // Asked for, so that it is laid out as it is now before it is told to be otherwise: it is
      // then seen to change, and not merely found changed.
      // eslint-disable-next-line @typescript-eslint/no-unused-expressions -- asking is what lays it out
      this.root.offsetWidth;
    }
    this.root.dataset.on = String(on);
    if (!on) {
      this.sheet(null);
      window.setTimeout(() => {
        if (this.root.dataset.on === "false") {
          this.root.hidden = true;
        }
      }, 300);
    }
  }
  /** Where the round field is, and whether the window is taller than it is wide. */
  place(x: number, y: number, r: number, tall: boolean): void {
    const { style, dataset } = this.root;
    style.setProperty("--x", `${x}px`);
    style.setProperty("--y", `${y}px`);
    style.setProperty("--r", `${r}px`);
    dataset.tall = String(tall);
  }

  private say(part: string, text: string) {
    const element = this.part[part]!;
    if (element.textContent !== text) {
      element.textContent = text;
    }
  }
  title(text: string): void {
    this.say("title", text);
  }
  where(town: string, date: string): void {
    this.say("town", town);
    this.say("date", date);
  }
  count(text: string): void {
    this.say("count", text);
  }
  /**
   * A line of explanation, with something to press after it if there is anything to be done about
   * it.
   */
  note(text: string, back = ""): void {
    this.say("note", text);
    this.say("back", back);
    this.part.back!.hidden = !back;
  }
  looking(text: string): void {
    this.say("looking", text);
  }
  drawn(what: Drawn, on: boolean): void {
    this.part
      .keys!.querySelector(`[data-what="${what}"]`)
      ?.setAttribute("aria-checked", String(on));
    if (what === "red") {
      this.root.dataset.red = String(on);
    }
  }
  clock(live: boolean, lapsing: boolean, day: string): void {
    this.part.now!.setAttribute("aria-pressed", String(live));
    this.part.lapse!.setAttribute("aria-pressed", String(lapsing));
    this.say("lapse", lapsing ? "Pause" : "Play");
    const input = this.part.day as HTMLInputElement;
    if (input.value !== day && document.activeElement !== input) {
      input.value = day;
    }
  }
  night({ hours, hand, at, from, to }: Night): void {
    this.part.night!.style.setProperty("--hours", hours);
    const mark = this.part.hand!;
    mark.style.left = `${Math.min(100, Math.max(0, hand * 100))}%`;
    mark.style.visibility = hand < 0 || hand > 1 ? "hidden" : "";
    if (mark.dataset.at !== at) {
      mark.dataset.at = at;
    }
    this.say("from", from);
    this.say("to", to);
  }

  /** The list of what is worth looking at, and which of it the telescope is turned to. */
  tonight(heading: string, sights: { name: string; line: string }[], current: number): void {
    this.say("heading", heading);
    const list = this.part.sights!;
    if (
      list.childElementCount !== sights.length ||
      sights.some(
        (sight, index) =>
          list.children[index]!.querySelector("b")!.textContent !== sight.name ||
          list.children[index]!.querySelector("span")!.textContent !== sight.line,
      )
    ) {
      list.replaceChildren(
        ...sights.map((sight, index) => {
          const item = document.createElement("li");
          const button = document.createElement("button");
          const name = document.createElement("b");
          const line = document.createElement("span");
          button.dataset.do = "sight";
          button.dataset.index = String(index);
          name.textContent = sight.name;
          line.textContent = sight.line;
          button.append(name, line);
          item.append(button);
          return item;
        }),
      );
    }
    Array.from(list.children).forEach((item, index) =>
      item.firstElementChild!.setAttribute("aria-current", String(index === current)),
    );
    this.part.tour!.hidden = sights.length < 2;
  }
  touring(on: boolean): void {
    this.say("tour", on ? "Stop" : "Show me round");
  }

  /** The card for what has been chosen, or none. */
  card(card: Card | null): void {
    const element = this.part.card!;
    element.dataset.on = String(!!card);
    if (!card) {
      return;
    }
    this.say("name", card.title);
    this.say("under", card.under);
    this.say("story", card.story);
    element.style.setProperty("--tint", card.tint);
    this.part.closer!.hidden = !card.closer;
    this.part.facts!.replaceChildren(
      ...card.facts.flatMap(([label, value]) => {
        const term = document.createElement("dt");
        const said = document.createElement("dd");
        term.textContent = label;
        said.textContent = value;
        return [term, said];
      }),
    );
  }

  /** Writes names on the sky, each at a point of the window. */
  written(names: Name[], on: boolean): void {
    this.names.style.opacity = on ? "1" : "0";
    for (let i = 0; i < names.length; i++) {
      let span = this.pool[i];
      if (!span) {
        span = this.pool[i] = document.createElement("span");
        this.names.append(span);
      }
      const name = names[i]!;
      const kind = `rm-sky-${name.kind}`;
      if (span.className !== kind) {
        span.className = kind;
      }
      if (span.textContent !== name.text) {
        span.textContent = name.text;
      }
      // A star's name is to its right; a group's, and a point of the compass, sit on the point they
      // are given.
      span.style.transform =
        name.kind === "group" || name.kind === "wind"
          ? `translate(${name.x}px, ${name.y}px) translate(-50%, -50%)`
          : `translate(${name.x + 9}px, ${name.y}px) translate(0, -50%)`;
      span.style.display = "";
    }
    for (let i = names.length; i < this.shownNames; i++) {
      this.pool[i]!.style.display = "none";
    }
    this.shownNames = names.length;
  }
  mark(x: number, y: number, on: boolean): void {
    const mark = this.root.querySelector<HTMLElement>(".rm-sky-mark")!;
    mark.dataset.on = String(on);
    if (on) {
      mark.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  /** Opens one of the two sheets, or closes whichever is open. */
  sheet(which: "about" | "places" | null): void {
    for (const name of ["about", "places"] as const) {
      this.part[name]!.hidden = name !== which;
    }
  }
  get reading(): boolean {
    return !this.part.about!.hidden || !this.part.places!.hidden;
  }

  private about(described: Described) {
    const sheet = this.part.about!;
    const say = (tag: string, text: string) => {
      const element = document.createElement(tag);
      element.textContent = text;
      return element;
    };
    const { stars, figures, planets, moon } = described;
    const count = (value: number) => value.toLocaleString("en-US");
    const list = document.createElement("ul");
    for (const source of described.sources) {
      const item = document.createElement("li");
      const who = document.createElement("b");
      const more = document.createElement("a");
      who.textContent = source.credit;
      more.href = source.home;
      more.target = "_blank";
      more.rel = "noreferrer";
      more.textContent = new URL(source.home).hostname.replace(/^www\./, "");
      item.append(who, ` ${source.what} ${source.licence}. `, more);
      list.append(item);
    }
    const shut = document.createElement("div");
    shut.className = "rm-sky-row";
    shut.innerHTML = `<button class="rm-sky-key" data-do="shut">Close</button>`;
    sheet.append(
      say("h2", "About this sky"),
      say(
        "p",
        `This is the sky as it is, worked out for the place, the day and the hour shown. Nothing in it is a photograph of the night: each star is drawn where a catalogue says it is, as bright as it is and in its own colour, and the Sun, the Moon and the planets are put where the theories of their motion say they are at that moment.`,
      ),
      say(
        "p",
        `${count(stars.bright)} stars are those an eye can see, to magnitude ${stars.limits[0]}. Magnify the view and ${count(stars.faint)} fainter ones come in, to magnitude ${stars.limits[1]}: all from ${stars.edition}, which lists ${count(stars.all)}. The ${figures.constellations} constellations are drawn as Stellarium draws them. The planets are placed by ${count(planets.kept)} of the ${count(planets.of)} terms of ${planets.theory}, which keeps them within ${planets.within < 1.5 ? "a second" : `${Math.ceil(planets.within)} seconds`} of arc of the whole theory; the Moon by ${moon.kept} terms of ${moon.theory}. Checked against NASA's ephemerides, the planets come out within a few seconds of arc and the Moon within a minute of arc: a thirtieth of its own width.`,
      ),
      say(
        "p",
        `The stars are carried from where they were in the year 2000 to the date: they drift, and the Earth's axis turns. Near the horizon the air lifts them, dims them and reddens them. What is not here is the weather, and satellites, comets and anything else that has not been in the same place for long. The place is guessed from your time zone, as its chief town, and nothing about you is sent anywhere to find it.`,
      ),
      list,
      shut,
    );
  }

  private places(towns: Town[]) {
    const sheet = this.part.places!;
    const heading = document.createElement("h2");
    const line = document.createElement("p");
    const select = document.createElement("select");
    const shut = document.createElement("div");
    heading.textContent = "Where to see it from";
    line.textContent =
      "The sky is put over the chief town of your time zone, which is the most that can be known without asking. Choose another to see its sky: the stars of the far south, or the Pole Star overhead.";
    select.setAttribute("aria-label", "A town");
    for (const [zone, town, country] of [...towns].sort((a, b) => a[1].localeCompare(b[1]))) {
      const option = document.createElement("option");
      option.value = zone;
      option.textContent = `${town}, ${country}`;
      select.append(option);
    }
    select.addEventListener("change", () => {
      this.acts.place(select.value);
      this.sheet(null);
    });
    shut.className = "rm-sky-row";
    shut.innerHTML = `<button class="rm-sky-key" data-do="shut">Close</button>`;
    sheet.append(heading, line, select, shut);
    this.part.towns = select;
  }
  /** Says which town the sky is over, where the towns are listed. */
  chosen(zone: string): void {
    (this.part.towns as HTMLSelectElement).value = zone;
  }
}
