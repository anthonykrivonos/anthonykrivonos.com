/**
 * Small builders, so the room reads as a list of things and where they go.
 *
 * Surfaces are measured in metres: every shape made here that takes a
 * repeating surface is mapped so that one unit of texture is one metre of the
 * thing, whatever its size. A plank and a pencil then show the same grain.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type Material,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export type Axis = "x" | "y" | "z";

export interface Place {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  /** Edge rounding. Everything real has some. */
  radius?: number;
  /** Set false for things that should not cast a shadow. */
  shadow?: boolean;
  /** Which way the grain of a box runs. */
  grain?: Axis;
}

export function place<T extends Object3D>(parent: Object3D, object: T, at: Place = {}): T {
  object.position.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
  object.rotation.set(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0);
  object.traverse((node) => {
    node.castShadow = at.shadow !== false;
    node.receiveShadow = true;
  });
  parent.add(object);
  return object;
}

/** Stretches a shape's texture coordinates, which run from 0 to 1, over `u` by `v` metres. */
export function metric<T extends BufferGeometry>(geometry: T, u: number, v: number): T {
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  }
  return geometry;
}

const AXES: Axis[] = ["x", "y", "z"];

/**
 * Maps each face of a box by its own two directions, in metres, with `grain` running along the
 * texture where it can.
 */
export function boxed(geometry: BufferGeometry, grain: Axis): void {
  const position = geometry.getAttribute("position");
  const uv = geometry.getAttribute("uv");
  const perFace = position.count / 6;
  for (let i = 0; i < position.count; i++) {
    const across = AXES[Math.floor(i / perFace / 2)]!;
    const [a, b] = AXES.filter((axis) => axis !== across) as [Axis, Axis];
    const [u, v] = b === grain ? [b, a] : [a, b];
    const at = { x: position.getX(i), y: position.getY(i), z: position.getZ(i) };
    uv.setXY(i, at[u], at[v]);
  }
}

/**
 * Bends a shape: `warp` moves each of its points. The way each part of the surface faces is carried
 * along with it, so that a smooth shape stays smooth however it is bent.
 */
export function reshape<T extends BufferGeometry>(geometry: T, warp: (point: Vector3) => void): T {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const p = new Vector3();
  const n = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  const moved = new Vector3();
  const along = new Vector3();
  const across = new Vector3();
  const SMALL = 1e-4;
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    n.fromBufferAttribute(normal, i);
    // Two directions lying in the surface here. Where they end up says which way the surface faces
    // afterwards.
    along
      .set(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0)
      .cross(n)
      .normalize();
    across.crossVectors(n, along);
    a.copy(p).addScaledVector(along, SMALL);
    b.copy(p).addScaledVector(across, SMALL);
    moved.copy(p);
    warp(moved);
    warp(a);
    warp(b);
    n.crossVectors(a.sub(moved), b.sub(moved)).normalize();
    position.setXYZ(i, moved.x, moved.y, moved.z);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

/**
 * A padded shape: a box rounded off by `round` along each of its directions, and divided finely all
 * over, so that it can be dented and plumped with `reshape`. (The box below keeps all its divisions
 * for its edges, and has flat faces that cannot be bent.)
 */
export function cushion(
  [w, h, d]: [number, number, number],
  round: [number, number, number],
  divisions: number,
  grain: Axis = "x",
): BufferGeometry {
  const geometry = new BoxGeometry(w, h, d, divisions, divisions, divisions);
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const half = [w / 2, h / 2, d / 2];
  const p = [0, 0, 0];
  const out = [0, 0, 0];
  for (let i = 0; i < position.count; i++) {
    p[0] = position.getX(i);
    p[1] = position.getY(i);
    p[2] = position.getZ(i);
    // How far the point lies outside the box that is left when the rounding is taken off, measured
    // in roundings.
    let length = 0;
    for (let k = 0; k < 3; k++) {
      const flat = half[k]! - round[k]!;
      out[k] = (p[k]! - Math.min(flat, Math.max(-flat, p[k]!))) / round[k]!;
      length += out[k]! * out[k]!;
    }
    length = Math.sqrt(length) || 1;
    for (let k = 0; k < 3; k++) {
      const flat = half[k]! - round[k]!;
      p[k] = Math.min(flat, Math.max(-flat, p[k]!)) + (out[k]! / length) * round[k]!;
      out[k] = out[k]! / length / round[k]!;
    }
    const scale = Math.hypot(out[0]!, out[1]!, out[2]!) || 1;
    position.setXYZ(i, p[0], p[1], p[2]);
    normal.setXYZ(i, out[0]! / scale, out[1]! / scale, out[2]! / scale);
  }
  boxed(geometry, grain);
  return geometry;
}

/**
 * Maps a padded shape as a cloth laid over it lies: across it and along it in metres, as seen from
 * above, and on down its sides by as much as they drop. A picture printed on the cloth then runs
 * over the edge without a break.
 */
export function draped(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  geometry.computeBoundingBox();
  const top = geometry.boundingBox!.max.y;
  for (let i = 0; i < position.count; i++) {
    const nx = normal.getX(i);
    const nz = normal.getZ(i);
    const level = Math.hypot(nx, nz) || 1;
    const drop = top - position.getY(i);
    uv.setXY(i, position.getX(i) + (drop * nx) / level, position.getZ(i) + (drop * nz) / level);
  }
  return geometry;
}

/** A box with softened edges. */
export function box(
  parent: Object3D,
  [w, h, d]: [number, number, number],
  material: Material | Material[],
  at: Place = {},
): Mesh<RoundedBoxGeometry> {
  const radius = Math.min(at.radius ?? 0.003, w / 2, h / 2, d / 2);
  const geometry = new RoundedBoxGeometry(
    w,
    h,
    d,
    radius > 0.006 ? 3 : radius > 0.0025 ? 2 : 1,
    radius,
  );
  boxed(geometry, at.grain ?? (w >= h && w >= d ? "x" : h >= d ? "y" : "z"));
  return place(parent, new Mesh(geometry, material), at);
}

/** A cylinder or cone standing on y. `radius` is one number, or [top, bottom]. */
export function cylinder(
  parent: Object3D,
  radius: number | [number, number],
  height: number,
  material: Material,
  at: Place = {},
  segments = 32,
  open = false,
): Mesh<CylinderGeometry, Material> {
  const [top, bottom] = typeof radius === "number" ? [radius, radius] : radius;
  const geometry = metric(
    new CylinderGeometry(top, bottom, height, segments, 1, open),
    2 * Math.PI * Math.max(top, bottom),
    height,
  );
  return place(parent, new Mesh(geometry, material), at);
}

export function sphere(
  parent: Object3D,
  radius: number,
  material: Material,
  at: Place = {},
  segments = 32,
): Mesh<SphereGeometry, Material> {
  return place(
    parent,
    new Mesh(
      metric(
        new SphereGeometry(radius, segments, Math.round(segments * 0.6)),
        2 * Math.PI * radius,
        Math.PI * radius,
      ),
      material,
    ),
    at,
  );
}

/** A flat picture: its texture runs once across it. */
export function panel(
  parent: Object3D,
  [w, h]: [number, number],
  material: Material,
  at: Place = {},
): Mesh<PlaneGeometry, Material> {
  return place(parent, new Mesh(new PlaneGeometry(w, h), material), at);
}

/** A flat surface, measured in metres like everything else. */
export function sheet(
  parent: Object3D,
  [w, h]: [number, number],
  material: Material,
  at: Place = {},
): Mesh<PlaneGeometry, Material> {
  return place(parent, new Mesh(metric(new PlaneGeometry(w, h), w, h), material), at);
}

/**
 * A shape turned on a lathe: `profile` is its outline as [radius, height] pairs, from the bottom
 * up.
 */
export function lathe(
  parent: Object3D,
  profile: [number, number][],
  material: Material,
  at: Place = {},
  segments = 40,
): Mesh<LatheGeometry, Material> {
  const widest = Math.max(...profile.map(([r]) => r));
  const tall = Math.abs(profile[profile.length - 1]![1] - profile[0]![1]) || widest;
  const geometry = metric(
    new LatheGeometry(
      profile.map(([r, y]) => new Vector2(r, y)),
      segments,
    ),
    2 * Math.PI * widest,
    tall,
  );
  return place(parent, new Mesh(geometry, material), at);
}

/**
 * A hanging cloth, gathered at the top: a sheet with `folds` pleats that open out towards the hem.
 */
export function drape(
  parent: Object3D,
  [w, h]: [number, number],
  folds: number,
  material: Material,
  at: Place = {},
): Mesh<PlaneGeometry, Material> {
  const geometry = metric(new PlaneGeometry(w, h, folds * 10, 14), w * 2.2, h);
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const across = position.getX(i) / w + 0.5;
    const down = 0.5 - position.getY(i) / h;
    // Pleats are tight where the cloth hangs from its rings and loosen, a little unevenly, as it
    // falls.
    const depth = 0.012 + 0.016 * down + 0.004 * Math.sin(across * 9.1 + 0.7);
    const wave = Math.sin(across * folds * Math.PI * 2 + Math.sin(down * 2.6 + across * 4) * 0.5);
    position.setZ(i, wave * depth + Math.sin(across * 23.7 + 1.3 + down * 3) * 0.004 * down);
    position.setX(i, position.getX(i) * (1 + 0.06 * down));
  }
  geometry.computeVertexNormals();
  return place(parent, new Mesh(geometry, material), at);
}

/**
 * A rod between two points: lamp arms, legs, a telescope. Its grain, if it has one, runs along it.
 * `open` leaves its ends off, which makes a tube of it.
 */
export function rod(
  parent: Object3D,
  from: [number, number, number],
  to: [number, number, number],
  radius: number | [number, number],
  material: Material,
  segments = 20,
  open = false,
): Mesh<CylinderGeometry, Material> {
  const a = new Vector3(...from);
  const b = new Vector3(...to);
  const mesh = cylinder(parent, radius, a.distanceTo(b), material, {}, segments, open);
  const uv = mesh.geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getY(i), uv.getX(i));
  }
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), b.sub(a).normalize());
  return mesh;
}

/**
 * A cable, lying through the points given: or a bent tube, which is the same thing made thicker,
 * and rounder for it by having more `sides`.
 */
export function cable(
  parent: Object3D,
  points: [number, number, number][],
  radius: number,
  material: Material,
  at: Place = {},
  sides = 8,
): Mesh<TubeGeometry, Material> {
  const curve = new CatmullRomCurve3(
    points.map((point) => new Vector3(...point)),
    false,
    "centripetal",
  );
  const length = curve.getLength();
  const geometry = metric(
    new TubeGeometry(curve, Math.max(8, Math.round(length / 0.012)), radius, sides),
    length,
    2 * Math.PI * radius,
  );
  return place(parent, new Mesh(geometry, material), at);
}

/**
 * Points around a rounded rectangle centred on (cx, cy), anticlockwise from the right-hand edge.
 */
export function roundedLoop(
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  radius: number,
  perCorner = 10,
): [number, number][] {
  const points: [number, number][] = [];
  const corners: [number, number, number][] = [
    [cx + halfW - radius, cy + halfH - radius, 0],
    [cx - halfW + radius, cy + halfH - radius, Math.PI / 2],
    [cx - halfW + radius, cy - halfH + radius, Math.PI],
    [cx + halfW - radius, cy - halfH + radius, (3 * Math.PI) / 2],
  ];
  for (const [x, y, start] of corners) {
    for (let i = 0; i <= perCorner; i++) {
      const angle = start + (i / perCorner) * (Math.PI / 2);
      points.push([x + Math.cos(angle) * radius, y + Math.sin(angle) * radius]);
    }
  }
  return points;
}

/** A band of surface joining two loops that have the same number of points. */
export function loft(
  parent: Object3D,
  a: [number, number][],
  az: number,
  b: [number, number][],
  bz: number,
  material: Material,
  at: Place = {},
): Mesh<BufferGeometry, Material> {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const count = a.length;
  // Measured round the loop and across the band, so that a surface keeps its scale on it.
  let around = 0;
  for (let i = 0; i <= count; i++) {
    const j = i % count;
    const k = (i + count - 1) % count;
    if (i) {
      around += Math.hypot(a[j]![0] - a[k]![0], a[j]![1] - a[k]![1]);
    }
    const across = Math.hypot(a[j]![0] - b[j]![0], a[j]![1] - b[j]![1], az - bz);
    positions.push(a[j]![0], a[j]![1], az, b[j]![0], b[j]![1], bz);
    uvs.push(around, 0, around, across);
  }
  for (let i = 0; i < count; i++) {
    indices.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 2, 2 * i + 3, 2 * i + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // The loop closes on itself: where it does, the two ends must agree about which way the surface
  // faces.
  const normal = geometry.getAttribute("normal");
  for (const side of [0, 1]) {
    const first = side;
    const last = 2 * count + side;
    const x = normal.getX(first) + normal.getX(last);
    const y = normal.getY(first) + normal.getY(last);
    const z = normal.getZ(first) + normal.getZ(last);
    const length = Math.hypot(x, y, z) || 1;
    normal.setXYZ(first, x / length, y / length, z / length);
    normal.setXYZ(last, x / length, y / length, z / length);
  }
  return place(parent, new Mesh(geometry, material), at);
}

/** A sign that a thing can be pressed. `show` says how plainly it is to show, from 0 to 1. */
export interface Beacon {
  sign: Group;
  show: (time: number, shown: number) => void;
}

/**
 * A ring small enough to sit on what it marks, and thick enough for its size to be seen from across
 * the room; and the light it is made of.
 */
const SPOT = new RingGeometry(0.74, 1, 40);
const LIGHT = new Color(0xcfe6ff).multiplyScalar(1.5);
/** A thinner ring, for sound as it is drawn. */
const WAVE = new RingGeometry(0.9, 1, 56);

/**
 * Sound, as it is drawn: rings that leave a speaker's cone, widen and fade. They add their light to
 * what is behind. The cone faces along z from `at`; each ring goes from `small` across to `large`,
 * in metres from its middle to its edge, and `far` forwards on the way. What is given back shows
 * them as they are at `time`, for a sound that is `loud`, from 0 to 1.
 */
export function ripples(
  parent: Object3D,
  at: { x?: number; y?: number; z?: number },
  [small, large]: [number, number],
  far: number,
): (time: number, loud: number) => void {
  const rings = [0, 1, 2].map(() => {
    const air = new Mesh(
      WAVE,
      new MeshBasicMaterial({
        color: LIGHT,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    air.position.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
    air.scale.setScalar(small);
    parent.add(air);
    return air;
  });
  return (time, loud) =>
    rings.forEach((air, i) => {
      const life = (time * 0.85 + i / rings.length) % 1;
      air.scale.setScalar(small + (large - small) * life);
      air.position.z = (at.z ?? 0) + far * life;
      air.material.opacity = loud * (1 - life) ** 1.6 * Math.min(1, life * 6);
      air.updateMatrix();
    });
}

/**
 * A sign that a thing can be pressed: a small ring of light on it, facing along z, and another that
 * widens from it and fades. They add their light to what is behind them. The first breathes and
 * never goes out, so that seen at a moment when nothing is moving it is still there. `beat` puts
 * one sign out of step with the next, and `size` makes one smaller than the rest, for a thing too
 * small to carry a whole one.
 */
export function beacon(parent: Object3D, at: Place = {}, beat = 0, size = 1): Beacon {
  const sign = new Group();
  sign.position.set(at.x ?? 0, at.y ?? 0, at.z ?? 0);
  sign.rotation.set(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0);
  parent.add(sign);
  const [mark, ping] = [0, 1].map(() => {
    const ring = new Mesh(
      SPOT,
      new MeshBasicMaterial({
        color: LIGHT,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    sign.add(ring);
    return ring;
  }) as [Mesh<RingGeometry, MeshBasicMaterial>, Mesh<RingGeometry, MeshBasicMaterial>];
  return {
    sign,
    show(time, shown) {
      mark.scale.setScalar(0.0135 * size);
      mark.material.opacity = shown * (0.62 + 0.2 * Math.sin(time * 2.6));
      mark.updateMatrix();
      const life = (time * 0.42 + beat) % 1;
      ping.scale.setScalar((0.0135 + 0.021 * life) * size);
      ping.material.opacity = shown * 0.55 * (1 - life) ** 1.5;
      ping.updateMatrix();
    },
  };
}
