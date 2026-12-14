/**
 * Static site generator. React is used purely as a build-time template engine:
 * every route is rendered with renderToStaticMarkup and written to disk, and
 * each page is complete without JavaScript. Analytics runs on every page;
 * the zoom-out room (src/room) loads only where it can run.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { rm, cp, mkdir } from "node:fs/promises";
import { basename } from "node:path";
import mdx from "./mdx-plugin.ts";
import type { ArticleMeta } from "./components/Layout.tsx";
import { pageText, siteTextIndex, fullSiteText, type TextPage } from "./site-text.ts";

await Bun.plugin(mdx); // register the .md loader in Bun's runtime resolver

const { loadPosts, loadHome, loadHomeSections, siteData, isoDate } = await import("./content.ts");
const { Layout } = await import("./components/Layout.tsx");
const { Home } = await import("./pages/Home.tsx");
const { BlogIndex } = await import("./pages/BlogIndex.tsx");
const { Post } = await import("./pages/Post.tsx");
const { NotFound } = await import("./pages/NotFound.tsx");
const { Cv } = await import("./pages/Cv.tsx");
const { loadCv, cvText, CV_PDF_PATH, CV_TEXT_PATH } = await import("./cv.ts");
const { renderCvPdf } = await import("./cv-pdf.ts");
const { buildRoom, withGate } = await import("./room/build.ts");
const { loadElo } = await import("./elo.ts");

const DIST = "dist";
await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });

const analytics = await Bun.build({
  entrypoints: ["src/analytics.ts"],
  outdir: DIST,
  naming: "[name]-[hash].[ext]",
  target: "browser",
  format: "iife",
  define: { "process.env.NODE_ENV": JSON.stringify(process.env.NODE_ENV ?? "production") },
  minify: true,
});
if (!analytics.success) {
  throw new AggregateError(analytics.logs, "The analytics bundle failed to build");
}
const analyticsSrc = `/${basename(analytics.outputs[0]!.path)}`;

const css = await Bun.file("src/style.css").text();
const posts = await loadPosts();
const home = await loadHome();
const homeSections = await loadHomeSections();
const cv = await loadCv();
const cvPdf = await renderCvPdf(cv);

// What is heard in the room: the music its speakers play, the rain, the click of the speakers'
// switch, the tape in the radio-cassette player on its shelf, and what the monitor's picture tube
// says for itself as its display is switched on and off. Each is a recording kept in public/audio
// under its name here, in whichever of these forms it comes. The room is built without any of them:
// without the music the speakers play a short tune of their own, without the rain there is none to
// hear, without the click the switch is a silent one, without the tape the player is one that does
// not play, and without the tube's the monitor's button only clicks. And what the visitors' book on
// the desk is heard by: a leaf of it going over, a pencil going over its paper, and an eraser.
// Without those it is a quiet book.
const ROOM_AUDIO = {
  music: "music",
  rain: "rain",
  switch: "switch",
  tape: "tape",
  on: "monitor-on",
  off: "monitor-off",
  page: "page",
  pencil: "pencil",
  eraser: "eraser",
} as const;
// How the music goes round. It is played from its first sound, and what it plays in its first
// `lead` seconds is its way in. From there it is `round` seconds to where it goes back to the end
// of them: the recording runs a little past that, and what it plays there is the same as what it
// goes back to. Both go with the recording, and have to be found again for another (see
// docs/room.md). A piece that simply goes from its first sound to its last and back needs neither.
const ROOM_MUSIC: { lead?: number; round?: number } = { lead: 6, round: 53.8317649 };
/**
 * Where a recording is, to be asked for under an address that changes when it does: it is served to
 * be kept.
 */
async function kept(name: string): Promise<string | null> {
  for (const kind of ["mp3", "m4a", "ogg", "opus", "wav", "flac", "webm"]) {
    const path = `/audio/${name}.${kind}`;
    const file = Bun.file(`public${path}`);
    if (await file.exists()) {
      return `${path}?v=${Bun.hash(await file.arrayBuffer())
        .toString(36)
        .slice(0, 8)}`;
    }
  }
  return null;
}
const music = await kept(ROOM_AUDIO.music);
const roomAudio = {
  music: music === null ? null : { url: music, ...ROOM_MUSIC },
  rain: await kept(ROOM_AUDIO.rain),
  switch: await kept(ROOM_AUDIO.switch),
  tape: await kept(ROOM_AUDIO.tape),
  tube: { on: await kept(ROOM_AUDIO.on), off: await kept(ROOM_AUDIO.off) },
  paper: {
    page: await kept(ROOM_AUDIO.page),
    pencil: await kept(ROOM_AUDIO.pencil),
    eraser: await kept(ROOM_AUDIO.eraser),
  },
};

// The hand the sticky note on the room's monitor is written in: a font, kept in public/fonts, and
// asked for under an address that changes when it does. Without it the note is written in whatever
// hand the visitor's machine has.
async function hand(): Promise<string | null> {
  const path = "/fonts/note.woff2";
  const file = Bun.file(`public${path}`);
  return (await file.exists())
    ? `${path}?v=${Bun.hash(await file.arrayBuffer())
        .toString(36)
        .slice(0, 8)}`
    : null;
}

// What the room's telescope shows is made beforehand from public data (`bun run sky:catalog`), and
// described in public/sky/sky.json. The room is told what there is and where each file of it is,
// under an address that changes when the file does. Built without it, the telescope is a telescope
// and nothing more.
async function roomSky(): Promise<object | null> {
  const described = Bun.file("public/sky/sky.json");
  if (!(await described.exists())) {
    return null;
  }
  const sky = (await described.json()) as {
    files: Record<string, [name: string, bytes: number, version: string]>;
  };
  return {
    ...sky,
    files: Object.fromEntries(
      Object.entries(sky.files).map(([key, [name, , version]]) => [
        key,
        `/sky/${name}?v=${version}`,
      ]),
    ),
    home: siteData.sky?.home ?? "America/New_York",
  };
}

// What the whiteboard on the room's shelf keeps count of is a log that is kept by hand, in
// content/elo.md: what the chart of it is called, what it is making for, and each reading of it
// with its date (see docs/room.md).
const elo = await loadElo();

// The computer in the room keeps the site's writing, links and CV in its folders, so it is built
// from them.
const room =
  siteData.room === false
    ? null
    : await buildRoom(DIST, {
        site: {
          name: siteData.name,
          posts: posts.map((post) => ({
            title: post.title,
            path: `/blog/${post.slug}`,
            date: isoDate(post.date),
          })),
          pages: [
            { title: "Blog", path: "/blog" },
            { title: "CV", path: "/cv" },
          ],
          cv: { pdf: CV_PDF_PATH, text: CV_TEXT_PATH },
          links: siteData.links,
          news: siteData.news.map(({ title, outlet, url }) => ({ title, outlet, url })),
          projects: [...homeSections.postAgi.projects, ...homeSections.preAgi.projects].flatMap(
            ({ title, url }) => (url ? [{ title, url }] : []),
          ),
        },
        heard: roomAudio,
        sky: await roomSky(),
        written: { font: await hand() },
        tracked: elo?.readings.length ? elo : null,
      });

const written: string[] = [];
const textPages: TextPage[] = [];
/** Every indexable page adds itself here as it is written; sitemap.xml is built from it. */
const sitemap: { loc: string; lastmod: Date }[] = [];

interface PageOpts {
  article?: ArticleMeta;
  noindex?: boolean;
  /** When the page's content last changed. Required unless noindex. */
  lastmod?: Date;
}

async function writePage(
  path: string,
  title: string,
  description: string,
  node: ReactNode,
  opts: PageOpts = {},
) {
  const html = renderToStaticMarkup(
    <Layout
      title={title}
      description={description}
      path={path}
      css={css}
      analyticsSrc={analyticsSrc}
      article={opts.article}
      noindex={opts.noindex}
    >
      {node}
    </Layout>,
  );
  // "/" -> dist/index.html, "/blog" -> dist/blog/index.html
  const file =
    path === "/404"
      ? `${DIST}/404.html`
      : path === "/"
        ? `${DIST}/index.html`
        : `${DIST}${path}/index.html`;
  // Text exports below read the page as rendered, before the gate is added.
  await Bun.write(file, `<!doctype html>\n${room ? withGate(html, room.gate) : html}\n`);
  written.push(file);
  if (!opts.noindex) {
    if (!opts.lastmod) {
      throw new Error(`${path}: indexable page needs a lastmod`);
    }
    const url = new URL(path, siteData.url).href;
    sitemap.push({ loc: url, lastmod: opts.lastmod });
    textPages.push({ title, url, text: await pageText(html, url) });
  }
}

const newest = (...ds: (Date | undefined)[]) =>
  new Date(Math.max(...ds.filter((d): d is Date => !!d).map((d) => d.getTime())));
const postModified = (p: (typeof posts)[number]) => p.updated ?? p.date;
// The home page and the index list every post, so a new or edited post changes them too.
const latestPost = newest(...posts.map(postModified));

await writePage(
  "/",
  siteData.name,
  siteData.description,
  <Home Body={home.Body} posts={posts} sections={homeSections} />,
  {
    lastmod: newest(
      home.updated,
      latestPost,
      homeSections.postAgi.updated,
      homeSections.preAgi.updated,
    ),
  },
);
await writePage("/blog", "Blog", `Writing by ${siteData.name}.`, <BlogIndex posts={posts} />, {
  lastmod: latestPost,
});
for (const post of posts) {
  await writePage(`/blog/${post.slug}`, post.title, post.summary, <Post post={post} />, {
    article: {
      published: isoDate(post.date),
      modified: post.updated && isoDate(post.updated),
    },
    lastmod: postModified(post),
  });
}
await writePage("/cv", "CV", cv.description, <Cv cv={cv} />, { lastmod: cv.updated });
await writePage("/404", "Not found", "That page does not exist.", <NotFound />, { noindex: true });

// Static assets, followed by generated downloads so they cannot go stale.
await cp("public", DIST, { recursive: true });
await Bun.write(`${DIST}${CV_PDF_PATH}`, cvPdf);
await Bun.write(`${DIST}${CV_TEXT_PATH}`, cvText(cv));
await Bun.write(`${DIST}/llms.txt`, siteTextIndex(siteData.name, siteData.url, textPages));
await Bun.write(`${DIST}/llms-full.txt`, fullSiteText(textPages));

// robots.txt + sitemap.xml + Atom feed

await Bun.write(
  `${DIST}/robots.txt`,
  `User-agent: *\nAllow: /\n\nSitemap: ${new URL("/sitemap.xml", siteData.url).href}\n`,
);

await Bun.write(
  `${DIST}/sitemap.xml`,
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap
    .map((u) => `  <url><loc>${u.loc}</loc><lastmod>${isoDate(u.lastmod)}</lastmod></url>`)
    .join("\n")}\n</urlset>\n`,
);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
await Bun.write(
  `${DIST}/feed.xml`,
  `<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom">\n` +
    `  <title>${esc(siteData.name)}</title>\n` +
    `  <link href="${siteData.url}"/>\n` +
    `  <link rel="self" href="${new URL("/feed.xml", siteData.url).href}"/>\n` +
    `  <id>${siteData.url}/</id>\n` +
    `  <updated>${latestPost.toISOString()}</updated>\n` +
    `  <author><name>${esc(siteData.name)}</name></author>\n${posts
      .map((p) => {
        const href = new URL(`/blog/${p.slug}`, siteData.url).href;
        return (
          `  <entry>\n    <title>${esc(p.title)}</title>\n    <link href="${href}"/>\n` +
          `    <id>${href}</id>\n    <updated>${postModified(p).toISOString()}</updated>\n` +
          `    <summary>${esc(p.summary)}</summary>\n  </entry>`
        );
      })
      .join("\n")}\n</feed>\n`,
);

for (const f of written) {
  console.log(`  ${f}  ${(Bun.file(f).size / 1024).toFixed(1)} KB`);
}
for (const f of room?.files ?? []) {
  console.log(`  ${f.path}  ${(f.size / 1024).toFixed(1)} KB`);
}
if (room && !roomAudio.music) {
  console.log(
    `  (no public/audio/${ROOM_AUDIO.music}.*: the room's speakers will play a tune of their own)`,
  );
}
if (room && !roomAudio.rain) {
  console.log(
    `  (no public/audio/${ROOM_AUDIO.rain}.*: there will be no rain to hear in the room)`,
  );
}
if (room && !roomAudio.switch) {
  console.log(
    `  (no public/audio/${ROOM_AUDIO.switch}.*: the switch on the room's speakers will make no sound)`,
  );
}
if (room && !roomAudio.tape) {
  console.log(
    `  (no public/audio/${ROOM_AUDIO.tape}.*: the radio-cassette player on the room's shelf will not play)`,
  );
}
for (const which of ["on", "off"] as const) {
  if (room && !roomAudio.tube[which]) {
    console.log(
      `  (no public/audio/${ROOM_AUDIO[which]}.*: the room's monitor will be switched ${which} with a click and nothing more)`,
    );
  }
}
if (room && !elo?.readings.length) {
  console.log("  (no readings in content/elo.md: there will be no whiteboard on the room's shelf)");
}
const n = posts.length;
console.log(
  `\n${written.length} pages, ${n} post${n === 1 ? "" : "s"}, latest ${isoDate(posts[0]!.date)}`,
);
