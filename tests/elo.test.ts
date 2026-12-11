import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadElo, parseElo } from "../src/elo.ts";
import { charted, framed, laid, type Box, type Point } from "../src/room/scene/charted.ts";

const log = (
  body: string,
  frontmatter = "title: Road to 2000\nsubtitle: Table Tennis Elo\ngoal: 2000",
) => `---\n${frontmatter}\n---\n\n${body}\n`;

describe("the rating log", () => {
  // What is in the site's own log is its owner's to change, at any time, and to do without: all
  // that is asked of it here is that if there is one, it is a log.
  test("the site's own log can be read: it names its chart, and lists dated readings oldest first", async () => {
    const elo = await loadElo();
    if (!elo) {
      return;
    }
    expect(elo.title.length).toBeGreaterThan(0);
    if (elo.goal !== null) {
      expect(elo.goal).toBeGreaterThan(0);
    }
    for (const [date, rating] of elo.readings) {
      expect(date).toMatch(/^\d{4}-\d{2}(-\d{2})?$/);
      expect(rating).toBeGreaterThanOrEqual(0);
    }
    const days = elo.readings.map(([date]) => (date.length === 7 ? `${date}-01` : date));
    expect(days).toEqual([...days].sort());
    expect(new Set(days).size).toBe(days.length);
  });

  test("a reading is a list item: a date, then the rating, with a note after it if there is one", () => {
    const elo = parseElo(
      log(
        [
          "# Road to 2000",
          "",
          "Prose is ignored, and so is an example in it such as `- 2031-01-01: 9999`.",
          "",
          "- 2026-08-15: 200",
          "* 2026-09-20 400",
          "+ 2026-10-03 - 455",
          "- 2026-10-28 — 610 beat the club champion",
          "- 2026-11-14, 590 (a bad night)",
          "- 2026-12-05:800; league",
          "- 2027-01-09: 1,012.5",
          "- A bullet that is only a remark.",
        ].join("\n"),
      ),
    );
    expect(elo).toEqual({
      title: "Road to 2000",
      subtitle: "Table Tennis Elo",
      goal: 2000,
      readings: [
        ["2026-08-15", 200],
        ["2026-09-20", 400],
        ["2026-10-03", 455],
        ["2026-10-28", 610],
        ["2026-11-14", 590],
        ["2026-12-05", 800],
        ["2027-01-09", 1012.5],
      ],
    });
  });

  test("or a row of a table, whose header and rule are passed over", () => {
    const elo = parseElo(
      log(
        "| Date | Elo | Note |\n|---|---:|---|\n| 2026-08-15 | 200 | first league night |\n| 2026-12-11 | 812 |\n|2027-02-01|1,240|",
      ),
    );
    expect(elo.readings).toEqual([
      ["2026-08-15", 200],
      ["2026-12-11", 812],
      ["2027-02-01", 1240],
    ]);
  });

  test("the lines can be in any order, a month alone stands for its first day, and a day logged twice keeps its last rating", () => {
    const elo = parseElo(
      log(
        "- 2026-12-11: 812\n- 2026-08: 200\n- 2026-12: 800\n- 2026-09-20: 400\n- 2026-12-11: 820\n- 2026-08-01: 210",
      ),
    );
    expect(elo.readings).toEqual([
      ["2026-08-01", 210],
      ["2026-09-20", 400],
      ["2026-12", 800],
      ["2026-12-11", 820],
    ]);
  });

  test("examples in a code fence or a comment are not readings", () => {
    const elo = parseElo(
      log(
        "```\n- 2030-01-01: 9999\n```\n\n<!-- - 2031-01-01: 9999 -->\n<!--\n- 2032-01-01: 9999\n-->\n\n~~~md\n| 2033-01-01 | 9999 |\n~~~\n\n- 2026-12-11: 812",
      ),
    );
    expect(elo.readings).toEqual([["2026-12-11", 812]]);
  });

  test("the frontmatter is optional, and so is each field of it", () => {
    expect(parseElo("- 2026-12-11: 812\n")).toEqual({
      title: "Elo",
      subtitle: null,
      goal: null,
      readings: [["2026-12-11", 812]],
    });
    expect(parseElo(log("- 2026-12-11: 812", "title: Climbing"))).toEqual({
      title: "Climbing",
      subtitle: null,
      goal: null,
      readings: [["2026-12-11", 812]],
    });
    expect(parseElo("")).toEqual({ title: "Elo", subtitle: null, goal: null, readings: [] });
    expect(parseElo(log("Nothing yet.")).readings).toEqual([]);
    // Windows line endings are the same file.
    expect(parseElo(log("- 2026-12-11: 812").replace(/\n/g, "\r\n")).readings).toEqual([
      ["2026-12-11", 812],
    ]);
  });

  test("a line that looks like a reading and is not one stops the build, and says which line", () => {
    const refused = (body: string, frontmatter?: string) => {
      try {
        parseElo(log(body, frontmatter), "content/elo.md");
      } catch (error) {
        return (error as Error).message;
      }
      return "accepted";
    };
    // The frontmatter is five lines and a blank one, so the body begins on line seven.
    expect(refused("- 2026-08-15: 200\n- 2026-13-01: 800")).toBe(
      'content/elo.md:8: "2026-13-01" is not a real date in YYYY-MM-DD or YYYY-MM format',
    );
    expect(refused("- 2026-02-30: 800")).toContain(
      'content/elo.md:7: "2026-02-30" is not a real date',
    );
    expect(refused("- 12/11/2026: 800")).toContain('"12/11/2026" is not a real date');
    expect(refused("- 2026-1-5: 800")).toContain('"2026-1-5" is not a real date');
    expect(refused("- 2026-12-11")).toBe(
      'content/elo.md:7: a reading is a date and a rating, as in "- 2026-12-11: 812"',
    );
    expect(refused("- 2026-12-11: eight hundred")).toContain("a reading is a date and a rating");
    expect(refused("- 2026-12-11: 812pts")).toContain("a reading is a date and a rating");
    expect(refused("- 2026-12-11: 1,25")).toBe(
      'content/elo.md:7: "1,25" is not a rating; write a number, as in "- 2026-12-11: 812"',
    );
    expect(refused("| Date | Elo |\n|---|---|\n| 2026-12-11 | about 800 |")).toContain(
      'content/elo.md:9: "about 800" is not a rating',
    );
    expect(refused("| 2026-12-11 |")).toContain("a reading is a date and a rating");
    expect(refused("- 2026-12-11: 812", "goal: soon")).toBe(
      'content/elo.md: frontmatter field "goal" must be a number above zero',
    );
    expect(refused("- 2026-12-11: 812", "goal: 0")).toContain('"goal" must be a number above zero');
    expect(refused("- 2026-12-11: 812", "title: 2000")).toBe(
      'content/elo.md: frontmatter field "title" must be a non-empty string',
    );
    expect(refused("- 2026-12-11: 812", "- a\n- list")).toBe(
      "content/elo.md: frontmatter must be a set of fields",
    );
  });

  test("a site that keeps no log has none", async () => {
    const dir = await mkdtemp(join(tmpdir(), "elo-"));
    try {
      expect(await loadElo(dir)).toBeNull();
      await Bun.write(join(dir, "elo.md"), log("- 2026-12-11: 812"));
      expect((await loadElo(dir))!.readings).toEqual([["2026-12-11", 812]]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("the chart drawn from the log", () => {
  test("a reading is as far through its month as its day is, and the months go on to the end of the last one read in", () => {
    const chart = charted(
      [
        ["2026-08-16", 200],
        ["2026-09-01", 400],
        ["2026-12-11", 812],
      ],
      2000,
    )!;
    expect(chart.months.map((month) => month.name)).toEqual([
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
      "Jan",
    ]);
    expect(chart.months.at(-1)).toEqual({ name: "Jan", year: 2027 });
    // The sixteenth of a month of thirty-one days is fifteen days into it; the first of a month is
    // on its mark; and so on.
    expect(chart.points.map((point) => point.along)).toEqual([15 / 31, 1, 4 + 10 / 31]);
    expect(chart.points.map((point) => point.value)).toEqual([200, 400, 812]);
    // It says the years its readings were taken in, and not the one its last month happens to run
    // into.
    expect(chart.years).toBe("2026");
    // A month alone is its first day, and a reading on the first day of the last month ends the
    // chart there.
    expect(
      charted([
        ["2026-08", 200],
        ["2026-12-01", 800],
      ])!.months.map((month) => month.name),
    ).toEqual(["Aug", "Sep", "Oct", "Nov", "Dec"]);
    expect(
      charted([
        ["2026-08", 200],
        ["2026-08-01", 250],
      ])!.points.map((point) => [point.along, point.value]),
    ).toEqual([[0, 250]]);
    // February is as long as it is that year.
    expect(charted([["2028-02-29", 5]])!.points[0]!.along).toBeCloseTo(28 / 29, 12);
    expect(charted([["2027-02-29", 5]])).toBeNull();
    expect(
      charted([
        ["2026-04-31", 5],
        ["2026-04-00", 5],
      ]),
    ).toBeNull();
  });

  test("what is made for is the top of the chart for as long as it is ahead, and a line across it once it is passed", () => {
    const ahead = charted(
      [
        ["2026-08", 200],
        ["2026-12", 800],
      ],
      2000,
    )!;
    expect([ahead.step, ahead.top]).toEqual([500, 2000]);
    expect(ahead.goal).toEqual({ value: 2000, up: 1 });
    expect(ahead.points.at(-1)!.up).toBe(0.4);
    // Close under it the chart is no taller: what is made for stays at the top.
    const close = charted(
      [
        ["2026-08", 200],
        ["2027-10", 1985],
      ],
      2000,
    )!;
    expect(close.top).toBe(2000);
    expect(close.goal!.up).toBe(1);
    // On it, it is reached: and past it the side goes on up, with room over the highest reading as
    // before.
    expect(
      charted(
        [
          ["2026-08", 200],
          ["2027-11", 2000],
        ],
        2000,
      )!.top,
    ).toBe(2000);
    const passed = charted(
      [
        ["2026-08", 200],
        ["2028-01", 2040],
      ],
      2000,
    )!;
    expect(passed.top).toBe(2500);
    expect(passed.goal).toEqual({ value: 2000, up: 0.8 });
    expect(passed.points.at(-1)!.up).toBeCloseTo(0.816, 12);
    // One that is not a round number is still under the top of the side, which is.
    const odd = charted([["2026-08", 200]], 1800)!;
    expect(odd.top).toBe(2000);
    expect(odd.goal).toEqual({ value: 1800, up: 0.9 });
    // And with nothing to make for there is no line, and the side is as high as the readings ask.
    for (const none of [undefined, null, 0, -5, NaN, Infinity]) {
      const plain = charted(
        [
          ["2026-08", 200],
          ["2026-12", 800],
        ],
        none,
      )!;
      expect(plain.goal).toBeNull();
      expect(plain.top).toBe(1000);
    }
  });
});

describe("the chart laid out on the board", () => {
  // The board's picture, and how long something comes out in the hand it is written in: a figure
  // there is rather under half as wide as it is tall.
  const W = 1408;
  const H = 1047;
  const frame = framed(W, H);
  const { k, corner } = frame;
  const span = (says: string, size: number) => says.length * size * 0.45;
  const meet = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const near = ([x, y]: Point, box: Box, by: number) =>
    x > box[0] - by && x < box[2] + by && y > box[1] - by && y < box[3] + by;
  /** The line through some spots, as places a couple of pixels apart all the way along it. */
  const along = (spots: Point[]) =>
    spots.flatMap(([x0, y0], i): Point[] => {
      const next = spots[i + 1];
      if (!next) {
        return [[x0, y0]];
      }
      const steps = Math.max(1, Math.ceil(Math.hypot(next[0] - x0, next[1] - y0) / 2));
      return Array.from({ length: steps }, (_, step): Point => [
        x0 + ((next[0] - x0) * step) / steps,
        y0 + ((next[1] - y0) * step) / steps,
      ]);
    });
  /**
   * Lays a log out, and looks over what is written on it: nothing is to be written over anything
   * else, or off the chart.
   */
  const looked = (readings: [string, number][], goal: number | null) => {
    const chart = charted(readings, goal)!;
    const plan = laid(chart, frame, span);
    const end = chart.points.length - 1;
    const run = along(plan.spots);
    const boxes = [plan.last, ...plan.said].map((written) => written.box);
    boxes.forEach((box, i) => {
      for (const other of boxes.slice(i + 1)) {
        expect(meet(box, other)).toBe(false);
      }
      // Inside the chart's two sides, and under what the chart is called.
      expect(box[0]).toBeGreaterThan(corner[0]);
      expect(box[2]).toBeLessThan(W - 20 * k);
      expect(box[1]).toBeGreaterThan(frame.ceiling - 1e-6);
      expect(box[3]).toBeLessThan(corner[1]);
      // Clear of the line, of every spot on it, and of the line of what is made for and its flag.
      expect(run.some((place) => near(place, box, 4 * k))).toBe(false);
      expect(plan.dots.some((dot) => near(plan.spots[dot]!, box, 15 * k))).toBe(false);
      expect(plan.barred.some((bar) => meet(bar, box))).toBe(false);
    });
    // The last is always said, in a place of its own: and has a spot, whatever else has.
    expect(plan.last.clear).toBe(true);
    expect([plan.last.of, plan.last.says]).toEqual([end, String(chart.points[end]!.value)]);
    expect(plan.dots.at(-1)).toBe(end);
    // Of the rest, those that are said have spots, are said in order, and are neither crowded
    // together nor up against the last.
    expect(
      plan.said.every(
        (written) =>
          plan.dots.includes(written.of) &&
          written.of !== end &&
          written.says === String(chart.points[written.of]!.value),
      ),
    ).toBe(true);
    const at = plan.said.map((written) => plan.spots[written.of]![0]);
    at.forEach((x, i) => {
      if (i) {
        expect(x - at[i - 1]!).toBeGreaterThanOrEqual(150 * k);
      }
    });
    for (const x of at) {
      expect(plan.spots[end]![0] - x).toBeGreaterThanOrEqual(170 * k);
    }
    // Every reading is on the chart, each no further left than the one before; and a few of the
    // months are named.
    plan.spots.forEach(([x, y], i) => {
      expect(x).toBeGreaterThan(corner[0]);
      expect(x).toBeLessThan(frame.right);
      expect(y).toBeGreaterThan(frame.top);
      expect(y).toBeLessThanOrEqual(corner[1]);
      if (i) {
        expect(x).toBeGreaterThanOrEqual(plan.spots[i - 1]![0]);
      }
    });
    const named = Math.floor((chart.months.length - 1) / plan.every) + 1;
    expect(named).toBeGreaterThanOrEqual(Math.min(2, chart.months.length));
    expect(named).toBeLessThanOrEqual(7);
    return { chart, plan };
  };

  test("a short log has every reading said: each over its spot and to the left, and the last in a ring", () => {
    const { plan } = looked(
      [
        ["2026-08", 200],
        ["2026-09", 400],
        ["2026-12", 800],
      ],
      2000,
    );
    expect(plan.said.map((written) => written.says)).toEqual(["200", "400"]);
    expect(plan.last.says).toBe("800");
    for (const written of [...plan.said, plan.last]) {
      const [x, y] = plan.spots[written.of]!;
      expect(written.box[3]).toBeLessThan(y);
      expect(written.box[0]).toBeLessThan(x);
    }
    expect(plan.dots).toEqual([0, 1, 2]);
    expect(plan.spot).toBe(1);
    // What is made for is the top of the chart, where the side has a mark for it already.
    expect(plan.marked).toBe(true);
    expect(plan.sought).toBeCloseTo(plan.up(1), 9);
    expect(plan.barred).toHaveLength(2);
    // Without anything to make for there is no such line.
    expect(
      looked(
        [
          ["2026-08", 200],
          ["2026-09", 400],
          ["2026-12", 800],
        ],
        null,
      ).plan,
    ).toMatchObject({ sought: null, marked: false, barred: [] });
    // And one that is not a round number has no mark of the side's, and is written there itself.
    expect(
      looked(
        [
          ["2026-08", 200],
          ["2026-12", 800],
        ],
        1800,
      ).plan.marked,
    ).toBe(false);
  });

  test("the last reading is said clear of what is made for, when it has come up under it, and when it has passed it", () => {
    const under = looked(
      [
        ["2026-08-15", 200],
        ["2026-11-14", 900],
        ["2027-03-02", 1450],
        ["2027-06-20", 1790],
        ["2027-09-09", 1915],
        ["2027-10-30", 1985],
      ],
      2000,
    ).plan;
    expect(under.last.box[1]).toBeGreaterThan(under.sought!);
    const over = looked(
      [
        ["2026-08-15", 200],
        ["2026-11-14", 900],
        ["2027-03-02", 1450],
        ["2027-09-09", 1915],
        ["2028-01-20", 2040],
      ],
      2000,
    ).plan;
    expect(over.last.box[3]).toBeLessThan(over.sought!);
    const on = looked(
      [
        ["2026-08-15", 200],
        ["2027-11-14", 2000],
      ],
      2000,
    ).plan;
    expect(on.spots[1]![1]).toBeCloseTo(on.sought!, 9);
  });

  test("the first reading has room beside it for what it was, however many months there are", () => {
    for (const months of [2, 6, 14, 31, 60, 130]) {
      const readings = Array.from({ length: months }, (_, i): [string, number] => [
        `${2026 + Math.floor((7 + i) / 12)}-${String(((7 + i) % 12) + 1).padStart(2, "0")}`,
        150 + i * 12,
      ]);
      const { plan } = looked(readings, 2000);
      expect(plan.spots[0]![0] - corner[0]).toBeGreaterThanOrEqual(
        span("150", 72 * k) + 46 * k - 1e-6,
      );
      expect(plan.said[0]).toMatchObject({ of: 0, says: "150" });
      expect(plan.said[0]!.box[2]).toBeLessThan(plan.spots[0]![0]);
    }
  });

  test("where the readings come thick, their spots are smaller and not every one has a spot, nor is every one said", () => {
    const daily = Array.from({ length: 240 }, (_, i): [string, number] => [
      new Date(Date.UTC(2026, 7, 1 + i)).toISOString().slice(0, 10),
      400 + i * 5 + (i % 7) * 9,
    ]);
    const { plan } = looked(daily, 2000);
    expect(plan.spot).toBe(0.56);
    expect(plan.dots.length).toBeLessThan(daily.length / 2);
    expect(plan.dots.length).toBeGreaterThan(20);
    expect(plan.said.length).toBeGreaterThan(2);
    expect(plan.said.length).toBeLessThanOrEqual(7);
    // No two spots are all but on top of one another.
    plan.dots.forEach((dot, i) => {
      if (i) {
        expect(
          Math.hypot(
            plan.spots[dot]![0] - plan.spots[plan.dots[i - 1]!]![0],
            plan.spots[dot]![1] - plan.spots[plan.dots[i - 1]!]![1],
          ),
        ).toBeGreaterThanOrEqual(29 * k * 0.56 - 1e-6);
      }
    });
  });

  test("whatever is in the log, nothing on the chart is written over anything else", () => {
    // A great many logs, made up: a rating that mostly climbs, by fits and starts, read every few
    // days or every few months, for a few weeks or for some years, with something to make for or
    // with nothing.
    let seed = 20261211;
    const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let trial = 0; trial < 500; trial++) {
      const count = 1 + Math.floor(chance() ** 2 * 90);
      const gap = 1 + chance() * 50;
      const lean = 0.25 + chance() * 0.4;
      const jump = 15 + chance() * 140;
      let rating = 100 + chance() * 900;
      let day = Date.UTC(2026, Math.floor(chance() * 12), 1 + Math.floor(chance() * 28));
      const readings: [string, number][] = [];
      for (let i = 0; i < count; i++) {
        readings.push([new Date(day).toISOString().slice(0, 10), Math.round(rating)]);
        day += (1 + Math.floor(chance() * gap * 2)) * 86400000;
        rating = Math.max(0, rating + (chance() - lean) * jump);
      }
      looked(readings, chance() < 0.8 ? 2000 : null);
    }
  });

  test("the site's own log, whatever is in it by now, is one of them", async () => {
    const elo = await loadElo();
    if (elo?.readings.length) {
      looked(elo.readings, elo.goal);
    } else {
      expect(charted(elo?.readings ?? [], elo?.goal)).toBeNull();
    }
  });
});
