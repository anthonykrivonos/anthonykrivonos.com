import { describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import mdx from "../src/mdx-plugin.ts";
import { loadHomeSections, parseProjects } from "../src/content.ts";
import { ProjectList } from "../src/components/ProjectList.tsx";

await Bun.plugin(mdx);

const entry = { date: "2026-12-03", title: "Example project", description: "A short description." };
const parse = (value: unknown) => parseProjects(value, "example.md");
const Empty = () => null;

function render(entries: unknown) {
  return renderToStaticMarkup(
    <ProjectList
      section={{
        updated: new Date("2026-12-03"),
        projects: parse(entries),
        Body: Empty,
      }}
    />,
  );
}

describe("structured homepage projects", () => {
  test("old Markdown-only files and explicit empty lists remain supported", () => {
    expect(parse(undefined)).toEqual([]);
    expect(parse([])).toEqual([]);
    expect(render([])).not.toContain('class="project-list"');
  });

  test("renders plain bullets with title then date on the heading line and description below, without JS", () => {
    const html = render([entry]);
    expect(html).toContain('<time class="project-date" dateTime="2026-12-03">12/26</time>');
    expect(html).toContain('<h4 class="project-title">Example project</h4>');
    expect(html).toContain('<p class="project-description">A short description.</p>');
    expect(html).toContain(
      '<ul class="project-list"><li class="project-entry"><div class="project-heading">',
    );
    expect(html.indexOf("<h4")).toBeLessThan(html.indexOf("<time"));
    expect(html).toContain('</time></div><p class="project-description">');
    expect(html.indexOf("<time")).toBeLessThan(html.indexOf('class="project-description"'));
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<a");
  });

  test("optional title links preserve external and internal link behavior", () => {
    expect(render([{ ...entry, url: "https://example.com/demo" }])).toContain(
      '<a href="https://example.com/demo" target="_blank" rel="noopener noreferrer">Example project</a>',
    );
    expect(render([{ ...entry, url: "/blog/founderata" }])).toContain(
      '<a href="/blog/founderata">Example project</a>',
    );
  });

  test("description links render inline without changing the plain bullet layout", () => {
    const html = render([
      {
        ...entry,
        description:
          "Play in your terminal. [Reddit post](https://www.reddit.com/r/slaythespire/comments/1vwjddr/i_ported_slay_the_spire_to_the_cli/).",
      },
    ]);
    expect(html).toContain(
      '<p class="project-description">Play in your terminal. <a href="https://www.reddit.com/r/slaythespire/comments/1vwjddr/i_ported_slay_the_spire_to_the_cli/" target="_blank" rel="noopener noreferrer">Reddit post</a>.</p>',
    );
    expect(
      render([
        {
          ...entry,
          description: "Read [notes](/blog) or [a source](https://example.com/page_(one)).",
        },
      ]),
    ).toContain('<a href="/blog">notes</a>');
    expect(
      render([{ ...entry, description: "Read [source](https://example.com/page_(one))." }]),
    ).toContain('href="https://example.com/page_(one)"');
  });

  test("description links reject executable URLs and credential-bearing links", () => {
    for (const url of [
      "javascript:alert(1)",
      "data:text/html,test",
      "https://user:password@example.com",
    ]) {
      expect(() => parse([{ ...entry, description: `Read [this](${url}).` }])).toThrow(
        "url must be an http(s) URL",
      );
    }
    expect(() =>
      parse([{ ...entry, description: "Read [**bold**](https://example.com)." }]),
    ).toThrow("labels must be plain text");
    expect(() => parse([{ ...entry, description: "Read [](https://example.com)." }])).toThrow(
      "need a label",
    );
  });

  test("keeps author order instead of reclassifying or sorting projects", () => {
    const html = render([
      { ...entry, date: "2020-01-01", title: "First in the file" },
      { ...entry, title: "Second in the file" },
    ]);
    expect(html.indexOf("First in the file")).toBeLessThan(html.indexOf("Second in the file"));
  });

  test("escapes title and description text, including HTML-shaped input", () => {
    const html = render([
      {
        ...entry,
        title: '<img src=x onerror="alert(1)">',
        description: "A & B <script>alert(1)</script>",
      },
    ]);
    expect(html).toContain("&lt;img");
    expect(html).toContain("A &amp; B &lt;script&gt;");
    expect(html).not.toMatch(/<(script|img)[ >]/);
  });

  test("rejects malformed projects with useful file/entry errors", () => {
    for (const invalid of [null, {}, "project"]) {
      expect(() => parse(invalid)).toThrow("example.md: projects must be a list");
    }
    for (const invalid of [null, [], "project"]) {
      expect(() => parse([invalid])).toThrow("projects[0]");
    }
    for (const field of ["date", "title", "description"]) {
      expect(() => parse([{ ...entry, [field]: " " }])).toThrow(`field "${field}"`);
      expect(() => parse([{ ...entry, [field]: undefined }])).toThrow(`field "${field}"`);
    }
  });

  test("shows only the date precision supported by the source", () => {
    expect(render([{ ...entry, date: "2020" }])).toContain('dateTime="2020">2020</time>');
    expect(render([{ ...entry, date: "2020-11" }])).toContain('dateTime="2020-11">11/20</time>');
    expect(render([{ ...entry, date: "2020-11-30" }])).toContain(
      'dateTime="2020-11-30">11/20</time>',
    );
    expect(() => parse([{ ...entry, date: "2020-13" }])).toThrow("date must be a real date");
  });

  test("requires real ISO dates without silent calendar rollover", () => {
    for (const date of [
      "2026-02-29",
      "2026-04-31",
      "2026-13-01",
      "yesterday",
      "2026-1-1",
      "2026-12-03T00:00:00Z",
    ]) {
      expect(() => parse([{ ...entry, date }])).toThrow("date must be a real date");
    }
    expect(parse([{ ...entry, date: "2024-02-29" }])[0]!.date).toBe("2024-02-29");
  });

  test("rejects executable, ambiguous, and malformed link destinations", () => {
    for (const url of [
      "javascript:alert(1)",
      "data:text/html,test",
      "//example.com",
      "/\\example.com",
      "https://",
      "https://example.com/line\nbreak",
      "relative/path",
    ]) {
      expect(() => parse([{ ...entry, url }])).toThrow("url must be an http(s) URL");
    }
  });

  test("loads YAML entries and preserves the existing Markdown body in both files", async () => {
    const dir = await mkdtemp(join(process.cwd(), "tests/.projects-"));
    try {
      await mkdir(join(dir, "projects"));
      for (const name of ["post-agi", "pre-agi"]) {
        await Bun.write(
          join(dir, "projects", `${name}.md`),
          `---\nupdated: 2026-12-03\nprojects:\n  - date: 2026-12-03\n    title: "Example ${name}"\n    description: >-\n      First line\n      second line.\n    url: "https://example.com"\n---\n\nExisting **${name}** notes and [link](/cv).\n`,
        );
      }
      const sections = await loadHomeSections(dir);
      for (const [key, name] of [
        ["postAgi", "post-agi"],
        ["preAgi", "pre-agi"],
      ] as const) {
        const html = renderToStaticMarkup(<ProjectList section={sections[key]} />);
        expect(sections[key].projects[0]!.description).toBe("First line second line.");
        expect(html).toContain(`Example ${name}`);
        expect(html).toContain(`Existing <strong>${name}</strong> notes`);
        expect(html).toContain('<a href="/cv">link</a>');
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
