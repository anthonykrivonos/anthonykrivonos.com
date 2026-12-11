import type { ReactElement } from "react";
import {
  CV_PDF_PATH,
  CV_TEXT_PATH,
  cvSections,
  contactIcon,
  type Cv as CvContent,
  type CvEntry,
  type CvInline,
} from "../cv.ts";
import { Link } from "../components/Link.tsx";

function inline(value: CvInline) {
  if (typeof value === "string") {
    return value;
  }
  return value.map((part, i) =>
    typeof part === "string" ? (
      part
    ) : (
      <Link key={i} href={part.url}>
        {part.label}
      </Link>
    ),
  );
}

function ContactLink({ link }: { link: CvContent["links"][number] }) {
  const icon = contactIcon(link);
  return (
    <a href={link.url}>
      {icon && <img className="cv-social-icon" src={`/img/${icon}`} alt="" />}
      {link.label}
    </a>
  );
}

type BodyBlock = CvEntry["blocks"][number];
function BodyBlock({ block }: { block: BodyBlock }) {
  return block.type === "paragraph" ? (
    <p>{inline(block.text)}</p>
  ) : (
    <ul className="cv-highlights">
      {block.items.map((text, i) => (
        <li key={i}>{inline(text)}</li>
      ))}
    </ul>
  );
}

export function Cv({ cv }: { cv: CvContent }): ReactElement {
  return (
    <main className="cv-page">
      <div className="cv-actions" aria-label="CV downloads">
        <a href={CV_PDF_PATH} download="anthony-krivonos.pdf" type="application/pdf">
          Download CV (PDF)
        </a>
        <a href={CV_TEXT_PATH} download="anthony-krivonos.txt" type="text/plain">
          Plain text
        </a>
      </div>
      <article className="cv-document" aria-label={cv.title}>
        <header className="cv-header">
          <h1>{cv.name}</h1>
          <ul className="cv-contact">
            {cv.links.map((link, i) => (
              <li key={i}>
                <ContactLink link={link} />
              </li>
            ))}
          </ul>
        </header>
        {cvSections(cv).map((section, i) => (
          <section className="cv-section" key={i} aria-labelledby={`cv-section-${i}`}>
            <h2 id={`cv-section-${i}`}>{inline(section.title)}</h2>
            {section.blocks.map((block, j) =>
              block.type === "entry" ? (
                <div className="cv-entry" key={j}>
                  <div className="cv-entry-heading">
                    <h3>{inline(block.name)}</h3>
                    {block.location && (
                      <span>
                        {block.degreeOnRight ? (
                          <i>{inline(block.location)}</i>
                        ) : (
                          inline(block.location)
                        )}
                      </span>
                    )}
                  </div>
                  {(block.subtitle || block.dates) && (
                    <div className="cv-entry-subtitle">
                      <span>{inline(block.subtitle)}</span>
                      {block.dates && <span>{inline(block.dates)}</span>}
                    </div>
                  )}
                  {block.blocks.map((child, k) => (
                    <BodyBlock block={child} key={k} />
                  ))}
                </div>
              ) : (
                <BodyBlock key={j} block={block} />
              ),
            )}
          </section>
        ))}
      </article>
    </main>
  );
}
