/**
 * What is written on the sticky note on the monitor: the date, and under it
 * how many commits the site's author has made this past week and how many
 * people have ever come to the site, if either is known.
 */

/**
 * A line of handwriting: what it says; how tall its letters are, as a share of the note's width;
 * how far down the note it is written; and whether it is underlined.
 */
export interface Jotted {
  text: string;
  size: number;
  at: number;
  under?: boolean;
}

/** The numbers the note is told, each null or missing if it is not known. */
export interface Counted {
  commits?: number | null;
  visitors?: number | null;
}

const counted = (count: number, one: string) =>
  `${count.toLocaleString("en-US")} ${one}${count === 1 ? "" : "s"}`;

/**
 * The lines of the note for a day. The date is always there. Each number that is known has a line
 * of its own, with a smaller one under it that says what it is a number of; and the fewer there
 * are, the more room each is given.
 */
export function jotted(today: Date, { commits, visitors }: Counted = {}): Jotted[] {
  const date = today.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const known: [string, string][] = [];
  if (typeof commits === "number" && commits >= 0) {
    known.push([counted(commits, "commit"), "this week"]);
  }
  if (typeof visitors === "number" && visitors > 0) {
    known.push([counted(visitors, "visitor"), "so far"]);
  }
  if (!known.length) {
    return [{ text: date, size: 0.2, at: 0.42, under: true }];
  }
  // Two of them fill the note under the date; one sits in the middle of what is left.
  const first = known.length === 2 ? 0.44 : 0.56;
  return [
    { text: date, size: 0.165, at: known.length === 2 ? 0.2 : 0.26, under: true },
    ...known.flatMap(([count, what], i): Jotted[] => [
      { text: count, size: 0.15, at: first + i * 0.3 },
      { text: what, size: 0.105, at: first + i * 0.3 + 0.115 },
    ]),
  ];
}
