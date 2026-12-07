# Editing the CV

`content/cv.md` is the only content source, using the site's repository-backed
Markdown/frontmatter CMS. Every build produces:

- `/cv`: semantic static HTML in the selected classic résumé style.
- `/cv/anthony-krivonos.pdf`: the **sb2nov LaTeX template**, compiled to a text-based PDF.
- `/cv/anthony-krivonos.txt`: plain UTF-8 text for tools that prefer it.

The homepage footer links to the CV before GitHub and LinkedIn on the same line.
There is no homepage PDF-download link. Downloads remain available on the CV
page, keep stable filenames, and revalidate caches in production.
The HTML page has its own canonical URL and sitemap entry. PDF/text downloads
have attachment headers and are excluded from indexing to avoid duplicate results.

The full CV is present in the initial HTML response, with semantic headings,
sections, paragraphs, and lists. Scrapers do not need JavaScript, browser rendering,
OCR, or a login. Automated tests extract the HTML content and PDF text in source
order and compare them with the same Markdown-derived plain text. `robots.txt`
allows crawling and `/cv` is listed in `sitemap.xml`. Proprietary résumé parsers
are not tested; production crawler access must be checked after deployment.

## Selected generator and template

The user chose [sb2nov/resume](https://github.com/sb2nov/resume), not the previous
hand-drawn PDF layout. `src/templates/sb2nov/resume.tex` preserves its serif type,
small-cap section rules, italic role/date lines, and nested bullet formatting.
Its MIT license and adaptation notes are in the same directory.

Pipeline: Markdown → validated shared model → escaped LaTeX → Tectonic → PDF.
The HTML and plain-text downloads use that same validated content model.
No second résumé is maintained by hand, and no content is uploaded to a PDF service.

The PDF uses US Letter, 10pt base type (smaller achievement bullets as upstream),
embedded Latin Modern fonts, and real Unicode text. One primary text column has
conventional right-aligned date/location labels; the template uses LaTeX alignment
tables internally, not a multi-column résumé/sidebar. Text extraction and reading
order are tested. It is not a tagged-PDF generator; no PDF/UA, PDF/A, or universal
applicant tracking system (ATS) compatibility certification is claimed.

## Frontmatter

Required fields: `name`, `title`, `description`, `updated`, `links`.
`updated` is a real ISO date (`YYYY-MM-DD`); update it after substantive content edits.
Each link has `label` and `url`, using HTTPS, `mailto:`, or `tel:`. Only include
contact details approved for public use. Links are right-aligned beside the name
in HTML and PDF and wrap on narrow screens. The plain-text download includes the destinations.

The following is **example data**, not Anthony's employment history:

```markdown
---
name: Example Person
title: Curriculum Vitae
description: Software engineer specializing in distributed systems.
updated: 2026-01-15
links:
  - label: Website
    url: https://example.com
  - label: Email
    url: mailto:hello@example.com
---

## Summary

A short, factual professional summary.

## Experience

### Example Company | San Francisco, CA

Senior Software Engineer | January 2022 - December 2025

- Delivered a specific, verifiable result.
- Include metrics only when accurate and appropriate to publish.

## Education

### Example University | New York, NY

Bachelor of Science in Computer Science | 2021

- Optional verified academic distinction.

## Skills

Languages: Python, TypeScript. Systems: PostgreSQL, Linux.
```

## Formatting rules

- `##` creates a standard section such as Summary, Experience, Education, or Skills.
- `###` starts an employer, school, or project. Add ` | Location` to align a location
  on its right; omit the separator entirely when unknown or inapplicable.
- The first paragraph after `###` is the italic subtitle/role. Optional ` | Dates`
  aligns dates on the right. Each of these lines supports at most one separator.
- Use unambiguous month/year dates and reverse-chronological roles. Do not guess
  dates or infer “Present.” Scale AI's December 2023 end and Toma's January 2024
  start / Present status were confirmed directly by Anthony.
- Use flat `-` bullet lists for achievements. They become nested bullets under
  the employer automatically; do not manually nest Markdown lists.
- Paragraphs outside entries remain full-width normal text.
- Simple emphasis is accepted and normalized to text; visual hierarchy comes from
  the template. Markdown links such as `[SayHi](https://www.sayhi.pro)` show a clickable
  label in HTML and PDF; the plain-text download includes the destination URL.
- No HTML/MDX, images, Markdown tables, numbered/nested lists, checkboxes, or code.
  Unsupported constructs stop the build rather than silently dropping content.
- All content is escaped before reaching LaTeX, and the compiler uses `--untrusted`
  to disable its known-insecure features. Raw TeX is not an authoring escape hatch.
- Missing font glyphs or text that overflows margins stop the build. Shorten an
  overly long header/date/URL rather than publishing a clipped résumé.
- Long CVs paginate automatically. Browser printing hides site navigation and
  controls; the generated LaTeX PDF is the canonical downloadable layout.

## Content status

The expanded CV incorporates Anthony's supplied **December 2023 résumé**,
`Anthony Krivonos - Resume.docx`, plus direct date corrections in this chat:

- Scale AI ended in December 2023; the source résumé's outdated “present” was replaced.
- Toma began in January 2024 and continues to Present, as confirmed by Anthony.
- All five earlier employers, all four projects/ventures, the degree/GPA and
  university leadership roles, all ten courses, technical skills, and interests
  were retained. Prose was lightly edited without inventing achievements.
- The old heading “Courses & Certifications” was changed to “Coursework”: the
  source lists courses but does not name any certifications.
- SayHi remains included, but its year is omitted because the source says
  “20222” and the intended year has not been confirmed.
- Anthony explicitly excluded the old résumé's phone number and Columbia email.
  His forwarding-destination Gmail address must not appear in this public file.
  Only a working, intended-for-public-use domain alias may be added later.
- Do not infer missing employment months, job locations, additional Toma metrics,
  credentials, or company developments. Do not copy private source attachments
  into the public site repository.

Public supporting sources for the existing Toma description:

- https://www.anthonykrivonos.com/ — co-founder/CTO role.
- https://www.ycombinator.com/companies/toma — founder listing and Winter 2024 batch.
- https://a16z.com/announcement/investing-in-toma/ — automotive voice AI and Scale AI background.
- https://www.finta.com/founders/toma — prior engineering work at Lyft and Scale AI.

## Build and check

```sh
bun install --frozen-lockfile
bun run cv:setup    # optional: prefetch the pinned compiler
bun run check      # typecheck + tests + full static build
bun run dev        # http://localhost:4173/cv
```

The build automatically downloads a pinned official Tectonic release into ignored
`.cache/cv-tools/` and verifies the archive's SHA-256 checksum before execution.
The configured targets cover Apple Silicon macOS and x64/ARM64 Linux, including
Vercel's Linux build environment; other targets fail with an explicit message.
No global TeX installation, Python, or browser runtime is needed.

The first compilation also fetches required TeX packages/fonts into Tectonic's
normal cache. A cold build therefore needs network access to GitHub and the
Tectonic bundle host. Later builds reuse the caches. Do not bypass certificate or
checksum failures. Binaries, temporary compiler files, and generated PDFs are not
committed. A future deployment must verify the actual Vercel build and download;
local Linux target configuration is not itself proof of a successful deployment.

Tests compile actual PDFs and verify text preservation, reading order, embedded
fonts, contact links, metadata, multi-page flow, unsupported glyph detection,
LaTeX escaping, and optional aligned dates/location. The development server uses
the same download types and filenames as Vercel, with caching disabled locally. `PORT` selects another local port.

Building locally does not publish anything. The existing deployment process is
unchanged: a production push/deploy requires the user's request.
