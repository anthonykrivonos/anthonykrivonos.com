/**
 * Local static-site preview with automatic browser refresh after successful
 * rebuilds. The reload client is injected into served HTML, never into dist/.
 */
import { watch } from "node:fs";
import { file } from "bun";
import vercel from "../vercel.json" with { type: "json" };

const PORT = Number(process.env.PORT ?? 4173);
const directories = ["content", "src", "data", "public"];
const clients = new Set<ReadableStreamDefaultController<Uint8Array>>();
const encoder = new TextEncoder();
let state = { revision: "", error: "" };
let building: Promise<void> | null = null;
let rerun = false;
let fingerprint = "";

function broadcast(message = `data: ${JSON.stringify(state)}\n\n`) {
  for (const client of clients) {
    try {
      client.enqueue(encoder.encode(message));
    } catch {
      clients.delete(client);
    }
  }
}

/** Ignore metadata-only events from copying public assets, but never drop an
 * actual saved edit just because a build is already running. */
async function sourceFingerprint(): Promise<string> {
  const paths: string[] = [];
  for (const directory of directories) {
    for await (const path of new Bun.Glob(`${directory}/**/*`).scan({
      onlyFiles: true,
      dot: true,
    })) {
      if (!path.endsWith("/.DS_Store")) {
        paths.push(path);
      }
    }
  }
  const hash = new Bun.CryptoHasher("sha256");
  for (const path of paths.sort()) {
    try {
      hash
        .update(path)
        .update("\0")
        .update(await file(path).arrayBuffer())
        .update("\0");
    } catch (error) {
      // Editors often replace a file atomically; the next watcher event will
      // request another pass after the replacement has settled.
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
  }
  return hash.digest("hex");
}

async function runBuild() {
  const proc = Bun.spawn([process.execPath, "src/build.tsx"], {
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, NODE_ENV: "development" },
  });
  const [code, stdout, stderr] = await Promise.all([
    proc.exited,
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  if (code !== 0) {
    state = { ...state, error: stderr || stdout || `Build failed (${code}).` };
    console.error(state.error);
  } else {
    state = { revision: crypto.randomUUID(), error: "" };
    console.log(`built ${new Date().toLocaleTimeString()}`);
  }
  broadcast();
}

function build(): Promise<void> {
  rerun = true;
  if (building) {
    return building;
  }
  building = (async () => {
    while (rerun) {
      rerun = false;
      const next = await sourceFingerprint();
      if (next === fingerprint) {
        continue;
      }
      fingerprint = next;
      await runBuild();
      // Some filesystem watchers coalesce events during a build. Compare the
      // inputs once more even when no second event was delivered.
      rerun = true;
    }
  })()
    .catch((error: unknown) => {
      state = { ...state, error: String(error) };
      console.error(state.error);
      broadcast();
    })
    .finally(() => {
      building = null;
    });
  return building;
}

let debounce: ReturnType<typeof setTimeout> | undefined;
const buildSoon = (): void => {
  clearTimeout(debounce);
  debounce = setTimeout(() => void build(), 120);
};
for (const directory of directories) {
  watch(directory, { recursive: true }, buildSoon);
}
await build();

function withReload(html: string): string {
  const script = `<script data-dev-reload>
(() => {
  const revision = ${JSON.stringify(state.revision)};
  const events = new EventSource('/__dev/events');
  events.onmessage = ({data}) => {
    const next = JSON.parse(data);
    let error = document.getElementById('__dev-build-error');
    if (next.error) {
      if (!error) {
        error = document.createElement('pre');
        error.id = '__dev-build-error';
        error.setAttribute('role', 'alert');
        error.style.cssText = 'position:fixed;inset:1rem;z-index:2147483647;overflow:auto;padding:1rem;background:#fff;color:#900;border:3px solid #900;white-space:pre-wrap;font:14px/1.5 monospace';
        document.body.appendChild(error);
      }
      error.textContent = 'Local build failed. Fix and save to retry.\\n\\n' + next.error;
      return;
    }
    if (error) error.remove();
    if (next.revision && next.revision !== revision) location.reload();
  };
  addEventListener('pagehide', () => events.close(), {once: true});
  addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });
})();
</script>`;
  return html.replace(/<\/body>/i, `${script}</body>`);
}

Bun.serve({
  port: PORT,
  async fetch(req, server) {
    const { pathname } = new URL(req.url);
    // The one thing the site asks of a server: the numbers on the room's sticky note. Here it is
    // answered as it is there.
    if (pathname === "/api/note") {
      return (await import("../api/note.ts")).default(req);
    }
    // And the other: the visitors' book. There it is kept in a store of blobs, and here in a
    // folder, with a key that anybody may know. It is answered by the same thing.
    if (pathname === "/api/book") {
      const [{ answer }, { folder }] = await Promise.all([
        import("../src/guestbook.ts"),
        import("./book.ts"),
      ]);
      return answer(
        req,
        folder(".cache/book"),
        { BOOK_ADMIN_KEY: process.env.BOOK_ADMIN_KEY ?? "dev" },
        server.requestIP(req)?.address ?? "unknown",
      );
    }
    if (pathname === "/__dev/events") {
      server.timeout(req, 0);
      let client: ReadableStreamDefaultController<Uint8Array>;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          client = controller;
          clients.add(client);
          client.enqueue(encoder.encode(`data: ${JSON.stringify(state)}\n\n`));
        },
        cancel() {
          clients.delete(client);
        },
      });
      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
        },
      });
    }
    if (building) {
      await building;
    } // Don't serve a half-written dist/.
    if (state.error) {
      return new Response(
        withReload(
          '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Local build failed</title></head><body><h1>Local build failed</h1><p>Fix the error and save; this page will refresh automatically.</p></body></html>',
        ),
        {
          status: 503,
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        },
      );
    }
    const clean = pathname.replace(/\/+$/, "") || "/";
    for (const candidate of [`dist${pathname}`, `dist${clean}/index.html`, `dist${clean}.html`]) {
      const f = file(candidate);
      if ((await f.exists()) && (await f.stat()).isFile()) {
        const headers = Object.fromEntries(
          vercel.headers
            .find((rule) => rule.source === clean)
            ?.headers.map((h) => [h.key, h.value]) ?? [],
        );
        if (candidate.endsWith(".html")) {
          return new Response(withReload(await f.text()), {
            headers: {
              ...headers,
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "no-store",
            },
          });
        }
        // No stale styles, images, or downloads in a development preview.
        return new Response(f, { headers: { ...headers, "Cache-Control": "no-store" } });
      }
    }
    return new Response(withReload(await file("dist/404.html").text()), {
      status: 404,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  },
});

// Keep long-lived refresh connections alive; disconnected clients are removed.
setInterval(() => broadcast(": keepalive\n\n"), 15_000).unref();
console.log(`http://localhost:${PORT} (automatic refresh enabled)`);
