import { inject, pageview, track } from "@vercel/analytics";

// Use the authored path, including /404 for unknown addresses. Neither query strings nor
// anything a visitor types into the retro browser's address bar belongs in event properties.
function pagePath(): string {
  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  return canonical ? new URL(canonical.href).pathname : "/404";
}

inject({
  disableAutoTrack: true,
  beforeSend: (event) => {
    const url = new URL(event.url, location.origin);
    url.search = url.hash = "";
    return { ...event, url: url.href };
  },
});

let sections: IntersectionObserver | undefined;
function viewedPage() {
  pageview({ path: pagePath() });
  sections?.disconnect();
  if (typeof IntersectionObserver === "undefined") {
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, intersectionRatio } of entries) {
        if (intersectionRatio < 0.5 || !target.isConnected || observer !== sections) {
          continue;
        }
        observer.unobserve(target);
        const section = target.matches("nav, footer")
          ? target.localName
          : target.textContent.trim();
        track("section_viewed", { section: section.slice(0, 200) });
      }
    },
    { threshold: 0.5 },
  );
  sections = observer;
  document
    .querySelectorAll("main :is(h1,h2,h3,h4), nav[aria-label='Main navigation'], footer")
    .forEach((heading) => observer.observe(heading));
}

// A committed page swap in Internet Voyager is a real page view. Moving the existing page
// onto or off the monitor, fetching a page ahead of time, and changing a hash are not.
document.addEventListener("site:page-shown", viewedPage);
window.addEventListener("pageshow", (event) => {
  if (event.persisted) {
    viewedPage();
  }
});
viewedPage();

function clicked(event: MouseEvent) {
  if (event.defaultPrevented || !(event.target instanceof Element)) {
    return;
  }
  const link = event.target.closest<HTMLAnchorElement>("a[href]");
  if (!link?.closest("main, nav, footer")) {
    return;
  }
  if (link.matches(".cv-actions a[download]")) {
    track("cv_download", { format: link.type === "application/pdf" ? "pdf" : "text" });
  } else if (link.protocol === "mailto:" || link.protocol === "tel:") {
    track("contact_clicked", { method: link.protocol.slice(0, -1) });
  } else if (link.origin !== location.origin && /^https?:$/.test(link.protocol)) {
    track("outbound_link", { destination: (link.hostname + link.pathname).slice(0, 200) });
  } else if (link.origin === location.origin) {
    track("site_link", { destination: link.pathname.slice(0, 200) });
  }
}
document.addEventListener("click", clicked);
document.addEventListener("auxclick", (event) => {
  if (event.button === 1) {
    clicked(event);
  }
});
document.addEventListener(
  "toggle",
  (event) => {
    const group = event.target;
    if (
      group instanceof HTMLDetailsElement &&
      group.open &&
      group.matches("details.project-group")
    ) {
      track("project_group_opened", { group: group.getAttribute("aria-labelledby") });
    }
  },
  true,
);
