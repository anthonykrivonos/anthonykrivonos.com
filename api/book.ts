/**
 * The visitors' book that lies on the desk in the room: where what is written
 * in it is kept, and asked for. All of what it does is in `src/guestbook.ts`.
 *
 * On Vercel a file here is a function, and this one answers at `/api/book`.
 * The book is kept in a store of blobs, a page to a blob, which nothing but
 * this function can read: so the store has to have been made private, and
 * joined to the project, which gives the function the means to reach it (see
 * docs/room.md). Until it has been, there is no book to ask for, and what a
 * visitor writes stays in their own browser.
 *
 * It runs on Node, and not at the edge as the note's function does: what
 * speaks to the store is made for Node, and brings with it a good deal that
 * there is none of at the edge. It is given a request and gives back an
 * answer, as a function at the edge is; and is named here for each of the two
 * things that are asked of it, which is how Vercel knows to ask it so.
 */
import { BlobPreconditionFailedError, get, put } from "@vercel/blob";
import { answer, type Told, type Vault } from "../src/guestbook.ts";

/**
 * Where a page is kept in the store. The number in the middle is for the day the way pages are kept
 * has to change.
 */
const kept = (page: number) => `book/v1/page-${page}.json`;

const vault: Vault = {
  async read(page) {
    // As it is this moment, and not as some copy of it was a moment ago: it is about to be changed
    // and put back.
    const found = await get(kept(page), { access: "private", useCache: false });
    return found?.statusCode === 200
      ? { body: await new Response(found.stream).text(), tag: found.blob.etag }
      : null;
  },
  async write(page, body, tag) {
    try {
      // Put back only if it is still what was read: or, if there was nothing to read, only if there
      // is still nothing.
      await put(kept(page), body, {
        access: "private",
        addRandomSuffix: false,
        contentType: "application/json",
        cacheControlMaxAge: 60,
        ...(tag ? { ifMatch: tag } : { allowOverwrite: false }),
      });
      return true;
    } catch (error) {
      if (
        error instanceof BlobPreconditionFailedError ||
        (!tag && error instanceof Error && /already exists/i.test(error.message))
      ) {
        return false;
      }
      throw error;
    }
  },
};

function keeper(request: Request): Promise<Response> {
  const told = process.env as Told & { BLOB_READ_WRITE_TOKEN?: string; BLOB_STORE_ID?: string };
  return answer(request, told.BLOB_READ_WRITE_TOKEN || told.BLOB_STORE_ID ? vault : null, told);
}

/**
 * A page is asked for: and something written on one is told of. Nothing else is asked of the book.
 */
export { keeper as GET, keeper as POST };
