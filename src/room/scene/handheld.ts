/**
 * The handheld games console on the desk: a grey brick of the kind that went
 * everywhere in a coat pocket, with a screen, a cross to steer with, two round
 * buttons and two small ones. This one plays one game (see `../handheld`), and
 * what is printed on it has been changed to suit: it carries that game's name
 * where its maker's would be, and by each button what the button does there.
 *
 * It is made in its own frame: lying on its back with the middle of it at the
 * origin, its top end away along -z, and its face up.
 */
import {
  Box3,
  CanvasTexture,
  ExtrudeGeometry,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
  Vector3,
  type Object3D,
} from "three";
import type { Button } from "../handheld/host.ts";
import { emboss, glow, plain, plastic } from "./materials.ts";
import { beacon, box, cylinder, lathe, panel, place, type Beacon } from "./parts.ts";
import { HANDHELD } from "./plan.ts";
import * as paint from "./textures.ts";

/**
 * How bright its screen is when it is on, beside the picture on it: kept under what glows on film,
 * as the monitor's is.
 */
const BACKLIGHT = 0.92;
/**
 * How far each kind of button goes down when it is pressed, in metres; and how far the cross tips,
 * in radians.
 */
const TRAVEL = { round: 0.0013, small: 0.0006, cross: 0.085 } as const;

export interface Console {
  /**
   * Where it lies, and the box it fills there, in its own terms: for telling whether a press has
   * landed on it.
   */
  body: Object3D;
  bounds: Box3;
  /** Its screen, as a box in its own terms. */
  screen: Box3;
  /**
   * Each of its buttons, as a box in its own terms, a little larger than the button: a finger is
   * not a point.
   */
  buttons: Record<Button, Box3>;
  /** Gives its screen a picture to show, which is drawn on a canvas: or none. */
  show: (picture: HTMLCanvasElement | null) => void;
  /** The picture has been drawn on afresh. */
  refresh: () => void;
  /**
   * Shows it as it is: its screen lit so far, from 0, which is off, to 1; and each button so far
   * down, from 0 to 1.
   */
  pose: (lit: number, down: Record<Button, number>) => void;
  /**
   * The sign that it can be pressed, and the point of its screen that the sign is held over: it
   * lies on its back, and a sign that lay on it would be seen edge on from across the room, so this
   * one is turned to whoever looks.
   */
  sign: Beacon;
  marked: Vector3;
}

/**
 * A rectangle with its corners rounded, each by its own radius, clockwise from the top left as it
 * is looked at: as a shape.
 */
function rounded(
  wide: number,
  tall: number,
  [tl, tr, br, bl]: [number, number, number, number],
): Shape {
  const x = wide / 2;
  const y = tall / 2;
  const shape = new Shape();
  shape.moveTo(-x + tl, y);
  shape.lineTo(x - tr, y);
  shape.absarc(x - tr, y - tr, tr, Math.PI / 2, 0, true);
  shape.lineTo(x, -y + br);
  shape.absarc(x - br, -y + br, br, 0, -Math.PI / 2, true);
  shape.lineTo(-x + bl, -y);
  shape.absarc(-x + bl, -y + bl, bl, -Math.PI / 2, -Math.PI, true);
  shape.lineTo(-x, y - tl);
  shape.absarc(-x + tl, y - tl, tl, Math.PI, Math.PI / 2, true);
  return shape;
}

export function handheld(scene: Object3D): Console {
  const { wide, long, thick, lens, screen, lamp, cross, a, b, round, select, start, pill, slant } =
    HANDHELD;
  const group = new Group();
  group.position.set(...HANDHELD.at);
  group.rotation.y = HANDHELD.turn;
  scene.add(group);
  /** Where something on its face goes: across and up the face are x and -z here. */
  const on = ([across, up]: readonly [number, number], lift = 0) => ({
    x: across,
    y: thick + lift,
    z: -up,
  });

  // The case: one moulding, its edges softened, and the corner under the right thumb rounder than
  // the rest.
  const edge = 0.0018;
  const corners: [number, number, number, number] = [0.004, 0.004, 0.015, 0.004];
  const shell = new ExtrudeGeometry(rounded(wide - 2 * edge, long - 2 * edge, corners), {
    depth: thick - 2 * edge,
    bevelEnabled: true,
    bevelThickness: edge,
    bevelSize: edge,
    bevelSegments: 3,
    curveSegments: 10,
  });
  shell.rotateX(-Math.PI / 2);
  place(group, new Mesh(shell, plastic(0xc9c6bc, 0.6)), { y: edge });
  // Its face: what is printed on it and what is sunk into it, laid on the moulding as one sheet.
  const faced = paint.handheldFace(HANDHELD);
  const sheet = new MeshStandardMaterial({
    map: faced.colour,
    normalMap: emboss(faced.heights, 2.2),
    roughness: 0.6,
    metalness: 0,
  });
  for (const picture of [sheet.map!, sheet.normalMap!]) {
    picture.repeat.set(1 / wide, 1 / long);
    picture.offset.set(0.5, 0.5);
  }
  const top = new ShapeGeometry(rounded(wide - 2 * edge, long - 2 * edge, corners), 10);
  top.rotateX(-Math.PI / 2);
  place(group, new Mesh(top, sheet), { y: thick + 0.00012, shadow: false });

  // The plate over the screen: dark, and smooth enough to show the lamp over the desk in it.
  const plate = new MeshStandardMaterial({
    map: paint.handheldLens(HANDHELD),
    roughness: 0.16,
    metalness: 0,
  });
  plate.map!.repeat.set(1 / lens.size[0], 1 / lens.size[1]);
  plate.map!.offset.set(0.5, 0.5);
  const glass = new ShapeGeometry(
    rounded(lens.size[0], lens.size[1], [0.0022, 0.0022, 0.0075, 0.0022]),
    8,
  );
  glass.rotateX(-Math.PI / 2);
  place(group, new Mesh(glass, plate), { ...on(lens.at, 0.0005), shadow: false });
  // The screen itself. Off, it is the dull green-grey of glass with nothing behind it; on, it is
  // lit from behind, and shows whatever picture it is given. It has a picture of nothing until it
  // is given one, so that the graphics card is not kept waiting, when one comes, for a screen that
  // shows pictures to be worked out afresh.
  const nothing = paint.blank(0, 0, 0);
  const lit = new MeshStandardMaterial({
    color: 0x1d211c,
    roughness: 0.22,
    metalness: 0,
    emissive: 0xffffff,
    emissiveMap: nothing,
    emissiveIntensity: 0,
  });
  panel(group, [screen.size[0], screen.size[1]], lit, {
    ...on(screen.at, screen.lift),
    rx: -Math.PI / 2,
    shadow: false,
  });
  let shown: CanvasTexture | null = null;
  // The lamp beside it, which is red.
  const power = glow(0xff3b24, 0);
  cylinder(group, 0.00095, 0.0006, power, { ...on(lamp, 0.0007), shadow: false }, 16);

  // The cross. It rocks on its middle: pressed at one arm, that arm goes down and the one across
  // from it comes up.
  const dark = plastic(0x232428, 0.42);
  const steer = new Group();
  steer.position.set(cross.at[0], thick, -cross.at[1]);
  group.add(steer);
  box(steer, [2 * cross.reach, 0.0052, cross.broad], dark, {
    y: 0.0004,
    radius: 0.0012,
    shadow: false,
  });
  box(steer, [cross.broad, 0.0052, 2 * cross.reach], dark, {
    y: 0.0004,
    radius: 0.0012,
    shadow: false,
  });
  cylinder(steer, 0.0022, 0.0004, plastic(0x1a1b1e, 0.6), { y: 0.0029, shadow: false }, 20);
  // The two round buttons, a little domed.
  const berry = plastic(0x8f1d55, 0.38);
  const dome: [number, number][] = [
    [0, 0],
    [round, 0],
    [round, 0.0028],
    [round * 0.9, 0.0037],
    [round * 0.55, 0.0044],
    [0, 0.0046],
  ];
  const pushed = (at: readonly [number, number]) =>
    lathe(group, dome, berry, { ...on(at, -0.0012), shadow: false }, 28);
  const rounds = { a: pushed(a), b: pushed(b) };
  // And the two small ones, which are rubber.
  const grey = plain(0x62636a, 0.85);
  const slotted = (at: readonly [number, number]) =>
    box(group, [pill[0], 0.0034, pill[1]], grey, {
      ...on(at, -0.0009),
      ry: slant,
      radius: pill[1] / 2,
      shadow: false,
    });
  const smalls = { select: slotted(select), start: slotted(start) };

  // What each button is, to a finger: its own shape and a little more.
  const reach = (across: number, up: number, halfW: number, halfL: number) =>
    new Box3(
      new Vector3(across - halfW, thick - 0.002, -up - halfL),
      new Vector3(across + halfW, thick + 0.007, -up + halfL),
    );
  const arm = cross.reach * 0.62;
  const tip = cross.reach * 0.5;
  const grip = cross.broad * 0.7;
  const buttons: Record<Button, Box3> = {
    up: reach(cross.at[0], cross.at[1] + arm, grip, tip),
    down: reach(cross.at[0], cross.at[1] - arm, grip, tip),
    left: reach(cross.at[0] - arm, cross.at[1], tip, grip),
    right: reach(cross.at[0] + arm, cross.at[1], tip, grip),
    a: reach(a[0], a[1], round * 1.25, round * 1.25),
    b: reach(b[0], b[1], round * 1.25, round * 1.25),
    select: reach(select[0], select[1], pill[0] * 0.62, pill[0] * 0.5),
    start: reach(start[0], start[1], pill[0] * 0.62, pill[0] * 0.5),
  };

  return {
    body: group,
    bounds: new Box3(
      new Vector3(-wide / 2, 0, -long / 2),
      new Vector3(wide / 2, thick + 0.006, long / 2),
    ),
    screen: new Box3(
      new Vector3(
        screen.at[0] - screen.size[0] / 2,
        thick - 0.001,
        -screen.at[1] - screen.size[1] / 2,
      ),
      new Vector3(
        screen.at[0] + screen.size[0] / 2,
        thick + 0.004,
        -screen.at[1] + screen.size[1] / 2,
      ),
    ),
    buttons,
    show(picture) {
      shown?.dispose();
      shown = null;
      if (picture) {
        shown = new CanvasTexture(picture);
        shown.colorSpace = SRGBColorSpace;
        shown.anisotropy = 8;
        shown.minFilter = LinearMipmapLinearFilter;
        shown.magFilter = LinearFilter;
      }
      lit.emissiveMap = shown ?? nothing;
    },
    refresh() {
      if (shown) {
        shown.needsUpdate = true;
      }
    },
    pose(level, down) {
      lit.emissiveIntensity = shown ? BACKLIGHT * level : 0;
      power.emissiveIntensity = 5 * level;
      steer.rotation.set(
        (down.down - down.up) * TRAVEL.cross,
        0,
        (down.left - down.right) * TRAVEL.cross,
      );
      steer.updateMatrix();
      for (const which of ["a", "b"] as const) {
        rounds[which].position.y = thick - 0.0012 - down[which] * TRAVEL.round;
        rounds[which].updateMatrix();
      }
      for (const which of ["select", "start"] as const) {
        smalls[which].position.y = thick - 0.0009 - down[which] * TRAVEL.small;
        smalls[which].updateMatrix();
      }
    },
    sign: beacon(scene, {}, 0.62),
    marked: new Vector3(...HANDHELD.onFace(screen.at[0], screen.at[1], 0.004)),
  };
}
