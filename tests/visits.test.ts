import { describe, expect, test } from "bun:test";
import {
  ROOM_SPAN,
  inSight,
  magnification,
  poseAt,
  poseOf,
  type Shot,
  type Vec3,
} from "../src/room/camera.ts";
import {
  FLIGHT,
  FLIGHT_SECONDS,
  GLASS,
  before,
  flight,
  glide,
  reading,
  walk,
} from "../src/room/flight.ts";
import { solveLayout } from "../src/room/layout.ts";
import { MONITOR } from "../src/room/monitor.ts";
import { DESK, DESK_TOP, POSTERS, ROOM, TELESCOPE } from "../src/room/scene/plan.ts";

const WINDOWS: [number, number][] = [
  [1440, 900],
  [1920, 1080],
  [2560, 1080],
  [1024, 1366],
  [390, 844],
  [320, 900],
];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const long = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => {
  const l = long(a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** The angle between the ways two cameras look. */
const turned = (a: Shot, b: Shot) =>
  Math.acos(Math.min(1, dot(unit(sub(a.target, a.position)), unit(sub(b.target, b.position)))));
const inside = ([x, y, z]: Vec3, by = 0) =>
  x > ROOM.left + by &&
  x < ROOM.right - by &&
  y > by &&
  y < ROOM.height - by &&
  z > ROOM.back + by &&
  z < ROOM.front - by;

/**
 * The camera in the room, as it is from where the room is looked at: turned a little, as a pointer
 * turns it.
 */
function inRoom(w = 1440, h = 900, look = { yaw: -0.3, pitch: 0.05 }) {
  const layout = solveLayout(w, h, 2);
  return { layout, home: poseAt(layout, layout.far + ROOM_SPAN, w, h, { look }) };
}

describe("the posters", () => {
  test("each hangs flat on a wall, facing into the room, and clear of the floor and the ceiling", () => {
    // Three of them, and after them the whiteboard on the shelf, which is gone up to as they are
    // (see board.test.ts).
    expect(POSTERS.length).toBe(4);
    for (const { at, size, faces, askew } of POSTERS.slice(0, 3)) {
      expect(long(faces)).toBeCloseTo(1, 12);
      expect(faces[1]).toBe(0);
      // It is on the wall it faces away from: the back one, or the right-hand one.
      if (faces[2] === 1) {
        expect(at[2]).toBe(ROOM.back);
      } else {
        expect(faces[0]).toBe(-1);
        expect(at[0]).toBe(ROOM.right);
      }
      expect(at[1] - size[1] / 2).toBeGreaterThan(DESK_TOP);
      expect(at[1] + size[1] / 2).toBeLessThan(ROOM.height);
      expect(Math.abs(askew)).toBeLessThan(0.03);
    }
  });
});

describe("standing in front of a poster", () => {
  const cases = POSTERS.flatMap((_, poster) =>
    WINDOWS.map(([w, h]) => [poster, w, h] as [number, number, number]),
  );

  test.each(cases)(
    "poster %d in a %dx%d window is faced squarely, from its own height, and fills what it should",
    (poster, w, h) => {
      const shot = before(poster, w / h);
      const { at, size, faces } = POSTERS[poster]!;
      // Square on: the camera is straight out from the middle of the poster, looking back at that
      // middle, and level.
      const off = sub(shot.position, at);
      const back = long(off);
      unit(off).forEach((value, i) => expect(value).toBeCloseTo(faces[i]!, 12));
      expect(shot.target).toEqual(at);
      expect(shot.position[1]).toBeCloseTo(at[1], 12);
      expect(shot.roll ?? 0).toBe(0);
      // How much of the picture it takes up, each way.
      const half = Math.tan(shot.fov / 2);
      const tall = size[1] / (2 * back * half);
      const wide = size[0] / (2 * back * half * (w / h));
      expect(tall).toBeLessThanOrEqual(0.8 + 1e-9);
      expect(wide).toBeLessThanOrEqual(0.9 + 1e-9);
      // Four fifths of the height, where the window is wide enough to hold that; and all the width
      // it is allowed, where it is not.
      if (w / h > 1.2) {
        expect(tall).toBeCloseTo(0.8, 9);
      } else {
        expect(Math.max(tall / 0.8, wide / 0.9)).toBeCloseTo(1, 9);
      }
      // The lens is on the poster, it is let in the light to see it by, and nothing is closed round
      // it.
      expect(shot.focus).toBeCloseTo(back, 12);
      expect(shot.lift).toBe(1);
      expect(shot.dark).toBe(0);
      expect(inside(shot.position, 0.2)).toBe(true);
    },
  );

  test("a window too narrow for that leaves the camera this side of the opposite wall", () => {
    POSTERS.forEach((_, poster) => {
      const shot = before(poster, 0.12);
      expect(inside(shot.position, 0.2)).toBe(true);
    });
  });
});

describe("the way to a poster", () => {
  const { home } = inRoom();
  const far = (shot: Shot) =>
    Math.max(0.2, dot(sub(MONITOR.centre, shot.position), unit(sub(shot.target, shot.position))));

  test.each([0, 1, 2])(
    "it begins where the camera was, and ends in front of poster %d",
    (poster) => {
      const to = before(poster, 1.6);
      const first = glide(home, to, 0);
      const last = glide(home, to, 1);
      expect(first.position).toEqual(home.position);
      expect(first.target).toEqual(home.target);
      expect(first.fov).toBe(home.fov);
      expect(first.roll).toBeCloseTo(0, 12);
      expect(first.lift).toBe(0);
      // The lens starts on the screen, where the room keeps it: nothing is seen to change as the
      // camera sets off.
      expect(first.focus).toBeCloseTo(far(home), 12);
      last.position.forEach((value, i) => expect(value).toBeCloseTo(to.position[i]!, 12));
      expect(last.target).toEqual(to.target);
      expect(last.fov).toBeCloseTo(to.fov, 12);
      expect(last.roll).toBeCloseTo(0, 12);
      expect(last.focus).toBeCloseTo(to.focus!, 12);
      expect(last.lift).toBe(1);
      // Beyond either end there is no more of it.
      expect(glide(home, to, -0.5)).toEqual(first);
      expect(glide(home, to, 1.5)).toEqual(last);
    },
  );

  test.each([0, 1, 2])(
    "it goes straight to poster %d, with no jolt, looking at it before it gets there",
    (poster) => {
      const to = before(poster, 1.6);
      const way = sub(to.position, home.position);
      const whole = long(way);
      const steps = 240;
      let before_ = glide(home, to, 0);
      let speed = 0;
      let most = 0;
      let change = 0;
      let lean = 0;
      for (let i = 1; i <= steps; i++) {
        const shot = glide(home, to, i / steps);
        const moved = sub(shot.position, before_.position);
        const gone = sub(shot.position, home.position);
        // On the line between the two, and never going back along it.
        expect(
          long([
            gone[1] * way[2] - gone[2] * way[1],
            gone[2] * way[0] - gone[0] * way[2],
            gone[0] * way[1] - gone[1] * way[0],
          ]) / whole,
        ).toBeLessThan(1e-9);
        expect(dot(moved, way)).toBeGreaterThanOrEqual(0);
        const now = long(moved);
        most = Math.max(most, now);
        change = Math.max(change, Math.abs(now - speed));
        // Nor does it swing round: from one step to the next it turns by very little.
        expect(turned(before_, shot)).toBeLessThan(0.02);
        lean = Math.max(lean, Math.abs(shot.roll ?? 0));
        expect(inside(shot.position, 0.2)).toBe(true);
        speed = now;
        before_ = shot;
      }
      // Slowly away and slowly to arrive: never much faster than its average, and never changing
      // speed at a stroke.
      expect(most).toBeLessThan((whole / steps) * 1.6);
      expect(change).toBeLessThan((whole / steps) * 0.04);
      expect(speed).toBeLessThan((whole / steps) * 0.05);
      // It leans into the turn, a little, and is upright again at the end.
      expect(lean).toBeGreaterThan(0);
      expect(lean).toBeLessThan(0.04);
      // Three quarters of the way through, it is already looking at the poster, and has still to
      // get there.
      const nearly = glide(home, to, 0.75);
      expect(nearly.target).toEqual(to.target);
      expect(long(sub(nearly.position, to.position))).toBeGreaterThan(0.1);
    },
  );

  test("it takes about a second: longer from further off, and never long", () => {
    const takes = POSTERS.map((_, poster) => walk(home, before(poster, 1.6)));
    for (const seconds of takes) {
      expect(seconds).toBeGreaterThanOrEqual(0.85);
      expect(seconds).toBeLessThanOrEqual(1.4);
    }
    const near = before(0, 1.6);
    expect(
      walk(
        { ...near, position: [near.position[0], near.position[1], near.position[2] + 0.1] },
        near,
      ),
    ).toBe(0.85);
    expect(
      walk(
        { ...near, position: [near.position[0] + 30, near.position[1], near.position[2]] },
        near,
      ),
    ).toBe(1.4);
  });
});

describe("the way to the telescope", () => {
  const { home } = inRoom();
  const sight = TELESCOPE.sight;

  test("it begins where the camera was, and ends with an eye to the glass", () => {
    const first = flight(home, 0);
    const last = flight(home, FLIGHT_SECONDS);
    expect(first.position).toEqual(home.position);
    expect(first.fov).toBeCloseTo(home.fov, 12);
    expect(first.dark).toBe(0);
    first.target.forEach((value, i) => expect(value).toBeCloseTo(home.target[i]!, 12));
    // Just behind the glass, on the telescope's own line, and looking along it.
    const behind = sub(GLASS, last.position);
    expect(long(behind)).toBeLessThan(0.02);
    expect(dot(unit(behind), sight)).toBeCloseTo(1, 9);
    expect(dot(unit(sub(last.target, last.position)), sight)).toBeCloseTo(1, 9);
    expect(last.dark).toBe(1);
    expect(last.near!).toBeLessThan(0.005);
    expect(flight(home, FLIGHT_SECONDS + 5)).toEqual(last);
  });

  test("it has no jolt in it, keeps clear of the desk and the floor, and goes dark only as it leans in", () => {
    const frame = 1 / 120;
    let before_ = flight(home, 0);
    let dark = 0;
    for (let seconds = frame; seconds <= FLIGHT_SECONDS + 1e-9; seconds += frame) {
      const shot = flight(home, seconds);
      // It crosses the room in a second and a half, and is never going faster than six metres a
      // second; nor does it turn its head at a stroke.
      expect(long(sub(shot.position, before_.position)) / frame).toBeLessThan(6);
      expect(turned(before_, shot)).toBeLessThan(0.05);
      expect(inside(shot.position, 0.1)).toBe(true);
      // The eyepiece is lower than the desk's top, and in front of the desk: the camera is never as
      // low as that over it.
      expect(shot.position[1]).toBeGreaterThan(0.6);
      if (shot.position[1] < DESK_TOP + 0.03) {
        expect(shot.position[2]).toBeGreaterThan(DESK.front + 0.03);
      }
      if (seconds < FLIGHT.across) {
        expect(shot.dark).toBe(0);
      }
      expect(shot.dark!).toBeGreaterThanOrEqual(dark);
      dark = shot.dark!;
      before_ = shot;
    }
    expect(dark).toBe(1);
  });
});

describe("the page on the monitor, while the camera is on its way somewhere", () => {
  test.each(WINDOWS)(
    "it is seen at a size that can be said, or at none, all the way to the telescope and to each poster (%dx%d)",
    (w, h) => {
      // From wherever the room is looked at from: the pointer turns the view, and so does dragging.
      for (const look of [
        { yaw: 0, pitch: 0 },
        { yaw: -0.3, pitch: 0.05 },
        { yaw: -0.85, pitch: 0.18 },
        { yaw: 0.2, pitch: -0.14 },
      ]) {
        const { layout, home } = inRoom(w, h, look);
        const ways: ((part: number) => Shot)[] = [
          (part) => flight(home, part * FLIGHT_SECONDS),
          ...POSTERS.map((_, poster) => (part: number) => glide(home, before(poster, w / h), part)),
        ];
        for (const way of ways) {
          for (let part = 0; part <= 1.0001; part += 1 / 400) {
            const pose = poseOf(layout, way(part), w, h);
            const size = magnification(pose, layout);
            expect(Number.isFinite(size)).toBe(true);
            expect(size).toBeGreaterThanOrEqual(0);
            // What decides whether it is drawn is one answer or the other, and never neither.
            expect(typeof inSight(pose, layout, w, h)).toBe("boolean");
            for (const value of [...pose.toCanvas, ...pose.lipToCanvas]) {
              expect(Number.isFinite(value)).toBe(true);
            }
          }
        }
      }
    },
  );
});

describe("whether the monitor can be seen", () => {
  test.each(WINDOWS)("from the room it always can, however it is turned (%dx%d)", (w, h) => {
    for (const look of [
      { yaw: 0, pitch: 0 },
      { yaw: -0.75, pitch: 0.14 },
      { yaw: 0.1, pitch: -0.1 },
    ]) {
      const { layout, home } = inRoom(w, h, look);
      expect(inSight(home, layout, w, h)).toBe(true);
    }
    const layout = solveLayout(w, h, 2);
    for (const u of [0, layout.screen, layout.far]) {
      expect(inSight(poseAt(layout, u, w, h), layout, w, h)).toBe(true);
    }
  });

  test("from in front of a poster it cannot, nor with an eye to the telescope", () => {
    const [w, h] = [1440, 900];
    const { layout, home } = inRoom(w, h);
    POSTERS.forEach((_, poster) =>
      expect(inSight(poseOf(layout, before(poster, w / h), w, h), layout, w, h)).toBe(false),
    );
    expect(inSight(poseOf(layout, flight(home, FLIGHT_SECONDS), w, h), layout, w, h)).toBe(false);
    // The poster on the right-hand wall is looked at with the monitor behind the camera, whatever
    // the window.
    for (const [a, b] of WINDOWS) {
      expect(
        inSight(poseOf(solveLayout(a, b, 2), before(2, a / b), a, b), solveLayout(a, b, 2), a, b),
      ).toBe(false);
    }
  });

  test("beside the camera it is in sight as far as what is in front of the camera is in the picture, and on the way out of the room until it has left it", () => {
    const [w, h] = [1440, 900];
    const { layout, home } = inRoom(w, h);
    // Close in front of the glass and looking across it: some of it is behind the camera, and what
    // is in front is in the picture.
    const across: Shot = {
      position: [0.05, MONITOR.centre[1], MONITOR.centre[2] + 0.04],
      target: [-1, MONITOR.centre[1], MONITOR.centre[2] - 0.3],
      fov: 0.7,
    };
    expect(inSight(poseOf(layout, across, w, h), layout, w, h)).toBe(true);
    // Level with the glass and looking along it from further off: half of it is in front of the
    // camera, but away to one side of anything it sees.
    const beside: Shot = {
      position: [0, MONITOR.centre[1], MONITOR.centre[2] + 0.3],
      target: [1, MONITOR.centre[1], MONITOR.centre[2] + 0.3],
      fov: 0.7,
    };
    expect(inSight(poseOf(layout, beside, w, h), layout, w, h)).toBe(false);
    // And from over the visitors' book, which looks straight down past it: some of the glass is
    // lower than the camera, and so in front of it, but none of that is in the picture.
    for (const [a, b] of WINDOWS) {
      expect(
        inSight(poseOf(solveLayout(a, b, 2), reading(a, b), a, b), solveLayout(a, b, 2), a, b),
      ).toBe(false);
    }
    const to = before(0, w / h);
    expect(inSight(poseOf(layout, glide(home, to, 0.1), w, h), layout, w, h)).toBe(true);
    // Once it is out of sight on the way to a poster it stays out, and what was drawn of the page
    // does not come and go.
    let gone = false;
    for (let part = 0; part <= 1; part += 0.01) {
      const seen = inSight(poseOf(layout, glide(home, to, part), w, h), layout, w, h);
      if (gone) {
        expect(seen).toBe(false);
      }
      gone ||= !seen;
    }
    expect(gone).toBe(true);
  });
});
