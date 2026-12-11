import type { ReactElement } from "react";
import type { Body, HomeSections, Post } from "../content.ts";
import { siteData, shortDate, isoDate } from "../content.ts";
import { Link, mdxComponents } from "../components/Link.tsx";
import { ProjectList } from "../components/ProjectList.tsx";

export function Home({
  Body,
  posts,
  sections,
}: {
  Body: Body;
  posts: Post[];
  sections: HomeSections;
}): ReactElement {
  const news = [...siteData.news].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <figure className="portrait">
        <img
          src="/img/me.webp"
          alt="Anthony Krivonos as a child, at a desktop computer in 2001"
          width={600}
          height={600}
          fetchPriority="high"
        />
        <figcaption>Hacking MS-DOS at age 3</figcaption>
      </figure>
      <h1>{siteData.name}</h1>
      <Body components={mdxComponents} />

      <h2>Writing</h2>
      <ul className="posts">
        {posts.map((p) => (
          <li key={p.slug}>
            <a href={`/blog/${p.slug}`}>{p.title}</a>
            <time className="date" dateTime={isoDate(p.date)}>
              {shortDate(p.date)}
            </time>
          </li>
        ))}
      </ul>

      {news.length > 0 && (
        <>
          <h2>News</h2>
          <ul className="posts">
            {news.map((n) => (
              <li key={n.url}>
                <Link href={n.url}>{n.title}</Link>
                <span className="date">
                  {n.outlet},{" "}
                  <time dateTime={n.date}>{shortDate(new Date(`${n.date}T00:00:00Z`))}</time>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <section className="home-section" aria-labelledby="projects">
        <h2 id="projects">Projects</h2>
        {[
          { id: "post-agi", title: "Post-AGI", section: sections.postAgi },
          { id: "pre-agi", title: "Pre-AGI", section: sections.preAgi },
        ].map(({ id, title, section }) => (
          <details className="project-group" aria-labelledby={id} key={id}>
            <summary className="project-toggle">
              <h3 id={id}>{title}</h3>
              <span className="project-count" title={`${section.projects.length} projects`}>
                {section.projects.length}
              </span>
            </summary>
            <ProjectList section={section} />
          </details>
        ))}
      </section>
    </>
  );
}
