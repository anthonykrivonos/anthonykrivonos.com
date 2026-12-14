import { basename } from "node:path";
import type { SiteFiles } from "./os/host.ts";
import type { Tracked } from "./scene/charted.ts";
import type { Piece } from "./scene/sound.ts";

export interface RoomBuild {
  /**
   * Inline `<script>` that loads the room where the browser supports it. It also names the rest of
   * the room's files, for the room to send for.
   */
  gate: string;
  /** Public path of the room's entry module. */
  entry: string;
  /** Every file written, with its size in bytes. */
  files: { path: string; size: number }[];
}

const source = (name: string) => new URL(`./${name}`, import.meta.url).pathname;

/**
 * Where the site keeps what is heard in the room, as public paths, if it keeps any: the music its
 * speakers play, with how it goes round, without which they play a short tune of their own; the
 * rain, without which there is none to hear; the click of the speakers' switch, without which it is
 * a silent one; the tape in the radio-cassette player, without which that does not play; what the
 * monitor's picture tube says as its display is switched on, and off, without which its button only
 * clicks; and what the visitors' book is heard by, a leaf going over, a pencil and an eraser,
 * without which it makes no sound.
 */
export interface RoomSounds {
  music?: Piece | null;
  rain?: string | null;
  switch?: string | null;
  tape?: string | null;
  tube?: { on?: string | null; off?: string | null };
  paper?: { page?: string | null; pencil?: string | null; eraser?: string | null };
}

/** What a room is made from. All of it is the site's to give, and none of it has to be given. */
export interface RoomSources {
  /**
   * The site's own content: the computer on the monitor files it in its folders and menus. It is
   * written into the bundle, so the files change name whenever the content does.
   */
  site?: SiteFiles;
  heard?: RoomSounds;
  /**
   * What the telescope's sky is made of, as `scripts/sky-catalog.ts` describes it and with where
   * each of its files is: without it the telescope is a telescope and nothing more.
   */
  sky?: object | null;
  /**
   * Where the site keeps the hand the sticky note on the monitor is written in, a font, if it keeps
   * one: without it the note is written in whatever hand the visitor's machine has.
   */
  written?: { font?: string | null };
  /**
   * What is kept count of on the whiteboard on the shelf: what the chart of it is called, what the
   * number is, what it is making for, and each reading of it, as the day it was read on and what it
   * was. Without it there is no whiteboard there.
   */
  tracked?: Tracked | null;
}

/**
 * Bundles the room into `<outdir>/room/` under content-hashed names and returns the gate that
 * points at it. The gate is independent of the site's analytics.
 */
export async function buildRoom(
  outdir: string,
  { site, heard = {}, sky = null, written = {}, tracked = null }: RoomSources = {},
): Promise<RoomBuild> {
  const stage = await Bun.build({
    entrypoints: [source("stage.ts")],
    outdir: `${outdir}/room`,
    naming: { entry: "[name]-[hash].[ext]", chunk: "[name]-[hash].[ext]" },
    target: "browser",
    format: "esm",
    // The 3D room and the computer's software are imported on demand, so each lands in a chunk of
    // its own.
    splitting: true,
    minify: true,
    define: {
      ROOM_SITE: JSON.stringify(site ?? null),
      ROOM_TRACK: JSON.stringify(heard.music ?? null),
      ROOM_RAIN: JSON.stringify(heard.rain ?? null),
      ROOM_SWITCH: JSON.stringify(heard.switch ?? null),
      ROOM_TAPE: JSON.stringify(heard.tape ?? null),
      ROOM_TUBE: JSON.stringify({ on: heard.tube?.on ?? null, off: heard.tube?.off ?? null }),
      ROOM_PAPER: JSON.stringify({
        page: heard.paper?.page ?? null,
        pencil: heard.paper?.pencil ?? null,
        eraser: heard.paper?.eraser ?? null,
      }),
      ROOM_SKY: JSON.stringify(sky),
      ROOM_SKY_HERE: JSON.stringify(!!sky),
      // The numbers on the note are asked of the site's one function: see api/note.ts.
      ROOM_NOTE: JSON.stringify({ font: written.font ?? null, tally: "/api/note" }),
      // And what is written in the visitors' book is kept by another: see api/book.ts.
      ROOM_BOOK: JSON.stringify("/api/book"),
      ROOM_BOARD: JSON.stringify(tracked),
    },
  });
  if (!stage.success) {
    throw new AggregateError(stage.logs, "The room bundle failed to build");
  }
  const entryFile = stage.outputs.find((output) => output.kind === "entry-point");
  if (!entryFile) {
    throw new Error("The room bundle has no entry point");
  }
  const entry = `/room/${basename(entryFile.path)}`;

  const gate = await Bun.build({
    entrypoints: [source("gate.ts")],
    target: "browser",
    format: "iife",
    minify: true,
  });
  if (!gate.success) {
    throw new AggregateError(gate.logs, "The room gate failed to build");
  }
  const code = (await gate.outputs[0]!.text()).trim();
  if (/<\/script/i.test(code) || code.includes("<!--")) {
    throw new Error("The room gate cannot be inlined safely");
  }

  // Everything but the entry is fetched when it is wanted. The entry is told what there is, so that
  // it can be sent for sooner than that without being run. But not the telescope's sky, which is
  // sent for when someone goes to the telescope, and by few who come: nor the game the handheld
  // plays, which is sent for when someone picks the handheld up; nor what makes the visitors' book
  // one that can be written in, which is sent for when someone goes to open it.
  const later = /^(sky|handheld|book)-/;
  const rest = stage.outputs
    .filter((output) => output.kind === "chunk" && !later.test(basename(output.path)))
    .map((output) => `/room/${basename(output.path)}`)
    .sort();

  return {
    entry,
    gate: `<script data-room="${entry}" data-ahead="${rest.join(" ")}">${code}</script>`,
    files: stage.outputs.map((output) => ({
      path: `${outdir}/room/${basename(output.path)}`,
      size: output.size,
    })),
  };
}

/** Adds the gate to a rendered page, just before `</body>`. */
export function withGate(html: string, gate: string): string {
  const index = html.lastIndexOf("</body>");
  if (index < 0) {
    throw new Error("The page has no </body> to place the room gate before");
  }
  return html.slice(0, index) + gate + html.slice(index);
}
