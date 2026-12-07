# anthonykrivonos.com

A static personal site. Markdown in, plain HTML out, zero client-side JavaScript.

## How it works

React is used only as a build-time template engine. `src/build.tsx` compiles the
markdown in `content/` to React components, renders each route with
`renderToStaticMarkup`, and writes plain HTML to `dist/`. There is no
`Bun.build()` call and no browser bundle, so nothing ships to the client. The
stylesheet is inlined into each page, which means every page is exactly one
HTTP request.

```
content/home.md            the bio on the home page
content/projects/post-agi.md homepage Projects -> Post-AGI
content/projects/pre-agi.md  homepage Projects -> Pre-AGI
content/cv.md              CV content -> /cv, downloadable PDF and plain text
content/blog/<slug>.md     one file per post; filename is the URL slug
data/site.json             name, canonical URL, footer links
public/                    static assets, copied verbatim into dist/
src/build.tsx              the generator
src/mdx-plugin.ts          compiles .md into React components
src/content.ts             discovery + frontmatter validation
src/style.css              the whole design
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
bun test           # includes actual PDF text extraction and pagination checks
bun run check      # typecheck + tests + build
```

The local preview automatically refreshes open pages after successful edits to
`content/`, `src/`, `data/`, or `public/`. Build errors appear in the browser and
clear after a successful save. The refresh script is injected by the development
server only; the published `dist/` files still contain no executable JavaScript.

## Deploying

Vercel, configured by `vercel.json`: `bun install`, `bun run build`, publish
`dist`. Old `/article/*` URLs redirect to `/blog`.

The canonical host is `www`, and `url` in `data/site.json` must match it. The
apex domain is attached to the project with no domain-level redirect, so that
`vercel.json` can send `anthonykrivonos.com/<path>` straight to its final `www`
URL in one hop.
