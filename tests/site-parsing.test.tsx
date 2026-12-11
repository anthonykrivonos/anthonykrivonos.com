import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import mdx from "../src/mdx-plugin.ts";
import { loadHome, loadHomeSections, loadPosts, siteData, isoDate } from "../src/content.ts";
import { loadCv } from "../src/cv.ts";
import { Layout } from "../src/components/Layout.tsx";
import { Home } from "../src/pages/Home.tsx";
import { BlogIndex } from "../src/pages/BlogIndex.tsx";
import { Post } from "../src/pages/Post.tsx";
import { Cv } from "../src/pages/Cv.tsx";
import { NotFound } from "../src/pages/NotFound.tsx";
import { pageText, siteTextIndex, fullSiteText, type TextPage } from "../src/site-text.ts";
import config from "../vercel.json";

await Bun.plugin(mdx);
const normalize = (text: string) => text.replace(/\s+/g, " ").trim();
const render = (path: string, title: string, node: ReactNode, noindex = false) =>
  renderToStaticMarkup(
    <Layout title={title} description="Test description." path={path} css="" noindex={noindex}>
      {node}
    </Layout>,
  );

async function fixtures() {
  const [home, sections, posts, cv] = await Promise.all([
    loadHome(),
    loadHomeSections(),
    loadPosts(),
    loadCv(),
  ]);
  const pages = [
    {
      path: "/",
      title: siteData.name,
      node: <Home Body={home.Body} sections={sections} posts={posts} />,
    },
    { path: "/blog", title: "Blog", node: <BlogIndex posts={posts} /> },
    ...posts.map((post) => ({
      path: `/blog/${post.slug}`,
      title: post.title,
      node: <Post post={post} />,
    })),
    { path: "/cv", title: "CV", node: <Cv cv={cv} /> },
  ];
  return { pages, sections, posts };
}

describe("whole-site machine readability", () => {
  test("every public page has one main landmark, one H1, crawlable metadata, and static content", async () => {
    const { pages } = await fixtures();
    for (const page of pages) {
      const html = render(page.path, page.title, page.node);
      expect(html.match(/<main(?:\s|>)/g)).toHaveLength(1);
      expect(html.match(/<h1(?:\s|>)/g)).toHaveLength(1);
      expect(html).toContain('<html lang="en">');
      expect(html).toContain(`rel="canonical" href="${new URL(page.path, siteData.url).href}"`);
      expect(html).toContain('name="robots" content="index, follow, max-image-preview:large"');
      expect(html).toContain('href="/llms.txt"');
      expect(html).not.toMatch(/<script(?! type="application\/ld\+json")|<canvas|<iframe/);
      const json = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1];
      const { "@graph": graph } = JSON.parse(json!) as { "@graph": { "@type": string }[] };
      expect(graph.some((item) => item["@type"] === "Person")).toBe(true);
      const text = await pageText(html, new URL(page.path, siteData.url).href);
      expect(text.length).toBeGreaterThan(100);
      expect(text).not.toContain("@context");
      expect(text).not.toContain("Main navigation");
    }
  });

  test("all collapsed projects retain their full descriptions, links, order, and ISO dates", async () => {
    const { pages, sections } = await fixtures();
    const html = render("/", siteData.name, pages[0]!.node);
    const text = await pageText(html, siteData.url);
    const groups = [...html.matchAll(/<details([^>]*)>([\s\S]*?)<\/details>/g)];
    expect(groups).toHaveLength(2);
    for (const [i, section] of [sections.postAgi, sections.preAgi].entries()) {
      expect(groups[i]![1]).not.toMatch(/\bopen(?:\s|=|$)/);
      let previous = -1;
      for (const project of section.projects) {
        expect(text.indexOf(project.title)).toBeGreaterThan(previous);
        previous = text.indexOf(project.title);
        expect(groups[i]![2]).toContain(`dateTime="${project.date}"`);
        if (project.url) {
          expect(text).toContain(project.url);
        }
        for (const part of project.descriptionParts) {
          if (part.text.trim()) {
            expect(normalize(text)).toContain(normalize(part.text));
          }
          if (part.url) {
            expect(text).toContain(part.url);
          }
        }
      }
    }
    expect(text).toContain("### Post-AGI\n");
    expect(text).toContain("### Pre-AGI\n");
    expect(text).not.toMatch(/### (?:Pre|Post)-AGI\s+6\b/);
  });

  test("articles export their complete authored text rather than just summaries", async () => {
    const { posts } = await fixtures();
    for (const post of posts) {
      const html = renderToStaticMarkup(<post.Body />);
      const text = await pageText(
        render(`/blog/${post.slug}`, post.title, <Post post={post} />),
        siteData.url,
      );
      const escapedText = normalize(renderToStaticMarkup(<>{text}</>));
      let current = "";
      const nodes: string[] = [];
      await new HTMLRewriter()
        .onDocument({
          text(chunk) {
            current += chunk.text;
            if (chunk.lastInTextNode) {
              if (current.trim()) {
                nodes.push(normalize(current));
              }
              current = "";
            }
          },
        })
        .transform(new Response(html))
        .text();
      expect(nodes.length).toBeGreaterThan(1);
      for (const node of nodes) {
        expect(escapedText).toContain(node);
      }
      expect(text).toContain(post.title);
      const articleHtml = renderToStaticMarkup(
        <Layout
          title={post.title}
          description={post.summary}
          path={`/blog/${post.slug}`}
          css=""
          article={{ published: isoDate(post.date) }}
        >
          <Post post={post} />
        </Layout>,
      );
      expect(articleHtml).toContain('"@type":"BlogPosting"');
      expect(articleHtml).toContain(`"datePublished":"${isoDate(post.date)}"`);
    }
  });

  test("text extraction preserves characters, links, lists, and closed content without leaking comments or UI", async () => {
    const html = render(
      "/",
      "Example",
      <>
        <h1>A &amp; B</h1>
        <p>Unicode: café, Pokémon, дача. Literal &amp;lt;tag&amp;gt;.</p>
        <details>
          <summary>
            <h2>Projects</h2>
            <span className="project-count">99</span>
          </summary>
          <ul>
            <li>
              <h3>Sample</h3>
              <time dateTime="2026-12">12/26</time>
              <p>
                Read <a href="/blog?a=1&b=2">notes</a> &amp;{" "}
                <a href="https://example.com">source</a>.
              </p>
            </li>
          </ul>
        </details>
        <div className="cv-actions">UI ONLY</div>
        <script>{"PRIVATE SCRIPT"}</script>
        <div dangerouslySetInnerHTML={{ __html: "<!-- PRIVATE COMMENT -->" }} />
      </>,
    );
    const text = await pageText(html, "https://example.com/");
    expect(text).toContain("# A & B");
    expect(text).toContain("Unicode: café, Pokémon, дача. Literal &lt;tag&gt;.");
    expect(text).toContain("notes (https://example.com/blog?a=1&b=2)");
    expect(text).toContain("source (https://example.com/)");
    expect(text).toContain("12/26");
    expect(text).not.toMatch(/99|PRIVATE|UI ONLY|@context/);
  });

  test("generated indexes include every public page and full content with source URLs", async () => {
    const { pages } = await fixtures();
    const textPages: TextPage[] = await Promise.all(
      pages.map(async (page) => ({
        title: page.title,
        url: new URL(page.path, siteData.url).href,
        text: await pageText(render(page.path, page.title, page.node), siteData.url),
      })),
    );
    const index = siteTextIndex(siteData.name, siteData.url, textPages);
    const full = fullSiteText(textPages);
    for (const page of textPages) {
      expect(index).toContain(`](${page.url})`);
      expect(full).toContain(`Source: ${page.url}\n\n${page.text}`);
    }
    expect(index).toContain("/llms-full.txt");
    expect(index).toContain("/sitemap.xml");
    expect(full).not.toContain(`Source: ${new URL("/404", siteData.url).href}`);
    const notFound = render("/404", "Not found", <NotFound />, true);
    expect(notFound).toContain("noindex, nofollow");
    expect(notFound).not.toContain('href="/llms.txt"');
    const headers = config.headers.find(
      (item) => item.source === "/(llms.txt|llms-full.txt)",
    )?.headers;
    expect(headers).toContainEqual({ key: "Content-Type", value: "text/plain; charset=utf-8" });
  });

  test("structured metadata safely represents text containing closing script tags", () => {
    const title = 'Example </script><script>alert("x")</script>';
    const html = render("/", title, <h1>{title}</h1>);
    expect(html.match(/<script\b/g)).toHaveLength(1);
    const { "@graph": graph } = JSON.parse(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1]!,
    ) as { "@graph": { "@type": string; name?: string }[] };
    expect(graph.find((node) => node["@type"] === "ProfilePage")?.name).toContain(title);
  });
});
