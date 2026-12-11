/**
 * Where the visitors' book is kept, as the book in the room knows it: the
 * site has one function for it (`api/book.ts`, and `src/guestbook.ts`, which
 * is all of what that does), and this asks it what is on a page, and tells it
 * what its reader has written there.
 *
 * A reader is a browser. It is known to the keeper by a mark it makes up for
 * itself, which everyone may see, and a key that goes with the mark, which it
 * shows to nobody but the keeper: so that what it wrote can be rubbed out
 * from here again, and from nowhere else.
 *
 * What a reader does to a page is told as what it is: lines and rubbings
 * added, each with a number of its own, and lines and rubbings taken back,
 * by their numbers. Telling the same thing twice does no harm, so what has
 * not been heard to arrive is told again; and it is kept in the browser until
 * it has, so that it is there the next time the book is opened whether the
 * keeper could be reached or not.
 *
 * Whoever the book belongs to has a key of their own, kept in the browser
 * they use, and with it their eraser rubs out anybody's writing.
 */
import { PAGES, inOrder, type Entry, type Leafful, type Stroke } from "./strokes.ts";

declare const ROOM_BOOK: string | null | undefined;
/**
 * Where the book is asked for and written to: null if the site keeps none, and then it is kept in
 * the browser and nowhere else.
 */
const KEPT_AT = typeof ROOM_BOOK === "string" ? ROOM_BOOK : null;

/**
 * Where the reader's mark and key are kept; what they have written that has not been heard to
 * arrive; and the key of whoever the book belongs to.
 */
const ME = "room.book.me";
const MINE = "room.book.mine";
const OWNER = "room.book.key";
/**
 * How long after the pencil was last lifted what it wrote is sent, in milliseconds; how long after
 * a failure it is tried again; how long what has been heard of a page is taken to be how it still
 * is; and for how long after writing a reader asks the keeper itself what is in the book, and not
 * whatever stands between them and remembers.
 */
const SETTLES = 2500;
const AGAIN = 9000;
const STALE = 30_000;
const RECENT = 15 * 60_000;
/**
 * The most that is sent at once, in lines and rubbings, and in characters; and the most that can be
 * sent by a page that is being left.
 */
const ATONCE = { ops: 40, weight: 180_000, leaving: 60_000 };

/**
 * What a reader has done to a page that the keeper has not been heard to have: what they added, and
 * the numbers of what they took back.
 */
interface Unsent {
  add: Stroke[];
  drop: number[];
}

const random = (bytes: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
/** What is kept under a name in the browser: whatever it is, which whoever asks has to say. */
const stored = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};
const store = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Then it is remembered until the page is left. */
  }
};

export interface Shelf {
  /** Whether the reader is whoever the book belongs to: whose eraser rubs out anybody's writing. */
  readonly owner: boolean;
  /**
   * Says which pages are about to be looked at: what is on each is asked for, unless it was asked a
   * moment ago.
   */
  want: (pages: number[]) => void;
  /**
   * The reader has drawn a line on a page, or rubbed something out. It is sent a moment after they
   * stop.
   */
  add: (page: number, op: Stroke) => void;
  /**
   * The reader has taken back something they did to a page: the line or the rubbing with this
   * number.
   */
  drop: (page: number, i: number) => void;
  /** Whoever the book belongs to has rubbed out some of what somebody else wrote on a page. */
  amend: (page: number, id: string, op: Stroke) => void;
  /** Whether a page has been heard to have no room on it for more. */
  full: (page: number) => boolean;
  /**
   * Sends whatever is waiting to be sent, now: and if the page is being left, without waiting to
   * hear that it arrived.
   */
  keep: (leaving?: boolean) => void;
}

/**
 * `arrived` is told what is on a page whenever that is heard, or has changed for any reason but the
 * reader's own writing: what others have put there, and what the reader has.
 */
export function createShelf(
  arrived: (page: number, others: Entry[], own: Stroke[]) => void,
): Shelf {
  let me = stored(ME) as { id: string; key: string } | null;
  if (!me || typeof me.id !== "string" || typeof me.key !== "string") {
    store(ME, (me = { id: random(8), key: random(16) }));
  }
  // Whoever the book belongs to can be given their key in the address of the page, once: it is
  // kept, and taken out of the address.
  try {
    const address = new URL(location.href);
    const given = address.searchParams.get("book-key");
    if (given !== null) {
      if (given) {
        localStorage.setItem(OWNER, given);
      } else {
        localStorage.removeItem(OWNER);
      }
      address.searchParams.delete("book-key");
      history.replaceState(history.state, "", address);
    }
  } catch {
    /* Then they are a reader like any other. */
  }
  const owner = (() => {
    try {
      return localStorage.getItem(OWNER);
    } catch {
      return null;
    }
  })();

  const unsent: Unsent[] = Array.from({ length: PAGES }, () => ({ add: [], drop: [] }));
  const saved =
    (stored(MINE) as {
      wrote?: number;
      pages?: Record<string, Partial<Unsent> | null>;
    } | null) ?? {};
  for (const [page, kept] of Object.entries(saved.pages ?? {})) {
    if (unsent[Number(page)] && Array.isArray(kept?.add) && Array.isArray(kept.drop)) {
      unsent[Number(page)] = { add: kept.add, drop: kept.drop };
    }
  }
  let wrote = Number(saved.wrote) || 0;
  /**
   * What the keeper has said is on each page, and when it was last asked; which pages are full; and
   * what whoever the book belongs to has rubbed out of others' writing that is still to be sent.
   */
  const kept: (Entry[] | null)[] = Array.from({ length: PAGES }, () => null);
  const asked: number[] = Array.from({ length: PAGES }, () => -Infinity);
  const filled: boolean[] = Array.from({ length: PAGES }, () => false);
  const amended = Array.from({ length: PAGES }, () => new Map<string, Stroke[]>());
  const asking = new Set<number>();
  const sending = new Set<number>();
  let timer = 0;
  let failed = 0;

  const remember = () =>
    store(MINE, {
      wrote,
      pages: Object.fromEntries(
        unsent
          .map((page, i) => [i, page] as const)
          .filter(([, page]) => page.add.length || page.drop.length),
      ),
    });
  /**
   * Says what is on a page now: what the keeper has, with what the reader has done since laid over
   * it.
   */
  const tell = (page: number) => {
    const entries = kept[page] ?? [];
    const waiting = unsent[page]!;
    const dropped = new Set(waiting.drop);
    const mine = entries.find((entry) => entry.id === me!.id)?.ops ?? [];
    const have = new Set(mine.map((op) => op.i));
    const own = inOrder([
      ...mine.filter((op) => !dropped.has(op.i)),
      ...waiting.add.filter((op) => !have.has(op.i)),
    ]);
    // Each is handed over as a copy: whoever draws them is free to add to what they are given.
    const others = entries
      .filter((entry) => entry.id !== me!.id)
      .map((entry) => ({
        id: entry.id,
        at: entry.at,
        ops: [...entry.ops, ...(amended[page]!.get(entry.id) ?? [])],
      }));
    arrived(page, others, own);
  };

  const ask = async (page: number) => {
    if (!KEPT_AT || asking.has(page)) {
      return;
    }
    asking.add(page);
    asked[page] = Date.now();
    try {
      // One who has just written asks past whatever remembers the answer for a while: or they would
      // not see what they wrote.
      const fresh = Date.now() - wrote < RECENT ? `&fresh=${Date.now().toString(36)}` : "";
      const response = await fetch(`${KEPT_AT}?page=${page}${fresh}`);
      const said = response.ok ? ((await response.json()) as Partial<Leafful> | null) : null;
      if (!said || !Array.isArray(said.entries)) {
        throw new Error(String(response.status));
      }
      kept[page] = said.entries;
      filled[page] = !!said.full;
      tell(page);
    } catch {
      // Then the page is what the reader has of it: and it is asked for again sooner than it would
      // have been.
      asked[page] = Date.now() - STALE * 0.7;
    } finally {
      asking.delete(page);
    }
  };

  const post = (body: string, leaving: boolean) =>
    fetch(KEPT_AT!, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      keepalive: leaving && body.length < ATONCE.leaving,
    });
  const later = (after: number) => {
    clearTimeout(timer);
    timer = window.setTimeout(() => flush(false), after);
  };

  /** Sends what the reader has done to a page, or as much of it as goes at once. */
  const send = async (page: number, leaving: boolean) => {
    if (!KEPT_AT || sending.has(page)) {
      return;
    }
    const waiting = unsent[page]!;
    const edits = [...amended[page]!];
    if (!waiting.add.length && !waiting.drop.length && !edits.length) {
      return;
    }
    sending.add(page);
    let more = false;
    try {
      if (waiting.add.length || waiting.drop.length) {
        const add: Stroke[] = [];
        let weight = 0;
        for (const op of waiting.add) {
          if (
            add.length >= ATONCE.ops ||
            (add.length && weight + op.d.length * 4 > ATONCE.weight)
          ) {
            break;
          }
          add.push(op);
          weight += op.d.length * 4;
        }
        const drop = waiting.drop.slice(0, 400);
        const response = await post(
          JSON.stringify({ id: me!.id, key: me!.key, page, add, drop }),
          leaving,
        );
        const said = (await response.json().catch(() => null)) as { full?: boolean } | null;
        const gone = new Set(add.map((op) => op.i));
        const taken = new Set(drop);
        if (response.ok) {
          // The keeper has it. What the keeper is known to have is brought up to date, without
          // asking for all of it again.
          const entries = kept[page];
          if (entries) {
            let mine = entries.find((entry) => entry.id === me!.id);
            if (!mine && add.length) {
              entries.push((mine = { id: me!.id, at: Date.now(), ops: [] }));
            }
            if (mine) {
              mine.ops = inOrder([
                ...mine.ops.filter((op) => !gone.has(op.i) && !taken.has(op.i)),
                ...add.filter((op) => !taken.has(op.i)),
              ]);
            }
          }
          waiting.add = waiting.add.filter((op) => !gone.has(op.i));
          waiting.drop = waiting.drop.filter((i) => !taken.has(i));
          filled[page] = !!said?.full;
        } else if (response.status === 413) {
          // The page is full, or the reader has written all that one reader may on it: what was
          // sent is not kept.
          filled[page] = true;
          waiting.add = [];
          tell(page);
        } else if (response.status === 403) {
          // The keeper knows this mark by another key. The reader takes a new mark, and what they
          // have written goes under that.
          store(ME, (me = { id: random(8), key: random(16) }));
          more = true;
        } else if (response.status === 400 || response.status === 422) {
          // What was sent will not do, and will do no better sent again.
          waiting.add = waiting.add.filter((op) => !gone.has(op.i));
          waiting.drop = waiting.drop.filter((i) => !taken.has(i));
          tell(page);
        } else {
          // The keeper is not there, or is not well: what was written stays where it is, and is
          // sent again later.
          throw new Error(String(response.status));
        }
        remember();
      }
      // And what whoever the book belongs to has rubbed out of anybody else's writing: each of
      // theirs by itself.
      for (const [id, ops] of edits) {
        const response = await post(
          JSON.stringify({ admin: owner, id, page, add: ops, drop: [] }),
          leaving,
        );
        if (!response.ok && ![400, 403, 413, 422].includes(response.status)) {
          throw new Error(String(response.status));
        }
        const left = (amended[page]!.get(id) ?? []).filter((op) => !ops.includes(op));
        if (left.length) {
          amended[page]!.set(id, left);
        } else {
          amended[page]!.delete(id);
        }
        const theirs = kept[page]?.find((entry) => entry.id === id);
        if (response.ok && theirs) {
          theirs.ops = [...theirs.ops, ...ops];
        }
        // A key that the keeper will not take rubs nothing out: what it seemed to is shown again.
        if (!response.ok) {
          tell(page);
        }
      }
    } catch {
      // Each time it fails it is left longer before it is tried again: a keeper that is not there
      // is not asked all day.
      sending.delete(page);
      later(Math.min(AGAIN * 2 ** failed++, 300_000));
      return;
    }
    failed = 0;
    sending.delete(page);
    if (more || waiting.add.length || waiting.drop.length || amended[page]!.size) {
      later(leaving ? 0 : 200);
    }
  };
  const flush = (leaving: boolean) => {
    clearTimeout(timer);
    timer = 0;
    for (let page = 0; page < PAGES; page++) {
      void send(page, leaving);
    }
  };
  // A page that is left takes what has not been sent with it, unless it is sent first.
  addEventListener("pagehide", () => flush(true));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      flush(true);
    }
  });
  // What was written before and never heard to arrive is sent now.
  if (unsent.some((page) => page.add.length || page.drop.length)) {
    later(SETTLES);
  }

  return {
    owner: !!owner,

    want(pages) {
      for (const page of pages) {
        if (page < 0 || page >= PAGES) {
          continue;
        }
        // What the reader has of it is shown at once, the first time; and the rest when it comes.
        if (asked[page] === -Infinity) {
          asked[page] = -STALE;
          if (unsent[page]!.add.length || !KEPT_AT) {
            tell(page);
          }
        }
        if (Date.now() - asked[page]! > STALE) {
          void ask(page);
        }
      }
    },

    add(page, op) {
      const waiting = unsent[page];
      if (!waiting) {
        return;
      }
      waiting.add.push(op);
      wrote = Date.now();
      remember();
      later(SETTLES);
    },

    drop(page, i) {
      const waiting = unsent[page];
      if (!waiting) {
        return;
      }
      const at = waiting.add.findIndex((op) => op.i === i);
      if (at >= 0) {
        waiting.add.splice(at, 1);
      }
      // It may have been sent, or be on its way: then the keeper is told to take it back.
      if (at < 0 || sending.has(page)) {
        waiting.drop.push(i);
      }
      wrote = Date.now();
      remember();
      later(SETTLES);
    },

    amend(page, id, op) {
      if (!owner || !amended[page]) {
        return;
      }
      amended[page].set(id, [...(amended[page].get(id) ?? []), op]);
      wrote = Date.now();
      later(SETTLES);
    },

    full: (page) => !!filled[page],

    keep(leaving = false) {
      flush(leaving);
    },
  };
}
