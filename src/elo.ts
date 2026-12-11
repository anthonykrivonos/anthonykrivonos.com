import { resolve } from "node:path";
import { parse as parseYaml } from "yaml";

/**
 * The rating log behind the chart on the whiteboard in the zoom-out room. It is
 * kept in `content/elo.md` so that it can be updated by hand: the frontmatter
 * names the chart and the rating it is heading for, and each reading is one
 * line of the body, a date and the rating on that date. See "The whiteboard"
 * in docs/room.md.
 */
export interface Elo {
  /** Written across the top of the whiteboard. */
  title: string;
  /** Written smaller, beside the years the chart covers: what the number is a rating of. */
  subtitle: string | null;
  /** The rating being worked towards, drawn as a line across the chart. */
  goal: number | null;
  /** Oldest first. A date is "YYYY-MM-DD", or "YYYY-MM" where only the month is known. */
  readings: [date: string, rating: number][];
}

const FILE = "elo.md";
const EXAMPLE = '"- 2026-12-11: 812"';

/**
 * The date as written if it is a real one in YYYY-MM or YYYY-MM-DD form, and the day it sorts by.
 */
function realDate(text: string): { date: string; day: string } | null {
  const said = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(text);
  if (!said) {
    return null;
  }
  const year = Number(said[1]);
  const month = Number(said[2]);
  const day = said[3] === undefined ? 1 : Number(said[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 1000 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  // A month on its own stands for its first day.
  return { date: text, day: said[3] === undefined ? `${text}-01` : text };
}

/**
 * A rating as a number: digits, with a decimal part, or with commas between its thousands, if it is
 * written so.
 */
function realRating(text: string): number | null {
  return /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(text)
    ? Number(text.replace(/,/g, ""))
    : null;
}

/**
 * What one line of the body says. A list item or a table row that begins with a
 * digit is a reading and has to be a whole one; anything else is prose, a
 * heading or a table's header, and says nothing.
 */
function readLine(line: string): { date: string; rating: string } | "prose" | "broken" {
  const item = /^\s*[-*+]\s+(.*)$/.exec(line);
  if (item) {
    const text = item[1]!.trim();
    if (!/^\d/.test(text)) {
      return "prose";
    }
    // The date, then a colon, a comma, a dash or just a space, then the rating. Anything after that
    // is a note.
    const said =
      /^(\S+?)(?:\s*[:,]\s*|\s+[-–—]\s+|\s+)(\d(?:[\d.,]*\d)?)(?:\s.*|\s*[;,(].*)?$/.exec(text);
    return said ? { date: said[1]!, rating: said[2]! } : "broken";
  }
  if (/^\s*\|/.test(line)) {
    const cells = line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((cell) => cell.trim());
    if (!/^\d/.test(cells[0] ?? "")) {
      return "prose";
    }
    return cells.length >= 2 ? { date: cells[0]!, rating: cells[1]! } : "broken";
  }
  return "prose";
}

/**
 * Parses the log. Throws, naming the line, on anything that looks like a reading but is not one.
 */
export function parseElo(text: string, path = `content/${FILE}`): Elo {
  const source = text.replace(/\r\n?/g, "\n");
  const block = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(source);
  let fm: Record<string, unknown> = {};
  if (block) {
    const parsed: unknown = parseYaml(block[1]!) ?? {};
    if (typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`${path}: frontmatter must be a set of fields`);
    }
    fm = parsed as Record<string, unknown>;
  }
  const words = (field: string): string | null => {
    const value = fm[field];
    if (value === undefined || value === null) {
      return null;
    }
    if (typeof value !== "string" || value.trim() === "") {
      throw new Error(`${path}: frontmatter field "${field}" must be a non-empty string`);
    }
    return value.trim();
  };
  const title = words("title") ?? "Elo";
  const subtitle = words("subtitle");
  const goal = fm.goal ?? null;
  if (goal !== null && (typeof goal !== "number" || !Number.isFinite(goal) || goal <= 0)) {
    throw new Error(`${path}: frontmatter field "goal" must be a number above zero`);
  }

  // Later lines win, so a day that is logged twice keeps the rating it ended on.
  const read = new Map<string, [date: string, rating: number]>();
  const before = block ? block[0].split("\n").length - 1 : 0;
  let fenced = false;
  let commented = false;
  source
    .slice(block ? block[0].length : 0)
    .split("\n")
    .forEach((line, index) => {
      const at = `${path}:${before + index + 1}`;
      // Examples in a code fence or an HTML comment are not readings.
      if (/^\s*(```|~~~)/.test(line)) {
        fenced = !fenced;
        return;
      }
      if (fenced) {
        return;
      }
      if (commented) {
        commented = !line.includes("-->");
        return;
      }
      if (/^\s*<!--/.test(line)) {
        commented = !line.includes("-->");
        return;
      }
      const said = readLine(line);
      if (said === "prose") {
        return;
      }
      if (said === "broken") {
        throw new Error(`${at}: a reading is a date and a rating, as in ${EXAMPLE}`);
      }
      const when = realDate(said.date);
      if (!when) {
        throw new Error(`${at}: "${said.date}" is not a real date in YYYY-MM-DD or YYYY-MM format`);
      }
      const rating = realRating(said.rating);
      if (rating === null) {
        throw new Error(
          `${at}: "${said.rating}" is not a rating; write a number, as in ${EXAMPLE}`,
        );
      }
      read.set(when.day, [when.date, rating]);
    });
  const readings = [...read].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, reading]) => reading);
  return { title, subtitle, goal, readings };
}

/**
 * Loads `content/elo.md`. Null when the site keeps no log, in which case the room has no
 * whiteboard.
 */
export async function loadElo(contentDir = "content"): Promise<Elo | null> {
  const path = resolve(contentDir, FILE);
  const file = Bun.file(path);
  if (!(await file.exists())) {
    return null;
  }
  return parseElo(await file.text(), contentDir === "content" ? `content/${FILE}` : path);
}
