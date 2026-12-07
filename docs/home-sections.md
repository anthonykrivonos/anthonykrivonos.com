# Editing Projects

The homepage uses the existing repo-backed Markdown CMS. Edit these files in
any text editor or GitHub's file editor; no React or HTML changes are needed:

- `content/projects/post-agi.md`: Projects → Post-AGI.
- `content/projects/pre-agi.md`: Projects → Pre-AGI.

The page supplies the section headings and always puts Post-AGI before Pre-AGI.
Projects appears below News, after Writing. Career details live only in the CV,
not in a separate homepage section. The CV page link comes first on the same
line as the footer's GitHub and LinkedIn links, without an inline PDF download
link. The project entries live in these two files and can be edited directly.
Empty sections still show their headings so they are ready to fill in.
Research evidence and date choices are recorded in [project sources](project-sources.md).

## Add Date, Title, and Description entries

Add entries to the `projects` list in the YAML block at the top of either file.
The page shows plain bullet points without dividers. Each bullet has its title
followed by the date on the first line, with the description on the lines below.
Long text wraps naturally on small screens.
All content is ordinary static HTML, readable without JavaScript.

Example only, not a real project:

```markdown
---
updated: 2026-12-03
projects:
  - date: "2026-12-03"
    title: "Your project title"
    url: "https://example.com"
    description: >-
      What you built, what it does, and one interesting detail.
      This line continues the same description.
  - date: "2023-12-01"
    title: "Another project, without a link"
    description: "A short description."
---

Your existing Markdown notes and [extra links](https://example.com/docs) can stay here.
```

- **Date:** use a quoted `"YYYY-MM"` or `"YYYY-MM-DD"` value. Project dates
  display only month and year, such as `12/26`, even when an exact day is stored.
  A year-only `"YYYY"` value stays year-only until its month is confirmed.
  Writing and News keep their existing full-date format.
- **Title:** plain text. The optional `url` makes it clickable.
- **Description:** plain text with optional `[link label](https://example.com)`
  links, such as a Reddit post. Use `>-` for a wrapped paragraph or `|-` to keep
  intentional line breaks. Link labels must be plain text. Other Markdown or
  HTML is displayed as text, not executed.
- **URL:** optional; an `https://` or `http://` link, or a local path like `/blog/founderata`.
- Duplicate an entry (starting at `- date:`) to add another. Keep the indentation;
  use quoted strings for titles containing colons or other YAML punctuation.
- File order is display order. Projects are not automatically sorted or moved
  between Pre-AGI and Post-AGI.
- Remove the `projects` field or use `projects: []` for no structured entries.
- `updated` is the section's last edit date for the sitemap, not an entry date.

Required fields, dates, and links are validated on build, with the filename and
entry number in errors. Your Markdown body below the second `---` stays intact
and appears underneath the structured entries.

## Add freeform text and links

Keep the `---` frontmatter block and update `updated` to the date of your edit
(`YYYY-MM-DD`). Add Markdown below the comment, or remove the comment first.
The `updated` date is used in the homepage sitemap entry; it is not displayed.

Example only, not real experience or project data:

```markdown
---
updated: 2026-12-03
---

- **[Company or project name](https://example.com)** — Your description.
- **Another entry without a link** — More text.

You can also write a paragraph with an [additional link](https://example.com/docs).
```

Use as many paragraphs, bullets, and links as you need. Bold (`**text**`) and
italic (`*text*`) work too. Entry order is the order in the file; there is no
automatic sorting or date-based classification of projects.

For longer entries, use `#### Project name` in either project file. This keeps the heading hierarchy
under the existing section/subsection headings. Do not repeat `#`, `##`, or
the Post-AGI/Pre-AGI headings in the body.

External web links use the site's existing new-tab behavior. Internal links
such as `[CV](/cv)` stay in the same tab. Long URLs wrap on small screens.
The CMS uses MDX underneath, so invisible comments use `{/* comment */}`,
not HTML comments. For literal braces or angle brackets in prose, use inline
code or escape them with a backslash.

## Preview and publish

Run `bun run dev` and open `http://localhost:4173`; the existing content watcher
rebuilds when any of these Markdown files changes and refreshes open preview
pages automatically after a successful build. Errors are shown in the preview
until fixed. This development-only refresh code never ships in the static site.
Run `bun run check` before publishing. Like the rest of this static site,
public edits appear only after a successful deployment, not immediately on
saving the file. This is not an in-browser WYSIWYG editor.

These files are independent of `content/cv.md`. Homepage edits do not change
the CV page or its PDF/plain-text downloads.
