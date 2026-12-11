import { describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import mdx from "../src/mdx-plugin.ts";
import { loadHome, loadHomeSections, loadPosts, siteData } from "../src/content.ts";
import { Home } from "../src/pages/Home.tsx";
import { Layout } from "../src/components/Layout.tsx";

await Bun.plugin(mdx);

const paths = ["projects/post-agi.md", "projects/pre-agi.md"];

async function fixture(
  bodies: string[],
  run: (dir: string) => Promise<void>,
  updated = "2026-12-03",
) {
  // MDX imports React from its source location, so fixtures must be inside the
  // repo to resolve the installed dependencies. Always remove them below.
  const dir = await mkdtemp(join(process.cwd(), "tests/.homepage-sections-"));
  try {
    await mkdir(join(dir, "projects"));
    await Promise.all(
      paths.map((path, i) =>
        Bun.write(join(dir, path), `---\nupdated: ${updated}\n---\n\n${bodies[i] ?? ""}\n`),
      ),
    );
    await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const EmptyBio = () => <p>Example bio.</p>;

describe("homepage Markdown sections", () => {
  test("headings stay visible in the requested hierarchy and order with empty content", async () => {
    // Test emptiness using fixtures, never assume the author's files stay empty.
    await fixture(["", ""], async (dir) => {
      const sections = await loadHomeSections(dir);
      const html = renderToStaticMarkup(<Home Body={EmptyBio} posts={[]} sections={sections} />);
      const headings = [...html.matchAll(/<h([123])(?:\s[^>]*)?>([^<]+)<\/h\1>/g)].map((m) => [
        m[1],
        m[2],
      ]);
      expect(headings).toEqual([
        ["1", siteData.name],
        ["2", "Writing"],
        ["2", "News"],
        ["2", "Projects"],
        ["3", "Post-AGI"],
        ["3", "Pre-AGI"],
      ]);
      expect(html).not.toMatch(/Career|Work Experience|work-experience/);
      expect(Object.keys(sections)).toEqual(["postAgi", "preAgi"]);
      for (const id of ["projects", "post-agi", "pre-agi"]) {
        expect(html).toContain(`aria-labelledby="${id}"`);
        expect(html.match(new RegExp(` id="${id}"`, "g"))?.length).toBe(1);
      }
      expect(html).not.toContain("docs/home-sections.md");
      expect(html).not.toContain("Add your");
      for (const { Body, updated, projects } of [sections.postAgi, sections.preAgi]) {
        expect(renderToStaticMarkup(<Body />).trim()).toBe("");
        expect(projects).toEqual([]);
        expect(Number.isNaN(updated.getTime())).toBe(false);
      }
    });
  });

  test("project groups start collapsed with independent, automatically calculated counts", async () => {
    await fixture(["", ""], async (dir) => {
      const sections = await loadHomeSections(dir);
      const makeProject = (title: string) => ({
        title,
        date: "2026-12",
        description: "Example description.",
        descriptionParts: [{ text: "Example description." }],
      });
      sections.postAgi.projects = [makeProject("First"), makeProject("Second")];
      sections.preAgi.projects = [makeProject("Older")];
      const html = renderToStaticMarkup(<Home Body={EmptyBio} posts={[]} sections={sections} />);
      const groups = [...html.matchAll(/<details([^>]*)>([\s\S]*?)<\/details>/g)];
      expect(groups).toHaveLength(2);
      for (const [index, [id, title, count]] of [
        ["post-agi", "Post-AGI", 2],
        ["pre-agi", "Pre-AGI", 1],
      ].entries()) {
        const [, attributes, body] = groups[index]!;
        expect(attributes).toContain(`aria-labelledby="${id}"`);
        expect(attributes).not.toMatch(/\bopen(?:\s|=|$)/);
        expect(body).toContain(`<summary class="project-toggle"><h3 id="${id}">${title}</h3>`);
        expect(body).toContain(
          `<span class="project-count" title="${count} projects">${count}</span>`,
        );
        expect(body!.match(/class="project-entry"/g)).toHaveLength(Number(count));
        expect(body!.indexOf("</summary>")).toBeLessThan(body!.indexOf('class="project-list"'));
      }
      expect(html).not.toContain("<script");

      sections.postAgi.projects = [];
      const emptyHtml = renderToStaticMarkup(
        <Home Body={EmptyBio} posts={[]} sections={sections} />,
      );
      expect(emptyHtml).toContain('<span class="project-count" title="0 projects">0</span>');
    });
  });

  test("both project files independently render author-entered text, lists, formatting, and links", async () => {
    await fixture(
      [
        "#### Example New Project\n\nA *new* project by an engineer & builder, with **[source](https://example.com/new)** and [notes](/blog).",
        "- [Older project](https://example.com/old) with custom text.\n- [CV](/cv)\n\nAnother paragraph.",
      ],
      async (dir) => {
        const sections = await loadHomeSections(dir);
        const html = renderToStaticMarkup(<Home Body={EmptyBio} posts={[]} sections={sections} />);
        expect(html).toContain('<h4 id="example-new-project">Example New Project</h4>');
        expect(html).toContain("engineer &amp; builder");
        expect(html).toContain("<strong><a");
        expect(html).toContain("<em>new</em>");
        expect(html).toContain("Another paragraph.");
        for (const path of ["new", "old"]) {
          expect(html).toContain(
            `href="https://example.com/${path}" target="_blank" rel="noopener noreferrer"`,
          );
        }
        expect(html).toContain('<a href="/cv">CV</a>');
        expect(html).toContain('<a href="/blog">notes</a>');
        expect(html.indexOf("Example New Project")).toBeLessThan(html.indexOf("Older project"));
        expect(html.indexOf(">News</h2>")).toBeLessThan(html.indexOf("Example New Project"));
        expect(html).not.toContain("<script");
      },
    );
  });

  test("entirely empty bodies are valid, without placeholder links", async () => {
    await fixture(["", "", ""], async (dir) => {
      const sections = await loadHomeSections(dir);
      for (const { Body } of [sections.postAgi, sections.preAgi]) {
        expect(renderToStaticMarkup(<Body />)).toBe("");
      }
    });
  });

  test("requires a valid updated date for sitemap freshness", async () => {
    await fixture(
      ["", "", ""],
      async (dir) => {
        await expect(loadHomeSections(dir)).rejects.toThrow(
          'frontmatter field "updated" is not a valid date',
        );
      },
      "not-a-date",
    );
    await fixture(["", "", ""], async (dir) => {
      await Bun.write(join(dir, paths[0]!), "---\nother: missing-date\n---\n");
      await expect(loadHomeSections(dir)).rejects.toThrow(
        'frontmatter field "updated" is not a valid date',
      );
    });
  });

  test("preserves the editable per-file dates for the homepage sitemap", async () => {
    await fixture(["", "", ""], async (dir) => {
      await Bun.write(join(dir, "projects/pre-agi.md"), "---\nupdated: 2026-12-04\n---\n");
      const sections = await loadHomeSections(dir);
      expect(sections.postAgi.updated.toISOString()).toBe("2026-12-03T00:00:00.000Z");
      expect(sections.preAgi.updated.toISOString()).toBe("2026-12-04T00:00:00.000Z");
    });
  });

  test("homepage keeps its content and places CV first on the same line as the footer profiles without a PDF link", async () => {
    const [home, posts, sections] = await Promise.all([
      loadHome(),
      loadPosts(),
      loadHomeSections(),
    ]);
    const html = renderToStaticMarkup(
      <Layout title={siteData.name} description={siteData.description} path="/" css="">
        <Home Body={home.Body} posts={posts} sections={sections} />
      </Layout>,
    );
    expect(html).toContain("lifelong builder");
    expect(html.match(/href="\/cv"/g)?.length).toBe(1);
    expect(html).not.toContain('href="/cv/anthony-krivonos.pdf"');
    expect(html).not.toContain("download PDF");
    const footer = /<footer>([\s\S]*?)<\/footer>/.exec(html)?.[1] ?? "";
    expect(footer.startsWith('<a href="/cv">CV</a>')).toBe(true);
    expect(footer).not.toMatch(/<(?:p|br|div)(?:\s|>|\/)/);
    expect([...footer.matchAll(/<a\b[^>]*>([^<]+)<\/a>/g)].map((match) => match[1])).toEqual([
      "CV",
      ...siteData.links.map((profile) => profile.title),
      "Hire My Firm",
    ]);
    expect(footer).toContain(
      '<a href="https://paraworks.co" target="_blank" rel="noopener noreferrer">Hire My Firm</a>',
    );
    expect(footer).not.toContain('class="footer-cta"');
    // The bars between the links are the stylesheet's, and no part of the links or of the markup.
    expect(footer).not.toContain("|");
    // The mobile cue immediately follows the button so both share the same readiness signal.
    expect(footer).toContain(
      '<button type="button" data-room-out="" hidden=""><span>Scroll Down</span> <span aria-hidden="true">↓</span></button>' +
        '<span class="room-scroll-cue"><span>Keep scrolling</span><span aria-hidden="true">↓</span></span>',
    );
    expect(footer.match(/<button\b/g)).toHaveLength(1);
    for (const profile of siteData.links) {
      expect(footer).toContain(`href="${profile.url}"`);
      expect(footer.indexOf('href="/cv"')).toBeLessThan(footer.indexOf(`href="${profile.url}"`));
    }
    for (const post of posts) {
      expect(html).toContain(`href="/blog/${post.slug}"`);
    }
    for (const news of siteData.news) {
      expect(html).toContain(`href="${news.url.replaceAll("&", "&amp;")}"`);
    }
    expect(html.indexOf(">Writing</h2>")).toBeLessThan(html.indexOf(">News</h2>"));
    expect(html.indexOf(">News</h2>")).toBeLessThan(html.indexOf('id="projects">Projects</h2>'));
  });
});
