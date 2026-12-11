import { describe, expect, test } from "bun:test";
import * as keeper from "../api/book.ts";
import {
  answer,
  apply,
  given,
  memory,
  unkept,
  type Held,
  type Kept,
  type Vault,
} from "../src/guestbook.ts";
import { ACROSS, ALONG, bend, edgeAt, overAt, overFor, turnFor } from "../src/room/book/leaf.ts";
import {
  LIMITS,
  PAGES,
  SHEET,
  UNIT,
  inOrder,
  points,
  reach,
  sound,
  stamp,
  weigh,
  type Stroke,
} from "../src/room/book/strokes.ts";
import { legible, nearer, reading } from "../src/room/flight.ts";
import { NOTEBOOK } from "../src/room/scene/plan.ts";

const { wide: W, long: L } = NOTEBOOK;

/** A sheet laid out, as rows of points: each [across, above the desk, down the page]. */
function laid(turn: number, lead: number, stiff: boolean, right: number, left: number) {
  const position = new Float32Array((ACROSS + 1) * (ALONG + 1) * 3);
  bend(position, turn, lead, stiff, right, left);
  return Array.from({ length: ALONG + 1 }, (_, j) =>
    Array.from({ length: ACROSS + 1 }, (_, i) => {
      const at = (j * (ACROSS + 1) + i) * 3;
      return [position[at]!, position[at + 1]!, position[at + 2]!] as const;
    }),
  );
}

describe("a leaf of the visitors' book, as it is turned", () => {
  const right = NOTEBOOK.onRight(0);
  const left = NOTEBOOK.onLeft(0);

  test("it lies on the right before it is turned and on the left after, as high as the paper is there", () => {
    const before = laid(0, 0, false, right, left);
    const after = laid(1, 0, false, right, left);
    for (const row of before) {
      expect(row[0]![0]).toBe(0);
      expect(row[ACROSS]![0]).toBeCloseTo(W, 6);
      expect(row[ACROSS]![1]).toBeCloseTo(right, 5);
    }
    for (const row of after) {
      expect(row[0]![0]).toBe(0);
      expect(row[ACROSS]![0]).toBeCloseTo(-W, 6);
      expect(row[ACROSS]![1]).toBeCloseTo(left, 5);
    }
    // And it runs from the top of the page to the bottom of it, whatever else it does.
    expect(before[0]![0]![2]).toBeCloseTo(-L / 2, 6);
    expect(before[ALONG]![0]![2]).toBeCloseTo(L / 2, 6);
  });

  test("it is paper, and is as long from its spine to its edge however it is bent", () => {
    for (const turn of [0.05, 0.2, 0.37, 0.5, 0.63, 0.8, 0.95]) {
      for (const lead of [-1, 0, 1]) {
        for (const row of laid(turn, lead, false, 0, 0)) {
          let long = 0;
          for (let i = 1; i <= ACROSS; i++) {
            long += Math.hypot(row[i]![0] - row[i - 1]![0], row[i]![1] - row[i - 1]![1]);
          }
          // Its length along its own curve is the width of a page: but for the little rise of it
          // out of the binding, which is drawn on top.
          expect(Math.abs(long - W)).toBeLessThan(0.0012);
        }
      }
    }
  });

  test("half way over it stands up off the page, and its edge is over the spine or nearly", () => {
    const row = laid(0.5, 0, false, 0, 0)[ALONG / 2]!;
    expect(Math.max(...row.map(([, high]) => high))).toBeGreaterThan(W * 0.6);
    expect(Math.abs(row[ACROSS]![0])).toBeLessThan(W * 0.2);
  });

  test("the end of it that leads is further over than the end that follows", () => {
    const rows = laid(0.4, 1, false, 0, 0);
    const top = rows[0]![ACROSS]!;
    const bottom = rows[ALONG]![ACROSS]!;
    expect(bottom[0]).toBeLessThan(top[0]);
    expect(overAt(0.4, 1, 1)).toBeGreaterThan(overAt(0.4, 1, 0));
    expect(overAt(0.4, -1, 1)).toBeLessThan(overAt(0.4, -1, 0));
    // But both ends start together and land together.
    for (const turn of [0, 1]) {
      for (const along of [0, 0.5, 1]) {
        expect(overAt(turn, 1, along)).toBe(turn);
      }
    }
  });

  test("its foot stays on the leaves it has left until the paper by the spine is clear of them", () => {
    // In a book open near its beginning the paper on the right is a good deal higher than on the
    // left.
    expect(right - left).toBeGreaterThan(0.005);
    for (const turn of [0.1, 0.3, 0.5, 0.65]) {
      expect(laid(turn, 0, false, right, left)[0]![0]![1]).toBeCloseTo(right, 6);
    }
    expect(laid(0.85, 0, false, right, left)[0]![0]![1]).toBeLessThan(right);
  });

  test("where its edge is says how far over it is, and the other way about", () => {
    let before = Infinity;
    for (let over = 0; over <= 1.0001; over += 0.05) {
      const [across] = edgeAt(over);
      expect(across).toBeLessThan(before + 1e-9);
      before = across;
      expect(overFor(across)).toBeCloseTo(Math.min(1, over), 3);
    }
    expect(edgeAt(0)).toEqual([expect.closeTo(W, 6), expect.closeTo(0, 6)]);
    expect(edgeAt(1)[0]).toBeCloseTo(-W, 6);
    for (const turn of [0.1, 0.33, 0.5, 0.8]) {
      for (const lead of [-1, -0.4, 0, 0.7, 1]) {
        for (const along of [0, 0.3, 0.95]) {
          expect(turnFor(overAt(turn, lead, along), lead, along)).toBeCloseTo(turn, 3);
        }
      }
    }
  });

  test("the cover is a board, and what it carries over with it stays on the inside of it all the way", () => {
    const { shut, opened } = NOTEBOOK;
    for (const turn of [0, 0.1, 0.3, 0.5, 0.7, 0.9, 1]) {
      const cover = laid(turn, 0, true, shut, opened)[0]!;
      const leaf = laid(turn, 0, true, NOTEBOOK.onRight(0), NOTEBOOK.onLeft(0))[0]!;
      // A board is straight.
      const [ax, ay] = cover[0]!;
      const [bx, by] = cover[ACROSS]!;
      const long = Math.hypot(bx - ax, by - ay);
      expect(long).toBeCloseTo(W, 6);
      // Which side of the cover the leaf is on: the side that is underneath when the book is shut,
      // and on top when it is open.
      const inward = [(by - ay) / long, -(bx - ax) / long] as const;
      for (const i of [0, ACROSS / 2, ACROSS]) {
        const off =
          (leaf[i]![0] - cover[i]![0]) * inward[0] + (leaf[i]![1] - cover[i]![1]) * inward[1];
        expect(off).toBeGreaterThan(0);
      }
    }
    expect(laid(1, 0, true, shut, opened)[0]![ACROSS]![1]).toBeCloseTo(opened, 6);
    expect(laid(1, 0, true, NOTEBOOK.onRight(2), NOTEBOOK.onLeft(2))[0]![ACROSS]![1]).toBeCloseTo(
      NOTEBOOK.onLeft(2),
      6,
    );
  });
});

describe("the camera over the visitors' book", () => {
  test("it takes in both pages and what lies beside them, from straight above, the right way up", () => {
    const shot = reading(1440, 900);
    expect(shot.position[0]).toBeCloseTo(shot.target[0], 9);
    expect(shot.position[2]).toBeCloseTo(shot.target[2], 9);
    expect(shot.position[1]).toBeGreaterThan(shot.target[1] + 0.3);
    expect(shot.up).toEqual(NOTEBOOK.top);
    const tall = 2 * (shot.position[1] - shot.target[1]) * Math.tan(shot.fov / 2);
    const wide = tall * (1440 / 900);
    expect(tall).toBeGreaterThan(NOTEBOOK.long);
    expect(wide).toBeGreaterThan(NOTEBOOK.frame.right - NOTEBOOK.frame.left);
  });

  test("in a wide window there is nothing nearer to go to, and its pages can be written on from where it is", () => {
    expect(nearer(1440, 900)).toBe(false);
    expect(legible(1440, 900)).toBe(true);
  });

  test("in a narrow one it can come down to one page, with a little of the other left in sight to go to", () => {
    expect(nearer(390, 844)).toBe(true);
    expect(legible(390, 844)).toBe(false);
    const whole = reading(390, 844, 1);
    const page = reading(390, 844, 0, 1);
    const other = reading(390, 844, 0, -1);
    expect(page.position[1]).toBeLessThan(whole.position[1]);
    const tall = 2 * (page.position[1] - page.target[1]) * Math.tan(page.fov / 2);
    const wide = tall * (390 / 844);
    expect(wide).toBeGreaterThan(NOTEBOOK.wide + 0.015);
    expect(wide).toBeLessThan(NOTEBOOK.wide * 1.35);
    // It stands over one page or the other: never over the spine.
    const across = (shot: typeof page) =>
      (shot.target[0] - NOTEBOOK.at[0]) * NOTEBOOK.right[0] +
      (shot.target[2] - NOTEBOOK.at[2]) * NOTEBOOK.right[2];
    expect(across(page)).toBeGreaterThan(NOTEBOOK.wide * 0.3);
    expect(across(other)).toBeCloseTo(-across(page), 9);
    // And never so high as the ceiling, however narrow the window.
    expect(reading(280, 900, 1).position[1]).toBeLessThan(2.4);
  });
});

/**
 * A line, as it is kept: from a point given in millimetres, on through steps given in twentieths of
 * one.
 */
const line = (
  i: number,
  from: [number, number] = [20, 30],
  steps: [number, number][] = [
    [40, 10],
    [35, -12],
    [20, 44],
  ],
  t: "p" | "e" = "p",
): Stroke => ({
  i,
  t,
  d: [from[0] * UNIT, from[1] * UNIT, 60, ...steps.flatMap(([dx, dy]) => [dx, dy, 70])],
});

describe("the pages of the visitors' book", () => {
  test("there are the two sides of each leaf that turns, and the page that is come to after the last of them", () => {
    expect(PAGES).toBe(NOTEBOOK.leaves * 2 + 1);
    expect(PAGES).toBe(11);
  });

  test("the last of them is kept as the rest are, and there is none after it", async () => {
    const vault = memory();
    const last = PAGES - 1;
    const wrote = await answer(
      said({ id: MARK, key: KEY, page: last, add: [line(100)], drop: [] }),
      vault,
      {},
      "203.0.113.7",
      NOW,
    );
    expect(wrote.status).toBe(200);
    expect(
      await (await answer(asked(`page=${last}`), vault, {}, "198.51.100.1", NOW)).json(),
    ).toEqual({ entries: [{ id: MARK, at: NOW, ops: [line(100)] }], full: false });
    expect([...vault.pages.keys()]).toEqual([last]);
    expect(
      (
        await answer(
          said({ id: MARK, key: KEY, page: PAGES, add: [line(200)], drop: [] }),
          vault,
          {},
          "203.0.113.7",
          NOW,
        )
      ).status,
    ).toBe(400);
    expect((await answer(asked(`page=${PAGES}`), vault, {}, "198.51.100.1", NOW)).status).toBe(400);
  });
});

describe("the keeper, as the site sends it to Vercel", () => {
  test("it is given a request and gives back an answer: and where it has been given no store, says there is no book", async () => {
    const had = { token: process.env.BLOB_READ_WRITE_TOKEN, store: process.env.BLOB_STORE_ID };
    delete process.env.BLOB_READ_WRITE_TOKEN;
    delete process.env.BLOB_STORE_ID;
    try {
      expect((await keeper.GET(asked("page=0"))).status).toBe(503);
      expect(
        (await keeper.POST(said({ id: MARK, key: KEY, page: 0, add: [line(1)], drop: [] }))).status,
      ).toBe(503);
    } finally {
      if (had.token !== undefined) {
        process.env.BLOB_READ_WRITE_TOKEN = had.token;
      }
      if (had.store !== undefined) {
        process.env.BLOB_STORE_ID = had.store;
      }
    }
  });

  test("it runs on Node, which what speaks to the store is made for: nothing says it is to run at the edge", () => {
    // A function here that says `config = { runtime: "edge" }` is run at the edge, where there is
    // none of what `@vercel/blob` brings with it. This one says nothing, and is run on Node: where
    // it is known to take a request and give back an answer by being named for what is asked of it,
    // and for nothing else.
    expect(Object.keys(keeper).sort()).toEqual(["GET", "POST"]);
  });

  test("what its files ask for by name is rewritten to what Vercel makes of them", async () => {
    // Vercel turns each file of a function from TypeScript to JavaScript, one for one, and leaves
    // what each asks for as it was written: unless it is told to rewrite it, a file that asks for
    // "./guestbook.ts" asks for something that is no longer there.
    const { compilerOptions } = (await Bun.file(
      new URL("../tsconfig.json", import.meta.url),
    ).json()) as { compilerOptions: Record<string, unknown> };
    expect(compilerOptions.rewriteRelativeImportExtensions).toBe(true);
  });
});

describe("what is written in the book, as it is kept", () => {
  test("a line is its points, each said by how far it is from the one before", () => {
    const drawn = line(
      7,
      [10, 20],
      [
        [20, 0],
        [0, 40],
      ],
    );
    expect([...points(drawn)]).toEqual([
      [10, 20, 0.6],
      [11, 20, 0.7],
      [11, 22, 0.7],
    ]);
    expect(reach(drawn)).toEqual([10, 20, 11, 22]);
    expect(weigh([drawn, drawn])).toBe(18);
    expect(sound(drawn)).toBe(true);
  });

  test("nothing is taken for a line that could not be one", () => {
    const good = line(5);
    for (const bad of [
      null,
      3,
      "line",
      [],
      {},
      { ...good, i: 0 },
      { ...good, i: 1.5 },
      { ...good, i: "5" },
      { ...good, t: "x" },
      { ...good, d: "1,2,3" },
      { ...good, d: [] },
      { ...good, d: [1, 2] },
      { ...good, d: [1, 2, 3, 4] },
      { ...good, d: [1, 2, 101] },
      { ...good, d: [1, 2, -1] },
      { ...good, d: [1.5, 2, 50] },
      { ...good, d: [1, NaN, 50] },
      // Off the page, at once or by degrees.
      { ...good, d: [(SHEET.wide + 5) * UNIT, 10, 50] },
      { ...good, d: [10, -5 * UNIT, 50] },
      { ...good, d: [100, 100, 50, 0, (SHEET.long + 5) * UNIT, 50] },
      // And longer than a line may be.
      {
        ...good,
        d: Array.from({ length: (LIMITS.points + 1) * 3 }, (_, k) =>
          k % 3 === 2 ? 50 : k < 3 ? 100 : 0,
        ),
      },
    ]) {
      expect(sound(bad)).toBe(false);
    }
    // A hand runs a little off the edge of a page, and that is let pass.
    expect(sound({ ...good, d: [-2 * UNIT, (SHEET.long + 2) * UNIT, 50] })).toBe(true);
  });

  test("each has a number that says when it was made, and no two made one after the other share one", () => {
    const first = stamp(1_800_000_000_000);
    const again = stamp(1_800_000_000_000, first);
    const later = stamp(1_800_000_000_500, again);
    expect(Number.isSafeInteger(first)).toBe(true);
    expect(again).toBeGreaterThan(first);
    expect(later).toBeGreaterThan(again);
    // A clock that has gone back does not put a line before the one it was drawn after.
    expect(stamp(1_700_000_000_000, later)).toBe(later + 1);
    expect(inOrder([line(30), line(10), line(20)]).map((op) => op.i)).toEqual([10, 20, 30]);
  });
});

const MARK = "0123456789abcdef";
const KEY = "00112233445566778899aabbccddeeff";
const OTHER = "fedcba9876543210";
const OTHERS = "ffeeddccbbaa99887766554433221100";
const NOW = Date.UTC(2026, 11, 11, 12);
const said = (body: unknown) =>
  new Request("https://site.example/api/book", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const asked = (query: string, key?: string) =>
  new Request(
    `https://site.example/api/book?${query}`,
    key ? { headers: { authorization: `Bearer ${key}` } } : undefined,
  );
/** A place to keep the book that keeps count of how often it is read and written. */
function counted(inner: Vault & { pages: Map<number, string> } = memory()) {
  const count = { read: 0, written: 0 };
  const vault: Vault = {
    read: (page) => {
      count.read++;
      return inner.read(page);
    },
    write: async (page, body, tag) => {
      const done = await inner.write(page, body, tag);
      if (done) {
        count.written++;
      }
      return done;
    },
  };
  return { vault, count, pages: inner.pages };
}
const kept = (pages: Map<number, string>, page: number) =>
  JSON.parse(pages.get(page) ?? `{"v":1,"entries":[]}`) as Kept;

describe("the keeper of the visitors' book", () => {
  test("a page nobody has written on is given out empty, and a page there is none of is not given out", async () => {
    const { vault } = counted();
    const response = await answer(asked("page=3"), vault, {}, "1.1.1.1", NOW);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ entries: [], full: false });
    // It may be remembered for a moment by whatever stands between: unless it is asked for by one
    // who has just written.
    expect(response.headers.get("cache-control")).toContain("s-maxage=");
    expect(
      (await answer(asked("page=3&fresh=abc"), vault, {}, "1.1.1.1", NOW)).headers.get(
        "cache-control",
      ),
    ).toBe("no-store");
    for (const query of ["", "page=", "page=-1", `page=${PAGES}`, "page=1.5", "page=two"]) {
      expect((await answer(asked(query), vault, {}, "1.1.1.1", NOW)).status).toBe(400);
    }
  });

  test("what a visitor writes is kept, and given out to anyone: with nothing of who they are but the mark they chose", async () => {
    const { vault, pages } = counted();
    const response = await answer(
      said({ id: MARK, key: KEY, page: 2, add: [line(100), line(200)], drop: [] }),
      vault,
      {},
      "203.0.113.7",
      NOW,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, full: false });
    const out = await (await answer(asked("page=2"), vault, {}, "198.51.100.1", NOW + 1000)).text();
    expect(JSON.parse(out)).toEqual({
      entries: [{ id: MARK, at: NOW, ops: [line(100), line(200)] }],
      full: false,
    });
    // Not where they wrote from, nor their key, nor anything made from it.
    for (const secret of ["203.0.113.7", KEY, "lock", "ips", "seen"]) {
      expect(out).not.toContain(secret);
    }
    // Those are kept, where only the keeper can see them: the key scrambled, so that not even the
    // keeper has it.
    const [entry] = kept(pages, 2).entries as [Held];
    expect(entry.ips).toEqual(["203.0.113.7"]);
    expect(entry.seen).toBe(NOW);
    expect(entry.lock).toMatch(/^[0-9a-f]{32}$/);
    expect(pages.get(2)).not.toContain(KEY);
    // The other pages have nothing on them.
    expect(pages.size).toBe(1);
  });

  test("the same thing said twice is done once, and the second time nothing is put back", async () => {
    const { vault, count, pages } = counted();
    const body = { id: MARK, key: KEY, page: 0, add: [line(100)], drop: [] };
    expect((await answer(said(body), vault, {}, "1.1.1.1", NOW)).status).toBe(200);
    expect((await answer(said(body), vault, {}, "1.1.1.1", NOW + 5000)).status).toBe(200);
    expect(count.written).toBe(1);
    expect(kept(pages, 0).entries[0]!.ops).toEqual([line(100)]);
    // More of it is added to what is there, in the order it was drawn, whatever order it arrives
    // in.
    await answer(
      said({ ...body, add: [line(300), line(100), line(200)] }),
      vault,
      {},
      "1.1.1.1",
      NOW + 9000,
    );
    expect(kept(pages, 0).entries[0]!.ops.map((op) => op.i)).toEqual([100, 200, 300]);
    expect(count.written).toBe(2);
  });

  test("a line is taken back by its number, by whoever drew it and by nobody else", async () => {
    const { vault, pages } = counted();
    await answer(
      said({
        id: MARK,
        key: KEY,
        page: 1,
        add: [line(100), line(200), line(300, [50, 50], [[10, 10]], "e")],
        drop: [],
      }),
      vault,
      {},
      "1.1.1.1",
      NOW,
    );
    // With the wrong key the mark is somebody else's, and nothing of theirs is touched.
    expect(
      (
        await answer(
          said({ id: MARK, key: OTHERS, page: 1, add: [], drop: [100] }),
          vault,
          {},
          "2.2.2.2",
          NOW,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await answer(
          said({ id: MARK, key: OTHERS, page: 1, add: [line(400)], drop: [] }),
          vault,
          {},
          "2.2.2.2",
          NOW,
        )
      ).status,
    ).toBe(403);
    // Another visitor's taking back takes back only their own: of which there is none.
    expect(
      (
        await answer(
          said({ id: OTHER, key: OTHERS, page: 1, add: [], drop: [100, 200] }),
          vault,
          {},
          "2.2.2.2",
          NOW,
        )
      ).status,
    ).toBe(200);
    expect(kept(pages, 1).entries[0]!.ops.map((op) => op.i)).toEqual([100, 200, 300]);
    expect(
      (
        await answer(
          said({ id: MARK, key: KEY, page: 1, add: [], drop: [200] }),
          vault,
          {},
          "1.1.1.1",
          NOW,
        )
      ).status,
    ).toBe(200);
    expect(kept(pages, 1).entries[0]!.ops.map((op) => op.i)).toEqual([100, 300]);
    // A hand that has taken back every line it drew has left the page: what it rubbed out is
    // nothing without them.
    await answer(
      said({ id: MARK, key: KEY, page: 1, add: [], drop: [100] }),
      vault,
      {},
      "1.1.1.1",
      NOW,
    );
    expect(kept(pages, 1).entries).toEqual([]);
  });

  test("it remembers where each hand wrote from, the latest places, and when it was last there", async () => {
    const { vault, pages } = counted();
    for (let i = 0; i < 11; i++) {
      await answer(
        said({ id: MARK, key: KEY, page: 0, add: [line(100 + i)], drop: [] }),
        vault,
        {},
        `10.0.0.${i}`,
        NOW + i * 1000,
      );
    }
    const [entry] = kept(pages, 0).entries as [Held];
    expect(entry.ips).toEqual([
      "10.0.0.3",
      "10.0.0.4",
      "10.0.0.5",
      "10.0.0.6",
      "10.0.0.7",
      "10.0.0.8",
      "10.0.0.9",
      "10.0.0.10",
    ]);
    expect(entry.at).toBe(NOW);
    expect(entry.seen).toBe(NOW + 10_000);
  });

  test("two who write at once both have what they wrote kept", async () => {
    // Somebody else gets in between the reading of the page and the putting of it back, the first
    // time it is tried.
    const inner = memory();
    let meddled = false;
    const vault: Vault = {
      read: (page) => inner.read(page),
      async write(page, body, tag) {
        if (!meddled) {
          meddled = true;
          await answer(
            said({ id: OTHER, key: OTHERS, page, add: [line(50)], drop: [] }),
            inner,
            {},
            "9.9.9.9",
            NOW,
          );
        }
        return inner.write(page, body, tag);
      },
    };
    expect(
      (
        await answer(
          said({ id: MARK, key: KEY, page: 4, add: [line(100)], drop: [] }),
          vault,
          {},
          "1.1.1.1",
          NOW,
        )
      ).status,
    ).toBe(200);
    expect(kept(inner.pages, 4).entries.map((entry) => [entry.id, entry.ops.length])).toEqual([
      [OTHER, 1],
      [MARK, 1],
    ]);
  });

  test("a page takes only so much, from one hand, from one place, and altogether", async () => {
    // What one hand may put on a page.
    const long = (i: number, count: number): Stroke => ({
      i,
      t: "p",
      d: [
        100,
        100,
        50,
        ...Array.from({ length: (count - 1) * 3 }, (_, k) =>
          k % 3 === 2 ? 50 : k % 6 < 3 ? 1 : -1,
        ),
      ],
    });
    const heavy = Array.from(
      { length: Math.ceil(LIMITS.weight / (LIMITS.points * 3)) + 1 },
      (_, i) => long(1000 + i, LIMITS.points),
    );
    const { vault, pages } = counted();
    const sent = async (ops: Stroke[], id = MARK, key = KEY, from = "1.1.1.1") => {
      let last = 200;
      for (let i = 0; i < ops.length && last === 200; i += 8) {
        last = (
          await answer(
            said({ id, key, page: 0, add: ops.slice(i, i + 8), drop: [] }),
            vault,
            {},
            from,
            NOW + i,
          )
        ).status;
      }
      return last;
    };
    expect(await sent(heavy)).toBe(413);
    expect(weigh(kept(pages, 0).entries[0]!.ops)).toBeLessThanOrEqual(LIMITS.weight);
    // Taking some of it back makes room again.
    const before = kept(pages, 0).entries[0]!.ops.length;
    expect(
      (
        await answer(
          said({ id: MARK, key: KEY, page: 0, add: [], drop: [1000, 1001] }),
          vault,
          {},
          "1.1.1.1",
          NOW,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await answer(
          said({ id: MARK, key: KEY, page: 0, add: [long(5000, 100)], drop: [] }),
          vault,
          {},
          "1.1.1.1",
          NOW,
        )
      ).status,
    ).toBe(200);
    expect(kept(pages, 0).entries[0]!.ops.length).toBe(before - 1);

    // What may be on a page altogether: after which it says it is full, and is.
    const full: Kept = { v: 1, entries: [] };
    for (
      let n = 0;
      weigh(full.entries.flatMap((entry) => entry.ops)) < LIMITS.page - LIMITS.points * 3;
      n++
    ) {
      full.entries.push({
        id: n.toString(16).padStart(16, "0"),
        at: NOW,
        seen: NOW,
        lock: "x",
        ips: [`172.16.${n >> 8}.${n & 255}`],
        ops: Array.from({ length: 10 }, (_, i) => long(i + 1, LIMITS.points)),
      });
    }
    expect(given(full).full).toBe(true);
    const more = apply(
      full,
      {
        id: MARK,
        key: KEY,
        admin: null,
        page: 0,
        add: [long(9, LIMITS.points)],
        drop: [],
        wipe: false,
      },
      "lock",
      "1.2.3.4",
      NOW,
    );
    expect(more).toEqual({ status: 413, why: expect.any(String) as string });
  });

  test("not more than a few hands on a page from one place", async () => {
    const { vault, pages } = counted();
    let refused = 0;
    for (let n = 0; n < 16; n++) {
      const status = (
        await answer(
          said({
            id: n.toString(16).padStart(16, "a"),
            key: KEY,
            page: 6,
            add: [line(100)],
            drop: [],
          }),
          vault,
          {},
          "192.0.2.44",
          NOW + n,
        )
      ).status;
      if (status === 413) {
        refused++;
      } else {
        expect(status).toBe(200);
      }
    }
    expect(refused).toBe(4);
    expect(kept(pages, 6).entries.length).toBe(12);
    // From somewhere else there is still room.
    expect(
      (
        await answer(
          said({ id: OTHER, key: OTHERS, page: 6, add: [line(100)], drop: [] }),
          vault,
          {},
          "192.0.2.45",
          NOW,
        )
      ).status,
    ).toBe(200);
  });

  test("whoever the book belongs to can rub out anybody's writing, take a hand off a page, and see where it wrote from", async () => {
    const { vault, pages } = counted();
    const told = { BOOK_ADMIN_KEY: "the owner's key" };
    await answer(
      said({ id: MARK, key: KEY, page: 5, add: [line(100), line(200)], drop: [] }),
      vault,
      told,
      "203.0.113.9",
      NOW,
    );
    await answer(
      said({ id: OTHER, key: OTHERS, page: 5, add: [line(150)], drop: [] }),
      vault,
      told,
      "198.51.100.3",
      NOW,
    );
    // A rubbing put in among what somebody else did: and a line of theirs taken out.
    const rubbing = line(300, [20, 30], [[60, 0]], "e");
    expect(
      (
        await answer(
          said({ admin: "the owner's key", id: MARK, page: 5, add: [rubbing], drop: [200] }),
          vault,
          told,
          "10.1.1.1",
          NOW + 60_000,
        )
      ).status,
    ).toBe(200);
    const [theirs] = kept(pages, 5).entries as [Held];
    expect(theirs.ops).toEqual([line(100), rubbing]);
    // It is still theirs, and was last touched by them, from where they were.
    expect(theirs.ips).toEqual(["203.0.113.9"]);
    expect(theirs.seen).toBe(NOW);
    // The owner's key puts nothing on a page under a mark that had nothing there.
    await answer(
      said({ admin: "the owner's key", id: "1111111111111111", page: 5, add: [rubbing], drop: [] }),
      vault,
      told,
      "10.1.1.1",
      NOW,
    );
    expect(kept(pages, 5).entries.length).toBe(2);
    // Everything that is kept is shown to them, but the scrambled keys, which are nobody's
    // business.
    const seen = await answer(asked("page=5", "the owner's key"), vault, told, "10.1.1.1", NOW);
    expect(seen.headers.get("cache-control")).toBe("no-store");
    const all = await seen.text();
    expect(all).toContain("203.0.113.9");
    expect(all).toContain("198.51.100.3");
    expect(all).not.toContain("lock");
    // And a whole hand can be taken off a page.
    expect(
      (
        await answer(
          said({ admin: "the owner's key", id: OTHER, page: 5, wipe: true }),
          vault,
          told,
          "10.1.1.1",
          NOW,
        )
      ).status,
    ).toBe(200);
    expect(kept(pages, 5).entries.map((entry) => entry.id)).toEqual([MARK]);
  });

  test("nobody else can, whatever key they show: and where the book has been given no key, nobody at all", async () => {
    const { vault, pages } = counted();
    await answer(
      said({ id: MARK, key: KEY, page: 5, add: [line(100)], drop: [] }),
      vault,
      {},
      "203.0.113.9",
      NOW,
    );
    for (const told of [{}, { BOOK_ADMIN_KEY: "" }, { BOOK_ADMIN_KEY: "the owner's key" }]) {
      for (const shown of [
        "",
        "undefined",
        "the owner's key!",
        "the owner's ke",
        "THE OWNER'S KEY",
        KEY,
      ]) {
        expect(
          (
            await answer(
              said({ admin: shown, id: MARK, page: 5, wipe: true }),
              vault,
              told,
              "10.1.1.1",
              NOW,
            )
          ).status,
        ).toBe(403);
        if (shown) {
          expect((await answer(asked("page=5", shown), vault, told, "10.1.1.1", NOW)).status).toBe(
            403,
          );
        }
      }
    }
    expect(kept(pages, 5).entries.length).toBe(1);
  });

  test("what cannot be read is refused, and so is too much at once", async () => {
    const { vault, count } = counted();
    const post = (body: string) =>
      answer(
        new Request("https://site.example/api/book", { method: "POST", body }),
        vault,
        {},
        "1.1.1.1",
        NOW,
      );
    for (const body of [
      "",
      "{",
      "null",
      "[]",
      JSON.stringify({ id: "short", key: KEY, page: 0, add: [line(1)] }),
      JSON.stringify({ id: MARK, key: "short", page: 0, add: [line(1)] }),
      JSON.stringify({ id: MARK, key: KEY, page: PAGES, add: [line(1)] }),
      JSON.stringify({ id: MARK, key: KEY, page: 0, add: [{ i: 1, t: "p", d: [1, 2] }] }),
      JSON.stringify({ id: MARK, key: KEY, page: 0, add: "all of it" }),
      JSON.stringify({ id: MARK, key: KEY, page: 0, add: [], drop: ["first"] }),
      JSON.stringify({
        id: MARK,
        key: KEY,
        page: 0,
        add: Array.from({ length: 65 }, (_, i) => line(i + 1)),
      }),
    ]) {
      expect((await post(body)).status).toBe(400);
    }
    expect((await post(`{"pad":"${"x".repeat(500_000)}"}`)).status).toBe(413);
    expect(
      (
        await answer(
          new Request("https://site.example/api/book", { method: "DELETE" }),
          vault,
          {},
          "1.1.1.1",
          NOW,
        )
      ).status,
    ).toBe(405);
    expect(count.written).toBe(0);
  });

  test("one place is not let write faster than a hand does", async () => {
    const { vault } = counted();
    const statuses: number[] = [];
    for (let n = 0; n < 60; n++) {
      statuses.push(
        (
          await answer(
            said({ id: MARK, key: KEY, page: 8, add: [line(100 + n)], drop: [] }),
            vault,
            {},
            "198.18.0.1",
            NOW + n * 100,
          )
        ).status,
      );
    }
    expect(statuses.filter((status) => status === 429).length).toBe(20);
    // A minute later it may again: and anywhere else could all along.
    expect(
      (
        await answer(
          said({ id: MARK, key: KEY, page: 8, add: [line(999)], drop: [] }),
          vault,
          {},
          "198.18.0.1",
          NOW + 70_000,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await answer(
          said({ id: OTHER, key: OTHERS, page: 8, add: [line(1)], drop: [] }),
          vault,
          {},
          "198.18.0.2",
          NOW + 200,
        )
      ).status,
    ).toBe(200);
  });

  test("where the book is kept nowhere there is no book, and where it cannot be reached it says so", async () => {
    expect((await answer(asked("page=0"), null, {}, "1.1.1.1", NOW)).status).toBe(503);
    expect(
      (
        await answer(
          said({ id: MARK, key: KEY, page: 0, add: [line(1)], drop: [] }),
          null,
          {},
          "1.1.1.1",
          NOW,
        )
      ).status,
    ).toBe(503);
    const broken: Vault = {
      read: async () => {
        throw new Error("the store is down");
      },
      write: async () => false,
    };
    const error = console.error;
    console.error = () => {
      // What would be logged is the failure that is asked for here.
    };
    try {
      expect((await answer(asked("page=0"), broken, {}, "1.1.1.1", NOW)).status).toBe(500);
    } finally {
      console.error = error;
    }
    // What is kept but cannot be read is an empty page, and not the end of the book.
    expect(unkept("not a page")).toEqual({ v: 1, entries: [] });
    expect(unkept(null)).toEqual({ v: 1, entries: [] });
  });
});
