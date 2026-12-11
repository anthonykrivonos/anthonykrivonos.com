/**
 * The keeper of the visitors' book that lies on the desk in the room: what
 * the site's one function for it does, at `/api/book`.
 *
 * The book has a few pages, and each is kept by itself: who has written on
 * it, each by a mark of their own choosing, and what each of them put there,
 * as lines and rubbings (see `room/book/strokes.ts`). With each visitor's
 * writing is kept when they began, when they were last here, and the
 * addresses they wrote from: which nobody who asks for a page is ever told.
 * Only whoever the book belongs to can ask for those, with a key that is kept
 * in the server's environment.
 *
 * A visitor says what they have done to a page, and not what the page now
 * is: lines and rubbings added, and others taken back. So two of them writing
 * at once lose nothing of each other's, and the same thing said twice is done
 * once. A page is read, changed and put back only if nobody else has put it
 * back meanwhile; and if somebody has, it is read again.
 *
 * Where it is kept is given to it, so that it can be run anywhere: on Vercel,
 * in a store of blobs (`api/book.ts`); at home, in a folder; in a test, in
 * memory.
 */
import {
  LIMITS,
  PAGES,
  inOrder,
  numbered,
  sound,
  weigh,
  type Entry,
  type Leafful,
  type Stroke,
} from "./room/book/strokes.ts";

/** Somewhere a page can be kept: as text, with a tag that changes whenever the text does. */
export interface Vault {
  /** What is kept of a page, and its tag: or null if nothing is. */
  read: (page: number) => Promise<{ body: string; tag: string } | null>;
  /**
   * Keeps a page: if what is kept is still what `tag` was the tag of, or if nothing is and `tag` is
   * null. False if it is not.
   */
  write: (page: number, body: string, tag: string | null) => Promise<boolean>;
}

/** What the server has been told, in its environment. */
export interface Told {
  /**
   * The key of whoever the book belongs to: with it, anybody's writing can be rubbed out, and the
   * addresses it came from can be read. Without one, nobody can.
   */
  BOOK_ADMIN_KEY?: string;
}

/**
 * What is kept of one visitor's writing on a page. `lock` is their key, scrambled: the key itself
 * is never kept.
 */
export interface Held extends Entry {
  lock: string;
  seen: number;
  ips: string[];
}
/** A page as it is kept. */
export interface Kept {
  v: 1;
  entries: Held[];
}

/** How many addresses are remembered for one visitor's writing on a page: the latest. */
const ADDRESSES = 8;
/**
 * How many visitors may write on one page from one address, and how much they may write between
 * them, as a share of what one visitor may.
 */
const SHARED = { entries: 12, weight: 4 };
/**
 * The longest thing a visitor may say at once, in characters; and the most lines and rubbings in
 * it, and numbers to take back.
 */
const SAID = { long: 420_000, add: 64, drop: 512 };
/**
 * How many times in a minute one address may write, as far as one server can tell; and how long a
 * page that nobody has written on since is remembered by whatever stands between the server and a
 * reader, in seconds.
 */
const BRISK = 40;
const REMEMBERED = 20;
/**
 * How many times a page is read again because somebody else has written on it meanwhile, before
 * giving up.
 */
const TRIES = 5;

const MARK = /^[0-9a-f]{16}$/;
const KEY = /^[0-9a-f]{32}$/;

const json = (body: unknown, status = 200, cache = "no-store") =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache },
  });
const refuse = (status: number, why: string) => json({ error: why }, status);

/**
 * A key, scrambled so that it can be told whether another is the same without the key being kept.
 */
async function scramble(key: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`visitors' book:${key}`),
  );
  return Array.from(new Uint8Array(digest).subarray(0, 16), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
/** Whether two strings are the same, taking as long to say so whether or not they are. */
function same(a: string, b: string): boolean {
  let differing = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    differing |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return differing === 0;
}

/**
 * A page as it is kept, from the text it is kept as: or an empty one, if there is none, or it
 * cannot be read.
 */
export function unkept(body: string | null | undefined): Kept {
  try {
    const page = JSON.parse(body ?? "") as Partial<Kept> | null;
    if (page && Array.isArray(page.entries)) {
      return { v: 1, entries: page.entries };
    }
  } catch {
    /* Then there is nothing on it. */
  }
  return { v: 1, entries: [] };
}
const weight = (page: Kept) => page.entries.reduce((sum, entry) => sum + weigh(entry.ops), 0);
/**
 * Whether a page has room on it for more: it is full a little before nothing more will go on it, so
 * that a line begun is a line kept.
 */
const full = (page: Kept) =>
  weight(page) > LIMITS.page - LIMITS.points * 6 || page.entries.length >= LIMITS.entries;
/** A page as it is given out: nothing of who anybody is but the marks they chose. */
export const given = (page: Kept): Leafful => ({
  entries: page.entries.map(({ id, at, ops }) => ({ id, at, ops })),
  full: full(page),
});

/** What a visitor has said they did to a page, if it is something that can have been done. */
interface Said {
  id: string;
  key: string | null;
  admin: string | null;
  page: number;
  add: Stroke[];
  drop: number[];
  wipe: boolean;
}
function heard(body: unknown): Said | null {
  if (typeof body !== "object" || body === null) {
    return null;
  }
  const {
    id,
    key,
    admin,
    page,
    add = [],
    drop = [],
    wipe = false,
  } = body as Record<string, unknown>;
  if (
    typeof id !== "string" ||
    !MARK.test(id) ||
    !Number.isInteger(page) ||
    (page as number) < 0 ||
    (page as number) >= PAGES
  ) {
    return null;
  }
  if (typeof admin !== "string" && (typeof key !== "string" || !KEY.test(key))) {
    return null;
  }
  if (!Array.isArray(add) || add.length > SAID.add || !add.every(sound)) {
    return null;
  }
  if (!Array.isArray(drop) || drop.length > SAID.drop || !drop.every(numbered)) {
    return null;
  }
  return {
    id,
    key: typeof admin === "string" ? null : (key as string),
    admin: typeof admin === "string" ? admin : null,
    page: page as number,
    add,
    drop,
    wipe: wipe === true,
  };
}

/**
 * What became of doing something to a page: the page as it is to be kept, or why it was not done.
 */
type Done = { page: Kept } | { status: number; why: string };

/**
 * Does to a page what a visitor has said they did to it. `lock` is their key, scrambled, or null
 * for whoever the book belongs to, who needs none; `from` is the address they wrote from.
 */
export function apply(
  page: Kept,
  said: Said,
  lock: string | null,
  from: string,
  now: number,
): Done {
  let entry = page.entries.find((each) => each.id === said.id);
  if (lock === null) {
    // Whoever the book belongs to changes what is there, and puts nothing there under anybody's
    // mark that had nothing.
    if (!entry) {
      return { page };
    }
    if (said.wipe) {
      return { page: { v: 1, entries: page.entries.filter((each) => each !== entry) } };
    }
  } else if (entry) {
    if (!same(entry.lock, lock)) {
      return { status: 403, why: "That mark is somebody else's." };
    }
  } else {
    if (!said.add.length) {
      return { page };
    }
    const neighbours = page.entries.filter((each) => each.ips.includes(from));
    if (page.entries.length >= LIMITS.entries || neighbours.length >= SHARED.entries) {
      return { status: 413, why: "The page has no room for another hand." };
    }
    page.entries.push((entry = { id: said.id, at: now, ops: [], lock, seen: now, ips: [] }));
  }
  const taken = new Set(said.drop);
  const have = new Set(entry.ops.map((op) => op.i));
  const more = said.add
    .filter((op) => !have.has(op.i) && !taken.has(op.i))
    .map(({ i, t, d }) => ({ i, t, d }));
  const ops = inOrder([...entry.ops.filter((op) => !taken.has(op.i)), ...more]);
  // Something said twice is done once: and the second time there is nothing to do, and nothing to
  // put back.
  if (!more.length && ops.length === entry.ops.length) {
    return { page };
  }
  if (more.length && lock !== null) {
    // What is added has to go on the page: on what one visitor may put there, on what may come from
    // one address, and on the page.
    const grown = weigh(ops) - weigh(entry.ops);
    const shared = page.entries
      .filter((each) => each !== entry && each.ips.includes(from))
      .reduce((sum, each) => sum + weigh(each.ops), 0);
    if (ops.length > LIMITS.ops || weigh(ops) > LIMITS.weight) {
      return { status: 413, why: "That is all one hand may put on a page." };
    }
    if (shared + weigh(ops) > LIMITS.weight * SHARED.weight) {
      return { status: 413, why: "That is all that may be put on a page from one place." };
    }
    if (grown > 0 && weight(page) + grown > LIMITS.page) {
      return { status: 413, why: "The page is full." };
    }
  }
  entry.ops = ops;
  if (lock !== null) {
    entry.seen = now;
    entry.ips = [...entry.ips.filter((ip) => ip !== from), from].slice(-ADDRESSES);
  }
  // A hand that has taken back every line it drew has left the page: what it rubbed out is nothing
  // without them.
  return {
    page: entry.ops.some((op) => op.t === "p")
      ? page
      : { v: 1, entries: page.entries.filter((each) => each !== entry) },
  };
}

/**
 * How lately each address has written, as far as this server knows: which is not far, since there
 * are many of it, and none of them lasts.
 */
const lately = new Map<string, number[]>();
function brisk(from: string, now: number): boolean {
  const times = (lately.get(from) ?? []).filter((time) => now - time < 60_000);
  times.push(now);
  lately.set(from, times);
  if (lately.size > 5000) {
    for (const [address, seen] of lately) {
      if (now - (seen.at(-1) ?? 0) > 60_000) {
        lately.delete(address);
      }
    }
  }
  return times.length > BRISK;
}

/** Where a request came from, as the servers it came through say. */
export const addressOf = (request: Request): string =>
  request.headers.get("x-real-ip")?.trim() ||
  request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
  "unknown";

/**
 * Answers a request for the book. `vault` is where it is kept, or null if it is kept nowhere, and
 * then there is no book to ask for. `from` is the address the request came from, if whoever calls
 * knows better than the request's own headers say.
 */
export async function answer(
  request: Request,
  vault: Vault | null,
  told: Told,
  from = addressOf(request),
  now = Date.now(),
): Promise<Response> {
  if (!vault) {
    return refuse(503, "The book is kept nowhere yet.");
  }
  const owner = (key: string | null) =>
    !!told.BOOK_ADMIN_KEY && key !== null && same(key, told.BOOK_ADMIN_KEY);
  try {
    if (request.method === "GET" || request.method === "HEAD") {
      const asked = new URL(request.url).searchParams;
      const which = asked.get("page") ?? "";
      const page = Number(which);
      if (!/^\d{1,3}$/.test(which) || page >= PAGES) {
        return refuse(400, "Which page?");
      }
      const kept = unkept((await vault.read(page))?.body);
      // Whoever the book belongs to is shown all that is kept: when each hand was here, and where
      // from.
      const key = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
      if (key !== null) {
        return owner(key)
          ? json({ ...given(kept), entries: kept.entries.map(({ lock: _, ...rest }) => rest) })
          : refuse(403, "That is not the key.");
      }
      // One who has just written asks for the page as it is this moment; the rest may be given it
      // as it was a moment ago.
      return json(
        given(kept),
        200,
        asked.has("fresh")
          ? "no-store"
          : `public, max-age=0, s-maxage=${REMEMBERED}, stale-while-revalidate=${REMEMBERED * 3}`,
      );
    }
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { allow: "GET, POST" } });
    }
    if (Number(request.headers.get("content-length") ?? 0) > SAID.long) {
      return refuse(413, "That is too much to say at once.");
    }
    const text = await request.text();
    if (text.length > SAID.long) {
      return refuse(413, "That is too much to say at once.");
    }
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return refuse(400, "That could not be read.");
    }
    const said = heard(body);
    if (!said) {
      return refuse(400, "That could not be read.");
    }
    if (said.admin !== null && !owner(said.admin)) {
      return refuse(403, "That is not the key.");
    }
    if (said.admin === null && brisk(from, now)) {
      return refuse(429, "Not so fast.");
    }
    const lock = said.key === null ? null : await scramble(said.key);
    for (let attempt = 0; attempt < TRIES; attempt++) {
      const found = await vault.read(said.page);
      const done = apply(unkept(found?.body), said, lock, from, now);
      if ("status" in done) {
        return refuse(done.status, done.why);
      }
      // A page that nothing was done to, because there was nothing to do, is not put back.
      const fresh = JSON.stringify(done.page);
      if (fresh === found?.body || (!found && !done.page.entries.length)) {
        return json({ ok: true, full: full(done.page) });
      }
      if (await vault.write(said.page, fresh, found?.tag ?? null)) {
        return json({ ok: true, full: full(done.page) });
      }
    }
    return refuse(503, "Too many hands on the page at once.");
  } catch (error) {
    console.error("The visitors' book could not be answered for:", error);
    return refuse(500, "The book could not be reached.");
  }
}

/** A place to keep the book that is forgotten when whatever made it is: for trying things out. */
export function memory(): Vault & { pages: Map<number, string> } {
  const pages = new Map<number, string>();
  let version = 0;
  const tags = new Map<number, string>();
  return {
    pages,
    async read(page) {
      return pages.has(page) ? { body: pages.get(page)!, tag: tags.get(page)! } : null;
    },
    async write(page, body, tag) {
      if ((tags.get(page) ?? null) !== tag) {
        return false;
      }
      pages.set(page, body);
      tags.set(page, String(++version));
      return true;
    },
  };
}
