# sb2nov résumé template

This is an adaptation of [Sourabh Bajaj's single-column software developer résumé](https://github.com/sb2nov/resume), selected by Anthony for this site.

Upstream source: `sourabh_bajaj_resume.tex` at commit
`7b70fe14876f97180034787f2a7f661597416a17`.
The upstream MIT license is preserved in `LICENSE`. None of the original author's
personal résumé data is included in this template or Anthony's CV.

Retained: letter paper, 11pt serif type, small-cap section headings and horizontal
rules, nested achievement bullets, italic role/date lines, aligned metadata,
and the original `resumeSubheading` / list macro structure.

Adaptations:

- All content and metadata are supplied by escaped placeholders from `content/cv.md`.
- Tectonic/XeTeX replaces a full system pdfLaTeX installation. File-based Latin Modern
  OpenType fonts provide embedded fonts and Unicode text maps; unsupported glyphs
  stop the build. The pdfTeX glyph-map guard is conditional.
- `tabularx` wraps long employer names; explicit space reservations avoid stranded
  section/role headings. Compilation rejects overfull boxes rather than publishing
  clipped text.
- The first public contact sits beside the name; remaining profile links are on the
  next line. No private email/phone or unverified location is filled in.
- There are no running page headers, footers, photos, skill ratings, or icon fonts.

The resulting PDF contains selectable text and is tested for extraction order.
Like the original, this is not a tagged-PDF or certified PDF/UA implementation.
The web companion uses semantic HTML and system serif fonts; it follows the same
layout but is not a pixel-identical browser rendering of LaTeX.
