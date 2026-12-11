import { parse as parseYaml } from "yaml";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import type { RootContent, PhrasingContent, Paragraph } from "mdast";

export const CV_PDF_PATH = "/cv/anthony-krivonos.pdf";
export const CV_TEXT_PATH = "/cv/anthony-krivonos.txt";

type InlinePart = string | { label: string; url: string };
export type CvInline = string | InlinePart[];
export type CvBlock =
  | { type: "heading"; level: 2 | 3; text: CvInline }
  | { type: "paragraph"; text: CvInline }
  | { type: "list"; items: CvInline[] };

export interface Cv {
  name: string;
  title: string;
  description: string;
  updated: Date;
  links: { label: string; url: string }[];
  blocks: CvBlock[];
}

function fail(message: string): never {
  throw new Error(`content/cv.md: ${message}`);
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    fail(`${field} must be a non-empty string`);
  }
  // eslint-disable-next-line no-control-regex -- control characters are what is looked for
  if (/[\r\n\u0000-\u001f\u007f]/u.test(value)) {
    fail(`${field} must be a single line of text`);
  }
  return value.trim();
}

function safeUrl(value: unknown): string {
  const raw = requiredString(value, "link URL");
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return fail(`invalid link URL: ${raw}`);
  }
  if (!["https:", "mailto:", "tel:"].includes(url.protocol) || url.username || url.password) {
    fail("links must use HTTPS, mailto, or tel and contain no credentials");
  }
  return raw;
}

function compact(parts: InlinePart[]): CvInline {
  return parts.every((part) => typeof part === "string") ? parts.join("") : parts;
}

function inlineText(value: CvInline, includeUrls: boolean): string {
  if (typeof value === "string") {
    return value;
  }
  return value
    .map((part) =>
      typeof part === "string"
        ? part
        : includeUrls && part.label !== part.url
          ? `${part.label} (${part.url})`
          : part.label,
    )
    .join("");
}

function inline(nodes: PhrasingContent[], definitions: Map<string, string>): CvInline {
  return compact(
    nodes.flatMap((node): CvInline => {
      switch (node.type) {
        case "text":
          return node.value;
        case "strong":
        case "emphasis":
          return inline(node.children, definitions);
        case "break":
          return "\n";
        case "link":
        case "linkReference": {
          const url = safeUrl(node.type === "link" ? node.url : definitions.get(node.identifier));
          const label = inlineText(inline(node.children, definitions), false);
          return [{ label, url }];
        }
        default:
          return fail(
            `unsupported Markdown: ${node.type}. Use headings, paragraphs, and flat bullet lists; no HTML, code, or images.`,
          );
      }
    }),
  );
}

function paragraph(node: Paragraph, definitions: Map<string, string>): CvInline {
  const value = inline(node.children, definitions);
  const text = inlineText(value, false).trim();
  if (!text) {
    fail("empty paragraph");
  }
  // eslint-disable-next-line no-control-regex -- control characters are what is looked for
  if (/[\u0000-\u0008\u000b-\u001f\u007f]/u.test(text)) {
    fail("control characters are not allowed");
  }
  return typeof value === "string" ? text : value;
}

function block(node: RootContent, definitions: Map<string, string>): CvBlock {
  switch (node.type) {
    case "heading":
      if (node.depth !== 2 && node.depth !== 3) {
        fail("use ## for sections and ### for roles; the name supplies the only H1");
      }
      return { type: "heading", level: node.depth, text: inline(node.children, definitions) };
    case "paragraph":
      return { type: "paragraph", text: paragraph(node, definitions) };
    case "list":
      if (node.ordered) {
        fail("use unordered bullet lists, not numbered lists");
      }
      return {
        type: "list",
        items: node.children.map((item) => {
          if (
            item.checked != null ||
            item.children.length !== 1 ||
            item.children[0]?.type !== "paragraph"
          ) {
            fail("each bullet must be one paragraph, without nested lists or checkboxes");
          }
          return paragraph(item.children[0], definitions);
        }),
      };
    default:
      return fail(`unsupported Markdown block: ${node.type}`);
  }
}

/** One deliberately small Markdown model drives HTML, plain text, and the PDF. */
export function parseCv(source: string): Cv {
  const normalized = source.replace(/\r\n/g, "\n");
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/.exec(normalized);
  if (!match) {
    fail("missing YAML frontmatter");
  }
  const fm: unknown = parseYaml(match[1]!);
  if (!fm || typeof fm !== "object" || Array.isArray(fm)) {
    fail("frontmatter must be a mapping");
  }
  const meta = fm as Record<string, unknown>;
  for (const key of Object.keys(meta)) {
    if (!["name", "title", "description", "updated", "links"].includes(key)) {
      fail(`unknown frontmatter field: ${key}`);
    }
  }
  const date = requiredString(meta.updated, "updated");
  const updated = new Date(`${date}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(updated.getTime()) ||
    updated.toISOString().slice(0, 10) !== date
  ) {
    fail("updated must be a real YYYY-MM-DD date");
  }
  if (!Array.isArray(meta.links) || !meta.links.length) {
    fail("links must contain at least one public contact/profile link");
  }
  const links = meta.links.map((entry: unknown) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      fail("each link needs label and url");
    }
    const link = entry as Record<string, unknown>;
    return { label: requiredString(link.label, "link label"), url: safeUrl(link.url) };
  });
  const nodes = unified().use(remarkParse).use(remarkGfm).parse(match[2]).children;
  const definitions = new Map<string, string>();
  for (const node of nodes) {
    if (node.type === "definition" && !definitions.has(node.identifier)) {
      definitions.set(node.identifier, node.url);
    }
  }
  const blocks = nodes
    .filter((node) => node.type !== "definition")
    .map((node) => block(node, definitions));
  if (!blocks.length || blocks[0]?.type !== "heading" || blocks[0].level !== 2) {
    fail("start the CV body with a ## section heading");
  }
  for (let i = 0; i < blocks.length; i++) {
    const current = blocks[i]!;
    if (current.type === "heading") {
      const next = blocks[i + 1];
      if (!next || (next.type === "heading" && next.level <= current.level)) {
        fail(`empty section: ${inlineText(current.text, false)}`);
      }
    }
  }
  return {
    name: requiredString(meta.name, "name"),
    title: requiredString(meta.title, "title"),
    description: requiredString(meta.description, "description"),
    updated,
    links,
    blocks,
  };
}

export function contactText(link: Cv["links"][number]): string {
  if (link.url.startsWith("mailto:")) {
    return link.url.slice(7);
  }
  if (contactIcon(link)) {
    return link.url.replace(/^https:\/\/(?:www\.)?/, "");
  }
  return link.label === link.url ? link.url : `${link.label}: ${link.url}`;
}

export function contactIcon(link: Cv["links"][number]): string | undefined {
  switch (new URL(link.url).hostname.replace(/^www\./, "")) {
    case "anthonykrivonos.com":
      return "cv-website.png";
    case "github.com":
      return "cv-github.png";
    case "linkedin.com":
      return "cv-linkedin.png";
    default:
      return undefined;
  }
}

type TextBlock = Extract<CvBlock, { type: "paragraph" | "list" }>;
export interface CvEntry {
  type: "entry";
  degreeOnRight?: boolean;
  name: CvInline;
  location: CvInline;
  subtitle: CvInline;
  dates: CvInline;
  blocks: TextBlock[];
}
export interface CvSection {
  title: CvInline;
  blocks: (TextBlock | CvEntry)[];
}

/** Optional "left | right" on company and role lines supplies aligned metadata. */
function alignedLine(text: CvInline): [CvInline, CvInline] {
  const fields: InlinePart[][] = [[]];
  for (const part of typeof text === "string" ? [text] : text) {
    if (typeof part !== "string") {
      fields.at(-1)!.push(part);
      continue;
    }
    const [left, right, extra] = part.split(/\s+\|\s+/u);
    fields.at(-1)!.push(left!);
    if (right !== undefined) {
      fields.push([right]);
    }
    if (extra !== undefined || fields.length > 2) {
      fail("use at most one ' | ' separator on an employer or role line");
    }
  }
  return [compact(fields[0]!), compact(fields[1] ?? [])];
}

/** Shared role/date grouping: HTML, LaTeX, and text preserve the same reading order. */
export function cvSections(cv: Cv): CvSection[] {
  const sections: CvSection[] = [];
  let section: CvSection | undefined;
  let entry: CvEntry | undefined;
  for (let i = 0; i < cv.blocks.length; i++) {
    const current = cv.blocks[i]!;
    if (current.type === "heading" && current.level === 2) {
      section = { title: current.text, blocks: [] };
      sections.push(section);
      entry = undefined;
    } else if (current.type === "heading") {
      const [name, location] = alignedLine(current.text);
      const next = cv.blocks[i + 1];
      const [subtitle, dates] = next?.type === "paragraph" ? alignedLine(next.text) : ["", ""];
      if (next?.type === "paragraph") {
        i++;
      }
      // A degree without separate location/date metadata fits beside the school.
      const singleLineDegree = section!.title === "Education" && !location && !dates;
      entry = {
        type: "entry",
        degreeOnRight: singleLineDegree,
        name,
        location: singleLineDegree ? subtitle : location,
        subtitle: singleLineDegree ? "" : subtitle,
        dates,
        blocks: [],
      };
      section!.blocks.push(entry);
    } else {
      (entry?.blocks ?? section!.blocks).push(current);
    }
  }
  return sections;
}

/** A second download for tools that prefer plain UTF-8 over PDF. */
export function cvText(cv: Cv, includeUrls = true): string {
  const text = (value: CvInline) => inlineText(value, includeUrls);
  const bodyText = (body: TextBlock) =>
    body.type === "paragraph"
      ? text(body.text)
      : body.items.map((item) => `- ${text(item)}`).join("\n");
  return `${[
    cv.name,
    cv.links.map((link) => (includeUrls ? contactText(link) : link.label)).join("\n"),
    ...cvSections(cv).flatMap((section) => [
      text(section.title),
      ...section.blocks.map((part) =>
        part.type === "entry"
          ? [
              text(part.name),
              text(part.location),
              text(part.subtitle),
              text(part.dates),
              ...part.blocks.map(bodyText),
            ]
              .filter(Boolean)
              .join("\n")
          : bodyText(part),
      ),
    ]),
  ].join("\n\n")}\n`;
}

export async function loadCv(): Promise<Cv> {
  return parseCv(await Bun.file("content/cv.md").text());
}
