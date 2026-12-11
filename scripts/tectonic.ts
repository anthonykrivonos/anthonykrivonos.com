import { createHash } from "node:crypto";
import { chmod, mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { resolve, join } from "node:path";

// Official release archives and SHA-256 digests from GitHub's release API.
// Linux musl is statically linked: no system TeX installation is needed on Vercel.
const RELEASE = "0.17.0";
const TARGETS: Record<string, { triple: string; sha256: string }> = {
  "darwin-arm64": {
    triple: "aarch64-apple-darwin",
    sha256: "a3f1cac7c5678f01661a92212f58480ae3b0634115d880dbc59e2953ded45667",
  },
  "linux-x64": {
    triple: "x86_64-unknown-linux-musl",
    sha256: "8533d07f9ccbd7a65824b9e0459041bca34af1eb33daba48f59215593753a3b7",
  },
  "linux-arm64": {
    triple: "aarch64-unknown-linux-musl",
    sha256: "b10954a95404f3ab2328d2fa59a5ebab8e657f893fab096f98be8db7c0c979b8",
  },
};
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
let pending: Promise<string> | undefined;

/** Install a checksum-pinned compiler into the ignored, project-local cache. */
export function ensureTectonic(): Promise<string> {
  return (pending ??= install().catch((error: unknown) => {
    pending = undefined;
    throw error;
  }));
}

async function install(): Promise<string> {
  const key = `${process.platform}-${process.arch}`;
  const target = TARGETS[key];
  if (!target) {
    throw new Error(
      `CV compiler does not yet support ${key}; add a verified Tectonic release target to scripts/tectonic.ts`,
    );
  }
  const cache = resolve(".cache/cv-tools");
  const directory = join(cache, `tectonic-${RELEASE}-${key}`);
  const executable = join(directory, "tectonic");
  const checksum = join(directory, "binary.sha256");
  if ((await Bun.file(executable).exists()) && (await Bun.file(checksum).exists())) {
    if (
      digest(new Uint8Array(await Bun.file(executable).arrayBuffer())) !==
      (await Bun.file(checksum).text()).trim()
    ) {
      throw new Error(
        "Cached CV compiler checksum mismatch; inspect .cache/cv-tools before rebuilding",
      );
    }
    return executable;
  }
  await mkdir(cache, { recursive: true });
  const stage = await mkdtemp(join(cache, "install-"));
  try {
    const url = `https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%40${RELEASE}/tectonic-${RELEASE}-${target.triple}.tar.gz`;
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) {
      throw new Error(`Could not download CV compiler: HTTP ${response.status}`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (digest(bytes) !== target.sha256) {
      throw new Error("CV compiler download checksum mismatch; refusing to execute it");
    }
    const archive = join(stage, "compiler.tar.gz");
    await Bun.write(archive, bytes);
    const extraction = Bun.spawn(["tar", "-xzf", archive, "-C", stage, "tectonic"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const [exit, complaint] = await Promise.all([
      extraction.exited,
      new Response(extraction.stderr).text(),
    ]);
    if (exit) {
      throw new Error(`Could not unpack CV compiler: ${complaint}`);
    }
    await chmod(join(stage, "tectonic"), 0o755);
    await Bun.write(
      join(stage, "binary.sha256"),
      digest(new Uint8Array(await Bun.file(join(stage, "tectonic")).arrayBuffer())),
    );
    await rm(archive);
    try {
      await rename(stage, directory);
    } catch (error) {
      // A parallel build may have installed this same pinned target first.
      if (!(await Bun.file(executable).exists()) || !(await Bun.file(checksum).exists())) {
        throw error;
      }
      if (
        digest(new Uint8Array(await Bun.file(executable).arrayBuffer())) !==
        (await Bun.file(checksum).text()).trim()
      ) {
        throw error;
      }
    }
    return executable;
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  console.log(await ensureTectonic());
}
