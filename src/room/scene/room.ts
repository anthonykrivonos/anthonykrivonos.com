/**
 * The room: a bedroom on a wet evening, some time in the late 1990s. Everything in it
 * is built here from simple shapes, and every surface is worked out when the
 * room is built; nothing is downloaded but the photograph on the desk, the two
 * posters, the print on the blanket and the photograph on the bookshelf.
 *
 * Nothing may stand between the camera and the monitor's glass: the picture is
 * drawn over the room afterwards, and only the monitor's own bezel is allowed
 * to hide it.
 */
import {
  BoxGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  type MeshBasicMaterial,
  type MeshPhysicalMaterial,
  MeshStandardMaterial,
  Path,
  type PointLight,
  Scene,
  ShaderChunk,
  Shape,
  ShapeGeometry,
  SpotLight,
  TorusGeometry,
  Vector3,
  type Object3D,
  type Texture,
  type WebGLRenderer,
} from "three";
import { MONITOR } from "../monitor.ts";
import { PICTURES, type Sent } from "../pictures.ts";
import { computer, desk, monitor, type Note, type Power, type Speaker } from "./desk.ts";
import { bed, bookshelf, chair, decor, type Ball, type Deck, type Telescope } from "./furniture.ts";
import { handheld, type Console } from "./handheld.ts";
import { notebook, type Notebook } from "./notebook.ts";
import type { Whiteboard } from "./whiteboard.ts";
import {
  emboss,
  enamel,
  fabric,
  metal,
  parquet,
  plain,
  plaster,
  plastic,
  prepareSurfaces,
  wood,
} from "./materials.ts";
import {
  beacon,
  box,
  cylinder,
  drape,
  lathe,
  panel,
  place,
  sheet,
  sphere,
  type Beacon,
} from "./parts.ts";
import type { Planar, Subject } from "./pipeline.ts";
import { LAMP, MOONLIGHT, ROOM, WINDOW } from "./plan.ts";
import * as paint from "./textures.ts";
import { Rainlight, pane } from "./window.ts";

export interface Built extends Subject {
  /**
   * The light of the picture inside the scene, where the real picture is drawn over it: see
   * `Subject.standin`.
   */
  screen: MeshBasicMaterial;
  /**
   * The button on the monitor that switches its display off and on; and the sticky note beside it,
   * which is written on.
   */
  power: Power;
  note: Note;
  /** The monitor's light on the room. */
  crt: SpotLight;
  /** Rain: on the glass, and in the moonlight that comes through it. */
  rain: { time: { value: number }; light: Rainlight };
  /** Things that flicker or drift. */
  drive: MeshStandardMaterial;
  lava: { blobs: Mesh[]; light: PointLight; y: number };
  /** The clock radio on the bookshelf, and under it the radio-cassette player, which plays. */
  clock: { show: (time: Date) => void };
  deck: Deck;
  /** The speakers either side of the monitor. */
  speakers: Speaker[];
  /** The handheld games console on the desk, which can be picked up and played. */
  console: Console;
  /** The visitors' book on the desk, which can be opened, read and written in. */
  notebook: Notebook;
  /** The basketball on the floor, which can be bounced. */
  ball: Ball;
  /** The sign that the ball can be pressed. */
  sign: Beacon;
  /**
   * The telescope by the window, which can be looked through; and the chair, which stands in front
   * of some of it.
   */
  telescope: Telescope;
  chair: Object3D;
  /**
   * The signs that the posters can be gone up to, in the order the posters are listed in: and after
   * them the whiteboard's, where there is one.
   */
  posters: Beacon[];
  /** The whiteboard on the shelf, if there is anything to keep count of on it. */
  board: Whiteboard | null;
}

/**
 * How far away the moon's lamp stands, and how much of the window's wall its light covers there, in
 * metres.
 */
const MOON = { distance: 12, angle: 0.07 };
const MOON_SPAN = 2 * MOON.distance * Math.tan(MOON.angle);

/**
 * Lets a material show the room as a mirror lying flat would, in place of the general surroundings
 * every other material reflects. How sharp the reflection is follows how rough the surface is, and
 * it wavers with the grain.
 */
function varnish(material: MeshPhysicalMaterial, planar: Planar) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uPlanar: planar.map,
      uPlanarMatrix: planar.matrix,
      uPlanarAmount: planar.amount,
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform mat4 uPlanarMatrix;\nvarying vec4 vPlanar;",
      )
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvPlanar = uPlanarMatrix * modelMatrix * vec4(transformed, 1.0);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform sampler2D uPlanar;
uniform float uPlanarAmount;
varying vec4 vPlanar;
// A floor that has been polished for years gives back more than fresh varnish would.
const float POLISH = 2.5;
vec3 mirrored(float roughness, vec3 normal) {
  vec3 lean = transformDirectionByInverseViewMatrix(normal, viewMatrix);
  return textureLod(uPlanar, vPlanar.xy / vPlanar.w + lean.xz * 0.05, sqrt(roughness) * 5.5).rgb;
}`,
      )
      .replace(
        "#include <lights_fragment_maps>",
        ShaderChunk.lights_fragment_maps
          .replace(
            "radiance += iblRadiance;",
            "radiance += mix(iblRadiance, mirrored(material.roughness, geometryNormal), uPlanarAmount);",
          )
          .replace(
            "clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );",
            "clearcoatRadiance += mix(getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness ), mirrored(material.clearcoatRoughness, geometryClearcoatNormal) * POLISH, uPlanarAmount);",
          ),
      );
  };
}

/** Walls, floor and ceiling, with a window in the left wall and a radiator under it. */
function shell(scene: Scene) {
  const width = ROOM.right - ROOM.left;
  const depth = ROOM.front - ROOM.back;
  const middle = { x: ROOM.left + width / 2, z: ROOM.back + depth / 2 };
  // White paint, on the walls and the ceiling alike. The light that has bounced about the room is
  // gathered from in front of the desk, which is the brightest place in it, and white gives back
  // nearly all it is given: left to take the whole of that, the far walls would be as light as the
  // wall behind the lamp, and the dusk would be gone.
  const white = plaster(0xedebe5, { envMapIntensity: 0.35 });

  sheet(scene, [width, ROOM.height], white, { x: middle.x, y: ROOM.height / 2, z: ROOM.back });
  sheet(scene, [depth, ROOM.height], white, {
    x: ROOM.right,
    y: ROOM.height / 2,
    z: middle.z,
    ry: -Math.PI / 2,
  });
  // The left wall is drawn facing into the room, so along it x runs towards the back: x here is -z
  // there.
  const left = new Shape();
  left.moveTo(-ROOM.front, 0);
  left.lineTo(-ROOM.back, 0);
  left.lineTo(-ROOM.back, ROOM.height);
  left.lineTo(-ROOM.front, ROOM.height);
  left.closePath();
  const hole = new Path();
  hole.moveTo(-WINDOW.z1, WINDOW.y0);
  hole.lineTo(-WINDOW.z1, WINDOW.y1);
  hole.lineTo(-WINDOW.z0, WINDOW.y1);
  hole.lineTo(-WINDOW.z0, WINDOW.y0);
  hole.closePath();
  left.holes.push(hole);
  place(scene, new Mesh(new ShapeGeometry(left), white), { x: ROOM.left, ry: Math.PI / 2 });
  // The wall the camera has its back to. It is never seen, but the room would be lit and mirrored
  // wrongly without it.
  sheet(scene, [width, ROOM.height], white, {
    x: middle.x,
    y: ROOM.height / 2,
    z: ROOM.front,
    ry: Math.PI,
    shadow: false,
  });

  sheet(scene, [width, depth], white, {
    x: middle.x,
    y: ROOM.height,
    z: middle.z,
    rx: Math.PI / 2,
  });
  const planar: Planar = {
    map: { value: null },
    matrix: { value: new Matrix4() },
    amount: { value: 0 },
  };
  const boards = parquet();
  varnish(boards, planar);
  const floor = sheet(scene, [width, depth], boards, {
    x: middle.x,
    z: middle.z,
    rx: -Math.PI / 2,
    shadow: false,
  });
  const skirting = enamel(0xdcd8cb, 0.5);
  box(scene, [width, 0.1, 0.016], skirting, {
    x: middle.x,
    y: 0.05,
    z: ROOM.back + 0.008,
    radius: 0.005,
  });
  box(scene, [0.016, 0.1, depth], skirting, {
    x: ROOM.left + 0.008,
    y: 0.05,
    z: middle.z,
    radius: 0.005,
  });
  box(scene, [0.016, 0.1, depth], skirting, {
    x: ROOM.right - 0.008,
    y: 0.05,
    z: middle.z,
    radius: 0.005,
  });

  // Window: a dark painted frame set in the thickness of the wall, glazing bars, a sill, and the
  // sky beyond.
  const frame = enamel(0x2b1d14, 0.45);
  const cz = (WINDOW.z0 + WINDOW.z1) / 2;
  const cy = (WINDOW.y0 + WINDOW.y1) / 2;
  const w = WINDOW.z1 - WINDOW.z0;
  const h = WINDOW.y1 - WINDOW.y0;
  const sash = ROOM.left - 0.035;
  for (const [y, tall] of [
    [WINDOW.y1 - 0.025, 0.05],
    [WINDOW.y0 + 0.025, 0.05],
  ] as const) {
    box(scene, [0.05, tall, w], frame, { x: sash, y, z: cz, radius: 0.004 });
  }
  for (const z of [WINDOW.z0 + 0.025, WINDOW.z1 - 0.025]) {
    box(scene, [0.05, h, 0.05], frame, { x: sash, y: cy, z, radius: 0.004 });
  }
  box(scene, [0.034, h - 0.08, 0.028], frame, { x: sash, y: cy, z: cz, radius: 0.004 });
  box(scene, [0.034, 0.028, w - 0.08], frame, { x: sash, y: cy, z: cz, radius: 0.004 });
  // The wall's own thickness round the opening, and the boards that trim it on the room's side.
  for (const [y, tall] of [
    [WINDOW.y1 + 0.01, 0.02],
    [WINDOW.y0 - 0.01, 0.02],
  ] as const) {
    box(scene, [0.13, tall, w + 0.04], frame, { x: ROOM.left - 0.06, y, z: cz });
  }
  for (const z of [WINDOW.z0 - 0.01, WINDOW.z1 + 0.01]) {
    box(scene, [0.13, h, 0.02], frame, { x: ROOM.left - 0.06, y: cy, z });
  }
  box(scene, [0.02, 0.075, w + 0.19], frame, {
    x: ROOM.left + 0.01,
    y: WINDOW.y1 + 0.0375,
    z: cz,
    radius: 0.005,
  });
  for (const z of [WINDOW.z0 - 0.0375, WINDOW.z1 + 0.0375]) {
    box(scene, [0.02, h + 0.02, 0.075], frame, {
      x: ROOM.left + 0.01,
      y: cy - 0.01,
      z,
      radius: 0.005,
    });
  }
  box(scene, [0.11, 0.032, w + 0.24], frame, {
    x: ROOM.left + 0.02,
    y: WINDOW.y0 - 0.016,
    z: cz,
    radius: 0.008,
  });
  box(scene, [0.018, 0.06, w + 0.16], frame, {
    x: ROOM.left + 0.009,
    y: WINDOW.y0 - 0.062,
    z: cz,
    radius: 0.004,
  });
  const glass = pane(paint.eveningSky(13), [w, h], [-0.1, 1.3], [3.4, 2.4], 1.6);
  panel(scene, [w, h], glass.material, {
    x: ROOM.left - 0.05,
    y: cy,
    z: cz,
    ry: Math.PI / 2,
    shadow: false,
  });

  // Curtains, drawn back to either side, on rings on a brass rail.
  const brass = metal(0xb9a36a, 0.32);
  const rail = WINDOW.y1 + 0.14;
  const hang = ROOM.left + 0.115;
  cylinder(scene, 0.009, w + 0.56, brass, { x: hang, y: rail, z: cz, rx: Math.PI / 2 }, 16);
  // The rail stands off the wall on three brackets. Each is a rose bolted flat to the plaster,
  // which rises into an arm square to the wall, and at the end of the arm a collar that the rail
  // runs through. The rose and the arm are turned in one piece, given here as [radius, how far from
  // the wall]; a point given twice is a hard edge.
  const bracket: [number, number][] = [
    [0.026, 0],
    [0.026, 0.003],
    [0.026, 0.003],
    [0.0245, 0.0045],
    [0.0245, 0.0045],
    [0.0125, 0.0045],
    [0.0105, 0.0058],
    [0.0085, 0.0095],
    [0.007, 0.0145],
    [0.0065, 0.02],
    [0.0065, 0.108],
  ];
  const collar: [number, number][] = [
    [0.0092, -0.011],
    [0.0122, -0.011],
    [0.0122, -0.011],
    [0.0137, -0.0095],
    [0.0137, -0.0095],
    [0.0137, 0.0095],
    [0.0137, 0.0095],
    [0.0122, 0.011],
    [0.0122, 0.011],
    [0.0092, 0.011],
  ];
  for (const z of [cz - w / 2 - 0.22, cz, cz + w / 2 + 0.22]) {
    lathe(scene, bracket, brass, { x: ROOM.left, y: rail, z, rz: -Math.PI / 2 }, 24);
    lathe(scene, collar, brass, { x: hang, y: rail, z, rx: Math.PI / 2 }, 24);
    for (const side of [-1, 1]) {
      cylinder(
        scene,
        0.0042,
        0.003,
        brass,
        { x: ROOM.left + 0.006, y: rail + side * 0.0185, z, rz: -Math.PI / 2 },
        6,
      );
    }
  }
  const cloth = fabric(0xb98a3a, { side: DoubleSide });
  const rings: [number, number, number][] = [];
  for (const end of [-1, 1]) {
    sphere(scene, 0.019, brass, { x: hang, y: rail, z: cz + end * (w / 2 + 0.28) }, 16);
    const fall = rail - 0.03 - (WINDOW.y0 - 0.17);
    drape(scene, [0.3, fall], 4, cloth, {
      x: hang,
      y: rail - 0.03 - fall / 2,
      z: cz + end * (w / 2 + 0.04),
      ry: Math.PI / 2,
    });
    for (let i = 0; i < 5; i++) {
      rings.push([hang, rail - 0.006, cz + end * (w / 2 - 0.085 + i * 0.062)]);
    }
  }
  const loops = new InstancedMesh(new TorusGeometry(0.014, 0.0022, 6, 16), brass, rings.length);
  rings.forEach((at, i) => loops.setMatrixAt(i, new Matrix4().makeTranslation(...at)));
  loops.castShadow = true;
  scene.add(loops);

  // The radiator under the window, in its painted cover: a low one, a foot and a half from the
  // floor to its top.
  const cover = enamel(0xe9e6dc, 0.4);
  const grille = paint.radiatorFront();
  const lid = 0.022;
  const body = 0.457 - lid;
  box(scene, [0.2, body, w + 0.5], cover, {
    x: ROOM.left + 0.1,
    y: body / 2,
    z: cz,
    radius: 0.006,
  });
  panel(
    scene,
    [w + 0.49, body - 0.01],
    new MeshStandardMaterial({
      map: grille.colour,
      normalMap: emboss(grille.heights, 3),
      roughness: 0.42,
      metalness: 0,
    }),
    {
      x: ROOM.left + 0.2006,
      y: body / 2,
      z: cz,
      ry: Math.PI / 2,
      shadow: false,
    },
  );
  box(scene, [0.235, lid, w + 0.54], cover, {
    x: ROOM.left + 0.1175,
    y: body + lid / 2,
    z: cz,
    radius: 0.006,
  });
  // And between the two, in the wall, the air conditioner: from the radiator's top to the board
  // under the sill.
  conditioner(scene, cz, [body + lid, WINDOW.y0 - 0.092]);
  return { floor, planar, glass };
}

/**
 * An air conditioner set in the wall under the window, as they are in such rooms: a brown sleeve
 * let into the plaster, and in it a black front. Along the top of that is a band of openings the
 * cold air comes out of, with a door beside them over the knobs; under them are the louvres it
 * draws the room's air in through. It is `middle` along the wall, and half way up between `low` and
 * `high`, which it nearly fills.
 */
function conditioner(scene: Scene, middle: number, [low, high]: [number, number]) {
  // It is built as it is looked at: across it to the right, up it, and out of the wall towards
  // whoever is looking.
  const unit = new Group();
  unit.position.set(ROOM.left, (low + high) / 2, middle);
  unit.rotation.y = Math.PI / 2;
  scene.add(unit);
  // Black plastic is not black: it is a dark grey that gives back a twentieth of the light, and its
  // louvres are seen by that.
  const brown = wood(0x74502f, { envMapIntensity: 0.5 });
  const black = plastic(0x2b2b30, 0.45, { envMapIntensity: 0.8 });
  const inside = plain(0x040405, 0.9);
  const width = 0.68;
  const height = Math.min(0.44, high - low - 0.06);
  const rim = 0.032;
  const proud = 0.042;
  const wide = width - 2 * rim;
  const tall = height - 2 * rim;
  // The sleeve: four boards round the opening, standing a little proud of the plaster.
  for (const side of [-1, 1]) {
    box(unit, [width, rim, proud], brown, {
      y: (side * (height - rim)) / 2,
      z: proud / 2,
      radius: 0.005,
      grain: "x",
    });
    box(unit, [rim, tall, proud], brown, {
      x: (side * (width - rim)) / 2,
      z: proud / 2,
      radius: 0.005,
      grain: "y",
    });
  }
  // What is seen between the louvres: the dark inside of it.
  panel(unit, [wide, tall], inside, { z: 0.008, shadow: false });
  // The front: a black frame, and a bar across it under the band the air comes out of.
  const face = 0.037;
  const bar = 0.012;
  const thick = 0.026;
  const band = 0.086;
  const across = tall / 2 - band;
  for (const side of [-1, 1]) {
    box(unit, [wide, bar, thick], black, {
      y: (side * (tall - bar)) / 2,
      z: face - thick / 2,
      radius: 0.003,
      shadow: false,
    });
    box(unit, [bar, tall, thick], black, {
      x: (side * (wide - bar)) / 2,
      z: face - thick / 2,
      radius: 0.003,
      shadow: false,
    });
  }
  box(unit, [wide, bar, thick], black, {
    y: across,
    z: face - thick / 2,
    radius: 0.003,
    shadow: false,
  });
  // The louvres: slats from side to side, each tipped down at the front, so that the inside is not
  // looked into from above; and three ribs down them, which keep them straight.
  const foot = -tall / 2 + bar;
  const head = across - bar / 2;
  const slats = Math.round((head - foot) / 0.0118);
  const pitch = (head - foot) / slats;
  const louvres = new InstancedMesh(new BoxGeometry(wide - 2 * bar, 0.004, 0.015), black, slats);
  for (let i = 0; i < slats; i++) {
    louvres.setMatrixAt(
      i,
      new Matrix4().makeRotationX(0.6).setPosition(0, foot + (i + 0.5) * pitch, face - 0.012),
    );
  }
  louvres.receiveShadow = true;
  unit.add(louvres);
  for (const at of [-1, 0, 1]) {
    box(unit, [0.007, head - foot, 0.016], black, {
      x: (at * wide) / 4,
      y: (head + foot) / 2,
      z: face - 0.006,
      radius: 0.002,
      shadow: false,
    });
  }
  // The band along the top. Most of it is openings, two rows of them, with the vanes that turn the
  // air behind; the rest, at the right, is the door over the knobs, with the maker's plate on it.
  const top = tall / 2 - bar;
  const bottom = across + bar / 2;
  const level = (top + bottom) / 2;
  const left = -wide / 2 + bar;
  const door = 0.16;
  const right = wide / 2 - bar - door - 0.006;
  const openings = 11;
  const divide = (right - left) / openings;
  const posts = new InstancedMesh(new BoxGeometry(0.005, top - bottom, 0.02), black, openings + 1);
  for (let i = 0; i <= openings; i++) {
    posts.setMatrixAt(i, new Matrix4().makeTranslation(left + i * divide, level, face - 0.01));
  }
  unit.add(posts);
  box(unit, [right - left, 0.005, 0.02], black, {
    x: (left + right) / 2,
    y: level,
    z: face - 0.01,
    shadow: false,
  });
  for (const row of [-1, 1]) {
    box(unit, [right - left, 0.003, 0.018], black, {
      x: (left + right) / 2,
      y: level + (row * (top - bottom)) / 4,
      z: face - 0.022,
      rx: -0.5,
      shadow: false,
    });
  }
  box(
    unit,
    [door, top - bottom - 0.004, 0.008],
    plastic(0x232327, 0.34, { envMapIntensity: 0.9 }),
    { x: wide / 2 - bar - door / 2, y: level, z: face - 0.006, radius: 0.003, shadow: false },
  );
  box(unit, [0.036, 0.007, 0.0016], metal(0x8d7b57, 0.38), {
    x: wide / 2 - bar - door + 0.03,
    y: bottom + 0.012,
    z: face - 0.0018,
    radius: 0.0006,
    shadow: false,
  });
}

/**
 * Lets a spotlight cast shadows, softened by `radius` texels. `lift` is how far off a surface, in
 * metres, its shadow is looked up: enough to keep the surface from shadowing itself, and no more,
 * since a shadow starts that far up whatever casts it, and small things that stand on a desk come
 * to look as if they hovered over it.
 */
function shadowed(
  light: SpotLight,
  size: number,
  near: number,
  far: number,
  radius: number,
  lift: number,
) {
  light.castShadow = true;
  light.shadow.mapSize.set(size, size);
  light.shadow.camera.near = near;
  light.shadow.camera.far = far;
  light.shadow.radius = radius;
  light.shadow.bias = -0.0005;
  light.shadow.normalBias = lift;
}

function lights(scene: Scene, rainlight: Texture, light: boolean) {
  // Moonlight. A spotlight a long way off, just wide enough to cover the window: its rays are near
  // enough parallel, nothing outside the window is lit by it, and its whole shadow map is spent on
  // the panes.
  const through = new Vector3(ROOM.left, (WINDOW.y0 + WINDOW.y1) / 2, (WINDOW.z0 + WINDOW.z1) / 2);
  const moon = new SpotLight(0xb0d2ff, 2.6, 0, MOON.angle, 0.2, 0);
  moon.position
    .copy(through)
    .addScaledVector(new Vector3(...MOONLIGHT).normalize(), -MOON.distance);
  moon.target.position.copy(through);
  moon.map = rainlight;
  // On a machine to go easy on, each shadow is worked out half as finely: it is a quarter of the
  // work, and of the memory.
  shadowed(moon, light ? 1024 : 2048, 8, 20, 2.2, 0.004);
  scene.add(moon, moon.target);
  // The sky's own glow comes in with it, much more softly, and is stopped as softly by whatever
  // stands in its way. It is pointed along the room at the desk, so that its blue reaches the wall
  // the lava lamp colours from the other side, and the two run together there.
  const sky = new SpotLight(0x74b2f4, 1.3, 5, 1.15, 1, 1.2);
  sky.position.set(ROOM.left + 0.08, 1.6, through.z);
  sky.target.position.set(0.5, 0.75, 0.3);
  shadowed(sky, 512, 0.05, 6, 5, 0.01);
  scene.add(sky, sky.target);
  // The desk lamp, and what escapes around its shade to light the wall behind it. That goes up and
  // back only: it casts no shadows, so it may not point at anything that ought to be in one, such
  // as what is under the desk.
  const lamp = new SpotLight(LAMP.colour, 4.4, 4, 0.9, 0.55, 1.2);
  lamp.position.set(...LAMP.head);
  lamp.target.position.set(...LAMP.aim);
  shadowed(lamp, light ? 512 : 1024, 0.1, 4, 3, 0.003);
  scene.add(lamp, lamp.target);
  const spill = new SpotLight(0xffd2a4, 0.62, 2.4, 1.25, 1, 2);
  spill.position.set(LAMP.head[0], LAMP.head[1] + 0.02, LAMP.head[2]);
  spill.target.position.set(LAMP.head[0] - 0.1, LAMP.head[1] + 0.6, ROOM.back);
  scene.add(spill, spill.target);

  // The monitor itself, shining out of the glass.
  const crt = new SpotLight(0xdfe8ff, 2.6, 5.5, 1.1, 1, 1.5);
  const sin = Math.sin(MONITOR.tilt);
  const cos = Math.cos(MONITOR.tilt);
  const [mx, my, mz] = MONITOR.centre;
  crt.position.set(mx, my + sin * 0.02, mz + cos * 0.02);
  crt.target.position.set(mx, my + sin * 2 - 0.25, mz + cos * 2);
  shadowed(crt, 512, 0.04, 5.5, 4, 0.006);
  scene.add(crt, crt.target);
  return { crt, moon, sky, lamp };
}

/**
 * Makes everything in the room. `spare` is waited for between one piece of furniture and the next:
 * nobody should feel it happening. `sent` is whichever of its pictures have been sent for already.
 * `light` says that the machine is one to go easy on.
 */
export async function furnishRoom(
  renderer: WebGLRenderer,
  spare: () => Promise<void>,
  sent: Sent = {},
  light = false,
): Promise<Built> {
  // The pictures that have to be fetched are asked for first, if they have not been, and hung when
  // they arrive.
  const hang = (url: string) => paint.picture(url, sent[url]);
  const fetched = {
    photograph: hang(PICTURES.photograph),
    finals: hang(PICTURES.finals),
    interstellar: hang(PICTURES.interstellar),
    blanket: hang(PICTURES.blanket),
    bridge: hang(PICTURES.bridge),
  };
  await prepareSurfaces(renderer, spare);
  await spare();
  renderer.resetState();

  const scene = new Scene();
  const { floor, planar, glass } = shell(scene);
  await spare();
  const { lava } = desk(scene, fetched.photograph);
  const console = handheld(scene);
  const book = notebook(scene);
  await spare();
  const { screen, standin, bottom, power, note } = monitor(scene);
  const { drive, speakers } = computer(scene, bottom);
  await spare();
  const seat = chair(scene);
  const { clock, deck } = bookshelf(scene, fetched.bridge);
  await spare();
  bed(scene, fetched.blanket);
  await spare();
  const { ball, telescope, posters, board } = decor(scene, fetched.finals, fetched.interstellar);
  // The ball's sign is not fastened to it, since the ball turns: it is held in front of it,
  // wherever it is looked at from.
  const sign = beacon(scene, {}, 0.7);
  await spare();
  const rainlight = new Rainlight(MOON_SPAN);
  const { crt, moon, sky, lamp } = lights(scene, rainlight.texture, light);
  // Shadows are worked out once, and again only while the one thing that casts one and moves is
  // moving: the ball.
  scene.traverse((node: Object3D) => {
    node.matrixAutoUpdate = false;
    node.updateMatrix();
  });
  scene.updateMatrixWorld(true);
  // A picture that is slow to arrive is hung when it comes, but the room does not wait long for it.
  await Promise.race([
    Promise.all(Object.values(fetched)),
    new Promise((resolve) => setTimeout(resolve, 2500)),
  ]);
  renderer.resetState();
  return {
    scene,
    floor,
    planar,
    moon,
    sky,
    lamp,
    cookie: rainlight.texture,
    wall: ROOM.left,
    rain: { time: glass.time, light: rainlight },
    screen,
    standin,
    power,
    note,
    crt,
    drive,
    lava,
    clock,
    deck,
    speakers,
    notebook: book,
    console,
    ball,
    sign,
    telescope,
    chair: seat,
    posters,
    board,
  };
}
