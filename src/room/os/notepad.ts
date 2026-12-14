/** Notepad: plain text, read and written. */
import { el } from "./dom.ts";
import { usedSceneControl } from "../analytics.ts";
import { documentsUnder, pathName, walk, type Entry } from "./files.ts";
import { choose, message } from "./dialogs.ts";
import type { Os } from "./os.ts";
import type { Win } from "./windows.ts";

export interface Sheet {
  name: string;
  text: Entry["text"];
  /** The file it came from, when it came from one: saving writes back to it. */
  entry?: Entry;
}

export function notepad(os: Os, sheet?: Sheet): Win {
  let current: Sheet = sheet ?? { name: "Untitled", text: "" };
  let wrapped = false;
  const win = os.windows.open({
    title: "Notepad",
    icon: "notepad",
    width: 520,
    height: 340,
    menu: [
      [
        "File",
        () => [
          { label: "&New", action: () => void load({ name: "Untitled", text: "" }) },
          { label: "&Open...", action: () => void pick() },
          { label: "&Save", action: save },
          "-",
          { label: "E&xit", action: () => win.close() },
        ],
      ],
      [
        "Edit",
        () => [
          {
            label: "&Undo",
            action: () => {
              area.focus();
              // eslint-disable-next-line @typescript-eslint/no-deprecated -- nothing newer undoes what was typed
              document.execCommand("undo");
            },
          },
          "-",
          {
            label: "Select &All",
            action: () => {
              area.focus();
              area.select();
            },
          },
          {
            label: "Time/&Date",
            action: () => {
              area.focus();
              // eslint-disable-next-line @typescript-eslint/no-deprecated -- nothing newer types so that it can be undone
              document.execCommand(
                "insertText",
                false,
                new Date().toLocaleString("en-US", {
                  hour: "numeric",
                  minute: "2-digit",
                  month: "numeric",
                  day: "numeric",
                  year: "2-digit",
                }),
              );
            },
          },
          "-",
          {
            label: "&Word Wrap",
            checked: wrapped,
            action: () => {
              wrapped = !wrapped;
              area.classList.toggle("rm-wrap", wrapped);
            },
          },
        ],
      ],
      [
        "Help",
        () => [
          {
            label: "&About Notepad",
            action: () =>
              void message(os, {
                title: "About Notepad",
                icon: "notepad",
                text: "Notepad\n\nFor reading and writing plain text. What is saved here lasts until the page is closed.",
              }),
          },
        ],
      ],
    ],
  });
  const area = el("textarea", "rm-text rm-bars");
  area.addEventListener("input", () => usedSceneControl("notepad_edit"));
  area.spellcheck = false;
  area.setAttribute("aria-label", "Text");
  win.body.append(area);

  async function load(next: Sheet) {
    current = next;
    win.title = `${next.name} - Notepad`;
    if (typeof next.text === "string" || next.text === undefined) {
      area.value = next.text ?? "";
    } else {
      area.value = "";
      area.readOnly = true;
      try {
        const text = await next.text();
        if (current === next) {
          area.value = text;
        }
      } catch {
        if (current === next) {
          void message(os, {
            title: "Notepad",
            icon: "warning",
            text: `Cannot open ${next.name}.\n\nMake sure the file is still there.`,
          });
        }
      }
      area.readOnly = false;
    }
    area.scrollTop = 0;
    area.focus({ preventScroll: true });
    area.setSelectionRange(0, 0);
  }

  async function pick() {
    const found = documentsUnder(os.root);
    const index = await choose(os, {
      title: "Open",
      icon: "notepad",
      ok: "Open",
      items: found.map(({ path }) => ({ label: pathName(path), icon: "notepad" as const })),
    });
    const file = found[index];
    if (file) {
      void load({ name: file.entry.name, text: file.entry.text, entry: file.entry });
    }
  }

  function save() {
    if (current.entry) {
      current.entry.text = area.value;
      return;
    }
    // A new sheet becomes a file in My Documents, under the first name that is free.
    const folder = walk(os.root, ["C:", "My Documents"])?.pop();
    if (!folder?.children) {
      return;
    }
    const taken = new Set(folder.children.map((each) => each.name.toLowerCase()));
    let name = "Untitled.txt";
    for (let n = 2; taken.has(name.toLowerCase()); n++) {
      name = `Untitled (${n}).txt`;
    }
    const entry: Entry = {
      name,
      icon: "notepad",
      kind: "Text Document",
      text: area.value,
      date: new Date().toISOString().slice(0, 10),
    };
    folder.children.push(entry);
    current = { name, text: area.value, entry };
    win.title = `${name} - Notepad`;
  }

  void load(current);
  return win;
}
