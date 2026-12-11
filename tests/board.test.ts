import { describe, expect, test } from "bun:test";
import { charted } from "../src/room/scene/charted.ts";
import { BOARD, POSTERS, ROOM, SHELF } from "../src/room/scene/plan.ts";
import { loadElo } from "../src/elo.ts";

describe("the chart on the whiteboard", () => {
  test("it has every month from the first reading to the last along the bottom, and each reading where it was read", () => {
    const chart = charted([
      ["2026-08", 200],
      ["2026-09", 400],
      ["2026-12", 800],
    ])!;
    expect(chart.months.map((month) => month.name)).toEqual(["Aug", "Sep", "Oct", "Nov", "Dec"]);
    expect(chart.months.every((month) => month.year === 2026)).toBe(true);
    expect(chart.years).toBe("2026");
    expect(chart.points).toEqual([
      { along: 0, up: 0.2, value: 200 },
      { along: 1, up: 0.4, value: 400 },
      { along: 4, up: 0.8, value: 800 },
    ]);
    // Its side is marked in round numbers, and goes a mark higher than the highest reading: there
    // is room over that to write what it was.
    expect([chart.step, chart.top]).toEqual([200, 1000]);
  });

  test("the readings are put in order, the later said of two for one month is the one kept, and what is no reading is left out", () => {
    const chart = charted([
      ["2026-12", 800],
      ["2026-08", 150],
      ["2026-09", 400],
      ["2026-08", 200],
      ["2026-13", 5000],
      ["2026-00", 5000],
      ["soon", 900],
      ["2026-10", -4],
      ["2026-11", NaN],
      ["2026-10"],
      [],
      "2026-10" as unknown as [string, number],
    ])!;
    expect(chart.points.map((point) => [point.along, point.value])).toEqual([
      [0, 200],
      [1, 400],
      [4, 800],
    ]);
    expect(chart.top).toBe(1000);
    for (const nothing of [
      [],
      [["never", 3]],
      [[2026, 8]],
      null as unknown as [],
      "2026-08" as unknown as [],
    ]) {
      expect(charted(nothing)).toBeNull();
    }
  });

  test("it goes on into another year, and says so", () => {
    const chart = charted([
      ["2026-11", 1480],
      ["2027-02", 1655],
    ])!;
    expect(chart.months).toEqual([
      { name: "Nov", year: 2026 },
      { name: "Dec", year: 2026 },
      { name: "Jan", year: 2027 },
      { name: "Feb", year: 2027 },
    ]);
    expect(chart.years).toBe("2026-27");
    expect(
      charted([
        ["1999-12", 10],
        ["2000-01", 12],
      ])!.years,
    ).toBe("1999-2000");
    expect(chart.points.map((point) => point.along)).toEqual([0, 3]);
  });

  test("one reading is given the month after it to go on to", () => {
    const chart = charted([["2026-12", 800]])!;
    expect(chart.months.map((month) => [month.name, month.year])).toEqual([
      ["Dec", 2026],
      ["Jan", 2027],
    ]);
    expect(chart.points).toEqual([{ along: 0, up: 0.8, value: 800 }]);
  });

  test("whatever is read, the side has a few marks on it, at round numbers, and the highest reading is under the top of it", () => {
    for (const most of [
      0, 0.4, 3, 7, 12, 64, 99, 100, 101, 455, 800, 909, 910, 1000, 1337, 1999, 2000, 2450, 2800,
      9999, 123456,
    ]) {
      const chart = charted([
        ["2026-01", most / 3],
        ["2026-02", most],
      ])!;
      const marks = chart.top / chart.step;
      expect(Number.isInteger(Math.round(marks * 1e6) / 1e6)).toBe(true);
      expect(marks).toBeGreaterThanOrEqual(1);
      expect(marks).toBeLessThanOrEqual(6);
      if (most > 0) {
        expect(marks).toBeGreaterThanOrEqual(3);
        expect(chart.points[1]!.up).toBeLessThanOrEqual(1 / 1.1 + 1e-9);
        expect(chart.points[1]!.up).toBeGreaterThan(0.5);
        // One, two, two and a half or five, times ten to some power.
        const tens = 10 ** Math.floor(Math.log10(chart.step) + 1e-9);
        const lead = chart.step / tens;
        expect([1, 2, 2.5, 5].some((round) => Math.abs(lead - round) < 1e-9)).toBe(true);
      }
    }
  });

  test("the site's own readings make a chart, if it has any", async () => {
    // They are kept in a log that its owner adds to by hand (content/elo.md): with none, there is
    // no chart, and no whiteboard.
    const elo = await loadElo();
    const chart = elo ? charted(elo.readings, elo.goal) : null;
    if (!elo?.readings.length) {
      expect(chart).toBeNull();
      return;
    }
    expect(chart!.points).toHaveLength(elo.readings.length);
    expect(chart!.points.at(-1)!.value).toBe(elo.readings.at(-1)![1]);
  });
});

describe("the whiteboard on the shelf", () => {
  const [wide, tall] = BOARD.size;

  test("it stands on the shelf with its top leant against the wall, not far out of upright", () => {
    expect(BOARD.lean).toBeGreaterThan(0.03);
    expect(BOARD.lean).toBeLessThan(0.15);
    // Its foot is on the shelf and its top is on the wall: it is as tall as that makes it.
    expect(Math.hypot(BOARD.foot, tall * Math.cos(BOARD.lean))).toBeCloseTo(tall, 12);
    expect(BOARD.foot + BOARD.thick).toBeLessThan(SHELF.deep / 2);
    // All of it is over the shelf, and under the ceiling.
    expect(BOARD.x - wide / 2).toBeGreaterThan(SHELF.x - SHELF.wide / 2);
    expect(BOARD.x + wide / 2).toBeLessThan(SHELF.x + SHELF.wide / 2);
    expect(SHELF.top + tall).toBeLessThan(ROOM.height - 0.2);
  });

  test("it is gone up to as a poster is: the middle of its face is where the camera is told it is", () => {
    const board = POSTERS.at(-1)!;
    expect(board.size).toEqual(BOARD.size);
    expect(board.faces).toEqual([0, 0, 1]);
    expect(board.at).toEqual(BOARD.at);
    // Half way up it, on the side of it that faces the room: which is out from the wall by about as
    // much as its foot is.
    expect(board.at[0]).toBe(BOARD.x);
    expect(board.at[1]).toBeGreaterThan(SHELF.top + tall / 2 - 0.003);
    expect(board.at[1]).toBeLessThan(SHELF.top + tall / 2 + 0.003);
    expect(board.at[2] - ROOM.back).toBeGreaterThan(BOARD.thick);
    expect(board.at[2] - ROOM.back).toBeLessThan(BOARD.foot + BOARD.thick);
  });
});
