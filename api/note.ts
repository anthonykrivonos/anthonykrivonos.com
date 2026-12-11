/**
 * The one thing the site asks of a server: the two numbers written on the
 * sticky note in the room, which change too often to be built into it. All of
 * what it does is in `src/tally.ts`.
 *
 * On Vercel a file here is a function, and this one answers at `/api/note`. It
 * runs at the edge, and needs nothing installed. What it has been told is in
 * the project's environment (see docs/room.md): without any of it, it still
 * answers, with what it can find out for itself.
 */
import site from "../data/site.json" with { type: "json" };
import { answer, loginOf, type Told } from "../src/tally.ts";

export const config = { runtime: "edge" };

export default function handler(request: Request): Promise<Response> {
  return answer(request, loginOf(site.links), process.env as Told);
}
