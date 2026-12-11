import { beforeEach, describe, expect, test } from "bun:test";
import { jotted } from "../src/room/scene/jotted.ts";
import { answer, commits, forget, loginOf, visitors, welcome, type Told } from "../src/tally.ts";
import { COMES_ON, GOES_OUT, LIT, OUT, thrown, tube } from "../src/room/tube.ts";

/** A server that is asked things, and answers as it has been told to: what it was asked is kept. */
function asked(answers: (url: string, init?: RequestInit) => unknown) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const ask = (url: string, init?: RequestInit): Promise<Response> =>
    new Promise((resolve) => {
      calls.push({ url, init });
      const body = answers(url, init);
      resolve(body === undefined ? new Response("no", { status: 403 }) : Response.json(body));
    });
  return { ask, calls };
}

/** A store that keeps what it is told, as Upstash's does: one command to a request. */
function store() {
  const kept = new Map<string, string>();
  const said = asked((_url, init) => {
    const [verb, key, ...rest] = JSON.parse(init!.body as string) as string[];
    if (verb === "GET") {
      return { result: kept.get(key!) ?? null };
    }
    if (verb === "INCR") {
      kept.set(key!, String(Number(kept.get(key!) ?? 0) + 1));
      return { result: Number(kept.get(key!)) };
    }
    if (verb === "SET") {
      if (rest.includes("NX") && kept.has(key!)) {
        return { result: null };
      }
      kept.set(key!, String(rest[0]));
      return { result: "OK" };
    }
    return undefined;
  });
  return { ...said, kept };
}
const KEPT: Told = { KV_REST_API_URL: "https://store.example", KV_REST_API_TOKEN: "key" };
const NOW = Date.UTC(2026, 11, 10, 17, 30);

describe("what is written on the sticky note", () => {
  const today = new Date(2026, 11, 10, 12);

  test("the date is always on it, said as it is written on a note", () => {
    expect(jotted(today)).toEqual([{ text: "Thu, Dec 10", size: 0.2, at: 0.42, under: true }]);
    expect(jotted(new Date(2027, 0, 1), {})[0]!.text).toBe("Fri, Jan 1");
  });

  test("each number that is known has a line, and a smaller one under it that says what it counts", () => {
    const both = jotted(today, { commits: 92, visitors: 12849 });
    expect(both.map((line) => line.text)).toEqual([
      "Thu, Dec 10",
      "92 commits",
      "this week",
      "12,849 visitors",
      "so far",
    ]);
    // They go down the note in the order they are read, none off the bottom of it, and the labels
    // smaller than what they label.
    for (let i = 1; i < both.length; i++) {
      expect(both[i]!.at).toBeGreaterThan(both[i - 1]!.at);
    }
    expect(both[both.length - 1]!.at).toBeLessThan(0.9);
    expect(both[2]!.size).toBeLessThan(both[1]!.size);
    expect(jotted(today, { commits: 1, visitors: 1 }).map((line) => line.text)).toEqual([
      "Thu, Dec 10",
      "1 commit",
      "this week",
      "1 visitor",
      "so far",
    ]);
  });

  test("what is not known is left off, and a week with nothing in it is said to have had nothing", () => {
    expect(jotted(today, { commits: 7, visitors: null }).map((line) => line.text)).toEqual([
      "Thu, Dec 10",
      "7 commits",
      "this week",
    ]);
    expect(jotted(today, { commits: null, visitors: 40 }).map((line) => line.text)).toEqual([
      "Thu, Dec 10",
      "40 visitors",
      "so far",
    ]);
    expect(jotted(today, { commits: 0 }).map((line) => line.text)).toEqual([
      "Thu, Dec 10",
      "0 commits",
      "this week",
    ]);
    // Nobody having come is nothing to write down: it means only that nobody is counting.
    expect(jotted(today, { visitors: 0 }).map((line) => line.text)).toEqual(["Thu, Dec 10"]);
  });
});

describe("the numbers on it", () => {
  beforeEach(forget);

  test("who to ask GitHub about is read from the site's own link to them there", () => {
    expect(
      loginOf([{ url: "https://linkedin.com/in/someone" }, { url: "https://github.com/some-one" }]),
    ).toBe("some-one");
    expect(loginOf([{ url: "https://github.com/someone/" }])).toBe("someone");
    expect(loginOf([{ url: "https://github.com/someone/a-repository" }])).toBeNull();
    expect(loginOf([])).toBeNull();
  });

  test("without a token, a week's commits are those that can be found in public", async () => {
    const { ask, calls } = asked(() => ({ total_count: 92 }));
    expect(await commits("someone", {}, ask, NOW)).toBe(92);
    expect(calls).toHaveLength(1);
    const url = new URL(calls[0]!.url);
    expect(url.origin + url.pathname).toBe("https://api.github.com/search/commits");
    expect(url.searchParams.get("q")).toBe("author:someone author-date:>=2026-12-03");
    expect(new Headers(calls[0]!.init!.headers).get("authorization")).toBeNull();
  });

  test("with one, they are what GitHub counts as contributed, in public and in private", async () => {
    const { ask, calls } = asked((url) =>
      url.endsWith("/graphql")
        ? {
            data: {
              user: {
                contributionsCollection: {
                  totalCommitContributions: 52,
                  restrictedContributionsCount: 38,
                },
              },
            },
          }
        : undefined,
    );
    expect(await commits("someone", { GITHUB_TOKEN: "secret" }, ask, NOW)).toBe(90);
    expect(calls).toHaveLength(1);
    expect(new Headers(calls[0]!.init!.headers).get("authorization")).toBe("Bearer secret");
    const sent = JSON.parse(calls[0]!.init!.body as string) as {
      variables: { login: string; from: string; to: string };
    };
    expect(sent.variables).toEqual({
      login: "someone",
      from: "2026-12-03T17:30:00.000Z",
      to: "2026-12-10T17:30:00.000Z",
    });
  });

  test("a token GitHub will not take falls back on what is public, and an answer is not asked for twice in a quarter of an hour", async () => {
    const { ask, calls } = asked((url) =>
      url.endsWith("/graphql") ? undefined : { total_count: 12 },
    );
    expect(await commits("someone", { GITHUB_TOKEN: "stale" }, ask, NOW)).toBe(12);
    expect(calls).toHaveLength(2);
    expect(await commits("someone", { GITHUB_TOKEN: "stale" }, ask, NOW + 60_000)).toBe(12);
    expect(calls).toHaveLength(2);
    expect(await commits("someone", { GITHUB_TOKEN: "stale" }, ask, NOW + 16 * 60_000)).toBe(12);
    expect(calls).toHaveLength(4);
  });

  test("when GitHub will not say, what it last said is kept to, and it is asked again in a minute", async () => {
    let refuse = false;
    const { ask, calls } = asked(() => (refuse ? undefined : { total_count: 30 }));
    expect(await commits("someone", {}, ask, NOW)).toBe(30);
    refuse = true;
    expect(await commits("someone", {}, ask, NOW + 16 * 60_000)).toBe(30);
    expect(await commits("someone", {}, ask, NOW + 16 * 60_000 + 30_000)).toBe(30);
    expect(calls).toHaveLength(2);
    expect(await commits("someone", {}, ask, NOW + 18 * 60_000)).toBe(30);
    expect(calls).toHaveLength(3);
    // And when it has never said, nothing is known.
    forget();
    expect(await commits("someone", {}, ask, NOW)).toBeNull();
    expect(
      await commits(
        "someone",
        {},
        () => Promise.reject(new Error("no network")),
        NOW + 20 * 60_000,
      ),
    ).toBeNull();
  });

  test("visitors are not counted where there is nowhere to keep count", async () => {
    const { ask, calls } = asked(() => undefined);
    expect(await visitors({}, ask)).toBeNull();
    expect(await welcome("203.0.113.7", "Mozilla/5.0", {}, ask, NOW)).toBeNull();
    expect(calls).toHaveLength(0);
    // Nor where it cannot be reached.
    expect(await visitors(KEPT, ask)).toBeNull();
    expect(await welcome("203.0.113.7", "Mozilla/5.0", KEPT, ask, NOW)).toBeNull();
  });

  test("a visitor is counted once from any one address in a day, and a machine is not counted at all", async () => {
    const { ask, calls, kept } = store();
    expect(await visitors(KEPT, ask)).toBe(0);
    expect(await welcome("203.0.113.7", "Mozilla/5.0 (Macintosh)", KEPT, ask, NOW)).toBe(1);
    expect(await welcome("203.0.113.7", "Mozilla/5.0 (Macintosh)", KEPT, ask, NOW + 3600_000)).toBe(
      1,
    );
    expect(await welcome("198.51.100.2", "Mozilla/5.0 (iPhone)", KEPT, ask, NOW)).toBe(2);
    for (const machine of [
      "Googlebot/2.1 (+http://www.google.com/bot.html)",
      "curl/8.4.0",
      "Mozilla/5.0 HeadlessChrome/140",
      "",
    ]) {
      expect(await welcome("192.0.2.9", machine, KEPT, ask, NOW)).toBe(2);
    }
    // The next day the same address is someone again.
    expect(
      await welcome("203.0.113.7", "Mozilla/5.0 (Macintosh)", KEPT, ask, NOW + 24 * 3600_000),
    ).toBe(3);
    expect(await visitors(KEPT, ask)).toBe(3);
    // The store is spoken to with its key, and is never told an address: only a mark made from one,
    // which says nothing of it.
    for (const { url, init } of calls) {
      expect(url).toBe("https://store.example");
      expect(new Headers(init!.headers).get("authorization")).toBe("Bearer key");
      expect(init!.body as string).not.toContain("203.0.113.7");
    }
    expect(
      [...kept.keys()]
        .filter((key) => key.startsWith("site:seen:"))
        .every((key) => /^site:seen:[0-9a-f]{24}$/.test(key)),
    ).toBe(true);
  });

  test("the site's one function says both numbers when asked, and counts a visitor when told of one", async () => {
    const { ask, kept } = store();
    kept.set("site:visitors", "41");
    const both = asked((url) => (url === "https://store.example" ? undefined : { total_count: 9 }));
    const all = async (url: string, init?: RequestInit) =>
      url === "https://store.example" ? ask(url, init) : both.ask(url, init);
    const said = await answer(new Request("https://site.example/api/note"), "someone", KEPT, all);
    expect(said.status).toBe(200);
    expect(await said.json()).toEqual({ commits: 9, visitors: 41 });
    // What is said may be kept a while by whatever is between, since neither number changes fast.
    expect(said.headers.get("cache-control")).toContain("s-maxage=600");
    const told = await answer(
      new Request("https://site.example/api/note", {
        method: "POST",
        headers: { "user-agent": "Mozilla/5.0", "x-forwarded-for": "203.0.113.7, 10.0.0.1" },
      }),
      "someone",
      KEPT,
      all,
    );
    expect(await told.json()).toEqual({ visitors: 42 });
    expect(told.headers.get("cache-control")).toBe("no-store");
    expect(
      (
        await answer(
          new Request("https://site.example/api/note", { method: "DELETE" }),
          "someone",
          KEPT,
          all,
        )
      ).status,
    ).toBe(405);
    // Told nothing, and with nobody to ask about, it still answers.
    forget();
    expect(
      await (await answer(new Request("https://site.example/api/note"), null, {}, both.ask)).json(),
    ).toEqual({ commits: null, visitors: null });
  });
});

describe("the monitor's tube, switched off and on", () => {
  test("on it is all there, and off there is none of it", () => {
    expect(tube(1, true)).toBe(LIT);
    expect(tube(1, false)).toBe(LIT);
    expect(tube(0, true)).toBe(OUT);
    expect(tube(0, false)).toBe(OUT);
    expect(thrown(LIT)).toBe(1);
    expect(thrown(OUT)).toBe(0);
    expect(GOES_OUT).toBeLessThan(COMES_ON);
  });

  test("going out, the picture falls into a line, the line draws in to a spot, and the spot dies", () => {
    let before = tube(1, false);
    for (let power = 0.99; power > 0; power -= 0.01) {
      const now = tube(power, false);
      // It only ever gets smaller, each way, and never has no size at all while it can be seen.
      expect(now.tall).toBeLessThanOrEqual(before.tall + 1e-12);
      expect(now.wide).toBeLessThanOrEqual(before.wide + 1e-12);
      expect(now.tall).toBeGreaterThan(0.004);
      expect(now.wide).toBeGreaterThan(0.01);
      before = now;
    }
    // A third of the way out it is a line across the glass, full width and brighter than the
    // picture was.
    const line = tube(0.7, false);
    expect(line.tall).toBeLessThan(0.02);
    expect(line.wide).toBe(1);
    expect(line.bright).toBeGreaterThan(1.5);
    expect(line.hot).toBeGreaterThan(0.7);
    // Two thirds of the way it is a spot; and at the last it has all but gone.
    const spot = tube(0.33, false);
    expect(spot.wide).toBeLessThan(0.03);
    expect(tube(0.02, false).bright).toBeLessThan(0.05);
    // What it throws into the room goes with it: nearly nothing, once it is a line.
    expect(thrown(line)).toBeLessThan(0.03);
  });

  test("coming on, there is nothing while it warms, and then the picture, a little too large, settling as it brightens", () => {
    expect(tube(0.1, true).bright).toBe(0);
    let before = tube(0.12, true);
    for (let power = 0.13; power < 1; power += 0.01) {
      const now = tube(power, true);
      expect(now.bright).toBeGreaterThanOrEqual(before.bright);
      expect(now.wide).toBeLessThanOrEqual(before.wide + 1e-12);
      expect(now.wide).toBe(now.tall);
      expect(now.wide).toBeGreaterThanOrEqual(1);
      expect(now.wide).toBeLessThan(1.05);
      expect(now.hot).toBe(0);
      before = now;
    }
    expect(before.bright).toBeGreaterThan(0.95);
    expect(before.wide).toBeCloseTo(1, 6);
  });
});
