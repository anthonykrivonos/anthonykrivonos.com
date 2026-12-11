/** The small windows that ask or tell: message boxes, Run, Find. */
import { icon } from "../icons.ts";
import { el, escape } from "./dom.ts";
import type { Message, Os } from "./os.ts";
import type { Win } from "./windows.ts";

const paragraphs = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((part) => `<p>${escape(part).replace(/\n/g, "<br>")}</p>`)
    .join("");

/** Lays out a dialog's buttons. The first is the default: it is outlined, and Enter presses it. */
function buttons(labels: string[], press: (label: string) => void): HTMLElement {
  const row = el("div", "rm-dialog-buttons");
  labels.forEach((text, i) => {
    const button = el("button", `rm-button${i === 0 ? " rm-default" : ""}`);
    button.type = "button";
    button.textContent = text;
    button.addEventListener("click", () => press(text));
    row.append(button);
  });
  return row;
}

/** Enter presses the default button, wherever in the dialog the keyboard is. */
function enterPresses(win: Win) {
  win.el.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      win.el.querySelector<HTMLButtonElement>(".rm-default")?.click();
    }
  });
}

export function message(
  os: Os,
  { title, icon: name, text, buttons: labels = ["OK"] }: Message,
): Promise<string> {
  return new Promise((resolve) => {
    let answer = labels[labels.length - 1]!;
    const win = os.windows.open({
      title,
      icon: name,
      width: 300,
      height: 0,
      dialog: true,
      onClose: () => resolve(answer),
    });
    win.body.style.height = "";
    const panel = el(
      "div",
      "rm-dialog",
      `<div class="rm-dialog-row">${icon(name)}<div class="rm-dialog-text">${paragraphs(text)}</div></div>`,
    );
    panel.append(
      buttons(labels, (label) => {
        answer = label;
        win.close();
      }),
    );
    win.body.append(panel);
    enterPresses(win);
    // Its height depends on the text, so it is centred once that is known.
    os.windows.centre(win);
    win.el.querySelector<HTMLButtonElement>(".rm-default")?.focus({ preventScroll: true });
  });
}

/**
 * A dialog with one line to type into. Resolves with what was typed, or null if it was cancelled.
 */
export function ask(
  os: Os,
  options: {
    title: string;
    icon: Message["icon"];
    text: string;
    label: string;
    value?: string;
    ok?: string;
    only?: string;
  },
): Promise<string | null> {
  return new Promise((resolve) => {
    let answer: string | null = null;
    const win = os.windows.open({
      title: options.title,
      icon: options.icon,
      width: 330,
      height: 0,
      dialog: true,
      only: options.only,
      onClose: () => resolve(answer),
    });
    if (win.body.childElementCount) {
      resolve(null);
      return;
    }
    win.body.style.height = "";
    const panel = el(
      "div",
      "rm-dialog",
      `<div class="rm-dialog-row">${icon(options.icon)}<div class="rm-dialog-text">${paragraphs(options.text)}</div></div>
      <label><span>${escape(options.label)}</span><input class="rm-field" style="flex:1" spellcheck="false" autocomplete="off"></label>`,
    );
    const field = panel.querySelector("input")!;
    field.value = options.value ?? "";
    panel.append(
      buttons([options.ok ?? "OK", "Cancel"], (label) => {
        if (label !== "Cancel") {
          answer = field.value;
        }
        win.close();
      }),
    );
    win.body.append(panel);
    enterPresses(win);
    os.windows.centre(win);
    field.focus({ preventScroll: true });
    field.select();
  });
}

/** A list to pick one thing from. Resolves with the index picked, or -1. */
export function choose(
  os: Os,
  options: {
    title: string;
    icon: Message["icon"];
    items: { label: string; icon: Message["icon"] }[];
    ok: string;
  },
): Promise<number> {
  return new Promise((resolve) => {
    let answer = -1;
    let selected = 0;
    const win = os.windows.open({
      title: options.title,
      icon: options.icon,
      width: 340,
      height: 250,
      dialog: true,
      onClose: () => resolve(answer),
    });
    const panel = el("div", "rm-dialog");
    const list = el("div", "rm-list rm-bars rm-pane");
    const rows = options.items.map((item, i) => {
      const row = el(
        "div",
        i === 0 ? "rm-selected" : "",
        `${icon(item.icon)}<span>${escape(item.label)}</span>`,
      );
      row.addEventListener("click", () => {
        rows[selected]?.classList.remove("rm-selected");
        selected = i;
        row.classList.add("rm-selected");
      });
      row.addEventListener("dblclick", () => {
        answer = i;
        win.close();
      });
      return row;
    });
    list.append(...rows);
    panel.append(
      list,
      buttons([options.ok, "Cancel"], (label) => {
        if (label !== "Cancel" && rows.length) {
          answer = selected;
        }
        win.close();
      }),
    );
    win.body.append(panel);
    enterPresses(win);
  });
}
