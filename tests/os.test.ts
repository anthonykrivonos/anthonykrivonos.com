import { describe, expect, test } from "bun:test";
import { Command, shortName, wrap, type Launcher, type Terminal } from "../src/room/os/command.ts";
import {
  OS_NAME,
  buildFiles,
  documentsUnder,
  fileName,
  pathName,
  walk,
  type Entry,
} from "../src/room/os/files.ts";
import type { SiteFiles } from "../src/room/os/host.ts";
import { Minefield } from "../src/room/os/minefield.ts";

const SITE: SiteFiles = {
  name: "Ada Example",
  posts: [
    { title: "What: a title? With/slashes", path: "/blog/what", date: "2024-03-01" },
    { title: "Second Post", path: "/blog/second", date: "2023-01-15" },
  ],
  pages: [{ title: "Blog", path: "/blog" }],
  cv: { pdf: "/cv/ada.pdf", text: "/cv/ada.txt" },
  links: [{ title: "GitHub", url: "https://github.com/example" }],
  news: [{ title: "A headline", outlet: "The Paper", url: "https://example.com/news" }],
  projects: [{ title: "A Project", url: "https://example.com/project" }],
};

describe("the computer's disks", () => {
  const root = buildFiles(SITE);
  const at = (...path: string[]) => walk(root, path)?.at(-1);

  test("My Documents holds the site's writing, links and CV", () => {
    expect(root.children!.map((drive) => drive.name)).toEqual(["A:", "C:", "D:"]);
    const names = (entry?: Entry) => entry?.children?.map((child) => child.name);
    expect(names(at("C:", "My Documents"))).toEqual([
      "Writing",
      "Projects",
      "In the News",
      "Links",
      "CV.htm",
      "CV.txt",
      "Me.bmp",
    ]);
    // A title becomes a name a file could have.
    expect(names(at("C:", "My Documents", "Writing"))).toEqual([
      "What a title Withslashes.htm",
      "Second Post.htm",
    ]);
    expect(at("C:", "My Documents", "Writing", "Second Post.htm")!.opens).toEqual({
      page: "/blog/second",
    });
    expect(at("C:", "My Documents", "Projects", "A Project.url")!.opens).toEqual({
      url: "https://example.com/project",
    });
    expect(at("C:", "My Documents", "In the News", "The Paper - A headline.url")).toBeDefined();
  });

  test("a site without posts, links or a CV still makes a tidy disk", () => {
    const bare = buildFiles({
      name: "Bare",
      posts: [],
      pages: [],
      links: [],
      news: [],
      projects: [],
    });
    expect(
      walk(bare, ["C:", "My Documents"])!
        .at(-1)!
        .children!.map((child) => child.name),
    ).toEqual(["Writing", "Me.bmp"]);
  });

  test("paths are followed without regard to case, and lead nowhere when they are wrong", () => {
    expect(at("c:", "my documents", "WRITING")!.name).toBe("Writing");
    expect(walk(root, ["C:", "Nowhere"])).toBeNull();
    expect(walk(root, [])).toEqual([]);
    expect(pathName(["C:"])).toBe("C:\\");
    expect(pathName(["C:", "My Documents"])).toBe("C:\\My Documents");
    expect(fileName('a/b\\c:d*e?f"g<h>i|j   k', "txt")).toBe("abcdefghij k.txt");
  });

  test("the empty drives complain rather than open", () => {
    for (const drive of ["A:", "D:"]) {
      const entry = at(drive)!;
      expect(entry.children).toBeUndefined();
      expect(entry.opens).toMatchObject({
        error: expect.stringContaining("not accessible") as string,
      });
    }
  });

  test("Notepad is offered every document, each with the path to it", () => {
    const found = documentsUnder(root).map(({ path }) => pathName(path));
    expect(found).toContain("C:\\README.TXT");
    expect(found).toContain("C:\\My Documents\\CV.txt");
    expect(found).toContain("C:\\My Documents\\Writing\\Second Post.htm");
    expect(found).not.toContain("C:\\My Documents\\Me.bmp");
  });
});

describe("the command prompt", () => {
  function prompt() {
    const lines: string[] = [];
    const ran: [string, string | undefined][] = [];
    const opened: string[] = [];
    let closed = false;
    const terminal: Terminal = {
      print: (text) => lines.push(text),
      clear: () => {
        lines.length = 0;
      },
      close: () => {
        closed = true;
      },
    };
    const launcher: Launcher = {
      run(program, argument) {
        if (!["mines", "notepad", "explorer"].includes(program)) {
          return false;
        }
        ran.push([program, argument]);
        return true;
      },
      open(_entry, path) {
        opened.push(pathName(path));
      },
    };
    const command = new Command(
      buildFiles(SITE),
      terminal,
      launcher,
      () => new Date(2026, 11, 8, 18, 7),
    );
    return { command, lines, ran, opened, output: () => lines.join("\n"), isClosed: () => closed };
  }

  test("it starts at the root of drive C and says so", () => {
    const { command } = prompt();
    expect(command.prompt).toBe("C:\\>");
    expect(command.banner).toContain(OS_NAME);
  });

  test("CD moves about, with or without a space, and refuses what is not there", async () => {
    const { command, output } = prompt();
    await command.execute("cd My Documents");
    expect(command.prompt).toBe("C:\\My Documents>");
    await command.execute("cd writing");
    expect(command.prompt).toBe("C:\\My Documents\\Writing>");
    await command.execute("cd..");
    expect(command.prompt).toBe("C:\\My Documents>");
    await command.execute("cd\\");
    expect(command.prompt).toBe("C:\\>");
    await command.execute("cd nowhere");
    expect(output()).toContain("Invalid directory");
    await command.execute('cd "C:\\My Documents\\Links"');
    expect(command.prompt).toBe("C:\\My Documents\\Links>");
    await command.execute("a:");
    expect(output()).toContain("Not ready reading drive A");
    expect(command.prompt).toBe("C:\\My Documents\\Links>");
  });

  test("DIR lists a directory the old way, short names first", async () => {
    const { command, output } = prompt();
    await command.execute("dir");
    const listing = output();
    expect(listing).toContain("Directory of C:\\");
    expect(listing).toMatch(/MYDOCU~1 {7}<DIR>.*My Documents/);
    expect(listing).toMatch(/README {3}TXT +[\d,]+ +08-24-97 +8:01p +README\.TXT/);
    expect(listing).toMatch(/3 file\(s\)/);
    expect(listing).toMatch(/3 dir\(s\)/);
    await command.execute("dir nowhere");
    expect(output()).toContain("File not found");
  });

  test("TYPE shows text files, fetching the ones that have to be fetched", async () => {
    const { command, lines } = prompt();
    await command.execute("type readme.txt");
    expect(lines.join("\n")).toContain("READ ME");
    expect(
      Math.max(
        ...lines
          .join("\n")
          .split("\n")
          .map((line) => line.length),
      ),
    ).toBeLessThanOrEqual(78);
    lines.length = 0;
    await command.execute("type nothing.txt");
    expect(lines[0]).toBe("File not found - nothing.txt");
    await command.execute("type");
    expect(lines.at(-1)).toBe("Required parameter missing");
  });

  test("programs run by name, files open by name, and anything else is a bad command", async () => {
    const { command, ran, opened, lines, isClosed } = prompt();
    await command.execute("mines");
    await command.execute("NOTEPAD.EXE readme.txt");
    expect(ran).toEqual([
      ["mines", undefined],
      ["notepad", "readme.txt"],
    ]);
    await command.execute("start My Documents");
    await command.execute("readme.txt");
    expect(opened).toEqual(["C:\\My Documents", "C:\\README.TXT"]);
    await command.execute("frobnicate");
    expect(lines.at(-1)).toBe("Bad command or file name");
    await command.execute("format c:");
    expect(lines.at(-1)).toBe("Access denied");
    await command.execute("   ");
    await command.execute("exit");
    expect(isClosed()).toBe(true);
  });

  test("CLS, ECHO, VER and the clock", async () => {
    const { command, lines } = prompt();
    await command.execute("echo hello there");
    expect(lines).toEqual(["hello there"]);
    await command.execute("cls");
    expect(lines).toEqual([]);
    await command.execute("ver");
    expect(lines.join()).toContain(OS_NAME);
    await command.execute("date");
    expect(lines.at(-1)).toContain("12/08/2026");
  });

  test("long names are shortened the way DOS shortened them", () => {
    expect(shortName("README.TXT")).toEqual(["README", "TXT"]);
    expect(shortName("My Documents")).toEqual(["MYDOCU~1", ""]);
    expect(shortName("Second Post.htm")).toEqual(["SECOND~1", "HTM"]);
    expect(shortName("Writing")).toEqual(["WRITING", ""]);
    expect(wrap("aaa bbb ccc", 7)).toBe("aaa bbb\nccc");
    expect(wrap("abcdefghij", 4)).toBe("abcd\nefgh\nij");
  });
});

describe("mines", () => {
  /** A steady stream of numbers, so a game can be replayed. */
  const steady = (seed = 1) => {
    let last = seed;
    return () => {
      last = (last * 16807) % 2147483647;
      return last / 2147483647;
    };
  };

  test("the first square opened is never a mine, nor next to one", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const field = new Minefield(9, 9, 10, steady(seed));
      const first = (seed * 7) % 81;
      field.reveal(first);
      expect(field.state).toBe("playing");
      expect(field.cells[first]!.mine).toBe(false);
      expect(field.cells[first]!.around).toBe(0);
      expect(field.cells.filter((cell) => cell.mine)).toHaveLength(10);
      // Opening an empty square opens the empty squares round it.
      expect(field.cells.filter((cell) => cell.open).length).toBeGreaterThan(8);
    }
  });

  test("the numbers count the mines around a square", () => {
    const field = new Minefield(9, 9, 10, steady(3));
    field.reveal(40);
    field.cells.forEach((cell, index) => {
      const x = index % 9;
      const y = Math.floor(index / 9);
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (
            (dx || dy) &&
            nx >= 0 &&
            ny >= 0 &&
            nx < 9 &&
            ny < 9 &&
            field.cells[ny * 9 + nx]!.mine
          ) {
            count++;
          }
        }
      }
      expect(cell.around).toBe(count);
    });
  });

  test("opening every safe square wins, and marks the mines", () => {
    const field = new Minefield(9, 9, 10, steady(5));
    field.reveal(0);
    field.cells.forEach((cell, index) => {
      if (!cell.mine) {
        field.reveal(index);
      }
    });
    expect(field.state).toBe("won");
    expect(field.flags).toBe(10);
    // Nothing more happens once the game is over.
    const mine = field.cells.findIndex((cell) => cell.mine);
    field.reveal(mine);
    field.flag(mine);
    expect(field.state).toBe("won");
    expect(field.flags).toBe(10);
  });

  test("opening a mine loses, and says which one it was", () => {
    const field = new Minefield(9, 9, 10, steady(7));
    field.reveal(0);
    const mine = field.cells.findIndex((cell) => cell.mine);
    field.reveal(mine);
    expect(field.state).toBe("lost");
    expect(field.struck).toBe(mine);
  });

  test("a marked square cannot be opened, and a number with its mines marked opens the rest around it", () => {
    const field = new Minefield(9, 9, 10, steady(11));
    field.reveal(0);
    const closed = field.cells.findIndex((cell) => !cell.open && !cell.mine);
    field.flag(closed);
    field.reveal(closed);
    expect(field.cells[closed]!.open).toBe(false);
    field.flag(closed);
    // Mark every mine, then chord every open number: that finishes the game without a wrong step.
    field.cells.forEach((cell, index) => {
      if (cell.mine) {
        field.flag(index);
      }
    });
    for (let pass = 0; pass < 20 && field.state === "playing"; pass++) {
      field.cells.forEach((cell, index) => {
        if (cell.open && cell.around) {
          field.chord(index);
        }
      });
    }
    expect(field.state).toBe("won");
  });

  test("a board too full for all its mines takes as many as fit", () => {
    const field = new Minefield(3, 3, 50, steady(2));
    field.reveal(4);
    expect(field.cells.filter((cell) => cell.mine)).toHaveLength(0);
    expect(field.state).toBe("won");
  });
});

describe("icons", () => {
  test("every icon is sixteen pixels square, in colours the palette has", async () => {
    const source = await Bun.file(new URL("../src/room/icons.ts", import.meta.url)).text();
    const art = source.slice(source.indexOf("const ART = {"), source.indexOf("} as const;"));
    const icons = [...art.matchAll(/(\w+): `\n([\s\S]*?)`/g)];
    expect(icons.length).toBeGreaterThan(30);
    for (const [, name, rows] of icons) {
      const lines = rows!.split("\n");
      expect(`${name}: ${lines.length} rows`).toBe(`${name}: 16 rows`);
      for (const line of lines) {
        expect(`${name}: ${line}`).toMatch(/^\w+: [.kwsgbBcCyormGlt]{16}$/);
      }
    }
  });
});
