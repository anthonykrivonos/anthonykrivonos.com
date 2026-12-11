import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { parseCv, loadCv, cvText, cvSections, type Cv as CvData } from "../src/cv.ts";
import { renderCvPdf, cvLatex, escapeLatex } from "../src/cv-pdf.ts";
import { Cv } from "../src/pages/Cv.tsx";
import { Layout } from "../src/components/Layout.tsx";
import { siteData } from "../src/content.ts";
import config from "../vercel.json";

/** As much of what pdf.js says of a link in a page as is looked at here. */
interface Annotation {
  subtype: string;
  url: string;
  rect: number[];
}

const sample = `---
name: Example Person
title: Curriculum Vitae
description: Example CV for automated tests.
updated: 2026-01-15
links:
  - label: Website
    url: https://example.com
---

## Summary

Software engineer with **systems** experience.

## Experience

### Example Company

Software Engineer | January 2020 - December 2025

- Built reliable software.
- Published [documentation](https://example.com/docs).

## Education

Example University | Bachelor of Science | 2020
`;
// Compare content independently of list marks, column separators, and typographic quotes.
const normalize = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/[’‘]/gu, "'")
    .replace(/[“”]/gu, '"')
    .replace(/[•◦|]/gu, " ")
    .replace(/(^|\s)-(?=\s)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

async function inspectPdf(cv: CvData) {
  const buffer = await renderCvPdf(cv);
  const task = getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: false,
    fontExtraProperties: true,
  });
  const doc = await task.promise;
  return { buffer, task, doc };
}

function visibleCvText(cv: CvData) {
  return cvText(cv, false);
}

describe("CV Markdown contract", () => {
  test("parses the CMS file and emits the same order in text and HTML", () => {
    const cv = parseCv(sample);
    expect(cv.name).toBe("Example Person");
    expect(cv.updated.toISOString()).toBe("2026-01-15T00:00:00.000Z");
    expect(cvText(cv)).toContain("documentation (https://example.com/docs)");
    const html = renderToStaticMarkup(<Cv cv={cv} />);
    expect(html).toMatch(/<a href="https:\/\/example\.com\/docs"[^>]*>documentation<\/a>/);
    expect(html).toContain('download="anthony-krivonos.pdf"');
    expect(html).toContain('type="application/pdf"');
    expect(html.match(/<h1>/g)?.length).toBe(1);
    expect(html).toContain('id="cv-section-1">Experience</h2>');
    expect(html).toContain("<h3>Example Company</h3>");
    expect(html).toContain("<span>January 2020 - December 2025</span>");
    expect(html).not.toMatch(/<script|<table|<img/);
    expect(parseCv(sample.replaceAll("\n", "\r\n"))).toEqual(cv);
  });

  test.each([
    ["missing frontmatter", "## Summary\n\nText"],
    ["missing name", sample.replace("name: Example Person\n", "")],
    ["empty body", sample.slice(0, sample.indexOf("## Summary"))],
    ["bad date", sample.replace("2026-01-15", "2026-02-30")],
    ["bad URL", sample.replace("https://example.com\n", "javascript:alert(1)\n")],
    ["unsafe body URL", sample.replace("https://example.com/docs", "javascript:alert")],
    ["extra H1", sample.replace("## Summary", "# Summary")],
    ["nested bullets", `${sample}\n- Parent\n  - Nested\n`],
    ["numbered list", `${sample}\n1. Numbered\n`],
    ["HTML", `${sample}\n<div>Hidden layout</div>\n`],
    ["image", `${sample}\n![Headshot](/img/me.webp)\n`],
    ["table", `${sample}\n| A | B |\n| - | - |\n| C | D |\n`],
    ["checkbox", `${sample}\n- [x] Done\n`],
    ["code", `${sample}\n\`\`\`js\nalert(1)\n\`\`\`\n`],
    ["empty section", `${sample}\n## Empty\n`],
    [
      "unknown metadata",
      sample.replace("title: Curriculum Vitae", "typo: ignored\ntitle: Curriculum Vitae"),
    ],
  ])("rejects %s rather than silently losing content", (_label, source) => {
    expect(() => parseCv(source)).toThrow();
  });

  test("escapes ordinary text in HTML", () => {
    const html = renderToStaticMarkup(
      <Cv cv={parseCv(sample.replace("Example Person", "A & B"))} />,
    );
    expect(html).toContain("A &amp; B");
  });
});

test("expanded CV retains the supplied résumé and confirmed dates without private contacts", async () => {
  const cv = await loadCv();
  const text = cvText(cv);
  const sections = cvSections(cv);
  const entries = sections.flatMap((section) =>
    section.blocks.filter((block) => block.type === "entry"),
  );
  expect(entries.map((entry) => entry.name)).toEqual([
    "Toma, Inc.",
    "Scale AI",
    "Lyft",
    "Paraworks",
    "Various Startups",
    "Side Projects",
    "Columbia University",
  ]);
  expect(entries.find((entry) => entry.name === "Toma, Inc.")?.dates).toBe(
    "January 2024 - December 2026",
  );
  expect(entries.find((entry) => entry.name === "Scale AI")?.dates).toBe(
    "May 2022 - December 2023",
  );
  expect(entries.find((entry) => entry.name === "Columbia University")?.dates).toBe("");
  for (const phrase of [
    "$5M ARR",
    "2M requests a day",
    "5+ commercial and federal customers",
    "over a million users",
    "SayHi",
    "AlgoRaven",
    "Crave",
    "B.S.E. in Computer Engineering",
    "audio engineering",
  ]) {
    expect(text).toContain(phrase);
  }
  expect(text).not.toMatch(
    /PENDING|20222|@(?:columbia\.edu|gmail\.com)|\b\d{3}[- )]\s*\d{3}[- ]\d{4}\b/i,
  );
  expect(cv.links.every((link) => !link.url.startsWith("tel:"))).toBe(true);
});

describe("CV web scraping", () => {
  test("the complete authored CV and a fixture extract from static HTML in source order without JavaScript", async () => {
    for (const cv of [await loadCv(), parseCv(sample.replace("Example Person", "A & B"))]) {
      const html = renderToStaticMarkup(<Cv cv={cv} />);
      let text = "";
      await new HTMLRewriter()
        .on("article.cv-document", {
          text(chunk) {
            text += chunk.text;
          },
        })
        .on("article.cv-document *", {
          element(el) {
            if (["h1", "h2", "h3", "p", "li", "span"].includes(el.tagName)) {
              el.onEndTag(() => {
                text += " ";
              });
            }
          },
        })
        .transform(new Response(html))
        .text();
      // HTMLRewriter preserves entity spelling. Escape the expected plain text
      // through React too, so entities cannot mask missing or reordered content.
      expect(normalize(text)).toBe(normalize(renderToStaticMarkup(<>{visibleCvText(cv)}</>)));
      expect(html.replace(/<img\b[^>]*class="cv-social-icon"[^>]*alt=""[^>]*>/g, "")).not.toMatch(
        /<script|<iframe|<canvas|<img|<table|aria-hidden|\bhidden=/,
      );
      expect(html.match(/<h1>/g)?.length).toBe(1);
      expect(html.match(/<h2\b/g)?.length).toBe(cvSections(cv).length);
      expect(html).toContain('href="/cv/anthony-krivonos.txt"');
    }
  });

  test("the CV page has an indexable canonical URL and no client-side content dependency", async () => {
    const cv = await loadCv();
    const html = renderToStaticMarkup(
      <Layout title="CV" description={cv.description} path="/cv" css="">
        <Cv cv={cv} />
      </Layout>,
    );
    expect(html).toContain(`<link rel="canonical" href="${new URL("/cv", siteData.url).href}"`);
    expect(html).toContain('name="robots" content="index, follow, max-image-preview:large"');
    expect(html).toContain('type="application/ld+json"');
    expect(html).not.toMatch(/<script(?! type="application\/ld\+json")/);
    expect(html).not.toContain("noindex");
    expect(html).toContain("January 2024 - December 2026");
    expect(html).toContain("May 2022 - December 2023");
  });
});

describe("PDF parsability", () => {
  test("standard fixture is one page, text-only, linked, and extracts in source order", async () => {
    const cv = parseCv(sample);
    const { buffer, task, doc } = await inspectPdf(cv);
    try {
      expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
      expect(doc.numPages).toBe(1);
      const page = await doc.getPage(1);
      const items = (await page.getTextContent()).items;
      const text = items.map((item) => ("str" in item ? item.str : "")).join(" ");
      expect(normalize(text)).toBe(normalize(visibleCvText(cv)));
      expect(page.view).toEqual([0, 0, 612, 792]);
      // The original sb2nov/XeTeX path is not a tagged-PDF generator. Do not
      // falsely claim PDF/UA semantics; text order and embedded fonts are tested.
      const annotations = (await page.getAnnotations()) as Annotation[];
      expect(annotations.filter((item) => item.subtype === "Link").map((item) => item.url)).toEqual(
        ["https://example.com/", "https://example.com/docs"],
      );
      const metadata = await doc.getMetadata();
      expect(metadata.info).toMatchObject({
        Author: cv.name,
        IsAcroFormPresent: false,
        IsXFAPresent: false,
      });
      const operators = await page.getOperatorList();
      expect(operators.fnArray).not.toContain(OPS.paintImageXObject);
      expect(operators.fnArray).not.toContain(OPS.paintInlineImageXObject);
      // Tectonic compresses PDF object dictionaries: inspect parsed fonts,
      // not raw byte substrings that disappear in object streams.
      for (const fontName of new Set(
        items.flatMap((item) => ("fontName" in item ? [item.fontName] : [])),
      )) {
        const font = page.commonObjs.get(fontName) as { missingFile: boolean; data: Uint8Array };
        expect(font.missingFile).toBe(false);
        expect(font.data.byteLength).toBeGreaterThan(100);
      }
      for (const item of items) {
        if (!("str" in item) || !item.str.trim()) {
          continue;
        }
        const [, , , , left = NaN, bottom = NaN] = item.transform as number[];
        expect(left).toBeGreaterThanOrEqual(35);
        expect(left + item.width).toBeLessThanOrEqual(579);
        expect(bottom).toBeGreaterThanOrEqual(35);
        expect(bottom).toBeLessThanOrEqual(760);
      }
    } finally {
      await task.destroy();
    }
  });

  test("the authored CV extracts completely in source order on any number of pages", async () => {
    const cv = await loadCv();
    const { task, doc } = await inspectPdf(cv);
    try {
      const text: string[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        for (const item of (await page.getTextContent()).items) {
          if ("str" in item) {
            text.push(item.str);
          }
        }
      }
      expect(normalize(text.join(" "))).toBe(normalize(visibleCvText(cv)));
      const links = ((await (await doc.getPage(1)).getAnnotations()) as Annotation[])
        .filter((item) => item.subtype === "Link")
        .slice(0, cv.links.length);
      expect(links.map((item) => item.url)).toEqual(cv.links.map((link) => new URL(link.url).href));
      expect(new Set(links.map((item) => Math.round(item.rect[1]!))).size).toBe(1);
    } finally {
      await task.destroy();
    }
  });

  test("long CV paginates without loss, blank pages, or clipping", async () => {
    const text = Array.from(
      { length: 65 },
      (_, i) =>
        `### Example Role ${i + 1}\n\nJanuary 2020 - December 2025\n\n- Built reliable software and documented the results for the team.\n`,
    ).join("\n");
    const cv = parseCv(`${sample}\n## Additional Experience\n\n${text}`);
    const { task, doc } = await inspectPdf(cv);
    try {
      expect(doc.numPages).toBeGreaterThan(2);
      const allText: string[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const items = (await page.getTextContent()).items.filter(
          (item) => "str" in item && item.str.trim(),
        );
        expect(items.length).toBeGreaterThan(1);
        for (const item of items) {
          if (!("str" in item)) {
            continue;
          }
          allText.push(item.str);
          expect(item.transform[5]).toBeGreaterThanOrEqual(35);
        }
        // No role/section heading is the final text on a page.
        const last = items.at(-1);
        if (last && "str" in last) {
          expect(last.str).not.toMatch(/^(Example Role \d+|Additional Experience)$/);
        }
      }
      expect(normalize(allText.join(" "))).toBe(normalize(visibleCvText(cv)));
    } finally {
      await task.destroy();
    }
  });

  test("common punctuation, accents, ligatures, and visible URLs round-trip", async () => {
    const cv = parseCv(
      sample.replace("Example Person", "José Müller").replace("systems", "efficient office – café"),
    );
    const { task, doc } = await inspectPdf(cv);
    try {
      const page = await doc.getPage(1);
      const text = (await page.getTextContent()).items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ");
      expect(normalize(text)).toBe(normalize(visibleCvText(cv)));
    } finally {
      await task.destroy();
    }
  });

  test("aligned location/dates and literal TeX-sensitive text survive compilation", async () => {
    const cv = parseCv(sample.replace("### Example Company", "### Example Company | Remote"));
    cv.name = "A & B_100%";
    cv.blocks[1] = {
      type: "paragraph",
      text: String.raw`Literal \input{private} costs $20 & earns 10% #1_a.`,
    };
    const { task, doc } = await inspectPdf(cv);
    try {
      const page = await doc.getPage(1);
      const text = (await page.getTextContent()).items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ");
      expect(normalize(text)).toBe(normalize(visibleCvText(cv)));
    } finally {
      await task.destroy();
    }
  });

  test("rejects clipped headers instead of silently publishing overflow", async () => {
    const cv = parseCv(sample);
    cv.links[0]!.label = "unbreakable".repeat(60);
    await expect(renderCvPdf(cv)).rejects.toThrow("CV layout overflows");
  });

  test("missing font glyph fails instead of silently dropping a character", async () => {
    await expect(
      renderCvPdf(parseCv(sample.replace("Example Person", "Example 🚀"))),
    ).rejects.toThrow("CV font does not support");
  });
});

test("sb2nov template receives escaped text and optional aligned metadata", async () => {
  const cv = parseCv(sample.replace("### Example Company", "### Example Company | Remote"));
  expect(cvSections(cv)[1]!.blocks[0]).toMatchObject({
    type: "entry",
    name: "Example Company",
    location: "Remote",
    subtitle: "Software Engineer",
    dates: "January 2020 - December 2025",
  });
  const tex = await cvLatex(cv);
  expect(tex).toContain("Adapted from sb2nov/resume");
  expect(tex).toContain(
    String.raw`\resumeSubheading{Example Company}{Remote}{Software Engineer}{January 2020 - December 2025}`,
  );
  expect(tex).not.toMatch(/@@[A-Z_]+@@/);
  expect(escapeLatex(String.raw`\input{private} & 100% #x_$~^`)).toBe(
    String.raw`\textbackslash{}input\{private\} \& 100\% \#x\_\$\textasciitilde{}\textasciicircum{}`,
  );
});

test("download headers use stable filenames and revalidate stale copies", () => {
  for (const ext of ["pdf", "txt"]) {
    const headers = config.headers.find(
      (rule) => rule.source === `/cv/anthony-krivonos.${ext}`,
    )?.headers;
    expect(headers).toContainEqual({
      key: "Content-Disposition",
      value: `attachment; filename="anthony-krivonos.${ext}"`,
    });
    expect(headers).toContainEqual({
      key: "Cache-Control",
      value: "public, max-age=0, must-revalidate",
    });
  }
});
