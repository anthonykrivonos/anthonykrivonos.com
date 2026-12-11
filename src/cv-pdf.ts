import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureTectonic } from "../scripts/tectonic.ts";
import { contactIcon, cvSections, type Cv, type CvInline } from "./cv.ts";

const templatePath = new URL("./templates/sb2nov/resume.tex", import.meta.url);

/** Treat all author content as text, never as executable TeX. */
export function escapeLatex(text: string): string {
  const substitutions: Record<string, string> = {
    "\\": "\\textbackslash{}",
    "{": "\\{",
    "}": "\\}",
    "%": "\\%",
    $: "\\$",
    "#": "\\#",
    "&": "\\&",
    _: "\\_",
    "~": "\\textasciitilde{}",
    "^": "\\textasciicircum{}",
  };
  return text.replace(/[\\{}%$#&_~^]/gu, (char) => substitutions[char]!).replace(/\r?\n/g, " ");
}

/** Generate from the vendored sb2nov template, not a hand-drawn imitation. */
export async function cvLatex(cv: Cv): Promise<string> {
  const inline = (value: CvInline) =>
    typeof value === "string"
      ? escapeLatex(value)
      : value
          .map((part) =>
            typeof part === "string"
              ? escapeLatex(part)
              : `\\href{${escapeLatex(part.url)}}{${escapeLatex(part.label)}}`,
          )
          .join("");
  const body: string[] = [];
  for (const section of cvSections(cv)) {
    const headingLines = section.blocks[0]?.type === "entry" ? 6 : 3;
    body.push(`\\needspace{${headingLines}\\baselineskip}\n\\section{${inline(section.title)}}`);
    let entryList = false;
    for (const block of section.blocks) {
      if (block.type === "entry") {
        if (!entryList) {
          body.push("\\resumeSubHeadingListStart");
          entryList = true;
        }
        const right = block.degreeOnRight
          ? `\\textit{${inline(block.location)}}`
          : inline(block.location);
        body.push(
          `\\resumeSubheading{${inline(block.name)}}{${right}}{${inline(block.subtitle)}}{${inline(block.dates)}}`,
        );
        for (const child of block.blocks) {
          if (child.type === "paragraph") {
            body.push(`{\\small ${inline(child.text)}}\\par`);
          } else {
            body.push(
              "\\resumeItemListStart",
              ...child.items.map((item) => `\\resumeItemPlain{${inline(item)}}`),
              "\\resumeItemListEnd",
            );
          }
        }
      } else {
        if (entryList) {
          body.push("\\resumeSubHeadingListEnd");
          entryList = false;
        }
        if (block.type === "paragraph") {
          body.push(`${inline(block.text)}\\par\\vspace{1pt}`);
        } else {
          body.push(
            "\\resumeItemListStart",
            ...block.items.map((item) => `\\resumeItemPlain{${inline(item)}}`),
            "\\resumeItemListEnd",
          );
        }
      }
    }
    if (entryList) {
      body.push("\\resumeSubHeadingListEnd");
    }
  }
  const link = (item: Cv["links"][number]) => {
    const icon = contactIcon(item);
    const prefix = icon ? `\\includegraphics[height=.85em]{${icon}}\\,` : "";
    return `\\href{${escapeLatex(item.url)}}{${prefix}${escapeLatex(item.label)}}`;
  };
  const fields: Record<string, string> = {
    TITLE: escapeLatex(`${cv.name} - ${cv.title}`),
    NAME: escapeLatex(cv.name),
    DESCRIPTION: escapeLatex(cv.description),
    CONTACTS: cv.links.map(link).join(" \\enspace\\textbar\\enspace "),
    BODY: body.join("\n"),
  };
  return (await Bun.file(templatePath).text()).replace(
    /@@([A-Z_]+)@@/g,
    (_token, field: string) => {
      if (!(field in fields)) {
        throw new Error(`Unknown CV template field ${field}`);
      }
      return fields[field]!;
    },
  );
}

/** Compile locally. The CV is never uploaded to a PDF service. */
export async function renderCvPdf(cv: Cv): Promise<Buffer> {
  const compiler = await ensureTectonic();
  const directory = await mkdtemp(join(tmpdir(), "anthony-cv-"));
  try {
    const source = join(directory, "cv.tex");
    for (const icon of new Set(cv.links.map(contactIcon))) {
      if (icon) {
        await Bun.write(
          join(directory, icon),
          Bun.file(new URL(`../public/img/${icon}`, import.meta.url)),
        );
      }
    }
    await Bun.write(source, await cvLatex(cv));
    const process = Bun.spawn(
      [compiler, "--untrusted", "--keep-logs", "--outdir", directory, source],
      {
        cwd: directory,
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const timer = setTimeout(() => process.kill(), 120_000);
    let result: [number, string, string];
    try {
      result = await Promise.all([
        process.exited,
        new Response(process.stdout).text(),
        new Response(process.stderr).text(),
      ]);
    } finally {
      clearTimeout(timer);
    }
    const [exitCode, stdout, stderr] = result;
    const logFile = Bun.file(join(directory, "cv.log"));
    const log = `${stdout}\n${stderr}\n${(await logFile.exists()) ? await logFile.text() : ""}`;
    if (exitCode !== 0) {
      throw new Error(`CV LaTeX compilation failed (${exitCode}):\n${log.slice(-6000)}`);
    }
    const missing = log.match(/Missing character:[^\n]*/u);
    if (missing) {
      throw new Error(`CV font does not support a character: ${missing[0]}`);
    }
    if (/Overfull \\[hv]box/u.test(log)) {
      throw new Error(
        `CV layout overflows its margins; shorten the affected heading, date, or URL:\n${log.slice(-4000)}`,
      );
    }
    const pdf = Buffer.from(await Bun.file(join(directory, "cv.pdf")).arrayBuffer());
    if (pdf.subarray(0, 5).toString() !== "%PDF-") {
      throw new Error("CV compiler did not produce a PDF");
    }
    return pdf;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
