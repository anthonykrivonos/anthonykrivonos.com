import { describe, expect, test } from "bun:test";
import { BASKETBALL, Bounce } from "../src/room/scene/bounce.ts";

const R = BASKETBALL.radius;
/** A ball that is turned by nothing, so that what it does can be said beforehand. */
const plain = (ceiling = Infinity) => new Bounce(BASKETBALL, ceiling, () => 0.5);
/** Lets a ball go from rest with its middle at a given height. */
const dropped = (height: number, ceiling = Infinity) => {
  const ball = plain(ceiling);
  ball.y = height;
  ball.moving = true;
  return ball;
};
/**
 * Runs a ball on in frames of a sixtieth of a second, for so many seconds or until it lies still,
 * and says how high and how low it got.
 */
const run = (ball: Bounce, seconds: number, frame = 1 / 60) => {
  let highest = -Infinity;
  let lowest = Infinity;
  for (let t = 0; t < seconds && ball.moving; t += frame) {
    ball.step(frame);
    highest = Math.max(highest, ball.y);
    lowest = Math.min(lowest, ball.y);
  }
  return { highest, lowest };
};
/** How high it gets on each bounce, from now until it lies still. */
const bounces = (ball: Bounce) => {
  const tops: number[] = [];
  let rising = ball.v > 0;
  for (let t = 0; t < 60 && ball.moving; t += 1 / 2400) {
    ball.step(1 / 2400);
    if (rising && ball.v <= 0 && ball.y > R) {
      tops.push(ball.y);
    }
    rising = ball.v > 0;
  }
  return tops;
};

describe("a ball bouncing", () => {
  test("lying still, it lies still, a little flattened by its own weight", () => {
    const ball = plain();
    expect(ball.moving).toBe(false);
    expect(ball.rest).toBeLessThan(R);
    expect(R - ball.rest).toBeLessThan(0.0005);
    ball.step(1);
    expect(ball.y).toBe(ball.rest);
    expect(ball.squash).toBeCloseTo(R - ball.rest, 12);
  });

  test("it falls as a ball does through air", () => {
    // Let go from two metres up, and looked at half a second later, before it has landed. Something
    // that falls against a resistance that goes as the square of its speed has fallen by this much,
    // exactly.
    const ball = dropped(2);
    const t = 0.5;
    for (let i = 0; i < 1200; i++) {
      ball.step(1 / 2400);
    }
    const g = 9.81 * (1 - (1.2 * (4 / 3) * Math.PI * R ** 3) / BASKETBALL.mass);
    const k = (0.5 * 1.2 * 0.47 * Math.PI * R * R) / BASKETBALL.mass;
    const terminal = Math.sqrt(g / k);
    expect(2 - ball.y).toBeCloseTo(
      ((terminal * terminal) / g) * Math.log(Math.cosh((g * t) / terminal)),
      9,
    );
    expect(-ball.v).toBeCloseTo(terminal * Math.tanh((g * t) / terminal), 9);
    // Which is a little less far than it would have fallen with nothing in its way.
    expect(2 - ball.y).toBeLessThan(0.5 * 9.81 * t * t);
    expect(2 - ball.y).toBeGreaterThan(0.5 * 9.81 * t * t * 0.97);
  });

  test("it bounces as the game requires a basketball to", () => {
    // Let fall with its underside 1.8 m from the floor, the top of it is to come back to between
    // 1.2 and 1.4 m.
    const top = bounces(dropped(1.8 + R))[0]! + R;
    expect(top).toBeGreaterThan(1.2);
    expect(top).toBeLessThan(1.4);
  });

  test("each bounce is lower than the last, a high one losing more of itself than a low one, until it lies still", () => {
    const ball = dropped(1.5);
    const tops = [1.5, ...bounces(ball)].map((top) => top - ball.rest);
    expect(tops.length).toBeGreaterThan(12);
    for (let i = 1; i < tops.length; i++) {
      expect(tops[i]!).toBeLessThan(tops[i - 1]!);
    }
    // Of the bounces that are bounces, and not the last of it rattling to a stop: each keeps
    // between a half and seven tenths of the height of the one before, which is three quarters to
    // five sixths of its speed.
    const kept = tops
      .slice(1)
      .filter((top) => top > 0.05)
      .map((top, i) => top / tops[i]!);
    expect(kept.length).toBeGreaterThan(4);
    for (const share of kept) {
      expect(share).toBeGreaterThan(0.5);
      expect(share).toBeLessThan(0.7);
    }
    expect(kept[0]!).toBeLessThan(kept[kept.length - 1]! - 0.04);
    expect(ball.moving).toBe(false);
    expect(ball.y).toBe(ball.rest);
    expect(ball.v).toBe(0);
  });

  test("it is against the floor for about a hundredth of a second, and flattens by a centimetre or two", () => {
    const ball = dropped(1.2);
    let against = 0;
    let deepest = 0;
    let landings = 0;
    let was = false;
    for (let t = 0; t < 1.2; t += 1 / 2400) {
      ball.step(1 / 2400);
      const now = ball.squash > 0;
      if (now && !was) {
        landings++;
      }
      if (now && landings === 1) {
        against += 1 / 2400;
        deepest = Math.max(deepest, ball.squash);
      }
      was = now;
    }
    expect(against).toBeGreaterThan(0.008);
    expect(against).toBeLessThan(0.02);
    expect(deepest).toBeGreaterThan(0.008);
    expect(deepest).toBeLessThan(0.03);
  });

  test("a push from rest sends it up as far as that push would", () => {
    const ball = plain();
    ball.push();
    expect(ball.moving).toBe(true);
    const { highest } = run(ball, 0.5);
    // Fifteen centimetres, less a little for the air.
    expect(highest - ball.rest).toBeGreaterThan(0.145);
    expect(highest - ball.rest).toBeLessThan(0.15);
  });

  test("each push since it lay still sends it higher than the one before", () => {
    const ball = plain();
    const tops: number[] = [];
    for (let push = 0; push < 6; push++) {
      ball.push();
      tops.push(run(ball, 0.45).highest);
    }
    for (let i = 1; i < tops.length; i++) {
      expect(tops[i]!).toBeGreaterThan(tops[i - 1]! + 0.02);
    }
    // And once it has lain still, the next push is a first push again.
    run(ball, 120);
    expect(ball.moving).toBe(false);
    expect(ball.pushes).toBe(0);
    ball.push();
    expect(run(ball, 0.5).highest - ball.rest).toBeLessThan(0.15);
  });

  test("it never sinks into the floor, or through the ceiling, by more than it can flatten", () => {
    const ball = plain(2.5);
    let top = 0;
    for (let push = 0; push < 40; push++) {
      ball.push();
      const { highest, lowest } = run(ball, 0.3);
      expect(lowest).toBeGreaterThan(R - 0.05);
      expect(highest).toBeLessThan(2.5 - R + 0.05);
      expect(Math.abs(ball.v)).toBeLessThanOrEqual(9.5 + 1e-9);
      top = Math.max(top, highest);
    }
    // Pushed that often it has been hitting the ceiling, and it came down from it each time, and
    // comes to rest.
    expect(top).toBeGreaterThan(2.5 - R);
    run(ball, 240);
    expect(ball.moving).toBe(false);
    expect(ball.y).toBe(ball.rest);
  });

  test("it says when it lands and how hard, which is what is heard of it", () => {
    // Pushed off from where it lay, it has not landed.
    const ball = plain(2.5);
    ball.push();
    ball.step(0.1);
    expect(ball.hits).toEqual([]);
    // Each landing after that is softer than the last, and is on the floor.
    run(ball, 60);
    expect(ball.hits.length).toBeGreaterThan(4);
    for (const hit of ball.hits) {
      expect(hit.ceiling).toBe(false);
    }
    for (let i = 1; i < ball.hits.length; i++) {
      expect(ball.hits[i]!.speed).toBeLessThan(ball.hits[i - 1]!.speed);
    }
    // The first of them at the speed it left the floor with, less what the air took: a hop of 15 cm
    // is 1.7 m/s.
    expect(ball.hits[0]!.speed).toBeGreaterThan(1.68);
    expect(ball.hits[0]!.speed).toBeLessThan(1.704);
    // Sent up hard enough it meets the ceiling, and that is told apart.
    ball.hits.length = 0;
    for (let push = 0; push < 12; push++) {
      ball.push();
      run(ball, 0.3);
    }
    run(ball, 3);
    expect(ball.hits.some((hit) => hit.ceiling)).toBe(true);
    expect(ball.hits.some((hit) => !hit.ceiling)).toBe(true);
  });

  test("it comes to the same thing however the time is doled out", () => {
    const smooth = plain();
    const jerky = plain();
    smooth.push();
    jerky.push();
    for (let i = 0; i < 288; i++) {
      smooth.step(1 / 144);
    }
    for (let i = 0; i < 60; i++) {
      jerky.step(1 / 30);
    }
    expect(jerky.y).toBeCloseTo(smooth.y, 2);
  });

  test("it turns a little as it goes, and is turned by nothing but chance", () => {
    const still = plain();
    still.push();
    run(still, 1);
    expect(still.turned).toEqual([0, 0, 0, 1]);

    let seed = 3;
    const ball = new Bounce(
      BASKETBALL,
      Infinity,
      () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
    );
    ball.push();
    run(ball, 1);
    expect(Math.hypot(...ball.turned)).toBeCloseTo(1, 9);
    expect(Math.abs(ball.turned[3])).toBeLessThan(0.9999);
    for (const about of ball.spin) {
      expect(Math.abs(about)).toBeLessThanOrEqual(5.5);
    }
    run(ball, 120);
    expect(ball.spin).toEqual([0, 0, 0]);
  });
});
