/**
 * The visitors' book, for whoever it belongs to: what is in it, who wrote it
 * and where from, and the means of taking any of it out.
 *
 *   bun scripts/book.ts                     every page: who has written on it, when, and from where
 *   bun scripts/book.ts 3                   one page, counted from 0
 *   bun scripts/book.ts wipe 3 <mark>       takes all that one hand wrote off a page
 *
 * It asks the site, as the book in the room does, and shows the key that only
 * its owner has: `BOOK_ADMIN_KEY`, which has to be what the site was given.
 * Which site is `BOOK_URL`, or the one that is live.
 *
 * It also keeps the book in a folder, for the site as it is run at home
 * (`scripts/dev.ts`), where there is no store of blobs to keep it in.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import site from "../data/site.json" with { type: "json" };
import type { Held, Vault } from "../src/guestbook.ts";
import { PAGES } from "../src/room/book/strokes.ts";

/**
 * A place to keep the book that is a folder: a page to a file. A page's tag is a mark made from all
 * of its text.
 */
export function folder(path: string): Vault {
  const file = (page: number) => Bun.file(join(path, `page-${page}.json`));
  const tagOf = (body: string) => Bun.hash(body).toString(36);
  return {
    async read(page) {
      if (!(await file(page).exists())) {
        return null;
      }
      const body = await file(page).text();
      return { body, tag: tagOf(body) };
    },
    async write(page, body, tag) {
      const now = (await file(page).exists()) ? tagOf(await file(page).text()) : null;
      if (now !== tag) {
        return false;
      }
      await mkdir(path, { recursive: true });
      await Bun.write(file(page), body);
      return true;
    },
  };
}

if (import.meta.main) {
  const [first, ...rest] = process.argv.slice(2);
  const key = process.env.BOOK_ADMIN_KEY;
  const at = `${(process.env.BOOK_URL ?? site.url).replace(/\/+$/, "")}/api/book`;
  if (!key) {
    console.error(
      "BOOK_ADMIN_KEY is not set: it is the key the site was given, and without it the book says nothing of who wrote in it.",
    );
    process.exit(1);
  }
  const when = (time: number) => new Date(time).toISOString().replace("T", " ").slice(0, 16);
  if (first === "wipe") {
    const [page, mark] = rest;
    if (page === undefined || !mark) {
      console.error("Which page, and whose mark?  bun scripts/book.ts wipe <page> <mark>");
      process.exit(1);
    }
    const response = await fetch(at, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ admin: key, id: mark, page: Number(page), wipe: true }),
    });
    console.log(
      response.ok
        ? `Wiped ${mark} off page ${page}.`
        : `It would not: ${response.status} ${await response.text()}`,
    );
    process.exit(response.ok ? 0 : 1);
  }
  const pages =
    first === undefined ? Array.from({ length: PAGES }, (_, page) => page) : [Number(first)];
  for (const page of pages) {
    const response = await fetch(`${at}?page=${page}`, {
      headers: { authorization: `Bearer ${key}` },
    });
    if (!response.ok) {
      console.error(`Page ${page}: ${response.status} ${await response.text()}`);
      process.exit(1);
    }
    const { entries, full } = (await response.json()) as {
      entries: Omit<Held, "lock">[];
      full: boolean;
    };
    console.log(
      `Page ${page}: ${entries.length} hand${entries.length === 1 ? "" : "s"}${full ? ", and full" : ""}`,
    );
    for (const entry of entries) {
      const lines = entry.ops.filter((op) => op.t === "p").length;
      const rubbings = entry.ops.length - lines;
      console.log(
        `  ${entry.id}  ${when(entry.at)} to ${when(entry.seen)}  ${String(lines).padStart(4)} lines ${String(rubbings).padStart(3)} rubbings  from ${entry.ips.join(", ") || "nowhere"}`,
      );
    }
  }
}
