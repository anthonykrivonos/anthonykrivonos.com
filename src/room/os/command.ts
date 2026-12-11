/** The command prompt's interpreter: a handful of DOS commands over the computer's disks. */
import { COMPUTER, OS_NAME, walk, type Entry } from "./files.ts";

export interface Terminal {
  print: (text: string) => void;
  clear: () => void;
  close: () => void;
}

export interface Launcher {
  /** Starts a program. False if there is none by that name. */
  run: (program: string, argument?: string) => boolean;
  /** Opens a file or folder the way a double-click would. */
  open: (entry: Entry, path: string[]) => void;
}

const pad = (text: string, width: number) => text.padEnd(width).slice(0, width);
const grouped = (value: number) => value.toLocaleString("en-US");

/** The 8.3 name DOS would have given a file: `MYDOCU~1`, `README  TXT`. */
export function shortName(name: string): [string, string] {
  const dot = name.lastIndexOf(".");
  const clean = (part: string) => part.toUpperCase().replace(/[^A-Z0-9_~!#$%&'()@^{}-]/g, "");
  const base = clean(dot > 0 ? name.slice(0, dot) : name);
  const extension = dot > 0 ? clean(name.slice(dot + 1)).slice(0, 3) : "";
  const fits = base.length <= 8 && !/[ .]/.test(dot > 0 ? name.slice(0, dot) : name);
  return [fits ? base : `${base.slice(0, 6)}~1`, extension];
}

/**
 * A size to list a file at. Text that is at hand is measured; the rest get a steady, plausible
 * figure.
 */
function sizeOf(entry: Entry): number {
  if (typeof entry.text === "string") {
    return entry.text.length;
  }
  let hash = 7;
  for (const char of entry.name) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return entry.text ? 2048 + (hash % 24000) : 512 + (hash % 900);
}

function stamp(date: Date): string {
  const two = (value: number) => String(value).padStart(2, "0");
  const hour = date.getHours() % 12 || 12;
  return `${two(date.getMonth() + 1)}-${two(date.getDate())}-${two(date.getFullYear() % 100)}  ${String(hour).padStart(2)}:${two(date.getMinutes())}${date.getHours() < 12 ? "a" : "p"}`;
}

/** Breaks text into lines no longer than `width`, at spaces where it can. */
export function wrap(text: string, width = 78): string {
  return text
    .split("\n")
    .map((line) => {
      const out: string[] = [];
      let rest = line;
      while (rest.length > width) {
        const at = rest.lastIndexOf(" ", width);
        out.push(rest.slice(0, at > 0 ? at : width));
        rest = rest.slice(at > 0 ? at + 1 : width);
      }
      return [...out, rest].join("\n");
    })
    .join("\n");
}

const HELP = `For more about the room this computer sits in, TYPE README.TXT.

CD       Shows or changes the current directory.
CLS      Clears the screen.
DATE     Shows the date.
DIR      Lists the files in a directory.
ECHO     Shows a message.
EXIT     Closes the command prompt.
HELP     Shows this list.
MEM      Shows how much memory there is.
START    Opens a file, a folder or a program.
TIME     Shows the time.
TREE     Draws the directories as a tree.
TYPE     Shows what is in a text file.
VER      Shows the version of ${OS_NAME}.

Programs: MINES, NOTEPAD, VOYAGER, EXPLORER.`;

export class Command {
  /** The current directory, as the parts of its path. */
  cwd = ["C:"];

  constructor(
    private readonly root: Entry,
    private readonly terminal: Terminal,
    private readonly launcher: Launcher,
    private readonly now: () => Date = () => new Date(),
  ) {}

  get prompt(): string {
    return `${this.cwd.length === 1 ? "C:\\" : this.cwd.join("\\")}>`;
  }

  get banner(): string {
    return `${OS_NAME}\n   (C) Copyright ${COMPUTER} 1997.\n`;
  }

  /**
   * Turns what was typed into the parts of a path, starting from the current directory unless it
   * names a drive.
   */
  private resolve(typed: string): string[] {
    const cleaned = typed.trim().replace(/^"|"$/g, "").replace(/\//g, "\\");
    const absolute = /^[a-z]:/i.test(cleaned) || cleaned.startsWith("\\");
    const parts = cleaned.split("\\").filter(Boolean);
    const path = /^[a-z]:/i.test(cleaned)
      ? []
      : cleaned.startsWith("\\")
        ? [this.cwd[0]!]
        : [...this.cwd];
    for (const part of parts) {
      if (part === ".") {
        continue;
      }
      if (part === "..") {
        if (path.length > 1) {
          path.pop();
        }
        continue;
      }
      path.push(/^[a-z]:$/i.test(part) && (absolute || !path.length) ? part.toUpperCase() : part);
    }
    return path.length ? path : [this.cwd[0]!];
  }

  /** The entry at a path, with the path spelled the way the disk spells it. */
  private find(typed: string): { entry: Entry; path: string[] } | null {
    const trail = walk(this.root, this.resolve(typed));
    return trail
      ? { entry: trail[trail.length - 1]!, path: trail.map((entry) => entry.name) }
      : null;
  }

  async execute(line: string): Promise<void> {
    const trimmed = line.trim();
    if (!trimmed) {
      return;
    }
    const [, name = "", rest = ""] = /^(\S+?)(?=$|\s|\\|\.\.)\s*(.*)$/.exec(trimmed) ?? [];
    const out = (text = "") => this.terminal.print(text);
    switch (name.toLowerCase()) {
      case "help":
      case "?":
        out(HELP);
        break;
      case "cls":
        this.terminal.clear();
        break;
      case "ver":
        out(`\n${OS_NAME} [Version 4.10.1997]\n`);
        break;
      case "echo":
        out(rest);
        break;
      case "exit":
        this.terminal.close();
        break;
      case "date":
        out(
          `Current date is ${this.now().toLocaleDateString("en-US", { weekday: "short", month: "2-digit", day: "2-digit", year: "numeric" })}`,
        );
        break;
      case "time":
        out(`Current time is ${this.now().toLocaleTimeString("en-US")}`);
        break;
      case "mem":
        out(
          `\nMemory Type        Total       Used       Free\n----------------  --------   --------   --------\nConventional          640K        48K       592K\nExtended (XMS)     15,360K     2,112K    13,248K\n----------------  --------   --------   --------\nTotal memory       16,000K     2,160K    13,840K\n`,
        );
        break;
      case "cd":
      case "chdir": {
        if (!rest) {
          out(this.prompt.slice(0, -1));
          break;
        }
        const found = this.find(rest);
        if (!found?.entry.children) {
          out(
            found?.entry.opens && "error" in found.entry.opens
              ? `Not ready reading drive ${found.path[0]![0]}`
              : "Invalid directory",
          );
          break;
        }
        this.cwd = found.path;
        break;
      }
      case "dir": {
        const found = this.find(rest || ".");
        if (!found) {
          out("File not found");
          break;
        }
        if (!found.entry.children) {
          out(
            found.entry.opens && "error" in found.entry.opens
              ? `Not ready reading drive ${found.path[0]![0]}`
              : "File not found",
          );
          break;
        }
        const drive = found.path[0]![0]!;
        const rows: string[] = [];
        const listed = found.entry.children;
        const when = (entry: Entry) =>
          stamp(entry.date ? new Date(`${entry.date}T20:01:00`) : this.now());
        if (found.path.length > 1) {
          for (const dots of [".", ".."]) {
            rows.push(`${pad(dots, 15)}<DIR>        ${when(found.entry)}`);
          }
        }
        let bytes = 0;
        let files = 0;
        for (const entry of listed) {
          const [base, extension] = shortName(entry.name);
          if (entry.children) {
            rows.push(
              `${pad(base, 9)}${pad(extension, 6)}<DIR>        ${when(entry)}  ${entry.name}`,
            );
          } else {
            const size = sizeOf(entry);
            bytes += size;
            files++;
            rows.push(
              `${pad(base, 9)}${pad(extension, 4)}${grouped(size).padStart(13)}  ${when(entry)}  ${entry.name}`,
            );
          }
        }
        out(
          ` Volume in drive ${drive} is ${COMPUTER.replace(" ", "")}\n Volume Serial Number is 1997-0824\n Directory of ${found.path.length === 1 ? `${found.path[0]}\\` : found.path.join("\\")}\n`,
        );
        out(rows.join("\n"));
        out(
          `${String(files).padStart(10)} file(s)${grouped(bytes).padStart(15)} bytes\n${String(listed.length - files + (found.path.length > 1 ? 2 : 0)).padStart(10)} dir(s)${grouped(412_090_368).padStart(16)} bytes free`,
        );
        break;
      }
      case "tree": {
        const found = this.find(rest || ".");
        if (!found?.entry.children) {
          out("Invalid path");
          break;
        }
        const lines = [found.path.length === 1 ? `${found.path[0]}\\` : found.path.join("\\")];
        const draw = (entry: Entry, indent: string) => {
          const folders = (entry.children ?? []).filter((child) => child.children);
          folders.forEach((child, i) => {
            const last = i === folders.length - 1;
            lines.push(`${indent}${last ? "\u2514" : "\u251c"}\u2500\u2500\u2500${child.name}`);
            draw(child, indent + (last ? "    " : "\u2502   "));
          });
        };
        draw(found.entry, "");
        out(lines.join("\n"));
        break;
      }
      case "type": {
        if (!rest) {
          out("Required parameter missing");
          break;
        }
        const found = this.find(rest);
        if (!found || found.entry.children) {
          out(`File not found - ${rest}`);
          break;
        }
        if (found.entry.text === undefined) {
          out("This file cannot be shown as text. Try START instead.");
          break;
        }
        try {
          out(
            wrap(
              typeof found.entry.text === "string" ? found.entry.text : await found.entry.text(),
            ).trimEnd(),
          );
        } catch {
          out(`Error reading ${found.entry.name}`);
        }
        break;
      }
      case "start": {
        if (!rest) {
          this.launcher.run("explorer", this.cwd.join("\\"));
          break;
        }
        const found = this.find(rest);
        if (found) {
          this.launcher.open(found.entry, found.path);
        } else if (
          !this.launcher.run(
            rest.split(/\s+/)[0]!.toLowerCase(),
            rest.split(/\s+/).slice(1).join(" ") || undefined,
          )
        ) {
          out("Bad command or file name");
        }
        break;
      }
      case "format":
      case "fdisk":
      case "del":
      case "erase":
      case "deltree":
      case "rd":
      case "rmdir":
      case "ren":
      case "copy":
      case "move":
      case "md":
      case "mkdir":
        out("Access denied");
        break;
      case "win":
        out(`${OS_NAME} is already running.`);
        break;
      default: {
        // A drive on its own changes drive; anything else may be a program, or a file to open.
        if (/^[a-z]:$/i.test(trimmed)) {
          const found = this.find(trimmed);
          if (found?.entry.children) {
            this.cwd = found.path;
          } else {
            out(
              found
                ? `Not ready reading drive ${trimmed[0]!.toUpperCase()}`
                : "Invalid drive specification",
            );
          }
          break;
        }
        if (this.launcher.run(name.toLowerCase().replace(/\.(exe|com)$/, ""), rest || undefined)) {
          break;
        }
        const found = this.find(trimmed);
        if (found && !found.entry.children) {
          this.launcher.open(found.entry, found.path);
        } else {
          out("Bad command or file name");
        }
      }
    }
  }
}
