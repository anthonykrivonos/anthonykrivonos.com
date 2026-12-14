/**
 * The room, drawn with three.js into the same canvas and WebGL context as the
 * picture. It renders first; the picture pass then draws the glass over it.
 *
 * This module is large, so it is loaded on its own, after the page is idle.
 */
import { track } from "@vercel/analytics";
import { usedSceneControl } from "../analytics.ts";
import {
  Color,
  Matrix4,
  PCFShadowMap,
  Ray,
  Raycaster,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Intersection,
  type Material,
  type Mesh,
  type Object3D,
} from "three";
import type { Pose } from "../camera.ts";
import type { Button } from "../handheld/host.ts";
import { MONITOR } from "../monitor.ts";
import type { Sent } from "../pictures.ts";
import { Pipeline, sampling, type Detail } from "./pipeline.ts";
import { furnishRoom } from "./room.ts";
import { Sound, rouse } from "./sound.ts";
import { BASKETBALL, Bounce } from "./bounce.ts";
import { jotted, type Counted } from "./jotted.ts";
import type { Heard } from "../book/host.ts";
import type { Posed } from "./notebook.ts";
import { Keeping } from "./keeping.ts";
import { POSTERS, ROOM, TELESCOPE } from "./plan.ts";
import { Surroundings } from "./surroundings.ts";

export interface Room {
  /**
   * Draws the room as the camera `pose` sees it. `time` is in seconds. `paced` says that frames are
   * being drawn less often than they could be, because nothing in the room needs more: how long
   * they take then says nothing of how well the machine is keeping up.
   */
  render: (pose: Pose, time: number, paced?: boolean) => void;
  resize: (width: number, height: number, dpr: number) => void;
  /**
   * Sets the colour the monitor throws into the room, which is the page's background; and how much
   * of it, from 0 to 1: all of it while its display is on, none while it is off, and something
   * between on the way.
   */
  light: (colour: [number, number, number], thrown?: number) => void;
  /**
   * Gives back the memory the room is drawn into, until it is next resized. The room falls silent.
   */
  rest: () => void;
  /**
   * Says how long the browser leaves between frames when it has nothing to draw, in milliseconds. A
   * machine is judged to be keeping up, or not, against that: some browsers draw half as often as
   * others, to save a battery.
   */
  cadence: (interval: number) => void;
  /**
   * Says how near the room the visitor is: 0 on the page, 1 once the screen fills the view, or
   * further back than that. The room is heard accordingly: its rain, and its music if the speakers
   * are on.
   */
  attend: (near: number) => void;
  /**
   * True while something in the room moves that does not move of itself: its music is playing, or
   * dying away.
   */
  readonly lively: boolean;
  /**
   * What there is at a point of the view that can be pressed, if anything. The point is given as
   * shares of the view's width and height, from its top left corner.
   */
  pressable: (x: number, y: number) => Pressed;
  /**
   * Presses whatever is at a point of the view, and says what it was, if it was anything. A speaker
   * switches the music on, or off again; the player on the shelf plays its tape, or stops it; and
   * the ball is bounced. The telescope and the posters do nothing of themselves: whoever asked is
   * told what was pressed, and has the camera go and look through the one, or stand in front of the
   * other.
   */
  press: (x: number, y: number) => Pressed;
  /**
   * Says whether the telescope is being looked through, or gone to: while it is, it is not offered.
   */
  look: (through: boolean) => void;
  /**
   * Says which poster the camera is in front of, or on its way to, if it is any: while it is, none
   * of them is offered.
   */
  regard: (poster: number | null) => void;
  /**
   * Says whether the monitor's display is switched on: the light by its button shows it. If it is
   * `heard`, this is the button being pressed, and it sounds like it.
   */
  display: (on: boolean, heard?: boolean) => void;
  /** The telescope's shutter has begun to open, or to close, and is heard to. */
  shutter: (opening: boolean) => void;
  /**
   * Says whether the handheld on the desk is in hand: the camera is over it, or on its way there.
   * While it is, it has no sign on it, and what there is to press is its buttons and its screen,
   * and nothing else in the room.
   */
  hold: (held: boolean) => void;
  /**
   * Gives the handheld's screen its picture, which is drawn on a canvas, or takes it away: and is
   * told again, with the same canvas, whenever that has been drawn on afresh.
   */
  play: (picture: HTMLCanvasElement | null) => void;
  /** Switches the handheld's screen on, or off: it comes up, and goes out, in a moment. */
  glow: (on: boolean) => void;
  /**
   * Shows one of the handheld's buttons going down: to stay down until this is said again with
   * `held` false, or without it, for a moment.
   */
  thumb: (button: Button, held?: boolean) => void;
  /**
   * Says whether the visitors' book is being read: the camera is over it, or on its way there.
   * While it is, it has no sign on it, and nothing in the room is there to be pressed.
   */
  read: (reading: boolean) => void;
  /** Shows the visitors' book as it is: how far open, its leaves, and its pencil and its eraser. */
  book: (posed: Posed) => void;
  /**
   * Gives a page of the visitors' book its picture, which is drawn on a canvas, or takes it away.
   */
  page: (page: number, picture: HTMLCanvasElement | null) => void;
  /**
   * A page's picture has been drawn on afresh, within so much of it, in the picture's own pixels.
   */
  wrote: (page: number, x: number, y: number, wide: number, tall: number) => void;
  /**
   * Something of the visitors' book is to be heard: a leaf going over; or its pencil going over the
   * paper, or its eraser, so fast, in metres a second; or either of those stopping.
   */
  heard: (what: Heard, fast?: number) => void;
}

/**
 * What was pressed: one of the things in the room that can be, or a poster, by its number in the
 * list of them.
 */
declare const ROOM_NOTE: { font?: string | null; tally?: string | null } | null | undefined;
/**
 * Where the hand the sticky note is written in is kept, and where the numbers written on it are
 * asked for: each null if the site has none.
 */
const NOTE = typeof ROOM_NOTE === "object" && ROOM_NOTE ? ROOM_NOTE : {};
/** The hand it is written in, and the nearest things to it on a machine that cannot have that. */
const HAND = `"Room Note", "Bradley Hand", "Segoe Print", "Comic Sans MS", cursive`;

export type Pressed =
  | "speakers"
  | "tape"
  | "ball"
  | "telescope"
  | "power"
  | "handheld"
  | "screen"
  | "notebook"
  | { poster: number }
  | { button: Button }
  | null;

/**
 * The most pixels the room is drawn at. The picture on the monitor is always drawn at full
 * resolution.
 */
const MAX_PIXELS = 2.6e6;
/** The least time between two gatherings of the light that bounces about the room, in seconds. */
const GATHERED = 0.18;
/**
 * Where a machine that is to be gone easy on starts, among the steps below: it is never asked for
 * more than that.
 */
const EASY = 3;
/**
 * What a machine that cannot keep up gives up, a step at a time: first sharpness, then the costlier
 * kinds of light (see `keeping.ts`).
 */
const STEPS: Detail[] = [
  { scale: 1, mirror: true, atmosphere: true },
  { scale: 0.8, mirror: true, atmosphere: true },
  { scale: 0.8, mirror: true, atmosphere: false },
  { scale: 0.64, mirror: true, atmosphere: false },
  { scale: 0.64, mirror: false, atmosphere: false },
  { scale: 0.5, mirror: false, atmosphere: false },
];
/**
 * How much more light a poster is seen by, when the camera stands in front of it, than the room is
 * seen by, as a share of that; and how much of the light in the air between is then left out.
 */
const LIFT = 0.2;
const CLEAR = 0.85;
/**
 * Where the room's light is gathered from, to be given back as the light that has bounced about in
 * it.
 */
const PROBE = new Vector3(0.3, 1.2, 1.15);
const SCREEN = new Vector3(...MONITOR.centre);
/** Which way is up in the camera's picture, unless it is told otherwise. */
const UPRIGHT: [number, number, number] = [0, 1, 0];

/** Whether a thing in the scene is one that is drawn, as a group or a light is not. */
const isMesh = (node: Object3D): node is Mesh => "isMesh" in node;

/**
 * Builds the room, to be drawn into `canvas` through `context`. That takes a while and is done a
 * piece at a time: `spare` is waited for between one piece and the next, and should come back when
 * the page has a moment to spare. `sent` is whichever of the room's pictures have been sent for
 * already. `light` says that the machine is one to go easy on, with little memory or few cores: it
 * is given the same room, drawn less finely from the start.
 */
export async function createRoom(
  canvas: HTMLCanvasElement,
  context: WebGL2RenderingContext,
  spare: () => Promise<void>,
  sent: Sent = {},
  light = false,
): Promise<Room> {
  // A browser can take a while to get ready to make a sound, so it is told to before anything else
  // is done.
  rouse();
  // How finely the room can be drawn is asked of the graphics card before anything is made to draw
  // it into.
  sampling(context, light);
  const renderer = new WebGLRenderer({ canvas, context });
  try {
    return await build(renderer, canvas, spare, sent, light);
  } catch (error) {
    // A room that could not be finished gives back all it had been given. What is shown in its
    // place needs none of it.
    renderer.resetState();
    for (const program of [...(renderer.info.programs ?? [])]) {
      program.destroy();
    }
    renderer.dispose();
    throw error;
  }
}

async function build(
  renderer: WebGLRenderer,
  canvas: HTMLCanvasElement,
  spare: () => Promise<void>,
  sent: Sent,
  light: boolean,
): Promise<Room> {
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x030409, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  // Nothing that casts a shadow ever moves, so the shadows are worked out once.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  // A shader this machine will not compile leaves a hole in the room: a black floor, say. Better no
  // room at all, which leaves the page a page, so each failure is noted and the room given up once
  // it has been tried.
  const refused: string[] = [];
  renderer.debug.onShaderError = (gl, _program, vertex, fragment) => {
    refused.push(
      (gl.getShaderInfoLog(fragment) || gl.getShaderInfoLog(vertex) || "no reason given")
        .trim()
        .split("\n")[0]!,
    );
  };

  const built = await furnishRoom(renderer, spare, sent, light);
  const pipeline = new Pipeline(renderer, built);
  const camera = pipeline.camera;

  const surroundings = new Surroundings(renderer, PROBE);
  built.scene.environment = surroundings.light;
  const gather = () => {
    // The floor's reflection is of the room as the visitor sees it, not as it is seen from here.
    built.planar.amount.value = 0;
    built.scene.environment = surroundings.gather(built.scene);
  };

  // Shaders are compiled off the main thread where the browser can.
  camera.position.set(0.1, 1.3, 3.3);
  camera.lookAt(0.1, 1.2, 0);
  camera.updateMatrixWorld();
  renderer.resetState();
  await pipeline.compile([built.rain.light.program]);
  renderer.resetState();
  // The room is then drawn once, small, so that the first frame of a zoom-out has nothing left to
  // wait for. A graphics card finishes preparing a shader only when something is first drawn with
  // it, and holds the page while it does. So the room is drawn a material at a time, with a rest
  // whenever that has taken a while.
  pipeline.resize(64, 40, 64, STEPS[0]!);
  const made = new Map<Material, Mesh[]>();
  built.scene.traverse((node) => {
    if (!isMesh(node)) {
      return;
    }
    const material = node.material as Material;
    made.set(material, [...(made.get(material) ?? []), node]);
    node.layers.set(1);
  });
  let since = performance.now();
  for (const meshes of made.values()) {
    for (const mesh of meshes) {
      mesh.layers.set(0);
    }
    // Its shadow is drawn with a shader of its own, which wants the same treatment.
    renderer.shadowMap.needsUpdate = true;
    pipeline.rehearse();
    for (const mesh of meshes) {
      mesh.layers.set(1);
    }
    if (performance.now() - since < 8) {
      continue;
    }
    renderer.resetState();
    await spare();
    renderer.resetState();
    since = performance.now();
  }
  for (const meshes of made.values()) {
    for (const mesh of meshes) {
      mesh.layers.set(0);
    }
  }
  // Likewise everything that is done to the picture afterwards, a pass at a time.
  for (const pass of [() => built.rain.light.render(renderer, 0), ...pipeline.rehearsals]) {
    renderer.resetState();
    pass();
    renderer.resetState();
    await spare();
  }
  // And then the whole of it. This only touches the canvas while that is off the page.
  renderer.resetState();
  renderer.shadowMap.needsUpdate = true;
  built.rain.light.render(renderer, 0);
  pipeline.render(0, !canvas.isConnected);
  renderer.resetState();
  await spare();
  renderer.resetState();
  // Twice, so that the light gathered the second time includes light that has already bounced once.
  gather();
  gather();
  pipeline.rest();
  renderer.setRenderTarget(null);
  renderer.resetState();
  if (refused.length) {
    throw new Error(
      `${refused.length} of its shaders would not compile here. The first said: ${refused[0]}`,
    );
  }

  let width = 0;
  let height = 0;
  let ratio = 1;
  let beat = -1;
  // How well the machine is keeping up, and so how much of the room it is asked for.
  const keeping = new Keeping(STEPS.length, light ? EASY : 0);
  // The colour of the monitor's light, how much of it there is, and what there was of it when the
  // light that bounces about the room was last gathered, and when that was.
  const screen = new Color(1, 1, 1);
  const lit = new Color(1, 1, 1);
  const shone = new Color(1, 1, 1);
  let shining = 1;
  let gathered = -Infinity;
  const tint = new Color();
  const cool = new Color(0x9db8ff);
  let stale = false;
  const screenAt = new Vector3();
  const ahead = new Vector3();

  // The speakers are switched off and on by pressing one of them. A press is a line from the eye
  // through a point of the view; each speaker is asked, in its own terms, whether the line passes
  // through the box it stands in.
  const sound = new Sound();
  const sight = new Ray();
  const within = new Ray();
  const inverse = new Matrix4();
  const through = (x: number, y: number) => {
    sight.origin.copy(camera.position);
    sight.direction
      .set(x * 2 - 1, 1 - y * 2, 0.5)
      .unproject(camera)
      .sub(camera.position)
      .normalize();
    return sight;
  };
  const speakerAt = (x: number, y: number) => {
    through(x, y);
    return built.speakers.some((speaker) =>
      within
        .copy(sight)
        .applyMatrix4(inverse.copy(speaker.cabinet.matrixWorld).invert())
        .intersectsBox(speaker.bounds),
    );
  };
  // The ball on the floor is bounced by pressing it: up and down where it lies, as a ball of its
  // size and weight would, off a floor and, pressed often enough, a ceiling. Like the speakers it
  // is a little easier to hit than it is big, and easier still while it is on the move.
  const { held, skin, radius } = built.ball;
  const lay = skin.quaternion.clone();
  const middle = new Vector3();
  const bounce = new Bounce({ ...BASKETBALL, radius }, ROOM.height);
  const ballAt = (x: number, y: number) =>
    through(x, y).distanceSqToPoint(middle.setFromMatrixPosition(held.matrixWorld)) <
    (radius * (bounce.moving ? 1.6 : 1.2)) ** 2;
  let bounced = 0;
  let cast = false;
  let sounding = false;
  // The telescope is pressed anywhere along its tube, a little more easily than it is thick: unless
  // the chair, which stands in front of the lower end of it from most of the room, is what the
  // press lands on.
  const tube = [
    new Vector3(...TELESCOPE.along(TELESCOPE.cup)),
    new Vector3(...TELESCOPE.along(TELESCOPE.front + 0.05)),
  ] as const;
  const glass = new Vector3(...TELESCOPE.along(TELESCOPE.lens));
  const beside = new Vector3(...TELESCOPE.along(0.07));
  const reached = new Vector3();
  const caster = new Raycaster();
  let looking = false;
  const telescopeAt = (x: number, y: number) => {
    if (looking || through(x, y).distanceSqToSegment(tube[0], tube[1], reached) > 0.07 ** 2) {
      return false;
    }
    caster.set(sight.origin, sight.direction);
    caster.far = reached.distanceTo(sight.origin);
    return caster.far > 0.3 && caster.intersectObject(built.chair, true).length === 0;
  };
  // Whether anything stands in the line of sight nearer than so many metres: anything that light
  // does not pass, which glass is not, nor a shadow, nor the signs, nor the rings that sound is
  // drawn as.
  const solid = ({ object }: Intersection<Mesh>) => {
    const material = object.material as Material;
    return material.depthWrite && !(material.transparent && material.opacity < 0.5);
  };
  const hidden = (nearer: number) => {
    caster.set(sight.origin, sight.direction);
    caster.far = nearer;
    return caster.intersectObject<Mesh>(built.scene, true).some(solid);
  };
  // The player on the shelf is pressed anywhere on it that can be seen: the shelves and the books
  // stand round it.
  const entered = new Vector3();
  const deckAt = (x: number, y: number) => {
    if (
      !sound.taped ||
      !within
        .copy(through(x, y))
        .applyMatrix4(inverse.copy(built.deck.body.matrixWorld).invert())
        .intersectBox(built.deck.bounds, entered)
    ) {
      return false;
    }
    return !hidden(
      entered.applyMatrix4(built.deck.body.matrixWorld).distanceTo(sight.origin) - 0.012,
    );
  };
  // A poster is pressed anywhere on its paper that can be seen: one of them hangs half behind the
  // bookshelf. While the camera is in front of one, or on its way to it, none of them is there to
  // be pressed.
  let regarded: number | null = null;
  const posterAt = (x: number, y: number) => {
    if (regarded !== null) {
      return -1;
    }
    const { origin, direction } = through(x, y);
    return POSTERS.findIndex(({ at, size, faces, askew }, index) => {
      // The last of them is the whiteboard on the shelf, which is not always there.
      if (index >= built.posters.length) {
        return false;
      }
      // Where the line of sight meets the wall it hangs on, if it comes at the wall from in front.
      const towards = direction.x * faces[0] + direction.y * faces[1] + direction.z * faces[2];
      if (towards > -1e-3) {
        return false;
      }
      const far =
        ((at[0] - origin.x) * faces[0] +
          (at[1] - origin.y) * faces[1] +
          (at[2] - origin.z) * faces[2]) /
        towards;
      if (far <= 0) {
        return false;
      }
      // And where that is on the poster, which hangs a little out of true: across it, to the right,
      // and up it.
      reached.copy(direction).multiplyScalar(far).add(origin);
      const right = (reached.x - at[0]) * faces[2] - (reached.z - at[2]) * faces[0];
      const up = reached.y - at[1];
      const across = right * Math.cos(askew) + up * Math.sin(askew);
      const along = up * Math.cos(askew) - right * Math.sin(askew);
      return (
        Math.abs(across) <= size[0] / 2 && Math.abs(along) <= size[1] / 2 && !hidden(far - 0.03)
      );
    });
  };
  // The handheld on the desk is pressed anywhere on it that can be seen. Once it is in hand, what
  // is pressed is whichever of its buttons a press lands on: the nearest, if it could be more than
  // one; or its screen; or the rest of it, which does nothing.
  let holding = false;
  let glowing = false;
  let level = 0;
  let playing: HTMLCanvasElement | null = null;
  const BUTTONS = Object.keys(built.console.buttons) as Button[];
  const sunk = Object.fromEntries(BUTTONS.map((button) => [button, 0])) as Record<Button, number>;
  const thumbed = Object.fromEntries(BUTTONS.map((button) => [button, 0])) as Record<
    Button,
    number
  >;
  const handheldAt = (x: number, y: number): "handheld" | "screen" | Button | null => {
    const { body, bounds, screen: display, buttons } = built.console;
    if (
      !within
        .copy(through(x, y))
        .applyMatrix4(inverse.copy(body.matrixWorld).invert())
        .intersectBox(bounds, entered)
    ) {
      return null;
    }
    if (!holding) {
      return hidden(entered.applyMatrix4(body.matrixWorld).distanceTo(sight.origin) - 0.012)
        ? null
        : "handheld";
    }
    let nearest: Button | null = null;
    let least = Infinity;
    for (const button of BUTTONS) {
      if (!within.intersectBox(buttons[button], entered)) {
        continue;
      }
      const far = entered.distanceToSquared(within.origin);
      if (far < least) {
        least = far;
        nearest = button;
      }
    }
    return nearest ?? (within.intersectsBox(display) ? "screen" : "handheld");
  };
  // The visitors' book is pressed anywhere on its cover that can be seen. Once it is open under the
  // camera there is nothing in the room to press: what a pointer does there is for whoever has it
  // open to say.
  let reading = false;
  const notebookAt = (x: number, y: number) => {
    const { body, bounds } = built.notebook;
    if (
      !within
        .copy(through(x, y))
        .applyMatrix4(inverse.copy(body.matrixWorld).invert())
        .intersectBox(bounds, entered)
    ) {
      return false;
    }
    return !hidden(entered.applyMatrix4(body.matrixWorld).distanceTo(sight.origin) - 0.012);
  };
  // The button on the monitor that switches its display off and on is small, and is pressed a
  // little more easily than it is big: the more so the further off it is pressed from.
  let displayed = true;
  const powerAt = (x: number, y: number) => {
    const far = built.power.at.distanceTo(camera.position);
    return through(x, y).distanceSqToPoint(built.power.at) < Math.max(0.017, 0.0065 * far) ** 2;
  };
  // What in the room can be pressed has a sign on it that says so, for as long as pressing it is
  // what there is to do with it: the speakers and the player on the shelf while they are silent,
  // the ball while it lies still, and the posters and the telescope while the camera is not at one.
  // The computer itself has none; but the button that switches its display off and on has one in
  // the middle of it, always, since it is always there to be pressed. Each sign comes and goes over
  // a few frames. How plainly it shows now, and whether it should.
  const signs = [
    {
      shown: 0,
      wanted: () => !sound.sounding,
      show: (time: number, shown: number) => {
        for (const speaker of built.speakers) {
          speaker.sign.show(time, shown);
        }
      },
    },
    {
      shown: 0,
      wanted: () => sound.taped && !sound.taping,
      show: (time: number, shown: number) => built.deck.sign.show(time, shown),
    },
    {
      shown: 0,
      wanted: () => !bounce.moving,
      show: (time: number, shown: number) => built.sign.show(time, shown),
    },
    {
      shown: 0,
      wanted: () => !looking,
      show: (time: number, shown: number) => built.telescope.sign.show(time, shown),
    },
    {
      shown: 0,
      wanted: () => regarded === null && !looking,
      show: (time: number, shown: number) => {
        for (const poster of built.posters) {
          poster.show(time, shown);
        }
      },
    },
    {
      shown: 0,
      wanted: () => true,
      show: (time: number, shown: number) => built.power.sign.show(time, shown),
    },
    {
      shown: 0,
      wanted: () => !holding && !looking,
      show: (time: number, shown: number) => built.console.sign.show(time, shown),
    },
    {
      shown: 0,
      wanted: () => !reading && !looking,
      show: (time: number, shown: number) => built.notebook.sign.show(time, shown),
    },
    // With the book open, whichever of its pencil and its eraser is not in use lies beside it to be
    // taken up.
    {
      shown: 0,
      wanted: () => reading && built.notebook.offering.pencil,
      show: (time: number, shown: number) => built.notebook.offers.pencil.show(time, shown * 0.6),
    },
    {
      shown: 0,
      wanted: () => reading && built.notebook.offering.eraser,
      show: (time: number, shown: number) => built.notebook.offers.eraser.show(time, shown * 0.6),
    },
  ];
  // The light by that button: lit while the display is on, and how brightly it is lit now.
  let lamp = 1;
  // The sticky note on the monitor has the date on it, and two numbers that are asked for when the
  // room is first looked at: few who come to the site will look. It is written when the hand to
  // write it in has come, and again whenever what it should say has changed: a number has arrived,
  // or it is tomorrow.
  let counted: Counted = {};
  let inked = false;
  let written = "";
  let asked = false;
  const ask = () => {
    asked = true;
    // The same hand has written on the visitors' book, and on the whiteboard on the shelf.
    const ready = () => {
      inked = true;
      built.notebook.title(HAND);
      built.board?.write(HAND);
    };
    if (NOTE.font && typeof FontFace === "function") {
      const hand = new FontFace("Room Note", `url(${NOTE.font})`, { weight: "600" });
      (document.fonts as unknown as { add: (face: FontFace) => void }).add(hand);
      hand.load().then(ready, ready);
    } else {
      ready();
    }
    if (NOTE.tally) {
      fetch(NOTE.tally)
        .then((response) => (response.ok ? response.json() : null))
        .then((tally: Counted | null) => {
          if (tally) {
            counted = tally;
          }
        })
        .catch(() => {
          // Then the note says what it can without them.
        });
    }
  };
  const jot = (now: Date) => {
    const says = `${now.toDateString()} ${counted.commits} ${counted.visitors}`;
    if (!inked || says === written) {
      return;
    }
    written = says;
    built.note.write(jotted(now, counted), HAND);
  };
  // The player on the shelf: how far down its key is, which it goes in a moment; and whether it is
  // still being heard.
  let keyed = 0;
  let spooling = false;
  // What there is to press at a point of the view: the nearer things first, and the posters, which
  // are on the walls, last.
  const pressable = (x: number, y: number): Pressed => {
    // With the visitors' book open, nothing in the room is.
    if (reading) {
      return null;
    }
    const on = handheldAt(x, y);
    // In hand, the handheld is all there is.
    if (holding) {
      return on === null || on === "handheld" || on === "screen" ? on : { button: on };
    }
    if (powerAt(x, y)) {
      return "power";
    }
    if (speakerAt(x, y)) {
      return "speakers";
    }
    if (on) {
      return "handheld";
    }
    if (notebookAt(x, y)) {
      return "notebook";
    }
    if (ballAt(x, y)) {
      return "ball";
    }
    if (telescopeAt(x, y)) {
      return "telescope";
    }
    if (deckAt(x, y)) {
      return "tape";
    }
    const poster = posterAt(x, y);
    return poster < 0 ? null : { poster };
  };
  const signing = () => signs.some((sign) => sign.shown !== (sign.wanted() ? 1 : 0));
  /**
   * How far down each of the handheld's buttons should be at `time`: all the way, while it is held
   * or has just been pressed.
   */
  const pressed = (button: Button, time: number) => (thumbed[button] > time ? 1 : 0);
  let clock = 0;
  const fingering = () =>
    level !== (glowing ? 1 : 0) ||
    BUTTONS.some((button) => sunk[button] !== pressed(button, clock));

  const allocate = () => {
    const detail = STEPS[keeping.step]!;
    const scale = detail.scale * Math.min(1, 1.5 / ratio, Math.sqrt(MAX_PIXELS / (width * height)));
    pipeline.resize(
      Math.max(8, Math.round(width * scale)),
      Math.max(8, Math.round(height * scale)),
      width,
      detail,
    );
  };

  return {
    resize(w, h, dpr) {
      if (w === width && h === height && dpr === ratio) {
        return;
      }
      width = w;
      height = h;
      ratio = dpr;
      renderer.setSize(w, h, false);
      allocate();
    },

    rest() {
      width = height = 0;
      pipeline.rest();
      sound.attend(0);
      for (const speaker of built.speakers) {
        speaker.sound(0, 0);
      }
      built.deck.play(0, (keyed = sound.taping ? 1 : 0), 0);
      sounding = spooling = false;
      for (const sign of signs) {
        sign.show(0, (sign.shown = 0));
      }
      for (const button of BUTTONS) {
        sunk[button] = thumbed[button] = 0;
      }
      built.console.pose((level = glowing ? 1 : 0), sunk);
    },

    cadence(interval) {
      keeping.cadence(interval);
    },
    attend(near) {
      sound.attend(near);
    },
    get lively() {
      return (
        sound.sounding ||
        sounding ||
        sound.taping ||
        spooling ||
        keyed > 0 ||
        signing() ||
        bounce.moving ||
        cast ||
        lamp !== (displayed ? 1 : 0) ||
        fingering()
      );
    },
    pressable,
    press(x, y) {
      const what = pressable(x, y);
      if (what === "speakers") {
        sound.toggle();
        track("scene_switch", { object: what, on: sound.speakers });
      } else if (what === "tape") {
        sound.cassette();
        track("scene_switch", { object: what, on: sound.taping });
      } else if (what === "ball") {
        bounce.push();
        usedSceneControl("bounce_ball");
      }
      return what;
    },
    look(now) {
      looking = now;
    },
    regard(poster) {
      regarded = poster;
    },
    display(on, heard = false) {
      if (heard && on !== displayed) {
        sound.power(on);
      }
      displayed = on;
    },
    shutter(opening) {
      sound.shutter(opening);
    },
    hold(now) {
      holding = now;
    },
    play(picture) {
      if (picture === playing) {
        built.console.refresh();
      } else {
        built.console.show((playing = picture));
      }
    },
    glow(on) {
      glowing = on;
    },
    read(open) {
      reading = open;
      if (open) {
        sound.paper();
      } else {
        sound.scrawl(null);
      }
    },
    book(posed) {
      built.notebook.pose(posed);
    },
    page(page, picture) {
      built.notebook.show(page, picture);
    },
    wrote(page, x, y, wide, tall) {
      built.notebook.wrote(page, x, y, wide, tall);
    },
    heard(what, fast) {
      if (what === "leaf") {
        sound.leaf(fast);
      } else {
        sound.scrawl(what === "still" ? null : what, fast);
      }
    },
    thumb(button, down) {
      thumbed[button] = down === undefined ? clock + 0.11 : down ? Infinity : 0;
    },

    light([r, g, b], thrown = 1) {
      // Stored as displayed; three converts it to the linear values lights work in.
      screen.setRGB(r, g, b, SRGBColorSpace);
      shining = thrown;
      shone.copy(screen).multiplyScalar(thrown);
      // The screen is much of the light in the room, so the light that bounces about has to be
      // gathered again.
      if (
        Math.abs(shone.r - lit.r) + Math.abs(shone.g - lit.g) + Math.abs(shone.b - lit.b) >
        0.04
      ) {
        stale = true;
      }
    },

    render(pose, time, paced = false) {
      // The picture pass shares this context and leaves its own state behind.
      renderer.resetState();
      camera.fov = (pose.fov * 180) / Math.PI;
      camera.aspect = pose.aspect;
      camera.near = pose.near;
      camera.far = pose.far;
      camera.position.set(...pose.position);
      camera.up.set(...(pose.up ?? UPRIGHT));
      camera.lookAt(...pose.target);
      if (pose.roll) {
        camera.rotateZ(pose.roll);
      }
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      // The lens stays focused on the screen, wherever the camera goes: unless it has been given
      // something else to look at.
      pipeline.focus =
        pose.focus ??
        Math.max(
          0.2,
          screenAt
            .copy(SCREEN)
            .sub(camera.position)
            .dot(ahead.set(0, 0, -1).transformDirection(camera.matrixWorld)),
        );
      // In front of a poster it is let in more light, as an eye lets in more for what it is looking
      // at in a dim room; and it sees less of the moonlight that hangs in the air between, as an
      // eye does that looks past it.
      pipeline.shading = pose.shade;
      pipeline.exposure = 1 + LIFT * (pose.lift ?? 0);
      pipeline.cool = pose.cool ?? 0;
      pipeline.clear = CLEAR * (pose.lift ?? 0);
      // With an eye to the telescope, the view closes round the glass it is put to.
      if (pose.dark) {
        const far = glass.distanceTo(camera.position);
        reached.copy(glass).project(camera);
        pipeline.veil.set(
          reached.x * 0.5 + 0.5,
          reached.y * 0.5 + 0.5,
          0.0225 / Math.max(far, 1e-3) / (2 * Math.tan(pose.fov / 2)),
          pose.dark,
        );
      } else {
        pipeline.veil.w = 0;
      }
      // And the room is heard less, as it is by someone whose mind is on something else.
      sound.absorb(pose.dark ?? 0);

      // A CRT is never perfectly steady; nor is anything else that glows in here.
      const flicker = 1 + 0.02 * Math.sin(time * 71) + 0.012 * Math.sin(time * 13.7);
      built.crt.color.copy(tint.copy(screen).lerp(cool, 0.22));
      built.crt.intensity = 2.6 * flicker * shining;
      // Kept under the bloom threshold: the real picture is drawn over this, and must not haze the
      // room.
      built.screen.color.copy(screen).multiplyScalar(0.8 * shining);
      // Unless the picture is all there, some of the glass it is drawn on is seen, and is seen as
      // glass.
      pipeline.bare = shining < 1;
      built.drive.emissiveIntensity = Math.sin(time * 9) * Math.sin(time * 2.3) > 0.2 ? 6 : 0.4;
      // The light by the monitor's button comes on and goes out with its display, not quite at
      // once.
      lamp +=
        Math.sign((displayed ? 1 : 0) - lamp) * Math.min(Math.abs((displayed ? 1 : 0) - lamp), 0.2);
      built.power.lamp.emissiveIntensity = 4 * lamp;
      built.rain.time.value = time;
      built.rain.light.render(renderer, time);
      built.lava.blobs.forEach((blob, i) => {
        blob.position.y = built.lava.y + Math.sin(time * (0.21 + i * 0.07) + i * 2.1) * 0.075;
        blob.updateMatrix();
      });
      built.lava.light.intensity = 0.085 + Math.sin(time * 0.6) * 0.012;
      // The speakers, while they play and until they have fallen still again. The rings that leave
      // them are faint in a quiet passage, but they do not stop.
      const heard = sound.level();
      const loud = sound.sounding && heard > 0 ? Math.max(0.25, heard) : heard;
      if (loud > 0 || sounding) {
        for (const speaker of built.speakers) {
          speaker.sound(time, loud);
        }
      }
      sounding = loud > 0;
      // And the player on the shelf: its key goes down, or comes up; its dial lights; and its own
      // cones move to its tape.
      const down = sound.taping ? 1 : 0;
      const spooled = sound.spool();
      const reeling = sound.taping && spooled > 0 ? Math.max(0.25, spooled) : spooled;
      if (keyed !== down || reeling > 0 || spooling) {
        keyed += Math.sign(down - keyed) * Math.min(Math.abs(down - keyed), 0.25);
        built.deck.play(time, keyed, reeling);
      }
      spooling = reeling > 0;

      // The handheld: its screen coming on or going out, and its buttons going down and coming up
      // again.
      clock = time;
      if (fingering()) {
        level +=
          Math.sign((glowing ? 1 : 0) - level) *
          Math.min(Math.abs((glowing ? 1 : 0) - level), 0.07);
        for (const button of BUTTONS) {
          sunk[button] +=
            Math.sign(pressed(button, time) - sunk[button]) *
            Math.min(Math.abs(pressed(button, time) - sunk[button]), 0.4);
        }
        built.console.pose(level, sunk);
      }

      // The ball, while it is bouncing. Against the floor it is flattened: as much lower as it is
      // pressed, and wider by what that takes to hold the same air. Its shadows are cast afresh as
      // it goes, and once more when it stops.
      bounce.step(Math.min(0.1, Math.max(0, time - bounced)));
      bounced = time;
      // Where it has landed since the last frame, or met the ceiling, it is heard to.
      for (const hit of bounce.hits.splice(0)) {
        sound.thump(hit.speed, hit.ceiling);
      }
      if (bounce.moving || cast) {
        const tall = 1 - Math.abs(bounce.squash) / (2 * radius);
        const wide = 1 / Math.sqrt(tall);
        held.position.y = bounce.y + bounce.squash / 2;
        held.scale.set(wide, tall, wide);
        held.updateMatrix();
        skin.quaternion.set(...bounce.turned).multiply(lay);
        skin.updateMatrix();
        renderer.shadowMap.needsUpdate = true;
        cast = bounce.moving;
      }
      // The signs. The ball's is held just in front of it, facing whoever is looking.
      built.sign.sign.position
        .copy(camera.position)
        .sub(held.position)
        .setLength(radius * 1.03)
        .add(held.position);
      built.sign.sign.quaternion.copy(camera.quaternion);
      built.sign.sign.updateMatrix();
      // And the handheld's, over its screen.
      built.console.sign.sign.position
        .copy(camera.position)
        .sub(built.console.marked)
        .setLength(0.016)
        .add(built.console.marked);
      built.console.sign.sign.quaternion.copy(camera.quaternion);
      built.console.sign.sign.updateMatrix();
      // And so is the telescope's, beside its tube.
      built.telescope.sign.sign.position
        .copy(camera.position)
        .sub(beside)
        .setLength(0.06)
        .add(beside);
      built.telescope.sign.sign.quaternion.copy(camera.quaternion);
      built.telescope.sign.sign.updateMatrix();
      for (const sign of signs) {
        const towards = (sign.wanted() ? 1 : 0) - sign.shown;
        sign.shown += Math.sign(towards) * Math.min(Math.abs(towards), 0.09);
        sign.show(time, sign.shown);
      }
      // The clock is redrawn twice a second: the dots between its hours and minutes flash.
      const now = new Date();
      const half = Math.floor(now.getTime() / 500);
      if (half !== beat) {
        beat = half;
        built.clock.show(now);
        // And the note is looked over as often, which is more than it needs.
        if (!asked) {
          ask();
        }
        jot(now);
      }
      // Gathering it is a good deal of work, and a display that is coming on changes its light at
      // every frame: so while it changes it is gathered a few times a second, and once more when it
      // has stopped.
      if (stale && time - gathered > GATHERED) {
        stale = false;
        gathered = time;
        lit.copy(shone);
        gather();
      }

      // What has been written in the visitors' book since it was last drawn is sent to be drawn.
      built.notebook.flush(renderer, built.lamp, built.lava.light);
      pipeline.render(time, true);
      renderer.resetState();

      // A machine that cannot keep up gets a softer room rather than a slower one; and one that
      // finds it can, a finer one again.
      if (keeping.frame(time, paced)) {
        allocate();
        performance.mark("room:detail", { detail: keeping.step });
      }
    },
  };
}
