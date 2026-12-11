/**
 * The shadow that the leaves of the visitors' book throw as they are turned.
 *
 * Nothing else in the room that casts a shadow moves, and the room's shadows
 * are worked out once (see `room.ts`). A leaf that stands up between the desk
 * lamp and the page it has just left has to darken that page all the same, or
 * it is a picture of a leaf and not a leaf. So the leaves that are in the air
 * are drawn once more, flattened onto the paper along the way the lamp's light
 * travels, into a small picture of where their shadow lies; and that picture
 * is laid over whatever the shadow falls on.
 *
 * What it takes from what it is laid on is the lamp's light, and no other:
 * it works out how much of the light at each point is the lamp's, and leaves
 * the rest, so that the paper in a leaf's shadow is the colour of the paper
 * that the computer already keeps the lamp from, pink with the lava lamp's
 * light. Where the lamp's light does not reach anyway, it takes nothing.
 *
 * It is laid on three things. On the leaf that is uppermost on the right,
 * which is what the others go over: as a second skin on it, the shape it is,
 * since a leaf does not lie flat. On whatever is under that leaf, which shows
 * where the leaf itself has been lifted clear of it, and is in that leaf's
 * shadow as well as the others'. And over the desk beside the book, with the
 * pencil and the eraser that lie there, which are lower than the paper is, so
 * that the same shadow reaches them further on.
 */
import {
  AddEquation,
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  LinearFilter,
  Matrix4,
  Mesh,
  OneFactor,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  SrcColorFactor,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  ZeroFactor,
  type Object3D,
  type PointLight,
  type SpotLight,
  type Texture,
  type WebGLRenderer,
} from "three";
import { LAMP, NOTEBOOK } from "./plan.ts";

const { wide: W, long: L } = NOTEBOOK;
/**
 * What of the desk the shadow can fall on, in the book's own terms: across, from a little left of
 * its spine to well right of its pages, and from above the top of them to below the bottom.
 */
const REGION = { left: -0.014, right: W + 0.13, top: -L / 2 - 0.11, bottom: L / 2 + 0.03 } as const;
/**
 * How high above the desk the piece of the shadow lies that is beside the book: clear of the
 * eraser, which is the tallest thing there.
 */
const BESIDE = NOTEBOOK.eraser.size[1] + 0.0015;
/** How far above a leaf its second skin lies, in metres: less than the leaf above it does. */
const SKIN = 0.00007;
/**
 * The light that reaches the desk from nowhere in particular: from the window, from the monitor,
 * and from the walls. A little, and bluish. It is what keeps a leaf's shadow from being all the
 * lava lamp's colour.
 */
const REST = [0.09, 0.1, 0.13] as const;

/**
 * Which way the lamp's light travels over the book, in the book's own terms: how far a shadow falls
 * across it to the right, and how far down the page, for every metre its caster stands above the
 * paper.
 */
export const SLANT = ((): [number, number] => {
  const middle = NOTEBOOK.onDesk(W / 2, 0);
  const cos = Math.cos(NOTEBOOK.turn);
  const sin = Math.sin(NOTEBOOK.turn);
  const [dx, dy, dz] = [
    middle[0] - LAMP.head[0],
    middle[1] - LAMP.head[1],
    middle[2] - LAMP.head[2],
  ];
  return [(dx * cos - dz * sin) / -dy, (dx * sin + dz * cos) / -dy];
})();

const FLATTEN = `
uniform vec3 uCast;
void main() {
  float high = max(0.0, position.y - uCast.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x + uCast.x * high, 0.0, position.z + uCast.z * high, 1.0);
}`;
const SOLID = `
uniform vec3 uInk;
void main() { gl_FragColor = vec4(uInk, 1.0); }`;

const LAID = `
uniform mat4 uLamp;
uniform vec2 uBias;
uniform vec4 uRegion;
uniform float uDrop, uRaise;
varying vec2 vUv;
varying vec3 vWorld, vFacing;
varying vec4 vLamp;
void main() {
  // Where it is in the picture of the shadow, which is a picture of the book from above.
  vUv = vec2((position.x - uRegion.x) * uRegion.z, (uRegion.y - position.z) * uRegion.w);
  vec4 world = modelMatrix * vec4(position + vec3(0.0, uRaise, 0.0), 1.0);
  vFacing = normalize(mat3(modelMatrix) * normal);
  // What it darkens may lie some way under it: the light is reckoned there, and not where this is.
  vec4 under = world - vec4(0.0, uDrop, 0.0, 0.0);
  vWorld = under.xyz;
  // The lamp's shadow is looked up a little off a surface, as the room looks it up (see the function shadowed in room.ts).
  vLamp = uLamp * (under + vec4(vFacing * uBias.x, 0.0));
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const SHADOW = `
uniform sampler2D tMask;
uniform sampler2DShadow tLamp;
uniform vec2 uTexel, uSlip, uBias, uLavaFall;
uniform vec3 uLampAt, uLampAim, uLampColour, uLavaAt, uLavaColour, uRest;
uniform vec4 uLampFall;
uniform float uSoft, uOn, uFill, uOwn;
varying vec2 vUv;
varying vec3 vWorld, vFacing;
varying vec4 vLamp;
// How a light falls off with distance, as the room has it.
float fall(float far, float cutoff, float decay) {
  float fallen = 1.0 / max(pow(far, decay), 0.01), window = clamp(1.0 - pow(far / cutoff, 4.0), 0.0, 1.0);
  return cutoff > 0.0 ? fallen * window * window : fallen;
}
// How much of the lamp's light gets here, past whatever stands on the desk: looked up as softly as the room
// looks it up, which is over a round patch of the lamp's own picture of what it lights.
float reaches() {
  vec3 at = vLamp.xyz / vLamp.w;
  if (vLamp.w <= 0.0 || at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0 || at.z > 1.0) return 1.0;
  vec2 round = uSoft / vec2(textureSize(tLamp, 0));
  float sum = 0.0;
  for (int i = 0; i < 20; i++) {
    float turn = float(i) * 2.3999632, out_ = sqrt((float(i) + 0.5) / 20.0);
    sum += texture(tLamp, vec3(at.xy + vec2(cos(turn), sin(turn)) * out_ * round, at.z + uBias.y));
  }
  return sum / 20.0;
}
// How much of a shadow there is at a place in the picture of it: the others' in one colour, and its own leaf's in another.
float thrown(vec2 uv) { vec4 there = texture2D(tMask, uv); return max(there.r, there.g * uOwn); }
void main() {
  // The edge of a shadow is soft, and softer than the picture of it is fine: it is looked at in five places.
  vec2 uv = vUv + uSlip;
  float shadow = thrown(uv) * 0.3 + (thrown(uv + vec2(uTexel.x, 0.0)) + thrown(uv - vec2(uTexel.x, 0.0)) + thrown(uv + vec2(0.0, uTexel.y)) + thrown(uv - vec2(0.0, uTexel.y))) * 0.175;
  // It runs out before the edge of what it is laid on, except at the spine, so that it is never seen to be cut off.
  vec2 edge = min(vec2(1.0 - vUv.x, vUv.y), vec2(1.0, 1.0 - vUv.y));
  shadow *= smoothstep(0.0, 0.1, edge.x) * smoothstep(0.0, 0.08, edge.y) * uOn;
  // The light that falls here: the lamp's, and everybody else's.
  vec3 toLamp = uLampAt - vWorld;
  float far = length(toLamp);
  vec3 lamp = uLampColour * fall(far, uLampFall.x, uLampFall.y) * smoothstep(uLampFall.z, uLampFall.w, dot(-toLamp / far, uLampAim)) * max(dot(vFacing, toLamp) / far, 0.0) * reaches();
  vec3 toLava = uLavaAt - vWorld;
  float off = length(toLava);
  vec3 others = uLavaColour * fall(off, uLavaFall.x, uLavaFall.y) * max(dot(vFacing, toLava) / off, 0.0) + uRest + uFill;
  // What is left of all of it when the lamp's is taken away: which is what whatever is under this is multiplied by.
  gl_FragColor = vec4(1.0 - shadow * lamp / (lamp + others), 1.0);
}`;

/** What throws a shadow, and what it falls on, at a moment. */
export interface Thrown {
  /** Which of the sheets are in the air, in the order they were given. */
  aloft: readonly boolean[];
  /**
   * Which sheet is uppermost on the right, for the others' shadows to fall on, and which is under
   * it: or -1, where there is none, and there is the paper that is under them all.
   */
  ground: number;
  under: number;
  /**
   * How high above the desk that paper is; how high the paper is that the shadows are reckoned to
   * fall on; and how much light paper gives back of its own accord.
   */
  floor: number;
  level: number;
  fill: number;
}

export interface Cast {
  set: (thrown: Thrown) => void;
  /**
   * Draws the picture of the shadow afresh, if anything that throws one has moved since it was
   * drawn. `lamp` is what throws it, and `lava` the other light there is to see by.
   */
  flush: (renderer: WebGLRenderer, lamp: SpotLight, lava: PointLight) => void;
}

/**
 * `sheets` are the shapes of the cover and of the leaves, which are bent elsewhere: here they are
 * only looked at.
 */
export function cast(group: Object3D, sheets: readonly BufferGeometry[]): Cast {
  const mask = new WebGLRenderTarget(128, 168, {
    depthBuffer: false,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: false,
  });
  // Looked down on from above, with the top of the page at the top of the picture.
  const eye = new OrthographicCamera(REGION.left, REGION.right, -REGION.top, -REGION.bottom, 0, 2);
  eye.position.set(0, 1, 0);
  eye.rotation.x = -Math.PI / 2;
  eye.updateMatrixWorld();
  const slant = { value: new Vector3(SLANT[0], 0, SLANT[1]) };
  // The shadow of the leaf that the others' fall on is kept apart from theirs, in a colour of its
  // own: it does not fall on itself.
  const flattened = (ink: [number, number, number]) =>
    new ShaderMaterial({
      uniforms: { uCast: slant, uInk: { value: new Vector3(...ink) } },
      vertexShader: FLATTEN,
      fragmentShader: SOLID,
      side: DoubleSide,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: AdditiveBlending,
    });
  const theirs = flattened([1, 0, 0]);
  const own = flattened([0, 1, 0]);
  const thrown = new Scene();
  const casters = sheets.map((geometry) => {
    const mesh = new Mesh(geometry, theirs);
    mesh.frustumCulled = false;
    mesh.visible = false;
    thrown.add(mesh);
    return mesh;
  });

  const across = REGION.right - REGION.left;
  const down = REGION.bottom - REGION.top;
  const shared = {
    tMask: { value: mask.texture },
    tLamp: { value: null as Texture | null },
    uLamp: { value: new Matrix4() },
    uTexel: { value: new Vector2(1.6 / mask.width, 1.6 / mask.height) },
    uOn: { value: 0 },
    uBias: { value: new Vector2() },
    uSoft: { value: 1 },
    uRegion: { value: new Vector4(REGION.left, REGION.bottom, 1 / across, 1 / down) },
    uLampAt: { value: new Vector3() },
    uLampAim: { value: new Vector3() },
    uLampColour: { value: new Vector3() },
    uLampFall: { value: new Vector4() },
    uLavaAt: { value: new Vector3() },
    uLavaColour: { value: new Vector3() },
    uLavaFall: { value: new Vector2() },
    uRest: { value: new Vector3(...REST) },
  };
  /**
   * Something the shadow is laid on: of a shape, raised so far off it, and darkening what lies so
   * far under it.
   */
  const lay = (shape: BufferGeometry, raise: number, drop: number) => {
    const slip = new Vector2();
    const fill = { value: 0 };
    const ownToo = { value: 0 };
    const lying = new Mesh(
      shape,
      new ShaderMaterial({
        uniforms: {
          ...shared,
          uSlip: { value: slip },
          uFill: fill,
          uOwn: ownToo,
          uDrop: { value: drop },
          uRaise: { value: raise },
        },
        vertexShader: LAID,
        fragmentShader: SHADOW,
        // What it is drawn over is multiplied by it.
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendEquation: AddEquation,
        blendSrc: ZeroFactor,
        blendDst: SrcColorFactor,
        blendSrcAlpha: ZeroFactor,
        blendDstAlpha: OneFactor,
      }),
    );
    lying.frustumCulled = false;
    lying.raycast = () => {
      // A shadow is nothing that can be pointed at.
    };
    group.add(lying);
    return { lying, slip, fill, ownToo };
  };
  /**
   * A piece of the desk, or of paper that lies flat: from so far across the book to so far, and as
   * long as the picture is.
   */
  const flat = (from: number, to: number) => {
    const shape = new BufferGeometry();
    shape.setAttribute(
      "position",
      new BufferAttribute(
        new Float32Array([
          from,
          0,
          REGION.top,
          to,
          0,
          REGION.top,
          from,
          0,
          REGION.bottom,
          to,
          0,
          REGION.bottom,
        ]),
        3,
      ),
    );
    shape.setAttribute(
      "normal",
      new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3),
    );
    shape.setIndex([0, 2, 1, 1, 2, 3]);
    return shape;
  };
  // A second skin for each leaf; the paper under them all, where it shows; and the desk beside the
  // book, which is darkened from clear of whatever is kept there.
  const skins = sheets.map((shape) => lay(shape, SKIN, 0));
  const paper = lay(flat(0.0002, W - 0.0006), 0, 0);
  const beside = lay(flat(W + 0.0012, REGION.right), 0, BESIDE);
  beside.lying.position.y = BESIDE;
  beside.ownToo.value = 1;

  let stale = true;
  let any = false;
  let drawn = false;
  const was = new Color();

  return {
    set({ aloft, ground, under, floor, level, fill }) {
      any = aloft.some(Boolean);
      casters.forEach((mesh, i) => {
        mesh.visible = !!aloft[i];
        mesh.material = i === ground ? own : theirs;
      });
      slant.value.y = level;
      // The lights are reckoned as how much falls on a thing; this is told as how much the paper
      // gives back, which is that over pi.
      const given = fill * Math.PI;
      skins.forEach(({ lying, fill: gives, ownToo }, i) => {
        lying.visible = any && (i === ground || i === under);
        gives.value = given;
        ownToo.value = i === under ? 1 : 0;
      });
      // The paper under all the leaves shows when there is no leaf on it, or none but the one the
      // shadows fall on.
      paper.lying.visible = any && (ground < 0 || under < 0);
      paper.lying.position.y = floor + SKIN;
      paper.lying.updateMatrix();
      paper.fill.value = given;
      paper.ownToo.value = ground < 0 ? 0 : 1;
      // What falls on the desk has come further than what falls on the paper, by as much as the
      // paper is higher. This piece is always there, and darkens nothing while there is nothing in
      // the air: so that what draws it is made ready with the rest of the room, and not when a leaf
      // is first turned.
      beside.slip.set((-SLANT[0] * level) / across, (SLANT[1] * level) / down);
      stale = true;
    },

    flush(renderer, lamp, lava) {
      // The lights as they are now: the lava lamp's is never quite steady.
      shared.tLamp.value = lamp.shadow.map?.depthTexture ?? null;
      shared.uLamp.value = lamp.shadow.matrix;
      shared.uBias.value.set(lamp.shadow.normalBias, lamp.shadow.bias);
      shared.uSoft.value = lamp.shadow.radius;
      shared.uLampAt.value.copy(lamp.position);
      shared.uLampAim.value.copy(lamp.target.position).sub(lamp.position).normalize();
      shared.uLampColour.value
        .set(lamp.color.r, lamp.color.g, lamp.color.b)
        .multiplyScalar(lamp.intensity);
      shared.uLampFall.value.set(
        lamp.distance,
        lamp.decay,
        Math.cos(lamp.angle),
        Math.cos(lamp.angle * (1 - lamp.penumbra)),
      );
      shared.uLavaAt.value.copy(lava.position);
      shared.uLavaColour.value
        .set(lava.color.r, lava.color.g, lava.color.b)
        .multiplyScalar(lava.intensity);
      shared.uLavaFall.value.set(lava.distance, lava.decay);
      if (!stale && drawn) {
        return;
      }
      stale = false;
      shared.uOn.value = any ? 1 : 0;
      const target = renderer.getRenderTarget();
      const alpha = renderer.getClearAlpha();
      renderer.getClearColor(was);
      renderer.setRenderTarget(mask);
      renderer.setClearColor(0x000000, 0);
      // The first time, something is drawn whether or not there is anything to draw, and then wiped
      // out: what draws it is then ready, and the first leaf to be turned does not wait for it.
      if (!drawn) {
        const first = casters[0]!;
        const seen = first.visible;
        first.visible = drawn = true;
        renderer.clear();
        renderer.render(thrown, eye);
        first.visible = seen;
      }
      renderer.clear();
      renderer.render(thrown, eye);
      renderer.setRenderTarget(target);
      renderer.setClearColor(was, alpha);
    },
  };
}
