import type { ReactElement } from "react";

export function NotFound(): ReactElement {
  return (
    <>
      <h1>Not found</h1>
      <p>
        That page does not exist. Try the <a href="/">home page</a> or the <a href="/blog">blog</a>.
      </p>
    </>
  );
}
