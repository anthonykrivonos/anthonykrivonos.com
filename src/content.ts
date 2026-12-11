import type { ComponentType } from "react";
import { resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import site from "../data/site.json" with { type: "json" };
import { projectDescription, projectUrl, type DescriptionPart } from "./project-description.ts";

export type Body = ComponentType<{ components?: Record<string, unknown> }>;

export interface Post {
  slug: string;
  title: string;
  /** Parsed from the `date` frontmatter field. */
  date: Date;
  /** Optional `updated` frontmatter field: the last substantive edit. */
  updated?: Date;
  summary: string;
  Body: Body;
}

export interface NewsItem {
  /** The headline as published, so the link is a faithful citation. */
  title: string;
  outlet: string;
  url: string;
  /** ISO date; the list is rendered newest first. */
  date: string;
}

export interface Site {
  name: string;
  url: string;
  description: string;
  /** Structured data only: Person.jobTitle and Person.worksFor. */
  jobTitle: string;
  worksFor: { name: string; url: string };
  /** Profiles listed in Person.sameAs but not in the footer. */
  profiles: string[];
  links: { title: string; url: string }[];
  news: NewsItem[];
  /** Set to false to build without the zoom-out room. */
  room?: boolean;
  /** The time zone over whose chief town the room's telescope puts its sky, for a visitor whose own zone it does not know. */
  sky?: { home: string };
}

export const siteData: Site = site;

/** Reads the raw frontmatter block so we can validate before trusting it. */
async function rawFrontmatter(path: string): Promise<Record<string, unknown>> {
  const raw = await Bun.file(path).text();
  const m = raw.match(/^---\n([\s\S]*?)\n---/);
  if (!m) {
    throw new Error(`${path}: missing frontmatter block`);
  }
  return (parseYaml(m[1]!) ?? {}) as Record<string, unknown>;
}

function require_(fm: Record<string, unknown>, path: string, field: string): string {
  const v = fm[field];
  if (typeof v !== "string" || v.trim() === "") {
    throw new Error(`${path}: frontmatter field "${field}" must be a non-empty string`);
  }
  return v;
}

function dateField(
  fm: Record<string, unknown>,
  path: string,
  field: string,
  optional = false,
): Date | undefined {
  const raw = fm[field];
  if (raw === undefined && optional) {
    return undefined;
  }
  // YAML parses an unquoted ISO date into a Date already; a quoted one stays a string.
  const d = raw instanceof Date ? raw : new Date(String(raw));
  if (Number.isNaN(d.getTime())) {
    throw new Error(`${path}: frontmatter field "${field}" is not a valid date`);
  }
  return d;
}

export async function loadPosts(): Promise<Post[]> {
  const paths = [...new Bun.Glob("content/blog/*.md").scanSync()].sort();
  if (paths.length === 0) {
    throw new Error("no posts found in content/blog");
  }

  const posts = await Promise.all(
    paths.map(async (path) => {
      const fm = await rawFrontmatter(path);
      const title = require_(fm, path, "title");
      const summary = require_(fm, path, "summary");

      const date = dateField(fm, path, "date")!;
      const updated = dateField(fm, path, "updated", true);

      const mod = (await import(`${process.cwd()}/${path}`)) as { default: Body };
      const slug = path.replace(/^content\/blog\//, "").replace(/\.md$/, "");
      return { slug, title, date, updated, summary, Body: mod.default };
    }),
  );

  return posts.sort((a, b) => b.date.getTime() - a.date.getTime());
}

export async function loadHome(): Promise<{ title: string; updated?: Date; Body: Body }> {
  const path = "content/home.md";
  const fm = await rawFrontmatter(path);
  const mod = (await import(`${process.cwd()}/${path}`)) as { default: Body };
  return {
    title: require_(fm, path, "title"),
    updated: dateField(fm, path, "updated", true),
    Body: mod.default,
  };
}

export interface Project {
  date: string;
  title: string;
  description: string;
  descriptionParts: DescriptionPart[];
  url?: string;
}

export interface HomeSection {
  updated: Date;
  projects: Project[];
  Body: Body;
}

/** Optional structured entries alongside the existing freeform Markdown body. */
export function parseProjects(value: unknown, path: string): Project[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`${path}: projects must be a list`);
  }
  return value.map((entry, index) => {
    const at = `${path}: projects[${index}]`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error(`${at} must contain date, title, and description`);
    }
    const fm = entry as Record<string, unknown>;
    const title = require_(fm, at, "title").trim();
    const description = require_(fm, at, "description").trim();
    const date = require_(fm, at, "date").trim();
    const parsed = new Date(date);
    if (
      !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(date) ||
      Number.isNaN(parsed.getTime()) ||
      isoDate(parsed).slice(0, date.length) !== date
    ) {
      throw new Error(`${at}: date must be a real date in YYYY, YYYY-MM, or YYYY-MM-DD format`);
    }
    let url: string | undefined;
    if (fm.url !== undefined) {
      url = projectUrl(require_(fm, at, "url"), at);
    }
    return {
      date,
      title,
      description,
      descriptionParts: projectDescription(description, at),
      ...(url ? { url } : {}),
    };
  });
}

export interface HomeSections {
  postAgi: HomeSection;
  preAgi: HomeSection;
}

/** Structured projects plus independent Markdown bodies; headings live in the template. */
export async function loadHomeSections(contentDir = "content"): Promise<HomeSections> {
  async function load(filename: string): Promise<HomeSection> {
    const path = resolve(contentDir, filename);
    const fm = await rawFrontmatter(path);
    const updated = dateField(fm, path, "updated")!;
    const projects = parseProjects(fm.projects, path);
    const mod = (await import(path)) as { default: Body };
    return { updated, projects, Body: mod.default };
  }

  const [postAgi, preAgi] = await Promise.all([
    load("projects/post-agi.md"),
    load("projects/pre-agi.md"),
  ]);
  return { postAgi, preAgi };
}

/** "December 30, 2018" -- built from UTC parts so the output never shifts with TZ. */
export function formatDate(d: Date): string {
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "2018-12-30" for <time datetime> and sitemap/feed timestamps. */
export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Project dates show month/year; keep a year alone when no month is known. */
export function formatProjectDate(date: string): string {
  if (date.length === 4) {
    return date;
  }
  return new Date(date).toLocaleDateString("en-US", {
    month: "numeric",
    year: "2-digit",
    timeZone: "UTC",
  });
}

/** "12/30/18" -- the compact form the writing list uses. */
export function shortDate(d: Date): string {
  return d.toLocaleDateString("en-US", {
    year: "2-digit",
    month: "numeric",
    day: "numeric",
    timeZone: "UTC",
  });
}
