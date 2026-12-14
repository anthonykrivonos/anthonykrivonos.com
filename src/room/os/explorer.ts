/** Explorer: a window onto a folder. Also the little window that shows a picture. */
import { icon } from "../icons.ts";
import { usedSceneControl } from "../analytics.ts";
import { el, escape } from "./dom.ts";
import { pathName, walk, type Entry } from "./files.ts";
import { message } from "./dialogs.ts";
import type { Os } from "./os.ts";
import type { Win } from "./windows.ts";

/**
 * What an entry is called on the screen. Shortcuts drop the extension that makes them shortcuts.
 */
export const shown = (entry: Entry): string => entry.label ?? entry.name.replace(/\.url$/i, "");

/**
 * Opens a folder in a window of its own. `path` leads to it from `root`, which is My Computer
 * unless told otherwise.
 */
export function explorer(os: Os, path: string[] = [], root: Entry = os.root): Win {
  let at = path;
  const win = os.windows.open({
    title: root.name,
    icon: root.icon,
    width: 470,
    height: 300,
    menu: [
      [
        "File",
        () => [
          { label: "&Open", disabled: !picked, action: () => picked && open(picked) },
          "-",
          { label: "&Close", action: () => win.close() },
        ],
      ],
      ["View", () => [{ label: "&Refresh", action: () => show(at) }]],
      [
        "Go",
        () => [
          { label: "&Up One Level", disabled: !at.length, action: () => show(at.slice(0, -1)) },
          "-",
          { label: "&My Computer", action: () => show([]) },
        ],
      ],
      [
        "Help",
        () => [
          {
            label: "&About Explorer",
            action: () =>
              void message(os, {
                title: "About Explorer",
                icon: "computer",
                text: "Explorer\n\nShows what is on this computer's disks.",
              }),
          },
        ],
      ],
    ],
  });
  const bar = el(
    "div",
    "rm-path",
    `<button class="rm-button" type="button">Up</button><span>Address</span><div class="rm-path-box rm-sunken"></div>`,
  );
  const pane = el("div", "rm-pane rm-bars");
  const files = el("div", "rm-files");
  const status = el("div", "rm-bar", `<div class="rm-groove"></div>`);
  pane.append(files);
  win.body.append(bar, pane, status);
  const up = bar.querySelector("button")!;
  const box = bar.querySelector(".rm-path-box")!;
  let picked: Entry | null = null;

  const open = (entry: Entry) => {
    usedSceneControl("desktop_open_file");
    const there = [...at, entry.name];
    // A folder opens in this window; anything else is the system's to open.
    if (entry.children && root === os.root) {
      show(there);
    } else {
      os.open(entry, there);
    }
  };

  function show(next: string[]) {
    const trail = walk(root, next);
    if (!trail) {
      return;
    }
    at = next;
    picked = null;
    const here = trail[trail.length - 1] ?? root;
    win.title = shown(here);
    box.innerHTML = `${icon(here.icon)}<span>${escape(next.length ? pathName(next) : root.name)}</span>`;
    up.disabled = !next.length;
    const entries = here.children ?? [];
    files.replaceChildren(
      ...entries.map((entry) => {
        const item = el(
          "div",
          "rm-file",
          `${icon(entry.icon)}<span>${escape(shown(entry))}</span>`,
        );
        item.title = entry.kind;
        item.addEventListener("click", () => {
          files.querySelector(".rm-selected")?.classList.remove("rm-selected");
          item.classList.add("rm-selected");
          picked = entry;
          status.firstElementChild!.textContent = `${shown(entry)} - ${entry.kind}`;
        });
        item.addEventListener("dblclick", () => open(entry));
        return item;
      }),
    );
    if (!entries.length) {
      files.append(el("div", "rm-empty", "This folder is empty."));
    }
    status.firstElementChild!.textContent = `${entries.length} object(s)`;
    pane.scrollTop = 0;
  }

  up.addEventListener("click", () => show(at.slice(0, -1)));
  pane.addEventListener("click", (event) => {
    if (event.target === pane || event.target === files) {
      files.querySelector(".rm-selected")?.classList.remove("rm-selected");
      picked = null;
    }
  });
  show(at);
  return win;
}

/** Shows a picture in a window of its own. */
export function viewer(os: Os, name: string, source: string): void {
  const win = os.windows.open({
    title: `${name} - Picture Viewer`,
    icon: "picture",
    width: 330,
    height: 330,
    only: `picture:${source}`,
  });
  if (win.body.childElementCount) {
    return;
  }
  const frame = el("div", "rm-picture");
  const image = el("img");
  image.src = source;
  image.alt = name;
  image.draggable = false;
  frame.append(image);
  win.body.append(frame);
}
