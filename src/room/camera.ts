import { snapView, viewAt, type DeskLayout, type View } from "./layout.ts";
import { MONITOR } from "./monitor.ts";

export type Vec3 = [number, number, number];
/** Row-major 3x3 homography. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

/** Vertical field of view: narrow while facing the screen, wider once the room is in view. */
export const FOV = (38 * Math.PI) / 180;
const ROOM_FOV = (46 * Math.PI) / 180;
const WIDEST_FOV = (62 * Math.PI) / 180;

/**
 * The room's field of view. A narrow window gets a taller one, so the desk's surroundings stay in
 * the picture.
 */
function roomFov(aspect: number): number {
  const across = Math.tan(ROOM_FOV / 2) * 1.5;
  return Math.min(WIDEST_FOV, Math.max(ROOM_FOV, 2 * Math.atan(across / aspect)));
}
/**
 * How much less of the room a narrow window sees to either side than a wide one does, in radians. A
 * window taller than it is wide cannot be given all of it back in its field of view, which would
 * bend the room out of shape, so it is given the rest in how far it can be turned to look (see
 * `Look.pan`).
 */
export function unseen(aspect: number): number {
  return Math.max(
    0,
    Math.atan(Math.tan(ROOM_FOV / 2) * 1.5) - Math.atan(Math.tan(roomFov(aspect) / 2) * aspect),
  );
}
const NEAR = 0.03;
const FAR = 40;

/** Zoom distance, in the units of `u`, between the monitor filling the view and the whole room. */
export const ROOM_SPAN = 0.95;
/** Where the camera ends up, and what it looks at, once the room is in view. */
export const ROOM_VIEW = {
  position: [1.86, 1.56, 2.76] as Vec3,
  target: [-0.1, 0.98, -0.15] as Vec3,
};

const sin = Math.sin(MONITOR.tilt);
const cos = Math.cos(MONITOR.tilt);
/** The screen's own axes in the room: across it, up it, and out of the glass. */
export const SCREEN_X: Vec3 = [1, 0, 0];
export const SCREEN_Y: Vec3 = [0, cos, -sin];
export const SCREEN_Z: Vec3 = [0, sin, cos];

const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const length = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const normalize = (a: Vec3): Vec3 => {
  const l = length(a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const ease = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** A point of the desktop, in room coordinates, `lift` metres in front of the glass. */
export function onScreen(layout: DeskLayout, px: number, py: number, lift = 0): Vec3 {
  const metres = MONITOR.pictureW / layout.desk.w;
  const x = (px - layout.desk.w / 2) * metres;
  const y = (layout.desk.h / 2 - py) * metres;
  return add(add(add(MONITOR.centre, SCREEN_X, x), SCREEN_Y, y), SCREEN_Z, lift);
}

function slerp(a: Vec3, b: Vec3, t: number): Vec3 {
  const angle = Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
  if (angle < 1e-6) {
    return a;
  }
  const ka = Math.sin((1 - t) * angle) / Math.sin(angle);
  const kb = Math.sin(t * angle) / Math.sin(angle);
  return [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
}

/** Rotates `v` about the unit `axis`. */
function rotate(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return add(add([v[0] * c, v[1] * c, v[2] * c], cross(axis, v), s), axis, dot(axis, v) * (1 - c));
}

/**
 * Looking around. `yaw` and `pitch` carry the camera round what it is looking at, to one side and
 * up, in radians. `pan` turns it where it stands, to its left, so that it looks to one side of
 * that.
 */
export interface Look {
  yaw: number;
  pitch: number;
  pan?: number;
}

/**
 * A camera anywhere in the room, looking at anything: where it is, what it looks at, and how wide
 * it sees. It may be tipped over about its line of sight; may see nearer than a camera in the room
 * needs to; may be focused on something other than the screen, so many metres off; its view may
 * have gone dark at the edges, or altogether, as an eye's does when it is put to an eyepiece; and
 * it may be let in more light than the room is seen by, as an eye lets in when it looks at one
 * thing in a dim place, from 0, which is none, to 1. And it may see by the desk lamp's light as an
 * eye does that has been looking at what the lamp lights for a while, to which that light is less
 * orange than it is: `cool`, from 0, which is not at all, to 1.
 *
 * Which way is up in its picture is the room's own up, unless it is given another: as a camera that
 * looks straight down has to be, since the room's up is then no way across its picture at all. And
 * it may see surfaces shade one another from less far off than they do in the room at large,
 * `shade` metres: as one that is close over a small thing has to, or the thing sits in a smudge.
 */
export interface Shot {
  position: Vec3;
  target: Vec3;
  fov: number;
  up?: Vec3;
  shade?: number;
  roll?: number;
  near?: number;
  focus?: number;
  dark?: number;
  lift?: number;
  cool?: number;
}

export interface Pose extends Shot {
  aspect: number;
  near: number;
  far: number;
  /** Desktop px to canvas CSS px. */
  toCanvas: Mat3;
  /** The same for the plane of the bezel's opening, in front of the glass. */
  lipToCanvas: Mat3;
  /**
   * Set while the camera faces the screen squarely: the mapping is then this plain scale and
   * offset.
   */
  flat: View | null;
  /** 0 up to the monitor filling the view, 1 with the whole room in view. */
  room: number;
}

/** Rows of `projection * view`, each [x, y, z, w]. */
function viewProjection(
  position: Vec3,
  target: Vec3,
  aspect: number,
  fov: number,
  roll = 0,
  near = NEAR,
  upward: Vec3 = [0, 1, 0],
): number[][] {
  const f = normalize(sub(target, position));
  const level = normalize(cross(f, upward));
  const upright = cross(level, f);
  // Tipped over about its line of sight, its right goes towards what was its up.
  const r = add(
    [level[0] * Math.cos(roll), level[1] * Math.cos(roll), level[2] * Math.cos(roll)],
    upright,
    Math.sin(roll),
  );
  const up = cross(r, f);
  const view = [
    [r[0], r[1], r[2], -dot(r, position)],
    [up[0], up[1], up[2], -dot(up, position)],
    [-f[0], -f[1], -f[2], dot(f, position)],
    [0, 0, 0, 1],
  ];
  const t = 1 / Math.tan(fov / 2);
  const projection = [
    [t / aspect, 0, 0, 0],
    [0, t, 0, 0],
    [0, 0, (FAR + near) / (near - FAR), (2 * FAR * near) / (near - FAR)],
    [0, 0, -1, 0],
  ];
  return projection.map((row) =>
    [0, 1, 2, 3].map(
      (c) =>
        row[0]! * view[0]![c]! +
        row[1]! * view[1]![c]! +
        row[2]! * view[2]![c]! +
        row[3]! * view[3]![c]!,
    ),
  );
}

/**
 * The homography from desktop px, on a plane `lift` metres in front of the glass, to canvas CSS px.
 */
function homography(
  layout: DeskLayout,
  vp: number[][],
  viewW: number,
  viewH: number,
  lift: number,
): Mat3 {
  const metres = MONITOR.pictureW / layout.desk.w;
  return mapped(
    vp,
    viewW,
    viewH,
    onScreen(layout, 0, 0, lift),
    [SCREEN_X[0] * metres, SCREEN_X[1] * metres, SCREEN_X[2] * metres],
    [-SCREEN_Y[0] * metres, -SCREEN_Y[1] * metres, -SCREEN_Y[2] * metres],
  );
}

/**
 * The homography from a flat thing in the room to canvas CSS px: the thing is measured from
 * `origin`, which is where its top left corner is, in steps of `across` to its right and `down` it.
 */
function mapped(
  vp: number[][],
  viewW: number,
  viewH: number,
  origin: Vec3,
  across: Vec3,
  down: Vec3,
): Mat3 {
  const apply = (v: Vec3, w: number) =>
    [0, 1, 3].map(
      (row) => vp[row]![0]! * v[0] + vp[row]![1]! * v[1] + vp[row]![2]! * v[2] + vp[row]![3]! * w,
    );
  const a = apply(across, 0);
  const b = apply(down, 0);
  const o = apply(origin, 1);
  const col = (i: number): [number, number, number] => [a[i]!, b[i]!, o[i]!];
  const x = col(0);
  const y = col(1);
  const w = col(2);
  return [
    ...x.map((v, i) => (viewW / 2) * (v + w[i]!)),
    ...y.map((v, i) => (viewH / 2) * (w[i]! - v)),
    ...w,
  ] as Mat3;
}

export function invert([a, b, c, d, e, f, g, h, i]: Mat3): Mat3 {
  const A = e * i - f * h;
  const B = f * g - d * i;
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    A / det,
    (c * h - b * i) / det,
    (b * f - c * e) / det,
    B / det,
    (a * i - c * g) / det,
    (c * d - a * f) / det,
    C / det,
    (b * g - a * h) / det,
    (a * e - b * d) / det,
  ];
}

export function project(m: Mat3, x: number, y: number): [number, number] {
  const w = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
}

/**
 * How far in front of the camera a point of a plane is, in metres along the way it looks: less than
 * nothing if it is behind it.
 */
export const ahead = (m: Mat3, x: number, y: number): number => m[6] * x + m[7] * y + m[8];
/** How near the camera a thing can be, in metres, and still be seen by it. */
const CLOSE = 0.02;

/**
 * Whether any of the monitor's glass could be seen by a camera: whether it is in front of it, and
 * any of the opening it is seen through falls within a window `viewW` by `viewH`. From the room it
 * always can. From some of the places the camera goes to look at other things, it cannot.
 */
export function inSight(pose: Pose, layout: DeskLayout, viewW: number, viewH: number): boolean {
  if (pose.flat) {
    return true;
  }
  // The opening, and round it the rim that the picture's light catches.
  const out = ((MONITOR.margin + MONITOR.flare) / MONITOR.pictureW + 0.06) * layout.desk.w;
  const m = pose.lipToCanvas;
  const corners = [
    [-out, -out],
    [layout.desk.w + out, -out],
    [layout.desk.w + out, layout.desk.h + out],
    [-out, layout.desk.h + out],
  ] as const;
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  const take = (x: number, y: number) => {
    const [px, py] = project(m, x, y);
    left = Math.min(left, px);
    right = Math.max(right, px);
    top = Math.min(top, py);
    bottom = Math.max(bottom, py);
  };
  // With some of it behind the camera, it is beside the camera: and what there is of it in front is
  // all of it that there is to see. Each of its edges that passes the camera is followed as far as
  // that, and no further.
  corners.forEach(([x, y], i) => {
    const [nx, ny] = corners[(i + 1) % 4]!;
    const here = ahead(m, x, y) - CLOSE;
    const there = ahead(m, nx, ny) - CLOSE;
    if (here >= 0) {
      take(x, y);
    }
    if (here < 0 !== there < 0) {
      take(x + ((nx - x) * here) / (here - there), y + ((ny - y) * here) / (here - there));
    }
  });
  // With all of it behind the camera there is nothing to see, and nothing has been found to be
  // anywhere.
  return right > 0 && left < viewW && bottom > 0 && top < viewH;
}

/** The largest magnification of the desktop anywhere on screen, in canvas px per desktop px. */
export function magnification(pose: Pose, layout: DeskLayout): number {
  if (pose.flat) {
    return pose.flat.scale;
  }
  let most = 0;
  for (const [x, y] of [
    [0, 0],
    [layout.desk.w, 0],
    [0, layout.desk.h],
    [layout.desk.w, layout.desk.h],
    [layout.desk.w / 2, layout.desk.h / 2],
  ] as const) {
    // A part of it that is beside the camera, or behind it, is seen at no size that means anything.
    if (ahead(pose.toCanvas, x, y) < CLOSE) {
      continue;
    }
    const p = project(pose.toCanvas, x, y);
    const dx = project(pose.toCanvas, x + 1, y);
    const dy = project(pose.toCanvas, x, y + 1);
    most = Math.max(
      most,
      Math.hypot(dx[0] - p[0], dx[1] - p[1]),
      Math.hypot(dy[0] - p[0], dy[1] - p[1]),
    );
  }
  return most;
}

export interface PoseOptions {
  /** Looking around, in radians. It only takes effect as the room comes into view. */
  look?: Look;
  /** At rest: round a flat view to whole device pixels of this ratio, for sharp text. */
  snap?: number;
}

/**
 * The camera for zoom level `u`. Up to `layout.far` it backs straight away from
 * the screen, so the page is seen flat and at a plain scale. Beyond that it
 * swings out to `ROOM_VIEW`.
 */
export function poseAt(
  layout: DeskLayout,
  u: number,
  viewW: number,
  viewH: number,
  options: PoseOptions = {},
): Pose {
  const beyond = Math.max(0, (u - layout.far) / ROOM_SPAN);
  let view = viewAt(layout, Math.min(u, layout.far), viewW, viewH);
  if (beyond === 0 && options.snap) {
    view = snapView(view, options.snap);
  }

  // The camera that sees the screen as `view` describes it: square on, centred on the same point.
  const metres = MONITOR.pictureW / layout.desk.w;
  const aspect = viewW / viewH;
  let target = onScreen(
    layout,
    (viewW / 2 - view.x) / view.scale,
    (viewH / 2 - view.y) / view.scale,
  );
  let direction = SCREEN_Z;
  let distance = (viewH * metres) / (2 * view.scale * Math.tan(FOV / 2));
  let fov = FOV;

  if (beyond > 0) {
    const swing = ease(beyond);
    const offset = sub(ROOM_VIEW.position, ROOM_VIEW.target);
    direction = slerp(SCREEN_Z, normalize(offset), swing);
    distance *= (length(offset) / distance) ** beyond;
    target = add(target, sub(ROOM_VIEW.target, target), swing);
    fov += (roomFov(aspect) - FOV) * swing;
    if (options.look) {
      direction = rotate(direction, [0, 1, 0], options.look.yaw * swing);
      const side = normalize(cross([0, 1, 0], direction));
      direction = rotate(direction, side, -options.look.pitch * swing);
    }
  }

  const position = add(target, direction, distance);
  const pan = (options.look?.pan ?? 0) * ease(beyond);
  if (pan) {
    target = add(position, rotate(sub(target, position), [0, 1, 0], pan));
  }
  const vp = viewProjection(position, target, aspect, fov);
  const flat = beyond === 0 ? view : null;
  return {
    position,
    target,
    fov,
    aspect,
    near: NEAR,
    far: FAR,
    toCanvas: flat
      ? [flat.scale, 0, flat.x, 0, flat.scale, flat.y, 0, 0, 1]
      : homography(layout, vp, viewW, viewH, 0),
    lipToCanvas: homography(layout, vp, viewW, viewH, MONITOR.lip),
    flat,
    room: Math.min(1, beyond),
  };
}

/**
 * The camera as a shot has it, with where that puts the page on the monitor: which may be nowhere
 * in the picture.
 */
export function poseOf(layout: DeskLayout, shot: Shot, viewW: number, viewH: number): Pose {
  const aspect = viewW / viewH;
  const near = shot.near ?? NEAR;
  const vp = viewProjection(shot.position, shot.target, aspect, shot.fov, shot.roll, near, shot.up);
  return {
    ...shot,
    aspect,
    near,
    far: FAR,
    toCanvas: homography(layout, vp, viewW, viewH, 0),
    lipToCanvas: homography(layout, vp, viewW, viewH, MONITOR.lip),
    flat: null,
    room: 1,
  };
}

/**
 * Where a camera sees a flat thing that is anywhere in the room, as the mapping from the thing's
 * own measure to canvas CSS px: `origin` is its top left corner, and `across` and `down` are one
 * step of its measure each way. It is how something drawn flat is laid over the room exactly where
 * the room has it: see `tilt` in surface.ts.
 */
export function seen(
  shot: Shot,
  viewW: number,
  viewH: number,
  origin: Vec3,
  across: Vec3,
  down: Vec3,
): Mat3 {
  return mapped(
    viewProjection(
      shot.position,
      shot.target,
      viewW / viewH,
      shot.fov,
      shot.roll,
      shot.near ?? NEAR,
      shot.up,
    ),
    viewW,
    viewH,
    origin,
    across,
    down,
  );
}

/** For checking that the flat shortcut and the full projection agree. */
export function projectedByCamera(
  pose: Pose,
  layout: DeskLayout,
  viewW: number,
  viewH: number,
): Mat3 {
  return homography(
    layout,
    viewProjection(pose.position, pose.target, pose.aspect, pose.fov),
    viewW,
    viewH,
    0,
  );
}
