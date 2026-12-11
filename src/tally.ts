/**
 * Two numbers the room's sticky note has written on it: how many commits the
 * site's author has made in the past week, as GitHub counts them, and how many
 * people have ever come to the site. Neither can be known when the site is
 * built, so they are asked for when the note is looked at, from `/api/note`,
 * which is this.
 *
 * It runs on the server, and keeps what has to be kept there. A visitor is a
 * browser that has not been here before: the page says so, once, and is
 * believed once a day from any one address. The count is a single number in a
 * small store; nothing about anyone is kept beside it but, for a day, a
 * scrambled mark that an address has been counted.
 *
 * Everything it needs is given to it, so that it can be run anywhere: what the
 * server has been told (`Told`), and the means of asking another server
 * something.
 */

/**
 * What the server has been told, in its environment. All of it is optional: what is missing is done
 * without.
 */
export interface Told {
  /**
   * A GitHub token that can read its owner's contributions: with it, work in private is counted
   * too.
   */
  GITHUB_TOKEN?: string;
  /**
   * Where the count of visitors is kept, and the key to it: a Redis store spoken to over HTTP, as
   * Upstash and Vercel provide.
   */
  KV_REST_API_URL?: string;
  KV_REST_API_TOKEN?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
}

/** What the note is told. Either number is null if it cannot be had. */
export interface Tally {
  commits: number | null;
  visitors: number | null;
}

type Ask = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * How long an answer from GitHub is believed, in milliseconds: its count of a week's work changes
 * slowly.
 */
const BELIEVED = 15 * 60 * 1000;
/** What visitors are counted under in the store. */
const COUNT = "site:visitors";
const WEEK = 7 * 24 * 60 * 60 * 1000;

let remembered: { login: string; commits: number | null; at: number } | null = null;

/** The name someone goes by on GitHub, from a link to their page there. */
export function loginOf(links: { url: string }[]): string | null {
  for (const { url } of links) {
    const found = /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/?$/.exec(url);
    if (found) {
      return found[1]!;
    }
  }
  return null;
}

/**
 * How many commits someone has made in the week up to `now`. With a token, it is what GitHub counts
 * as their contributions by commit, and with those the contributions it will not itemise because
 * they were made in private, which for someone who writes code for a living are commits nearly all.
 * Without one, it is the commits of theirs that can be found in public.
 */
export async function commits(
  login: string,
  told: Told,
  ask: Ask,
  now = Date.now(),
): Promise<number | null> {
  if (remembered && remembered.login === login && now - remembered.at < BELIEVED) {
    return remembered.commits;
  }
  const since = new Date(now - WEEK);
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "site-note",
  };
  let count: number | null = null;
  try {
    if (told.GITHUB_TOKEN) {
      const query = `query($login: String!, $from: DateTime!, $to: DateTime!) { user(login: $login) { contributionsCollection(from: $from, to: $to) { totalCommitContributions restrictedContributionsCount } } }`;
      const response = await ask("https://api.github.com/graphql", {
        method: "POST",
        headers: {
          ...headers,
          Authorization: `Bearer ${told.GITHUB_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          query,
          variables: { login, from: since.toISOString(), to: new Date(now).toISOString() },
        }),
      });
      const made = response.ok
        ? (
            (await response.json()) as {
              data?: {
                user?: {
                  contributionsCollection?: {
                    totalCommitContributions?: number;
                    restrictedContributionsCount?: number;
                  };
                };
              };
            }
          ).data?.user?.contributionsCollection
        : null;
      if (made && typeof made.totalCommitContributions === "number") {
        count = made.totalCommitContributions + (made.restrictedContributionsCount ?? 0);
      }
    }
    if (count === null) {
      const response = await ask(
        `https://api.github.com/search/commits?q=${encodeURIComponent(`author:${login} author-date:>=${since.toISOString().slice(0, 10)}`)}&per_page=1`,
        { headers },
      );
      const found = response.ok
        ? ((await response.json()) as { total_count?: number }).total_count
        : null;
      if (typeof found === "number") {
        count = found;
      }
    }
  } catch {
    /* Then it is not known, and the note says nothing of it. */
  }
  // An answer is kept for a while. A refusal is kept for a minute, and what was last known is said
  // meanwhile.
  const answered = count !== null;
  if (!answered && remembered?.login === login) {
    count = remembered.commits;
  }
  remembered = { login, commits: count, at: answered ? now : now - BELIEVED + 60_000 };
  return count;
}

/**
 * The store the count of visitors is kept in, if the server has been told of one: asked one thing
 * at a time.
 */
function store(told: Told, ask: Ask) {
  const url = told.KV_REST_API_URL ?? told.UPSTASH_REDIS_REST_URL;
  const token = told.KV_REST_API_TOKEN ?? told.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    return null;
  }
  return async (...command: (string | number)[]): Promise<unknown> => {
    const response = await ask(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(command),
    });
    if (!response.ok) {
      throw new Error(`The store answered ${response.status}`);
    }
    return ((await response.json()) as { result?: unknown }).result;
  };
}

const whole = (value: unknown): number | null => {
  const number =
    typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : null;
};

/**
 * How many visitors there have been. Null if nowhere has been given to keep count in, or it cannot
 * be reached.
 */
export async function visitors(told: Told, ask: Ask): Promise<number | null> {
  const kept = store(told, ask);
  if (!kept) {
    return null;
  }
  try {
    return whole(await kept("GET", COUNT)) ?? 0;
  } catch {
    return null;
  }
}

/** What reads pages without being anyone: a crawler, a link preview, a test. */
const NOBODY =
  /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|monitor|curl|wget|python|http-client|facebookexternalhit/i;

/**
 * Counts a visitor who says they are new, and says how many there have been. One is counted from
 * any one address in a day, whatever is said from it, and nothing that announces itself as a
 * machine is counted at all. `address` is where the request came from, and is kept only scrambled,
 * and only for that day.
 */
export async function welcome(
  address: string,
  agent: string,
  told: Told,
  ask: Ask,
  now = Date.now(),
): Promise<number | null> {
  const kept = store(told, ask);
  if (!kept) {
    return null;
  }
  try {
    if (!agent || NOBODY.test(agent)) {
      return whole(await kept("GET", COUNT)) ?? 0;
    }
    const day = new Date(now).toISOString().slice(0, 10);
    const scrambled = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${day}|${address}|${COUNT}`),
    );
    const mark = Array.from(new Uint8Array(scrambled).subarray(0, 12), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    const fresh = await kept("SET", `site:seen:${mark}`, 1, "NX", "EX", 86400);
    return whole(await kept(fresh ? "INCR" : "GET", COUNT)) ?? 0;
  } catch {
    return null;
  }
}

const json = (body: unknown, cache: string) =>
  new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": cache,
      "X-Robots-Tag": "noindex",
    },
  });

/**
 * Answers `/api/note`. Asked plainly, it says both numbers, and the answer may be kept by whatever
 * is between here and the asker for a few minutes. Told of a new visitor, by POST, it counts them,
 * and says how many that makes.
 */
export async function answer(
  request: Request,
  login: string | null,
  told: Told,
  ask: Ask = fetch,
): Promise<Response> {
  if (request.method === "POST") {
    const address =
      (request.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || "unknown";
    return json(
      { visitors: await welcome(address, request.headers.get("user-agent") ?? "", told, ask) },
      "no-store",
    );
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD, POST" } });
  }
  const [made, come] = await Promise.all([
    login ? commits(login, told, ask) : null,
    visitors(told, ask),
  ]);
  return json(
    { commits: made, visitors: come } satisfies Tally,
    "public, max-age=60, s-maxage=600, stale-while-revalidate=86400",
  );
}

/** Forgets what GitHub last said. For tests, which ask it different things. */
export function forget(): void {
  remembered = null;
}
