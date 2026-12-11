/** Internet Voyager: what the browser window's buttons, menus and address bar do. */
import { BROWSER_NAME } from "../desktop.ts";
import { boxOf, on } from "./dom.ts";
import { ask, message } from "./dialogs.ts";
import { menuBar, type Item } from "./menus.ts";
import { notepad } from "./notepad.ts";
import type { Os } from "./os.ts";
import { Pages, isPage } from "./pages.ts";
import type { Frame } from "./windows.ts";

export interface Voyager {
  /** The browser's window, for the window manager. */
  frame: Frame;
  /** Brings the chrome up to date with the page: its address, and which buttons can be pressed. */
  refresh: () => void;
  /**
   * Shows an address: a page of this site in the window, anything else in a new tab if the visitor
   * agrees.
   */
  open: (address: string) => void;
  /** Puts the address bar back to the page's address if it was being edited. True if it was. */
  revert: () => boolean;
}

export function voyager(os: Os): Voyager {
  const { host, menus, windows } = os;
  const window_ = host.browser;
  const find = (selector: string) => window_.querySelector<HTMLElement>(selector)!;
  const address = window_.querySelector<HTMLInputElement>(".rm-address-url")!;
  const status = find(".rm-status-text");
  const throbber = find(".rm-throbber");
  const tool = (name: string) => find(`[data-tool="${name}"]`);
  let closed = false;

  const frame: Frame = {
    el: window_,
    icon: "globe",
    hidden: false,
    get title() {
      return find(".rm-title-text").textContent;
    },
    get task() {
      return !closed;
    },
    corner: () => ({ x: host.layout.window.x, y: host.layout.window.y }),
    moveTo: (x, y) => host.moveBrowser(x, y),
    minimise() {
      this.hidden = true;
      window_.classList.add("rm-away");
    },
    restore() {
      this.hidden = false;
      closed = false;
      window_.classList.remove("rm-away");
    },
    close() {
      closed = true;
      windows.minimise(frame);
    },
    maximise() {
      // Its maximise button means something else here: it zooms in until the page fills the
      // viewport. The stage sees to that.
    },
  };

  const pages = new Pages(
    host,
    {
      busy(loading) {
        throbber.classList.toggle("rm-busy", loading);
        refresh();
      },
      status(text) {
        status.textContent = text;
      },
    },
    () => refresh(),
  );

  function refresh() {
    if (document.activeElement !== address) {
      address.value = location.href;
    }
    const dim = (name: string, off: boolean) => tool(name).classList.toggle("rm-tool-dim", off);
    dim("back", !pages.canGoBack);
    dim("forward", !pages.canGoForward);
    dim("stop", !pages.busy);
  }

  function open(typed: string) {
    const text = typed.trim();
    if (!text) {
      return;
    }
    windows.focus(frame);
    let url: URL;
    try {
      // A scheme is taken as it is. A bare word, or anything starting with a slash, is a path here.
      // Otherwise it is a host.
      url = /^[a-z][a-z0-9+.-]*:/i.test(text)
        ? new URL(text)
        : text.startsWith("/") || !/^[^/\s]+\.[a-z]{2,}(?:[/:?#]|$)/i.test(text)
          ? new URL(text.startsWith("/") ? text : `/${text}`, location.origin)
          : new URL(`https://${text}`);
    } catch {
      void message(os, {
        title: BROWSER_NAME,
        icon: "warning",
        text: `Cannot find "${text}".\n\nMake sure the address is right, and try again.`,
      });
      return;
    }
    if (url.origin === location.origin && isPage(url)) {
      pages.go(url.href);
    } else {
      os.leave(url.href);
    }
    address.blur();
  }

  /**
   * Finds the next place the page says `text`, selects it and scrolls it into view. False when
   * there is none.
   */
  function findNext(text: string): boolean {
    const needle = text.toLowerCase();
    const selection = getSelection();
    if (!needle || !selection) {
      return false;
    }
    const walker = document.createTreeWalker(host.site, NodeFilter.SHOW_TEXT);
    const from =
      selection.rangeCount && host.site.contains(selection.focusNode)
        ? selection.getRangeAt(0)
        : null;
    let first: Range | null = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const hay = (node.nodeValue ?? "").toLowerCase();
      for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + 1)) {
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + needle.length);
        first ??= range;
        if (!from || range.compareBoundaryPoints(Range.START_TO_END, from) > 0) {
          return select(range);
        }
      }
    }
    // Past the last one, it starts again from the top.
    return first ? select(first) : false;

    function select(range: Range) {
      selection!.removeAllRanges();
      selection!.addRange(range);
      range.startContainer.parentElement?.scrollIntoView({ block: "center" });
      return true;
    }
  }

  async function findOnPage() {
    for (let last = ""; ;) {
      const text = await ask(os, {
        title: "Find",
        icon: "search",
        text: "Find text on this page.",
        label: "Find what:",
        value: last,
        ok: "Find Next",
        only: "find",
      });
      if (!text) {
        return;
      }
      last = text;
      if (!findNext(text)) {
        await message(os, {
          title: BROWSER_NAME,
          icon: "info",
          text: `Finished searching the page.\n\n"${text}" was not found.`,
        });
      }
    }
  }

  function source() {
    notepad(os, { name: "Source", text: async () => (await fetch(location.href)).text() });
  }

  /** Asks for an address, and opens the page at it. */
  async function openTyped() {
    const typed = await ask(os, {
      title: "Open",
      icon: "globe",
      text: "Type the address of a page, and Internet Voyager will open it for you.",
      label: "Open:",
      only: "open",
    });
    if (typed) {
      open(typed);
    }
  }

  const link = (title: string, target: string): Item => ({
    label: title.replace(/&/g, "and"),
    icon: "globe",
    action: () => open(target),
  });
  const favorites = (): Item[] => [
    link(os.site.name, "/"),
    ...os.site.pages.map((page) => link(page.title, page.path)),
    "-",
    ...(os.site.posts.length
      ? [
          {
            label: "Writing",
            icon: "folder" as const,
            items: os.site.posts.map((post) => link(post.title, post.path)),
          },
        ]
      : []),
    ...(os.site.projects.length
      ? [
          {
            label: "Projects",
            icon: "folder" as const,
            items: os.site.projects.map((project) => link(project.title, project.url)),
          },
        ]
      : []),
    ...(os.site.news.length
      ? [
          {
            label: "In the News",
            icon: "folder" as const,
            items: os.site.news.map((item) => link(`${item.outlet}: ${item.title}`, item.url)),
          },
        ]
      : []),
    ...(os.site.links.length
      ? [
          {
            label: "Links",
            icon: "folder" as const,
            items: os.site.links.map((item) => link(item.title, item.url)),
          },
        ]
      : []),
  ];
  const history = (): Item[] => {
    const visited = pages.visited().reverse();
    return visited.map((page) => ({
      label: page.title.replace(/&/g, "and") || page.url,
      checked: page.current,
      icon: "document" as const,
      action: page.visit,
    }));
  };

  const menu: Record<string, () => Item[]> = {
    file: () => [
      { label: "&Open...", action: () => void openTyped() },
      { label: "&Print...", action: () => print() },
      "-",
      { label: "&Close", action: () => frame.close() },
    ],
    edit: () => [
      {
        label: "&Copy",
        // eslint-disable-next-line @typescript-eslint/no-deprecated -- it copies what is selected as the browser itself would, which nothing newer does
        action: () => document.execCommand("copy"),
      },
      { label: "Select &All", action: () => getSelection()?.selectAllChildren(host.site) },
      "-",
      { label: "&Find (on this page)...", action: () => void findOnPage() },
    ],
    view: () => [
      { label: "&Stop", disabled: !pages.busy, action: () => pages.stop() },
      { label: "&Refresh", action: () => pages.reload() },
      "-",
      { label: "Sour&ce", action: source },
      { label: "&Full Screen", action: () => host.toPage() },
    ],
    go: () => [
      { label: "&Back", disabled: !pages.canGoBack, action: () => pages.back() },
      { label: "&Forward", disabled: !pages.canGoForward, action: () => pages.forward() },
      "-",
      { label: "&Home Page", action: () => open("/") },
    ],
    favorites,
    help: () => [
      {
        label: `&About ${BROWSER_NAME}`,
        action: () =>
          void message(os, {
            title: `About ${BROWSER_NAME}`,
            icon: "globe",
            text: `${BROWSER_NAME}\nVersion 4.0\n\nA window onto ${os.site.name}'s site. The page in it is the real one.`,
          }),
      },
    ],
  };
  menuBar(find(".rm-menu"), menus, (name) => menu[name]!());

  const drop = (control: HTMLElement, items: () => Item[]) => menus.toggle(control, items);
  on(window_, "click", "[data-tool]", (button) => {
    if (button.classList.contains("rm-tool-dim")) {
      return;
    }
    switch (button.dataset.tool) {
      case "back":
        pages.back();
        break;
      case "forward":
        pages.forward();
        break;
      case "stop":
        pages.stop();
        break;
      case "refresh":
        pages.reload();
        break;
      case "home":
        open("/");
        break;
      case "search":
        void findOnPage();
        break;
      case "favorites":
        drop(button, favorites);
        break;
      case "history":
        drop(button, history);
        break;
      case "addresses": {
        // The list drops from the whole address box, as wide as it is.
        const box = boxOf(find(".rm-address-box"), host.desk);
        if (menus.from(button)) {
          menus.close();
        } else {
          menus.show(history(), { x: box.x, y: box.y + box.h }, button);
        }
        break;
      }
      default:
        // Not one of the bar's own tools: there is nothing for it to do.
        break;
    }
  });

  address.readOnly = false;
  address.addEventListener("focus", () => address.select());
  address.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      open(address.value);
    }
  });
  address.addEventListener("blur", () => {
    address.value = location.href;
  });

  // The status bar says where a link leads while the pointer is on it.
  let hovered = "";
  host.site.addEventListener("pointerover", (event) => {
    const over = event.target;
    const href =
      (over instanceof Element ? over.closest<HTMLAnchorElement>("a[href]")?.href : null) ?? "";
    if (href === hovered || pages.busy) {
      return;
    }
    hovered = href;
    status.textContent = href ? `Shortcut to ${href}` : "Done";
  });
  host.site.addEventListener("pointerleave", () => {
    hovered = "";
    if (!pages.busy) {
      status.textContent = "Done";
    }
  });

  return {
    frame,
    refresh,
    open,
    revert() {
      if (document.activeElement !== address) {
        return false;
      }
      address.blur();
      return true;
    },
  };
}
