/**
 * The visitors' book on the desk: a notebook of the plain kind, brown card
 * covers and a dark cloth tape down its spine, with a pencil and an eraser
 * beside it. It opens, its leaves turn, and what is written in it is drawn on
 * its pages (see `../book`).
 *
 * It is made in its own frame: the middle of its spine at the origin, on the
 * desk; its pages away to the right along x when it is shut; and the top of
 * them away along -z.
 *
 * Only its first few leaves are turned. Under them is the rest of the book,
 * which is for later: but for the uppermost page of it, which is come to
 * after the last leaf that turns, and is the last that is written on.
 *
 * How a leaf lies as it is turned is worked out in `../book/leaf.ts`, and the
 * shadow it throws as it goes over in `cast.ts`.
 */
import {
  Box2,
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  Vector2,
  Vector3,
  type Object3D,
  type PointLight,
  type SpotLight,
  type WebGLRenderer,
} from "three";
import { ACROSS, ALONG, bend } from "../book/leaf.ts";
import { paper, steady } from "../book/paper.ts";
import { cast } from "./cast.ts";
import { plain } from "./materials.ts";
import { beacon, box, place, type Beacon } from "./parts.ts";
import { NOTEBOOK } from "./plan.ts";
import * as paint from "./textures.ts";

/**
 * How far over a leaf is, from 0, lying on the right, to 1, lying on the left; which end of it
 * leads, from -1, its top, to 1, its bottom; and whether it is being carried over by the cover,
 * flat against it, and not turned.
 */
export interface Leafed {
  turn: number;
  lead: number;
  carried?: boolean;
}
/**
 * Where a pencil or an eraser is, in a hand: the point of the page its tip is over, as [across, up]
 * from the middle of the spine; how high above the desk the paper is there; how far above the paper
 * it is held, in metres; which way it leans, as how far its other end is carried across and down
 * the page for each metre it stands up; and how far it has come from where it is kept to be there,
 * from 0, which is not at all, to 1.
 */
export interface Held {
  at: [number, number];
  on: number;
  lift: number;
  lean: [number, number];
  taken: number;
}
/**
 * The book as it is at a moment: how far open its cover is, from 0 to 1; each of its leaves; its
 * pencil and its eraser, each in a hand or lying where it is kept; and which of the two, lying
 * there, are there to be taken up.
 */
export interface Posed {
  cover: number;
  leaves: Leafed[];
  pencil: Held | null;
  eraser: Held | null;
  offered: readonly ("pencil" | "eraser")[];
}

export interface Notebook {
  /**
   * Where it lies, and the box it fills there, shut, in its own terms: for telling whether a press
   * has landed on it.
   */
  body: Object3D;
  bounds: Box3;
  /** The sign that it can be pressed, which lies on its cover. */
  sign: Beacon;
  /**
   * The signs that its pencil can be taken up, and its eraser: over each. And whether each is there
   * to be.
   */
  offers: { pencil: Beacon; eraser: Beacon };
  offering: { pencil: boolean; eraser: boolean };
  /** Shows it as it is. */
  pose: (posed: Posed) => void;
  /**
   * Gives a page its picture: the paper, with what is written on it, drawn on a canvas. Or none,
   * and it is blank paper. Pages are counted from 0.
   */
  show: (page: number, picture: HTMLCanvasElement | null) => void;
  /**
   * A page's picture has been drawn on afresh, within so much of it, in the canvas's own pixels.
   */
  wrote: (page: number, x: number, y: number, wide: number, tall: number) => void;
  /**
   * Sends the graphics card whatever of the pages' pictures has been drawn on since it was last
   * sent them, and draws the shadow of whatever leaves are in the air: which takes the desk
   * `lamp`'s light from what it falls on, and leaves the `lava` lamp's.
   */
  flush: (renderer: WebGLRenderer, lamp: SpotLight, lava: PointLight) => void;
  /**
   * Writes on its cover, and inside it, what is written there, in `hand`: when there is that hand
   * to write it in.
   */
  title: (hand: string) => void;
}

const {
  wide: W,
  long: L,
  leaves: LEAVES,
  leaf: LEAF,
  board: BOARD,
  rest: REST,
  thick: THICK,
  shut,
  opened,
  onRight,
  onLeft,
} = NOTEBOOK;
const clamp = (t: number) => Math.min(1, Math.max(0, t));
/**
 * How much its paper and the insides of its covers give back, open under the camera, beyond what
 * the room's lamps give them: as a share of all they could. A page read in the half dark is seen
 * better than the half dark lets a camera see it, by whoever is reading it; and this is that.
 */
const FILL = 0.1;

/**
 * Works out which way each point of a sheet faces, from where its neighbours are: up, when it lies
 * on the right.
 */
function facing(position: Float32Array, normal: Float32Array, back: Float32Array) {
  const row = ACROSS + 1;
  const at = (i: number, j: number) => (j * row + i) * 3;
  for (let j = 0; j <= ALONG; j++) {
    for (let i = 0; i <= ACROSS; i++) {
      const a = at(Math.max(0, i - 1), j);
      const b = at(Math.min(ACROSS, i + 1), j);
      const c = at(i, Math.max(0, j - 1));
      const d = at(i, Math.min(ALONG, j + 1));
      const sx = position[b]! - position[a]!;
      const sy = position[b + 1]! - position[a + 1]!;
      const sz = position[b + 2]! - position[a + 2]!;
      const tx = position[d]! - position[c]!;
      const ty = position[d + 1]! - position[c + 1]!;
      const tz = position[d + 2]! - position[c + 2]!;
      const nx = ty * sz - tz * sy;
      const ny = tz * sx - tx * sz;
      const nz = tx * sy - ty * sx;
      const long = Math.hypot(nx, ny, nz) || 1;
      const k = at(i, j);
      normal[k] = nx / long;
      normal[k + 1] = ny / long;
      normal[k + 2] = nz / long;
      back[k] = -nx / long;
      back[k + 1] = -ny / long;
      back[k + 2] = -nz / long;
    }
  }
}

/**
 * A sheet that can be bent: its two faces, each a shape of its own with its own picture, sharing
 * where they are.
 */
function sheet(parent: Object3D, front: MeshStandardMaterial, back: MeshStandardMaterial) {
  const count = (ACROSS + 1) * (ALONG + 1);
  const position = new BufferAttribute(new Float32Array(count * 3), 3);
  const up = new BufferAttribute(new Float32Array(count * 3), 3);
  const down = new BufferAttribute(new Float32Array(count * 3), 3);
  const across = new Float32Array(count * 2);
  const mirrored = new Float32Array(count * 2);
  const upper: number[] = [];
  const lower: number[] = [];
  for (let j = 0; j <= ALONG; j++) {
    for (let i = 0; i <= ACROSS; i++) {
      const k = (j * (ACROSS + 1) + i) * 2;
      // The front has the spine on its left, and the back has it on its right. Pictures are kept
      // top row first.
      across[k] = i / ACROSS;
      mirrored[k] = 1 - i / ACROSS;
      across[k + 1] = mirrored[k + 1] = j / ALONG;
      if (i === ACROSS || j === ALONG) {
        continue;
      }
      const a = j * (ACROSS + 1) + i;
      const b = a + 1;
      const c = a + ACROSS + 1;
      const d = c + 1;
      upper.push(a, c, b, b, c, d);
      lower.push(a, b, c, b, d, c);
    }
  }
  const faces = [
    [front, up, across, upper],
    [back, down, mirrored, lower],
  ] as const;
  const meshes = faces.map(([material, normal, uv, index]) => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", position);
    geometry.setAttribute("normal", normal);
    geometry.setAttribute("uv", new BufferAttribute(uv, 2));
    geometry.setIndex(index);
    const mesh = place(parent, new Mesh(geometry, material), { shadow: false });
    // It is never where it was made, so it is never left out for being out of sight; and nothing is
    // hidden behind it.
    mesh.frustumCulled = false;
    mesh.raycast = () => {
      // Nor is it found by pointing: the book says for itself what is pointed at.
    };
    return mesh;
  });
  return {
    meshes,
    shape: meshes[0]!.geometry,
    lay(turn: number, lead: number, stiff: boolean, right: number, left: number) {
      bend(position.array as Float32Array, turn, lead, stiff, right, left);
      facing(position.array as Float32Array, up.array as Float32Array, down.array as Float32Array);
      position.needsUpdate = up.needsUpdate = down.needsUpdate = true;
    },
  };
}

/**
 * How many pixels of a picture there are to a metre of the paper it is of, for the paper as it
 * comes: blank.
 */
const BLANK = 4000;

/**
 * A picture that is kept top row first, as the pictures of pages are, so that a part of one can be
 * sent for by where it is.
 */
function pictured(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  return texture;
}

const canvasOf = (wide: number, tall: number) =>
  Object.assign(document.createElement("canvas"), { width: wide, height: tall });
/** Brown card of the unbleached kind: flecked, and with the grain of its making running down it. */
function card(
  colour: string,
  seed: number,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = canvasOf(592, 840);
  const ctx = canvas.getContext("2d")!;
  const random = steady(seed);
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < 5200; i++) {
    const light = random() < 0.5;
    ctx.fillStyle = light
      ? `rgba(236, 214, 176, ${0.05 + random() * 0.1})`
      : `rgba(72, 48, 24, ${0.04 + random() * 0.1})`;
    ctx.fillRect(
      random() * canvas.width,
      random() * canvas.height,
      1 + random() * 1.5,
      1 + random() * (light ? 5 : 2.5),
    );
  }
  return { canvas, ctx };
}
/**
 * The edges of a great many leaves, one on another: no two quite the same white. It is laid end to
 * end, so many leaves to the piece.
 */
function edged(): CanvasTexture {
  const canvas = canvasOf(8, 128);
  const ctx = canvas.getContext("2d")!;
  const random = steady(83);
  for (let y = 0; y < canvas.height; y++) {
    const tone = 0.86 + 0.14 * random() - (y % 3 === 0 ? 0.07 : 0);
    ctx.fillStyle = `rgb(${Math.round(236 * tone)}, ${Math.round(231 * tone)}, ${Math.round(217 * tone)})`;
    ctx.fillRect(0, y, canvas.width, 1);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  // A box's faces are measured in metres: this is so many of them to one piece of it, which is six
  // millimetres of leaves.
  texture.repeat.set(1 / 0.01, 1 / 0.006);
  return texture;
}

export function notebook(scene: Object3D): Notebook {
  const group = new Group();
  group.position.set(...NOTEBOOK.at);
  group.rotation.y = NOTEBOOK.turn;
  scene.add(group);

  // What it is made of. Its pages all show the same blank paper until one of them is written on.
  const blank = pictured(paper(BLANK));
  const lit: MeshStandardMaterial[] = [];
  /**
   * Something that gives back a little more than it is lit with, when the book is open: its paper,
   * and the inside of its cover.
   */
  const lifted = (picture: Texture, roughness: number) => {
    const material = new MeshStandardMaterial({
      map: picture,
      roughness,
      metalness: 0,
      emissive: new Color(0x000000),
      emissiveMap: picture,
    });
    lit.push(material);
    return material;
  };
  // Its pages: the two faces of each of its leaves that turn, and after them the uppermost of those
  // that do not.
  const pages = Array.from({ length: LEAVES * 2 + 1 }, () => lifted(blank, 0.93));
  const outside = card("#b48a5c", 11);
  const inside = card("#bd9566", 29);
  const faces = { outside: pictured(outside.canvas), inside: pictured(inside.canvas) };
  // The tape that binds it comes a centimetre onto the cover, down the side the spine is on.
  {
    const band = 0.0095 * 4000;
    const random = steady(5);
    const { ctx, canvas } = outside;
    ctx.fillStyle = "#26282c";
    ctx.fillRect(0, 0, band, canvas.height);
    for (let y = 0; y < canvas.height; y += 2) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.02 + random() * 0.05})`;
      ctx.fillRect(0, y, band, 1);
    }
  }
  const cover = {
    outside: new MeshStandardMaterial({ map: faces.outside, roughness: 0.88, metalness: 0 }),
    inside: lifted(faces.inside, 0.9),
  };
  const kraft = plain(0xb48a5c, 0.9);
  const tape = plain(0x26282c, 0.92);
  // The edges of its leaves stand over a white desk with a lamp on it, and are lit by that from
  // below: which nothing in the room works out, so they are given a little light of their own.
  const leafy = edged();
  const edges = new MeshStandardMaterial({
    map: leafy,
    roughness: 0.95,
    metalness: 0,
    emissive: new Color(0xffe2c0),
    emissiveMap: leafy,
    emissiveIntensity: 0.16,
  });

  // The board it lies on, and the tape round its spine, which is all of its spine that there is.
  box(group, [W, BOARD, L], kraft, { x: W / 2, y: BOARD / 2, radius: 0.0004 });
  const spine = box(group, [0.0026, THICK, L], tape, {
    x: -0.0005,
    y: THICK / 2,
    radius: 0.0009,
    shadow: false,
  });
  // Its leaves, seen by their edges: all of them, while it is shut; and those that are never
  // turned, which the ones that are lie on, once it is open. The uppermost of those is a page like
  // the rest, and the last of them.
  const paged = (tall: number) =>
    box(group, [W - 0.0008, tall, L - 0.0012], edges, {
      x: W / 2 - 0.0002,
      y: BOARD + tall / 2,
      radius: 0.0002,
      grain: "z",
    });
  const block = paged(REST + LEAVES * LEAF);
  const stack = paged(REST);
  const aside = W / 2 - 0.0002;
  const topmost = new PlaneGeometry(W - 0.0008, L - 0.0012);
  const across = topmost.getAttribute("uv");
  const where = topmost.getAttribute("position");
  // Its picture is kept top row first, as the pictures of all the pages are: and is of a whole
  // page, of which this is all but the very edges, so that what is written on it is drawn where the
  // pencil was.
  for (let i = 0; i < across.count; i++) {
    across.setXY(i, (where.getX(i) + aside) / W, 0.5 - where.getY(i) / L);
  }
  const lastly = place(group, new Mesh(topmost, pages[LEAVES * 2]), {
    x: aside,
    y: BOARD + REST + 0.00003,
    rx: -Math.PI / 2,
    shadow: false,
  });
  // The board that covers it, shut: which has some thickness to it, as the sheet that is opened has
  // not. It throws no shadow of its own. The room's shadows are worked out once, with the book
  // shut, and whatever threw one then goes on throwing it: the last of the book's paper lies lower
  // than that board did, and would be in the shadow of it, in stripes, with the book open at its
  // end and the board gone over to the other side.
  const lid = box(group, [W, BOARD, L], kraft, {
    x: W / 2,
    y: THICK - BOARD / 2 - 0.0002,
    radius: 0.0004,
    shadow: false,
  });

  // Its cover, and its leaves: the first of them uppermost on the right, and undermost on the left.
  const front = sheet(group, cover.outside, cover.inside);
  const leaves = Array.from({ length: LEAVES }, (_, i) =>
    sheet(group, pages[i * 2]!, pages[i * 2 + 1]!),
  );
  const shadow = cast(group, [front.shape, ...leaves.map((leaf) => leaf.shape)]);

  // The pencil: six-sided, of bare cedar, sharpened to a long point. It is made standing on its
  // point.
  const pencil = new Group();
  group.add(pencil);
  // Its lead is the blue that whoever holds it is shown their own writing in (see
  // `../book/ink.ts`): the very same. It is a coloured pencil, and has the thick core of one: there
  // is a good deal of it to be seen at the point, and it shows at the other end.
  const [red, green, blue] = NOTEBOOK.pencil.lead;
  const cedar = plain(0xcfa772, 0.6);
  const bare = plain(0xe3c79a, 0.8);
  const graphite = plain((red << 16) | (green << 8) | blue, 0.45);
  const long = NOTEBOOK.pencil.long;
  const girth = 0.0037;
  const cut = 0.019;
  const point = 0.0068;
  const core = 0.0015;
  const barrel = new CylinderGeometry(girth, girth, long - cut, 6).toNonIndexed();
  barrel.computeVertexNormals();
  place(pencil, new Mesh(barrel, cedar), { y: cut + (long - cut) / 2, shadow: false });
  place(pencil, new Mesh(new CylinderGeometry(girth * 0.985, core, cut - point, 24), bare), {
    y: point + (cut - point) / 2,
    shadow: false,
  });
  place(pencil, new Mesh(new CylinderGeometry(core, 0.0002, point, 16), graphite), {
    y: point / 2,
    shadow: false,
  });
  place(pencil, new Mesh(new CylinderGeometry(core, core, 0.0003, 12), graphite), {
    y: long + 0.0001,
    shadow: false,
  });

  // The eraser: a white block in a paper sleeve. It is made lying down, its middle at the origin.
  const eraser = new Group();
  group.add(eraser);
  const [reach, thick, broad] = NOTEBOOK.eraser.size;
  box(eraser, [broad, thick, reach], plain(0xf1efe9, 0.82), { radius: 0.0016, shadow: false });
  box(eraser, [broad + 0.0005, thick + 0.0005, reach * 0.56], plain(0x3b4250, 0.86), {
    z: reach * 0.1,
    radius: 0.0012,
    shadow: false,
  });

  // Neither casts a shadow that would have to be worked out again every time it moved: each has a
  // smudge of one under it instead, which goes where it goes, and is fainter the further above the
  // paper it is held.
  const smudge = paint.softShadow();
  const shade = (wide: number, far: number) => {
    const under = place(
      group,
      new Mesh(
        new PlaneGeometry(wide, far),
        new MeshBasicMaterial({
          map: smudge,
          color: 0x000000,
          transparent: true,
          opacity: 0.4,
          depthWrite: false,
        }),
      ),
      { rx: -Math.PI / 2, shadow: false },
    );
    under.raycast = () => {
      // A shadow is nothing that can be pointed at.
    };
    return under;
  };
  const shades = { pencil: shade(0.016, long * 1.04), eraser: shade(broad * 1.7, reach * 1.35) };
  // And the cover has one under it when it lies open, which is too thin for the lamp's shadow of it
  // to be made out: it lies a little to the side the lamp is not on.
  const beneath = shade(W * 1.2, L * 1.15);
  beneath.position.set(-W / 2 + 0.002, 0.0002, 0.002);
  beneath.updateMatrix();

  // Where each lies when nobody has it, and how it is turned there: the pencil on one of its six
  // sides, its point towards the top of the page; the eraser flat.
  const upright = new Vector3(0, 1, 0);
  const level = new Vector3(1, 0, 0);
  const along = new Vector3(0, 0, 1);
  const towards = new Vector3();
  const kept = {
    pencil: {
      at: new Vector3(
        NOTEBOOK.pencil.at[0] - Math.sin(NOTEBOOK.pencil.turn) * (long / 2),
        girth * 0.87,
        -NOTEBOOK.pencil.at[1] - Math.cos(NOTEBOOK.pencil.turn) * (long / 2),
      ),
      turned: new Quaternion()
        .setFromAxisAngle(upright, NOTEBOOK.pencil.turn)
        .multiply(new Quaternion().setFromAxisAngle(level, Math.PI / 2))
        .multiply(new Quaternion().setFromAxisAngle(upright, Math.PI / 6)),
    },
    eraser: {
      at: new Vector3(NOTEBOOK.eraser.at[0], thick / 2, -NOTEBOOK.eraser.at[1]),
      turned: new Quaternion().setFromAxisAngle(upright, NOTEBOOK.eraser.turn),
    },
  };
  const held = { at: new Vector3(), turned: new Quaternion() };
  /**
   * Puts a pencil or an eraser where it is: lying where it is kept, in a hand, or on its way
   * between the two. `standing` says where it is and how it is turned in a hand. Its smudge of a
   * shadow goes with it.
   */
  const hold = (
    tool: Group,
    under: Mesh<PlaneGeometry, MeshBasicMaterial>,
    hand: Held | null,
    lying: { at: Vector3; turned: Quaternion },
    lies: { at: readonly [number, number]; turn: number },
    standing: (hand: Held) => void,
  ) => {
    const taken = hand ? clamp(hand.taken) : 0;
    const ease = taken * taken * (3 - 2 * taken);
    if (hand && taken > 0) {
      standing(hand);
      // It is lifted clear of the desk on its way, and comes down on the page.
      tool.position.lerpVectors(lying.at, held.at, ease);
      tool.position.y += 0.04 * Math.sin(Math.PI * ease);
      tool.quaternion.slerpQuaternions(lying.turned, held.turned, ease);
    } else {
      tool.position.copy(lying.at);
      tool.quaternion.copy(lying.turned);
    }
    tool.updateMatrix();
    // The smudge lies along it where it lies; and under its point in a hand, drawn out the way it
    // leans, and fainter the further above the paper it is held.
    if (hand && ease > 0.5) {
      const far = Math.hypot(hand.lean[0], hand.lean[1]);
      under.position.set(
        hand.at[0] + hand.lean[0] * 0.01,
        hand.on + 0.0005,
        -hand.at[1] + hand.lean[1] * 0.01,
      );
      under.rotation.set(-Math.PI / 2, 0, -Math.atan2(hand.lean[0], hand.lean[1]));
      under.scale.set(1.1, 0.16 + far * 0.1, 1);
      under.material.opacity = 0.36 * (ease * 2 - 1) * Math.exp(-hand.lift / 0.006);
    } else {
      under.position.set(lies.at[0], 0.0004, -lies.at[1]);
      under.rotation.set(-Math.PI / 2, 0, lies.turn);
      under.scale.set(1, 1, 1);
      under.material.opacity = 0.42 * (1 - ease * 2);
    }
    under.updateMatrix();
  };

  const queued: { page: number; region: Box2 }[] = [];
  const sources = new Map<number, Texture>();
  let written: string | null = null;
  // They are seen from close to, and are small for that: a sign made to be seen from across the
  // room would cover what it is a sign on.
  const offers = {
    pencil: beacon(
      group,
      {
        x: NOTEBOOK.pencil.at[0],
        y: girth * 2 + 0.002,
        z: -NOTEBOOK.pencil.at[1],
        rx: -Math.PI / 2,
      },
      0.1,
      0.3,
    ),
    eraser: beacon(
      group,
      { x: NOTEBOOK.eraser.at[0], y: thick + 0.002, z: -NOTEBOOK.eraser.at[1], rx: -Math.PI / 2 },
      0.6,
      0.3,
    ),
  };

  const book: Notebook = {
    body: group,
    bounds: new Box3(
      new Vector3(-0.004, 0, -L / 2 - 0.004),
      new Vector3(W + 0.004, THICK + 0.003, L / 2 + 0.004),
    ),
    // Its sign lies on its cover, as the speakers' are on their cones: it is seen from above
    // wherever it is seen from.
    sign: beacon(group, { x: W / 2, y: shut + 0.0012, rx: -Math.PI / 2 }, 0.4),
    offers,
    offering: { pencil: false, eraser: false },

    pose({ cover: open, leaves: turned, pencil: writing, eraser: rubbing, offered }) {
      // Shut, there is a block of paper between two boards and nothing more. Open at all, each leaf
      // is itself.
      const apart = open > 0;
      const ease = open * open * (3 - 2 * open);
      block.visible = lid.visible = !apart;
      stack.visible = lastly.visible = apart;
      for (const material of lit) {
        material.emissive.setScalar(FILL * ease);
      }
      // The tape round its spine lies down under it as it is opened flat.
      spine.scale.y = 1 - 0.8 * ease;
      spine.position.y = (THICK / 2) * spine.scale.y;
      spine.updateMatrix();
      beneath.visible = apart;
      beneath.material.opacity = 0.34 * ease;

      // What is in the air, and throws a shadow: and what the shadow falls on, which is the leaf
      // that is uppermost on the right, whether or not it lies quite flat, and whatever is under
      // that.
      const aloft = [apart && open < 1];
      let ground = -1;
      let under = -1;
      for (const [i, leaf] of leaves.entries()) {
        for (const mesh of leaf.meshes) {
          mesh.visible = apart;
        }
        const { turn, lead, carried = false } = turned[i] ?? { turn: 0, lead: 0 };
        // A leaf that only rests a little off the page throws no shadow that the book itself does
        // not throw already.
        aloft.push(apart && turn > 0.012 && turn < 0.988);
        if (!apart) {
          continue;
        }
        if (turn < 0.08 && ground < 0) {
          ground = i;
        } else if (turn < 0.08 && under < 0) {
          under = i;
        }
        leaf.lay(turn, lead, carried, onRight(i), onLeft(i));
      }
      front.lay(open, 0, true, shut, opened);
      // The cover is the first of the sheets that throw shadows, and the leaves come after it.
      shadow.set({
        aloft,
        ground: ground + (ground < 0 ? 0 : 1),
        under: under + (under < 0 ? 0 : 1),
        floor: BOARD + REST,
        level: ground < 0 ? BOARD + REST : onRight(ground),
        fill: FILL * ease,
      });

      // The pencil stands on its point, leaning. The eraser stands on one end, leaning: the corner
      // of that end is what rubs.
      hold(pencil, shades.pencil, writing, kept.pencil, NOTEBOOK.pencil, (hand) => {
        held.turned.setFromUnitVectors(
          upright,
          towards.set(hand.lean[0], 1, hand.lean[1]).normalize(),
        );
        held.at.set(hand.at[0], hand.on + hand.lift, -hand.at[1]);
      });
      hold(eraser, shades.eraser, rubbing, kept.eraser, NOTEBOOK.eraser, (hand) => {
        towards.set(hand.lean[0], 1, hand.lean[1]).normalize();
        held.turned.setFromUnitVectors(along, towards);
        held.at.set(
          hand.at[0] + towards.x * (reach / 2),
          hand.on + hand.lift + towards.y * (reach / 2),
          -hand.at[1] + towards.z * (reach / 2),
        );
      });

      // Whichever of them is there to be taken up has a sign over it that says so.
      book.offering.pencil = offered.includes("pencil");
      book.offering.eraser = offered.includes("eraser");
    },

    show(page, picture) {
      const material = pages[page];
      if (!material) {
        return;
      }
      if (material.map !== blank) {
        material.map?.dispose();
      }
      sources.delete(page);
      material.map = material.emissiveMap = picture ? pictured(picture) : blank;
      if (picture) {
        sources.set(page, Object.assign(new Texture(picture), { flipY: false }));
      }
    },

    wrote(page, x, y, wide, tall) {
      const picture = sources.get(page)?.image as HTMLCanvasElement | undefined;
      if (!picture) {
        return;
      }
      const region = new Box2(
        new Vector2(Math.max(0, Math.floor(x)), Math.max(0, Math.floor(y))),
        new Vector2(
          Math.min(picture.width, Math.ceil(x + wide)),
          Math.min(picture.height, Math.ceil(y + tall)),
        ),
      );
      if (region.max.x <= region.min.x || region.max.y <= region.min.y) {
        return;
      }
      // What is waiting to be sent for the same page is sent as one piece: a line being drawn is
      // all in one place.
      const waiting = queued.find((other) => other.page === page);
      if (waiting) {
        waiting.region.union(region);
      } else {
        queued.push({ page, region });
      }
    },

    flush(renderer, lamp, lava) {
      for (const { page, region } of queued.splice(0)) {
        const source = sources.get(page);
        const picture = pages[page]?.map;
        if (!source || !picture || picture === blank) {
          continue;
        }
        renderer.copyTextureToTexture(source, picture, region, region.min);
      }
      shadow.flush(renderer, lamp, lava);
    },

    title(hand) {
      if (written === hand) {
        return;
      }
      written = hand;
      const pencilled = "46, 38, 30";
      // On the cover, in pencil, what the book is for.
      const { ctx } = outside;
      const { width, height } = outside.canvas;
      ctx.save();
      ctx.fillStyle = `rgba(${pencilled}, 0.82)`;
      ctx.textAlign = "center";
      ctx.font = `600 ${Math.round(height * 0.082)}px ${hand}`;
      ctx.translate(width * 0.54, height * 0.4);
      ctx.rotate(-0.035);
      ctx.fillText("Visitor Book", 0, 0);
      ctx.font = `600 ${Math.round(height * 0.042)}px ${hand}`;
      ctx.fillStyle = `rgba(${pencilled}, 0.6)`;
      ctx.fillText("open me", 0, height * 0.075);
      ctx.restore();
      faces.outside.needsUpdate = true;
      // And inside it, a word to whoever opens it. The inside of the cover is seen with the spine
      // on its right.
      const inner = inside.ctx;
      inner.save();
      inner.fillStyle = `rgba(${pencilled}, 0.8)`;
      inner.textAlign = "left";
      inner.font = `600 ${Math.round(height * 0.066)}px ${hand}`;
      inner.translate(width * 0.13, height * 0.3);
      inner.rotate(-0.025);
      ["Hi there.", "This is my Visitor Book.", "Feel free to leave a note!"].forEach((line, i) =>
        inner.fillText(line, 0, i * height * 0.092),
      );
      // And under that, smaller, what whoever leaves one should know first.
      inner.font = `600 ${Math.round(height * 0.033)}px ${hand}`;
      inner.fillStyle = `rgba(${pencilled}, 0.6)`;
      ["For security reasons, your IP will be", "associated with your message."].forEach(
        (line, i) => inner.fillText(line, 0, height * (0.3 + i * 0.044)),
      );
      inner.restore();
      faces.inside.needsUpdate = true;
    },
  };
  book.pose({ cover: 0, leaves: [], pencil: null, eraser: null, offered: [] });
  return book;
}
