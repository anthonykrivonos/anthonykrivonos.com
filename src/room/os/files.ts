/**
 * The computer's disks. Its folders are filled from the site itself, so My
 * Documents really does hold the writing, the CV and the links, and the same
 * tree serves Explorer, Notepad and the command prompt.
 */
import type { IconName } from "../icons.ts";
import type { SiteFiles } from "./host.ts";

/** What opening an entry does, when it is neither a folder nor plain text. */
export type Opens =
  | { program: string; argument?: string }
  /** A page of this site, shown in the browser. */
  | { page: string }
  /** Somewhere else: a new tab. */
  | { url: string }
  /** A picture. */
  | { picture: string }
  /** Nothing but a complaint, as from an empty drive. */
  | { error: string };

export interface Entry {
  /** The name it goes by in a path. */
  name: string;
  /** What Explorer shows, where that differs: drives have labels. */
  label?: string;
  icon: IconName;
  /** How Explorer describes it. */
  kind: string;
  /** Folders have these. */
  children?: Entry[];
  /** Documents have this: the text itself, or how to fetch it. */
  text?: string | (() => Promise<string>);
  opens?: Opens;
  /** ISO date. */
  date?: string;
}

export const OS_NAME = "Panes 97";
export const COMPUTER = "AK 486";
/** The date system files carry. */
const INSTALLED = "1997-08-24";

const README = `${COMPUTER} - READ ME
==================

This computer is showing a real web page. In Internet Voyager,
links, scrolling and text selection all work as usual, and so
do the Back, Forward and Home buttons.

GETTING AROUND

  Zoom out          Pinch, Cmd/Ctrl + minus, or Cmd/Ctrl + scroll.
                    Once: the screen. Twice: the whole monitor.
                    Three times: the room.
  Zoom in           Pinch out, or Cmd/Ctrl + plus.
  Back to the page  Escape, Cmd/Ctrl + 0, or maximise the
                    Internet Voyager window.
  Look around       In the room, drag. Scroll to walk in and out.
                    Click the monitor to walk up to it.

THINGS TO TRY

  * My Documents holds the writing and the CV.
  * Start > Programs > Command Prompt. Type HELP.
  * Start > Programs > Games > Mines.
  * Start > Shut Down, and watch the room from across it.

Zooming in always brings the page back, whatever state the
computer has been left in.
`;

const AUTOEXEC = `@ECHO OFF
PROMPT $P$G
PATH C:\\PANES;C:\\PANES\\COMMAND
SET TEMP=C:\\TEMP
LH C:\\MOUSE\\MOUSE.COM
`;

const CONFIG = `DEVICE=C:\\PANES\\HIMEM.SYS
DEVICE=C:\\PANES\\EMM386.EXE NOEMS
DOS=HIGH,UMB
FILES=40
BUFFERS=20
`;

/** A name that can stand in a path: nothing a file name may not contain. */
export const fileName = (title: string, extension: string): string =>
  `${title
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/\s+/g, " ")
    .trim()}.${extension}`;

const folder = (name: string, children: Entry[], icon: IconName = "folder"): Entry => ({
  name,
  icon,
  kind: "File Folder",
  children,
  date: INSTALLED,
});
const text = (name: string, body: Entry["text"], date = INSTALLED): Entry => ({
  name,
  icon: "notepad",
  kind: "Text Document",
  text: body,
  date,
});
const program = (name: string, icon: IconName, run: string): Entry => ({
  name,
  icon,
  kind: "Application",
  opens: { program: run },
  date: INSTALLED,
});
const shortcut = (title: string, url: string): Entry => ({
  name: fileName(title, "url"),
  icon: "globe",
  kind: "Internet Shortcut",
  opens: { url },
});

/**
 * Reads a page of the site as plain text: its paragraphs, headings and lists, a blank line between
 * each.
 */
export function pageText(html: string): string {
  const main =
    new DOMParser().parseFromString(html, "text/html").querySelector("main") ??
    document.createElement("main");
  const blocks: string[] = [];
  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      if (
        /^(P|H[1-6]|LI|BLOCKQUOTE|PRE|FIGCAPTION|DT|DD|TIME)$/.test(child.tagName) &&
        !child.querySelector("p, li, blockquote")
      ) {
        const line = (child.textContent ?? "").replace(/\s+/g, " ").trim();
        if (line) {
          blocks.push(
            /^H[1-6]$/.test(child.tagName)
              ? line.toUpperCase()
              : child.tagName === "LI"
                ? `  * ${line}`
                : line,
          );
        }
      } else {
        walk(child);
      }
    }
  };
  walk(main);
  return blocks.join("\n\n");
}

const fetched =
  (path: string, read: (body: string) => string = (body) => body) =>
  async () => {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(`${response.status}`);
    }
    return read(await response.text());
  };

/** Builds the tree under My Computer. */
export function buildFiles(site: SiteFiles): Entry {
  const writing = site.posts.map((post): Entry => ({
    name: fileName(post.title, "htm"),
    icon: "document",
    kind: "HTML Document",
    date: post.date,
    text: fetched(post.path, pageText),
    opens: { page: post.path },
  }));
  const documents = folder("My Documents", [
    folder("Writing", writing),
    ...(site.projects.length
      ? [
          folder(
            "Projects",
            site.projects.map((project) => shortcut(project.title, project.url)),
          ),
        ]
      : []),
    ...(site.news.length
      ? [
          folder(
            "In the News",
            site.news.map((item) => shortcut(`${item.outlet} - ${item.title}`, item.url)),
          ),
        ]
      : []),
    ...(site.links.length
      ? [
          folder(
            "Links",
            site.links.map((link) => shortcut(link.title, link.url)),
          ),
        ]
      : []),
    ...(site.cv
      ? [
          {
            name: "CV.htm",
            icon: "document",
            kind: "HTML Document",
            text: fetched(site.cv.text),
            opens: { page: "/cv" },
          } satisfies Entry,
          text("CV.txt", fetched(site.cv.text)),
        ]
      : []),
    { name: "Me.bmp", icon: "picture", kind: "Bitmap Image", opens: { picture: "/img/me.webp" } },
  ]);
  const programs = folder("Program Files", [
    program("Internet Voyager", "globe", "voyager"),
    program("Notepad", "notepad", "notepad"),
    program("Command Prompt", "prompt", "command"),
    program("Mines", "mine", "mines"),
  ]);
  return {
    name: "My Computer",
    icon: "computer",
    kind: "System Folder",
    children: [
      {
        name: "A:",
        label: "3\u00bd Floppy (A:)",
        icon: "floppy",
        kind: "3\u00bd Inch Floppy Disk",
        opens: { error: "A:\\ is not accessible.\n\nThe device is not ready." },
      },
      {
        name: "C:",
        label: `${COMPUTER.replace(" ", "")} (C:)`,
        icon: "drive",
        kind: "Local Disk",
        date: INSTALLED,
        children: [
          documents,
          programs,
          folder("Panes", [
            text("SYSTEM.INI", "[boot]\nshell=explorer.exe\n\n[386Enh]\nkeyboard=*vkd\n"),
            text("WIN.INI", "[desktop]\nWallpaper=(None)\nPattern=(None)\n"),
          ]),
          text("AUTOEXEC.BAT", AUTOEXEC),
          text("CONFIG.SYS", CONFIG),
          text("README.TXT", README),
        ],
      },
      {
        name: "D:",
        label: "CD-ROM (D:)",
        icon: "cdrom",
        kind: "CD-ROM Disc",
        opens: { error: "D:\\ is not accessible.\n\nThe device is not ready." },
      },
    ],
  };
}

/**
 * The entries along a path such as `C:\My Documents`, or null if it leads nowhere. Names are
 * matched without regard to case.
 */
export function walk(root: Entry, path: string[]): Entry[] | null {
  const trail: Entry[] = [];
  let at = root;
  for (const part of path) {
    const next = at.children?.find((child) => child.name.toLowerCase() === part.toLowerCase());
    if (!next) {
      return null;
    }
    trail.push(next);
    at = next;
  }
  return trail;
}

/** Every document under an entry, with its path: what Notepad offers to open. */
export function documentsUnder(
  entry: Entry,
  path: string[] = [],
): { entry: Entry; path: string[] }[] {
  return (entry.children ?? []).flatMap((child) => {
    const here = [...path, child.name];
    return child.children
      ? documentsUnder(child, here)
      : child.text !== undefined
        ? [{ entry: child, path: here }]
        : [];
  });
}

/** `C:\My Documents\Writing`, from its parts. */
export const pathName = (path: string[]): string =>
  path.length === 1 ? `${path[0]}\\` : path.join("\\");
