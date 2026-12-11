import { describe, expect, test } from "bun:test";
import { type Mesh, MeshBasicMaterial, Object3D, Vector3, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RECIPES } from "../src/room/scene/materials.ts";
import {
  box,
  cushion,
  cylinder,
  loft,
  metric,
  reshape,
  rod,
  roundedLoop,
  sheet,
} from "../src/room/scene/parts.ts";
import { PICTURES } from "../src/room/pictures.ts";
import { round, struck, whole } from "../src/room/scene/sound.ts";
import { Keeping } from "../src/room/scene/keeping.ts";

const material = new MeshBasicMaterial();

/** The least and most of each texture coordinate a shape uses. */
function spread(geometry: BufferGeometry) {
  const uv = geometry.getAttribute("uv");
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    u0 = Math.min(u0, uv.getX(i));
    u1 = Math.max(u1, uv.getX(i));
    v0 = Math.min(v0, uv.getY(i));
    v1 = Math.max(v1, uv.getY(i));
  }
  return { u: u1 - u0, v: v1 - v0 };
}

/**
 * The furthest any corner of any triangle's own facing lies from the facing stored for it, as a
 * cosine.
 */
function worstFacing(geometry: BufferGeometry) {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const index = geometry.getIndex();
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const n = new Vector3();
  const face = new Vector3();
  const count = index ? index.count : position.count;
  let worst = 1;
  for (let i = 0; i < count; i += 3) {
    const corners = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
    a.fromBufferAttribute(position, corners[0]!);
    b.fromBufferAttribute(position, corners[1]!);
    c.fromBufferAttribute(position, corners[2]!);
    face.crossVectors(b.sub(a), c.sub(a));
    if (face.length() < 1e-12) {
      continue;
    }
    face.normalize();
    for (const corner of corners) {
      worst = Math.min(worst, face.dot(n.fromBufferAttribute(normal, corner)));
    }
  }
  return worst;
}

describe("shapes measured in metres", () => {
  test("a box shows as much of a surface as it has, whichever way its grain runs", () => {
    for (const grain of ["x", "y", "z"] as const) {
      const made = box(new Object3D(), [0.8, 0.024, 0.3], material, { grain });
      const { u, v } = spread(made.geometry);
      // Its largest faces are 0.8 by 0.3, and nothing is stretched beyond the box itself.
      expect(Math.max(u, v)).toBeCloseTo(0.8, 2);
      expect(Math.min(u, v)).toBeGreaterThan(0.29);
      expect(Math.min(u, v)).toBeLessThan(0.81);
    }
    // The grain runs along the texture's own length: across a shelf, up a post.
    const post = box(new Object3D(), [0.03, 1.9, 0.3], material, { grain: "y" });
    const position = post.geometry.getAttribute("position");
    const uv = post.geometry.getAttribute("uv");
    for (let i = 0; i < position.count; i += 37) {
      // On the faces that have height, texture u is that height.
      const sideways = i < (position.count / 6) * 2 || i >= (position.count / 6) * 4;
      if (sideways) {
        expect(uv.getX(i)).toBeCloseTo(position.getY(i), 6);
      }
    }
  });

  test("sheets, cylinders and rods are measured the same way", () => {
    expect(spread(sheet(new Object3D(), [4.5, 2.5], material).geometry)).toEqual({
      u: 4.5,
      v: 2.5,
    });
    const can = spread(cylinder(new Object3D(), 0.05, 0.2, material).geometry);
    expect(can.u).toBeCloseTo(2 * Math.PI * 0.05, 5);
    expect(can.v).toBeGreaterThan(0.19);
    // A rod's grain runs along it, so its length is along the texture.
    const leg = spread(rod(new Object3D(), [0, 0, 0], [0.3, 0.9, 0.2], 0.01, material).geometry);
    expect(leg.u).toBeGreaterThan(0.9);
    expect(leg.v).toBeCloseTo(2 * Math.PI * 0.01, 5);
    const stretched = metric(new RoundedBoxGeometry(1, 1, 1, 1, 0.1), 3, 2);
    expect(spread(stretched).u).toBeCloseTo(3, 5);
  });

  test("a cushion fits its box, is rounded by as much as it was asked, and is smooth all over", () => {
    const size: [number, number, number] = [0.48, 0.08, 0.46];
    const rounding: [number, number, number] = [0.05, 0.036, 0.05];
    const pad = cushion(size, rounding, 12);
    const position = pad.getAttribute("position");
    const normal = pad.getAttribute("normal");
    const p = new Vector3();
    const n = new Vector3();
    let widest = 0;
    let corner = 0;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i);
      n.fromBufferAttribute(normal, i);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(size[0] / 2 + 1e-6);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(size[1] / 2 + 1e-6);
      expect(Math.abs(p.z)).toBeLessThanOrEqual(size[2] / 2 + 1e-6);
      expect(n.length()).toBeCloseTo(1, 6);
      widest = Math.max(widest, Math.abs(p.x));
      corner = Math.max(corner, Math.abs(p.x) / (size[0] / 2) + Math.abs(p.z) / (size[2] / 2));
    }
    expect(widest).toBeCloseTo(size[0] / 2, 6);
    // A sharp corner would reach 2. A rounded one stops short of it.
    expect(corner).toBeLessThan(1.95);
    // Divided all over, not only along its edges: there are points well inside each face.
    const inside = Array.from({ length: position.count }, (_, i) =>
      p.fromBufferAttribute(position, i).clone(),
    ).filter(
      (point) =>
        Math.abs(point.y - size[1] / 2) < 1e-6 &&
        Math.abs(point.x) < 0.1 &&
        Math.abs(point.z) < 0.1,
    );
    expect(inside.length).toBeGreaterThan(8);
    // And smooth: no corner of any triangle faces far from the way the triangle itself does.
    expect(worstFacing(pad)).toBeGreaterThan(0.5);
  });

  test("bending a shape turns the way its surface faces along with it", () => {
    // A slab leant over sideways. Its top stays level; its sides lean with it, by exactly as much
    // as geometry says.
    const before = cushion([1, 0.2, 1], [0.02, 0.02, 0.02], 6);
    const flat = before.getAttribute("position").clone();
    const faced = before.getAttribute("normal").clone();
    const slab = reshape(before, (point) => {
      point.x += point.y * 0.8;
    });
    const normal = slab.getAttribute("normal");
    const position = slab.getAttribute("position");
    const n = new Vector3();
    let tops = 0;
    let sides = 0;
    for (let i = 0; i < position.count; i++) {
      n.fromBufferAttribute(normal, i);
      expect(n.length()).toBeCloseTo(1, 5);
      expect(position.getX(i)).toBeCloseTo(flat.getX(i) + flat.getY(i) * 0.8, 6);
      if (faced.getY(i) > 0.999) {
        expect(n.y).toBeCloseTo(1, 4);
        tops++;
      }
      if (faced.getX(i) > 0.999) {
        expect([n.x, n.y, n.z].map((value) => Math.round(value * 1000) / 1000)).toEqual([
          0.781, -0.625, 0,
        ]);
        sides++;
      }
    }
    expect(tops).toBeGreaterThan(4);
    expect(sides).toBeGreaterThan(4);
    // A dome raised on a flat face tilts the face around it, and leaves its middle level.
    const dome = reshape(cushion([1, 0.2, 1], [0.02, 0.02, 0.02], 10), (point) => {
      if (point.y > 0) {
        point.y += 0.2 * Math.cos(point.x * Math.PI) * Math.cos(point.z * Math.PI);
      }
    });
    const at = dome.getAttribute("position");
    const facing = dome.getAttribute("normal");
    let leant = 0;
    for (let i = 0; i < at.count; i++) {
      if (at.getY(i) < 0.1) {
        continue;
      }
      n.fromBufferAttribute(facing, i);
      if (Math.abs(at.getX(i)) < 1e-9 && Math.abs(at.getZ(i)) < 1e-9) {
        expect(n.y).toBeCloseTo(1, 3);
      }
      if (at.getX(i) > 0.2 && Math.abs(at.getZ(i)) < 1e-9) {
        expect(n.x).toBeGreaterThan(0.1);
        leant++;
      }
    }
    expect(leant).toBeGreaterThan(0);
  });

  test("a band between two loops closes on itself without a seam", () => {
    const loop = roundedLoop(0, 0, 0.2, 0.15, 0.03);
    const band = loft(new Object3D(), loop, 0.02, loop, 0, material) as Mesh;
    const position = band.geometry.getAttribute("position");
    const normal = band.geometry.getAttribute("normal");
    const uv = band.geometry.getAttribute("uv");
    const last = position.count - 2;
    // The loop's first points are repeated at its end, so that the texture can run on; they face
    // the same way.
    for (const side of [0, 1]) {
      expect(position.getX(side)).toBeCloseTo(position.getX(last + side), 9);
      expect(position.getY(side)).toBeCloseTo(position.getY(last + side), 9);
      expect(normal.getX(side)).toBeCloseTo(normal.getX(last + side), 9);
      expect(normal.getY(side)).toBeCloseTo(normal.getY(last + side), 9);
    }
    // Measured round the loop: its whole length is the loop's perimeter.
    const perimeter = 2 * (0.4 - 0.06) + 2 * (0.3 - 0.06) + 2 * Math.PI * 0.03;
    expect(uv.getX(last)).toBeGreaterThan(perimeter * 0.98);
    expect(uv.getX(last)).toBeLessThan(perimeter * 1.001);
    expect(uv.getY(1)).toBeCloseTo(0.02, 9);
  });
});

describe("surfaces", () => {
  test("every recipe is a whole one", () => {
    for (const [name, recipe] of Object.entries(RECIPES)) {
      const label = `${name}: `;
      // Sizes the graphics card can make smaller copies of, to be seen from far off.
      expect(`${label}${Number.isInteger(Math.log2(recipe.size))}`).toBe(`${label}true`);
      expect(recipe.tile).toBeGreaterThan(0);
      expect(recipe.relief).toBeGreaterThan(0);
      // A pixel no coarser than a millimetre or two: nothing in the room is seen from close enough
      // for that to show.
      expect(`${label}${(recipe.tile * 1000) / recipe.size <= 1.6}`).toBe(`${label}true`);
      expect(recipe.code).toContain(
        "void surface(vec2 uv, out vec3 colour, out float height, out float rough, out float shade)",
      );
      // Everything a surface is asked for, it says.
      for (const out of ["colour", "height", "rough", "shade"]) {
        expect(`${label}${new RegExp(`\\b${out} = `).test(recipe.code)}`).toBe(`${label}true`);
      }
      const count = (mark: string) => recipe.code.split(mark).length - 1;
      expect(`${label}${count("{")}`).toBe(`${label}${count("}")}`);
      expect(`${label}${count("(")}`).toBe(`${label}${count(")")}`);
    }
  });

  test("the pictures the room hangs are files the site serves", async () => {
    // The photograph on the desk, the two posters, the print on the blanket and the photograph on
    // the bookshelf. What they are called may change; that they are there may not.
    const wanted = Object.values(PICTURES);
    expect(wanted.length).toBe(5);
    for (const path of wanted) {
      expect(
        `${path}: ${await Bun.file(new URL(`../public${path}`, import.meta.url)).exists()}`,
      ).toBe(`${path}: true`);
    }
    // And the room asks for them by those names and no others.
    const sources = await Promise.all(
      ["room.ts", "desk.ts", "furniture.ts"].map((name) =>
        Bun.file(new URL(`../src/room/scene/${name}`, import.meta.url)).text(),
      ),
    );
    expect([...sources.join("\n").matchAll(/"(\/img\/[^"]+)"/g)]).toHaveLength(0);
  });
});

describe("what is heard", () => {
  test("a recording of rain is made to go round with no silence in it and no join", () => {
    // A recording as an mp3 holds it: a silence packed at either end, and between them rain, which
    // is noise.
    const rate = 8000;
    const length = rate * 12;
    const begins = 530;
    const ends = length - 3170;
    let seed = 7;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const sides = [0, 1].map(() =>
      Float32Array.from({ length }, (_, i) => (i >= begins && i < ends ? random() * 0.4 - 0.2 : 0)),
    );
    const before = sides.map((side) => side.slice());
    const made = round({
      sampleRate: rate,
      length,
      numberOfChannels: 2,
      getChannelData: (side: number) => sides[side]!,
    } as unknown as AudioBuffer);

    // It goes round within the part that sounds, from two seconds short of its end to its
    // beginning.
    const from = Math.round(made.from * rate);
    const to = Math.round(made.to * rate);
    const lap = 2 * rate;
    expect(Math.abs(from - begins)).toBeLessThanOrEqual(2);
    expect(Math.abs(to - (ends - lap))).toBeLessThanOrEqual(2);
    const loudness = (data: Float32Array, start: number, count: number) =>
      Math.sqrt(data.subarray(start, start + count).reduce((sum, v) => sum + v * v, 0) / count);
    sides.forEach((side, which) => {
      const was = before[which]!;
      const usual = loudness(was, begins + lap, to - begins - lap);
      // Past its first two seconds nothing has been touched.
      for (let i = from + lap; i < to; i += 97) {
        expect(side[i]).toBe(was[i]);
      }
      // The first of them takes up exactly where the last of what goes round leaves off, as the
      // recording itself went on.
      expect(side[from]).toBeCloseTo(was[to]!, 6);
      expect(side[from + 1]).toBeCloseTo(was[to + 1]!, 3);
      // And all the way through them it is as loud as it is anywhere, neither dipping nor swelling.
      for (let start = from; start + 400 <= from + lap; start += 400) {
        const here = 20 * Math.log10(loudness(side, start, 400) / usual);
        expect(Math.abs(here)).toBeLessThan(1.5);
      }
      // By the end of them it is the recording again.
      expect(side[from + lap - 1]).toBeCloseTo(was[from + lap - 1]!, 3);
    });
  });

  test("a recording too short to spare two seconds gives up a quarter of itself instead", () => {
    const rate = 8000;
    const length = rate * 2;
    const data = Float32Array.from({ length }, (_, i) => Math.sin(i * 0.37) * 0.3 + 0.05);
    const made = round({
      sampleRate: rate,
      length,
      numberOfChannels: 1,
      getChannelData: () => data,
    } as unknown as AudioBuffer);
    expect(made.from).toBe(0);
    expect(made.begin).toBe(0);
    expect(made.to).toBeCloseTo(1.5, 3);
  });

  /** A recording with sound in it from one sample to another, and silence outside them. */
  const sounding = (
    rate: number,
    seconds: number,
    from: number,
    to: number,
    loud = (_i: number) => 0.2,
  ) => {
    const length = Math.round(rate * seconds);
    const data = Float32Array.from({ length }, (_, i) =>
      i >= from && i < to ? loud(i) * (i % 2 ? 1 : -1) : 0,
    );
    return {
      sampleRate: rate,
      length,
      duration: length / rate,
      numberOfChannels: 1,
      getChannelData: () => data,
    } as unknown as AudioBuffer;
  };

  test("a piece of music goes round from its first sound to its last, unless it is told otherwise", () => {
    const rate = 1000;
    const piece = sounding(rate, 70, 580, 66400);
    // Left to itself: the silence it was packed with is left out, and that is all.
    expect(whole(piece)).toMatchObject({ begin: 0.58, from: 0.58, to: 66.4 });
    // One whose round ends on a rest says how long its round is, and the rest is kept.
    expect(whole(piece, 0, 66)).toMatchObject({ begin: 0.58, from: 0.58, to: 66.58 });
    // One with a way in is begun at its first sound, and goes round from the end of that.
    const led = whole(piece, 6, 53.5);
    expect(led.begin).toBeCloseTo(0.58, 9);
    expect(led.from).toBeCloseTo(6.58, 9);
    expect(led.to).toBeCloseTo(60.08, 9);
    // And none is sent round past the end of what there is of it.
    expect(whole(piece, 6, 90).to).toBe(70);
  });

  test("the click of a switch is played from the click, not from what leads up to it", () => {
    // Silence, then a finger finding the switch, then the click, then the spring.
    const rate = 48000;
    const click = sounding(rate, 0.576, 2070, 18410, (i) =>
      i < 4756 ? 0.02 : i < 5760 ? 0.5 : 0.04,
    );
    const found = struck(click);
    expect(found.from).toBeCloseTo(4756 / rate - 0.001, 6);
    expect(found.from + found.lasts).toBeCloseTo(18410 / rate, 6);
    // One that begins with its click is played from its beginning.
    expect(struck(sounding(rate, 0.1, 0, 2000)).from).toBe(0);
  });
});

describe("keeping up", () => {
  /**
   * Draws `count` frames, each `ms` after the last, and says how many times the step changed.
   * `clock` is kept between runs.
   */
  const clock = { now: 100 };
  function run(
    keeping: Keeping,
    count: number,
    ms: number | ((i: number) => number),
    paced = false,
  ): number {
    let changes = 0;
    for (let i = 0; i < count; i++) {
      clock.now += (typeof ms === "number" ? ms : ms(i)) / 1000;
      if (keeping.frame(clock.now, paced)) {
        changes++;
      }
    }
    return changes;
  }
  /**
   * One that has drawn its first frame, which is not counted: there was nothing before it to have
   * been waited for since.
   */
  const fresh = (steps = 6, best = 0) => {
    const keeping = new Keeping(steps, best);
    expect(run(keeping, 1, 16.7)).toBe(0);
    return keeping;
  };

  test("a machine that draws every frame in time is asked for all of the room, and goes on being", () => {
    const keeping = fresh();
    expect(run(keeping, 5000, 16.7)).toBe(0);
    expect(keeping.step).toBe(0);
    // A frame dropped now and then is not failing; nor is a quarter of them. A third is.
    expect(run(keeping, 4000, (i) => (i % 4 ? 16.7 : 33.3))).toBe(0);
    expect(keeping.step).toBe(0);
    expect(run(keeping, 40, (i) => (i % 3 ? 16.7 : 33.3))).toBe(1);
    expect(keeping.step).toBe(1);
  });

  test("one that cannot gives something up within a second or so, and goes on giving up until it can", () => {
    const keeping = fresh();
    // Thirty frames a second on a screen that shows sixty: a step at the end of each lot of forty.
    expect(run(keeping, 39, 33.3)).toBe(0);
    expect(run(keeping, 1, 33.3)).toBe(1);
    expect(keeping.step).toBe(1);
    run(keeping, 40, 33.3);
    expect(keeping.step).toBe(2);
    // And once it is keeping up, it gives up no more.
    expect(run(keeping, 400, 16.7)).toBe(0);
    expect(keeping.step).toBe(2);
    // There is only so much to give up.
    run(keeping, 4000, 33.3);
    expect(keeping.step).toBe(5);
  });

  test("one that is nowhere near keeping up is not made to wait out forty frames, and gives up two steps at a time", () => {
    const keeping = fresh();
    // Eight frames a second: a second and a half is twelve of them.
    expect(run(keeping, 11, 125)).toBe(0);
    expect(run(keeping, 1, 125)).toBe(1);
    expect(keeping.step).toBe(2);
    run(keeping, 12, 125);
    expect(keeping.step).toBe(4);
    run(keeping, 12, 125);
    expect(keeping.step).toBe(5);
    // And one slower still is judged on a handful.
    const crawling = fresh();
    expect(run(crawling, 5, 400)).toBe(0);
    expect(run(crawling, 1, 400)).toBe(1);
    expect(crawling.step).toBe(2);
  });

  test("a pause is not a slow frame, and nor is a frame drawn at leisure", () => {
    const keeping = fresh();
    // Coming back to the room after a while, over and over.
    expect(run(keeping, 200, (i) => (i % 2 ? 16.7 : 5000))).toBe(0);
    // At rest in the room every other frame is left undrawn, and the frames that are drawn are
    // twice as far apart.
    expect(run(keeping, 2000, 33.3, true)).toBe(0);
    // The first frame after that was waited for as long, and is not counted either: so going in and
    // out of rest is never mistaken for falling behind.
    for (let i = 0; i < 60; i++) {
      run(keeping, 3, 33.3, true);
      run(keeping, 1, 33.3);
      expect(run(keeping, 1, 16.7)).toBe(0);
    }
    expect(keeping.step).toBe(0);
  });

  test("a browser that draws thirty frames a second to save a battery is not taken for a machine that cannot keep up", () => {
    const saving = fresh();
    saving.cadence(33.4);
    expect(run(saving, 3000, 33.3)).toBe(0);
    expect(saving.step).toBe(0);
    // But one that cannot keep up even with that still is.
    run(saving, 40, 66.7);
    expect(saving.step).toBe(1);
    // A screen that shows more than sixty a second does not ask for more of the machine than sixty.
    const fast = fresh();
    fast.cadence(8.3);
    expect(run(fast, 3000, 16.7)).toBe(0);
    run(fast, 40, 33.3);
    expect(fast.step).toBe(1);
    // And a pace that makes no sense is not believed.
    for (const odd of [0, -5, NaN, Infinity, 400]) {
      const keeping = fresh();
      keeping.cadence(odd);
      run(keeping, 40, 33.3);
      expect(keeping.step).toBe(1);
    }
  });

  test("what was given up is given back, a step at a time, to a machine that then keeps up with ease for a good while", () => {
    const keeping = fresh();
    run(keeping, 80, 33.3);
    expect(keeping.step).toBe(2);
    // Six hundred frames in good time: ten seconds of them.
    expect(run(keeping, 599, 16.7)).toBe(0);
    expect(run(keeping, 1, 16.7)).toBe(1);
    expect(keeping.step).toBe(1);
    // A frame dropped here and there is still ease: more than one in forty is not.
    expect(run(keeping, 560, (i) => (i % 40 === 7 ? 33.3 : 16.7))).toBe(0);
    expect(run(keeping, 80, (i) => (i % 40 === 7 || i % 40 === 20 ? 33.3 : 16.7))).toBe(0);
    expect(run(keeping, 599, 16.7)).toBe(0);
    expect(run(keeping, 1, 16.7)).toBe(1);
    expect(keeping.step).toBe(0);
    expect(run(keeping, 3000, 16.7)).toBe(0);
  });

  test("a step that is given back and cannot be held is taken away at once, and not offered again for a long while", () => {
    /**
     * Falls behind for as long as it is asked for more than it can do: until something is given up.
     * Says how many frames that took.
     */
    const struggle = (keeping: Keeping, ms = 33.3) => {
      for (let i = 1; i <= 400; i++) {
        if (run(keeping, 1, ms)) {
          return i;
        }
      }
      throw new Error("Nothing was given up");
    };
    /** Keeps up with ease until something is given back. */
    const recover = (keeping: Keeping) => {
      for (let i = 1; i <= 4000; i++) {
        if (run(keeping, 1, 16.7)) {
          return i;
        }
      }
      throw new Error("Nothing was given back");
    };
    const keeping = fresh();
    struggle(keeping);
    expect(recover(keeping)).toBe(600);
    expect(keeping.step).toBe(0);
    // It is on trial: a quarter of its frames slow is not failing, and is enough.
    const tried = clock.now;
    expect(run(keeping, 40, (i) => (i % 4 ? 16.7 : 33.3))).toBe(1);
    expect(keeping.step).toBe(1);
    // Taken away, not taken away twice over, however slow the trial was.
    const again = fresh();
    struggle(again);
    recover(again);
    expect(struggle(again, 125)).toBe(12);
    expect(again.step).toBe(1);
    // For five minutes it keeps up as easily as before, and is offered nothing.
    while (clock.now - tried < 299) {
      expect(run(keeping, 40, 16.7)).toBe(0);
    }
    expect(keeping.step).toBe(1);
    // Then it is tried once more; and failing again, is left alone four times as long.
    recover(keeping);
    expect(keeping.step).toBe(0);
    expect(clock.now - tried).toBeLessThan(303);
    const second = clock.now;
    expect(struggle(keeping)).toBe(40);
    expect(keeping.step).toBe(1);
    while (clock.now - second < 1199) {
      expect(run(keeping, 40, 16.7)).toBe(0);
    }
    recover(keeping);
    expect(keeping.step).toBe(0);
    expect(clock.now - second).toBeLessThan(1204);
    // A step that stands its trial is kept on the usual terms: a few slow frames afterwards cost
    // nothing.
    run(keeping, 400, 16.7);
    expect(run(keeping, 400, (i) => (i % 4 ? 16.7 : 33.3))).toBe(0);
    expect(keeping.step).toBe(0);
  });

  test("a machine that is to be gone easy on starts with less, and is never given more than that", () => {
    const keeping = fresh(6, 3);
    expect(keeping.step).toBe(3);
    expect(run(keeping, 6000, 16.7)).toBe(0);
    expect(keeping.step).toBe(3);
    run(keeping, 80, 33.3);
    expect(keeping.step).toBe(5);
    run(keeping, 1300, 16.7);
    expect(keeping.step).toBe(3);
    expect(run(keeping, 6000, 16.7)).toBe(0);
  });
});
