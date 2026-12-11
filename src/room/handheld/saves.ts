/**
 * Where the game on the handheld keeps a run, and how its menu was left: in
 * the browser, where on a machine of its own it keeps two files. It saves
 * after every move, so a visitor who leaves in the middle of a fight finds
 * the fight where they left it.
 */
import type { Prefs, SaveIo } from "slay-the-cli/src/cli/io/saves";
import {
  clampAscension,
  isCharacterId,
  validateSavedRun,
} from "slay-the-cli/src/cli/text/runlogic";

/** What the run and the menu are kept under. */
export const KEPT = { run: "room.slay.save", menu: "room.slay.prefs" } as const;

/** As much of a browser's storage as is used: which may refuse, or not be there at all. */
export type Shelf = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The browser's own storage, or null where a visitor has it switched off. */
export function shelf(): Shelf | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The game's saves, kept on a shelf: or nowhere, if there is none, in which case the game is played
 * all the same and nothing of it is found again. What is read back is checked by the game's own
 * rules before it is believed, since anything may have been put there, and a newer game may not
 * know an older one's run.
 */
export function savesOn(kept: Shelf | null): SaveIo {
  const read = (key: string): unknown => {
    try {
      return JSON.parse(kept?.getItem(key) ?? "null") as unknown;
    } catch {
      return null;
    }
  };
  const write = (key: string, value: unknown) => {
    try {
      kept?.setItem(key, JSON.stringify(value));
    } catch {
      /* Full, or refused: the game goes on unsaved. */
    }
  };
  return {
    dir: "",
    readSave: () => validateSavedRun(read(KEPT.run)),
    writeSave: (game) => write(KEPT.run, game),
    deleteSave() {
      try {
        kept?.removeItem(KEPT.run);
      } catch {
        /* Then it is found again, and discarded then. */
      }
    },
    readPrefs() {
      const raw = read(KEPT.menu);
      const out: Prefs = {};
      if (typeof raw !== "object" || raw === null) {
        return out;
      }
      const { seed, character, ascension, color, vimKeys } = raw as Record<string, unknown>;
      if (typeof seed === "string" && seed.trim().length > 0) {
        out.seed = seed;
      }
      if (isCharacterId(character)) {
        out.character = character;
      }
      if (ascension !== undefined) {
        out.ascension = clampAscension(ascension);
      }
      if (typeof color === "boolean") {
        out.color = color;
      }
      if (typeof vimKeys === "boolean") {
        out.vimKeys = vimKeys;
      }
      return out;
    },
    writePrefs: (prefs) => write(KEPT.menu, prefs),
  };
}
