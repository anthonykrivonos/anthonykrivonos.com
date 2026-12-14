/**
 * The computer's software: what turns the picture of a desktop into one that
 * works. It is loaded the first time anyone zooms out, and from then on the
 * Start menu opens, windows move, the browser's buttons do what they say, and
 * the programs run.
 *
 * Everything here is ordinary DOM inside the monitor's screen. The one thing it
 * must never do is leave the page unreachable: zooming in always calls
 * `present`, which puts the browser back in front with the page in it.
 */
import { icon } from "../icons.ts";
import { track } from "@vercel/analytics";
import { usedSceneControl } from "../analytics.ts";
import { boxOf, el, escape, on } from "./dom.ts";
import { ask, message } from "./dialogs.ts";
import { explorer, shown, viewer } from "./explorer.ts";
import { COMPUTER, OS_NAME, buildFiles, walk, type Entry } from "./files.ts";
import type { Host, SiteFiles, Software } from "./host.ts";
import { Menus, type Item } from "./menus.ts";
import { mines } from "./mines.ts";
import { notepad } from "./notepad.ts";
import css from "./os.css" with { type: "text" };
import type { Os } from "./os.ts";
import { Power } from "./power.ts";
import { prompt } from "./prompt.ts";
import { voyager } from "./voyager.ts";
import { Windows } from "./windows.ts";

/** The site's content, written in when the site is built. */
declare const ROOM_SITE: SiteFiles | undefined;
const SITE: SiteFiles = (typeof ROOM_SITE === "object" && ROOM_SITE) || {
  name: document.title,
  posts: [],
  pages: [],
  links: [],
  news: [],
  projects: [],
};

const BIN: Entry = { name: "Recycle Bin", icon: "bin", kind: "System Folder", children: [] };

export function createShell(host: Host): Software {
  const style = el("style");
  style.textContent = css;
  style.dataset.room = "style";
  document.head.append(style);
  const desk = host.desk;
  desk.classList.add("rm-live");

  const [first, ...rest] = OS_NAME.split(" ");
  const menus = new Menus(
    desk,
    `<b>${escape(first!)}</b>${escape(rest.join(" "))}`,
    () => host.layout.unit,
  );
  const tasks = desk.querySelector<HTMLElement>(".rm-tasks")!;
  const windows = new Windows(host, menus, () => renderTasks());
  const root = buildFiles(SITE);

  const os: Os = {
    host,
    site: SITE,
    root,
    menus,
    windows,
    run(program, argument) {
      const start = programs[program.toLowerCase()];
      if (!start) {
        return false;
      }
      start(argument);
      return true;
    },
    open(entry, path) {
      const opens = entry.opens;
      if (!opens) {
        if (entry.children) {
          explorer(os, path);
        } else if (entry.text !== undefined) {
          notepad(os, { name: entry.name, text: entry.text, entry });
        }
      } else if ("program" in opens) {
        os.run(opens.program, opens.argument);
      } else if ("page" in opens) {
        os.browse(opens.page);
      } else if ("url" in opens) {
        os.leave(opens.url);
      } else if ("picture" in opens) {
        viewer(os, entry.name, opens.picture);
      } else {
        void retry(shown(entry), opens.error);
      }
    },
    browse: (path) => browser.open(path),
    leave(url) {
      // A page of this site is shown here. Anything else opens in a new tab: this computer has only
      // the one site.
      const target = new URL(url, location.href);
      if (
        target.origin === location.origin &&
        !(target.pathname.split("/").pop() ?? "").includes(".")
      ) {
        browser.open(target.href);
      } else {
        if (
          target.origin === location.origin &&
          (target.pathname === SITE.cv?.pdf || target.pathname === SITE.cv?.text)
        ) {
          track("cv_download", { format: target.pathname === SITE.cv.pdf ? "pdf" : "text" });
        } else {
          usedSceneControl("desktop_external_link");
        }
        window.open(target.href, "_blank", "noopener");
      }
    },
    message: (options) => message(os, options),
  };

  /** An empty drive complains for as long as Retry is pressed. */
  async function retry(title: string, text: string) {
    while (
      (await message(os, { title, icon: "stop", text, buttons: ["Retry", "Cancel"] })) === "Retry"
    ) {
      // It is asked again, and has the same to say.
    }
  }

  const browser = voyager(os);
  windows.adopt(browser.frame);
  const power = new Power(host);

  const file = (path: string[]) => {
    const trail = walk(root, path);
    return trail
      ? { entry: trail[trail.length - 1]!, path: trail.map((entry) => entry.name) }
      : null;
  };
  const openPath = (typed: string) => {
    const found = file(
      typed.replace(/^"|"$/g, "").replace(/\//g, "\\").split("\\").filter(Boolean),
    );
    if (found) {
      os.open(found.entry, found.path);
    }
    return !!found;
  };

  const programs: Record<string, (argument?: string) => void> = {
    voyager: (argument) => {
      track("desktop_app_opened", { app: "voyager" });
      windows.focus(browser.frame);
      if (argument) {
        browser.open(argument);
      }
    },
    notepad: (argument) => {
      const found = argument
        ? file(argument.replace(/\//g, "\\").split("\\").filter(Boolean))
        : null;
      notepad(
        os,
        found?.entry.text !== undefined
          ? { name: found.entry.name, text: found.entry.text, entry: found.entry }
          : undefined,
      );
    },
    command: () => prompt(os),
    mines: () => mines(os),
    explorer: (argument) => {
      if (!argument || !openPath(argument)) {
        explorer(os);
      }
    },
  };
  programs.internet = programs.voyager!;
  programs.cmd = programs.prompt = programs.command!;
  programs.minesweeper = programs.mines!;

  async function run() {
    const typed = await ask(os, {
      title: "Run",
      icon: "run",
      text: "Type the name of a program, folder, document, or Internet address, and it will be opened for you.",
      label: "Open:",
      only: "run",
    });
    const text = typed?.trim();
    if (!text) {
      return;
    }
    const [name = "", ...parts] = text.split(/\s+/);
    if (os.run(name.replace(/\.(exe|com)$/i, ""), parts.join(" ") || undefined) || openPath(text)) {
      return;
    }
    if (/^(https?:\/\/|www\.|\/)|\.[a-z]{2,}(\/|$)/i.test(text)) {
      browser.open(text);
    } else {
      void message(os, {
        title: text,
        icon: "stop",
        text: `Cannot find the file '${text}' (or one of its components).\n\nMake sure the path and filename are correct.`,
      });
    }
  }

  function shutDown() {
    const win = windows.open({
      title: `Shut Down ${OS_NAME}`,
      icon: "power",
      width: 300,
      height: 0,
      dialog: true,
      only: "shutdown",
    });
    if (win.body.childElementCount) {
      return;
    }
    win.body.style.height = "";
    const panel = el(
      "div",
      "rm-dialog",
      `<div class="rm-dialog-row">${icon("power")}<div class="rm-dialog-text"><p>What do you want the computer to do?</p>
      <label><input type="radio" name="rm-power" value="off" checked><span><u>S</u>hut down</span></label>
      <label><input type="radio" name="rm-power" value="restart"><span><u>R</u>estart</span></label></div></div>
      <div class="rm-dialog-buttons"><button class="rm-button rm-default" type="button">OK</button><button class="rm-button" type="button">Cancel</button></div>`,
    );
    const [ok, cancel] = Array.from(panel.querySelectorAll("button")) as [
      HTMLButtonElement,
      HTMLButtonElement,
    ];
    ok.addEventListener("click", () => {
      const restart = panel.querySelector<HTMLInputElement>("input:checked")!.value === "restart";
      win.close();
      menus.close();
      power.shutDown(restart);
    });
    cancel.addEventListener("click", () => win.close());
    win.body.append(panel);
    windows.centre(win);
    ok.focus({ preventScroll: true });
  }

  const about = () =>
    void message(os, {
      title: "System Properties",
      icon: "computer",
      text: `System:\n${OS_NAME}\n4.10.1997\n\nComputer:\n${COMPUTER} Turbo\n80486DX2 at 66MHz\n16.0MB RAM`,
    });

  // Start menu
  const program = (name: string, glyph: Parameters<typeof icon>[0], start: string): Item => ({
    label: name,
    icon: glyph,
    action: () => void os.run(start),
  });
  const startItems = (): Item[] => [
    {
      label: "&Programs",
      icon: "programs",
      items: [
        {
          label: "Accessories",
          icon: "programs",
          items: [program("Notepad", "notepad", "notepad")],
        },
        { label: "Games", icon: "programs", items: [program("Mines", "mine", "mines")] },
        program("Command Prompt", "prompt", "command"),
        program("Explorer", "computer", "explorer"),
        program("Internet Voyager", "globe", "voyager"),
      ],
    },
    {
      label: "&Documents",
      icon: "folder",
      items: () => {
        const documents = file(["C:", "My Documents"]);
        const writing = file(["C:", "My Documents", "Writing"]);
        const item = (found: { entry: Entry; path: string[] }, entry: Entry): Item => ({
          label: shown(entry).replace(/&/g, "and"),
          icon: entry.icon,
          action: () => os.open(entry, [...found.path, entry.name]),
        });
        return [
          ...(writing?.entry.children ?? []).map((entry) => item(writing!, entry)),
          ...(writing?.entry.children?.length ? ["-" as const] : []),
          ...(documents?.entry.children ?? [])
            .filter((entry) => !entry.children)
            .map((entry) => item(documents!, entry)),
          "-",
          {
            label: "My Documents",
            icon: "folder",
            action: () => void explorer(os, ["C:", "My Documents"]),
          },
        ];
      },
    },
    {
      label: "&Settings",
      icon: "settings",
      items: [{ label: "System", icon: "computer", action: about }],
    },
    { label: "&Help", icon: "help", action: () => openPath("C:\\README.TXT") },
    { label: "&Run...", icon: "run", action: () => void run() },
    "-",
    { label: "Sh&ut Down...", icon: "power", action: shutDown },
  ];
  const start = desk.querySelector<HTMLElement>(".rm-start")!;
  start.addEventListener("click", () => {
    if (menus.from(start)) {
      menus.close();
      return;
    }
    const bar = boxOf(desk.querySelector<HTMLElement>(".rm-taskbar")!, desk);
    usedSceneControl("desktop_start_menu");
    menus.show(
      startItems(),
      { x: 2 * host.layout.unit, y: bar.y + 2 * host.layout.unit, up: true, start: true },
      start,
    );
  });

  // Taskbar
  function renderTasks() {
    tasks.replaceChildren(
      ...windows.frames
        .filter((frame) => frame.task)
        .map((frame) => {
          const front = frame === windows.active && !frame.hidden;
          const button = el(
            "div",
            `rm-task${front ? " rm-task-active" : ""}`,
            `${icon(frame.icon)}<span>${escape(frame.title)}</span>`,
          );
          button.setAttribute("role", "button");
          button.addEventListener("click", () =>
            front ? windows.minimise(frame) : windows.focus(frame),
          );
          return button;
        }),
    );
  }

  // Desktop shortcuts: one click selects, two open.
  const opens: Record<string, () => void> = {
    computer: () => void explorer(os),
    documents: () => void explorer(os, ["C:", "My Documents"]),
    internet: () => void os.run("voyager"),
    bin: () => void explorer(os, [], BIN),
    readme: () => void openPath("C:\\README.TXT"),
    prompt: () => void os.run("command"),
    mines: () => void os.run("mines"),
  };
  const deselect = () =>
    desk.querySelector(".rm-shortcut.rm-selected")?.classList.remove("rm-selected");
  on(desk, "click", ".rm-shortcut", (shortcut) => {
    deselect();
    shortcut.classList.add("rm-selected");
  });
  on(desk, "dblclick", ".rm-shortcut", (shortcut) => {
    deselect();
    opens[shortcut.dataset.open ?? ""]?.();
  });
  desk.addEventListener("pointerdown", (event) => {
    if (!(event.target as Element).closest(".rm-shortcut")) {
      deselect();
    }
  });

  // On the desktop itself the right button brings up the desktop's own menu. Over the page it is
  // left to the browser.
  desk.addEventListener("contextmenu", (event) => {
    const target = event.target as Element;
    if (host.site.contains(target) || target.closest("input, textarea")) {
      return;
    }
    event.preventDefault();
    if (target !== desk && !target.closest(".rm-shortcuts")) {
      return;
    }
    const at = host.locator()(event.clientX, event.clientY);
    menus.show(
      [
        { label: "Arrange &Icons", disabled: true },
        { label: "R&efresh", action: () => renderTasks() },
        "-",
        { label: "&New Text Document", action: () => void os.run("notepad") },
        "-",
        { label: "P&roperties", action: about },
      ],
      at,
    );
  });

  // With the computer off, any key starts it, as any click on its screen does.
  window.addEventListener("keydown", (event) => {
    if (
      host.active &&
      power.state === "off" &&
      !event.metaKey &&
      !event.ctrlKey &&
      event.key !== "Escape"
    ) {
      power.wake();
    }
  });

  renderTasks();
  browser.refresh();

  return {
    refresh() {
      browser.refresh();
      renderTasks();
    },
    present() {
      if (
        !menus.open &&
        power.state === "on" &&
        !browser.frame.hidden &&
        windows.active === browser.frame
      ) {
        return;
      }
      menus.close();
      power.on();
      windows.focus(browser.frame);
    },
    dismiss() {
      if (menus.close()) {
        return true;
      }
      if (browser.revert()) {
        return true;
      }
      // A text field gives up the keyboard, so the next Escape can mean something larger.
      const focused = document.activeElement;
      if (
        focused instanceof HTMLElement &&
        desk.contains(focused) &&
        !host.site.contains(focused) &&
        focused.matches("input, textarea")
      ) {
        focused.blur();
        return true;
      }
      const front = windows.active;
      if (front && !front.task && front !== browser.frame) {
        front.close();
        return true;
      }
      return false;
    },
  };
}
