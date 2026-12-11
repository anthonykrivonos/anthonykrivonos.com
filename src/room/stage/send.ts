/**
 * What the room is made of, sent for ahead of its being wanted: nothing is waited for that could
 * have been on its way already.
 */
import { PICTURES, type Sent } from "../pictures.ts";

let sending: Sent | null = null;
/**
 * Sends for everything the room is made of that has not been asked for yet: the rest of its code,
 * which the gate names, and its pictures. The code is fetched and made ready but not run. Returns
 * the pictures, on their way.
 */
export function send(): Sent {
  if (sending) {
    return sending;
  }
  const gate = document.querySelector<HTMLScriptElement>("script[data-room]");
  for (const href of (gate?.dataset.ahead ?? "").split(" ").filter(Boolean)) {
    const link = document.createElement("link");
    link.rel = "modulepreload";
    link.href = href;
    // Marked as the room's, so that it stays when one page is swapped for another.
    link.dataset.room = "ahead";
    document.head.append(link);
  }
  sending = Object.fromEntries(
    Object.values(PICTURES).map((url) => [url, fetch(url).catch(() => null)]),
  );
  return sending;
}
