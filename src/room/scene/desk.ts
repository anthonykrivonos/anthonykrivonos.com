/** The desk and everything on it: the monitor, the computer, the lamp, the clutter. */
import {
  AdditiveBlending,
  Box3,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  PointLight,
  Quaternion,
  Shape,
  ShapeGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
  type Object3D,
  type SphereGeometry,
  type Texture,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { BEZEL, MONITOR } from "../monitor.ts";
import {
  emboss,
  enamel,
  fabric,
  glow,
  laminate,
  metal,
  plain,
  plastic,
  printed,
  wood,
} from "./materials.ts";
import {
  beacon,
  box,
  boxed,
  cable,
  cushion,
  cylinder,
  draped,
  lathe,
  loft,
  panel,
  place,
  reshape,
  ripples,
  rod,
  roundedLoop,
  sphere,
  type Beacon,
} from "./parts.ts";
import { DESK, DESK_TOP, LAMP, PLASTIC, PLASTIC_DARK, ROOM, TRAY } from "./plan.ts";
import * as paint from "./textures.ts";

function outline(points: [number, number][]) {
  const shape = new Shape();
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  return shape;
}

/**
 * The button that switches the monitor's display off and on: where it is in the room, the light
 * beside it, and the sign that it can be pressed.
 */
export interface Power {
  at: Vector3;
  lamp: MeshStandardMaterial;
  sign: Beacon;
}

/**
 * The face of the monitor's tube, as it is when it shows no picture: the grey of its phosphor, seen
 * through glass that is tinted to keep it dark; how smooth the glass is, and how much it bends
 * light, which is how much of the room it gives back; and the radius it is bowed to, in metres.
 */
const TUBE = { phosphor: 0x3d433e, polish: 0.3, glass: 1.5, bow: 0.55 } as const;

/** The sticky note under the screen, which is written on: see `paint.writtenNote`. */
export type Note = paint.Note;

/**
 * What the room goes on using of the monitor once it is built: the light of its picture, and the
 * face that light is on; how high up the room its case comes down to; its button; and its note.
 */
export interface Monitor {
  screen: MeshBasicMaterial;
  standin: Mesh<PlaneGeometry, Material>;
  bottom: number;
  power: Power;
  note: Note;
}

/**
 * The monitor, built in its own frame: picture centred on the origin, glass
 * facing +z. Its opening has to match MONITOR exactly, because the picture is
 * drawn over the room afterwards and cut to the same shape.
 */
export function monitor(scene: Object3D): Monitor {
  const group = new Group();
  group.position.set(...MONITOR.centre);
  group.rotation.x = -MONITOR.tilt;
  scene.add(group);

  const halfW = MONITOR.pictureW / 2;
  const halfH = halfW * 0.75;
  const glass = roundedLoop(
    0,
    0,
    halfW + MONITOR.margin,
    halfH + MONITOR.margin,
    MONITOR.glassRadius,
  );
  const opening = roundedLoop(
    0,
    0,
    halfW + MONITOR.margin + MONITOR.flare,
    halfH + MONITOR.margin + MONITOR.flare,
    MONITOR.openRadius,
  );
  const outerW = halfW + BEZEL.edge;
  const top = halfH + BEZEL.edge;
  const bottom = halfH + BEZEL.chin;
  const cy = (top - bottom) / 2;
  const outerH = (top + bottom) / 2;
  const chamfer = 0.005;
  const depth = 0.034;
  const front = MONITOR.lip;
  const shell = plastic(PLASTIC, 0.58);
  const band = plastic(PLASTIC, 0.58, { side: DoubleSide });
  const dark = plastic(PLASTIC_DARK, 0.5);

  // Face of the bezel, with the opening cut out of it.
  const face = outline(roundedLoop(0, cy, outerW - chamfer, outerH - chamfer, 0.016));
  face.holes.push(new Path(opening.map(([x, y]) => new Vector2(x, y))));
  place(group, new Mesh(new ShapeGeometry(face), shell), { z: front });
  // Its softened edge, its sides, and the slope from the opening down to the glass.
  const inner = roundedLoop(0, cy, outerW - chamfer, outerH - chamfer, 0.016);
  const outer = roundedLoop(0, cy, outerW, outerH, 0.02);
  loft(group, inner, front, outer, front - chamfer, band);
  loft(group, outer, front - chamfer, outer, front - depth, band);
  loft(group, opening, front, glass, 0, plastic(0x2a2823, 0.5, { side: DoubleSide }));
  // The face of the tube: glass, with the grey of its phosphor behind it, which is all a tube shows
  // of itself when it shows no picture. It is flat, as the picture drawn over it is; but it takes
  // the room's light and gives the room back as the bowed face of a tube does, each part of it
  // leaning a little its own way.
  const pane = new PlaneGeometry(
    2 * (halfW + MONITOR.margin),
    2 * (halfH + MONITOR.margin),
    24,
    18,
  );
  const leans = pane.getAttribute("normal");
  const where = pane.getAttribute("position");
  const lean = new Vector3();
  for (let i = 0; i < leans.count; i++) {
    leans.setXYZ(
      i,
      ...lean
        .set(where.getX(i) / TUBE.bow, where.getY(i) / TUBE.bow, 1)
        .normalize()
        .toArray(),
    );
  }
  place(
    group,
    new Mesh(
      pane,
      new MeshPhysicalMaterial({
        color: TUBE.phosphor,
        roughness: TUBE.polish,
        metalness: 0,
        ior: TUBE.glass,
      }),
    ),
    { z: -0.002, shadow: false },
  );
  // And the picture's stand-in: the light of the picture, added to the glass, for the floor's
  // varnish to mirror and the room to be lit by. The camera itself is shown the real picture, which
  // is drawn over the room, and none of this unless the picture is all there (see `Pipeline.bare`).
  const screen = new MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const standin = panel(group, [2 * halfW, 2 * halfH], screen, { z: -0.001, shadow: false });

  // The tube's housing, narrowing towards the back.
  const bodyW = 2 * outerW - 0.012;
  const bodyH = 2 * outerH - 0.012;
  const bodyD = 0.37;
  const taper = (z: number) => {
    const t = Math.min(1, Math.max(0, (bodyD / 2 - z) / bodyD));
    return { t, k: 1 - 0.36 * t * t };
  };
  const body = reshape(new RoundedBoxGeometry(bodyW, bodyH, bodyD, 4, 0.02), (p) => {
    const { t, k } = taper(p.z);
    p.set(p.x * k, p.y * k + 0.012 * t, p.z);
  });
  boxed(body, "z");
  const bodyAt = { y: cy, z: front - depth - bodyD / 2 + 0.004 };
  place(group, new Mesh(body, shell), bodyAt);
  // Slots along the top for the tube's heat to leave by.
  const slots: Matrix4[] = [];
  for (const z of [-0.035, -0.09]) {
    const { t, k } = taper(z);
    const slope = Math.atan((0.72 * t * (bodyH / 2) - 0.012) / bodyD);
    const turn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -slope);
    for (let i = -11; i <= 11; i++) {
      slots.push(
        new Matrix4().compose(
          new Vector3(
            i * 0.0105 * k,
            bodyAt.y + (bodyH / 2) * k + 0.012 * t + 0.0002,
            bodyAt.z + z,
          ),
          turn,
          new Vector3(1, 1, 1),
        ),
      );
    }
  }
  const vents = new InstancedMesh(
    new RoundedBoxGeometry(0.0042, 0.0012, 0.04, 1, 0.0005),
    plain(0x15140f, 0.7),
    slots.length,
  );
  slots.forEach((matrix, i) => vents.setMatrixAt(i, matrix));
  group.add(vents);

  // Chin: the power button and its light, and the picture controls.
  const chinY = -(halfH + MONITOR.margin + MONITOR.flare + MONITOR.chin * 0.52);
  cylinder(group, 0.0125, 0.003, dark, {
    x: outerW - 0.04,
    y: chinY,
    z: front,
    rx: Math.PI / 2,
    shadow: false,
  });
  cylinder(group, 0.0105, 0.007, plastic(PLASTIC, 0.5), {
    x: outerW - 0.04,
    y: chinY,
    z: front,
    rx: Math.PI / 2,
    shadow: false,
  });
  const pilot = glow(0x54ff7a, 4);
  cylinder(
    group,
    0.0032,
    0.004,
    pilot,
    { x: outerW - 0.068, y: chinY, z: front, rx: Math.PI / 2, shadow: false },
    16,
  );
  // The button can be pressed, and switches the display off and on. Where it is in the room is
  // worked out from where it is on the monitor, which leans back. Its sign is small enough to sit
  // on the face of it.
  const power: Power = {
    at: new Vector3(outerW - 0.04, chinY, front + 0.0035)
      .applyEuler(group.rotation)
      .add(group.position),
    lamp: pilot,
    sign: beacon(group, { x: outerW - 0.04, y: chinY, z: front + 0.0048 }, 0.85, 0.6),
  };
  for (let i = 0; i < 4; i++) {
    box(group, [0.012, 0.006, 0.004], dark, {
      x: -outerW + 0.05 + i * 0.019,
      y: chinY,
      z: front,
      radius: 0.0015,
      shadow: false,
    });
  }
  // A note stuck under the screen, its free edge curling away. It is written on: the date, and what
  // else there is to say (see scene.ts). It is stuck by its top to the plastic, just under the
  // opening, and hangs a little over the bottom of the monitor. It has to stay clear of the
  // opening: the picture is drawn over anything inside that.
  const side = 0.062;
  const slip = new PlaneGeometry(side, side, 1, 10);
  const corner = slip.getAttribute("position");
  for (let i = 0; i < corner.count; i++) {
    corner.setZ(i, 0.008 * (0.5 - corner.getY(i) / side) ** 2.4);
  }
  slip.computeVertexNormals();
  const note = paint.writtenNote("#f6e36b", "#27336b", 3);
  const under = -(halfH + MONITOR.margin + MONITOR.flare);
  place(group, new Mesh(slip, printed(note.texture, 0.15, { side: DoubleSide })), {
    x: 0.07,
    y: under - 0.003 - side / 2,
    z: front + 0.0012,
    rz: 0.05,
  });
  return { screen, standin, bottom: MONITOR.centre[1] - bottom, power, note };
}

/** A speaker that can be pressed, and that can be seen to play. */
export interface Speaker {
  /** Where it stands, and the box it fills there: for telling whether a click has landed on it. */
  cabinet: Object3D;
  bounds: Box3;
  /**
   * Moves its cone, and the rings of sound that leave it. `loud` is how loud the music is, from 0
   * to 1.
   */
  sound: (time: number, loud: number) => void;
  /** The sign on its cone that it can be pressed, which it shows while it is silent. */
  sign: Beacon;
}

/** What of the computer goes on changing: the light of its drive, and its speakers. */
export interface Computer {
  drive: MeshStandardMaterial;
  speakers: Speaker[];
}

/** The computer under the monitor, with its keyboard, mouse and speakers. */
export function computer(scene: Object3D, monitorBottom: number): Computer {
  const beige = plastic(PLASTIC, 0.6);
  const dark = plastic(PLASTIC_DARK, 0.5);
  const black = plastic(0x1b1a18, 0.5);
  const caseTop = DESK_TOP + 0.115;
  box(scene, [0.44, 0.115, 0.42], beige, { y: DESK_TOP + 0.0575, z: -0.11, radius: 0.006 });
  const front = paint.casePanel();
  panel(
    scene,
    [0.43, 0.108],
    new MeshStandardMaterial({
      map: front.colour,
      normalMap: emboss(front.heights, 3.5),
      roughness: 0.58,
      metalness: 0,
    }),
    {
      y: DESK_TOP + 0.0575,
      z: 0.1005,
      shadow: false,
    },
  );
  cylinder(scene, 0.012, 0.006, dark, {
    x: -0.068,
    y: DESK_TOP + 0.078,
    z: 0.101,
    rx: Math.PI / 2,
    shadow: false,
  });
  for (const x of [-0.079, -0.047]) {
    box(scene, [0.009, 0.007, 0.004], dark, {
      x,
      y: DESK_TOP + 0.033,
      z: 0.1015,
      radius: 0.001,
      shadow: false,
    });
  }
  box(scene, [0.007, 0.003, 0.003], glow(0x54ff7a, 5), {
    x: -0.063,
    y: DESK_TOP + 0.034,
    z: 0.101,
    shadow: false,
  });
  const drive = glow(0xffa53a, 5);
  box(scene, [0.007, 0.003, 0.003], drive, {
    x: -0.031,
    y: DESK_TOP + 0.034,
    z: 0.101,
    shadow: false,
  });
  // Monitor stand: a round foot and a neck.
  lathe(
    scene,
    [
      [0, 0],
      [0.112, 0],
      [0.116, 0.004],
      [0.108, 0.02],
      [0.06, 0.024],
      [0, 0.024],
    ],
    beige,
    { y: caseTop, z: -0.1 },
  );
  cylinder(scene, 0.05, Math.max(0.02, monitorBottom - caseTop - 0.015), beige, {
    y: (caseTop + monitorBottom) / 2 + 0.006,
    z: -0.1,
  });

  // Keyboard: a wedge of plastic and about a hundred keys, on the shelf that pulls out from under
  // the desk.
  const keyboard = new Group();
  keyboard.position.set(-0.15, TRAY.top, TRAY.front - 0.125);
  keyboard.rotation.x = 0.09;
  scene.add(keyboard);
  box(keyboard, [0.47, 0.022, 0.172], beige, { y: 0.013, radius: 0.006 });
  const pitch = 0.0195;
  const lift = 0.006;
  const cap = new RoundedBoxGeometry(0.0162, 0.008, 0.0162, 2, 0.0022);
  const cells: paint.Key[] = [];
  for (let row = 0; row < 6; row++) {
    for (let column = 0; column < 23; column++) {
      if (column === 15 || column === 19) {
        continue;
      } // gaps between the blocks
      if (row === 0 && [1, 6, 11].includes(column)) {
        continue;
      } // gaps in the function row
      if (row === 5 && column >= 4 && column <= 9) {
        continue;
      } // the space bar goes here
      if (column >= 16 && column <= 18 && (row === 3 || (row === 4 && column !== 17))) {
        continue;
      }
      if (row === 0 && column >= 20) {
        continue;
      } // lights, not keys, above the number pad
      cells.push([column, row, column <= 14 && row > 0 && column > 0 && column < 13 ? 0 : 1]);
    }
  }
  const keys = new InstancedMesh(cap, plastic(0xffffff, 0.66), cells.length);
  const matrix = new Matrix4();
  const light = new Color(0xe6dfce);
  const shade = new Color(0xbfb7a6);
  cells.forEach(([column, row, kind], i) => {
    matrix.makeTranslation(
      -0.2145 + column * pitch,
      0.028,
      -0.062 + row * pitch - (row ? 0 : lift),
    );
    keys.setMatrixAt(i, matrix);
    keys.setColorAt(i, kind ? shade : light);
  });
  keys.castShadow = keys.receiveShadow = true;
  keyboard.add(keys);
  box(keyboard, [0.113, 0.008, 0.0162], plastic(0xe6dfce, 0.66), {
    x: -0.2145 + 6.5 * pitch,
    y: 0.028,
    z: -0.062 + 5 * pitch,
    radius: 0.0022,
  });
  // What is printed on the keys: one sheet lying a hair above all of them.
  const legends = new MeshStandardMaterial({
    map: paint.keyLegends(cells, 23, 6, lift / pitch),
    transparent: true,
    depthWrite: false,
    roughness: 0.7,
    metalness: 0,
  });
  panel(keyboard, [23 * pitch, 6.5 * pitch], legends, {
    y: 0.0322,
    z: -0.062 - pitch + 3.25 * pitch,
    rx: -Math.PI / 2,
    shadow: false,
  });
  for (let i = 0; i < 3; i++) {
    box(keyboard, [0.004, 0.0015, 0.002], glow(0x54ff7a, i ? 0.2 : 3), {
      x: 0.185 + i * 0.016,
      y: 0.0245,
      z: -0.07,
      shadow: false,
    });
  }
  const cord = plain(0xcfc8b6, 0.6);
  cable(
    scene,
    [
      [-0.02, TRAY.top + 0.024, TRAY.front - 0.212],
      [0.0, TRAY.top + 0.012, TRAY.front - 0.24],
      [0.05, TRAY.top + 0.004, TRAY.front - 0.29],
      [0.02, TRAY.top + 0.004, TRAY.front - 0.36],
      [0.06, TRAY.top + 0.004, TRAY.back + 0.02],
    ],
    0.0024,
    cord,
  );

  // The mouse, on a blue mat beside the keyboard.
  const mouse = { x: 0.27, z: TRAY.front - 0.125 };
  box(scene, [0.22, 0.004, 0.19], fabric(0x1b46a8), {
    x: mouse.x,
    y: TRAY.top + 0.002,
    z: mouse.z,
    radius: 0.002,
  });
  panel(scene, [0.214, 0.184], fabric(0xffffff, { map: paint.matPrint() }), {
    x: mouse.x,
    y: TRAY.top + 0.0042,
    z: mouse.z,
    rx: -Math.PI / 2,
    shadow: false,
  });
  const body = new Group();
  body.position.set(mouse.x - 0.005, TRAY.top + 0.004, mouse.z);
  body.rotation.y = 0.12;
  scene.add(body);
  // A two-button mouse of its day: a rounded bar, highest under the palm and sloping away under the
  // fingers, a little narrower at the front. Its buttons and the join between its two mouldings are
  // drawn on its skin, which is laid over it as a cloth would be, so that they follow its curves.
  const size: [number, number, number] = [0.062, 0.036, 0.106];
  const rounding: [number, number, number] = [0.017, 0.014, 0.027];
  const [mw, mh, md] = size;
  const skin = paint.mouseShell(mh / (mw + 2 * mh), rounding[0] / (mw + 2 * mh));
  const shell = new MeshStandardMaterial({
    map: skin.colour,
    normalMap: emboss(skin.heights, 2.5),
    roughness: 0.5,
    metalness: 0,
  });
  for (const picture of [shell.map!, shell.normalMap!]) {
    picture.repeat.set(1 / (mw + 2 * mh), 1 / (md + 2 * mh));
    picture.offset.set(0.5, 0.5);
  }
  const ease = (t: number) => {
    const c = Math.min(1, Math.max(0, t));
    return c * c * (3 - 2 * c);
  };
  // It is the top half of a shape twice as tall. The lower half is pressed flat, which leaves it
  // standing on the mat by a square edge, as a mouse does, where a shape rounded underneath as well
  // would seem to float.
  const hump = reshape(draped(cushion([mw, mh * 2, md], rounding, 16, "z")), (p) => {
    const along = p.z / (md / 2);
    const rise =
      along < 0.3 ? 0.6 + 0.4 * ease((along + 1) / 1.3) : 1 - 0.14 * ((along - 0.3) / 0.7) ** 2;
    p.y = Math.max(0, p.y) * rise;
    p.x *= 0.9 + 0.1 * ease((along + 1) / 1.2);
  });
  place(body, new Mesh(hump, shell));
  // Its lead leaves through a rubber sleeve at the front, and trails off to the back of the shelf.
  cylinder(
    body,
    0.0034,
    0.012,
    plain(0x8f8876, 0.7),
    { y: 0.008, z: -md / 2 - 0.004, rx: Math.PI / 2, shadow: false },
    12,
  );
  cable(
    scene,
    [
      [mouse.x - 0.0124, TRAY.top + 0.012, mouse.z - 0.0616],
      [mouse.x - 0.02, TRAY.top + 0.0085, mouse.z - 0.085],
      [mouse.x - 0.045, TRAY.top + 0.0048, mouse.z - 0.12],
      [mouse.x - 0.08, TRAY.top + 0.0042, mouse.z - 0.15],
      [mouse.x - 0.07, TRAY.top + 0.004, TRAY.back + 0.05],
    ],
    0.0018,
    cord,
  );

  const speakers: Speaker[] = [];
  for (const side of [-1, 1]) {
    const speaker = new Group();
    speaker.position.set(side * 0.305, DESK_TOP, -0.06);
    speaker.rotation.y = side * -0.2;
    scene.add(speaker);
    // The cabinet, and a front with a round hole in it for the driver to sit in.
    box(speaker, [0.095, 0.2, 0.098], beige, { y: 0.1, z: -0.006, radius: 0.009 });
    const rim = roundedLoop(0, 0.1, 0.0475, 0.1, 0.009);
    const baffle = outline(rim);
    baffle.holes.push(new Path().absarc(0, 0.122, 0.0372, 0, Math.PI * 2, true));
    place(speaker, new Mesh(new ShapeGeometry(baffle, 24), beige), { z: 0.055 });
    loft(speaker, rim, 0.055, rim, 0.04, plastic(PLASTIC, 0.6, { side: DoubleSide }));
    // The driver: a paper cone in a rubber surround, with a cap over its coil.
    const facing = { y: 0.122, z: 0.0552, rx: Math.PI / 2, shadow: false };
    lathe(
      speaker,
      [
        [0.037, 0],
        [0.039, 0.0022],
        [0.036, 0.003],
        [0.033, 0.0018],
        [0.031, -0.001],
      ],
      plain(0x0d0d0d, 0.42, { side: DoubleSide }),
      facing,
    );
    const cone = lathe(
      speaker,
      [
        [0.0, -0.011],
        [0.011, -0.0105],
        [0.031, -0.001],
      ],
      plain(0x242320, 0.8, { side: DoubleSide }),
      facing,
    );
    const dome = sphere(
      speaker,
      0.0125,
      plain(0x33312d, 0.3),
      { y: 0.122, z: 0.036, shadow: false },
      20,
    );
    // Sound, as it is drawn: rings that leave the cone.
    const air = ripples(speaker, { y: 0.122, z: 0.06 }, [0.034, 0.09], 0.07);
    speakers.push({
      cabinet: speaker,
      // A little larger than the cabinet: from across the room it is a small thing to hit.
      bounds: new Box3(new Vector3(-0.058, 0, -0.065), new Vector3(0.058, 0.212, 0.07)),
      sound(time, loud) {
        // The cone is pushed out by what it plays, a few millimetres at the most.
        cone.position.z = 0.0552 + loud * 0.0035;
        dome.position.z = 0.036 + loud * 0.0035;
        cone.updateMatrix();
        dome.updateMatrix();
        air(time, loud);
      },
      sign: beacon(speaker, { y: 0.122, z: 0.064 }, side > 0 ? 0.5 : 0),
    });
    cylinder(
      speaker,
      0.008,
      0.008,
      dark,
      { y: 0.04, z: 0.056, rx: Math.PI / 2, shadow: false },
      20,
    );
    box(speaker, [0.0012, 0.006, 0.003], black, { y: 0.045, z: 0.0595, shadow: false });
    if (side > 0) {
      box(speaker, [0.004, 0.002, 0.002], glow(0x54ff7a, 3), {
        x: 0.028,
        y: 0.04,
        z: 0.0555,
        shadow: false,
      });
    }
  }
  return { drive, speakers };
}

/** The desk lamp: a weighted foot, two arms, and a shade turned towards the keyboard. */
function lamp(scene: Object3D) {
  const red = enamel(0xb3261e, 0.3, { clearcoat: 0.8, clearcoatRoughness: 0.12 });
  const steel = metal(0xa9adb6, 0.3);
  const foot: [number, number, number] = [-0.7, DESK_TOP + 0.02, -0.34];
  const elbow: [number, number, number] = [-0.73, 1.26, -0.3];
  const head = new Group();
  const towards = new Vector3(...LAMP.aim).sub(new Vector3(...LAMP.head)).normalize();
  head.position.set(...LAMP.head);
  head.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), towards);
  scene.add(head);
  // The shade opens wider than the lamp's beam, so it never needs to cast a shadow of its own. Its
  // inside is white, and lit by the bulb it holds.
  const profile: [number, number][] = [
    [0.09, -0.076],
    [0.088, -0.072],
    [0.058, -0.02],
    [0.034, 0.022],
    [0.03, 0.03],
    [0.03, 0.04],
    [0.0, 0.04],
  ];
  lathe(
    head,
    profile,
    enamel(0xb3261e, 0.3, { clearcoat: 0.8, clearcoatRoughness: 0.12, side: DoubleSide }),
    { shadow: false },
  );
  lathe(
    head,
    profile.slice(0, 5).map(([r, y]) => [r - 0.0015, y - 0.0005] as [number, number]),
    plain(0xfff4e2, 0.7, { emissive: LAMP.colour, emissiveIntensity: 0.55, side: DoubleSide }),
    { shadow: false },
  );
  sphere(head, 0.024, glow(0xffc98a, 14), { y: -0.03, shadow: false }, 20);
  cylinder(head, 0.012, 0.03, steel, { y: 0.0, shadow: false }, 16);
  const joint = new Vector3(0, 0.05, 0)
    .applyQuaternion(head.quaternion)
    .add(head.position)
    .toArray();

  lathe(
    scene,
    [
      [0, 0],
      [0.086, 0],
      [0.088, 0.006],
      [0.078, 0.02],
      [0.02, 0.026],
      [0, 0.026],
    ],
    red,
    { x: foot[0], y: DESK_TOP, z: foot[2] },
  );
  rod(scene, foot, elbow, 0.0075, steel, 12);
  rod(scene, elbow, joint, 0.0075, steel, 12);
  for (const at of [elbow, joint]) {
    sphere(scene, 0.014, red, { x: at[0], y: at[1], z: at[2] }, 16);
    cylinder(scene, 0.008, 0.034, steel, { x: at[0], y: at[1], z: at[2], rx: Math.PI / 2 }, 12);
  }
}

/** What of a lava lamp moves: its blobs, about the height `y`, and the light it gives. */
export interface Lava {
  blobs: Mesh<SphereGeometry, Material>[];
  light: PointLight;
  y: number;
}

/** A lava lamp, with the light it gives. Its blobs are moved every frame. */
function lavaLamp(scene: Object3D, x: number, z: number): Lava {
  const chrome = metal(0xc9ccd4, 0.36);
  const y = DESK_TOP;
  lathe(
    scene,
    [
      [0, 0],
      [0.058, 0],
      [0.059, 0.004],
      [0.034, 0.1],
      [0, 0.1],
    ],
    chrome,
    { x, y, z },
  );
  const bottle: [number, number][] = [
    [0.0335, 0.1],
    [0.046, 0.115],
    [0.044, 0.16],
    [0.03, 0.31],
    [0.027, 0.34],
  ];
  // The liquid, lit from below, and the glass around it, which shows only where it catches a light.
  lathe(
    scene,
    bottle,
    new MeshStandardMaterial({
      color: 0x331133,
      emissive: 0xff2d7a,
      emissiveIntensity: 0.9,
      roughness: 0.2,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
    { x, y, z, shadow: false },
  ).renderOrder = 1;
  lathe(
    scene,
    bottle.map(([r, h]) => [r + 0.0015, h] as [number, number]),
    new MeshPhysicalMaterial({
      color: 0x000000,
      roughness: 0.04,
      metalness: 0,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
    { x, y, z, shadow: false },
  ).renderOrder = 2;
  lathe(
    scene,
    [
      [0.0285, 0.34],
      [0.027, 0.345],
      [0.016, 0.39],
      [0, 0.392],
    ],
    chrome,
    { x, y, z },
  );
  const blobs = [0, 1, 2, 3].map((i) =>
    sphere(
      scene,
      0.021 - i * 0.0035,
      glow(0xff7a1c, 2.6),
      { x: x + (i % 2 ? 0.006 : -0.005), y: y + 0.2, z, shadow: false },
      20,
    ),
  );
  blobs.forEach((blob, i) => blob.scale.set(1, 1.25 + 0.2 * (i % 2), 1));
  const light = new PointLight(0xff3d8a, 0.085, 2.2, 2);
  light.position.set(x - 0.02, y + 0.26, z + 0.07);
  scene.add(light);
  return { blobs, light, y: y + 0.22 };
}

/**
 * A computer desk of its time: black, with a white top and a shelf that pulls out for the keyboard.
 */
export function desk(scene: Object3D, photograph: Promise<Texture | null>): { lava: Lava } {
  // What is under the desk is in the desk's own shadow. The light gathered from the whole room
  // knows nothing of that, and would have it shine, so there it is all but left out.
  const black = laminate(0x17171b, 0.6, { envMapIntensity: 0.3 });
  const hidden = laminate(0x17171b, 0.6, { envMapIntensity: 0.04 });
  const white = laminate(0xeeebe2, 0.48);
  const depth = DESK.front - ROOM.back;
  const middle = (DESK.front + ROOM.back) / 2;
  const under = DESK_TOP - 0.03;
  box(scene, [2 * DESK.half, 0.03, depth], white, {
    y: DESK_TOP - 0.015,
    z: middle,
    radius: 0.005,
  });
  box(scene, [2 * DESK.half - 0.02, 0.012, depth - 0.02], hidden, {
    y: under - 0.006,
    z: middle,
    radius: 0.002,
  });
  for (const side of [-1, 1]) {
    box(scene, [0.03, under, depth - 0.06], hidden, {
      x: side * (DESK.half - 0.035),
      y: under / 2,
      z: middle,
    });
  }
  box(scene, [2 * DESK.half - 0.07, 0.4, 0.02], hidden, { y: under - 0.2, z: ROOM.back + 0.04 });
  box(scene, [2 * DESK.half - 0.07, 0.025, 0.28], hidden, { y: 0.11, z: ROOM.back + 0.2 });
  // The shelf, pulled out, hanging from a runner at each side.
  const reach = TRAY.front - TRAY.back;
  box(scene, [2 * TRAY.half, 0.018, reach], black, {
    y: TRAY.top - 0.009,
    z: (TRAY.front + TRAY.back) / 2,
    radius: 0.005,
  });
  for (const side of [-1, 1]) {
    box(scene, [0.016, under - TRAY.top + 0.03, 0.34], hidden, {
      x: side * (TRAY.half + 0.01),
      y: (under + TRAY.top - 0.03) / 2,
      z: DESK.front - 0.19,
    });
    box(scene, [0.012, 0.03, reach], metal(0x8a8d94, 0.4), {
      x: side * (TRAY.half + 0.002),
      y: TRAY.top - 0.012,
      z: (TRAY.front + TRAY.back) / 2,
    });
  }

  lamp(scene);
  const lava = lavaLamp(scene, 0.7, -0.36);

  // A mug of coffee gone cold.
  const mug = { x: -0.38, y: DESK_TOP, z: 0.15 };
  lathe(
    scene,
    [
      [0, 0],
      [0.036, 0],
      [0.04, 0.004],
      [0.04, 0.091],
      [0.039, 0.095],
      [0.0365, 0.093],
      [0.0365, 0.01],
      [0, 0.008],
    ],
    enamel(0xe9e4d8, 0.22, { side: DoubleSide }),
    mug,
  );
  cylinder(scene, 0.0362, 0.002, plain(0x1f120a, 0.12), {
    ...mug,
    y: DESK_TOP + 0.078,
    shadow: false,
  });
  place(
    scene,
    new Mesh(new TorusGeometry(0.023, 0.0055, 10, 24, Math.PI), enamel(0xe9e4d8, 0.22)),
    { x: mug.x - 0.04, y: DESK_TOP + 0.05, z: mug.z, rz: Math.PI / 2 },
  );

  // A framed photograph, loaded from the site itself, behind glass.
  const frame = new Group();
  frame.position.set(-0.6, DESK_TOP + 0.087, -0.1);
  frame.rotation.set(-0.16, 0.5, 0);
  scene.add(frame);
  const moulding = wood(0x4a2c18);
  for (const side of [-1, 1]) {
    box(frame, [0.018, 0.174, 0.014], moulding, { x: side * 0.078, radius: 0.004, grain: "y" });
    box(frame, [0.138, 0.018, 0.014], moulding, { y: side * 0.078, radius: 0.004, grain: "x" });
  }
  box(frame, [0.14, 0.14, 0.004], plain(0x2a2019, 0.9), { z: -0.004 });
  const print = printed(paint.blank(120, 120, 125), 0.6, {
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  });
  void photograph.then((texture) => {
    if (texture) {
      print.map = texture;
    }
  });
  panel(frame, [0.14, 0.14], print, { z: 0.0005, shadow: false });
  box(frame, [0.012, 0.13, 0.004], plain(0x2a2019, 0.9), { y: -0.012, z: -0.03, rx: 0.42 });
  return { lava };
}
