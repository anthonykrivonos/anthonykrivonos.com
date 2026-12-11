import { unified } from "unified";
import remarkParse from "remark-parse";

export interface DescriptionPart {
  text: string;
  url?: string;
}

/** Shared by project titles and inline description links. No executable URLs. */
export function projectUrl(value: string, at: string): string {
  const url = value.trim();
  let valid = false;
  try {
    const parsed = new URL(url, "https://example.com");
    valid =
      (/^\/(?!\/)/.test(url) || /^https?:\/\//i.test(url)) &&
      ["http:", "https:"].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password;
  } catch {
    /* Return an author-facing validation error below. */
  }
  // eslint-disable-next-line no-control-regex -- control characters are what is looked for
  if (!valid || /[\s\\\u0000-\u001f\u007f]/.test(url)) {
    throw new Error(
      `${at}: url must be an http(s) URL or a site path starting with /, without credentials`,
    );
  }
  return url;
}

/** Only Markdown links become markup. Everything else stays escaped plain text.
 * Use the existing Markdown parser for URL/parenthesis handling, never MDX/eval. */
export function projectDescription(source: string, at: string): DescriptionPart[] {
  const tree = unified().use(remarkParse).parse(source);
  const links = tree.children.flatMap((block) =>
    block.type === "paragraph" ? block.children.filter((node) => node.type === "link") : [],
  );
  const parts: DescriptionPart[] = [];
  let offset = 0;
  for (const link of links) {
    const start = link.position!.start.offset!;
    const end = link.position!.end.offset!;
    if (start > offset) {
      parts.push({ text: source.slice(offset, start) });
    }
    if (link.children.some((child) => child.type !== "text")) {
      throw new Error(`${at}: description link labels must be plain text`);
    }
    const text = link.children.map((child) => (child.type === "text" ? child.value : "")).join("");
    if (!text.trim()) {
      throw new Error(`${at}: description links need a label`);
    }
    parts.push({ text, url: projectUrl(link.url, at) });
    offset = end;
  }
  if (offset < source.length) {
    parts.push({ text: source.slice(offset) });
  }
  return parts;
}
