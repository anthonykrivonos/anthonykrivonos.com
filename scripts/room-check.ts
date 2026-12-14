/**
 * Browser-level checks for the zoom-out room, run against the built site in a
 * real Chromium-based browser (Chrome, Edge or Brave 157+): `bun run room:check`.
 *
 * They drive the page with real input events and compare real screenshots, so
 * they cover what unit tests cannot: that the handover into the canvas cannot be
 * seen, whether it is zooming or scrolling that asks for it, that the page stays
 * interactive inside it, from the monitor and from across the room, that the
 * computer on the monitor works, that what there is in the room to press does
 * what it should, the game on the handheld among it and the visitors' book
 * that is written in and kept, that the room is walked through with fingers
 * where there is nothing else, and that leaving puts the document back
 * exactly as it was. Pass `--shots=<dir>` to keep screenshots.
 */
import { rmSync } from "node:fs";
import { cp, mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { answer, memory, unkept } from "../src/guestbook.ts";
import { ROOM_SPAN, poseAt, project, seen } from "../src/room/camera.ts";
import { over, reading } from "../src/room/flight.ts";
import { fitted } from "../src/room/handheld/terminal.ts";
import { solveLayout } from "../src/room/layout.ts";
import { HANDHELD, NOTEBOOK } from "../src/room/scene/plan.ts";
import { Browser, MOD, decodePng, diffImages, findBrowser, type Image } from "./browser.ts";

const shots = process.argv.find((arg) => arg.startsWith("--shots="))?.slice(8);
if (shots) {
  await mkdir(shots, { recursive: true });
}

/**
 * What is checked is the site as it had just been built when this began, and not as it may be built
 * again meanwhile: so a copy of it is taken, and it is the copy that is served. The site as it is
 * run at home (`bun run dev`) builds into the same place whenever a file of it changes, and takes
 * the old one away first.
 */
const served = await mkdtemp(join(tmpdir(), "room-check-"));
await cp("dist", served, { recursive: true });
process.on("exit", () => rmSync(served, { recursive: true, force: true }));

/**
 * The one thing the site asks of a server is the two numbers on the note in the room (see
 * src/tally.ts). Here they are made up: what was asked is counted, and whether there is anything to
 * answer with can be changed.
 */
const noted = { asked: 0, told: 0, answers: true };
/**
 * And the other: the visitors' book (see src/guestbook.ts), which here is kept where it can be
 * looked into, and is otherwise the keeper itself. Which pages were asked for is kept too.
 */
const bookcase = memory();
const paged: number[] = [];

const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/_vercel/insights/script.js") {
      // Leave calls in the real SDK's queue so the checks can inspect them locally.
      return new Response("", { headers: { "Content-Type": "text/javascript" } });
    }
    if (pathname === "/api/note") {
      if (request.method === "POST") {
        noted.told++;
        return Response.json({ visitors: 12849 });
      }
      noted.asked++;
      return noted.answers
        ? Response.json({ commits: 92, visitors: 12848 })
        : new Response(null, { status: 503 });
    }
    if (pathname === "/api/book") {
      if (request.method === "GET") {
        paged.push(Number(new URL(request.url).searchParams.get("page")));
      }
      return answer(request, bookcase, { BOOK_ADMIN_KEY: "the owner's" }, "203.0.113.5");
    }
    const clean = pathname.replace(/\/+$/, "") || "/";
    for (const candidate of [
      `${served}${pathname}`,
      `${served}${clean}/index.html`,
      `${served}${clean}.html`,
    ]) {
      const file = Bun.file(candidate);
      if ((await file.exists()) && (await file.stat()).isFile()) {
        return new Response(file, { headers: { "Cache-Control": "no-store" } });
      }
    }
    return new Response(Bun.file(`${served}/404.html`), {
      status: 404,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  },
});
const origin = `http://localhost:${server.port}`;

/** Long enough for the room to treat the next wheel event as a new gesture. */
const pause = (ms = 260) => new Promise((resolve) => setTimeout(resolve, ms));

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) {
    failures++;
  }
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${detail ? `  (${detail})` : ""}`);
}

interface State {
  /** The page has been moved into the canvas. */
  canvas: boolean;
  /**
   * The camera has pulled back past the monitor, and then so far that the page is too small to use.
   */
  room: boolean;
  distant: boolean;
  /** Where the page is drawn: x, y, width, height. */
  site: [number, number, number, number] | null;
}

/**
 * The room is a separate file. Blocking it leaves the page with no room to show, as on a machine
 * that cannot build one.
 */
const SCENE = "*/room/scene-*";

/** How far out the camera rests after one, two and three steps. */
const SCREEN = 1;
const MONITOR = 2;
const ROOM = 3;

class Page {
  errors: string[] = [];
  warnings: string[] = [];
  /**
   * What the browser itself has had to say about the page, as distinct from what the page has said.
   */
  notices: string[] = [];
  constructor(
    readonly browser: Browser,
    readonly dpr: number,
  ) {
    browser.on("Runtime.exceptionThrown", (p) =>
      this.errors.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text),
    );
    browser.on("Runtime.consoleAPICalled", (p) => {
      const said = p.args.map((a) => a.value ?? a.description).join(" ");
      if (p.type === "error") {
        this.errors.push(said);
      } else if (p.type === "warning") {
        this.warnings.push(said);
      }
    });
    browser.on("Log.entryAdded", (p) => this.notices.push(`${p.entry.level}: ${p.entry.text}`));
  }
  static async launch(dpr: number, width = 1440, height = 900, args: string[] = []) {
    const page = new Page(
      await Browser.launch({ dpr, width, height: height + 120, forceFeature: false, args }),
      dpr,
    );
    await page.browser.resize(width, height);
    await page.browser.send("Log.enable");
    // Whatever makes a sound on a page is kept where it can be asked what it is doing, and how long
    // it took to make.
    await page.browser.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `window.__audio = []; window.AudioContext = class extends AudioContext {
      constructor(...options) { const began = performance.now(); super(...options); this.took = performance.now() - began; window.__audio.push(this); } };
      // And whatever plays a recording through from its beginning, as a tape is played.
      window.__players = []; { const Made = window.Audio; window.Audio = function (...given) { const player = new Made(...given); window.__players.push(player); return player; }; window.Audio.prototype = Made.prototype; }`,
    });
    return page;
  }
  eval<T = unknown>(expression: string): Promise<T> {
    return this.browser.eval<T>(expression);
  }

  /**
   * Loads a page and waits for the room: until it is built ("room"), only until the stage it is
   * shown on has loaded ("stage"), or not at all ("nothing").
   */
  async open(path: string, expect: "room" | "stage" | "nothing" = "room") {
    await this.browser.goto(origin + path);
    if (expect === "nothing") {
      return;
    }
    await this
      .eval(`new Promise((resolve, reject) => { const started = performance.now(); const timer = setInterval(() => {
      if (performance.getEntriesByType("resource").some((entry) => entry.name.includes("/room/stage-"))) { clearInterval(timer); setTimeout(resolve, 120); }
      else if (performance.now() - started > 8000) { clearInterval(timer); reject(new Error("The room never loaded")); } }, 25); })`);
    if (expect === "stage") {
      return;
    }
    await this
      .eval(`new Promise((resolve, reject) => { const started = performance.now(); const timer = setInterval(() => {
      if (performance.getEntriesByName("room:ready").length) { clearInterval(timer); resolve(); }
      else if (performance.now() - started > 15000) { clearInterval(timer); reject(new Error("The 3D room was never built")); } }, 25); })`);
  }
  /** Stops the 3D room from being fetched, or allows it again. */
  async block(blocked: boolean) {
    await this.browser.send("Network.enable");
    await this.browser.send("Network.setBlockedURLs", { urls: blocked ? [SCENE] : [] });
  }
  state() {
    return this
      .eval<State>(`(() => { const canvas = document.querySelector("canvas.rm-canvas"); const site = document.querySelector(".rm-site"); const r = site && site.getBoundingClientRect();
      return { canvas: !!canvas, room: !!canvas && canvas.classList.contains("rm-room"), distant: !!canvas && canvas.classList.contains("rm-distant"),
        site: r && [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 100) / 100) }; })()`);
  }
  /** How many times the canvas repaints over `ms` milliseconds. */
  async paints(ms = 400) {
    await this
      .eval(`(() => { window.__paints = 0; window.__count ??= () => window.__paints++; const canvas = document.querySelector("canvas.rm-canvas");
      canvas.removeEventListener("paint", window.__count); canvas.addEventListener("paint", window.__count); })()`);
    await new Promise((resolve) => setTimeout(resolve, ms));
    return this.eval<number>(`window.__paints`);
  }
  /** Presses at one point and lets go at another. */
  async drag(from: [number, number], to: [number, number]) {
    await this.browser.mouse("mouseMoved", from[0], from[1]);
    await this.browser.mouse("mousePressed", from[0], from[1]);
    for (let i = 1; i <= 8; i++) {
      await this.browser.send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: from[0] + ((to[0] - from[0]) * i) / 8,
        y: from[1] + ((to[1] - from[1]) * i) / 8,
        button: "left",
        buttons: 1,
      });
    }
    await this.browser.mouse("mouseReleased", to[0], to[1]);
    await this.browser.frames(4);
  }
  /** Waits until the camera has stopped, for long enough that a gesture has been released. */
  async settle(): Promise<State> {
    let previous = "";
    let same = 0;
    for (let i = 0; i < 300; i++) {
      await this.browser.frames(3);
      const state = JSON.stringify(await this.state());
      same = state === previous ? same + 1 : 0;
      if (same >= 5) {
        return JSON.parse(state) as State;
      }
      previous = state;
    }
    throw new Error("The camera never came to rest");
  }
  async shot(name?: string): Promise<Image> {
    const png = await this.browser.png();
    if (shots && name) {
      await Bun.write(`${shots}/${name}.png`, png);
    }
    return decodePng(png);
  }
  zoomOut() {
    return this.browser.key("-", "Minus", 189, MOD.meta);
  }
  zoomIn() {
    return this.browser.key("=", "Equal", 187, MOD.meta);
  }
  zoomReset() {
    return this.browser.key("0", "Digit0", 48, MOD.meta);
  }
  escape() {
    return this.browser.key("Escape", "Escape", 27);
  }
  enter() {
    return this.browser.key("Enter", "Enter", 13);
  }
  /** A key with a letter or a figure on it. */
  letter(key: string) {
    return this.browser.key(
      key,
      /\d/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`,
      key.toUpperCase().charCodeAt(0),
    );
  }
  /** Zooms out by a number of stops, letting the camera come to rest at each. */
  async out(stops: number): Promise<State> {
    let state = await this.state();
    for (let i = 0; i < stops; i++) {
      await this.zoomOut();
      state = await this.settle();
    }
    return state;
  }

  /**
   * The middle of an element, as drawn: the `nth` match of a selector, or the one whose text is
   * `text`.
   */
  centre(selector: string, pick: number | string = 0) {
    const find =
      typeof pick === "number"
        ? `document.querySelectorAll(${JSON.stringify(selector)})[${pick}]`
        : `[...document.querySelectorAll(${JSON.stringify(selector)})].find((node) => node.textContent.trim() === ${JSON.stringify(pick)})`;
    return this.eval<
      [number, number]
    >(`(() => { const node = ${find}; if (!node) throw new Error("Nothing matches " + ${JSON.stringify(`${selector} ${pick}`)});
      const r = node.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  }
  async press(selector: string, pick: number | string = 0) {
    const at = await this.centre(selector, pick);
    await this.browser.click(at[0], at[1]);
    await this.browser.frames(4);
  }
  async hover(selector: string, pick: number | string = 0) {
    const at = await this.centre(selector, pick);
    await this.browser.mouse("mouseMoved", at[0], at[1]);
    await this.browser.frames(3);
  }
  /** A double click, as two presses in quick succession. */
  async open2(selector: string, pick: number | string = 0) {
    const [x, y] = await this.centre(selector, pick);
    await this.browser.mouse("mouseMoved", x, y);
    for (const clickCount of [1, 2]) {
      await this.browser.send("Input.dispatchMouseEvent", {
        type: "mousePressed",
        x,
        y,
        button: "left",
        buttons: 1,
        clickCount,
      });
      await this.browser.send("Input.dispatchMouseEvent", {
        type: "mouseReleased",
        x,
        y,
        button: "left",
        buttons: 0,
        clickCount,
      });
    }
    await this.browser.frames(6);
  }
  async type(text: string) {
    await this.browser.send("Input.insertText", { text });
    await this.browser.frames(2);
  }
  /** The text of every element matching a selector. */
  texts(selector: string) {
    return this.eval<string[]>(
      `[...document.querySelectorAll(${JSON.stringify(selector)})].map((node) => node.textContent.trim())`,
    );
  }
  /** Waits for a page to arrive in the monitor's browser. */
  async arrive(path: string) {
    await this
      .eval(`new Promise((resolve, reject) => { const started = performance.now(); const timer = setInterval(() => {
      const busy = document.querySelector(".rm-throbber")?.classList.contains("rm-busy");
      if (location.pathname === ${JSON.stringify(path)} && !busy) { clearInterval(timer); resolve(); }
      else if (performance.now() - started > 6000) { clearInterval(timer); reject(new Error("Never arrived at ${path}; still at " + location.pathname)); } }, 25); })`);
    await this.browser.frames(4);
  }
  close() {
    return this.browser.close();
  }
}

/**
 * Whether the pointer, where it is, is on something in the room that can be pressed: the room says
 * so, to show the pointer that says so.
 */
const offered = (page: Page) =>
  page.eval<boolean>(`!!document.querySelector(".rm-canvas")?.classList.contains("rm-pressable")`);
/** What the room's stage is marked with: where the camera is, and what it is doing there. */
const marked = (page: Page) =>
  page.eval<string[]>(`[...(document.querySelector(".rm-canvas")?.classList ?? [])]`);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Finds something in the room that can be pressed, near where it is expected to be: with the
 * pointer, which shows where it can be. The room turns a little after the pointer, so what is found
 * is where the thing is with the pointer on it. Null if there is nothing to press within `reach`
 * pixels.
 */
async function seek(
  page: Page,
  [x, y]: [number, number],
  reach = 40,
): Promise<[number, number] | null> {
  for (let ring = 0; ring <= reach; ring += 10) {
    for (const [dx, dy] of ring
      ? [
          [ring, 0],
          [-ring, 0],
          [0, ring],
          [0, -ring],
          [ring, ring],
          [-ring, -ring],
          [ring, -ring],
          [-ring, ring],
        ]
      : [[0, 0]]) {
      await page.browser.mouse("mouseMoved", x + dx!, y + dy!);
      await page.browser.frames(3);
      if (await offered(page)) {
        return [x + dx!, y + dy!];
      }
    }
  }
  return null;
}

/** The part of a picture inside a rectangle given in CSS pixels. */
function part(image: Image, dpr: number, [x, y, w, h]: [number, number, number, number]): Image {
  const x0 = Math.round(x * dpr);
  const y0 = Math.round(y * dpr);
  const width = Math.round(w * dpr);
  const height = Math.round(h * dpr);
  const data = new Uint8Array(width * height * 4);
  for (let row = 0; row < height; row++) {
    data.set(
      image.data.subarray(
        ((y0 + row) * image.width + x0) * 4,
        ((y0 + row) * image.width + x0 + width) * 4,
      ),
      row * width * 4,
    );
  }
  return { width, height, data };
}

/**
 * One finger's worth of scrolling, as the browser makes it for itself: a run of wheel events that
 * belong together. Down, or up if negative.
 */
function swipe(page: Page, distance: number, at: [number, number] = [700, 450], speed = 900) {
  return page.browser.send("Input.synthesizeScrollGesture", {
    x: at[0],
    y: at[1],
    yDistance: -distance,
    speed,
    gestureSourceType: "mouse",
  });
}

/**
 * A scroll thrown and let go, as a trackpad reports one: the fingers get up to `speed` pixels a
 * second and lift after 140 ms, and the trackpad goes on scrolling by itself for a second or more,
 * slower all the time. Each event is sent when it is due, whether or not the browser has answered
 * the one before.
 */
async function fling(page: Page, speed: number, at: [number, number] = [700, 450]) {
  const step = 1000 / 60;
  const started = Date.now();
  const sent: Promise<unknown>[] = [];
  const send = async (after: number, px: number) => {
    const left = started + after - Date.now();
    if (left > 0) {
      await new Promise((resolve) => setTimeout(resolve, left));
    }
    sent.push(page.browser.wheel(at[0], at[1], px));
  };
  let t = 0;
  for (; t < 140; t += step) {
    await send(t, (speed * Math.min(1, (t + step) / 60) * step) / 1000);
  }
  for (let k = 0; ; k++, t += step) {
    const px = (speed * Math.exp(-(k * step) / 300) * step) / 1000;
    if (px < 0.5) {
      break;
    }
    await send(t, Math.round(px * 10) / 10);
  }
  await Promise.all(sent);
}

/** The frame of those recorded that differs most from the first. */
function worstOf(frames: Image[]) {
  return frames
    .slice(1)
    .map((frame) => diffImages(frames[0]!, frame, 8))
    .reduce((a, b) => (b.fraction > a.fraction ? b : a), {
      fraction: 0,
      maxDelta: 0,
      differing: 0,
      pixels: 0,
    });
}

/** Collects every frame the browser presents while `during` runs. */
async function record(page: Page, during: () => Promise<void>): Promise<Image[]> {
  const frames: Image[] = [];
  const off = page.browser.on("Page.screencastFrame", (params) => {
    frames.push(decodePng(Buffer.from(params.data, "base64")));
    void page.browser.send("Page.screencastFrameAck", { sessionId: params.sessionId });
  });
  await page.browser.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
  await page.browser.frames(4);
  await during();
  await page.browser.frames(4);
  await page.browser.send("Page.stopScreencast");
  off();
  return frames;
}

/**
 * How light a picture is: on average, and what share of it is nearly black and what share bright.
 * Each from 0 to 1.
 */
function exposure(image: Image) {
  let sum = 0;
  let dark = 0;
  let bright = 0;
  const pixels = image.width * image.height;
  for (let i = 0; i < image.data.length; i += 4) {
    const light =
      (0.2126 * image.data[i]! + 0.7152 * image.data[i + 1]! + 0.0722 * image.data[i + 2]!) / 255;
    sum += light;
    if (light < 0.02) {
      dark++;
    }
    if (light > 0.5) {
      bright++;
    }
  }
  return { mean: sum / pixels, dark: dark / pixels, bright: bright / pixels };
}

/**
 * A page compared with itself has to be still: no scrollbar fading out, nothing under the pointer.
 */
async function still(page: Page) {
  await page.browser.mouse("mouseMoved", 3, 3);
  await new Promise((resolve) => setTimeout(resolve, 2000));
}

const watchdog = setTimeout(() => {
  console.error("\nTimed out");
  process.exit(3);
}, 900_000);
const binary = await findBrowser();
if (!binary) {
  console.error("No Chromium-based browser found. Set BROWSER_BIN to one.");
  process.exit(2);
}
console.log(`Checking the room in ${binary}`);

try {
  // ---------------------------------------------------------------- 2x display
  const page = await Page.launch(2);
  try {
    await page.open("/");
    const support = await page.eval(
      `(() => { const c = document.createElement("canvas"); c.setAttribute("content", "drawable"); return c.content === "drawable"; })()`,
    );
    if (!support) {
      console.error(
        "This browser does not have HTML-in-Canvas enabled, so the room cannot be checked.",
      );
      process.exit(2);
    }
    console.log(await page.eval(`navigator.userAgent.match(/Chrome\\/[\\d.]+/)[0]`));

    console.log("\nAt rest");
    check(
      "one page view and no scene request or open from preloading",
      await page.eval(`
      window.vaq?.filter(([type]) => type === 'pageview').length === 1 &&
      !window.vaq.some(([type, event]) => type === 'event' && event.name.startsWith('scene_'))`),
    );
    check(
      "pages carry exactly one gate script and no canvas",
      await page.eval(
        `document.querySelectorAll("script[data-room]").length === 1 && !document.querySelector("canvas")`,
      ),
    );
    // The speakers are off until someone switches them on, so the room is still, which most of what
    // follows wants.
    await page.eval(`localStorage.removeItem("room.speakers")`);
    check(
      "nor is the page changed for the room: nothing is marked, and a page that fits has nothing to scroll",
      await page.eval(
        `document.documentElement.className === "" && document.body.className === "" && document.documentElement.scrollHeight <= innerHeight`,
      ),
    );
    // All that a page says of the room is at its foot: a button, which every page comes with
    // hidden, and which the room shows once it is there to be asked for. It stands last in the row
    // of links there, with a bar between each two.
    const atFoot = await page.eval<{
      items: string[];
      bars: string[];
      shown: boolean;
      served: boolean;
    }>(`(async () => { const items = [...document.querySelectorAll("footer > *")].filter(item => item.getClientRects().length);
      return { items: items.map((item) => item.textContent), bars: items.map((item) => getComputedStyle(item, "::before").content), shown: !document.querySelector("footer > button[data-room-out]").hidden,
        served: /<button[^>]*data-room-out[^>]*\\shidden[^>]*>/.test(await (await fetch(location.href)).text()) }; })()`);
    check(
      "the foot of the page offers the room, in a button that the page came with hidden and the room has shown",
      atFoot.shown && atFoot.served && atFoot.items.at(-1) === "Scroll Down ↓",
      JSON.stringify(atFoot.items),
    );
    check(
      "and what is there stands in a row, with a bar before each of them but the first",
      atFoot.items.length > 2 &&
        atFoot.bars.join() === ["none", ...atFoot.items.slice(1).map(() => '"|"')].join(),
      atFoot.bars.join(" "),
    );
    await page.eval(
      `window.__wheel = []; addEventListener("wheel", (e) => __wheel.push(e.defaultPrevented))`,
    );
    await page.browser.wheel(700, 400, -40, MOD.ctrl);
    await page.browser.wheel(700, 400, -40);
    await page.browser.frames(4);
    check(
      "zooming in and scrolling up are left to the browser",
      (await page.eval<boolean[]>(`__wheel`)).every((prevented) => !prevented) &&
        !(await page.state()).canvas,
    );

    console.log("\nHandover");
    // A page scrolled past its top gives a little, as that wheel has just made this one do, and
    // takes a moment to come back.
    await still(page);
    const home = await page.shot("home");
    const html = await page.eval<string>(`document.body.innerHTML`);
    await pause();
    const frames = await record(page, async () => {
      await page.browser.wheel(700, 400, 0.002, MOD.ctrl); // enters the canvas without visibly moving
      await page.browser.frames(2);
      check(
        "an imperceptible zoom-out moves the page into the canvas",
        (await page.state()).canvas,
      );
      await page.settle();
    });
    const worst = worstOf(frames);
    check(
      "no frame of entering or leaving differs from the page",
      frames.length > 4 && worst.fraction < 2e-5,
      `${frames.length} frames, worst ${worst.differing} px`,
    );
    check(
      "the page is ordinary DOM again afterwards",
      !(await page.state()).canvas && (await page.eval<string>(`document.body.innerHTML`)) === html,
    );
    check("and pixel-identical", diffImages(home, await page.shot()).differing === 0);

    // The same by scrolling. It is checked here, before any link has been followed: the canvas
    // draws a link that has been visited as one that has not, which is the browser keeping what it
    // knows to itself.
    await pause();
    const scrolledIn = await record(page, async () => {
      await page.browser.wheel(700, 450, 0.02); // into the canvas, again without visibly moving
      await page.browser.frames(2);
      check(
        "with nothing below to scroll to, scrolling down moves the page into the canvas too",
        (await page.state()).canvas,
      );
      await page.settle();
    });
    const byScroll = worstOf(scrolledIn);
    check(
      "and no frame of entering or leaving that way differs from the page",
      scrolledIn.length > 4 && byScroll.fraction < 2e-5,
      `${scrolledIn.length} frames, worst ${byScroll.differing} px`,
    );
    check(
      "which is left as it was",
      !(await page.state()).canvas &&
        (await page.eval<string>(`document.body.innerHTML`)) === html &&
        diffImages(home, await page.shot()).differing === 0,
    );

    console.log("\nOn the screen");
    let state = await page.out(SCREEN);
    const screen = state.site!;
    check(
      "one keyboard scene open at the desktop",
      await page.eval(`
      window.vaq.filter(([type, event]) => type === 'event' && event.name === 'scene_opened' && event.data.method === 'keyboard').length === 1`),
    );
    await page.shot("screen");
    const desk = await page.eval<number[]>(
      `(() => { const r = document.querySelector(".rm-desk").getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()`,
    );
    check(
      "one step out, the screen fills the window from top to bottom",
      state.canvas &&
        !state.room &&
        Math.abs(desk[1]!) < 0.6 &&
        Math.abs(desk[3]! - 900) < 0.6 &&
        desk[0]! > 0,
      desk.map((v) => v.toFixed(1)).join(" "),
    );
    check(
      "the retro browser shows the real title, address and time",
      await page.eval(`document.querySelector(".rm-title-text").textContent === document.title + " - Internet Voyager"
      && document.querySelector(".rm-address-url").value === location.href && /\\d:\\d\\d/.test(document.querySelector(".rm-clock").textContent)`),
    );
    check(
      "the document itself cannot scroll behind the canvas",
      await page.eval(`document.documentElement.scrollHeight <= innerHeight`),
    );
    check(
      "the page keeps the width it had, with the window's own scrollbar beside it",
      await page.eval(
        `(() => { const site = document.querySelector(".rm-site"); return site.clientWidth === 1440 && site.offsetWidth > 1440; })()`,
      ),
    );
    check("nothing is repainted while the camera rests there", (await page.paints()) <= 1);

    const link = await page.centre("ul.posts a");
    await page.browser.mouse("mouseMoved", link[0], link[1]);
    await page.browser.frames(2);
    check(
      "links on the screen are hit-tested as real links",
      await page.eval(
        `document.querySelector("ul.posts a").matches(":hover") && document.elementFromPoint(${link[0]}, ${link[1]}) === document.querySelector("ul.posts a")`,
      ),
    );
    check(
      "and the status bar says where they lead",
      (await page.texts(".rm-status-text"))[0]!.startsWith("Shortcut to http"),
    );
    await page.press("summary h3");
    check(
      "clicking a project group opens it",
      await page.eval(`document.querySelector("details").open`),
    );
    const site = await page.centre(".rm-site");
    await page.browser.wheel(site[0], site[1], 160);
    await new Promise((resolve) => setTimeout(resolve, 400));
    check(
      "the wheel scrolls the page inside the window",
      await page.eval(`document.querySelector(".rm-site").scrollTop > 100 && scrollY === 0`),
    );
    await page.eval(`document.querySelector(".rm-site").scrollTop = 0`);

    console.log("\nThe computer");
    check(
      "its software arrives once someone has zoomed out",
      await page.eval(
        `document.querySelector(".rm-desk").classList.contains("rm-live") && !document.querySelector(".rm-address-url").readOnly`,
      ),
    );
    await page.press(".rm-start");
    check(
      "Start opens the Start menu",
      (await page.texts(".rm-start-menu > .rm-popup-items > .rm-mi")).join() ===
        "Programs,Documents,Settings,Help,Run...,Shut Down...",
    );
    await page.escape();
    await page.browser.frames(3);
    check(
      "Escape closes the menu and stays on the screen",
      (await page.texts(".rm-popup")).length === 0 && (await page.state()).canvas,
    );
    await page.press(".rm-start");
    await page.hover(".rm-popup .rm-mi", "Programs");
    await page.hover(".rm-popup .rm-mi", "Games");
    await page.shot("start-menu");
    await page.press(".rm-popup .rm-mi", "Mines");
    check(
      "a program started from the menu opens in a window of its own, with a button on the taskbar",
      (await page.texts(".rm-win .rm-title-text")).join() === "Mines" &&
        (await page.texts(".rm-task")).length === 2 &&
        (await page.texts(".rm-task-active")).join() === "Mines",
    );
    await page.press(".rm-cell", 40);
    const opened = await page.eval<number>(`document.querySelectorAll(".rm-cell.rm-open").length`);
    check(
      "Mines can be played: a square opens, and the clock starts",
      opened > 0,
      `${opened} open`,
    );
    const before = await page.eval<number[]>(
      `(() => { const r = document.querySelector(".rm-win").getBoundingClientRect(); return [r.x, r.y]; })()`,
    );
    const grip = await page.centre(".rm-win .rm-title-text");
    await page.drag(grip, [grip[0] + 150, grip[1] + 90]);
    const after = await page.eval<number[]>(
      `(() => { const r = document.querySelector(".rm-win").getBoundingClientRect(); return [r.x, r.y]; })()`,
    );
    check(
      "a window follows the pointer when dragged by its title",
      Math.abs(after[0]! - before[0]! - 150) < 2 && Math.abs(after[1]! - before[1]! - 90) < 2,
      `${(after[0]! - before[0]!).toFixed(1)}, ${(after[1]! - before[1]!).toFixed(1)}`,
    );
    await page.press(".rm-task", "Mines");
    const hidden = await page.eval<boolean>(`document.querySelector(".rm-win").hidden`);
    await page.press(".rm-task", "Mines");
    check(
      "its taskbar button minimises it and brings it back",
      hidden && !(await page.eval<boolean>(`document.querySelector(".rm-win").hidden`)),
    );
    await page.press(`.rm-win [data-win="close"]`);
    check(
      "and its close button closes it",
      (await page.texts(".rm-win")).length === 0 && (await page.texts(".rm-task")).length === 1,
    );

    await page.open2(`[data-open="documents"]`);
    const documents = await page.texts(".rm-win .rm-file span");
    check(
      "My Documents holds the site's writing, its links and the CV",
      ["Writing", "Projects", "In the News", "Links", "CV.htm", "CV.txt", "Me.bmp"].every((name) =>
        documents.includes(name),
      ),
      documents.join(", "),
    );
    await page.open2(".rm-win .rm-file span", "Writing");
    const posts = await page.texts(".rm-win .rm-file span");
    check(
      "and each post is a file in Writing",
      posts.length >= 2 && posts.includes("Founderata.htm"),
      posts.join(", "),
    );
    await page.shot("explorer");
    await page.eval(`window.__document = true`);
    await page.open2(".rm-win .rm-file span", "Founderata.htm");
    await page.arrive("/blog/founderata");
    check(
      "one page view for a completed in-room navigation",
      await page.eval(`
      window.vaq.filter(([type, view]) => type === 'pageview' && view.path === '/blog/founderata').length === 1`),
    );
    state = await page.state();
    check(
      "opening one shows it in the browser, without leaving the computer",
      state.canvas &&
        (await page.eval(`window.__document === true && document.querySelector(".rm-site h1").textContent === "Founderata" && document.title.startsWith("Founderata")
        && document.querySelector(".rm-address-url").value === location.href && document.querySelector(".rm-task-active").textContent.includes("Internet Voyager")`)),
    );
    await page.press(`[data-tool="back"]`);
    await page.arrive("/");
    check(
      "Back goes back",
      await page.eval(`document.querySelector(".rm-site h1").textContent === document.querySelector(".rm-title-text").textContent.split(" - ")[0]
      && document.querySelector('[data-tool="back"]').classList.contains("rm-tool-dim") && !document.querySelector('[data-tool="forward"]').classList.contains("rm-tool-dim")`),
    );
    await page.press(".rm-address-url");
    await page.type("blog");
    await page.enter();
    await page.arrive("/blog");
    check(
      "an address typed into the address bar opens there too",
      await page.eval(
        `document.title.startsWith("Blog") && document.querySelector(".rm-site ul.posts a") && document.body.className === ""`,
      ),
    );
    await page.press(`.rm-site nav a[href="/cv"]`);
    await page.arrive("/cv");
    check(
      "and so does a link on the page, taking the page's own styling with it",
      await page.eval(
        `document.body.className === "cv-route" && document.querySelector(".rm-site-body").classList.contains("cv-route")`,
      ),
    );
    await page.press(`[data-tool="history"]`);
    const visited = await page.texts(".rm-popup .rm-mi");
    // Going back and then somewhere new drops what was ahead, as in any browser.
    check(
      "History lists where the browser has been",
      visited.length === 3 && visited[0]!.startsWith("CV") && visited[1]!.startsWith("Blog"),
      visited.join(" | "),
    );
    await page.escape();
    await page.press(`[data-tool="home"]`);
    await page.arrive("/");

    await page.open2(`[data-open="prompt"]`);
    await page.type("ver");
    await page.enter();
    await page.type("dir");
    await page.enter();
    await page.browser.frames(4);
    const console_ = (await page.texts(".rm-console"))[0]!;
    check(
      "the command prompt answers commands",
      console_.includes("Panes 97 [Version") &&
        console_.includes("Directory of C:\\") &&
        /README\s+TXT/.test(console_),
    );
    await page.shot("prompt");
    await page.type("exit");
    await page.enter();
    await page.browser.frames(4);
    await page.open2(`[data-open="readme"]`);
    check(
      "Notepad opens a text file",
      (await page.texts(".rm-win .rm-title-text")).includes("README.TXT - Notepad") &&
        (await page.eval<string>(`document.querySelector(".rm-text").value`)).includes("READ ME"),
    );
    await page.press(`.rm-win [data-win="close"]`);
    await page.press(`.rm-win [data-win="close"]`);

    const windowAt = () =>
      page.eval<number[]>(
        `(() => { const w = document.querySelector(".rm-window"); return [w.offsetLeft, w.offsetTop]; })()`,
      );
    const from = await windowAt();
    const bar = await page.centre(".rm-window > .rm-title .rm-title-text");
    await page.drag(bar, [bar[0] - 40, bar[1] + 25]);
    const to = await windowAt();
    check(
      "the browser's own window can be dragged, and stays on whole pixels",
      to[0]! < from[0]! &&
        to[1]! > from[1]! &&
        to.every((value) => Number.isInteger(Math.round(value * 2 * 1e6) / 1e6)),
      `${from.join()} -> ${to.join()}`,
    );
    await page.press(`.rm-window [data-win="min"]`);
    check(
      "it can be minimised",
      await page.eval(`document.querySelector(".rm-window").classList.contains("rm-away")`),
    );
    await page.zoomIn();
    state = await page.settle();
    await still(page);
    const wandered = await page.shot("wandered");
    check(
      "and zooming in brings the page back all the same",
      !state.canvas &&
        (await page.eval<number>(`document.querySelectorAll("body > main").length`)) === 1,
    );
    // The page it brings back is the one a visitor would get by loading that address.
    const swapped = await page.eval<string>(
      `document.title + document.querySelector("link[rel=canonical]").href + document.body.innerHTML`,
    );
    await page.open("/");
    await still(page);
    check(
      "the page left behind after browsing is the page that address serves, pixel for pixel",
      swapped ===
        (await page.eval<string>(
          `document.title + document.querySelector("link[rel=canonical]").href + document.body.innerHTML`,
        )) && diffImages(wandered, await page.shot()).differing === 0,
    );

    await page.out(SCREEN);
    await page.press(`.rm-site footer a[href="/cv"]`);
    await page.arrive("/cv");
    await page.zoomReset();
    await page.settle();
    await page.eval(`history.back()`);
    await page.eval(`new Promise((resolve) => setTimeout(resolve, 500))`);
    check(
      "out of the room, the browser's Back still finds the page that was swapped out",
      await page.eval(
        `location.pathname === "/" && !document.querySelector("canvas") && document.body.className === "" && document.querySelectorAll("body > main").length === 1 && document.querySelector("h1").textContent === document.title`,
      ),
    );

    await page.out(MONITOR);
    await page.press(".rm-start");
    await page.press(".rm-popup .rm-mi", "Shut Down...");
    await page.shot("shut-down");
    await page.press(".rm-win .rm-default");
    await new Promise((resolve) => setTimeout(resolve, 2200));
    check(
      "Shut Down turns the computer off",
      (await page.texts(".rm-power.rm-on"))[0]?.includes("safe to turn off") === true,
    );
    await page.out(1);
    await new Promise((resolve) => setTimeout(resolve, 400));
    await page.shot("room-dark");
    await page.zoomReset();
    state = await page.settle();
    check(
      "and zooming in turns it on again and returns to the page",
      !state.canvas &&
        (await page.eval<number>(`document.querySelectorAll("body > main").length`)) === 1,
    );
    await page.out(SCREEN);
    check("with its screen back on", (await page.texts(".rm-power.rm-on")).length === 0);
    await page.zoomReset();
    await page.settle();

    console.log("\nAt the monitor");
    state = await page.out(MONITOR);
    const monitor = state.site!;
    await page.shot("monitor");
    check(
      "a second step pulls back to the whole monitor, facing it squarely",
      state.canvas && !state.room && monitor[2] < screen[2] * 0.75,
      JSON.stringify(monitor),
    );
    check("nothing is repainted while the camera rests there", (await page.paints()) <= 1);
    await page.press("summary h3");
    check(
      "the page is still live there",
      await page.eval(`document.querySelector("details").open`),
    );

    console.log("\nWhat is heard");
    // None of it can be heard from here, but what makes it can be asked what it is doing, and the
    // speakers are seen to move.
    const sounding = () => page.eval<string>(`window.__audio.map((audio) => audio.state).join()`);
    const kept = () => page.eval<string | null>(`localStorage.getItem("room.speakers")`);
    // What is heard is two recordings, kept under these names (see src/build.tsx), and each is sent
    // for when it is first played.
    const recording = (name: string) =>
      page.eval<boolean>(
        `performance.getEntriesByType("resource").some((entry) => new URL(entry.name).pathname.startsWith("/audio/${name}."))`,
      );
    check(
      "the room is heard once it is in view: the rain, whatever the speakers are doing, and no music while they are off",
      (await sounding()) === "running" && (await recording("rain")) && !(await recording("music")),
    );
    // The speakers stand at either side of the monitor. Nobody has switched them on, so the room
    // has been still.
    const speaker: [number, number] = [1340, 800];
    const hand = () =>
      page.eval<boolean>(
        `document.querySelector("canvas.rm-canvas").classList.contains("rm-pressable")`,
      );
    await page.browser.mouse("mouseMoved", 700, 20);
    await page.browser.frames(3);
    const away = await hand();
    await page.browser.mouse("mouseMoved", speaker[0], speaker[1]);
    await page.browser.frames(3);
    check(
      "a speaker shows that it can be pressed, and nothing else in the room does",
      !away && (await hand()),
    );
    await page.browser.click(speaker[0], speaker[1]);
    await new Promise((resolve) => setTimeout(resolve, 900));
    await page.shot("speakers");
    check(
      "pressing it switches the music on: the music is sent for, and the room moves to it",
      (await page.paints()) > 10 && (await recording("music")),
    );
    state = await page.state();
    check(
      "without turning the room, or leaving the monitor",
      JSON.stringify(state.site) === JSON.stringify(monitor) && !state.room,
    );
    check("and that is remembered", (await kept()) === "on");
    await page.browser.click(speaker[0], speaker[1]);
    await new Promise((resolve) => setTimeout(resolve, 1600));
    check(
      "pressing it again switches it off, and the room is still once it has died away, though the rain goes on",
      (await page.paints()) <= 1 && (await kept()) === "off" && (await sounding()) === "running",
    );
    await page.escape();
    await page.settle();
    await new Promise((resolve) => setTimeout(resolve, 700));
    check("back on the page nothing is heard", (await sounding()) === "suspended");
    // Someone who has never touched them finds them off.
    await page.eval(`localStorage.removeItem("room.speakers")`);
    await page.open("/");
    await page.out(MONITOR);
    await new Promise((resolve) => setTimeout(resolve, 900));
    check(
      "the speakers are off for anyone who has not switched them on: there is the rain, and no music is sent for",
      (await sounding()) === "running" &&
        (await page.paints()) <= 1 &&
        (await kept()) === null &&
        (await recording("rain")) &&
        !(await recording("music")),
    );
    await page.browser.click(speaker[0], speaker[1]);
    await page.open("/");
    await page.out(MONITOR);
    await new Promise((resolve) => setTimeout(resolve, 900));
    check(
      "and on at the next visit for anyone who has: the music plays, low, as soon as the room is in view",
      (await kept()) === "on" &&
        (await sounding()) === "running" &&
        (await page.paints()) > 10 &&
        (await recording("music")),
    );
    await page.browser.click(speaker[0], speaker[1]);
    await page.open("/");
    await page.out(MONITOR);
    await new Promise((resolve) => setTimeout(resolve, 900));
    check(
      "and off again at the one after, once they have been switched off",
      (await kept()) === "off" && (await page.paints()) <= 1,
    );
    await page.browser.mouse("mouseMoved", 700, 20);
    // The page has been opened afresh, so its project group is opened again: what follows looks for
    // it as it was left.
    await page.press("summary h3");

    console.log("\nIn the room");
    state = await page.out(1);
    const room = state.site!;
    const shown = exposure(await page.shot("room"));
    check(
      "a third step pulls back into the room",
      state.room && state.distant && room[2] < monitor[2] * 0.3,
      JSON.stringify(room),
    );
    // A shader that failed, or a light that went missing, would leave it black; a wrong exposure
    // would wash it out.
    check(
      "which is lit as a room is in the evening: mostly dim, nowhere lost, with its lamps bright",
      shown.mean > 0.05 &&
        shown.mean < 0.35 &&
        shown.dark < 0.35 &&
        shown.bright > 0.004 &&
        shown.bright < 0.2,
      `mean ${shown.mean.toFixed(3)}, ${(shown.dark * 100).toFixed(1)}% black, ${(shown.bright * 100).toFixed(1)}% bright`,
    );
    // The room asks for its pictures itself, which tells them from the ones the page shows.
    const hung = await page.eval<
      string[]
    >(`performance.getEntriesByType("resource").filter((entry) => entry.initiatorType === "fetch")
      .map((entry) => new URL(entry.name).pathname).filter((path) => path.startsWith("/img/"))`);
    check(
      "its two posters, the blanket's print and its two photographs are fetched with it",
      new Set(hung).size === 5,
      hung.join(", "),
    );
    check("the room keeps moving: rain, lava, a flickering tube", (await page.paints()) > 10);
    await page.eval(
      `window.__keys = []; addEventListener("keydown", (e) => __keys.push(e.defaultPrevented))`,
    );
    state = await page.out(1);
    check(
      "a further zoom-out is swallowed at the last stop",
      JSON.stringify(state.site) === JSON.stringify(room) &&
        (await page.eval<boolean[]>(`__keys`)).every(Boolean),
    );

    // The ball on the floor, by the bookshelf. It is found with the pointer, which shows where it
    // can be pressed.
    let ball: [number, number] | null = null;
    for (let y = 800; y <= 880 && !ball; y += 10) {
      for (let x = 940; x <= 1060 && !ball; x += 10) {
        await page.browser.mouse("mouseMoved", x, y);
        await page.browser.frames(2);
        if (await hand()) {
          ball = [x + 15, y + 15];
        }
      }
    }
    check(
      "the ball on the floor shows that it can be pressed",
      ball !== null,
      JSON.stringify(ball),
    );
    if (ball) {
      await page.browser.mouse("mouseMoved", ball[0], ball[1]);
      await page.settle();
      // What is seen of it and of the air over it: the room is never quite still, so what changes
      // of itself is measured first.
      const around = async () => {
        const all = await page.shot();
        const scale = page.dpr;
        const x0 = Math.round((ball[0] - 70) * scale);
        const y0 = Math.round((ball[1] - 260) * scale);
        const w = Math.round(140 * scale);
        const h = Math.round(330 * scale);
        const data = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) {
          data.set(
            all.data.subarray(((y0 + y) * all.width + x0) * 4, ((y0 + y) * all.width + x0 + w) * 4),
            y * w * 4,
          );
        }
        return { width: w, height: h, data };
      };
      const lying = await around();
      const atRest = diffImages(lying, await around(), 30).fraction;
      await page.browser.click(ball[0], ball[1]);
      await new Promise((resolve) => setTimeout(resolve, 140));
      const hop = diffImages(lying, await around(), 30).fraction;
      for (let push = 0; push < 3; push++) {
        await new Promise((resolve) => setTimeout(resolve, 280));
        await page.browser.click(ball[0], ball[1]);
      }
      await new Promise((resolve) => setTimeout(resolve, 180));
      const higher = diffImages(lying, await around(), 30).fraction;
      check(
        "pressing it bounces it, and pressing it again as it lands bounces it higher",
        atRest < 0.01 && hop > atRest + 0.03 && higher > hop,
        `${(atRest * 100).toFixed(1)}% of what is seen there changes of itself, ${(hop * 100).toFixed(1)}% after one press, ${(higher * 100).toFixed(1)}% after four`,
      );
      await new Promise((resolve) => setTimeout(resolve, 9000));
      const settled = await around();
      check(
        "and it comes to rest where it lay",
        diffImages(settled, await around(), 30).fraction < 0.01 &&
          diffImages(lying, settled, 30).fraction < hop,
      );
    }

    await page.browser.mouse("mouseMoved", 40, 450);
    state = await page.settle();
    const glanced = state.site!;
    check(
      "moving the pointer across the room turns the view a little",
      Math.abs(glanced[0] - room[0]) > 2 && Math.abs(glanced[0] - room[0]) < 120,
      `${room[0]} -> ${glanced[0]}`,
    );
    await page.drag([200, 150], [420, 180]);
    state = await page.settle();
    check(
      "dragging the room turns it further, and it stays turned",
      state.room && Math.abs(state.site![0] - glanced[0]) > 20,
      `${glanced[0]} -> ${state.site![0]}`,
    );
    await page.shot("room-turned");

    await pause();
    await page.browser.wheel(60, 60, -120);
    state = await page.settle();
    check(
      "a notch of the wheel, over the room, walks up to the monitor",
      !state.room && JSON.stringify(state.site) === JSON.stringify(monitor),
      JSON.stringify(state.site),
    );
    await page.out(1);

    const across = await page.centre(".rm-site");
    // A click that gets as far as anything on the computer. The press itself is the room's, and is
    // taken by the room.
    await page.eval(
      `window.__clicks = 0; addEventListener("click", (e) => { if (!e.defaultPrevented && e.target instanceof Element && e.target.closest(".rm-desk")) __clicks++; })`,
    );
    await page.browser.click(across[0], across[1]);
    state = await page.settle();
    check(
      "from across the room, a click on the monitor walks up to it instead of clicking the page",
      !state.room &&
        JSON.stringify(state.site) === JSON.stringify(monitor) &&
        (await page.eval<number>(`__clicks`)) === 0 &&
        (await page.eval<string>(`location.pathname`)) === "/",
      JSON.stringify(state.site),
    );

    // Scrolling always comes to rest at one of the stops. A pinch can be let go anywhere.
    await pause();
    await page.browser.wheel(60, 60, 20, MOD.ctrl);
    state = await page.settle();
    await page.shot("room-partway");
    check("part of the way out the page is seen at an angle", state.room && !state.distant);
    const angled = await page.centre("ul.posts a");
    await page.browser.mouse("mouseMoved", angled[0], angled[1]);
    state = await page.settle();
    const held = await page.centre("ul.posts a");
    check(
      "and the camera holds still while the pointer is on the page",
      Math.hypot(held[0] - angled[0], held[1] - angled[1]) < 0.01,
    );
    check(
      "where links are still hit-tested as real links",
      await page.eval(
        `document.querySelector("ul.posts a").matches(":hover") && document.elementFromPoint(${held[0]}, ${held[1]}) === document.querySelector("ul.posts a")`,
      ),
    );
    // Closing the group shortens the page, which moves the heading, so it is found again before
    // each click.
    const toggled: boolean[] = [];
    for (let i = 0; i < 2; i++) {
      await page.press("summary h3");
      toggled.push(await page.eval<boolean>(`document.querySelector("details").open`));
    }
    check(
      "and clicks land: the project group closes and opens again",
      toggled.join() === "false,true",
      toggled.join(),
    );
    const tilted = await page.centre(".rm-site");
    await page.browser.wheel(tilted[0], tilted[1], 120);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const scrolled = await page.eval<number>(`document.querySelector(".rm-site").scrollTop`);
    check(
      "and the wheel scrolls the page",
      scrolled > 100 && (await page.eval<number>(`scrollY`)) === 0,
      `${scrolled}`,
    );
    await page.zoomIn();
    state = await page.settle();
    check(
      "zooming in one step returns to the monitor",
      !state.room && JSON.stringify(state.site) === JSON.stringify(monitor),
      JSON.stringify(state.site),
    );

    await page.press(`[data-win="page"]`);
    state = await page.settle();
    check(
      "the browser window's maximise button returns to the page, keeping the scroll position",
      !state.canvas && (await page.eval<number>(`scrollY`)) === scrolled,
      `scrollY ${await page.eval<number>("scrollY")} vs ${scrolled}`,
    );

    console.log("\nLeaving");
    for (const [name, leave] of [
      ["Escape", () => page.escape()],
      ["zoom reset", () => page.zoomReset()],
      ["zoom in", () => page.zoomIn()],
    ] as const) {
      const out = await page.out(SCREEN);
      await leave();
      const back = await page.settle();
      check(`${name} returns to the page from the screen`, out.canvas && !back.canvas);
    }
    // The button at the page's foot is a step out, as a key is: from the page, and from the page on
    // the monitor, which has it too. The page has been made longer than the window by now, and its
    // foot is brought into view to be pressed.
    await page.eval(
      `document.querySelector("footer [data-room-out]").scrollIntoView({ block: "center" })`,
    );
    await page.browser.frames(3);
    const stepped = await page.out(SCREEN);
    await page.escape();
    await page.settle();
    await page.press("footer [data-room-out]");
    const once = await page.settle();
    await page.press("footer [data-room-out]");
    const twice = await page.settle();
    check(
      "two clicks on the footer button open the scene once",
      await page.eval(`
      window.vaq.filter(([type, event]) => type === 'event' && event.name === 'scene_opened' && event.data.method === 'button').length === 1`),
    );
    check(
      "the button at the page's foot draws back from the page as far as the screen, and pressed again there, as far as the monitor",
      once.canvas &&
        JSON.stringify(once.site) === JSON.stringify(stepped.site) &&
        twice.canvas &&
        !twice.room &&
        twice.site![2] < once.site![2] * 0.75,
      `${JSON.stringify(once.site)} ${JSON.stringify(twice.site)}`,
    );
    await page.escape();
    await page.settle();
    await page.eval(`scrollTo(0, 0)`);
    await still(page);
    const rested = await page.shot("rested");
    // Three steps at once, the later ones before the page has even been handed over.
    for (let i = 0; i < ROOM; i++) {
      await page.zoomOut();
    }
    const far = await page.settle();
    await page.escape();
    const near = await page.settle();
    const returned = diffImages(rested, await page.shot("returned"));
    check(
      "Escape returns to the page from across the room, pixel for pixel",
      far.room && !near.canvas && returned.differing === 0,
      `${returned.differing} px differ by up to ${returned.maxDelta}`,
    );

    await page.out(MONITOR);
    await page.eval(`dispatchEvent(new Event("beforeprint"))`);
    await page.browser.frames(3);
    check(
      "printing gets the real page, not the canvas",
      !(await page.state()).canvas &&
        (await page.eval<number>(`document.querySelectorAll("body > main").length`)) === 1,
    );

    console.log("\nGestures");
    await page.open("/");
    // To a size between the screen and the monitor, clear of both: a pinch that ends near a stop
    // settles on it. The browser reports a pinch as wheel events whose deltas add up to -100 *
    // ln(scale), so those are what it is held to.
    await page.eval(
      `window.__pinched = 0; addEventListener("wheel", (e) => { if (e.ctrlKey) __pinched += e.deltaY; }, true)`,
    );
    await page.browser.send("Input.synthesizePinchGesture", {
      x: 700,
      y: 400,
      scaleFactor: 0.6,
      relativeSpeed: 200,
      gestureSourceType: "mouse",
    });
    state = await page.settle();
    const pinched = Math.exp(-(await page.eval<number>(`__pinched`)) / 100);
    // The size the page is drawn at, against the size it is laid out at (which includes the
    // window's scrollbar).
    const drawn = state.canvas
      ? await page.eval<number>(
          `(() => { const site = document.querySelector(".rm-site"); return site.getBoundingClientRect().width / site.offsetWidth; })()`,
        )
      : 0;
    check(
      "a trackpad pinch tracks the fingers one to one",
      state.canvas && Math.abs(pinched - 0.6) < 0.03 && Math.abs(drawn - pinched) < 0.001,
      `fingers at ${(pinched * 100).toFixed(2)}%, page at ${(drawn * 100).toFixed(2)}%`,
    );
    await page.shot("pinched");
    await page.browser.send("Input.synthesizePinchGesture", {
      x: 700,
      y: 400,
      scaleFactor: 3,
      relativeSpeed: 400,
      gestureSourceType: "mouse",
    });
    state = await page.settle();
    check(
      "pinching back in lands on the page without zooming it",
      !state.canvas && (await page.eval<number>(`visualViewport.scale`)) === 1,
    );

    await page.browser.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });
    await page.eval(
      `window.__wheel = []; addEventListener("wheel", (e) => __wheel.push(e.defaultPrevented))`,
    );
    await pause();
    await page.browser.wheel(700, 400, 30, MOD.ctrl);
    await page.browser.frames(4);
    check(
      "a magnified page can be zoomed back out normally",
      !(await page.state()).canvas &&
        (await page.eval<boolean[]>(`__wheel`)).every((prevented) => !prevented),
    );
    await page.browser.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });

    console.log("\nScrolling on from the end of the page");
    await page.open("/");
    await still(page);
    const top = await page.shot();
    const unscrolled = await page.eval<string>(`document.body.innerHTML`);
    await page.eval(
      `window.__wheel = []; addEventListener("wheel", (e) => __wheel.push([e.cancelable, e.defaultPrevented]))`,
    );
    const heard = () => page.eval<[boolean, boolean][]>(`__wheel.splice(0)`);
    // What the canvas shows each time it paints: how large the page is drawn, and how far it is
    // scrolled.
    await page.eval(`window.__drawn = []; new MutationObserver(() => { const canvas = document.querySelector("canvas.rm-canvas"); if (!canvas || canvas.__watched) return; canvas.__watched = true;
      canvas.addEventListener("paint", () => { const site = document.querySelector(".rm-site"); if (site) __drawn.push([performance.now(), site.getBoundingClientRect().width / site.offsetWidth, site.scrollTop]); }); }).observe(document.body, { childList: true })`);
    const painted = () => page.eval<[number, number, number][]>(`__drawn.splice(0)`);
    await pause();
    await swipe(page, 40);
    state = await page.settle();
    const peek = (await painted()).reduce(
      (least, now) => (now[1] < least[1] ? now : least),
      [0, 1, 0],
    );
    check(
      "a page that fits in the window draws back as soon as it is scrolled, and a scroll too slight to mean it is put back",
      !state.canvas &&
        peek[1] < 0.985 &&
        peek[1] > 0.94 &&
        (await page.eval<number>(`scrollY`)) === 0,
      `the page at ${(peek[1] * 100).toFixed(1)}% at the most`,
    );
    check(
      "to the page as it was",
      (await page.eval<string>(`document.body.innerHTML`)) === unscrolled &&
        diffImages(top, await page.shot()).differing === 0,
    );
    await heard();
    await pause();
    await swipe(page, 150);
    state = await page.settle();
    let wheel = await heard();
    const followed = await painted();
    check(
      "a swipe draws back to the screen",
      state.canvas &&
        JSON.stringify(state.site) === JSON.stringify(screen) &&
        wheel.length > 5 &&
        wheel.every(([, taken]) => taken),
      JSON.stringify(state.site),
    );
    // Never back the way it came on the way there.
    check(
      "in one movement",
      followed.length > 10 &&
        followed.every((now, i) => i === 0 || now[1] <= followed[i - 1]![1] + 1e-4),
    );
    check(
      "and the page is not scrolled by it: the monitor shows it from its top, all of it",
      followed.every((now) => now[2] === 0) &&
        (await page.eval(
          `(() => { const site = document.querySelector(".rm-site"); return site.scrollTop === 0 && site.scrollHeight <= site.clientHeight; })()`,
        )),
    );
    await page.shot("scrolled-to-screen");
    await pause();
    await page.browser.wheel(700, 450, 100);
    state = await page.settle();
    check(
      "a notch of a mouse wheel is a step: on to the monitor",
      !state.room && JSON.stringify(state.site) === JSON.stringify(monitor),
      JSON.stringify(state.site),
    );
    await pause();
    await page.browser.wheel(700, 450, 100);
    state = await page.settle();
    check("and into the room", state.room && state.distant);
    await heard();
    await pause();
    await page.browser.wheel(60, 60, 100);
    state = await page.settle();
    check(
      "where one more is taken, and goes nowhere",
      state.room && state.distant && (await heard()).every(([, taken]) => taken),
    );
    await pause();
    await page.browser.wheel(60, 60, -100);
    state = await page.settle();
    const down = [JSON.stringify(state.site) === JSON.stringify(monitor)];
    await pause();
    await page.browser.wheel(700, 450, -100);
    state = await page.settle();
    down.push(JSON.stringify(state.site) === JSON.stringify(screen));
    await pause();
    await page.browser.wheel(700, 450, -100);
    state = await page.settle();
    await still(page);
    check(
      "scrolling up comes back the same way, stop by stop, to the page as it was",
      down.every(Boolean) &&
        !state.canvas &&
        (await page.eval<number>(`scrollY`)) === 0 &&
        (await page.eval<string>(`document.body.innerHTML`)) === unscrolled &&
        diffImages(top, await page.shot()).differing === 0,
      `${down.join()}, scrollY ${await page.eval<number>("scrollY")}`,
    );

    // A scroll that is thrown goes on arriving for a second or more after the fingers have left it.
    await page.eval(
      `window.__last = 0; addEventListener("wheel", () => { window.__last = performance.now(); }, true)`,
    );
    await painted();
    await pause();
    await fling(page, 1500);
    state = await page.settle();
    const flown = await painted();
    const lastHeard = await page.eval<number>(`__last`);
    const reached =
      flown.find((now) => Math.abs(now[1] - flown[flown.length - 1]![1]) < 0.002)?.[0] ?? Infinity;
    check(
      "a scroll that is thrown is not waited out: the camera goes straight to the stop it will reach",
      JSON.stringify(state.site) === JSON.stringify(monitor) && reached < lastHeard + 100,
      `there ${Math.round(lastHeard - reached)} ms before the scroll had finished arriving`,
    );
    await page.escape();
    await page.settle();

    // A page longer than the window is scrolled as any page is, until it has been scrolled to its
    // end.
    await page.open("/cv");
    const end = await page.eval<number>(`document.documentElement.scrollHeight - innerHeight`);
    await page.eval(
      `window.__wheel = []; addEventListener("wheel", (e) => __wheel.push([e.cancelable, e.defaultPrevented]))`,
    );
    await swipe(page, end + 500, [700, 450], 2500);
    await page.browser.frames(4);
    wheel = await heard();
    check(
      "a longer page scrolls as any page does, and a flick that carries it to its end is spent there",
      end > 200 &&
        !(await page.state()).canvas &&
        Math.abs((await page.eval<number>(`scrollY`)) - end) < 1 &&
        wheel.length > 10 &&
        wheel.every(([, taken]) => !taken) &&
        wheel.slice(1).every(([cancelable]) => !cancelable),
      `${wheel.length} events, ${wheel.filter(([cancelable]) => cancelable).length} that could have been taken`,
    );
    await still(page);
    const foot = await page.shot("cv-foot");
    const scrolledTo = await page.eval<number>(`scrollY`);
    await pause();
    await swipe(page, 160);
    state = await page.settle();
    check(
      "from there another scroll draws back to the screen, which shows the page where it was left",
      state.canvas &&
        JSON.stringify(state.site) === JSON.stringify(screen) &&
        (await page.eval<number>(`document.querySelector(".rm-site").scrollTop`)) === scrolledTo &&
        (await page.eval(
          `(() => { const site = document.querySelector(".rm-site"); return site.scrollHeight - site.clientHeight === ${end}; })()`,
        )),
    );
    await page.shot("cv-scrolled-to-screen");
    // There the wheel is the page's again wherever the page has somewhere to go, and the camera's
    // at either end of it.
    const place = await page.centre(".rm-site");
    await pause();
    await page.browser.wheel(place[0], place[1], -120);
    state = await page.settle();
    const back = !state.canvas && (await page.eval<number>(`scrollY`)) === scrolledTo;
    await still(page);
    check(
      "and scrolling up from the end of it there returns to the page, pixel for pixel",
      back && diffImages(foot, await page.shot()).differing === 0,
      `scrollY ${await page.eval<number>("scrollY")} of ${scrolledTo}`,
    );

    console.log("\nResizing");
    await page.open("/");
    await page.out(MONITOR);
    await page.browser.resize(1000, 700);
    state = await page.settle();
    await page.shot("resized");
    const fit = await page.eval<number>(
      `document.querySelector(".rm-site").getBoundingClientRect().width / document.querySelector(".rm-site").clientWidth`,
    );
    check(
      "resizing the window re-lays the desktop around the new viewport",
      state.canvas &&
        !state.room &&
        (await page.eval<number>(`document.querySelector(".rm-site").clientWidth`)) === 1000 &&
        fit < 0.75,
    );
    await page.out(1);
    await page.browser.resize(820, 900);
    state = await page.settle();
    await page.shot("room-resized");
    check(
      "resizing in the room stays in the room",
      state.room &&
        state.distant &&
        (await page.eval<number>(`document.querySelector(".rm-site").clientWidth`)) === 820,
    );
    await page.escape();
    check(
      "and the page comes back at the new size",
      !(await page.settle()).canvas && (await page.eval<number>(`innerWidth`)) === 820,
    );

    console.log("\nEvery page, in and out");
    for (const [width, height] of [
      [1440, 900],
      [820, 640],
    ] as const) {
      await page.browser.resize(width, height);
      for (const path of ["/", "/blog", "/blog/founderata", "/cv", "/no-such-page"]) {
        await page.open(path);
        const max = await page.eval<number>(`document.documentElement.scrollHeight - innerHeight`);
        const y = Math.min(max, 180);
        await page.eval(`scrollTo(0, ${y})`);
        await page.browser.frames(3);
        const prior = await page.shot();
        const markup = await page.eval<string>(`document.body.innerHTML`);
        // The larger window goes all the way out to the room; the smaller one stops at the screen.
        const out = await page.out(width === 1440 ? ROOM : SCREEN);
        const carried = await page.eval<number>(
          `document.querySelector(".rm-site")?.scrollTop ?? -1`,
        );
        if (path === "/cv") {
          await page.shot(width === 1440 ? "cv-room" : "cv-screen");
        }
        await page.escape();
        const restored = await page.settle();
        const diff = diffImages(prior, await page.shot());
        check(
          `${path} at ${width}x${height}`,
          out.canvas &&
            out.room === (width === 1440) &&
            !restored.canvas &&
            carried === y &&
            diff.differing === 0 &&
            (await page.eval<number>(`scrollY`)) === y &&
            (await page.eval<string>(`document.body.innerHTML`)) === markup,
          `scroll ${y} -> ${carried}, ${diff.differing} px differ`,
        );
      }
    }

    console.log("\nBehind the visitor's back");
    await page.browser.resize(1440, 900);
    const ready = () => page.eval<boolean>(`performance.getEntriesByName("room:ready").length > 0`);
    const sentFor = () =>
      page.eval<boolean>(
        `performance.getEntriesByType("resource").some((entry) => entry.name.includes("/room/scene-"))`,
      );
    // The room is built while nobody is scrolling, pressing or typing. Someone who is, is left
    // alone until they pause.
    await page.open("/cv", "stage");
    const busy = Date.now();
    for (let i = 0; Date.now() - busy < 3000; i++) {
      await page.browser.wheel(700, 450, i % 20 < 10 ? 30 : -30);
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    const fetched = await sentFor();
    const hurried = await ready();
    const waited = Date.now();
    await page.eval(`new Promise((resolve, reject) => { const started = performance.now(); const timer = setInterval(() => {
      if (performance.getEntriesByName("room:ready").length) { clearInterval(timer); resolve(); }
      else if (performance.now() - started > 15000) { clearInterval(timer); reject(new Error("The room was never built")); } }, 10); })`);
    check(
      "the room is sent for at once, but not built while the visitor is scrolling the page, and is once they pause",
      fetched && !hurried,
      `built ${((Date.now() - waited) / 1000).toFixed(1)} s after they stopped`,
    );
    // Unless they ask for it. A key that asks is taken, not left to shrink the page, and is
    // answered when the room arrives.
    await page.open("/cv", "stage");
    await page.eval(
      `window.__keys = []; addEventListener("keydown", (e) => __keys.push(e.defaultPrevented))`,
    );
    const asked = Date.now();
    let arrived = 0;
    for (let i = 0; Date.now() - asked < 8000 && !arrived; i++) {
      if (i === 3) {
        await page.zoomOut();
      }
      await page.browser.wheel(700, 450, i % 20 < 10 ? 30 : -30);
      await new Promise((resolve) => setTimeout(resolve, 40));
      if (await ready()) {
        arrived = Date.now() - asked;
      }
    }
    state = await page.settle();
    check(
      "but is built at once for one who has asked for it, and then answers them",
      arrived > 0 &&
        arrived < 2500 &&
        state.canvas &&
        !state.room &&
        (await page.eval<boolean[]>(`__keys`)).every(Boolean),
      `built after ${(arrived / 1000).toFixed(1)} s, with the page being scrolled throughout`,
    );
    await page.escape();
    await page.settle();
    // And one who asks the moment the page has opened is not kept waiting long.
    await page.open("/", "stage");
    const openedAt = await page.eval<number>(`performance.now()`);
    await swipe(page, 400, [700, 450], 500);
    state = await page.settle();
    const readyAt = await page.eval<number>(
      `performance.getEntriesByName("room:ready")[0]?.startTime ?? -1`,
    );
    check(
      "a scroll begun before the room is there is taken up as soon as it is",
      state.canvas && JSON.stringify(state.site) === JSON.stringify(screen) && readyAt > 0,
      `asked ${Math.round(openedAt)} ms after the page opened, the room there at ${Math.round(readyAt)} ms; came to rest ${state.canvas ? `at ${JSON.stringify(state.site)}` : "on the page"}`,
    );
    await page.escape();
    await page.settle();

    console.log("\nWithout the room");
    await page.browser.resize(1440, 900);
    await page.block(true);
    await page.open("/", "stage");
    await new Promise((resolve) => setTimeout(resolve, 800));
    const plain = await page.shot();
    await page.eval(
      `window.__left = []; addEventListener("keydown", (e) => __left.push(e.defaultPrevented)); addEventListener("wheel", (e) => __left.push(e.defaultPrevented))`,
    );
    await page.zoomOut();
    await page.browser.wheel(700, 450, 60);
    await page.browser.wheel(700, 450, 3, MOD.ctrl);
    await page.browser.frames(6);
    // The browser was asked to zoom out, and may have: that is its business, and is put back before
    // the page is compared.
    await page.zoomReset();
    await page.browser.frames(4);
    check(
      "where the room cannot be had the page is a page and nothing more: nothing is taken from the browser, and nothing is drawn in its place",
      !(await page.state()).canvas &&
        (await page.eval<boolean[]>(`__left`)).every((taken) => !taken) &&
        diffImages(plain, await page.shot()).differing === 0,
    );
    const said = page.warnings.filter((warning) => warning.includes("The room could not be built"));
    check("and it says why, once", said.length === 1, said.join(" | "));
    check(
      "nor is it offered at the page's foot, where the button stays as it came",
      await page.eval<boolean>(`document.querySelector("footer [data-room-out]").hidden`),
    );
    await page.block(false);

    console.log("\nOpting out");
    await page.browser.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await page.open("/", "nothing");
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await page.zoomOut();
    await page.browser.frames(6);
    check(
      "with reduced motion the room is never loaded, nor anything it would have hung on its walls",
      !(await page.state()).canvas &&
        !(await page.eval<boolean>(
          `performance.getEntriesByType("resource").some((entry) => entry.name.includes("/room/") || (entry.initiatorType === "fetch" && new URL(entry.name).pathname.startsWith("/img/")))`,
        )),
    );
    check(
      "nor is it offered at the page's foot",
      await page.eval<boolean>(`document.querySelector("footer [data-room-out]").hidden`),
    );
    await page.browser.send("Emulation.setEmulatedMedia", { features: [] });
    check("no errors were logged", page.errors.length === 0, page.errors.join(" | "));
  } finally {
    await page.close();
  }

  // ------------------------------------------- what there is in the room to go to Where things are
  // is where they are in a window of this size, with the pointer on them: near enough, and the
  // pointer says the rest (see `seek`).
  const things = await Page.launch(2);
  try {
    const before = { ...noted };
    await things.open("/");
    await things.eval(`localStorage.removeItem("room.speakers")`);
    const sent = (name: string) =>
      things.eval<boolean>(
        `performance.getEntriesByType("resource").some((entry) => new URL(entry.name).pathname.startsWith(${JSON.stringify(name)}))`,
      );

    console.log("\nThe monitor's switch");
    let state = await things.out(MONITOR);
    const monitor = state.site!;
    await wait(700);
    // The middle of the glass, which is where the page is: and the note stuck under it, a little to
    // the right of the middle.
    const glass: [number, number, number, number] = [
      monitor[0] + monitor[2] * 0.2,
      monitor[1] + monitor[3] * 0.2,
      monitor[2] * 0.6,
      monitor[3] * 0.6,
    ];
    const lit = await things.shot("monitor-on");
    const button = await seek(things, [1112, 792]);
    check(
      "the button under the screen shows that it can be pressed",
      button !== null,
      JSON.stringify(button),
    );
    if (button) {
      await things.browser.click(button[0], button[1]);
      await wait(1600);
      const out = await things.shot("monitor-off");
      const was = exposure(part(lit, things.dpr, glass));
      const is = exposure(part(out, things.dpr, glass));
      check(
        "pressing it switches the display off: the glass goes dark, and nothing on it is there to be pointed at or tabbed to",
        (await marked(things)).includes("rm-dark") &&
          was.mean > 0.5 &&
          is.mean < was.mean * 0.4 &&
          (await things.eval<boolean>(`document.querySelector(".rm-desk").inert`)),
        `the glass ${was.mean.toFixed(2)} -> ${is.mean.toFixed(2)}`,
      );
      check(
        "and a picture tube is heard to go out",
        (await sent("/audio/monitor-off.")) &&
          (await things.eval<string>(`window.__audio.map((audio) => audio.state).join()`)) ===
            "running",
      );
      await things.zoomIn();
      state = await things.settle();
      check(
        "off, there is no going nearer it than the whole monitor",
        JSON.stringify(state.site) === JSON.stringify(monitor),
        JSON.stringify(state.site),
      );
      await things.browser.click(button[0], button[1]);
      await wait(2400);
      const back = await things.shot();
      check(
        "pressing it again switches it on, and the picture comes back as it was",
        !(await marked(things)).includes("rm-dark") &&
          !(await things.eval<boolean>(`document.querySelector(".rm-desk").inert`)) &&
          diffImages(part(lit, things.dpr, glass), part(back, things.dpr, glass), 16).fraction <
            0.01 &&
          (await sent("/audio/monitor-on.")),
        `${(diffImages(part(lit, things.dpr, glass), part(back, things.dpr, glass), 16).fraction * 100).toFixed(2)}% of the glass differs`,
      );
      await things.zoomIn();
      state = await things.settle();
      check(
        "and the camera can go nearer again",
        state.canvas && state.site![2] > monitor[2] * 1.2,
        JSON.stringify(state.site),
      );
      state = await things.out(1);
    }

    console.log("\nThe note");
    await things.browser.mouse("mouseMoved", 700, 20);
    await wait(500);
    // It hangs from the bezel under the screen: this is where, in a window of this size.
    const slip: [number, number, number, number] = [
      monitor[0] + monitor[2] * 0.6,
      monitor[1] + monitor[3] + 52,
      monitor[2] * 0.2,
      900 - (monitor[1] + monitor[3] + 52),
    ];
    const written = part(await things.shot("note"), things.dpr, slip);
    check(
      "the numbers on the note are asked for once, by the room, and a browser that is new to the site is counted once",
      noted.asked - before.asked === 1 &&
        noted.told - before.told === 1 &&
        (await things.eval<string | null>(`localStorage.getItem("site.seen")`)) === "1",
      JSON.stringify(noted),
    );
    // The same note with nobody to tell it anything: it has the date on it, and no more.
    noted.answers = false;
    await things.open("/");
    await things.out(MONITOR);
    await things.browser.mouse("mouseMoved", 700, 20);
    await wait(700);
    const bare = part(await things.shot("note-bare"), things.dpr, slip);
    noted.answers = true;
    const top = (image: Image): Image => ({
      width: image.width,
      height: Math.round(image.height * 0.3),
      data: image.data.subarray(0, image.width * Math.round(image.height * 0.3) * 4),
    });
    const told = diffImages(written, bare, 24).fraction;
    const dated = diffImages(top(written), top(bare), 24).fraction;
    check(
      "what it is told is written on it, under the date, and with nothing to be told it carries the date alone",
      told > 0.02 && dated < 0.01,
      `${(told * 100).toFixed(1)}% of the note differs, ${(dated * 100).toFixed(1)}% of its top`,
    );
    check(
      "and a browser that has been counted is not counted again",
      noted.told - before.told === 1,
      JSON.stringify(noted),
    );

    console.log("\nThe posters");
    state = await things.out(1);
    check("a step further out is the room", state.room && state.distant);
    const poster = await seek(things, [594, 288]);
    check("a poster shows that it can be pressed", poster !== null, JSON.stringify(poster));
    if (poster) {
      await wait(900);
      const room = await things.shot();
      await things.browser.click(poster[0], poster[1]);
      await wait(3000);
      const near = await things.shot("poster");
      const there = await marked(things);
      check(
        "pressing it walks up to it, to stand in front of it",
        there.includes("rm-away") &&
          there.includes("rm-near") &&
          diffImages(room, near, 48).fraction > 0.5,
        `${(diffImages(room, near, 48).fraction * 100).toFixed(0)}% of the view changed`,
      );
      await things.browser.click(200, 760);
      await things.browser.mouse("mouseMoved", poster[0], poster[1]);
      await wait(3200);
      const home = diffImages(room, await things.shot(), 48).fraction;
      check(
        "and a click anywhere steps back to where the camera left the room from",
        !(await marked(things)).includes("rm-away") && home < 0.12,
        `${(home * 100).toFixed(1)}% of the view differs`,
      );
      const other = await seek(things, [954, 288]);
      check("so does the other", other !== null, JSON.stringify(other));
      if (other) {
        await things.browser.click(other[0], other[1]);
        await wait(3000);
        const up = (await marked(things)).includes("rm-near");
        await things.escape();
        await wait(3000);
        check(
          "which Escape steps back from, without leaving the room",
          up && !(await marked(things)).includes("rm-away") && (await things.state()).room,
        );
      }
      // The whiteboard on the shelf over the desk is gone up to as they are: and has a chart on it,
      // in marker.
      const board = await seek(things, [760, 127], 20);
      check(
        "the whiteboard on the shelf shows that it can be pressed",
        board !== null,
        JSON.stringify(board),
      );
      if (board) {
        await things.browser.click(board[0], board[1]);
        await wait(3400);
        const up = (await marked(things)).includes("rm-near");
        const shot = await things.shot("whiteboard");
        check(
          "visiting the whiteboard records one whiteboard view",
          await things.eval(`
          window.vaq.filter(([type, event]) => type === 'event' && event.name === 'scene_object_viewed' && event.data.object === 'whiteboard').length === 1`),
        );
        const inks = { white: 0, red: 0, blue: 0 };
        for (let i = 0; i < shot.data.length; i += 4) {
          const r = shot.data[i]!;
          const g = shot.data[i + 1]!;
          const b = shot.data[i + 2]!;
          if (r > 140 && g < 90 && b < 100) {
            inks.red++;
          } else if (b > 120 && r < 90 && g < 120) {
            inks.blue++;
          } else if (Math.min(r, g, b) > 150 && Math.max(r, g, b) - Math.min(r, g, b) < 40) {
            inks.white++;
          }
        }
        const share = (count: number) => count / (shot.width * shot.height);
        check(
          "pressing it goes up to it, and what is kept count of on it is drawn there in marker, red and blue on white",
          up && share(inks.white) > 0.2 && share(inks.red) > 0.003 && share(inks.blue) > 0.0015,
          `${(share(inks.white) * 100).toFixed(1)}% white, ${(share(inks.red) * 100).toFixed(2)}% red, ${(share(inks.blue) * 100).toFixed(2)}% blue`,
        );
        await things.escape();
        await wait(3000);
        check(
          "and is stepped back from as they are",
          !(await marked(things)).includes("rm-away") && (await things.state()).room,
        );
      }
    }

    console.log("\nThe tape");
    const player = await seek(things, [1250, 540]);
    check(
      "the radio-cassette player shows that it can be pressed",
      player !== null,
      JSON.stringify(player),
    );
    if (player) {
      const tape = () =>
        things.eval<{ paused: boolean; at: number; path: string }[]>(
          `window.__players.map((p) => ({ paused: p.paused, at: p.currentTime, path: new URL(p.currentSrc || p.src, location.href).pathname }))`,
        );
      check(
        "its tape is not sent for until it is played",
        (await tape()).length === 0 && !(await sent("/audio/tape.")),
      );
      await things.browser.click(player[0], player[1]);
      await wait(2000);
      let played = await tape();
      check(
        "pressing it plays the tape, which is nothing to do with the speakers: they stay off, and no music is sent for",
        played.length === 1 &&
          !played[0]!.paused &&
          played[0]!.at > 0.3 &&
          played[0]!.path.startsWith("/audio/tape.") &&
          (await things.eval<string | null>(`localStorage.getItem("room.speakers")`)) === null &&
          !(await sent("/audio/music.")),
        JSON.stringify(played),
      );
      await things.browser.click(player[0], player[1]);
      await wait(1200);
      played = await tape();
      check(
        "and pressing it again stops it",
        played.length === 1 && played[0]!.paused,
        JSON.stringify(played),
      );
    }

    console.log("\nThe telescope");
    await things.browser.mouse("mouseMoved", 700, 20);
    await wait(400);
    const unsent = !(await sent("/sky/stars.bin")) && !(await sent("/room/sky-"));
    const scope = await seek(things, [291, 359]);
    check(
      "the telescope shows that it can be pressed, and its sky is sent for when the pointer comes to it and not before",
      scope !== null && unsent,
      JSON.stringify(scope),
    );
    if (scope) {
      await things.browser.click(scope[0], scope[1]);
      const opened =
        await things.eval<boolean>(`new Promise((resolve) => { const started = performance.now(); const timer = setInterval(() => {
        const sky = document.querySelector(".rm-sky"), count = sky?.querySelector('[data-part="count"]')?.textContent ?? "";
        if (sky && /\\d/.test(count)) { clearInterval(timer); resolve(true); } else if (performance.now() - started > 15000) { clearInterval(timer); resolve(false); } }, 50); })`);
      await wait(3000);
      const shown = exposure(await things.shot("sky"));
      const said = await things.eval<{
        count: string;
        town: string;
        switches: number;
        leave: boolean;
      }>(`(() => { const sky = document.querySelector(".rm-sky"); return { count: sky?.querySelector('[data-part="count"]')?.textContent ?? "",
        town: sky?.querySelector('[data-part="town"]')?.textContent ?? "", switches: sky?.querySelectorAll('.rm-sky-switch[role="switch"]').length ?? 0, leave: !!sky?.querySelector('[data-do="leave"]') }; })()`);
      check(
        "pressing it puts an eye to it, and the sky is sent for and seen: dark, with stars in it",
        opened &&
          (await marked(things)).includes("rm-away") &&
          (await sent("/sky/stars.bin")) &&
          (await sent("/room/sky-")) &&
          shown.mean < 0.2 &&
          shown.dark > 0.5,
        `mean ${shown.mean.toFixed(3)}, ${(shown.dark * 100).toFixed(0)}% black`,
      );
      check(
        "it says whose sky it is and how many stars are up, and has its switches and a way back",
        /\d/.test(said.count) && said.town.length > 1 && said.switches === 5 && said.leave,
        JSON.stringify(said),
      );
      await things.escape();
      await wait(5000);
      check(
        "Escape takes the eye away, and the room is there again",
        !(await marked(things)).includes("rm-away") &&
          (await things.state()).room &&
          !(await things.eval<boolean>(
            `!!document.querySelector(".rm-sky")?.isConnected && getComputedStyle(document.querySelector(".rm-sky")).visibility !== "hidden" && getComputedStyle(document.querySelector(".rm-sky")).display !== "none" && Number(getComputedStyle(document.querySelector(".rm-sky")).opacity) > 0.01`,
          )),
      );
    }

    console.log("\nThe handheld");
    const game = () => sent("/room/handheld-");
    const face = () =>
      things.eval<{
        says: string;
        opacity: string;
        transform: string;
        box: number[];
        px: number[];
      } | null>(`(() => { const f = document.querySelector(".rm-held > canvas"); if (!f) return null;
      const r = f.getBoundingClientRect(); return { says: f.textContent ?? "", opacity: f.style.opacity, transform: f.style.transform, box: [r.x, r.y, r.width, r.height], px: [f.width, f.height] }; })()`);
    const run = () => things.eval<number>(`(localStorage.getItem("room.slay.save") ?? "").length`);
    await things.browser.mouse("mouseMoved", 700, 20);
    await wait(400);
    const unasked = !(await game());
    const lying = await seek(things, [557, 506]);
    check(
      "the handheld on the desk shows that it can be pressed, and its game is sent for when the pointer comes to it and not before",
      lying !== null && unasked,
      JSON.stringify(lying),
    );
    if (lying) {
      await things.browser.click(lying[0], lying[1]);
      // A key pressed before the camera has got there is the game's all the same, and is owed a
      // look at the screen.
      await wait(500);
      await things.letter("n");
      await wait(4200);
      let shown = await face();
      const held = await marked(things);
      await things.shot("handheld-screen");
      check(
        "pressing it picks it up, and a key pressed on the way down goes to its game and brings the camera on to its screen",
        held.includes("rm-away") &&
          held.includes("rm-near") &&
          (await game()) &&
          !!shown &&
          shown.opacity === "1",
        JSON.stringify(shown && { ...shown, says: shown.says.slice(0, 40) }),
      );
      check(
        "where it is drawn at the display's own sharpness: a pixel of it to a pixel of the screen, and on a whole one",
        !!shown &&
          shown.transform.startsWith("translate(") &&
          Math.abs(shown.px[0]! / things.dpr - shown.box[2]!) < 0.01 &&
          Math.abs(shown.box[0]! * things.dpr - Math.round(shown.box[0]! * things.dpr)) < 0.01 &&
          Math.abs(shown.box[1]! * things.dpr - Math.round(shown.box[1]! * things.dpr)) < 0.01 &&
          shown.box[2]! > 1440 * 0.5,
        JSON.stringify(shown && [shown.px, shown.box]),
      );
      check(
        "it is the game itself: a run is begun, and kept in the browser",
        !!shown && shown.says.includes("NEOW") && (await run()) > 1000,
        `${await run()} bytes kept`,
      );
      await things.letter("1");
      await wait(400);
      await things.letter("1");
      await wait(1000);
      shown = await face();
      check(
        "and is played with the keys",
        !!shown && shown.says.includes("COMBAT - turn 1"),
        shown?.says.split("\n")[1]?.slice(0, 40),
      );
      await things.zoomOut();
      await wait(1800);
      await things.shot("handheld");
      check(
        "zooming out draws back to the whole of it",
        (await face()) === null && (await marked(things)).includes("rm-near"),
      );
      // Its own buttons: START ends the turn, which is the one thing in a fight the cursor cannot
      // reach.
      const start = await seek(things, [728, 681], 20);
      check("its buttons show that they can be pressed", start !== null, JSON.stringify(start));
      if (start) {
        await things.browser.click(start[0], start[1]);
        await wait(1800);
        const glassy = await seek(things, [720, 309], 20);
        if (glassy) {
          await things.browser.click(glassy[0], glassy[1]);
        }
        await wait(2000);
        shown = await face();
        check(
          "START ends the turn, and a click on its screen goes back to it",
          !!shown && shown.opacity === "1" && shown.says.includes("COMBAT - turn 2"),
          shown?.says.split("\n")[1]?.slice(0, 40),
        );
      }
      await things.zoomReset();
      await wait(3200);
      check(
        "Cmd/Ctrl + 0 puts it down, and the camera is back in the room",
        !(await marked(things)).includes("rm-away") &&
          (await face()) === null &&
          (await things.state()).room,
      );
      const again = await seek(things, [557, 506]);
      if (again) {
        await things.browser.click(again[0], again[1]);
        await wait(3600);
        const glassy = await seek(things, [720, 309], 20);
        if (glassy) {
          await things.browser.click(glassy[0], glassy[1]);
        }
        await wait(2000);
        shown = await face();
        check(
          "picked up again, the game is where it was left",
          !!shown && shown.says.includes("COMBAT - turn 2"),
          shown?.says.split("\n")[1]?.slice(0, 40),
        );
        // Escape is the game's, which leaves a fight for its menu by it: it is not the room's, to
        // put the handheld down with.
        await things.escape();
        await wait(700);
        shown = await face();
        check(
          "Escape is the game's, and does not put it down",
          (await marked(things)).includes("rm-near") && !!shown && shown.says.includes("MENU"),
          shown?.says.split("\n")[1]?.slice(0, 40),
        );
        await things.letter("q");
        await wait(600);
        if (((await face())?.says ?? "").includes("Quit?")) {
          await things.letter("y");
        }
        await wait(3400);
        check(
          "and quitting the game switches the handheld off and puts it down",
          !(await marked(things)).includes("rm-away") &&
            (await face()) === null &&
            (await things.state()).room,
        );
      }
    }

    console.log("\nThe visitors' book");
    {
      const asked = () => sent("/room/book-");
      const inked = (which: number) => unkept(bookcase.pages.get(which)).entries;
      // Where a place on the open book is in the window, with the camera over it: across it from
      // its spine, and up it.
      const overIt = seen(
        reading(1440, 900),
        1440,
        900,
        NOTEBOOK.onDesk(0, 0, NOTEBOOK.thick),
        NOTEBOOK.right,
        NOTEBOOK.top,
      );
      const its = (across: number, up: number) => project(overIt, across, up);
      const held = (type: string, [x, y]: readonly [number, number]) =>
        things.browser.send("Input.dispatchMouseEvent", {
          type,
          x,
          y,
          button: "left",
          buttons: 1,
          clickCount: 1,
        });
      /**
       * Draws from one place on the book to another, with whatever is in the hand: not straight, as
       * a hand does not.
       */
      const drawn = async (
        from: readonly [number, number],
        to: readonly [number, number],
        steps = 40,
      ) => {
        const a = its(...from);
        const b = its(...to);
        await things.browser.mouse("mouseMoved", a[0], a[1]);
        await wait(500);
        await things.browser.mouse("mousePressed", a[0], a[1]);
        for (let i = 1; i <= steps; i++) {
          await held("mouseMoved", [
            a[0] + ((b[0] - a[0]) * i) / steps,
            a[1] + ((b[1] - a[1]) * i) / steps + Math.sin(i / 3) * 5,
          ]);
          await wait(10);
        }
        await things.browser.mouse("mouseReleased", b[0], b[1]);
      };
      /**
       * How much pencil there is on the paper where the line was drawn, whatever the pencil's
       * colour: how much darker each place there is than the paper a little way above it and below
       * it, all told, as a share of the place. A line is darker than what is beside it, and a
       * shadow that falls across the page is not; and a line has as much pencil in it however
       * finely the room happens to be drawn, which it draws less finely on a machine that is busy.
       * Whatever is in the hand is held out of the way first, further down the page, unless it is
       * to `stay` where it is.
       */
      const aside = its(0.07, -0.06);
      const pencilled = async (name?: string, stay = false) => {
        if (!stay) {
          await things.browser.mouse("mouseMoved", aside[0], aside[1]);
          await wait(400);
        }
        const [x0, y0] = its(0.03, 0.045);
        const [x1, y1] = its(0.125, 0.015);
        const strip = part(await things.shot(name), things.dpr, [x0, y0, x1 - x0, y1 - y0]);
        const light = (x: number, y: number) => {
          const i = (y * strip.width + x) * 4;
          return strip.data[i]! + strip.data[i + 1]! + strip.data[i + 2]!;
        };
        const reach = Math.round(9 * things.dpr);
        let pencil = 0;
        for (let y = reach; y < strip.height - reach; y++) {
          // Not what is only a very little darker: that is the paper's own grain, and the room's.
          for (let x = 0; x < strip.width; x++) {
            pencil += Math.max(
              0,
              1 - (2 * light(x, y)) / (light(x, y - reach) + light(x, y + reach)) - 0.04,
            );
          }
        }
        return pencil / (strip.width * (strip.height - 2 * reach));
      };
      /** That, as it is said: in parts in a thousand. */
      const said = (pencil: number) => `${(pencil * 1000).toFixed(1)}‰`;
      await things.browser.mouse("mouseMoved", 700, 20);
      await wait(400);
      const notYet = !(await asked());
      const resting = await seek(things, [911, 558]);
      await wait(300);
      check(
        "the visitors' book on the desk shows that it can be pressed, and what makes it one to write in is sent for when the pointer comes to it and not before",
        resting !== null && notYet && (await asked()),
        JSON.stringify(resting),
      );
      if (resting) {
        await things.browser.click(resting[0], resting[1]);
        await wait(1900);
        // Over the right page the same pointer first finds the cover, then the paper beneath it.
        await things.browser.mouse("mouseMoved", aside[0], aside[1]);
        const cover = await marked(things);
        await wait(3000);
        const open = await marked(things);
        check(
          "the camera shows the closed cover before the pencil can write on the page beneath it",
          cover.includes("rm-inhand") &&
            !cover.includes("rm-writing") &&
            open.includes("rm-writing"),
          `${cover.join(" ")} → ${open.join(" ")}`,
        );
        check(
          "pressing it brings the camera over it, and it is asked what is on the pages that are open and the next",
          open.includes("rm-away") &&
            open.includes("rm-near") &&
            [0, 1, 2].every((which) => paged.includes(which)) &&
            !paged.includes(5),
          `${open.join(" ")}; asked for ${paged.join()}`,
        );
        const blank = await pencilled();
        await drawn([0.035, 0.03], [0.12, 0.03]);
        const writing = await marked(things);
        const dark = await pencilled("book-written");
        check(
          "over a page the pointer is the pencil, and a line drawn with it is on the paper",
          writing.includes("rm-writing") && blank < 0.0025 && dark > blank + 0.002,
          `${said(blank)} pencil before, ${said(dark)} after`,
        );
        await wait(3600);
        const [hand] = inked(0);
        check(
          "and is sent to be kept, with where it came from, by a mark that says nothing of who drew it",
          inked(0).length === 1 &&
            hand!.ops.length === 1 &&
            hand!.ops[0]!.t === "p" &&
            hand!.ops[0]!.d.length >= 30 &&
            hand!.ips[0] === "203.0.113.5" &&
            /^[0-9a-f]{16}$/.test(hand!.id),
          JSON.stringify(inked(0).map((entry) => [entry.id, entry.ops.length, entry.ips])),
        );
        const given = await (await fetch(`${origin}/api/book?page=0`)).text();
        check(
          "anyone who asks for the page is given the line, and nothing of where it came from",
          given.includes(`"t":"p"`) && !/203\.0\.113|ips|lock|seen/.test(given),
          given.slice(0, 80),
        );
        // The leaf turned: by its corner, which is taken hold of and carried over.
        const corner = its(NOTEBOOK.wide - 0.004, -NOTEBOOK.long / 2 + 0.004);
        const far = its(-NOTEBOOK.wide * 0.7, -NOTEBOOK.long / 2 + 0.03);
        await things.browser.mouse("mouseMoved", corner[0], corner[1]);
        await wait(500);
        const turning = (await marked(things)).includes("rm-turning");
        await things.browser.mouse("mousePressed", corner[0], corner[1]);
        for (let i = 1; i <= 24; i++) {
          await held("mouseMoved", [
            corner[0] + ((far[0] - corner[0]) * i) / 24,
            corner[1] + ((far[1] - corner[1]) * i) / 24,
          ]);
          await wait(14);
        }
        await pencilled("book-turning", true);
        await things.browser.mouse("mouseReleased", far[0], far[1]);
        await wait(1600);
        const turned = await pencilled("book-turned");
        check(
          "a leaf is turned by its corner, and takes what is written on it over with it",
          turning && turned < blank + (dark - blank) * 0.2,
          `${said(turned)} pencil with it over`,
        );
        await things.browser.key("ArrowLeft", "ArrowLeft", 37);
        await wait(1700);
        const returned = await pencilled();
        check(
          "and the arrow keys turn it back",
          returned > blank + (dark - blank) * 0.6,
          `${said(returned)} pencil`,
        );
        // The eraser, which lies beside the book, and rubs out what its own hand wrote.
        const rubber = await seek(things, its(...NOTEBOOK.eraser.at), 20);
        check(
          "the eraser beside it shows that it can be taken up",
          rubber !== null,
          JSON.stringify(rubber),
        );
        if (rubber) {
          await things.browser.click(rubber[0], rubber[1]);
          await wait(400);
          /**
           * What its hand has done to the page, as it is kept: its lines and its rubbings, in
           * order.
           */
          const kinds = () =>
            inked(0)[0]!
              .ops.map((op) => op.t)
              .join("");
          // Once along the line is enough.
          await drawn([0.03, 0.031], [0.125, 0.029], 30);
          const rubbed = await pencilled("book-rubbed");
          await wait(3600);
          check(
            "and rubs the line out in one go, which is kept as well",
            rubbed < blank + (dark - blank) * 0.15 && kinds() === "pe",
            `${said(rubbed)} pencil; ${kinds()}`,
          );
          await things.browser.key("z", "KeyZ", 90, MOD.meta);
          await wait(3600);
          const back = await pencilled("book-unrubbed");
          check(
            "what was last done is taken back with Cmd/Ctrl + Z, on the paper and where it is kept",
            back > blank + (dark - blank) * 0.6 && kinds() === "p",
            `${said(back)} pencil; ${kinds()}`,
          );

          // The other button of the mouse puts down whatever is in the hand: and then a page is not
          // written on, until something is taken up again. No menu of the browser's comes up over
          // the book for it.
          const other = (type: string, [x, y]: readonly [number, number]) =>
            things.browser.send("Input.dispatchMouseEvent", {
              type,
              x,
              y,
              button: "right",
              buttons: type === "mousePressed" ? 2 : 0,
              clickCount: 1,
            });
          await things.browser.mouse("mouseMoved", aside[0], aside[1]);
          await wait(400);
          const inHand = (await marked(things)).includes("rm-writing");
          await things.eval(
            `(() => { window.__menu = null; addEventListener("contextmenu", (event) => { window.__menu = event.defaultPrevented; }, { once: true }); })()`,
          );
          await other("mousePressed", aside);
          await other("mouseReleased", aside);
          await wait(700);
          const empty = await marked(things);
          const menu = await things.eval<boolean | null>(`window.__menu`);
          await drawn([0.04, -0.03], [0.11, -0.03]);
          const lain = [
            await seek(things, its(...NOTEBOOK.pencil.at), 20),
            await seek(things, its(...NOTEBOOK.eraser.at), 20),
          ];
          await things.shot("book-put-down");
          check(
            "the other button of the mouse puts down what is in the hand, and both the pencil and the eraser lie there to be taken up",
            inHand &&
              !empty.includes("rm-writing") &&
              empty.includes("rm-inhand") &&
              menu !== false &&
              lain.every((at) => at !== null),
            `${empty.join(" ")}; menu stopped: ${menu}; ${JSON.stringify(lain)}`,
          );
          if (lain[0]) {
            await things.browser.click(lain[0][0], lain[0][1]);
            await things.browser.mouse("mouseMoved", aside[0], aside[1]);
            await wait(600);
            const taken = (await marked(things)).includes("rm-writing");
            await wait(3200);
            check(
              "with nothing in it a hand writes nothing, and the pencil is taken up again by a press on it",
              taken && kinds() === "p",
              kinds(),
            );
          }
        }
        // The last of its pages is the one that is come to after the last leaf that turns, which
        // does not turn itself: and is written on as the rest are.
        const lastPage = 2 * NOTEBOOK.leaves;
        for (let leaf = 0; leaf < NOTEBOOK.leaves; leaf++) {
          await things.browser.key("ArrowRight", "ArrowRight", 39);
          await wait(350);
        }
        await wait(2600);
        const unlined = await pencilled();
        await drawn([0.035, 0.03], [0.12, 0.03]);
        const lined = await pencilled("book-last-page");
        await wait(3600);
        check(
          "the page that is come to after the last leaf is written on as the rest are, and is kept as the last of them",
          lined > unlined + 0.002 &&
            inked(lastPage).length === 1 &&
            inked(lastPage)[0]!.ops.length === 1 &&
            inked(lastPage + 1).length === 0,
          `${said(unlined)} pencil before, ${said(lined)} after; ${inked(lastPage).length} hand kept on page ${lastPage}`,
        );
        await things.escape();
        await wait(3200);
        check(
          "Escape shuts the book, and the camera is back in the room",
          !(await marked(things)).includes("rm-away") && (await things.state()).room,
        );
      }
    }
    check("no errors were logged", things.errors.length === 0, things.errors.join(" | "));
  } finally {
    await things.close();
  }

  // ------------------------------------------------------------------- a phone
  console.log("\nOn a phone");
  // A phone, as near as a browser on a desk can be made into one: its size, its fingers, and no way
  // of drawing a page into a canvas, which is how it is in every browser but the newest of Chrome's
  // kind. The page is then shown in the room the other way: as itself, tilted into place over a
  // canvas that holds only the room.
  const phone = await Page.launch(3, 390, 844, ["--disable-features=CanvasDrawElement"]);
  try {
    const [w, h] = [390, 844];
    await phone.browser.send("Emulation.setDeviceMetricsOverride", {
      width: w,
      height: h,
      deviceScaleFactor: 3,
      mobile: true,
    });
    await phone.browser.send("Emulation.setTouchEmulationEnabled", {
      enabled: true,
      maxTouchPoints: 5,
    });
    await phone.open("/");
    const html = await phone.eval<string>(`document.body.innerHTML`);
    const viewportTags = () =>
      phone.eval<string>(`Array.from(
      document.querySelectorAll('meta[name="viewport"], meta[name="theme-color"]'),
      tag => tag.outerHTML).join("")`);
    const originalViewport = await viewportTags();
    const touch = (type: string, points: { x: number; y: number; id: number }[]) =>
      phone.browser.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    const tap = async (x: number, y: number) => {
      await touch("touchStart", [{ x, y, id: 1 }]);
      await wait(60);
      await touch("touchEnd", []);
    };
    /**
     * Two fingers, put down one after the other as fingers are, and moved: from one pair of places
     * to another.
     */
    const two = async (
      from: [number, number, number, number],
      to: [number, number, number, number],
      count = 20,
    ) => {
      await touch("touchStart", [{ x: from[0], y: from[1], id: 1 }]);
      await wait(30);
      await touch("touchStart", [
        { x: from[0], y: from[1], id: 1 },
        { x: from[2], y: from[3], id: 2 },
      ]);
      await wait(30);
      for (let i = 1; i <= count; i++) {
        const k = i / count;
        const at = (n: number) => from[n]! + (to[n]! - from[n]!) * k;
        await touch("touchMove", [
          { x: at(0), y: at(1), id: 1 },
          { x: at(2), y: at(3), id: 2 },
        ]);
        await wait(16);
      }
      await touch("touchEnd", [{ x: to[0], y: to[1], id: 1 }]);
      await wait(20);
      await touch("touchEnd", []);
    };
    const together = () => two([80, 190, 310, 660], [175, 400, 215, 440]);
    const apart = () => two([175, 400, 215, 440], [60, 160, 330, 690]);
    const stage = () =>
      phone.eval<{
        marks: string[];
        site: number[] | null;
        laid: boolean;
      }>(`(() => { const root = document.querySelector(".rm-canvas"), site = document.querySelector(".rm-site"), r = site && site.getBoundingClientRect();
      return { marks: [...(root?.classList ?? [])], site: r && [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10), laid: !!document.querySelector("div.rm-tilted > canvas.rm-scene") && !!document.querySelector(".rm-opening > .rm-glass > .rm-desk .rm-site") }; })()`);

    // A little way, and let go there: fingers can leave the camera anywhere.
    await two([95, 250, 295, 600], [135, 320, 255, 530]);
    await wait(1600);
    let on = await stage();
    await phone.shot("phone-drawn-back");
    check(
      "two fingers drawn together draw back from the page, which is shown as itself, tilted over a canvas that holds the room",
      on.marks.includes("rm-tilted") &&
        !on.marks.includes("rm-distant") &&
        on.laid &&
        !!on.site &&
        on.site[2]! < w * 0.9 &&
        on.site[2]! > w * 0.2,
      JSON.stringify(on),
    );
    await together();
    await wait(2400);
    on = await stage();
    const lit = exposure(await phone.shot("phone-room"));
    check(
      "pinching through to the room counts one open and one room view",
      await phone.eval(`
      ['scene_requested', 'scene_opened', 'scene_room_viewed'].every(name => window.vaq.filter(([type, event]) =>
        type === 'event' && event.name === name && event.data.method === 'pinch').length === 1)`),
    );
    check(
      "and on into the room, which is lit as it is on a desk",
      on.marks.includes("rm-room") &&
        on.marks.includes("rm-distant") &&
        lit.mean > 0.05 &&
        lit.mean < 0.35 &&
        lit.dark < 0.4,
      `${JSON.stringify(on.site)}, mean ${lit.mean.toFixed(3)}, ${(lit.dark * 100).toFixed(0)}% black`,
    );
    const across = on.site!;

    // A mobile browser can retract its controls without issuing a window resize. Emulate only
    // that visual viewport change and check both the CSS box and the WebGL drawing buffer.
    const fillsViewport = await phone.eval<boolean>(`(() => {
      const viewport = window.visualViewport;
      const surface = document.querySelector('.rm-tilted');
      const scene = surface.querySelector('.rm-scene');
      const fills = height => surface.getBoundingClientRect().height === height &&
        scene.height === Math.round(height * devicePixelRatio);
      const originalHeight = surface.getBoundingClientRect().height;
      const expanded = innerHeight + 64;
      try {
        Object.defineProperty(viewport, 'height', {configurable: true, value: expanded});
        viewport.dispatchEvent(new Event('resize'));
        if (!fills(expanded)) return false;
      } finally {
        delete viewport.height;
        viewport.dispatchEvent(new Event('resize'));
      }
      const backdrop = getComputedStyle(document.documentElement).backgroundColor;
      return fills(originalHeight) && backdrop === 'rgb(3, 4, 9)' &&
        document.querySelector('meta[name="theme-color"]').content === backdrop &&
        document.querySelector('meta[name="viewport"]').content.includes('viewport-fit=cover');
    })()`);
    check("the room fills the space exposed by retracting mobile toolbars", fillsViewport);

    // The handheld, which lies where the room's own view of things has it (see `over` in flight.ts,
    // and `lay` in stage/stage.ts).
    const layout = solveLayout(w, h, 3, 0);
    const lying = project(
      seen(
        poseAt(layout, layout.far + ROOM_SPAN, w, h, { look: { yaw: 0, pitch: 0, pan: 0 } }),
        w,
        h,
        HANDHELD.onFace(0, 0, 0.002),
        [1, 0, 0],
        [0, 0, 1],
      ),
      0,
      0,
    );
    const wide = fitted(0.96 * Math.min(w, (h * 10) / 9), 3).width / 3;
    const overIt = seen(over(w, h, 1, wide), w, h, HANDHELD.onFace(0, 0, 0.002), HANDHELD.right, [
      -HANDHELD.top[0],
      0,
      -HANDHELD.top[2],
    ]);
    const its = ([x, y]: readonly [number, number]) => project(overIt, x, -y);
    const face = () =>
      phone.eval<{
        says: string;
        opacity: string;
        box: number[];
        px: number[];
      } | null>(`(() => { const f = document.querySelector(".rm-held > canvas"); if (!f) return null;
      const r = f.getBoundingClientRect(); return { says: f.textContent ?? "", opacity: f.style.opacity, box: [r.x, r.y, r.width, r.height], px: [f.width, f.height] }; })()`);
    await tap(lying[0], lying[1]);
    await wait(3600);
    on = await stage();
    await phone.shot("phone-handheld");
    check(
      "a tap on the handheld picks it up",
      on.marks.includes("rm-away") && on.marks.includes("rm-near"),
      `tapped at ${lying.map(Math.round).join()}: ${on.marks.join(" ")}`,
    );
    await tap(...its(HANDHELD.a));
    await wait(1200);
    check(
      "its buttons are pressed with a finger: A begins a run",
      (await phone.eval<number>(`(localStorage.getItem("room.slay.save") ?? "").length`)) > 1000,
    );
    await tap(...its(HANDHELD.screen.at));
    await wait(2400);
    const shown = await face();
    await phone.shot("phone-screen");
    check(
      "and a tap on its screen goes to it, where the game has the least it will print in, a pixel of it to a pixel of the screen",
      !!shown &&
        shown.opacity === "1" &&
        shown.says.includes("NEOW") &&
        shown.says.split("\n")[0]!.length === 80 &&
        Math.abs(shown.px[0]! / 3 - shown.box[2]!) < 0.01 &&
        shown.box[2]! > w * 0.9,
      JSON.stringify(shown && [shown.px, shown.box, shown.says.split("\n")[0]!.length]),
    );
    await together();
    await wait(1800);
    const drawn = (await face()) === null && (await stage()).marks.includes("rm-near");
    await together();
    await wait(3200);
    on = await stage();
    check(
      "two fingers drawn together draw back to the whole of it, and again put it down",
      drawn && !on.marks.includes("rm-away") && on.marks.includes("rm-room"),
      on.marks.join(" "),
    );

    // The visitors' book: which in a window this narrow is too small to write in from over the
    // whole of it.
    {
      const shut = project(
        seen(
          poseAt(layout, layout.far + ROOM_SPAN, w, h, { look: { yaw: 0, pitch: 0, pan: 0 } }),
          w,
          h,
          NOTEBOOK.onDesk(NOTEBOOK.wide / 2, 0, NOTEBOOK.thick),
          [1, 0, 0],
          [0, 0, 1],
        ),
        0,
        0,
      );
      const from = (near: number) =>
        seen(
          reading(w, h, near, 1),
          w,
          h,
          NOTEBOOK.onDesk(0, 0, NOTEBOOK.thick),
          NOTEBOOK.right,
          NOTEBOOK.top,
        );
      const lines = () =>
        unkept(bookcase.pages.get(0)).entries.reduce(
          (sum, entry) => sum + entry.ops.filter((op) => op.t === "p").length,
          0,
        );
      const before = lines();
      await tap(shut[0], shut[1]);
      await wait(5400);
      on = await stage();
      check(
        "a tap on the visitors' book opens it",
        on.marks.includes("rm-away") && on.marks.includes("rm-near"),
        `tapped at ${shut.map(Math.round).join()}: ${on.marks.join(" ")}`,
      );
      // A finger drawn across a page from up here writes nothing: it is a press on the page, and
      // goes nearer.
      const far = project(from(1), NOTEBOOK.wide * 0.5, 0.02);
      await tap(far[0], far[1]);
      await wait(1800);
      const [ax, ay] = project(from(0), NOTEBOOK.wide * 0.25, -0.03);
      const [bx, by] = project(from(0), NOTEBOOK.wide * 0.75, -0.04);
      await touch("touchStart", [{ x: ax, y: ay, id: 1 }]);
      for (let i = 1; i <= 20; i++) {
        await touch("touchMove", [
          { x: ax + ((bx - ax) * i) / 20, y: ay + ((by - ay) * i) / 20, id: 1 },
        ]);
        await wait(16);
      }
      await touch("touchEnd", []);
      await phone.shot("phone-book");
      await wait(3600);
      check(
        "a tap on a page goes nearer it, and a finger writes on it there",
        lines() === before + 1,
        `${before} lines kept before, ${lines()} after`,
      );
      // The inside of the cover has a word on it to whoever opens the book, and what they should
      // know before they write in it: which is small from over the whole book, and is gone nearer
      // as a page is. How much of the picture is brown card says how near it is.
      const card = async (name?: string) => {
        const { data, width, height } = await phone.shot(name);
        let brown = 0;
        // Brown card is a good deal redder than it is blue: more so than the desk is, in its lamp's
        // light.
        for (let i = 0; i < data.length; i += 4) {
          if (data[i]! > 150 && data[i]! - data[i + 2]! > 95) {
            brown++;
          }
        }
        return brown / (width * height);
      };
      const edge = project(from(0), -0.008, 0.02);
      const lid = project(from(1), -NOTEBOOK.wide * 0.5, 0.02);
      await tap(edge[0], edge[1]);
      await wait(2200);
      const beside = await card("phone-book-cover");
      await together();
      await wait(1800);
      const afar = await card();
      await tap(lid[0], lid[1]);
      await wait(2200);
      const read = await card();
      check(
        "the inside of its cover is gone nearer as a page is, from the page beside it and from over the whole book, to be read",
        beside > 0.18 && read > 0.18 && afar < 0.1 && (await stage()).marks.includes("rm-near"),
        `brown card is ${(beside * 100).toFixed(0)}% of the picture from beside it, ${(afar * 100).toFixed(0)}% from over the book, ${(read * 100).toFixed(0)}% from nearer`,
      );
      await together();
      await wait(1600);
      const whole = (await stage()).marks.includes("rm-near");
      await together();
      await wait(3200);
      on = await stage();
      check(
        "two fingers drawn together draw back to the whole of it, and again shut it",
        whole && !on.marks.includes("rm-away") && on.marks.includes("rm-room"),
        on.marks.join(" "),
      );
    }

    // From across the room a tap on the monitor walks up to it; and fingers spread come back to the
    // page.
    await tap(on.site![0]! + on.site![2]! / 2, on.site![1]! + on.site![3]! / 2);
    await wait(2200);
    on = await stage();
    check(
      "a tap on the monitor walks up to it",
      !on.marks.includes("rm-room") && on.site![2]! > across[2]! * 2,
      JSON.stringify(on.site),
    );
    await together();
    await wait(2400);
    const back = (await stage()).site!;
    await touch("touchStart", [{ x: 300, y: 700, id: 1 }]);
    for (let i = 1; i <= 12; i++) {
      await touch("touchMove", [{ x: 300 - i * 6, y: 700, id: 1 }]);
      await wait(16);
    }
    await touch("touchEnd", []);
    await wait(900);
    on = await stage();
    check(
      "one finger on the room turns the view",
      on.marks.includes("rm-room") && Math.abs(on.site![0]! - back[0]!) > 4,
      `${back[0]} -> ${on.site![0]}`,
    );
    for (let i = 0; i < 4 && (await stage()).marks.length; i++) {
      await apart();
      await wait(1500);
    }
    check(
      "and fingers spread come back to the page, which is as it was",
      (await stage()).marks.length === 0 &&
        (await phone.eval<string>(`document.body.innerHTML`)) === html &&
        (await viewportTags()) === originalViewport,
    );
    await phone.eval(`scrollTo(0, document.documentElement.scrollHeight)`);
    await phone.browser.frames(3);
    const cue = await phone.eval<{ fits: boolean; x: number; y: number }>(`(() => {
      const hint = document.querySelector('.room-scroll-cue');
      const label = hint.firstElementChild.getBoundingClientRect();
      const arrow = hint.lastElementChild.getBoundingClientRect();
      const links = [...document.querySelectorAll('footer a')];
      const lastLinkBottom = Math.max(...links.map(link => link.getBoundingClientRect().bottom));
      return { fits: label.top > lastLinkBottom + 16 && arrow.top >= label.bottom &&
        arrow.bottom <= innerHeight - 16 && !document.querySelector('[data-room-out]').getClientRects().length,
        x: label.left + label.width / 2, y: label.top + label.height / 2 };
    })()`);
    check(
      "Keep scrolling sits below the links with room for the arrow above the screen edge",
      cue.fits,
    );
    await touch("touchStart", [{ x: cue.x, y: cue.y, id: 1 }]);
    for (let i = 1; i <= 16; i++) {
      await touch("touchMove", [{ x: cue.x, y: cue.y - i * 10, id: 1 }]);
      await wait(16);
    }
    await touch("touchEnd", []);
    await wait(1500);
    check("continuing to scroll from the mobile cue enters the room", (await stage()).laid);
    check("no errors were logged", phone.errors.length === 0, phone.errors.join(" | "));
  } finally {
    await phone.close();
  }

  // ------------------------------------------------- other device pixel ratios
  for (const dpr of [1, 1.25, 1.5]) {
    console.log(`\nAt ${dpr}x`);
    const other = await Page.launch(dpr, 1280, 800);
    try {
      await other.open("/");
      const before = await other.shot();
      const frames = await record(other, async () => {
        await other.browser.wheel(600, 400, 0.002, MOD.ctrl);
        await other.settle();
      });
      const worst = worstOf(frames);
      check(
        "entering and leaving cannot be seen",
        frames.length > 4 && worst.fraction < 2e-5,
        `${frames.length} frames, worst ${worst.differing} px`,
      );
      await pause();
      const scrolled = await record(other, async () => {
        await other.browser.wheel(600, 400, 0.02);
        await other.settle();
      });
      const byScroll = worstOf(scrolled);
      check(
        "nor when it is scrolling that asks",
        scrolled.length > 4 && byScroll.fraction < 2e-5,
        `${scrolled.length} frames, worst ${byScroll.differing} px`,
      );
      // The keyboard shortcut is declined at ratios a Mac display never has, so pinch instead.
      await pause();
      await other.browser.send("Input.synthesizePinchGesture", {
        x: 600,
        y: 400,
        scaleFactor: 0.3,
        relativeSpeed: 600,
        gestureSourceType: "mouse",
      });
      const out = await other.settle();
      await other.shot(`pinched-${dpr}x`);
      await other.escape();
      const back = await other.settle();
      check(
        "a pinch reaches past the monitor, and the round trip restores the page exactly",
        out.canvas &&
          !!out.site &&
          out.site[2] < 1280 * 0.75 &&
          !back.canvas &&
          diffImages(before, await other.shot()).differing === 0,
        JSON.stringify(out.site),
      );
      check("no errors were logged", other.errors.length === 0, other.errors.join(" | "));
    } finally {
      await other.close();
    }
  }

  // ------------------------------------------------- a browser that has not been pressed
  console.log("\nBefore anything has been pressed");
  // A browser lets a page make no sound until its visitor has pressed a key or a button on it. One
  // without a window does not insist on that, so this one is told to, as the ones people use do;
  // and nothing that is asked of the page here counts as a press.
  const untouched = await Page.launch(2, 1440, 900, [
    "--autoplay-policy=document-user-activation-required",
  ]);
  untouched.browser.gesture = false;
  try {
    const sound = () =>
      untouched.eval<{
        made: string[];
        took: number[];
        sent: boolean;
        pressed: boolean;
      }>(`({ made: __audio.map((audio) => audio.state), took: __audio.map((audio) => audio.took),
      sent: performance.getEntriesByType("resource").some((entry) => ["music", "rain"].some((name) => new URL(entry.name).pathname.startsWith("/audio/" + name + "."))), pressed: navigator.userActivation.hasBeenActive })`);
    const complaints = () =>
      untouched.notices.filter((notice) => /AudioContext|autoplay|play\(\)/i.test(notice));
    await untouched.open("/");
    await swipe(untouched, 150);
    const out = await untouched.settle();
    await new Promise((resolve) => setTimeout(resolve, 600));
    const silent = await sound();
    // The click of the speakers' switch is another matter: it is sent for at once, to be there for
    // the first press.
    check(
      "scrolled into before anything has been pressed, the room keeps quiet: it asks the browser for nothing to play, and is told off for nothing",
      out.canvas &&
        !silent.pressed &&
        silent.made.length === 0 &&
        !silent.sent &&
        complaints().length === 0,
      `${JSON.stringify(silent)} ${complaints().join(" | ")}`,
    );
    // A press on the desktop, in the space under its shortcuts.
    await untouched.browser.click(166, 684);
    await new Promise((resolve) => setTimeout(resolve, 900));
    const loud = await sound();
    check(
      "and is heard from the first press",
      loud.pressed && loud.made.join() === "running" && loud.sent && complaints().length === 0,
      `${JSON.stringify(loud.made)} ${complaints().join(" | ")}`,
    );
    // The browser was told to get ready for this when the room was built. One that had not been
    // keeps the page waiting for four frames or more, the first time it is asked.
    check(
      "which keeps nothing waiting, the browser having been told to be ready",
      loud.took.length === 1 && loud.took[0]! < 25,
      `${loud.took[0]?.toFixed(1)} ms`,
    );
    check("no errors were logged", untouched.errors.length === 0, untouched.errors.join(" | "));
  } finally {
    await untouched.close();
  }
} finally {
  clearTimeout(watchdog);
  await server.stop(true);
}

console.log(
  failures ? `\n${failures} check${failures === 1 ? "" : "s"} failed` : "\nAll checks passed",
);
process.exit(failures ? 1 : 0);
