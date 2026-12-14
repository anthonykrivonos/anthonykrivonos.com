# anthonykrivonos.com

A static personal site. Markdown in, plain HTML out. Every page is complete
without JavaScript. A hidden zoom-out effect reveals an interactive room.

## How it works

React is used only as a build-time template engine. `src/build.tsx` compiles the
markdown in `content/` to React components, renders each route with
`renderToStaticMarkup`, and writes plain HTML to `dist/`. The stylesheet is
inlined into each page. A deferred browser script records Vercel Web Analytics;
the zoom-out room loads separately, only where it can run.

Enable **Web Analytics** in the Vercel project before deploying. Page views include
completed navigations inside the room’s browser. In **Analytics → Events** (Pro or
Enterprise), `scene_requested`, `scene_opened`, and `scene_room_viewed` show how
many visits progress from the first gesture to seeing the desktop and then the room.
`scene_object_viewed` records arrival at an object; `scene_interaction` counts use of
each control once per scene visit. No typed commands, guestbook strokes, or pointer
coordinates are included in analytics.

```
content/home.md            the bio on the home page
content/projects/post-agi.md homepage Projects -> Post-AGI
content/projects/pre-agi.md  homepage Projects -> Pre-AGI
content/cv.md              CV content -> /cv, downloadable PDF and plain text
content/elo.md             table tennis rating log -> the whiteboard in the room
content/blog/<slug>.md     one file per post; filename is the URL slug
data/site.json             name, canonical URL, footer links
public/                    static assets, copied verbatim into dist/
src/build.tsx              the generator
src/mdx-plugin.ts          compiles .md into React components
src/content.ts             discovery + frontmatter validation
src/style.css              the whole design
src/room/                  the zoom-out room, bundled to dist/room/
api/                       the two functions the room asks things of
```

## Writing a post

Add a file to `content/blog/`. The filename becomes the URL. All three
frontmatter fields are required and the build fails without them:

```markdown
---
title: The Title
date: 2026-01-30
summary: One sentence, shown on the blog index.
---

Body goes here.
```

Add `updated: 2026-02-14` after a substantive edit. It sets the post's
modified date in the sitemap, the feed and its structured data. `content/home.md`
takes the same field. The sitemap is built from the pages the build writes, so a
new post or page is listed without touching anything else.

Images live in `public/img/` and are referenced as `/img/name.webp`.

## Editing Projects

Edit `content/projects/post-agi.md` and `content/projects/pre-agi.md` to add your
own text and links. Projects appears below News, with Post-AGI above Pre-AGI.
Add `projects` entries in the YAML block with `date`, `title`, `description`, and
an optional `url` for the title link. Descriptions support Markdown links, and dates
can retain year-only or month-only precision when the exact day is unknown.
Existing Markdown bodies remain supported below the entries. Career details live
only in `content/cv.md`.
Use ordinary Markdown paragraphs and `[link text](https://example.com)` links in the body.
See [homepage section authoring guide](docs/home-sections.md) for examples,
preview instructions, and heading conventions. These files do not alter the CV.

## Editing the CV

Edit `content/cv.md`; every build renders the same validated Markdown to `/cv`,
`/cv/anthony-krivonos.pdf`, and `/cv/anthony-krivonos.txt`. The PDF uses the selected
[sb2nov LaTeX résumé template](https://github.com/sb2nov/resume), with embedded serif
fonts, small-cap section rules, and aligned dates. Markdown is converted into
escaped LaTeX and compiled locally by a checksum-pinned Tectonic binary; the first
build downloads the compiler and TeX resources. No browser, Python, global TeX
installation, or external PDF service is required.
See [CV authoring guide](docs/cv.md) for the schema, supported build platforms,
formatting rules, attribution, source provenance, and the one unconfirmed project year.

## Logging an Elo reading

Add a line to `content/elo.md`: the date, then the rating.

```md
- 2026-12-11: 812
```

The whiteboard in the zoom-out room draws its chart from that list at the next
build: the months along the bottom, the scale up the side, each reading, and
the goal named at the top of the file as a line across the chart. Nothing about
the chart is laid out by hand. The lines can be in any order, a month alone
(`2026-12`) stands for its first day, and anything after the rating is a note.
A line that is not a real date and a number stops the build and says which line
it was. See [the room guide](docs/room.md#the-whiteboard) for the other forms a
line can take and how the chart is made from them.

## The zoom-out room

Zooming out of a page (a trackpad pinch, Cmd/Ctrl + minus, or two fingers drawn
together on a phone), or scrolling on down from the end of it, reveals it on a
1990s computer, in a bedroom on a wet evening that can be looked around. The
page stays live on the monitor, and the computer around it works: it has a
Start menu, a file manager holding the site's writing, a command prompt and a
game, and following a link browses the site without leaving it.

There are things in the room to go to as well: a telescope that shows tonight's
sky, two posters, a radio-cassette player with a tape in it, a handheld that
plays [Slay the CLI](https://github.com/anthonykrivonos/slay-the-cli), a note on
the monitor with the date, the week's commits and how many have visited, the
monitor's own switch, a visitors' book on the desk that anyone may write in
with a pencil, and on the shelf over the desk a whiteboard that keeps count of
a table tennis rating.

It runs in any browser that can draw with a graphics card, at a desk or on a
phone. Once the room is ready, the footer offers a **Scroll Down ↓** button on
desktop. On mobile it shows **Keep scrolling** and a down arrow on a separate
line below the links; swipe up again at the bottom to enter. Each page also
carries a small inline gate that loads the room where
it can run; the served HTML is otherwise unchanged and contains no `<canvas>`. Set `"room": false` in `data/site.json` to build
without it.

The two posters on the room's wall are `public/img/poster-finals.jpg` and
`public/img/poster-interstellar.jpg`, and the print on the bed's blanket is
`public/img/blanket-hot-wheels.webp`, and the photograph on the bookshelf is
`public/img/photo-bridge.webp`. What is heard there is in `public/audio/`: the
music the speakers on the desk play once one of them is clicked, the rain, the
click of the speakers' switch, the tape, the monitor's picture tube as it
is switched off and on, and the visitors' book's leaves, pencil and eraser. The telescope's sky is in `public/sky/`, made from
public data by `bun run sky:catalog`.

The site asks two things of a server, and is complete without either. The
note's numbers come from `/api/note` (`api/note.ts`). It answers with nothing set up. To count visitors it
wants a Redis store that is spoken to over HTTP (`KV_REST_API_URL` and
`KV_REST_API_TOKEN`, or Upstash's own two names for them), and to count commits
made in private, a `GITHUB_TOKEN`.

What is written in the visitors' book is kept by `/api/book` (`api/book.ts`),
with the IP address it was written from, which is shown to nobody but the
book's owner. It wants a private Vercel Blob store connected to the project
(`BLOB_READ_WRITE_TOKEN`), and a secret of the owner's making in
`BOOK_ADMIN_KEY`, with which the owner can rub out anybody's writing and see
where it came from (`bun scripts/book.ts`). Without the store the book still
opens, and what a visitor writes in it stays in their own browser.

See [the room guide](docs/room.md) for how to change any of these, the
controls, how it works, what it takes over, what it costs, and whose work it
borrows.

## Automated readers

Every page serves its complete content as static HTML, with one main-content
landmark, a clear heading hierarchy, canonical URLs, and Schema.org metadata.
The collapsible project groups use native HTML: closing a group never removes
its entries from the response. Counts update from the project lists and sit
vertically centered next to each heading.

Each build also regenerates `/llms.txt` (a public-page index) and `/llms-full.txt`
(the complete text of all public pages, with source URLs, headings, and links).
These exports come from rendered HTML, not raw source files, so editor comments
and unused frontmatter are not exposed. They exclude the 404 page, navigation,
UI-only counts, and download controls. New published pages are included
alongside the sitemap automatically. The existing plain-text CV remains available.
The llms files are an optional convenience, not a guarantee that every AI uses them.

`robots.txt` permits crawlers. AI services can still apply their own crawling,
indexing, and visibility policies; local checks cannot guarantee inclusion.

## Commands

```sh
bun install
bun run dev        # http://localhost:4173, rebuilds and refreshes on saved changes
bun run build      # -> dist/
bun run typecheck
bun run lint       # ESLint, with typescript-eslint's strict, type-aware rules
bun run format     # Prettier, over the TypeScript (format:check only looks)
bun test           # includes actual PDF text extraction and pagination checks
bun run check      # typecheck + lint + format:check + tests + build
bun run room:check # the zoom-out room, in a real Chromium-based browser
bun run sky:fetch  # the public data the telescope's sky is made from, into .cache/sky/
bun run sky:catalog # public/sky/ from that data (run by hand; its output is committed)
```

The TypeScript is kept by two tools, and `bun run check` fails where either
would change anything. Prettier lays it out (`.prettierrc.json`: its defaults,
at 100 columns). ESLint (`eslint.config.js`) holds it to typescript-eslint's
strict and stylistic rules, which read the types, and to a few more: braces
round every block, one declaration to a statement, type-only imports marked as
such, a return type on whatever a module exports, and no name that hides
another. The few places a rule is set aside say why, on the line. The compiler
(`tsconfig.json`) is strict, and checks every index. It is not asked to find
what is unused, or a function that does not always return: the game the
handheld plays is compiled from its own TypeScript, which was not written to
that, so those are ESLint's to find here.

The local preview automatically refreshes open pages after successful edits to
`content/`, `src/`, `data/`, or `public/`. Build errors appear in the browser and
clear after a successful save. The refresh script is injected by the development
server only.

## Deploying

Vercel, configured by `vercel.json`: `bun install`, `bun run build`, publish
`dist`. Old `/article/*` URLs redirect to `/blog`.

The canonical host is `www`, and `url` in `data/site.json` must match it. The
apex domain is attached to the project with no domain-level redirect, so that
`vercel.json` can send `anthonykrivonos.com/<path>` straight to its final `www`
URL in one hop.
