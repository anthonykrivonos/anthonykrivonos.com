import type { ReactElement } from "react";
import { formatProjectDate, type HomeSection } from "../content.ts";
import { Link, mdxComponents } from "./Link.tsx";

/** Static, semantic HTML: dates, linked titles, and descriptions need no JavaScript. */
export function ProjectList({ section }: { section: HomeSection }): ReactElement {
  const { projects, Body } = section;
  return (
    <>
      {projects.length > 0 && (
        <ul className="project-list">
          {projects.map((project, index) => (
            <li className="project-entry" key={`${project.date}-${index}`}>
              <div className="project-heading">
                <h4 className="project-title">
                  {project.url ? <Link href={project.url}>{project.title}</Link> : project.title}
                </h4>
                <time className="project-date" dateTime={project.date}>
                  {formatProjectDate(project.date)}
                </time>
              </div>
              <p className="project-description">
                {project.descriptionParts.map((part, position) =>
                  part.url ? (
                    <Link key={position} href={part.url}>
                      {part.text}
                    </Link>
                  ) : (
                    part.text
                  ),
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="project-notes">
        <Body components={mdxComponents} />
      </div>
    </>
  );
}
