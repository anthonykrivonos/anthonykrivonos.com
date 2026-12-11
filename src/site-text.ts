/** Public text exports are derived from rendered pages, never raw Markdown or
 * frontmatter. This keeps editor comments and unpublished source files private. */
export interface TextPage {
  title: string;
  url: string;
  text: string;
}

const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** React emits these named entities and numeric references in static HTML. */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity: string) => {
    if (!entity.startsWith("#")) {
      return entities[entity.toLowerCase()] ?? match;
    }
    const value =
      entity[1]?.toLowerCase() === "x"
        ? parseInt(entity.slice(2), 16)
        : parseInt(entity.slice(1), 10);
    return value > 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff)
      ? String.fromCodePoint(value)
      : "\ufffd";
  });
}

/** Read all main content, including closed <details>, without running scripts.
 * Keep headings, paragraph/list boundaries, image descriptions, and link URLs. */
export async function pageText(html: string, url: string): Promise<string> {
  const clean = await new HTMLRewriter()
    .on("script, style, .project-count, .cv-actions", {
      element: (element) => {
        element.remove();
      },
    })
    .transform(new Response(html))
    .text();
  const chunks: string[] = [];
  await new HTMLRewriter()
    .on("main", {
      text: (chunk) => {
        chunks.push(chunk.text.replace(/\s+/g, " "));
      },
    })
    .on("main *", {
      element(element) {
        const tag = element.tagName;
        if (/^h[1-6]$/.test(tag)) {
          chunks.push(`\n\n${"#".repeat(Number(tag[1]))} `);
          element.onEndTag(() => {
            chunks.push("\n\n");
          });
        } else if (tag === "li") {
          // Structured projects already have their own heading below the bullet.
          const isProject = element.getAttribute("class")?.split(/\s+/).includes("project-entry");
          chunks.push(isProject ? "\n" : "\n- ");
          element.onEndTag(() => {
            chunks.push("\n");
          });
        } else if (
          [
            "p",
            "div",
            "section",
            "article",
            "ul",
            "ol",
            "blockquote",
            "pre",
            "figure",
            "figcaption",
            "details",
            "summary",
            "tr",
          ].includes(tag)
        ) {
          chunks.push("\n");
          element.onEndTag(() => {
            chunks.push("\n");
          });
        } else if (tag === "br" || tag === "hr") {
          chunks.push("\n");
        } else if (tag === "time" || tag === "span" || tag === "td" || tag === "th") {
          chunks.push(" ");
          element.onEndTag(() => {
            chunks.push(" ");
          });
        } else if (tag === "a") {
          const href = element.getAttribute("href");
          if (href) {
            element.onEndTag(() => {
              chunks.push(` (${new URL(href, url).href})`);
            });
          }
        } else if (tag === "img") {
          const alt = element.getAttribute("alt");
          if (alt) {
            chunks.push(`\n${alt}\n`);
          }
        }
      },
    })
    .transform(new Response(clean))
    .text();
  return decodeEntities(chunks.join(""))
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function siteTextIndex(name: string, baseUrl: string, pages: TextPage[]): string {
  return (
    `# ${name}\n\n` +
    `> Public website content: biography, writing, news, projects, and CV.\n\n` +
    `All pages contain their complete text in static HTML. Closed project lists are included in the HTML and full text export. No JavaScript is required.\n\n` +
    `## Pages\n\n${pages
      .map((page) => `- [${page.title.replace(/[\r\n]+/g, " ")}](${page.url})`)
      .join("\n")}\n\n## Additional formats\n\n` +
    `- [Full site text](${new URL("/llms-full.txt", baseUrl).href}): All public pages, including every project and complete articles.\n` +
    `- [CV plain text](${new URL("/cv/anthony-krivonos.txt", baseUrl).href})\n` +
    `- [Sitemap](${new URL("/sitemap.xml", baseUrl).href})\n` +
    `- [Writing feed](${new URL("/feed.xml", baseUrl).href})\n`
  );
}

export function fullSiteText(pages: TextPage[]): string {
  return `${pages.map((page) => `Source: ${page.url}\n\n${page.text}`).join("\n\n---\n\n")}\n`;
}
