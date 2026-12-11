import { describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  FOV,
  ROOM_SPAN,
  ROOM_VIEW,
  invert,
  magnification,
  poseAt,
  project,
  projectedByCamera,
  unseen,
} from "../src/room/camera.ts";
import {
  CHROME,
  INSET,
  SCROLLBAR,
  crtStrength,
  placeWindow,
  solveLayout,
  viewAt,
} from "../src/room/layout.ts";
import { planRaster, planWhole, type RasterOptions } from "../src/room/raster.ts";
import { Zoom, landing } from "../src/room/zoom.ts";
import { buildRoom, withGate } from "../src/room/build.ts";
import { atDefaultZoom, drawnInSoftware, isPinch } from "../src/room/guard.ts";

const VIEWPORTS: [number, number, number][] = [
  [1440, 900, 2],
  [1920, 1080, 1],
  [1280, 720, 1.25],
  [1536, 864, 1.5],
  [2560, 1080, 2],
  [390, 844, 3],
  [1024, 1366, 2],
  [3008, 1692, 2],
];
const whole = (value: number) => Math.abs(value - Math.round(value)) < 1e-6;

describe("desktop layout", () => {
  test.each(VIEWPORTS)(
    "a %dx%d viewport at %dx keeps its size inside a 4:3 desktop on whole device pixels",
    (w, h, dpr) => {
      const layout = solveLayout(w, h, dpr);
      const { unit, desk, window: win, site } = layout;
      expect(site.w).toBe(w);
      expect(site.h).toBe(h);
      expect(Math.abs(desk.w / desk.h - 4 / 3)).toBeLessThan(2 / (desk.h * dpr));
      for (const value of [unit, desk.w, desk.h, win.x, win.y, site.x, site.y]) {
        expect(whole(value * dpr)).toBe(true);
      }
      expect(unit * dpr).toBeGreaterThanOrEqual(1);

      // The window wraps the page with the chrome the stylesheet draws.
      expect(site.x - win.x).toBeCloseTo(INSET.side * unit, 6);
      expect(site.y - win.y).toBeCloseTo(INSET.top * unit, 6);
      expect(win.w).toBeCloseTo(w + 2 * INSET.side * unit, 6);
      expect(win.h).toBeCloseTo(h + (INSET.top + INSET.bottom) * unit, 6);

      // It clears the shortcuts on the left and the taskbar below.
      expect(win.x).toBeGreaterThanOrEqual(CHROME.shortcuts * unit - 1e-6);
      expect(win.x + win.w).toBeLessThanOrEqual(desk.w + 1e-6);
      expect(win.y).toBeGreaterThanOrEqual(0);
      expect(win.y + win.h).toBeLessThanOrEqual(desk.h - CHROME.taskbar * unit + 1e-6);
    },
  );

  test.each(VIEWPORTS)(
    "the camera starts on the page at 1:1 and ends with the monitor in frame (%dx%d at %dx)",
    (w, h, dpr) => {
      const layout = solveLayout(w, h, dpr);
      const page = viewAt(layout, 0, w, h);
      expect(page.scale).toBe(1);
      expect(page.x).toBeCloseTo(-layout.site.x, 9);
      expect(page.y).toBeCloseTo(-layout.site.y, 9);
      expect(crtStrength(layout, 0)).toBe(0);

      expect(layout.far).toBeGreaterThan(0.2);
      const far = viewAt(layout, layout.far, w, h);
      const left = far.x + far.scale * layout.monitor.x;
      const top = far.y + far.scale * layout.monitor.y;
      const right = left + far.scale * layout.monitor.w;
      const bottom = top + far.scale * layout.monitor.h;
      expect(left).toBeGreaterThanOrEqual(0);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(w);
      expect(bottom).toBeLessThanOrEqual(h);
      expect((left + right) / 2).toBeCloseTo(w / 2, 6);
      expect((top + bottom) / 2).toBeCloseTo(h / 2, 6);
      expect(crtStrength(layout, layout.far)).toBe(1);
    },
  );
});

describe("the screen and the browser window", () => {
  test.each(VIEWPORTS)(
    "the screen can fill a %dx%d viewport at %dx, on the way to the monitor",
    (w, h, dpr) => {
      const layout = solveLayout(w, h, dpr);
      expect(layout.screen).toBeGreaterThan(0.07);
      expect(layout.far - layout.screen).toBeGreaterThan(0.2);
      // At that stop the screen touches two opposite edges of the viewport and is centred between
      // the others.
      const view = viewAt(layout, layout.screen, w, h);
      const width = view.scale * layout.desk.w;
      const height = view.scale * layout.desk.h;
      expect(Math.min(w - width, h - height)).toBeCloseTo(0, 6);
      expect(width).toBeLessThanOrEqual(w + 1e-6);
      expect(height).toBeLessThanOrEqual(h + 1e-6);
      expect(view.x).toBeCloseTo((w - width) / 2, 6);
      expect(view.y).toBeCloseTo((h - height) / 2, 6);
    },
  );

  test.each(VIEWPORTS)(
    "a scrollbar beside the page leaves the page its full width (%dx%d at %dx)",
    (w, h, dpr) => {
      const plain = solveLayout(w, h, dpr);
      const layout = solveLayout(w, h, dpr, SCROLLBAR);
      expect(layout.site.w).toBe(w);
      expect(layout.site.h).toBe(h);
      expect(layout.scrollbar).toBeCloseTo(SCROLLBAR * layout.unit, 9);
      expect(whole(layout.scrollbar * dpr)).toBe(true);
      expect(layout.window.w).toBeCloseTo(w + 2 * INSET.side * layout.unit + layout.scrollbar, 6);
      expect(layout.window.x + layout.window.w).toBeLessThanOrEqual(layout.desk.w + 1e-6);
      expect(plain.scrollbar).toBe(0);
    },
  );

  test.each(VIEWPORTS)(
    "the browser window can be dragged, but never off the screen or off the pixel grid (%dx%d at %dx)",
    (w, h, dpr) => {
      const layout = solveLayout(w, h, dpr, SCROLLBAR);
      for (const [x, y] of [
        [0, 0],
        [-500, -500],
        [9999, 9999],
        [layout.window.x + 3.3, layout.window.y - 2.7],
      ] as const) {
        const moved = placeWindow(layout, x, y, dpr);
        for (const value of [moved.window.x, moved.window.y, moved.site.x, moved.site.y]) {
          expect(whole(value * dpr)).toBe(true);
        }
        expect(moved.window.x).toBeGreaterThanOrEqual(0);
        expect(moved.window.y).toBeGreaterThanOrEqual(0);
        expect(moved.window.x + moved.window.w).toBeLessThanOrEqual(layout.desk.w + 1e-6);
        expect(moved.window.y + moved.window.h).toBeLessThanOrEqual(
          layout.desk.h - CHROME.taskbar * layout.unit + 1e-6,
        );
        // The page keeps its place inside the window, so the camera still lands on it exactly.
        expect(moved.site.x - moved.window.x).toBeCloseTo(layout.site.x - layout.window.x, 9);
        expect(moved.site.y - moved.window.y).toBeCloseTo(layout.site.y - layout.window.y, 9);
        const page = viewAt(moved, 0, w, h);
        expect(page.x).toBeCloseTo(-moved.site.x, 9);
        expect(page.y).toBeCloseTo(-moved.site.y, 9);
      }
    },
  );
});

describe("camera", () => {
  const corners = (layout: ReturnType<typeof solveLayout>) =>
    [
      [0, 0],
      [layout.desk.w, 0],
      [0, layout.desk.h],
      [layout.desk.w, layout.desk.h],
      [layout.desk.w / 2, layout.desk.h / 2],
    ] as const;

  test.each(VIEWPORTS)(
    "facing the screen, the camera sees exactly the flat view (%dx%d at %dx)",
    (w, h, dpr) => {
      const layout = solveLayout(w, h, dpr);
      for (const u of [0, layout.screen, (layout.screen + layout.far) / 2, layout.far]) {
        const pose = poseAt(layout, u, w, h);
        expect(pose.flat).not.toBeNull();
        expect(pose.room).toBe(0);
        expect(pose.fov).toBe(FOV);
        const seen = projectedByCamera(pose, layout, w, h);
        for (const [x, y] of corners(layout)) {
          const flat = project(pose.toCanvas, x, y);
          const camera = project(seen, x, y);
          expect(camera[0]).toBeCloseTo(flat[0], 5);
          expect(camera[1]).toBeCloseTo(flat[1], 5);
        }
        expect(magnification(pose, layout)).toBeCloseTo(Math.exp(-u), 9);
      }
    },
  );

  test("it leaves the monitor smoothly and ends at the view of the room", () => {
    const [w, h, dpr] = [1440, 900, 2];
    const layout = solveLayout(w, h, dpr);
    const at = poseAt(layout, layout.far, w, h);
    const just = poseAt(layout, layout.far + 1e-6, w, h);
    expect(just.flat).toBeNull();
    for (const [x, y] of corners(layout)) {
      const a = project(at.toCanvas, x, y);
      const b = project(just.toCanvas, x, y);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.01);
    }
    const room = poseAt(layout, layout.far + ROOM_SPAN, w, h);
    expect(room.room).toBe(1);
    room.position.forEach((value, i) => expect(value).toBeCloseTo(ROOM_VIEW.position[i]!, 9));
    room.target.forEach((value, i) => expect(value).toBeCloseTo(ROOM_VIEW.target[i]!, 9));
    expect(room.fov).toBeGreaterThan(FOV);
    // From across the room the page is a small part of the picture.
    expect(magnification(room, layout)).toBeLessThan(magnification(at, layout) * 0.3);
  });

  test("looking around only takes effect once the room is in view", () => {
    const layout = solveLayout(1440, 900, 2);
    const look = { yaw: 0.5, pitch: 0.1 };
    const still = poseAt(layout, layout.far, 1440, 900, { look });
    expect(still.position).toEqual(poseAt(layout, layout.far, 1440, 900).position);
    const turned = poseAt(layout, layout.far + ROOM_SPAN, 1440, 900, { look });
    expect(Math.abs(turned.position[0] - ROOM_VIEW.position[0])).toBeGreaterThan(0.5);
    // Turning swings the camera round what it looks at, without changing how far away it is.
    const reach = (p: number[], t: number[]) =>
      Math.hypot(p[0]! - t[0]!, p[1]! - t[1]!, p[2]! - t[2]!);
    expect(reach(turned.position, turned.target)).toBeCloseTo(
      reach(ROOM_VIEW.position, ROOM_VIEW.target),
      9,
    );
  });

  test("a narrow window sees the room through a wider lens", () => {
    const fovAt = (w: number, h: number) => {
      const layout = solveLayout(w, h, 1);
      return poseAt(layout, layout.far + ROOM_SPAN, w, h).fov;
    };
    expect(fovAt(1600, 1000)).toBeCloseTo(fovAt(2400, 1000), 9);
    expect(fovAt(1000, 1000)).toBeGreaterThan(fovAt(1600, 1000));
    expect(fovAt(600, 1000)).toBeLessThanOrEqual((62 * Math.PI) / 180 + 1e-9);
  });

  test("a window too narrow to see the room from side to side can be turned further to look at it", () => {
    // A wide window loses nothing, and neither does one a little narrower, which is given a taller
    // view instead.
    for (const aspect of [2.4, 1.6, 1.5, 1.2]) {
      expect(unseen(aspect)).toBeCloseTo(0, 9);
    }
    // A phone held upright sees about half as far to either side.
    const [w, h] = [390, 844];
    const lost = unseen(w / h);
    expect(lost).toBeGreaterThan(0.25);
    expect(lost).toBeLessThan(0.35);
    expect(unseen(0.3)).toBeGreaterThan(lost);

    // Turned where it stands, the camera stays where it is and looks that much to its left.
    const layout = solveLayout(w, h, 3);
    const out = layout.far + ROOM_SPAN;
    const plain = poseAt(layout, out, w, h);
    const turned = poseAt(layout, out, w, h, { look: { yaw: 0, pitch: 0, pan: lost } });
    expect(turned.position).toEqual(plain.position);
    const ahead = (pose: typeof plain) => {
      const v = pose.target.map((value, i) => value - pose.position[i]!);
      const l = Math.hypot(v[0]!, v[2]!);
      return [v[0]! / l, v[2]! / l] as const;
    };
    const [ax, az] = ahead(plain);
    const [bx, bz] = ahead(turned);
    expect(Math.acos(ax * bx + az * bz)).toBeCloseTo(lost, 9);
    // Its right is (-az, ax), seen from above.
    expect(bx * -az + bz * ax).toBeLessThan(0);
    expect(turned.target[1] - turned.position[1]).toBeCloseTo(
      plain.target[1] - plain.position[1],
      9,
    );
    // The page goes with what it is on: it is to the right of where it was.
    const middle = [layout.desk.w / 2, layout.desk.h / 2] as const;
    expect(project(turned.toCanvas, ...middle)[0]).toBeGreaterThan(
      project(plain.toCanvas, ...middle)[0] + 50,
    );
    // Facing the screen, there is no turning it.
    expect(
      poseAt(layout, layout.far, w, h, { look: { yaw: 0, pitch: 0, pan: lost } }).target,
    ).toEqual(poseAt(layout, layout.far, w, h).target);
  });

  test("the bezel's opening is nearer the camera than the glass", () => {
    const layout = solveLayout(1440, 900, 2);
    const pose = poseAt(layout, layout.far, 1440, 900);
    const middle = [720, 450] as const;
    const onGlass = project(invert(pose.toCanvas), ...middle);
    const lip = project(pose.lipToCanvas, onGlass[0], onGlass[1]);
    expect(lip[0]).toBeCloseTo(middle[0], 6);
    expect(lip[1]).toBeCloseTo(middle[1], 6);
    // Away from the middle, the nearer plane is drawn a little larger.
    const glass = project(pose.toCanvas, 0, 0);
    const opening = project(pose.lipToCanvas, 0, 0);
    expect(opening[0]).toBeLessThan(glass[0]);
    expect(opening[1]).toBeLessThan(glass[1]);
  });
});

describe("zoom spring", () => {
  /** Runs frames until the spring rests, returning the seconds it took. */
  function run(zoom: Zoom, from = 0): number {
    let now = from;
    for (let i = 0; i < 2000; i++) {
      now += 1000 / 60;
      if (!zoom.tick(now, 1 / 60) && !zoom.gesturing) {
        return (now - from) / 1000;
      }
    }
    throw new Error("The spring never came to rest");
  }

  test("a slight zoom-out springs back to the page", () => {
    const zoom = new Zoom([0, 0.7]);
    zoom.nudge(0.04, 0);
    expect(zoom.target).toBeCloseTo(0.04, 9);
    run(zoom);
    expect(zoom.u).toBe(0);
    expect(zoom.settled).toBe(true);
  });

  test("a gesture tracks the fingers, rests where it stops, and snaps to a nearby stop", () => {
    const zoom = new Zoom([0, 0.7]);
    for (let i = 0; i < 10; i++) {
      zoom.nudge(0.03, i * 8);
    }
    expect(zoom.target).toBeCloseTo(0.3, 9);
    run(zoom, 80);
    expect(zoom.u).toBeCloseTo(0.3, 9);

    for (let i = 0; i < 12; i++) {
      zoom.nudge(0.03, 5000 + i * 8);
    }
    run(zoom, 5100);
    expect(zoom.u).toBe(0.7);
  });

  test("stretching past the last stop is resisted and released back to it", () => {
    const zoom = new Zoom([0, 0.7]);
    for (let i = 0; i < 40; i++) {
      zoom.nudge(0.1, i * 8);
    }
    expect(zoom.target).toBeGreaterThan(0.7);
    expect(zoom.target).toBeLessThan(0.83);
    run(zoom, 320);
    expect(zoom.u).toBe(0.7);
  });

  test("something can keep the camera from coming nearer than a stop, by any way in, until it lets go", () => {
    // As the monitor does while its display is switched off: there is then no page to come to.
    const zoom = new Zoom([0, 0.2, 0.6, 1.5]);
    zoom.step(1);
    run(zoom);
    expect(zoom.u).toBe(0.2);
    zoom.least = 0.6;
    expect(zoom.target).toBe(0.6);
    run(zoom, 2000);
    expect(zoom.u).toBe(0.6);
    expect(zoom.home).toBe(true);
    // A key, the key for the page, and a notch of a wheel all leave it where it is.
    zoom.step(-1);
    expect(zoom.target).toBe(0.6);
    zoom.reset();
    expect(zoom.target).toBe(0.6);
    zoom.pull(-0.3, 4000);
    expect(zoom.target).toBe(0.6);
    // A pinch can stretch a little nearer, as it can past the last stop, and is put back when it is
    // let go.
    for (let i = 0; i < 40; i++) {
      zoom.nudge(-0.05, 6000 + i * 8);
    }
    expect(zoom.target).toBeLessThan(0.6);
    expect(zoom.target).toBeGreaterThan(0.6 - 0.13);
    run(zoom, 6320);
    expect(zoom.u).toBe(0.6);
    // And so can fingers scrolling: which come to rest on a stop, and not on one nearer than that.
    for (let i = 0; i < 30; i++) {
      zoom.pull(-0.012, 9000 + i * 16, 9000 + i * 16);
    }
    run(zoom, 9480);
    expect(zoom.u).toBe(0.6);
    // Further out is as free as ever.
    zoom.step(1);
    expect(zoom.target).toBe(1.5);
    zoom.step(-1);
    expect(zoom.target).toBe(0.6);
    // Let go of, it goes where it is sent again.
    zoom.least = 0;
    expect(zoom.target).toBe(0.6);
    zoom.reset();
    run(zoom, 20000);
    expect(zoom.u).toBe(0);
  });

  test("keyboard steps move between stops, and the spring never overshoots the page", () => {
    const zoom = new Zoom([0, 0.7]);
    zoom.step(1);
    expect(run(zoom)).toBeLessThan(1.2);
    expect(zoom.u).toBe(0.7);
    zoom.step(1);
    expect(zoom.target).toBe(0.7);
    zoom.step(-1);
    let low = Infinity;
    for (let now = 0; zoom.tick(now, 1 / 60); now += 1000 / 60) {
      low = Math.min(low, zoom.u);
    }
    expect(low).toBeGreaterThanOrEqual(0);
    expect(zoom.u).toBe(0);
    zoom.step(1);
    zoom.reset();
    run(zoom);
    expect(zoom.u).toBe(0);
  });

  test("with the screen, the monitor and the room to stop at, each step goes one further", () => {
    const zoom = new Zoom([0, 0.3, 0.7, 1.65]);
    for (const stop of [0.3, 0.7, 1.65, 1.65]) {
      zoom.step(1);
      run(zoom);
      expect(zoom.u).toBe(stop);
    }
    // Two quick steps, the second before the first has got anywhere, still count as two.
    zoom.step(-1);
    zoom.step(-1);
    run(zoom);
    expect(zoom.u).toBe(0.3);
    zoom.setStops([0, 0.25, 0.6]);
    expect(zoom.target).toBe(0.25);
  });

  test("new stops keep a zoom that was resting on the last one", () => {
    const zoom = new Zoom([0, 0.7]);
    zoom.step(1);
    run(zoom);
    zoom.setStops([0, 0.5]);
    expect(zoom.target).toBe(0.5);
    run(zoom);
    expect(zoom.u).toBe(0.5);
  });
});

describe("scrolling the camera", () => {
  const STOPS = [0, 0.3, 0.7, 1.65];
  type Scroll = [ms: number, px: number][];

  /**
   * A swipe on a trackpad: fingers get up to `speed` pixels a second and lift after 140 ms, and the
   * trackpad carries on by itself from there, dying away as a trackpad does.
   */
  function swipe(speed: number, sign = 1): Scroll {
    const events: Scroll = [];
    const step = 1000 / 60;
    let t = 0;
    for (; t < 140; t += step) {
      events.push([t, (sign * speed * Math.min(1, (t + step) / 60) * step) / 1000]);
    }
    for (let k = 0; ; k++, t += step) {
      const px = (speed * Math.exp(-(k * step) / 300) * step) / 1000;
      if (px < 0.5) {
        return events;
      }
      events.push([t, (sign * Math.round(px * 10)) / 10]);
    }
  }

  /** Plays a scroll at 120 frames a second until the camera rests, and says how it went. */
  function play(zoom: Zoom, scroll: Scroll, from = 0) {
    let next = 0;
    let unled = Infinity;
    let rested = -1;
    let slowest = Infinity;
    let previous = zoom.u;
    const last = scroll[scroll.length - 1]![0];
    for (let frame = 0; frame < 1200 && rested < 0; frame++) {
      const now = frame * (1000 / 120);
      for (; next < scroll.length && scroll[next]![0] <= now; next++) {
        if (!zoom.pull(scroll[next]![1] * 0.001, from + scroll[next]![0]) && unled === Infinity) {
          unled = scroll[next]![0];
        }
      }
      const moving = zoom.tick(from + now, 1 / 120);
      const speed = Math.abs(zoom.u - previous) * 120;
      // The slowest it gets while it still has some way to go, once it is under way.
      if (frame > 12 && Math.abs(zoom.u - zoom.target) > 0.03) {
        slowest = Math.min(slowest, speed);
      }
      previous = zoom.u;
      if (!moving && !zoom.gesturing && next >= scroll.length) {
        rested = now;
      }
    }
    return { rest: zoom.u, unled, rested, last, slowest, until: from + Math.max(rested, last) };
  }

  test("a scroll that is let go comes to rest on a stop", () => {
    // Hardly moved: put back. Moved: on to the next stop, however little. Further: the nearer stop,
    // leaning the way it went.
    expect(landing(STOPS, 0, 0.04, true)).toBe(0);
    expect(landing(STOPS, 0, 0.08, true)).toBe(0.3);
    expect(landing(STOPS, 0, 0.42, true)).toBe(0.3);
    expect(landing(STOPS, 0, 0.46, true)).toBe(0.7);
    expect(landing(STOPS, 0.3, 0.2, false)).toBe(0);
    expect(landing(STOPS, 1.65, 1.2, false)).toBe(0.7);
    // Out a long way and most of the way back again: it is put back where it began, not sent on.
    expect(landing(STOPS, 0.3, 0.38, false)).toBe(0.3);
    // Nothing lies beyond the last stop, or before the page.
    expect(landing(STOPS, 1.65, 3, true)).toBe(1.65);
    expect(landing(STOPS, 0.3, -1, false)).toBe(0);
    // A camera left between stops by a pinch is put back there by a scroll that goes nowhere, and
    // taken to a stop by one that does.
    expect(landing(STOPS, 0.5, 0.52, true)).toBe(0.5);
    expect(landing(STOPS, 0.5, 0.6, true)).toBe(0.7);
  });

  test("the camera follows slow fingers, and falls onto a stop when they stop", () => {
    const zoom = new Zoom(STOPS);
    // 150 pixels a second for half a second.
    for (let i = 0; i < 30; i++) {
      expect(zoom.pull(0.0025, i * 16)).toBe(true);
      zoom.tick(i * 16, 0.016);
    }
    expect(zoom.gesturing).toBe(true);
    expect(zoom.target).toBeCloseTo(0.075, 9);
    expect(zoom.u).toBeGreaterThan(0.05);
    for (let now = 480; zoom.tick(now, 1 / 60) || zoom.gesturing; now += 1000 / 60) {
      expect(now).toBeLessThan(5000);
    }
    expect(zoom.u).toBe(0.3);

    // A touch too slight to have been meant is put back.
    const slight = new Zoom(STOPS);
    for (let i = 0; i < 10; i++) {
      slight.pull(0.003, i * 16);
    }
    for (let now = 160; slight.tick(now, 1 / 60) || slight.gesturing; now += 1000 / 60) {
      expect(now).toBeLessThan(5000);
    }
    expect(slight.u).toBe(0);
  });

  test("a finger on a screen is followed until it lifts, and the camera then falls onto a stop", () => {
    const zoom = new Zoom(STOPS);
    let now = 0;
    const lead = (du: number, events: number) => {
      for (let i = 0; i < events; i++) {
        now += 16;
        expect(zoom.pull(du, now, now, true)).toBe(true);
        zoom.tick(now, 0.016);
      }
    };
    const wait = (ms: number) => {
      for (const until = now + ms; now < until;) {
        now += 16;
        zoom.tick(now, 0.016);
      }
    };
    // However far it goes at once it is not a wheel's notch, which would send the camera on by
    // itself.
    lead(0.12, 1);
    expect(zoom.target).toBeCloseTo(0.12, 9);
    // Fast, then slowly, then held still for a second: the camera is where the finger has it all
    // the while, and does not take a finger that slows for a swipe let go of.
    lead(0.02, 6);
    lead(0.001, 30);
    expect(zoom.target).toBeCloseTo(0.27, 9);
    wait(1000);
    expect(zoom.gesturing).toBe(true);
    expect(zoom.u).toBeCloseTo(0.27, 3);
    // It goes on from there, not from anywhere new,
    lead(0.01, 20);
    expect(zoom.target).toBeCloseTo(0.47, 9);
    // and lifted, it falls to the stop it has got nearest, leaning the way it was going.
    zoom.drop();
    expect(zoom.gesturing).toBe(false);
    expect(zoom.target).toBe(0.7);
    wait(2000);
    expect(zoom.u).toBe(0.7);

    // A short push is a step on, and a short push back a step back.
    lead(0.004, 20);
    zoom.drop();
    expect(zoom.target).toBe(1.65);
    wait(2000);
    lead(-0.004, 20);
    zoom.drop();
    expect(zoom.target).toBe(0.7);
    wait(2000);
    // One too slight to have been meant is put back.
    lead(0.004, 8);
    zoom.drop();
    expect(zoom.target).toBe(0.7);

    // A finger that is never heard to lift is not waited for for ever.
    const lost = new Zoom(STOPS);
    lost.pull(0.2, 0, 0, true);
    for (let at = 16; at < 5000; at += 16) {
      lost.tick(at, 0.016);
    }
    expect(lost.gesturing).toBe(false);
    expect(lost.u).toBe(0.3);
  });

  test("two fingers on a screen hold the camera until they lift", () => {
    const zoom = new Zoom(STOPS);
    for (let i = 0; i < 10; i++) {
      zoom.nudge(0.05, i * 16, true);
    }
    for (let now = 160; now < 1200; now += 16) {
      zoom.tick(now, 0.016);
    }
    expect(zoom.gesturing).toBe(true);
    zoom.drop();
    expect(zoom.gesturing).toBe(false);
    // It is left where they left it, as after any pinch; and lifting them again changes nothing.
    expect(zoom.target).toBeCloseTo(0.5, 9);
    zoom.drop();
    expect(zoom.target).toBeCloseTo(0.5, 9);
    // A trackpad's pinch says nothing when it ends, and is taken to have ended when it stops.
    const pad = new Zoom(STOPS);
    for (let i = 0; i < 10; i++) {
      pad.nudge(0.05, i * 16);
    }
    pad.tick(160, 0.016);
    expect(pad.gesturing).toBe(true);
    pad.tick(400, 0.016);
    expect(pad.gesturing).toBe(false);
  });

  test.each([
    [300, 0.3],
    [600, 0.3],
    [1600, 0.7],
    [4000, 1.65],
  ])(
    "a swipe thrown at %d pixels a second is not waited out: the camera goes straight to where it leads",
    (speed, stop) => {
      const result = play(new Zoom(STOPS), swipe(speed));
      expect(result.rest).toBe(stop);
      // The trackpad is still sending the scroll long after the camera has stopped following it,
      expect(result.unled).toBeLessThan(450);
      expect(result.last).toBeGreaterThan(result.unled + 400);
      // and the camera gets there without ever stopping to wait for it.
      expect(result.slowest).toBeGreaterThan(0.05);
      expect(result.rested).toBeLessThan(result.last + 300);
    },
  );

  test("a second swipe, made while the first is still dying away, takes the camera a stop further", () => {
    const zoom = new Zoom(STOPS);
    const first = swipe(700).filter(([ms]) => ms < 600);
    const second = swipe(700).map(([ms, px]) => [ms + 620, px] as [number, number]);
    expect(play(new Zoom(STOPS), swipe(700)).rest).toBe(0.3);
    expect(play(zoom, [...first, ...second]).rest).toBe(0.7);
  });

  test("fingers that slow down without leaving the trackpad are followed again", () => {
    // Fast for a moment, then steadily at 360 pixels a second for a second more: further than a
    // throw of that start would go.
    const zoom = new Zoom(STOPS);
    const scroll: Scroll = Array.from({ length: 72 }, (_, i) => [i * 16.7, i < 12 ? 14 : 6]);
    expect(play(zoom, scroll).rest).toBe(0.7);
  });

  test("a wheel that turns in notches takes a stop at each notch, and one for a few together", () => {
    const zoom = new Zoom(STOPS);
    let at = 0;
    for (const stop of [0.3, 0.7, 1.65, 1.65]) {
      const result = play(zoom, [[0, 100]], at);
      // A notch is not followed and then let go: the camera sets off for the stop at once.
      expect(zoom.gesturing).toBe(false);
      expect(result.rest).toBe(stop);
      at = result.until + 400;
    }
    for (const stop of [0.7, 0.3, 0]) {
      expect(play(zoom, [[0, -100]], at).rest).toBe(stop);
      at += 2000;
    }
    // Three notches one after another are one turn of the wheel, and go as far as that many pixels
    // would.
    expect(
      play(
        zoom,
        [
          [0, 100],
          [60, 100],
          [120, 100],
        ],
        at,
      ).rest,
    ).toBe(0.3);
    expect(
      play(
        zoom,
        [
          [0, 100],
          [60, 100],
          [120, 100],
          [180, 100],
          [240, 100],
        ],
        at + 2000,
      ).rest,
    ).toBe(0.7);
    expect(
      play(
        zoom,
        [
          [0, 100],
          [60, 100],
          [120, 100],
          [180, 100],
          [240, 100],
        ],
        at + 4000,
      ).rest,
    ).toBe(1.65);
  });

  test("scrolling back arrives at the page, and says when there is no further in to go", () => {
    const zoom = new Zoom(STOPS);
    play(zoom, [[0, 100]]);
    expect(zoom.home).toBe(false);
    // Slowly back in, past the page: the camera is home once the scroll has covered the way there.
    let now = 5000;
    let homeAt = -1;
    for (let i = 0; i < 40; i++, now += 16) {
      zoom.pull(-0.012, now);
      zoom.tick(now, 0.016);
      if (zoom.home && homeAt < 0) {
        homeAt = i;
      }
    }
    expect(homeAt).toBe(24);
    expect(zoom.target).toBe(0);
    for (; zoom.tick(now, 1 / 60) || zoom.gesturing; now += 1000 / 60) {
      expect(now).toBeLessThan(9000);
    }
    expect(zoom.u).toBe(0);

    // Thrown back in: the camera makes for the page at once, but the scroll is only spent when it
    // has run that far.
    const thrown = new Zoom(STOPS);
    play(thrown, [[0, 100]]);
    const back = swipe(900, -1);
    let spent = -1;
    for (let frame = 0, next = 0; frame < 600; frame++) {
      const at = 9000 + frame * (1000 / 120);
      for (; next < back.length && back[next]![0] <= frame * (1000 / 120); next++) {
        thrown.pull(back[next]![1] * 0.001, 9000 + back[next]![0]);
        if (thrown.home && spent < 0) {
          spent = back.slice(0, next + 1).reduce((sum, [, px]) => sum - px, 0);
        }
      }
      thrown.tick(at, 1 / 120);
    }
    expect(thrown.u).toBe(0);
    expect(spent).toBeGreaterThanOrEqual(300);
    expect(spent).toBeLessThan(330);
  });

  test("a pinch is still let go wherever it is, after a scroll as before one", () => {
    const zoom = new Zoom(STOPS);
    play(zoom, [[0, 100]]);
    for (let i = 0; i < 10; i++) {
      zoom.nudge(0.02, 5000 + i * 8);
    }
    for (let now = 5080; zoom.tick(now, 1 / 60) || zoom.gesturing; now += 1000 / 60) {
      expect(now).toBeLessThan(9000);
    }
    expect(zoom.u).toBeCloseTo(0.5, 9);
  });
});

describe("raster plan", () => {
  const options = (
    w: number,
    h: number,
    dpr: number,
    extra: Partial<RasterOptions> = {},
  ): RasterOptions => ({
    viewW: w,
    viewH: h,
    dpr,
    desk: solveLayout(w, h, dpr).desk,
    settled: true,
    zoomingIn: false,
    maxPixels: w * h * dpr * dpr * 2.4,
    maxSize: 16384,
    ...extra,
  });

  test.each(VIEWPORTS)(
    "at rest on the page the texture is the page, texel for pixel (%dx%d at %dx)",
    (w, h, dpr) => {
      const layout = solveLayout(w, h, dpr);
      const raster = planRaster(viewAt(layout, 0, w, h), options(w, h, dpr), null);
      expect(raster.exact).toBe(true);
      expect(raster.scale).toBe(dpr);
      expect([raster.ox, raster.oy]).toEqual([0, 0]);
      expect(raster.width).toBe(Math.round(w * dpr));
      expect(raster.height).toBe(Math.round(h * dpr));
      expect(raster.x).toBeCloseTo(layout.site.x, 9);
      expect(raster.y).toBeCloseTo(layout.site.y, 9);
    },
  );

  test("seen at an angle the whole desktop is drawn, at the size it is seen at: and at some size, whatever that is said to be", () => {
    const [w, h, dpr] = [1440, 900, 2];
    const given = options(w, h, dpr, { settled: false });
    const { desk } = given;
    const half = planWhole(0.5, given, null);
    expect(half.exact).toBe(false);
    expect([half.x, half.y]).toEqual([0, 0]);
    expect(half.scale).toBeCloseTo(0.5 * dpr * 1.1, 9);
    expect(half.w).toBeGreaterThanOrEqual(desk.w);
    expect(half.h).toBeGreaterThanOrEqual(desk.h);
    // It is kept until the camera has moved a fair way, and never drawn finer than the screen is.
    expect(planWhole(0.52, given, half)).toBe(half);
    expect(planWhole(0.9, given, half)).not.toBe(half);
    expect(planWhole(40, given, null).scale).toBeLessThanOrEqual(dpr);
    // A desktop that is behind the camera, or beside it, is seen at no size, or at one there is no
    // number for.
    for (const size of [0, -1, NaN, Infinity]) {
      const raster = planWhole(size, given, null);
      for (const value of [raster.w, raster.h, raster.scale]) {
        expect(Number.isFinite(value)).toBe(true);
        expect(value).toBeGreaterThan(0);
      }
      for (const value of [raster.width, raster.height]) {
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(1);
      }
    }
  });

  test("at rest further out it covers the visible desktop on the device pixel grid", () => {
    const [w, h, dpr] = [1440, 900, 2];
    const layout = solveLayout(w, h, dpr);
    const view = viewAt(layout, layout.far, w, h);
    const raster = planRaster(view, options(w, h, dpr), null);
    expect(raster.exact).toBe(true);
    expect(raster.x).toBeLessThanOrEqual(1e-6);
    expect(raster.x + raster.w).toBeGreaterThanOrEqual(layout.desk.w - 1e-6);
    expect(raster.scale).toBeCloseTo(view.scale * dpr, 12);
    // Texel (0, 0) lands exactly on device pixel (ox, oy).
    expect(view.x * dpr + raster.x * raster.scale).toBeCloseTo(raster.ox, 6);
    expect(view.y * dpr + raster.y * raster.scale).toBeCloseTo(raster.oy, 6);
    expect(planRaster(view, options(w, h, dpr), raster)).toBe(raster);
  });

  test("in motion one texture serves many frames and stays within its budget", () => {
    const [w, h, dpr] = [2560, 1080, 2];
    const layout = solveLayout(w, h, dpr);
    const moving = options(w, h, dpr, { settled: false });
    let raster = planRaster(viewAt(layout, 0.02, w, h), moving, null);
    const first = raster;
    let plans = 1;
    for (let u = 0.02; u < layout.far; u += 0.004) {
      const view = viewAt(layout, u, w, h);
      const next = planRaster(view, moving, raster);
      if (next !== raster) {
        plans++;
      }
      raster = next;
      expect(raster.width * raster.height).toBeLessThanOrEqual(moving.maxPixels * 1.01);
      // Everything on screen is in the texture, at no less than 98% of display resolution.
      const x0 = Math.max(0, -view.x / view.scale);
      const x1 = Math.min(layout.desk.w, (w - view.x) / view.scale);
      expect(raster.x).toBeLessThanOrEqual(x0 + 1);
      expect(raster.x + raster.w).toBeGreaterThanOrEqual(x1 - 1);
      expect(raster.scale).toBeGreaterThanOrEqual(view.scale * dpr * 0.98 - 1e-9);
    }
    expect(first.exact).toBe(false);
    expect(plans).toBeLessThan(12);
  });

  test.each(VIEWPORTS)(
    "a page that has barely begun to move is still drawn at its own size (%dx%d at %dx)",
    (w, h, dpr) => {
      const layout = solveLayout(w, h, dpr);
      const moving = options(w, h, dpr, { settled: false });
      // The first frames of a zoom-out, and the last of a zoom back in.
      for (const u of [0.00002, 0.0003, 0.004, 0.015]) {
        for (const zoomingIn of [false, true]) {
          const raster = planRaster(viewAt(layout, u, w, h), { ...moving, zoomingIn }, null);
          expect(raster.scale).toBe(dpr);
          // The rectangle drawn starts and ends on whole pixels of the page, so nothing in it is
          // resampled.
          expect(raster.x * dpr).toBeCloseTo(Math.round(raster.x * dpr), 6);
          expect(raster.y * dpr).toBeCloseTo(Math.round(raster.y * dpr), 6);
        }
      }
    },
  );
});

describe("taking over a zoom-out", () => {
  const mac = (dpr: number, outerWidth = 1440, innerWidth = 1440) =>
    atDefaultZoom({ mac: true, brave: false, dpr, outerWidth, innerWidth });
  const pc = (dpr: number, outerWidth = 1936, innerWidth = 1920, brave = false) =>
    atDefaultZoom({ mac: false, brave, dpr, outerWidth, innerWidth });

  test("an unzoomed page qualifies, with or without a side panel", () => {
    expect(mac(2)).toBe(true);
    expect(mac(1)).toBe(true);
    expect(mac(2, 1440, 1040)).toBe(true);
    expect(mac(2, 0, 1440)).toBe(true);
    for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.5, 3]) {
      expect(pc(dpr)).toBe(true);
    }
  });

  test("an enlarged page never does, so it can always be shrunk back", () => {
    for (const zoom of [1.1, 1.25, 1.5, 1.75, 2.5, 3]) {
      expect(mac(2 * zoom, 1440, 1440 / zoom)).toBe(false);
      expect(mac(zoom, 1440, 1440 / zoom)).toBe(false);
      for (const base of [1, 1.25, 1.5, 2]) {
        expect(pc(base * zoom, 1936, 1920 / zoom)).toBe(false);
      }
    }
    // A 1x Mac display at 200% reads as 2x; the half-width viewport gives it away.
    expect(mac(2, 1440, 720)).toBe(false);
    expect(pc(2, 1936, 960)).toBe(false);
  });

  test("it says no when zoom cannot be told apart", () => {
    expect(pc(1, 1920, 1920, true)).toBe(false);
    expect(pc(1.1, 1920, 1920)).toBe(false);
    expect(pc(1, 1936, 1400)).toBe(false);
  });

  test("a browser that enlarges a page without saying so is believed only while the page is as wide as its window", () => {
    // Safari's device pixel ratio is the display's whatever the page is zoomed to, and what is left
    // to go by is the width.
    const safari = (outerWidth: number, innerWidth: number, dpr = 2) =>
      atDefaultZoom({ mac: true, brave: false, dpr, outerWidth, innerWidth, strict: true });
    expect(safari(1440, 1440)).toBe(true);
    expect(safari(1440, 1440, 1)).toBe(true);
    for (const zoom of [0.5, 0.75, 0.85, 1.15, 1.25, 1.5, 2, 3]) {
      expect(safari(1440, Math.round(1440 / zoom))).toBe(false);
    }
    // With a sidebar open there is no telling, and the answer is no.
    expect(safari(1440, 1200)).toBe(false);
    // Firefox says how far it is zoomed, and is held to the same besides: half size on a sharp
    // display reads as a plain one.
    const firefox = (dpr: number, outerWidth: number, innerWidth: number, onMac = true) =>
      atDefaultZoom({ mac: onMac, brave: false, dpr, outerWidth, innerWidth, strict: true });
    expect(firefox(2, 1440, 1440)).toBe(true);
    expect(firefox(1, 1440, 2880)).toBe(false);
    expect(firefox(2.2, 1440, 1309)).toBe(false);
    expect(firefox(1.25, 1936, 1920, false)).toBe(true);
    expect(firefox(1.5, 1936, 1600, false)).toBe(false);
  });

  test("a pinch is told apart from Ctrl + wheel", () => {
    expect(isPinch({ ctrlKey: true, metaKey: false, deltaY: 3.2 }, false)).toBe(true);
    expect(isPinch({ ctrlKey: true, metaKey: false, deltaY: 12 }, false)).toBe(true);
    expect(isPinch({ ctrlKey: true, metaKey: false, deltaY: 3.2 }, true)).toBe(false);
    expect(isPinch({ ctrlKey: true, metaKey: false, deltaY: 100 }, false)).toBe(false);
    expect(isPinch({ ctrlKey: false, metaKey: true, deltaY: 3.2 }, false)).toBe(false);
    expect(isPinch({ ctrlKey: false, metaKey: false, deltaY: 3.2 }, false)).toBe(false);
  });

  test("graphics worked out without a graphics card are told from the real thing", () => {
    for (const card of [
      "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
      "ANGLE (Mesa, llvmpipe (LLVM 15.0.7, 256 bits), OpenGL 4.5)",
      "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)",
      "Apple Software Renderer",
      "Google SwiftShader",
      "llvmpipe, or similar",
    ]) {
      expect(`${card}: ${drawnInSoftware(card)}`).toBe(`${card}: true`);
    }
    for (const card of [
      "ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Max, Unspecified Version)",
      "ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 Direct3D11 vs_5_0 ps_5_0, D3D11)",
      "ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0, D3D11)",
      "ANGLE (Intel, Mesa Intel(R) UHD Graphics 620 (KBL GT2), OpenGL 4.6)",
      "ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)",
      "WebKit WebGL",
      "Apple M1, or similar",
      "Radeon R9 200 Series, or similar",
      "",
    ]) {
      expect(`${card}: ${drawnInSoftware(card)}`).toBe(`${card}: false`);
    }
  });
});

describe("room build", () => {
  test("the gate is tiny, self-contained, and points at a bundle that exists", async () => {
    const dir = await mkdtemp(join(tmpdir(), "room-build-"));
    try {
      const room = await buildRoom(dir);
      expect(room.entry).toMatch(/^\/room\/stage-[a-z0-9]+\.js$/);
      // It names the rest of the room's files, which the room sends for at once and runs when they
      // are wanted.
      const named = /^<script data-room="([^"]+)" data-ahead="([^"]+)">/.exec(room.gate);
      expect(named?.[1]).toBe(room.entry);
      const ahead = named![2]!.split(" ");
      expect(ahead.length).toBeGreaterThanOrEqual(2);
      for (const name of ["scene", "shell"]) {
        expect(ahead.some((path) => new RegExp(`^/room/${name}-[a-z0-9]+\\.js$`).test(path))).toBe(
          true,
        );
      }
      for (const path of ahead) {
        expect(room.files.map((file) => file.path)).toContain(`${dir}${path}`);
      }
      expect(room.gate.endsWith("</script>")).toBe(true);
      expect(room.gate.length).toBeLessThan(1024);
      expect(room.gate.match(/<\/script/g)).toHaveLength(1);
      // It declines where there is no graphics card to draw with, and when the visitor asks for
      // less motion or data.
      for (const check of ["WebGL2RenderingContext", "prefers-reduced-motion", "saveData"]) {
        expect(room.gate).toContain(check);
      }
      // Or has a connection, or a machine, that it would be too much for.
      for (const check of ["effectiveType", "hardwareConcurrency", "deviceMemory"]) {
        expect(room.gate).toContain(check);
      }
      // Which way the page is shown in the room is not its business: every browser that can draw it
      // is given it.
      for (const check of ["drawable", "maxTouchPoints", "GestureEvent"]) {
        expect(room.gate).not.toContain(check);
      }
      // And it has a first-time visitor counted, once, for the note in the room: which marks the
      // browser, and not the page.
      for (const check of ["sendBeacon", "/api/note", "site.seen"]) {
        expect(room.gate).toContain(check);
      }
      // Where it does not decline it loads the room and nothing more: the page is not marked, nor
      // changed at all.
      expect(room.gate).not.toContain("classList");

      const bundle = Bun.file(join(dir, room.entry));
      expect(await bundle.exists()).toBe(true);
      expect(Bun.gzipSync(new Uint8Array(await bundle.arrayBuffer())).length).toBeLessThan(
        40 * 1024,
      );
      expect(room.files.map((file) => file.path)).toContain(`${dir}${room.entry}`);

      // The 3D room and the computer's software are fetched only when wanted, so each is a file of
      // its own.
      const entry = await bundle.text();
      for (const [name, budget] of [
        ["scene", 220],
        ["shell", 40],
      ] as const) {
        const chunk = room.files.find((file) =>
          new RegExp(`/${name}-[a-z0-9]+\\.js$`).test(file.path),
        );
        expect(chunk).toBeDefined();
        expect(entry).toContain(chunk!.path.split("/").pop()!);
        expect(
          Bun.gzipSync(new Uint8Array(await Bun.file(chunk!.path).arrayBuffer())).length,
        ).toBeLessThan(budget * 1024);
      }
      expect(entry).not.toContain("WebGLRenderer");
      // It carries what Firefox has to be told for the page to stay on the monitor while the camera
      // moves (see desktop.css).
      expect(entry).toMatch(
        /@supports \(-moz-appearance: ?none\) ?\{ ?\.rm-tilted > \.rm-scene \{ ?border-radius:/,
      );

      // What the telescope shows is a file of its own too. Few who come will look through it, so it
      // is not among those sent for ahead of time: it is fetched when someone goes to the
      // telescope.
      const sky = room.files.find((file) => /\/sky-[a-z0-9]+\.js$/.test(file.path));
      expect(sky).toBeDefined();
      expect(entry).toContain(sky!.path.split("/").pop()!);
      expect(ahead.some((path) => path.includes("/sky-"))).toBe(false);
      expect(
        Bun.gzipSync(new Uint8Array(await Bun.file(sky!.path).arrayBuffer())).length,
      ).toBeLessThan(45 * 1024);
      // It draws with what the room draws with, and brings no renderer of its own.
      expect(await Bun.file(sky!.path).text()).not.toContain("WebGLRenderer");

      // The game the handheld plays is another, and the heaviest of them: it is somebody else's
      // whole program. It is fetched when the handheld is reached for, and by nobody who does not
      // reach for it.
      const handheld = room.files.find((file) => /\/handheld-[a-z0-9]+\.js$/.test(file.path));
      expect(handheld).toBeDefined();
      expect(entry).toContain(handheld!.path.split("/").pop()!);
      expect(ahead.some((path) => path.includes("/handheld-"))).toBe(false);
      expect(
        Bun.gzipSync(new Uint8Array(await Bun.file(handheld!.path).arrayBuffer())).length,
      ).toBeLessThan(230 * 1024);
      expect(await Bun.file(handheld!.path).text()).not.toContain("WebGLRenderer");
      // Nor is any of it in what everybody is sent: a word the game says, and nothing else here
      // does.
      expect(await Bun.file(handheld!.path).text()).toContain("NEOW");
      for (const name of ["scene", "shell"]) {
        expect(
          await Bun.file(
            room.files.find((file) => new RegExp(`/${name}-[a-z0-9]+\\.js$`).test(file.path))!.path,
          ).text(),
        ).not.toContain("NEOW");
      }
      expect(entry).not.toContain("NEOW");

      // What makes the visitors' book on the desk one that can be written in is another: the
      // drawing of its pages, and the sending of what is written in them to be kept. It is fetched
      // when someone goes to open the book, and is not much. The book itself, as a thing on the
      // desk, is part of the room.
      const book = room.files.find((file) => /\/book-[a-z0-9]+\.js$/.test(file.path));
      expect(book).toBeDefined();
      expect(entry).toContain(book!.path.split("/").pop()!);
      expect(ahead.some((path) => path.includes("/book-"))).toBe(false);
      expect(
        Bun.gzipSync(new Uint8Array(await Bun.file(book!.path).arrayBuffer())).length,
      ).toBeLessThan(16 * 1024);
      expect(await Bun.file(book!.path).text()).not.toContain("WebGLRenderer");
      // It is told where the book is kept: and nothing else is, since nothing else asks.
      expect(await Bun.file(book!.path).text()).toContain("/api/book");
      for (const name of ["scene", "shell"]) {
        expect(
          await Bun.file(
            room.files.find((file) => new RegExp(`/${name}-[a-z0-9]+\\.js$`).test(file.path))!.path,
          ).text(),
        ).not.toContain("/api/book");
      }
      expect(entry).not.toContain("/api/book");

      // The room is told where the site keeps what is heard in it, if it keeps any: the music, and
      // the rain.
      const scene = room.files.find((file) => /\/scene-[a-z0-9]+\.js$/.test(file.path))!;
      expect(await Bun.file(scene.path).text()).not.toContain("/audio/");
      const musical = await buildRoom(dir, undefined, { music: { url: "/audio/some-tune.mp3" } });
      const played = musical.files.find((file) => /\/scene-[a-z0-9]+\.js$/.test(file.path))!;
      expect(played.path).not.toBe(scene.path);
      expect(await Bun.file(played.path).text()).toContain("/audio/some-tune.mp3");
      expect(await Bun.file(played.path).text()).not.toContain("/audio/some-rain.mp3");
      const wet = await buildRoom(dir, undefined, {
        music: { url: "/audio/some-tune.mp3", lead: 6, round: 53.25 },
        rain: "/audio/some-rain.mp3",
        switch: "/audio/some-click.wav",
      });
      const rained = wet.files.find((file) => /\/scene-[a-z0-9]+\.js$/.test(file.path))!;
      expect(rained.path).not.toBe(played.path);
      // With how the music goes round, which is told along with where it is.
      for (const kept of [
        "/audio/some-tune.mp3",
        "/audio/some-rain.mp3",
        "/audio/some-click.wav",
        "53.25",
      ]) {
        expect(await Bun.file(rained.path).text()).toContain(kept);
      }
      // And the tape in the player on its shelf, which is another recording, and nothing to do with
      // the speakers'.
      expect(await Bun.file(rained.path).text()).not.toContain("/audio/some-tape.mp3");
      const taped = await buildRoom(dir, undefined, { tape: "/audio/some-tape.mp3" });
      expect(
        await Bun.file(
          taped.files.find((file) => /\/scene-[a-z0-9]+\.js$/.test(file.path))!.path,
        ).text(),
      ).toContain("/audio/some-tape.mp3");
      // And what the monitor's picture tube says as it is switched on and off: either, or both, or
      // neither.
      const tubed = await buildRoom(dir, undefined, { tube: { on: "/audio/some-tube-on.mp3" } });
      const said = await Bun.file(
        tubed.files.find((file) => /\/scene-[a-z0-9]+\.js$/.test(file.path))!.path,
      ).text();
      expect(said).toContain("/audio/some-tube-on.mp3");
      for (const other of ["/audio/some-tape.mp3", "/audio/some-click.wav"]) {
        expect(said).not.toContain(other);
      }
      // And what the visitors' book is heard by: a leaf going over, a pencil, and an eraser.
      const papered = await buildRoom(dir, undefined, {
        paper: { page: "/audio/some-leaf.mp3", eraser: "/audio/some-rubbing.mp3" },
      });
      const rustled = await Bun.file(
        papered.files.find((file) => /\/scene-[a-z0-9]+\.js$/.test(file.path))!.path,
      ).text();
      for (const kept of ["/audio/some-leaf.mp3", "/audio/some-rubbing.mp3"]) {
        expect(rustled).toContain(kept);
      }
      expect(rustled).not.toContain("/audio/some-tube-on.mp3");
      // And what is kept count of on the whiteboard on its shelf, which is the room's to draw: a
      // room that is told of nothing has no whiteboard to draw it on.
      const scored = await buildRoom(
        dir,
        undefined,
        {},
        null,
        {},
        {
          title: "Some Score Or Other",
          subtitle: "At Some Game",
          goal: 4321,
          readings: [
            ["2031-04", 1234],
            ["2031-06-17", 1357],
          ],
        },
      );
      const chalked = await Bun.file(
        scored.files.find((file) => /\/scene-[a-z0-9]+\.js$/.test(file.path))!.path,
      ).text();
      // With what it is called, what the number is, what it is making for, and each reading by its
      // day.
      for (const kept of [
        "Some Score Or Other",
        "At Some Game",
        "4321",
        "2031-04",
        "2031-06-17",
        "1357",
      ]) {
        expect(chalked).toContain(kept);
      }
      for (const kept of ["Some Score Or Other", "At Some Game", "2031-04"]) {
        expect(rustled).not.toContain(kept);
      }

      // And where the telescope's sky is kept, and whose sky to show a visitor of whom nothing is
      // known.
      const starry = await buildRoom(
        dir,
        undefined,
        {},
        { files: { stars: "/sky/stars.bin?v=12345678" }, home: "Europe/Paris" },
      );
      const heavens = starry.files.find((file) => /\/sky-[a-z0-9]+\.js$/.test(file.path))!;
      expect(heavens.path).not.toBe(sky!.path);
      for (const kept of ["/sky/stars.bin?v=12345678", "Europe/Paris"]) {
        expect(await Bun.file(heavens.path).text()).toContain(kept);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("what everybody who draws back into the room is sent weighs no more than it was meant to", async () => {
    // Each of these is fetched without being asked for, by the room as it is built or as it is
    // first seen: so each has a weight it is not to go over, in kilobytes. What is only fetched
    // when it is played, the music and the tape, is as long as its owner likes. A file the site
    // does not have is one the room does without.
    const budgets: [string, number][] = [
      ["audio/rain.mp3", 600],
      ["audio/switch.mp3", 24],
      ["audio/monitor-on.mp3", 64],
      ["audio/monitor-off.mp3", 64],
      ["img/poster-finals.jpg", 128],
      ["img/poster-interstellar.jpg", 128],
      ["img/blanket-hot-wheels.webp", 64],
      ["img/photo-bridge.webp", 16],
      ["fonts/note.woff2", 48],
    ];
    let weighed = 0;
    let sum = 0;
    for (const [path, budget] of budgets) {
      const file = Bun.file(join(import.meta.dir, "..", "public", path));
      if (!(await file.exists())) {
        continue;
      }
      weighed++;
      sum += file.size;
      expect(
        `${path}: ${file.size <= budget * 1024 ? "within" : `${Math.ceil(file.size / 1024)} KB, over`} ${budget} KB`,
      ).toBe(`${path}: within ${budget} KB`);
    }
    expect(weighed).toBeGreaterThan(0);
    // And all of it together, which is what a visitor waits for, or pays for.
    expect(sum).toBeLessThan(1100 * 1024);
    // What the visitors' book is heard by is sent for by whoever goes to open it: a leaf going
    // over, a pencil and an eraser. They are short, and are small.
    let rustle = 0;
    for (const [path, budget] of [
      ["audio/page.mp3", 24],
      ["audio/pencil.mp3", 72],
      ["audio/eraser.mp3", 80],
    ] as [string, number][]) {
      const file = Bun.file(join(import.meta.dir, "..", "public", path));
      if (!(await file.exists())) {
        continue;
      }
      rustle += file.size;
      expect(
        `${path}: ${file.size <= budget * 1024 ? "within" : `${Math.ceil(file.size / 1024)} KB, over`} ${budget} KB`,
      ).toBe(`${path}: within ${budget} KB`);
    }
    expect(rustle).toBeLessThan(160 * 1024);
    // The sky is sent for by whoever goes to the telescope, and is all of it wanted then.
    const sky = Bun.file(join(import.meta.dir, "..", "public", "sky", "sky.json"));
    if (await sky.exists()) {
      const { files } = (await sky.json()) as { files: Record<string, [string, ...unknown[]]> };
      let heavens = 0;
      for (const [name] of Object.values(files)) {
        heavens += Bun.file(join(import.meta.dir, "..", "public", "sky", name)).size;
      }
      expect(heavens).toBeLessThan(1300 * 1024);
    }
  });

  test("the gate is the last thing in the body and the page stays free of canvases", () => {
    const html = "<html><body><main><h1>Title</h1></main></body></html>";
    const gate = `<script data-room="/room/stage-x.js">go()</script>`;
    const page = withGate(html, gate);
    expect(page).toBe(`<html><body><main><h1>Title</h1></main>${gate}</body></html>`);
    expect(page).not.toContain("<canvas");
    expect(() => withGate("<p>fragment</p>", gate)).toThrow();
  });
});
