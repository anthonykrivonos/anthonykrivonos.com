/**
 * Minimal Chrome DevTools Protocol driver for browser-level checks of the room
 * effect. It drives whichever Chromium-based browser is already installed, in
 * headless mode with a throwaway profile: nothing is downloaded, no dependency
 * is added, and the user's own profile is never touched.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "node:zlib";

const CANDIDATES = [
  process.env.BROWSER_BIN,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/brave-browser",
];

export async function findBrowser(): Promise<string | undefined> {
  for (const path of CANDIDATES) {
    if (path && (await Bun.file(path).exists())) {
      return path;
    }
  }
  return undefined;
}

export const MOD = { alt: 1, ctrl: 2, meta: 4, shift: 8 } as const;

export interface LaunchOptions {
  width?: number;
  height?: number;
  dpr?: number;
  /** Force the HTML-in-Canvas feature on, for builds that keep it behind a flag. */
  forceFeature?: boolean;
  args?: string[];
}

export interface Image {
  width: number;
  height: number;
  data: Uint8Array;
}

/**
 * Something in the page, as the protocol describes it: its value, if it has a plain one or was asked
 * for by value, and what the browser would call it.
 */
export interface RemoteObject<Value = unknown> {
  value?: Value;
  description?: string;
}

/** What went wrong in the page, when something was thrown there. */
export interface ExceptionDetails {
  text: string;
  exception?: RemoteObject;
}

/** The events of the protocol that are listened for, and as much of what each carries as is read. */
export interface Events {
  "Log.entryAdded": { entry: { level: string; text: string } };
  "Page.loadEventFired": object;
  "Page.screencastFrame": { data: string; sessionId: number };
  // What is logged is not asked for by value: only what is plain has one.
  "Runtime.consoleAPICalled": {
    type: string;
    args: RemoteObject<string | number | boolean | null>[];
  };
  "Runtime.exceptionThrown": { exceptionDetails: ExceptionDetails };
}

type Listener = (params: unknown) => void;

/** A message from the browser: the answer to a call, by the call's number, or an event, by its name. */
interface Message {
  id?: number;
  result?: unknown;
  error?: { message: string; data?: string };
  method?: string;
  params?: unknown;
}

export class Browser {
  private id = 0;
  private readonly pending = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void }
  >();
  private readonly listeners = new Map<string, Set<Listener>>();
  private session = "";
  /**
   * Whether what is asked of the page with `eval` is taken by the browser as its visitor having
   * pressed something. It is unless this is set false, which is how a page nobody has touched yet
   * is looked at without touching it.
   */
  gesture = true;

  private constructor(
    private readonly ws: WebSocket,
    private readonly proc: ReturnType<typeof Bun.spawn>,
    private readonly profile: string,
    readonly binary: string,
  ) {
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as Message;
      if (message.id) {
        const entry = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) {
          entry?.reject(new Error(`${message.error.message} ${message.error.data ?? ""}`));
        } else {
          entry?.resolve(message.result);
        }
      } else if (message.method) {
        for (const listener of this.listeners.get(message.method) ?? []) {
          listener(message.params);
        }
      }
    });
  }

  static async launch(options: LaunchOptions = {}): Promise<Browser> {
    const binary = await findBrowser();
    if (!binary) {
      throw new Error("No Chromium-based browser found. Set BROWSER_BIN to one.");
    }
    const { width = 1440, height = 900, dpr = 2, forceFeature = true } = options;
    const profile = await mkdtemp(join(tmpdir(), "room-browser-"));
    const proc = Bun.spawn(
      [
        binary,
        "--headless=new",
        "--remote-debugging-port=0",
        `--user-data-dir=${profile}`,
        `--window-size=${width},${height}`,
        `--force-device-scale-factor=${dpr}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-sync",
        "--mute-audio",
        ...(forceFeature ? ["--enable-features=CanvasDrawElement"] : []),
        ...(options.args ?? []),
        "about:blank",
      ],
      { stdout: "ignore", stderr: "pipe" },
    );

    const endpoint = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Browser did not report a DevTools endpoint")),
        30_000,
      );
      void (async () => {
        let text = "";
        const decoder = new TextDecoder();
        const reader = (proc.stderr as ReadableStream<Uint8Array>).getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) {
            break;
          }
          text += decoder.decode(value, { stream: true });
          const match = /DevTools listening on (ws:\/\/\S+)/.exec(text);
          if (match) {
            clearTimeout(timer);
            reader.releaseLock();
            resolve(match[1]!);
            return;
          }
        }
        clearTimeout(timer);
        reject(
          new Error(`Browser exited before reporting a DevTools endpoint:\n${text.slice(-2000)}`),
        );
      })();
    });

    const ws = new WebSocket(endpoint);
    await new Promise<void>((resolve, reject) => {
      ws.addEventListener("open", () => resolve(), { once: true });
      ws.addEventListener("error", () => reject(new Error("Could not connect to the browser")), {
        once: true,
      });
    });
    const browser = new Browser(ws, proc, profile, binary);
    const { targetId } = await browser.root<{ targetId: string }>("Target.createTarget", {
      url: "about:blank",
    });
    const attached = await browser.root<{ sessionId: string }>("Target.attachToTarget", {
      targetId,
      flatten: true,
    });
    browser.session = attached.sessionId;
    await browser.send("Page.enable");
    await browser.send("Runtime.enable");
    return browser;
  }

  /**
   * Asks the browser to do something, and gives its answer. `T` is as much of the answer as the
   * asker means to read: the protocol is not described here beyond that.
   */
  private call<T>(method: string, params: object, sessionId?: string): Promise<T> {
    const id = ++this.id;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} got no reply from the browser`));
      }, 30_000);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value as T);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  private root<T = unknown>(method: string, params: object = {}): Promise<T> {
    return this.call<T>(method, params);
  }
  send<T = unknown>(method: string, params: object = {}): Promise<T> {
    return this.call<T>(method, params, this.session);
  }

  /** Listens for an event. What is returned stops the listening. */
  on<K extends keyof Events>(method: K, listener: (params: Events[K]) => void): () => void {
    const listeners = this.listeners.get(method) ?? new Set<Listener>();
    this.listeners.set(method, listeners);
    // Whatever the browser sends under this name is taken to be what the name says it is.
    const heard = listener as Listener;
    listeners.add(heard);
    return () => {
      listeners.delete(heard);
    };
  }
  once<K extends keyof Events>(method: K, timeout = 15_000): Promise<Events[K]> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        reject(new Error(`Timed out waiting for ${method}`));
      }, timeout);
      const off = this.on(method, (params) => {
        clearTimeout(timer);
        off();
        resolve(params);
      });
    });
  }

  /** Resizes the viewport, keeping the device pixel ratio the browser was launched with. */
  resize(width: number, height: number): Promise<unknown> {
    return this.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 0,
      mobile: false,
    });
  }

  async goto(url: string): Promise<void> {
    const loaded = this.once("Page.loadEventFired");
    await this.send("Page.navigate", { url });
    await loaded;
  }

  /** Evaluates an expression (awaiting promises) and returns its JSON value. */
  async eval<T = unknown>(expression: string): Promise<T> {
    const { result, exceptionDetails } = await this.send<{
      result: RemoteObject;
      exceptionDetails?: ExceptionDetails;
    }>("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: this.gesture,
    });
    if (exceptionDetails) {
      const said = exceptionDetails.exception?.description ?? exceptionDetails.text;
      throw new Error(`Page error: ${said}`);
    }
    return result.value as T;
  }

  /** Resolves after the page has produced `count` more frames. */
  frames(count = 2): Promise<unknown> {
    return this.eval(
      `new Promise(r => { let n = ${count}; const f = () => --n < 0 ? r(true) : requestAnimationFrame(f); requestAnimationFrame(f); })`,
    );
  }

  async png(): Promise<Buffer> {
    const { data } = await this.send<{ data: string }>("Page.captureScreenshot", { format: "png" });
    return Buffer.from(data, "base64");
  }
  async screenshot(): Promise<Image> {
    return decodePng(await this.png());
  }

  mouse(
    type: "mouseMoved" | "mousePressed" | "mouseReleased",
    x: number,
    y: number,
    extra: object = {},
  ): Promise<unknown> {
    return this.send("Input.dispatchMouseEvent", {
      type,
      x,
      y,
      button: type === "mouseMoved" ? "none" : "left",
      clickCount: type === "mouseMoved" ? 0 : 1,
      ...extra,
    });
  }
  async click(x: number, y: number): Promise<void> {
    await this.mouse("mouseMoved", x, y);
    await this.mouse("mousePressed", x, y);
    await this.mouse("mouseReleased", x, y);
  }
  wheel(x: number, y: number, deltaY: number, modifiers = 0, deltaX = 0): Promise<unknown> {
    return this.send("Input.dispatchMouseEvent", {
      type: "mouseWheel",
      x,
      y,
      deltaX,
      deltaY,
      modifiers,
    });
  }
  async key(key: string, code: string, keyCode: number, modifiers = 0): Promise<void> {
    // No native key code is sent. On a Mac those are different numbers from the Windows ones, and a
    // key the page leaves unhandled would be offered to the browser's own menus as some other key
    // altogether.
    const event = { key, code, windowsVirtualKeyCode: keyCode, modifiers };
    await this.send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...event });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
  }

  async close(): Promise<void> {
    try {
      await this.root("Browser.close");
    } catch {
      /* already gone */
    }
    this.ws.close();
    this.proc.kill();
    await this.proc.exited;
    await rm(this.profile, { recursive: true, force: true });
  }
}

/** Decodes the 8-bit, non-interlaced RGB/RGBA PNGs that Chromium screenshots produce. */
export function decodePng(png: Uint8Array): Image {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  let channels = 4;
  const chunks: Uint8Array[] = [];
  while (offset < png.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...png.subarray(offset + 4, offset + 8));
    const body = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      const depth = body[8];
      const color = body[9];
      const interlace = body[12];
      if (depth !== 8 || (color !== 2 && color !== 6) || interlace) {
        throw new Error("Unsupported PNG format");
      }
      channels = color === 6 ? 4 : 3;
    } else if (type === "IDAT") {
      chunks.push(body);
    }
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = width * channels;
  const out = new Uint8Array(width * height * 4);
  const line = new Uint8Array(stride);
  const previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const start = y * (stride + 1) + 1;
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? line[i - channels]! : 0;
      const up = previous[i]!;
      const upLeft = i >= channels ? previous[i - channels]! : 0;
      let predictor = 0;
      if (filter === 1) {
        predictor = left;
      } else if (filter === 2) {
        predictor = up;
      } else if (filter === 3) {
        predictor = (left + up) >> 1;
      } else if (filter === 4) {
        const p = left + up - upLeft;
        const a = Math.abs(p - left);
        const b = Math.abs(p - up);
        const c = Math.abs(p - upLeft);
        predictor = a <= b && a <= c ? left : b <= c ? up : upLeft;
      }
      line[i] = (raw[start + i]! + predictor) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const i = x * channels;
      out[o] = line[i]!;
      out[o + 1] = line[i + 1]!;
      out[o + 2] = line[i + 2]!;
      out[o + 3] = channels === 4 ? line[i + 3]! : 255;
    }
    previous.set(line);
  }
  return { width, height, data: out };
}

export interface Diff {
  pixels: number;
  differing: number;
  maxDelta: number;
  fraction: number;
}

/** Per-channel comparison. `tolerance` ignores differences up to that many levels. */
export function diffImages(a: Image, b: Image, tolerance = 0): Diff {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error(`Image sizes differ: ${a.width}x${a.height} vs ${b.width}x${b.height}`);
  }
  let differing = 0;
  let maxDelta = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const delta = Math.max(
      Math.abs(a.data[i]! - b.data[i]!),
      Math.abs(a.data[i + 1]! - b.data[i + 1]!),
      Math.abs(a.data[i + 2]! - b.data[i + 2]!),
    );
    if (delta > tolerance) {
      differing++;
    }
    if (delta > maxDelta) {
      maxDelta = delta;
    }
  }
  const pixels = a.width * a.height;
  return { pixels, differing, maxDelta, fraction: differing / pixels };
}
