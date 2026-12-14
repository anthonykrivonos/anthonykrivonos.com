/**
 * Moving between the site's pages without leaving the computer. A link to
 * another page would normally load a new document and with it a plain page; here
 * the page is fetched and swapped in where the old one was, so browsing carries
 * on inside the monitor. The address bar and the browser's own history stay
 * true: each page is a real history entry at its real address.
 */
import type { NavigateEvent, Navigation } from "../types.ts";
import type { Host } from "./host.ts";

/**
 * The browser's own account of where it has been and where it is going. A browser that keeps none
 * can still show the computer: a link on it then loads its page the ordinary way, which leaves the
 * room, and there is no going back from here.
 */
const navigation = (globalThis as { navigation?: Navigation }).navigation;

export interface Reporter {
  /** A page is on its way, or has stopped being. */
  busy: (loading: boolean) => void;
  status: (text: string) => void;
}

/**
 * True for addresses that are pages of the site rather than files on it: the same rule its links
 * follow.
 */
export const isPage = (url: URL): boolean => !(url.pathname.split("/").pop() ?? "").includes(".");

const quiet = (result: { finished: Promise<unknown> }) => {
  result.finished.catch(() => {
    // Going nowhere is not a failure: something else was asked for in the meantime.
  });
};

export class Pages {
  /** The history entry whose page is on show. */
  private shown = navigation?.currentEntry?.key ?? "";
  /** What each visited entry was called, and how far down it had been scrolled. */
  private readonly titles = new Map<string, string>([[this.shown, document.title]]);
  private readonly scrolls = new Map<string, number>();
  private loading: AbortController | null = null;
  /** A page is being loaded the ordinary way, so it is not to be caught. */
  private leaving = false;

  constructor(
    private readonly host: Host,
    private readonly report: Reporter,
    private readonly arrived: () => void,
  ) {
    navigation?.addEventListener("navigate", (event) => this.navigate(event as NavigateEvent));
  }

  private get scroll() {
    return this.host.active ? this.host.site.scrollTop : scrollY;
  }
  private set scroll(top: number) {
    if (this.host.active) {
      this.host.site.scrollTop = top;
    } else {
      scrollTo({ top, behavior: "instant" });
    }
  }

  private navigate(event: NavigateEvent) {
    if (
      !navigation ||
      this.leaving ||
      !event.canIntercept ||
      event.hashChange ||
      event.downloadRequest !== null ||
      event.formData
    ) {
      return;
    }
    const url = new URL(event.destination.url);
    if (!isPage(url)) {
      return;
    }
    // With the page at rest, navigation is the browser's own business. The exception is going back
    // or forward between pages that were swapped in here: only this can put the right one on show.
    const within = event.navigationType === "traverse" && event.destination.sameDocument;
    if (!this.host.active && !within) {
      return;
    }
    if (navigation.currentEntry) {
      this.scrolls.set(navigation.currentEntry.key, this.scroll);
    }
    event.intercept({
      scroll: "manual",
      focusReset: "manual",
      handler: () => this.load(url, event),
    });
  }

  private async load(url: URL, event: NavigateEvent) {
    if (!navigation) {
      return;
    }
    const key = navigation.currentEntry?.key ?? "";
    // Returning to the page already on show, as after Stop: there is nothing to fetch.
    if (event.navigationType === "traverse" && key === this.shown) {
      return;
    }
    const stop = new AbortController();
    this.loading = stop;
    const signal = AbortSignal.any([event.signal, stop.signal]);
    this.report.busy(true);
    this.report.status(`Opening page ${url.href}...`);
    try {
      // A page takes a moment to arrive, as pages did; out of the room there is nobody to watch it.
      const pause = this.host.active ? new Promise((resolve) => setTimeout(resolve, 450)) : null;
      const response = await fetch(url, {
        signal,
        cache: event.navigationType === "reload" ? "reload" : "default",
      });
      if (!(response.headers.get("content-type") ?? "").includes("html")) {
        throw new Error("Not a page");
      }
      const next = new DOMParser().parseFromString(await response.text(), "text/html");
      await pause;
      signal.throwIfAborted();
      this.host.showPage(next);
      this.shown = key;
      this.titles.set(key, document.title);
      const mark = url.hash && document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (event.navigationType === "traverse") {
        this.scroll = this.scrolls.get(key) ?? 0;
      } else if (mark) {
        mark.scrollIntoView();
      } else {
        this.scroll = 0;
      }
      this.arrived();
      document.dispatchEvent(new Event("site:page-shown"));
    } catch {
      if (stop.signal.aborted) {
        // Stopped: the address goes back to the page that is still on show.
        if (navigation.currentEntry?.key !== this.shown) {
          quiet(navigation.traverseTo(this.shown));
        }
      } else if (!event.signal.aborted) {
        // It could not be fetched as a page, so it is loaded the ordinary way.
        this.leaving = true;
        location.assign(url.href);
      }
    } finally {
      if (this.loading === stop) {
        this.loading = null;
        this.report.busy(false);
        this.report.status("Done");
      }
    }
  }

  /** The entries that can be reached without leaving: those of this document, in order. */
  private get entries() {
    return navigation?.entries().filter((entry) => entry.sameDocument) ?? [];
  }
  private get index() {
    return this.entries.findIndex((entry) => entry.key === navigation?.currentEntry?.key);
  }

  get canGoBack(): boolean {
    return this.index > 0;
  }
  get canGoForward(): boolean {
    const index = this.index;
    return index >= 0 && index < this.entries.length - 1;
  }
  get busy(): boolean {
    return !!this.loading;
  }

  back(): void {
    if (navigation && this.canGoBack) {
      quiet(navigation.back());
    }
  }
  forward(): void {
    if (navigation && this.canGoForward) {
      quiet(navigation.forward());
    }
  }
  reload(): void {
    if (navigation) {
      quiet(navigation.reload());
    } else {
      location.reload();
    }
  }
  stop(): void {
    this.loading?.abort();
  }
  go(url: string): void {
    if (navigation) {
      quiet(navigation.navigate(url));
    } else {
      location.assign(url);
    }
  }

  /** The pages visited, most recent last. */
  visited(): { title: string; url: string; current: boolean; visit: () => void }[] {
    return this.entries.map((entry) => ({
      title: this.titles.get(entry.key) ?? entry.url ?? "",
      url: entry.url ?? "",
      current: entry.key === navigation?.currentEntry?.key,
      visit: () => {
        if (navigation) {
          quiet(navigation.traverseTo(entry.key));
        }
      },
    }));
  }
}
