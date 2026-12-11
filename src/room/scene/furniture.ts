/** The rest of the bedroom: chair, bookshelf, bed, and what hangs on the walls. */
import {
  Box3,
  BoxGeometry,
  Color,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  Shape,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { enamel, fabric, glow, metal, plain, plastic, printed, rubber, wood } from "./materials.ts";
import {
  beacon,
  box,
  boxed,
  cable,
  cushion,
  cylinder,
  draped,
  lathe,
  panel,
  place,
  reshape,
  ripples,
  rod,
  roundedLoop,
  sphere,
  type Beacon,
} from "./parts.ts";
import { POSTERS, ROOM, SHELF, TELESCOPE } from "./plan.ts";
import * as paint from "./textures.ts";
import { whiteboard, type Whiteboard } from "./whiteboard.ts";

/**
 * A black desk chair without arms, of the kind that is sat in for hours: a deep seat cushion with
 * nothing square about it, plump at its edges and rolling off at the front, and a back that is all
 * cushion and curves round the sitter. Pushed back from the desk.
 */
export function chair(scene: Object3D): Group {
  const group = new Group();
  group.position.set(-0.6, 0, 1.02);
  group.rotation.y = 0.55;
  scene.add(group);
  const cloth = fabric(0x17171c);
  const shell = plastic(0x141417, 0.5, { envMapIntensity: 0.5 });
  const steel = metal(0x8d9099, 0.28);
  const ease = (t: number) => {
    const c = Math.min(1, Math.max(0, t));
    return c * c * (3 - 2 * c);
  };
  // Five legs, each on a pair of castors.
  for (let i = 0; i < 5; i++) {
    const leg = new Group();
    leg.rotation.y = (i / 5) * Math.PI * 2 + 0.3;
    group.add(leg);
    box(leg, [0.3, 0.032, 0.05], shell, { x: 0.155, y: 0.085, rz: -0.07, radius: 0.012 });
    cylinder(leg, 0.008, 0.03, steel, { x: 0.292, y: 0.058 }, 12);
    for (const side of [-1, 1]) {
      cylinder(
        leg,
        0.026,
        0.014,
        shell,
        { x: 0.292, y: 0.026, z: side * 0.011, rx: Math.PI / 2 },
        20,
      );
    }
  }
  cylinder(group, 0.046, 0.05, shell, { y: 0.1 });
  cylinder(group, 0.03, 0.16, shell, { y: 0.19 });
  cylinder(group, 0.019, 0.14, steel, { y: 0.33 }, 20);
  // Under the seat: the works that let it tilt, the lever that frees them, and a shallow pan the
  // cushion sits in and hides all but the rim of.
  box(group, [0.2, 0.032, 0.22], shell, { y: 0.396, radius: 0.012 });
  rod(group, [0.085, 0.396, 0.04], [0.262, 0.389, 0.064], 0.0045, steel, 10);
  box(group, [0.052, 0.009, 0.024], shell, {
    x: 0.284,
    y: 0.388,
    z: 0.067,
    ry: -0.13,
    radius: 0.004,
  });
  // A cushion's outline with its corners drawn in towards its middle: by nothing if `much` is 0,
  // and until it is an oval if it is 1. `a` and `b` are a point of it, seen flat on, and `wide` and
  // `tall` half its width and height.
  const drawn = (
    a: number,
    b: number,
    wide: number,
    tall: number,
    much: number,
  ): [number, number] => [
    a * Math.sqrt(1 - (much * (b / tall) ** 2) / 2),
    b * Math.sqrt(1 - (much * (a / wide) ** 2) / 2),
  ];
  const pan = reshape(cushion([0.37, 0.044, 0.36], [0.05, 0.021, 0.05], 12), (p) => {
    [p.x, p.z] = drawn(p.x, p.z, 0.185, 0.18, 0.8);
  });
  place(group, new Mesh(pan, shell), { y: 0.421 });
  // The seat: a cushion as deep as a hand is wide, with nothing square about it. It is fullest all
  // round where nobody sits, and dished a little where somebody does; it narrows to the back, and
  // rises there; and it rolls off at the front, so that it does not press behind the knees.
  const seat = reshape(cushion([0.5, 0.11, 0.49], [0.07, 0.047, 0.07], 24), (p) => {
    [p.x, p.z] = drawn(p.x, p.z, 0.25, 0.245, 0.72);
    const across = p.x / 0.25;
    const along = p.z / 0.245;
    const top = Math.max(0, p.y / 0.055);
    p.x *= 1 - 0.07 * ease(-along * 0.9);
    const full = Math.sqrt(
      Math.max(0, Math.cos((across * Math.PI) / 2) * Math.cos((along * Math.PI) / 2)),
    );
    const sat = Math.exp(-3.5 * (across * across + (along + 0.2) ** 2));
    p.y +=
      top *
      (0.02 * full - 0.011 * sat + 0.008 * ease(-along) - 0.032 * ease((along - 0.2) / 0.8) ** 1.5);
  });
  boxed(seat, "x");
  place(group, new Mesh(seat, cloth), { y: 0.478 });
  // The back: a cushion too, nearly as thick, with as little square about it. It is curved round
  // the sitter, full on both its faces and fullest in the small of the back, a little narrower at
  // the shoulders, and rolled back at its top edge. Its top stays below the line from any camera to
  // the screen, and it is no wider than the way to the telescope leaves room for.
  const round = (x: number) => x * x * 0.95;
  const pad = reshape(cushion([0.44, 0.41, 0.085], [0.06, 0.06, 0.04], 24), (p) => {
    [p.x, p.y] = drawn(p.x, p.y, 0.22, 0.205, 0.66);
    const across = p.x / 0.22;
    const up = p.y / 0.205;
    const face = p.z / 0.0425;
    p.x *= 1 - 0.03 * (up + 1);
    const full = Math.sqrt(
      Math.max(0, Math.cos((across * Math.PI) / 2) * Math.cos((up * Math.PI) / 2)),
    );
    const small =
      Math.max(0, face) * Math.cos((across * Math.PI) / 2) * Math.exp(-(((up + 0.35) / 0.6) ** 2));
    p.z += round(p.x) + face * 0.009 * full + 0.016 * small - 0.014 * ease((up - 0.5) / 0.5);
  });
  boxed(pad, "x");
  place(group, new Mesh(pad, cloth), { y: 0.78, z: -0.236, rx: -0.1 });
  // It is held by one bent tube, which comes from under the seat and up behind it to a plate let
  // into its back.
  const plate = reshape(cushion([0.17, 0.2, 0.022], [0.04, 0.04, 0.0105], 8), (p) => {
    [p.x, p.y] = drawn(p.x, p.y, 0.085, 0.1, 0.7);
    p.z += round(p.x);
  });
  place(group, new Mesh(plate, shell), { y: 0.735, z: -0.293, rx: -0.1 });
  cable(
    group,
    [
      [0, 0.398, -0.05],
      [0, 0.398, -0.19],
      [0, 0.418, -0.262],
      [0, 0.5, -0.303],
      [0, 0.62, -0.312],
      [0, 0.71, -0.298],
    ],
    0.0155,
    shell,
    {},
    16,
  );
  return group;
}

const COVERS = [
  0x7a2e2e, 0x27496d, 0x3d6b4f, 0xb58b2a, 0x5a3d7a, 0x2f2f38, 0xa3552b, 0x1f6f78, 0x8c8477,
  0xb23a48, 0xd8cfbd, 0x1d3557, 0xe07a2f,
];

interface Row {
  /**
   * Where the row starts and where it must stop. It runs right to left when `to` is the smaller.
   */
  from: number;
  to: number;
  /** The top of the board the books stand on, and the front edge their spines line up near. */
  y: number;
  z: number;
  /** The tallest book that fits. */
  clearance: number;
  /** A matching set: every volume in this colour. */
  set?: number;
}

interface Pile {
  x: number;
  y: number;
  z: number;
  count: number;
}

/**
 * A book a unit each way, spine towards +z: two boards and a spine. Its pages are a block of their
 * own, set in a little.
 */
function binding(): BufferGeometry {
  const board = (x: number) => new BoxGeometry(0.09, 1, 1).translate(x, 0, 0);
  return mergeGeometries([
    board(-0.455),
    board(0.455),
    new BoxGeometry(0.82, 1, 0.05).translate(0, 0, 0.475),
  ]);
}

/**
 * Stands a row of books on each shelf and stacks the piles. Every book is its own shape, drawn
 * together in a few goes.
 */
function shelve(parent: Object3D, rows: Row[], piles: Pile[], seed: number) {
  const rand = paint.random(seed);
  const pick = <T>(from: readonly T[]) => from[Math.floor(rand() * from.length)]!;
  const books: [Matrix4, number][] = [];
  const labels: Matrix4[][] = [[], [], [], [], [], []];
  const upright = new Quaternion();
  const Z = new Vector3(0, 0, 1);
  const Y = new Vector3(0, 1, 0);

  // `spine` is the z of the book's spine; a label is laid on it, a hair proud.
  const book = (
    x: number,
    y: number,
    spine: number,
    [thick, tall, deep]: [number, number, number],
    turn: Quaternion,
    colour: number,
    labelled: boolean,
    set = false,
  ) => {
    const matrix = new Matrix4().compose(
      new Vector3(x, y, spine - deep / 2),
      turn,
      new Vector3(thick, tall, deep),
    );
    books.push([matrix, colour]);
    if (!labelled) {
      return;
    }
    // A matching set has matching labels. Otherwise each book has whichever its publisher liked.
    const design = set ? 0 : Math.floor(rand() * labels.length);
    const label = new Matrix4().compose(
      new Vector3(0, set ? 0.05 : (rand() - 0.5) * 0.1, 0.5 + 0.0012 / deep),
      upright,
      new Vector3(0.86, set ? 0.8 : 0.62 + rand() * 0.3, 1),
    );
    labels[design]!.push(matrix.clone().multiply(label));
  };

  for (const row of rows) {
    const way = Math.sign(row.to - row.from);
    const usual = Math.min(row.clearance - 0.03, 0.2 + rand() * 0.07);
    let x = row.from;
    for (;;) {
      const thick = row.set ? 0.036 : 0.016 + rand() * 0.028;
      const tall = row.set ? usual : Math.min(row.clearance - 0.02, usual * (0.8 + rand() * 0.3));
      const deep = row.set ? 0.17 : 0.13 + rand() * 0.06;
      const spine = row.z - 0.015 - (row.set ? 0 : rand() * 0.02);
      const space = Math.abs(row.to - x);
      if (space < thick) {
        break;
      }
      // The last book in a row has nothing to hold it up, so it leans on its neighbour.
      const angle = 0.2 + rand() * 0.12;
      const reach = thick * Math.cos(angle) + tall * Math.sin(angle);
      if (!row.set && space < 0.13 && space >= reach) {
        book(
          x + (way * reach) / 2,
          row.y + (thick * Math.sin(angle) + tall * Math.cos(angle)) / 2,
          spine,
          [thick, tall, deep],
          new Quaternion().setFromAxisAngle(Z, way * angle),
          pick(COVERS),
          true,
        );
        break;
      }
      book(
        x + (way * thick) / 2,
        row.y + tall / 2,
        spine,
        [thick, tall, deep],
        upright,
        row.set ?? pick(COVERS),
        row.set ? true : rand() < 0.85,
        !!row.set,
      );
      x += way * (thick + 0.0008);
    }
  }

  // Books lying flat, one on top of another.
  const flat = new Quaternion().setFromAxisAngle(Z, Math.PI / 2);
  for (const pile of piles) {
    let y = pile.y;
    for (let i = 0; i < pile.count; i++) {
      const thick = 0.02 + rand() * 0.018;
      const tall = 0.2 + rand() * 0.05;
      const turn = new Quaternion().setFromAxisAngle(Y, (rand() - 0.5) * 0.3).multiply(flat);
      book(
        pile.x + (rand() - 0.5) * 0.015,
        y + thick / 2,
        pile.z - 0.02,
        [thick, tall, 0.15 + rand() * 0.03],
        turn,
        pick(COVERS),
        rand() < 0.7,
      );
      y += thick;
    }
  }

  const colour = new Color();
  const covers = new InstancedMesh(binding(), printed(null, 0.3), books.length);
  const pages = new InstancedMesh(
    new BoxGeometry(0.8, 0.955, 0.93).translate(0, 0, -0.022),
    plain(0xe9e1c9, 0.9),
    books.length,
  );
  books.forEach(([matrix, hex], i) => {
    covers.setMatrixAt(i, matrix);
    covers.setColorAt(i, colour.setHex(hex));
    pages.setMatrixAt(i, matrix);
  });
  covers.castShadow = covers.receiveShadow = pages.receiveShadow = true;
  parent.add(covers, pages);
  labels.forEach((group, design) => {
    if (!group.length) {
      return;
    }
    // Even designs are stamped in gold leaf; odd ones are printed.
    const leaf = design % 2 === 0;
    const marks = new InstancedMesh(
      new PlaneGeometry(1, 1),
      new MeshStandardMaterial({
        map: paint.spineLabel(design + 2),
        transparent: true,
        depthWrite: false,
        roughness: leaf ? 0.35 : 0.6,
        metalness: leaf ? 0.85 : 0,
      }),
      group.length,
    );
    group.forEach((matrix, i) => marks.setMatrixAt(i, matrix));
    marks.receiveShadow = true;
    parent.add(marks);
  });
}

/**
 * A lens for the camera, standing on its end with its axis up. `profile` is its outline from the
 * axis outwards, in bands of one finish each.
 */
function lens(
  parent: Object3D,
  bands: [Material, [number, number][]][],
  glass: number,
  at: { x: number; y: number; z: number; rx?: number; ry?: number; rz?: number },
) {
  const group = new Group();
  group.position.set(at.x, at.y, at.z);
  group.rotation.set(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0);
  parent.add(group);
  let top = 0;
  for (const [material, profile] of bands) {
    lathe(group, profile, material, {}, 40);
    top = Math.max(top, ...profile.map(([, y]) => y));
  }
  // The front element, set back in its rim: dark, with the bloom of its coating where it catches a
  // light.
  cylinder(
    group,
    glass,
    0.001,
    new MeshStandardMaterial({
      color: 0x0b0a16,
      roughness: 0.05,
      metalness: 0.6,
      emissive: 0x2a1c4a,
      emissiveIntensity: 0.05,
    }),
    { y: top - 0.004, shadow: false },
    28,
  );
  return group;
}

/**
 * A Leica M3, a few lenses for it, and a photograph that might have been taken with it: on top of
 * the bookshelf, which is above the eye, so they are seen from a little below. `x` and `z` are the
 * middle of the shelf's top and `y` its height; `deep` is how far back the wall is.
 */
function rangefinder(
  scene: Object3D,
  x: number,
  y: number,
  z: number,
  deep: number,
  photograph: Promise<Texture | null>,
) {
  // Satin chrome, the black covering the body is wrapped in, black paint, and glass.
  const chrome = metal(0xd2d4d6, 0.3);
  const bright = metal(0xe2e3e4, 0.18);
  const covering = plastic(0x17171a, 0.78);
  const black = enamel(0x0d0d10, 0.35);
  const glass = new MeshStandardMaterial({ color: 0x0a0d14, roughness: 0.06, metalness: 0.5 });
  /** A slab with rounded ends, standing on the ground: the shape the body has, seen from above. */
  const slab = (
    parent: Object3D,
    [w, h, d]: [number, number, number],
    material: Material,
    at: { y: number },
  ) => {
    const shape = new Shape();
    roundedLoop(0, 0, w / 2, d / 2, d / 2 - 0.0005, 12).forEach(([px, py], i) =>
      i ? shape.lineTo(px, py) : shape.moveTo(px, py),
    );
    shape.closePath();
    return place(
      parent,
      new Mesh(
        new ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2),
        material,
      ),
      at,
    );
  };

  const camera = new Group();
  camera.position.set(x - 0.23, y, z + 0.095);
  camera.rotation.y = 0.32;
  scene.add(camera);
  const wide = 0.138;
  const tall = 0.077;
  const thick = 0.0335;
  const plate = 0.0245;
  const base = 0.0055;
  const front = thick / 2;
  slab(camera, [wide, base, thick], chrome, { y: 0 });
  slab(camera, [wide - 0.0012, tall - plate - base, thick - 0.0012], covering, { y: base });
  slab(camera, [wide, plate, thick], chrome, { y: tall - plate });
  // The three windows in the front of the top plate: the rangefinder's, the frosted one that lights
  // the frame lines, and the viewfinder's, each in a black surround.
  const windows: [number, number, number, Material][] = [
    [-0.0335, 0.011, 0.0075, glass],
    [0.0035, 0.017, 0.0095, plain(0xbfc4c6, 0.9)],
    [0.0425, 0.021, 0.0135, glass],
  ];
  for (const [wx, ww, wh, pane] of windows) {
    box(camera, [ww + 0.003, wh + 0.003, 0.0012], black, {
      x: wx,
      y: tall - plate / 2 - 0.0005,
      z: front,
      radius: 0.0005,
      shadow: false,
    });
    box(camera, [ww, wh, 0.0014], pane, {
      x: wx,
      y: tall - plate / 2 - 0.0005,
      z: front + 0.0002,
      radius: 0.0004,
      shadow: false,
    });
  }
  // On top: the rewind knob, the shoe for a flash, the shutter speed dial, and the release in the
  // hub of the lever that winds the film on.
  cylinder(camera, 0.0095, 0.0075, bright, { x: -0.052, y: tall + 0.00375 }, 28);
  cylinder(camera, 0.0045, 0.0025, chrome, { x: -0.052, y: tall + 0.0085, shadow: false }, 16);
  box(camera, [0.019, 0.0028, 0.017], black, {
    x: -0.004,
    y: tall + 0.0014,
    radius: 0.0006,
    shadow: false,
  });
  cylinder(camera, 0.0085, 0.0055, bright, { x: 0.0225, y: tall + 0.00275 }, 28);
  cylinder(camera, 0.0105, 0.004, chrome, { x: 0.0475, y: tall + 0.002 }, 28);
  cylinder(camera, 0.0038, 0.0045, bright, { x: 0.0475, y: tall + 0.006, shadow: false }, 16);
  const lever = box(camera, [0.031, 0.0028, 0.0075], chrome, {
    x: 0.0475,
    y: tall + 0.0026,
    ry: 0.5,
    radius: 0.0012,
    shadow: false,
  });
  lever.geometry.translate(0.011, 0, 0);
  // The lugs its strap hangs from.
  for (const side of [-1, 1]) {
    place(camera, new Mesh(new TorusGeometry(0.004, 0.0009, 6, 14), bright), {
      x: side * (wide / 2 + 0.002),
      y: tall - 0.014,
      shadow: false,
    });
  }
  // The levers either side of the lens, and the button that lets it go.
  box(camera, [0.0045, 0.019, 0.003], chrome, {
    x: -0.034,
    y: 0.031,
    z: front + 0.0012,
    rz: 0.25,
    radius: 0.0012,
    shadow: false,
  });
  box(camera, [0.0045, 0.016, 0.003], chrome, {
    x: 0.036,
    y: 0.036,
    z: front + 0.0012,
    rz: -0.2,
    radius: 0.0012,
    shadow: false,
  });
  cylinder(
    camera,
    0.0032,
    0.003,
    bright,
    { x: 0.031, y: 0.019, z: front + 0.001, rx: Math.PI / 2, shadow: false },
    12,
  );
  // Its lens: a fifty, in chrome, with the ribbed ring it is focused by.
  lens(
    camera,
    [
      [
        bright,
        [
          [0.0245, 0],
          [0.0245, 0.0042],
          [0.0232, 0.0048],
        ],
      ],
      [
        chrome,
        [
          [0.0232, 0.0048],
          [0.0232, 0.0125],
          [0.0252, 0.0132],
          [0.0252, 0.0245],
          [0.0226, 0.0252],
          [0.0226, 0.0372],
        ],
      ],
      [
        black,
        [
          [0.0226, 0.0372],
          [0.0236, 0.0378],
          [0.0236, 0.0425],
          [0.0205, 0.0425],
          [0.0175, 0.0385],
          [0, 0.0385],
        ],
      ],
    ],
    0.0172,
    { x: 0.001, y: 0.0315, z: front, rx: Math.PI / 2 },
  );

  // The other lenses. A long one, standing on its cap.
  lens(
    scene,
    [
      [
        black,
        [
          [0, 0],
          [0.0285, 0],
          [0.0285, 0.011],
          [0.027, 0.0115],
        ],
      ],
      [
        chrome,
        [
          [0.027, 0.0115],
          [0.027, 0.03],
          [0.0288, 0.031],
          [0.0288, 0.047],
          [0.0262, 0.048],
        ],
      ],
      [
        covering,
        [
          [0.0262, 0.048],
          [0.0262, 0.071],
        ],
      ],
      [
        chrome,
        [
          [0.0262, 0.071],
          [0.0285, 0.072],
          [0.0285, 0.092],
          [0.0296, 0.093],
          [0.0296, 0.101],
          [0.0255, 0.101],
          [0.022, 0.096],
          [0, 0.096],
        ],
      ],
    ],
    0.0218,
    { x: x + 0.01, y, z: z + 0.065 },
  );
  // A wide one, short, with its cap on.
  lens(
    scene,
    [
      [
        black,
        [
          [0, 0],
          [0.027, 0],
          [0.027, 0.01],
          [0.0258, 0.0105],
        ],
      ],
      [
        chrome,
        [
          [0.0258, 0.0105],
          [0.0258, 0.019],
          [0.0275, 0.02],
          [0.0275, 0.031],
          [0.025, 0.0318],
        ],
      ],
      [
        black,
        [
          [0.025, 0.0318],
          [0.0262, 0.0322],
          [0.0262, 0.041],
          [0.0245, 0.0425],
          [0, 0.0425],
        ],
      ],
    ],
    0.0001,
    { x: x + 0.085, y, z: z + 0.11, ry: 0.4 },
  );
  // And a fast fifty in black, lying on its side with its glass to the room.
  lens(
    scene,
    [
      [
        bright,
        [
          [0, 0],
          [0.0238, 0],
          [0.0238, 0.0045],
          [0.0226, 0.005],
        ],
      ],
      [
        black,
        [
          [0.0226, 0.005],
          [0.0226, 0.014],
          [0.0272, 0.015],
          [0.0272, 0.029],
        ],
      ],
      [
        chrome,
        [
          [0.0272, 0.029],
          [0.0272, 0.0335],
        ],
      ],
      [
        black,
        [
          [0.0272, 0.0335],
          [0.0258, 0.034],
          [0.0258, 0.05],
          [0.0282, 0.0505],
          [0.0282, 0.056],
          [0.0245, 0.056],
          [0.021, 0.0515],
          [0, 0.0515],
        ],
      ],
    ],
    0.0208,
    { x: x - 0.1, y: y + 0.0282, z: z + 0.025, rx: Math.PI / 2, rz: -0.55 },
  );

  // The photograph, in a narrow black frame behind glass, leaning back against the wall.
  const print: [number, number] = [0.142, 0.1773];
  const margin = 0.011;
  const edge = 0.008;
  const lean = 0.13;
  const outer: [number, number] = [print[0] + 2 * (margin + edge), print[1] + 2 * (margin + edge)];
  const frame = new Group();
  frame.position.set(
    x + 0.245,
    y + (outer[1] / 2) * Math.cos(lean),
    deep + 0.01 + (outer[1] / 2) * Math.sin(lean),
  );
  frame.rotation.set(-lean, -0.12, 0);
  scene.add(frame);
  const moulding = enamel(0x121214, 0.4);
  for (const side of [-1, 1]) {
    box(frame, [edge, outer[1], 0.012], moulding, {
      x: (side * (outer[0] - edge)) / 2,
      radius: 0.0015,
    });
    box(frame, [outer[0], edge, 0.012], moulding, {
      y: (side * (outer[1] - edge)) / 2,
      radius: 0.0015,
    });
  }
  box(frame, [outer[0] - 0.004, outer[1] - 0.004, 0.003], plain(0x1d1a17, 0.9), { z: -0.0035 });
  panel(
    frame,
    [outer[0] - 2 * edge, outer[1] - 2 * edge],
    printed(paint.blank(236, 232, 222), 0.2),
    { z: 0.0012, shadow: false },
  );
  const picture = printed(paint.blank(120, 126, 136), 0.6, {
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  });
  void photograph.then((texture) => {
    if (texture) {
      picture.map = texture;
    }
  });
  panel(frame, print, picture, { z: 0.0018, shadow: false });
}

/** The radio-cassette player on the bookshelf, which can be pressed, and can be seen to play. */
export interface Deck {
  /** Where it stands, and the box it fills there: for telling whether a click has landed on it. */
  body: Object3D;
  bounds: Box3;
  /** The sign on its front that it can be pressed, which it shows while it is silent. */
  sign: Beacon;
  /**
   * Shows it as it is at `time`: `on` is how far down its key is, from 0 to 1, and `loud` how loud
   * it is playing, from 0 to 1.
   */
  play: (time: number, on: number, loud: number) => void;
}

export function bookshelf(
  scene: Object3D,
  photograph: Promise<Texture | null>,
): { clock: paint.Clock; deck: Deck } {
  // It stands in its own shadow, which a mirror of the whole room knows nothing about.
  const walnut = wood(0x6e4628, { envMapIntensity: 0.45 });
  const x = 1.3;
  const z = -0.365;
  const width = 0.82;
  const depth = 0.3;
  const height = 1.92;
  box(scene, [0.025, height, depth], walnut, { x: x - width / 2, y: height / 2, z, grain: "y" });
  box(scene, [0.025, height, depth], walnut, { x: x + width / 2, y: height / 2, z, grain: "y" });
  box(scene, [width, height, 0.012], walnut, {
    x,
    y: height / 2,
    z: z - depth / 2 + 0.006,
    grain: "y",
  });
  const levels = [0.05, 0.42, 0.79, 1.16, 1.53, height];
  levels.forEach((y) => box(scene, [width, 0.024, depth], walnut, { x, y, z, grain: "x" }));

  const left = x - width / 2 + 0.018;
  const right = x + width / 2 - 0.018;
  const front = z + depth / 2;
  const row = (level: number, from: number, to: number, set?: number): Row => ({
    from,
    to,
    y: levels[level]! + 0.012,
    z: front,
    clearance: 0.34,
    set,
  });
  shelve(
    scene,
    [
      row(0, left, left + 0.52, 0x6b1f24),
      row(1, right, right - 0.5),
      row(2, left, left + 0.36),
      row(3, right, right - 0.47),
      row(4, left, left + 0.42),
    ],
    [
      { x: right - 0.13, y: levels[0]! + 0.012, z: front, count: 4 },
      { x: left + 0.13, y: levels[1]! + 0.012, z: front, count: 3 },
    ],
    31,
  );

  // A radio-cassette player, in the space the books leave. It has a tape in it, and plays it when
  // its key is pressed.
  const black = plastic(0x1c1c22, 0.45);
  const grey = plastic(0x4a4d57, 0.42);
  const chrome = metal(0xb8bcc4, 0.25);
  const player = new Group();
  player.position.set(x + 0.2, 0.79 + 0.012, z);
  scene.add(player);
  box(player, [0.34, 0.15, 0.1], grey, { y: 0.075, radius: 0.012 });
  // Its two speakers: a cone each, in a bright ring, and the sound that leaves it, which has a
  // shelf to stay clear of.
  const cones = [-1, 1].map((side) => {
    const at = { x: side * 0.108, y: 0.07, z: 0.0505, rx: Math.PI / 2, shadow: false };
    const cone = lathe(
      player,
      [
        [0.0, -0.006],
        [0.03, -0.003],
        [0.04, 0.0006],
        [0.046, 0.0016],
      ],
      plain(0x101013, 0.7, { side: DoubleSide }),
      at,
    );
    place(player, new Mesh(new TorusGeometry(0.046, 0.0028, 8, 32), chrome), {
      x: side * 0.108,
      y: 0.07,
      z: 0.0515,
      shadow: false,
    });
    return {
      cone,
      air: ripples(player, { x: side * 0.108, y: 0.07, z: 0.056 }, [0.04, 0.066], 0.08),
    };
  });
  box(player, [0.1, 0.062, 0.004], plain(0x15171c, 0.12), {
    y: 0.062,
    z: 0.0505,
    radius: 0.002,
    shadow: false,
  });
  box(player, [0.086, 0.022, 0.002], plain(0x5b6f8a, 0.3), { y: 0.066, z: 0.0535, shadow: false });
  // The dial, which lights when it plays, and beside it a small red lamp that says it is on.
  const dial = new MeshStandardMaterial({
    color: 0x000000,
    emissive: 0xffc27a,
    emissiveIntensity: 0.12,
    roughness: 0.4,
  });
  const lamp = glow(0xff4b36, 0);
  panel(player, [0.21, 0.014], dial, { y: 0.128, z: 0.0503, shadow: false });
  box(player, [0.007, 0.007, 0.003], lamp, {
    x: 0.135,
    y: 0.128,
    z: 0.0505,
    radius: 0.0015,
    shadow: false,
  });
  // Its keys, along the top. The fourth is the one that plays, and stays down while it does.
  const keys = [0, 1, 2, 3, 4].map((i) =>
    box(player, [0.018, 0.008, 0.014], black, {
      x: -0.04 + i * 0.02,
      y: 0.153,
      z: 0.02,
      radius: 0.002,
      shadow: false,
    }),
  );
  rod(
    scene,
    [x + 0.34, 0.79 + 0.16, z - 0.02],
    [x + 0.39, 0.79 + 0.33, z - 0.02],
    0.002,
    chrome,
    8,
  );
  const deck: Deck = {
    body: player,
    // A little larger than it is: from across the room it is a small thing to hit.
    bounds: new Box3(new Vector3(-0.185, 0, -0.055), new Vector3(0.185, 0.17, 0.066)),
    sign: beacon(player, { y: 0.062, z: 0.0562 }, 0.15),
    play(time, on, loud) {
      keys[3]!.position.y = 0.153 - 0.0038 * on;
      keys[3]!.updateMatrix();
      dial.emissiveIntensity = 0.12 + 1.5 * on;
      lamp.emissiveIntensity = 3.4 * on;
      for (const { cone, air } of cones) {
        // The cone is pushed out by what it plays, a few millimetres at the most.
        cone.position.z = 0.0505 + loud * 0.003;
        cone.updateMatrix();
        air(time, loud);
      }
    },
  };

  // A globe.
  const world = paint.globeMap();
  const around = 2 * Math.PI * 0.085;
  world.wrapS = RepeatWrapping;
  world.repeat.set(1 / around, 2 / around);
  const globe = new Group();
  globe.position.set(x - 0.22, 1.16 + 0.012, z);
  scene.add(globe);
  lathe(
    globe,
    [
      [0, 0],
      [0.05, 0],
      [0.052, 0.006],
      [0.02, 0.016],
      [0.008, 0.03],
      [0, 0.03],
    ],
    wood(0x3a2414),
    {},
  );
  const tilted = new Group();
  tilted.position.y = 0.118;
  tilted.rotation.z = 0.41;
  globe.add(tilted);
  sphere(tilted, 0.085, printed(world, 0.7, { clearcoat: 0.6, clearcoatRoughness: 0.15 }), {});
  place(tilted, new Mesh(new TorusGeometry(0.091, 0.0025, 8, 40, Math.PI), metal(0xb9a36a, 0.3)), {
    rz: -Math.PI / 2,
  });
  cylinder(tilted, 0.003, 0.19, metal(0xb9a36a, 0.3), {}, 8);

  // On top, a rangefinder camera with its lenses, and a photograph.
  rangefinder(scene, x, height + 0.012, z, z - depth / 2, photograph);

  // A clock radio that tells the real time.
  const clock = paint.clockFace();
  const radio = new Group();
  radio.position.set(x + 0.22, 1.53 + 0.012, z + 0.03);
  radio.rotation.y = -0.15;
  scene.add(radio);
  box(radio, [0.17, 0.075, 0.09], plastic(0x2a2622, 0.5), { y: 0.0375, radius: 0.008 });
  panel(
    radio,
    [0.118, 0.044],
    new MeshStandardMaterial({
      color: 0x000000,
      emissive: 0xffffff,
      emissiveMap: clock.texture,
      emissiveIntensity: 2.4,
      roughness: 0.2,
    }),
    {
      x: -0.012,
      y: 0.04,
      z: 0.0455,
      shadow: false,
    },
  );
  return { clock, deck };
}

/** The bed. `blanket` is the print on its blanket: a picture of the whole of one, laid flat. */
export function bed(scene: Object3D, blanket: Promise<Texture | null>): void {
  const walnut = wood(0x6e4628);
  const linen = fabric(0xece7da);
  const x = 2.4;
  const z0 = -0.45;
  const length = 2.05;
  box(scene, [0.96, 0.26, length], walnut, { x, y: 0.13, z: z0 + length / 2, grain: "z" });
  box(scene, [0.96, 0.74, 0.04], walnut, { x, y: 0.37, z: z0 - 0.02, grain: "x" });
  box(scene, [0.92, 0.18, length - 0.04], linen, { x, y: 0.35, z: z0 + length / 2, radius: 0.04 });
  // A blanket thrown over it, not quite straight, and a pillow with a head's dent in it. The
  // blanket's print is laid on once, the right way up for someone at the foot of the bed, and a
  // little larger than the blanket, so that the picture's own edges are tucked out of sight
  // underneath.
  const fleece = fabric(0xffffff, { map: paint.blank(150, 196, 232) });
  void blanket.then((print) => {
    if (!print) {
      return;
    }
    print.repeat.set(1 / 1.36, -1 / 2.03);
    print.offset.set(0.5, 0.5);
    fleece.map = print;
  });
  const duvet = reshape(draped(cushion([1.0, 0.12, 1.44], [0.06, 0.05, 0.06], 40, "z")), (p) => {
    const top = Math.max(0, (p.y + 0.02) / 0.08);
    p.y +=
      top *
      (0.022 * Math.sin(p.x * 9 + p.z * 3.1) * Math.sin(p.z * 6.3 + 1) +
        0.012 * Math.sin(p.x * 21 + 2) * Math.sin(p.z * 17));
  });
  place(scene, new Mesh(duvet, fleece), { x, y: 0.47, z: z0 + 0.62 + 0.71, ry: 0.03 });
  const pillow = reshape(cushion([0.62, 0.13, 0.38], [0.07, 0.06, 0.07], 20), (p) => {
    // Plump in the middle, pinched at its corners, with the dent of a head in it.
    const full = Math.cos((p.x / 0.62) * Math.PI) * Math.cos((p.z / 0.38) * Math.PI);
    p.y *= 0.45 + 0.75 * Math.sqrt(Math.max(0, full));
    p.y -= Math.max(0, p.y / 0.065) * 0.02 * Math.exp(-((p.x + 0.05) ** 2 + p.z ** 2) / 0.012);
  });
  boxed(pillow, "x");
  place(scene, new Mesh(pillow, linen), { x, y: 0.495, z: z0 + 0.3, rx: 0.06, ry: -0.08 });
}

/**
 * A poster, taped up by its corners. Paper never lies flat against a wall: it bellies between the
 * tape and curls at its lower edge, and it leaves a soft shadow where it stands off.
 */
function poster(
  parent: Object3D,
  picture: Texture | Promise<Texture | null>,
  [w, h]: [number, number],
  shadow: Texture,
  at: { x: number; y: number; z: number; ry?: number; rz?: number },
) {
  const group = new Group();
  group.position.set(at.x, at.y, at.z);
  group.rotation.set(0, at.ry ?? 0, at.rz ?? 0);
  parent.add(group);
  const sheetOf = new PlaneGeometry(w, h, 14, 18);
  const position = sheetOf.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) / w;
    const v = position.getY(i) / h;
    const belly = 0.004 * Math.cos(u * Math.PI) * Math.cos(v * Math.PI);
    const curl = 0.012 * Math.max(0, -v - 0.32) ** 2 * 30 * (0.6 + 0.8 * Math.abs(u));
    position.setZ(i, 0.0015 + belly + curl);
  }
  sheetOf.computeVertexNormals();
  const paper = printed(picture instanceof Promise ? paint.blank(70, 74, 86) : picture, 0.55, {
    side: DoubleSide,
  });
  if (picture instanceof Promise) {
    void picture.then((texture) => {
      if (texture) {
        paper.map = texture;
      }
    });
  }
  place(group, new Mesh(sheetOf, paper), { shadow: false });
  panel(
    group,
    [w * 1.16, h * 1.14],
    new MeshBasicMaterial({
      map: shadow,
      color: 0x000000,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
    { y: -0.012, z: 0.0006, shadow: false },
  );
  const tape = plain(0xe9e2c4, 0.3, { transparent: true, opacity: 0.6 });
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      if (sy < 0) {
        continue;
      }
      panel(group, [0.05, 0.016], tape, {
        x: sx * (w / 2 - 0.012),
        y: sy * (h / 2 - 0.012),
        z: 0.0034,
        rz: -sx * sy * 0.78,
        shadow: false,
      });
    }
  }
  return group;
}

/**
 * A table tennis paddle, red side up, resting on its ball: the end of its handle is on what it lies
 * on, and its blade is on the ball, which holds it up off that. It is made with the end of its
 * handle at the origin and its blade away along z. `at` is where the end of its handle is, and how
 * high what it lies on is; `turn` is which way its blade points from there, as an angle round from
 * z; and `reach` is how far along it from the end of its handle the ball is under it, in metres.
 */
function paddle(scene: Object3D, at: [number, number, number], turn: number, reach: number) {
  const flat = new Group();
  // The handle is thicker than the blade, which runs through the middle of it: wood, with a sheet
  // of rubber glued to each face.
  const grip = { length: 0.1, width: 0.034, thick: 0.023 };
  const ply = 0.0055;
  const facing = 0.003;
  const middle = grip.thick / 2;
  const head = { half: 0.083, neck: 0.0135, from: grip.length - 0.004, rise: 0.096, crown: 0.078 };
  const widest = head.from + head.rise;
  // One side of the blade: out of the handle by a shoulder, and round to the tip in a quarter of an
  // ellipse.
  const side: [number, number][] = [];
  for (let i = 0; i <= 16; i++) {
    side.push([
      head.neck + (head.half - head.neck) * Math.sin(((i / 16) * Math.PI) / 2) ** 1.15,
      head.from + (i / 16) * head.rise,
    ]);
  }
  for (let i = 1; i <= 18; i++) {
    side.push([
      head.half * Math.cos(((i / 18) * Math.PI) / 2),
      widest + head.crown * Math.sin(((i / 18) * Math.PI) / 2),
    ]);
  }
  const both = (half: [number, number][]) => [
    ...half,
    ...half
      .slice(0, -1)
      .reverse()
      .map(([px, pz]) => [-px, pz] as [number, number]),
  ];
  // A layer of it: an outline given some thickness, with its upper face at `top`.
  const layer = (points: [number, number][], thick: number, top: number, material: Material) => {
    const shape = new Shape();
    points.forEach(([px, pz], i) => (i ? shape.lineTo(px, pz) : shape.moveTo(px, pz)));
    shape.closePath();
    return place(
      flat,
      new Mesh(
        new ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).rotateX(Math.PI / 2),
        material,
      ),
      { y: top },
    );
  };
  layer(both([[head.neck - 0.003, 0.02], ...side]), ply, middle + ply / 2, wood(0xd8b680));
  // The rubber stops short of the handle, straight across, and leaves a crescent of the wood
  // showing.
  const edge = grip.length + 0.014;
  const first = side.findIndex(([, pz]) => pz > edge);
  const [ax, az] = side[first - 1]!;
  const [bx, bz] = side[first]!;
  const sheet = both([[ax + ((bx - ax) * (edge - az)) / (bz - az), edge], ...side.slice(first)]);
  layer(sheet, facing, middle + ply / 2 + facing, plain(0xc4211c, 0.5));
  layer(sheet, facing, middle - ply / 2, plain(0x161616, 0.55));
  // The handle: two scales of a darker wood, flared towards its end, with the maker's badge let
  // into it.
  const scales = reshape(
    cushion([grip.width, grip.thick, grip.length], [0.007, 0.007, 0.004], 8, "z"),
    (p) => {
      const end = Math.min(1, Math.max(0, 0.5 - p.z / grip.length));
      p.x *= 0.8 + 0.2 * end ** 1.6;
      p.y *= 0.9 + 0.1 * end;
    },
  );
  place(flat, new Mesh(scales, wood(0xa9723e)), { y: middle, z: grip.length / 2 });
  box(flat, [0.011, 0.0016, 0.017], plastic(0x1b2a57, 0.25), {
    y: middle + grip.thick * 0.457,
    z: grip.length - 0.015,
    radius: 0.0007,
    shadow: false,
  });

  // It rests on two things: the lower edge of the end of its handle, and its ball, which the rubber
  // on the underside of its blade lies on the top of. How far that tips it up is found, and not
  // said: tipped up so far, the lowest of its handle is so far under where the handle ends, and the
  // ball has then to be so far along it for its blade to touch the ball and no more. The further it
  // is tipped, the nearer the ball.
  const round = 0.02;
  const under = middle - ply / 2 - facing;
  const grasped = scales.getAttribute("position");
  const lowest = (tip: number) => {
    let low = Infinity;
    for (let i = 0; i < grasped.count; i++) {
      low = Math.min(
        low,
        (grasped.getY(i) + middle) * Math.cos(tip) +
          (grasped.getZ(i) + grip.length / 2) * Math.sin(tip),
      );
    }
    return low;
  };
  const along = (tip: number) =>
    (round + lowest(tip) + (round - under) * Math.cos(tip)) / Math.sin(tip);
  let [less, more] = [0.04, 0.7];
  for (let i = 0; i < 40; i++) {
    const tip = (less + more) / 2;
    if (along(tip) > reach) {
      less = tip;
    } else {
      more = tip;
    }
  }
  const tip = (less + more) / 2;
  flat.position.set(at[0], at[1] - lowest(tip) + 0.0001, at[2]);
  // Turned to where it points, and then tipped up about its own breadth.
  flat.rotation.set(-tip, turn, 0, "YXZ");
  scene.add(flat);
  // The ball, under the middle line of the blade: a paddle rests on its ball nowhere else for long.
  const out = reach * Math.cos(tip) + (round - under) * Math.sin(tip);
  sphere(
    scene,
    round,
    plastic(0xf4f2ec, 0.4),
    { x: at[0] + Math.sin(turn) * out, y: at[1] + round, z: at[2] + Math.cos(turn) * out },
    32,
  );
}

/**
 * The ball on the floor: what holds it where it is, the ball itself, which turns in that, and its
 * radius in metres.
 */
export interface Ball {
  held: Group;
  skin: Mesh;
  radius: number;
}

export function decor(
  scene: Object3D,
  finals: Promise<Texture | null>,
  interstellar: Promise<Texture | null>,
): { ball: Ball; telescope: Telescope; posters: Beacon[]; board: Whiteboard | null } {
  const shadow = paint.softShadow();
  // Three posters, each with a sign that it can be gone up to: in the middle of it, just clear of
  // the paper, which bellies there.
  const signs = [finals, interstellar, paint.posterWeb()].map((picture, index) => {
    const { at, size, faces, askew } = POSTERS[index]!;
    const ry = faces[0] < 0 ? -Math.PI / 2 : 0;
    const off = 0.008;
    poster(scene, picture, size, shadow, { x: at[0], y: at[1], z: at[2], ry, rz: askew });
    return beacon(
      scene,
      { x: at[0] + faces[0] * off, y: at[1], z: at[2] + faces[2] * off, ry },
      0.2 + index * 0.27,
    );
  });

  // A shelf over the desk, with what has been won on it, and how the winning has gone: a trophy;
  // the table tennis paddle that won it, left resting on its ball, along the shelf and a little
  // askew; and between the two a whiteboard that the score is kept on, which can be gone up to as
  // the posters can.
  const oak = wood(0x8f5f38);
  const shelfTop = SHELF.top;
  box(scene, [SHELF.wide, 0.024, SHELF.deep], oak, {
    x: SHELF.x,
    y: shelfTop - 0.012,
    z: ROOM.back + SHELF.deep / 2,
    grain: "x",
  });
  for (const x of [-0.56, 0.12]) {
    box(scene, [0.02, 0.1, 0.16], enamel(0x23211d, 0.4), {
      x,
      y: shelfTop - 0.072,
      z: ROOM.back + 0.085,
    });
  }
  paddle(scene, [-0.626, shelfTop, ROOM.back + 0.126], Math.PI / 2 + 0.14, 0.172);
  const board = whiteboard(scene);
  const posters = board ? [...signs, board.sign] : signs;
  const gold = metal(0xd9b24c, 0.24);
  const cup = { x: 0.09, y: shelfTop, z: ROOM.back + 0.1 };
  box(scene, [0.06, 0.02, 0.06], wood(0x3a2414), { ...cup, y: shelfTop + 0.01 });
  lathe(
    scene,
    [
      [0, 0.02],
      [0.018, 0.02],
      [0.016, 0.026],
      [0.006, 0.034],
      [0.005, 0.066],
      [0.012, 0.074],
      [0.03, 0.1],
      [0.034, 0.13],
      [0.032, 0.13],
      [0.027, 0.102],
      [0.0, 0.08],
    ],
    metal(0xd9b24c, 0.24, { side: DoubleSide }),
    cup,
    32,
  );
  for (const side of [-1, 1]) {
    place(scene, new Mesh(new TorusGeometry(0.012, 0.0022, 6, 16, Math.PI), gold), {
      x: cup.x + side * 0.031,
      y: shelfTop + 0.108,
      z: cup.z,
      rz: (-side * Math.PI) / 2,
      shadow: false,
    });
  }

  const ball = paint.basketball();
  const girth = 2 * Math.PI * 0.12;
  ball.wrapS = RepeatWrapping;
  ball.repeat.set(1 / girth, 2 / girth);
  // Left lying with the place where its channels cross turned up and towards the room, which is how
  // a ball is known. It can be bounced. What holds it is what goes up and down, and is flattened
  // against the floor; the ball turns in that.
  const held = new Group();
  held.position.set(1.02, 0.12, 0.2);
  scene.add(held);
  const bounced: Ball = {
    held,
    skin: sphere(held, 0.12, rubber(ball), { rx: -0.8, ry: 1.3, rz: 0.4 }, 40),
    radius: 0.12,
  };

  return { ball: bounced, telescope: telescope(scene), posters, board };
}

/**
 * The telescope: the sign that it can be looked through, which is held beside it wherever it is
 * seen from.
 */
export interface Telescope {
  sign: Beacon;
}

/**
 * A telescope by the window, on a wooden tripod, pointed up and out at the sky: a white tube with
 * its glass at the top, and at the bottom a drawtube, an eyepiece, and a rubber cup for the eye. It
 * can be looked through.
 */
function telescope(scene: Object3D): Telescope {
  const { along, back, front, lens: objective, cup } = TELESCOPE;
  const hub = new Vector3(...TELESCOPE.hub);
  const sight = new Vector3(...TELESCOPE.sight);
  const leg = wood(0xb08a5a);
  const blackened = metal(0x1b1b20, 0.45);
  const brass = metal(0xb9a36a, 0.3);
  const chrome = metal(0xc9ccd2, 0.18);
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const foot: [number, number, number] = [
      hub.x + Math.cos(angle) * 0.24,
      0,
      hub.z + Math.sin(angle) * 0.24,
    ];
    rod(scene, hub.toArray(), foot, [0.012, 0.009], leg, 12);
    rod(scene, [foot[0], 0.05, foot[2]], foot, [0.0095, 0.004], brass, 12);
  }
  sphere(scene, 0.03, blackened, { x: hub.x, y: hub.y, z: hub.z }, 20);
  rod(
    scene,
    along(back),
    along(front),
    [0.045, 0.034],
    enamel(0xe9e4d8, 0.22, { clearcoat: 0.7, clearcoatRoughness: 0.1 }),
    32,
  );
  rod(scene, along(front), along(front + 0.05), 0.05, blackened, 32);
  for (const at of [-0.12, 0.2]) {
    rod(scene, along(at), along(at + 0.012), 0.036 + (0.3 + at) * 0.0153, brass, 32);
  }
  // The eye's end: the tube's back, the drawtube that is racked in and out to focus it, the
  // eyepiece, and its cup.
  rod(scene, along(back - 0.004), along(back), 0.0345, blackened, 32);
  rod(scene, along(back - 0.034), along(back - 0.004), 0.021, chrome, 28);
  rod(scene, along(back - 0.04), along(back - 0.034), 0.0235, blackened, 28);
  rod(scene, along(objective - 0.004), along(back - 0.04), 0.0165, blackened, 24);
  // The cup is a cone of soft rubber, open at the eye's end, with the eyepiece's bright rim inside
  // it at the bottom, and in that the glass. The glass is coated, as a lens is, and shows the room
  // in the colours of its coating.
  rod(
    scene,
    along(cup),
    along(objective - 0.004),
    [0.0165, 0.0225],
    plastic(0x19191d, 0.8, { side: DoubleSide }),
    36,
    true,
  );
  rod(
    scene,
    along(objective - 0.004),
    along(objective - 0.0005),
    [0.0128, 0.0165],
    chrome,
    36,
    true,
  ).material = metal(0xb9bcc4, 0.25, { side: DoubleSide });
  rod(
    scene,
    along(objective - 0.0012),
    along(objective),
    0.013,
    metal(0x372a66, 0.07, { envMapIntensity: 1.4 }),
    36,
  );
  // A finder: a small telescope riding on the big one.
  const up = new Vector3(0, 1, 0).addScaledVector(sight, -sight.y).normalize();
  const finder = hub.clone().addScaledVector(up, 0.058);
  rod(
    scene,
    finder.clone().addScaledVector(sight, -0.1).toArray(),
    finder.clone().addScaledVector(sight, 0.08).toArray(),
    [0.011, 0.009],
    blackened,
    12,
  );
  return { sign: beacon(scene, {}, 0.35) };
}
