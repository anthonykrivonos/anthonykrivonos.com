/**
 * How a frame of the room is made. The floor's reflection is drawn first, from
 * a camera under the boards. Then the room itself, with its brightness left
 * unbounded. Then the things a camera and the air would add: shade where
 * surfaces meet, light hanging in the dust, a glow round whatever is bright,
 * and the response of film.
 *
 * Every pass after the room is one triangle over the view.
 */
import {
  AdditiveBlending,
  BufferGeometry,
  DepthTexture,
  Float32BufferAttribute,
  GLSL3,
  HalfFloatType,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PerspectiveCamera,
  RawShaderMaterial,
  RedFormat,
  Scene,
  ShaderChunk,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type Object3D,
  type SpotLight,
  type Texture,
  type WebGLRenderer,
} from "three";

/** What the floor's material needs in order to show the room upside down in its varnish. */
export interface Planar {
  map: IUniform<Texture | null>;
  /** World position to a place in `map`. */
  matrix: IUniform<Matrix4>;
  /** 0 leaves the floor reflecting only its surroundings in general; 1 is the true reflection. */
  amount: IUniform<number>;
}

export interface Subject {
  scene: Scene;
  /** Hidden while its own reflection is drawn. */
  floor: Object3D;
  /**
   * The monitor's picture as the room has it: a plain light, where the real picture is drawn over
   * the room afterwards. It is what the floor mirrors and the room is lit by. Hidden from the
   * camera itself while `bare`.
   */
  standin: Object3D;
  planar: Planar;
  /** The lights that can be seen in the air, with the shadows that cut them into shafts. */
  moon: SpotLight;
  sky: SpotLight;
  lamp: SpotLight;
  /** What the rain does to the moonlight on its way in. */
  cookie: Texture;
  /** Where the wall with the window in it stands, along x. The air beyond it is not the room's. */
  wall: number;
}

/**
 * What each of red, green and blue is multiplied by, at the most, for a picture of what the desk
 * lamp lights: less red, and more of the rest. It is a part of the way to making white of the
 * lamp's light, and no more: all the way there, what the lava lamp lights would be violet.
 */
const LAMPLIT = [0.83, 1.33, 1.33] as const;

const triangle = new BufferGeometry();
triangle.setAttribute("position", new Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

const VERTEX = `
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const HEAD = `
precision highp float;
precision highp sampler2DShadow;
in vec2 vUv;
out vec4 o;
`;

/** How far away the surface under a pixel is, measured along the camera's own axis. */
const DEPTH = `
uniform highp sampler2D tDepth;
uniform vec2 uClip;
float distanceAt(vec2 uv) {
  float d = texture(tDepth, uv).r;
  return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x));
}`;

/**
 * A pattern that differs from pixel to pixel but has no clumps: it hides the few samples the passes
 * below can afford.
 */
const SCATTER = `
float scatter(vec2 pixel) { return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715)))); }`;

/**
 * Shade where surfaces meet. For every pixel, a ring of nearby points is looked
 * up in the depth picture; those that rise in front of the surface block some
 * of the light that would reach it from all around.
 */
const OCCLUSION = `${HEAD}${DEPTH}${SCATTER}
uniform vec2 uSize;
uniform vec2 uTan;
uniform float uRadius;
vec3 placeAt(vec2 uv) {
  float z = distanceAt(uv);
  return vec3((uv * 2.0 - 1.0) * uTan * z, -z);
}
void main() {
  vec2 px = 1.0 / uSize;
  vec3 p = placeAt(vUv);
  // The surface's facing, from its neighbours. On an edge, the neighbour on the same side is the one to trust;
  // at the edge of the picture itself, the one that is in the picture.
  vec3 l = placeAt(vUv - vec2(px.x, 0.0)), r = placeAt(vUv + vec2(px.x, 0.0));
  vec3 d = placeAt(vUv - vec2(0.0, px.y)), u = placeAt(vUv + vec2(0.0, px.y));
  vec3 dx = vUv.x > 1.0 - px.x || (vUv.x > px.x && abs(l.z - p.z) < abs(r.z - p.z)) ? p - l : r - p;
  vec3 dy = vUv.y > 1.0 - px.y || (vUv.y > px.y && abs(d.z - p.z) < abs(u.z - p.z)) ? p - d : u - p;
  vec3 n = normalize(cross(dx, dy));
  float reach = min(uRadius * uSize.y / (2.0 * uTan.y * -p.z), uSize.y * 0.2);
  if (reach < 1.0) { o = vec4(1.0); return; }
  float spin = 6.2831853 * scatter(gl_FragCoord.xy);
  float r2 = uRadius * uRadius, sum = 0.0, counted = 0.0;
  const int COUNT = 16;
  for (int i = 0; i < COUNT; i++) {
    float along = (float(i) + 0.5) / float(COUNT);
    float angle = along * 43.9822971 + spin;
    vec2 uv = vUv + vec2(cos(angle), sin(angle)) * along * reach * px;
    // What lies outside the picture is not known, and is not guessed at: a guess shades the ceiling along the top.
    if (uv != clamp(uv, 0.0, 1.0)) continue;
    vec3 v = placeAt(uv) - p;
    float vv = dot(v, v);
    float f = max(r2 - vv, 0.0);
    sum += f * f * f * max((dot(v, n) - 0.006) / (vv + 0.0002), 0.0);
    counted++;
  }
  o = vec4(max(0.0, 1.0 - sum * 5.0 / (r2 * r2 * r2 * max(counted, 1.0))), 0.0, 0.0, 1.0);
}`;

/**
 * Smooths a picture along one axis without letting it run across the edge between a near thing and
 * a far one.
 */
const SMOOTH = `${HEAD}${DEPTH}
uniform sampler2D tSource;
uniform vec2 uStep;
void main() {
  const float WEIGHT[5] = float[5](0.227027, 0.194595, 0.121622, 0.054054, 0.016216);
  float here = distanceAt(vUv);
  vec4 sum = texture(tSource, vUv) * WEIGHT[0];
  float total = WEIGHT[0];
  for (int i = 1; i < 5; i++) {
    for (int side = -1; side <= 1; side += 2) {
      vec2 uv = vUv + uStep * float(i * side);
      float w = WEIGHT[i] * max(0.0, 1.0 - abs(distanceAt(uv) - here) * 10.0 / here);
      sum += texture(tSource, uv) * w;
      total += w;
    }
  }
  o = sum / total;
}`;

/**
 * Light in the air. Each pixel's line of sight is walked from the camera to the
 * first surface, and at every step the lamps that matter are asked whether they
 * can see that point: the shadow maps cut the light into shafts. The moon makes
 * a beam; the sky that comes in with it fills the air by the window with blue,
 * thinning across the room; the desk lamp has a small glow of its own.
 */
const SHAFTS = `${HEAD}${DEPTH}${SCATTER}
uniform vec3 uEye, uAhead, uRight, uUp;
uniform float uTime, uWall;
uniform sampler2DShadow tMoon, tSky, tLamp;
uniform sampler2D tCookie;
uniform mat4 uMoonMatrix, uSkyMatrix, uLampMatrix;
uniform vec3 uMoonAt, uMoonAim, uMoonColour, uSkyAt, uSkyAim, uSkyColour, uLampAt, uLampAim, uLampColour;
uniform vec2 uMoonCone, uSkyCone, uSkyFall, uLampCone;

float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float drift(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
/** How much of a lamp's light reaches a point, and where in the lamp's own view the point is. */
float reaches(sampler2DShadow map, mat4 matrix, vec3 p, out vec2 at) {
  vec4 c = matrix * vec4(p, 1.0);
  vec3 s = c.xyz / c.w;
  at = s.xy;
  if (c.w <= 0.0 || s.x <= 0.0 || s.x >= 1.0 || s.y <= 0.0 || s.y >= 1.0 || s.z >= 1.0) return 0.0;
  return textureLod(map, vec3(s.xy, s.z - 0.0006), 0.0);
}
void main() {
  vec3 ray = uAhead + uRight * (vUv.x * 2.0 - 1.0) + uUp * (vUv.y * 2.0 - 1.0);
  float stretch = length(ray);
  ray /= stretch;
  float reach = min(distanceAt(vUv) * stretch, 9.0);
  // The air that matters is the room's own: beyond the wall the window is in, there is only the weather.
  if (ray.x < 0.0) reach = min(reach, (uWall - uEye.x) / ray.x);
  const int STEPS = 26;
  float pace = reach / float(STEPS);
  float t = pace * scatter(gl_FragCoord.xy);
  float moon = 0.0, sky = 0.0, lamp = 0.0;
  vec3 wind = vec3(uTime * 0.021, -uTime * 0.034, uTime * 0.013);
  for (int i = 0; i < STEPS; i++) {
    vec3 p = uEye + ray * t;
    vec2 at;
    // Dust is not spread evenly, and it drifts. It is only looked for where there is light to show it.
    float dust = -1.0;
    float seen = reaches(tMoon, uMoonMatrix, p, at);
    if (seen > 0.0) {
      float cone = smoothstep(uMoonCone.x, uMoonCone.y, dot(normalize(p - uMoonAt), uMoonAim));
      dust = drift(p * 2.3 + wind);
      moon += seen * cone * (0.5 + dust * 0.7 + drift(p * 6.1 - wind * 2.0) * 0.3) * textureLod(tCookie, at, 0.0).r;
    }
    seen = reaches(tSky, uSkyMatrix, p, at);
    if (seen > 0.0) {
      vec3 away = p - uSkyAt;
      float d = max(length(away), 0.25);
      // It thins as the light itself does: with distance, and to nothing where the light gives out.
      float fall = pow(d, -uSkyFall.y) * pow(clamp(1.0 - pow(d / uSkyFall.x, 4.0), 0.0, 1.0), 2.0);
      if (dust < 0.0) dust = drift(p * 2.3 + wind);
      sky += seen * smoothstep(uSkyCone.x, uSkyCone.y, dot(away / d, uSkyAim)) * fall * (0.7 + 0.6 * dust);
    }
    seen = reaches(tLamp, uLampMatrix, p, at);
    if (seen > 0.0) {
      vec3 away = p - uLampAt;
      float d2 = max(dot(away, away), 0.012);
      lamp += seen * smoothstep(uLampCone.x, uLampCone.y, dot(away * inversesqrt(d2), uLampAim)) / d2;
    }
    t += pace;
  }
  // Dust throws most of its light onwards, so a shaft is brightest looked at towards its source.
  float towards = dot(ray, -uMoonAim);
  float forward = 0.36 / pow(1.36 - 1.2 * towards, 1.5);
  o = vec4((uMoonColour * moon * forward + uSkyColour * sky + uLampColour * lamp) * pace, 1.0);
}`;

/** The room, with its shade and the light in its air put together. */
const COMPOSE = `${HEAD}
uniform sampler2D tScene, tShade, tShafts;
uniform float uShade, uAir;
void main() {
  vec3 c = texture(tScene, vUv).rgb;
  // Things that shine by themselves are not shaded by what stands near them.
  float own = smoothstep(1.5, 4.0, max(c.r, max(c.g, c.b)));
  float shade = mix(texture(tShade, vUv).r, 1.0, own);
  c *= mix(1.0, shade, uShade);
  o = vec4(c + texture(tShafts, vUv).rgb * uAir, 1.0);
}`;

/**
 * The lens. It is focused on the monitor, and what is nearer or further is a little soft, the more
 * so the further from that distance it lies: each pixel gathers from a disc as wide as it is out of
 * focus.
 */
const FOCUS = `${HEAD}${DEPTH}${SCATTER}
uniform sampler2D tColour;
uniform vec2 uTexel;
uniform float uFocus, uReach;
const float WIDEST = 5.0;
float softness(float z) { return min(abs(1.0 / uFocus - 1.0 / z) * uReach, WIDEST); }
void main() {
  float z = distanceAt(vUv), here = softness(z);
  vec3 sum = texture(tColour, vUv).rgb;
  float spin = 6.2831853 * scatter(gl_FragCoord.xy);
  const int COUNT = 16;
  for (int i = 0; i < COUNT; i++) {
    float reach = sqrt((float(i) + 0.5) / float(COUNT)) * WIDEST;
    float angle = float(i) * 2.3999632 + spin;
    vec2 uv = vUv + vec2(cos(angle), sin(angle)) * reach * uTexel;
    float theirZ = distanceAt(uv), theirs = softness(theirZ);
    // What lies behind a sharp thing cannot smear across it.
    if (theirZ > z) theirs = min(theirs, here * 2.0);
    sum += mix(sum / float(i + 1), texture(tColour, uv).rgb, smoothstep(reach - 0.5, reach + 0.5, theirs));
  }
  o = vec4(sum / float(COUNT + 1), 1.0);
}`;

/**
 * Halves a picture, keeping only what is bright when `uOver` is set: the first step of the glow.
 */
const SHRINK = `${HEAD}
uniform sampler2D tSource;
uniform vec2 uTexel;
uniform float uOver;
vec3 tap(float x, float y) { return texture(tSource, vUv + vec2(x, y) * uTexel).rgb; }
void main() {
  vec3 sum = tap(0.0, 0.0) * 0.125
    + (tap(-2.0, 2.0) + tap(2.0, 2.0) + tap(-2.0, -2.0) + tap(2.0, -2.0)) * 0.03125
    + (tap(0.0, 2.0) + tap(-2.0, 0.0) + tap(2.0, 0.0) + tap(0.0, -2.0)) * 0.0625
    + (tap(-1.0, 1.0) + tap(1.0, 1.0) + tap(-1.0, -1.0) + tap(1.0, -1.0)) * 0.125;
  if (uOver > 0.0) {
    float peak = max(sum.r, max(sum.g, sum.b));
    float knee = uOver * 0.6;
    float soft = clamp(peak - uOver + knee, 0.0, 2.0 * knee);
    sum *= max(soft * soft / (4.0 * knee), peak - uOver) / max(peak, 1e-4);
    sum = min(sum, vec3(24.0));
  }
  o = vec4(sum, 1.0);
}`;

/** Doubles a picture, softly. Added to the next size up, on the way back from the smallest. */
const GROW = `${HEAD}
uniform sampler2D tSource;
uniform vec2 uTexel;
void main() {
  vec2 d = uTexel * 1.2;
  vec3 sum = texture(tSource, vUv).rgb * 4.0
    + (texture(tSource, vUv + vec2(d.x, 0.0)).rgb + texture(tSource, vUv - vec2(d.x, 0.0)).rgb + texture(tSource, vUv + vec2(0.0, d.y)).rgb + texture(tSource, vUv - vec2(0.0, d.y)).rgb) * 2.0
    + texture(tSource, vUv + d).rgb + texture(tSource, vUv - d).rgb + texture(tSource, vUv + vec2(d.x, -d.y)).rgb + texture(tSource, vUv + vec2(-d.x, d.y)).rgb;
  o = vec4(sum / 16.0, 1.0);
}`;

/**
 * The film: what unbounded light becomes on a screen, with the grain and softness of having been
 * photographed.
 */
const DEVELOP = `${HEAD}
uniform sampler2D tColour, tGlow;
uniform vec2 uTexel;
uniform float uGlow, uSharpen, uTime, uAspect;
uniform vec4 uVeil;
uniform vec3 uBalance;
${ShaderChunk.tonemapping_pars_fragment}
vec3 film(vec2 uv) { return ACESFilmicToneMapping((texture(tColour, uv).rgb + texture(tGlow, uv).rgb * uGlow) * uBalance); }
void main() {
  vec3 c = film(vUv);
  if (uSharpen > 0.0) {
    // The room is drawn smaller than the canvas on a dense display. This gives its edges back.
    vec3 around = film(vUv + vec2(uTexel.x, 0.0)) + film(vUv - vec2(uTexel.x, 0.0)) + film(vUv + vec2(0.0, uTexel.y)) + film(vUv - vec2(0.0, uTexel.y));
    c = clamp(c + (c - around * 0.25) * uSharpen, 0.0, 1.0);
  }
  // The grade: shadows lean cool and highlights warm, and colour is a little richer than life.
  float light = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(light), c, 1.08);
  c *= mix(vec3(0.94, 0.99, 1.07), vec3(1.03, 1.0, 0.96), smoothstep(0.0, 0.6, light));
  c = clamp(c, 0.0, 1.0);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  // Grain, strongest in the half-dark. It also breaks up the bands a smooth gradient would show in eight bits.
  float grain = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * vec2(61.0, 113.0), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  c += grain * mix(0.028, 0.012, smoothstep(0.1, 0.7, light));
  // An eye put to an eyepiece: its view closes round the glass, and then there is nothing to see but the dark in it.
  if (uVeil.w > 0.0) {
    float away = length((vUv - uVeil.xy) * vec2(uAspect, 1.0));
    float round = smoothstep(uVeil.z * (1.0 - uVeil.w), uVeil.z * (1.9 - uVeil.w) + 1e-3, away) * min(1.0, uVeil.w * 2.5);
    c *= 1.0 - max(round, smoothstep(0.55, 1.0, uVeil.w));
  }
  o = vec4(c, 1.0);
}`;

class Pass<U extends Record<string, IUniform>> {
  readonly mesh: Mesh;
  constructor(
    fragment: string,
    readonly uniforms: U,
    additive = false,
  ) {
    this.mesh = new Mesh(
      triangle,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERTEX,
        fragmentShader: fragment,
        uniforms,
        depthTest: false,
        depthWrite: false,
        blending: additive ? AdditiveBlending : NoBlending,
      }),
    );
    this.mesh.frustumCulled = false;
  }
  render(renderer: WebGLRenderer, target: WebGLRenderTarget | null) {
    renderer.setRenderTarget(target);
    renderer.render(this.mesh, flat);
  }
}

const uniform = <T>(initial: T): IUniform<T> => ({ value: initial });
const bright = () => new WebGLRenderTarget(8, 8, { type: HalfFloatType, depthBuffer: false });

/**
 * How many samples to the pixel the room is drawn with: four, unless the graphics card will not
 * give that many to a picture that keeps bright values, or the machine is one to go easy on.
 */
let samples = 4;

/**
 * Finds out how many samples to the pixel this graphics card will draw the room with, and settles
 * on that many. It has to be asked before any picture is made to draw the room into. A `light`
 * machine is asked for no more than two.
 */
export function sampling(gl: WebGL2RenderingContext, light = false): number {
  const offered = gl.getInternalformatParameter(
    gl.RENDERBUFFER,
    gl.RGBA16F,
    gl.SAMPLES,
  ) as Int32Array | null;
  const most = offered?.length ? Math.max(...offered) : 0;
  const wanted = light ? 2 : 4;
  samples = most >= wanted ? wanted : most >= 2 ? 2 : 0;
  return samples;
}

/**
 * A picture the room itself can be drawn into: four samples to the pixel, if they are to be had,
 * bright values kept, and its depth kept too. Every such picture is of exactly this kind, because
 * the graphics card prepares each shader afresh for each kind of picture it is asked to draw into,
 * and makes the page wait while it does.
 */
export const canvasFor = (size: number, extra: object = {}): WebGLRenderTarget =>
  new WebGLRenderTarget(size, size, {
    type: HalfFloatType,
    samples,
    depthTexture: new DepthTexture(size, size, UnsignedIntType),
    ...extra,
  });

/** How many times the glow is halved. Each halving reaches twice as far. */
const GLOW_LEVELS = 6;
/** How far, in metres, surfaces shade one another. */
const SHADE_RADIUS = 0.26;

export interface Detail {
  /** The share of full resolution the room is drawn at, each way. */
  scale: number;
  /** The floor shows the room in its varnish. */
  mirror: boolean;
  /** Light is seen in the air, and the lens has a depth of field. */
  atmosphere: boolean;
}

export class Pipeline {
  readonly camera = new PerspectiveCamera(46, 1.6, 0.03, 40);
  private readonly under = new PerspectiveCamera();
  /**
   * The room: drawn with four samples to the pixel, bright values kept, and its depth kept for the
   * passes that follow.
   */
  private readonly drawn = canvasFor(8);
  private readonly mirror = canvasFor(8, {
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  private readonly composed = bright();
  private readonly focused = bright();
  private readonly shade = [0, 1].map(
    () =>
      new WebGLRenderTarget(8, 8, {
        format: RedFormat,
        type: UnsignedByteType,
        depthBuffer: false,
      }),
  );
  private readonly air = [bright(), bright()];
  private readonly glow = Array.from({ length: GLOW_LEVELS }, () => bright());

  private readonly occlusion = new Pass(OCCLUSION, {
    tDepth: uniform<Texture | null>(null),
    uClip: uniform(new Vector2()),
    uSize: uniform(new Vector2()),
    uTan: uniform(new Vector2()),
    uRadius: uniform(SHADE_RADIUS),
  });
  private readonly smooth = new Pass(SMOOTH, {
    tDepth: uniform<Texture | null>(null),
    uClip: uniform(new Vector2()),
    tSource: uniform<Texture | null>(null),
    uStep: uniform(new Vector2()),
  });
  private readonly shafts = new Pass(SHAFTS, {
    tDepth: uniform<Texture | null>(null),
    uClip: uniform(new Vector2()),
    uEye: uniform(new Vector3()),
    uAhead: uniform(new Vector3()),
    uRight: uniform(new Vector3()),
    uUp: uniform(new Vector3()),
    uTime: uniform(0),
    uWall: uniform(0),
    tMoon: uniform<Texture | null>(null),
    tSky: uniform<Texture | null>(null),
    tLamp: uniform<Texture | null>(null),
    tCookie: uniform<Texture | null>(null),
    uMoonMatrix: uniform(new Matrix4()),
    uSkyMatrix: uniform(new Matrix4()),
    uLampMatrix: uniform(new Matrix4()),
    uMoonAt: uniform(new Vector3()),
    uMoonAim: uniform(new Vector3()),
    uMoonColour: uniform(new Vector3()),
    uMoonCone: uniform(new Vector2()),
    uSkyAt: uniform(new Vector3()),
    uSkyAim: uniform(new Vector3()),
    uSkyColour: uniform(new Vector3()),
    uSkyCone: uniform(new Vector2()),
    uSkyFall: uniform(new Vector2()),
    uLampAt: uniform(new Vector3()),
    uLampAim: uniform(new Vector3()),
    uLampColour: uniform(new Vector3()),
    uLampCone: uniform(new Vector2()),
  });
  private readonly compose = new Pass(COMPOSE, {
    tScene: uniform<Texture | null>(null),
    tShade: uniform<Texture | null>(null),
    tShafts: uniform<Texture | null>(null),
    uShade: uniform(0.75),
    uAir: uniform(1),
  });
  private readonly lens = new Pass(FOCUS, {
    tDepth: uniform<Texture | null>(null),
    uClip: uniform(new Vector2()),
    tColour: uniform<Texture | null>(null),
    uTexel: uniform(new Vector2()),
    uFocus: uniform(1),
    uReach: uniform(4),
  });
  private readonly shrink = new Pass(SHRINK, {
    tSource: uniform<Texture | null>(null),
    uTexel: uniform(new Vector2()),
    uOver: uniform(0),
  });
  private readonly grow = new Pass(
    GROW,
    { tSource: uniform<Texture | null>(null), uTexel: uniform(new Vector2()) },
    true,
  );
  private readonly develop = new Pass(DEVELOP, {
    tColour: uniform<Texture | null>(null),
    tGlow: uniform<Texture | null>(null),
    uTexel: uniform(new Vector2()),
    uGlow: uniform(0.05),
    uSharpen: uniform(0),
    uTime: uniform(0),
    toneMappingExposure: uniform(1.5),
    uAspect: uniform(1),
    uVeil: uniform(new Vector4()),
    uBalance: uniform(new Vector3(1, 1, 1)),
  });

  /** How far away the lens is focused, in metres along its own axis. */
  focus = 1;
  /**
   * How far the view has closed in, as an eye's does when it is put to an eyepiece: round a point
   * of the picture, given as shares of its width and height from its bottom left; to a circle of
   * this radius, as a share of its height; and how far gone, from 0, which is not at all, to 1,
   * which is dark.
   */
  get veil(): Vector4 {
    return this.develop.uniforms.uVeil.value;
  }
  /** How much light the picture is developed for: 1 is the room as it is, and more is brighter. */
  set exposure(value: number) {
    this.develop.uniforms.toneMappingExposure.value = 1.5 * value;
  }
  /**
   * How far the picture is developed for the desk lamp's light, and not for daylight: from 0, which
   * is not at all, and leaves what the lamp lights as orange as the lamp is, to 1.
   */
  set cool(amount: number) {
    this.develop.uniforms.uBalance.value.set(
      1 + (LAMPLIT[0] - 1) * amount,
      1 + (LAMPLIT[1] - 1) * amount,
      1 + (LAMPLIT[2] - 1) * amount,
    );
  }
  /**
   * How much of the light that hangs in the air is left out of the picture, from 0, which is none
   * of it, to 1.
   */
  clear = 0;
  /**
   * How far surfaces shade one another, in metres: as far as they do in a room, unless the camera
   * is close over something small.
   */
  set shading(metres: number | undefined) {
    this.occlusion.uniforms.uRadius.value = metres ?? SHADE_RADIUS;
  }
  /**
   * Whether the monitor's glass is to be seen for what it is: as it is whenever the picture that is
   * drawn over the room does not cover all of it, because the display is off, or going out, or
   * coming on.
   */
  bare = false;
  private width = 0;
  private height = 0;
  private detail: Detail = { scale: 1, mirror: true, atmosphere: true };
  private readonly bias = new Matrix4().set(
    0.5,
    0,
    0,
    0.5,
    0,
    0.5,
    0,
    0.5,
    0,
    0,
    0.5,
    0.5,
    0,
    0,
    0,
    1,
  );
  private readonly clip = new Vector2();
  private readonly ahead = new Vector3();

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly subject: Subject,
  ) {
    // Nothing is cleared unless asked: most passes cover every pixel, and the glow adds to what is
    // there.
    renderer.autoClear = false;
    this.under.up.set(0, -1, 0);
  }

  /**
   * Compiles every shader a frame needs, off the main thread where the browser can. `others` are
   * drawn into pictures too, and are compiled along with the passes that are.
   *
   * A shader is compiled for the kind of picture it draws into, so each is compiled with one of its
   * own kind in place. Compiled for the canvas instead, the room would be compiled twice, the
   * second time with the page waiting.
   */
  async compile(others: Object3D[] = []): Promise<void> {
    const { renderer } = this;
    const passes = new Scene();
    for (const pass of [
      this.occlusion,
      this.smooth,
      this.shafts,
      this.compose,
      this.lens,
      this.shrink,
      this.grow,
    ]) {
      passes.add(pass.mesh);
    }
    passes.add(...others);
    renderer.setRenderTarget(this.composed);
    const pending = [
      renderer.compileAsync(this.subject.scene, this.camera),
      renderer.compileAsync(passes, flat),
    ];
    renderer.setRenderTarget(null);
    pending.push(renderer.compileAsync(this.develop.mesh, flat));
    await Promise.all(pending);
  }

  /** Sizes the pictures: the room is drawn `width` by `height`, for a canvas `canvasW` across. */
  resize(width: number, height: number, canvasW: number, detail: Detail): void {
    this.width = width;
    this.height = height;
    this.detail = detail;
    const half = (value: number, by: number) => Math.max(4, Math.round(value / by));
    this.drawn.setSize(width, height);
    this.composed.setSize(width, height);
    this.focused.setSize(detail.atmosphere ? width : 4, detail.atmosphere ? height : 4);
    // A disc of the same share of the picture, however many pixels the picture has.
    this.lens.uniforms.uReach.value = 4 * (height / 1275);
    this.mirror.setSize(detail.mirror ? half(width, 2) : 4, detail.mirror ? half(height, 2) : 4);
    for (const target of this.shade) {
      target.setSize(width, height);
    }
    for (const target of this.air) {
      target.setSize(
        detail.atmosphere ? half(width, 2) : 4,
        detail.atmosphere ? half(height, 2) : 4,
      );
    }
    this.glow.forEach((target, level) =>
      target.setSize(half(width, 2 << level), half(height, 2 << level)),
    );
    // Sharpened in proportion to how much the picture is being enlarged.
    this.develop.uniforms.uSharpen.value = Math.min(0.5, Math.max(0, (canvasW / width - 1) * 0.6));
    this.develop.uniforms.uTexel.value.set(1 / width, 1 / height);
  }

  /** Gives back the memory the pictures take, until the next `resize`. */
  rest(): void {
    this.width = this.height = 0;
    for (const target of [
      this.drawn,
      this.composed,
      this.focused,
      this.mirror,
      ...this.shade,
      ...this.air,
      ...this.glow,
    ]) {
      target.setSize(4, 4);
    }
  }

  /**
   * Draws the room and nothing more: no reflection, no film. For drawing it a part at a time before
   * it is first shown.
   */
  rehearse(): void {
    this.renderer.setRenderTarget(this.drawn);
    this.renderer.clear();
    this.renderer.render(this.subject.scene, this.camera);
  }

  /**
   * Each pass, to be run once on its own before the first frame: a first use is slow, and they need
   * not all be slow together.
   */
  get rehearsals(): (() => void)[] {
    const { renderer } = this;
    return [
      () => this.occlusion.render(renderer, this.shade[0]!),
      () => this.smooth.render(renderer, this.shade[1]!),
      () => this.smooth.render(renderer, this.air[1]!),
      () => this.shafts.render(renderer, this.air[0]!),
      () => this.compose.render(renderer, this.composed),
      () => this.lens.render(renderer, this.focused),
      () => this.shrink.render(renderer, this.glow[0]!),
      () => this.grow.render(renderer, this.glow[0]!),
    ];
  }

  private reflect() {
    const { camera, under, renderer, subject } = this;
    under.fov = camera.fov;
    under.aspect = camera.aspect;
    under.near = camera.near;
    under.far = camera.far;
    under.updateProjectionMatrix();
    // The same view from as far under the floor as the camera is above it: and the same way up, as
    // a mirror has it, whichever way up the camera is.
    const upward = this.ahead.set(0, 1, 0).transformDirection(camera.matrixWorld);
    under.up.set(upward.x, -upward.y, upward.z);
    const ahead = this.ahead.set(0, 0, -1).transformDirection(camera.matrixWorld);
    under.position.set(camera.position.x, -camera.position.y, camera.position.z);
    under.lookAt(
      under.position.x + ahead.x,
      under.position.y - ahead.y,
      under.position.z + ahead.z,
    );
    under.updateMatrixWorld();
    subject.planar.matrix.value
      .copy(this.bias)
      .multiply(under.projectionMatrix)
      .multiply(under.matrixWorldInverse);

    subject.floor.visible = false;
    subject.planar.amount.value = 0;
    renderer.setRenderTarget(this.mirror);
    renderer.clear();
    renderer.render(subject.scene, under);
    subject.floor.visible = true;
    subject.planar.map.value = this.mirror.texture;
    subject.planar.amount.value = 1;
  }

  /** Draws a frame. `present` is false to do all the work but leave the canvas alone. */
  render(time: number, present: boolean): void {
    const { camera, renderer, subject, detail } = this;
    if (!this.width) {
      return;
    }
    const clip = this.clip.set(camera.near, camera.far);
    const depth = this.drawn.depthTexture;

    if (detail.mirror) {
      this.reflect();
    } else {
      subject.planar.amount.value = 0;
    }

    renderer.setRenderTarget(this.drawn);
    renderer.clear();
    subject.standin.visible = !this.bare;
    renderer.render(subject.scene, camera);
    subject.standin.visible = true;

    // Shade.
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const occlusion = this.occlusion.uniforms;
    occlusion.tDepth.value = depth;
    occlusion.uClip.value = clip;
    occlusion.uSize.value.set(this.width, this.height);
    occlusion.uTan.value.set(tan * camera.aspect, tan);
    this.occlusion.render(renderer, this.shade[0]!);
    const smooth = this.smooth.uniforms;
    smooth.tDepth.value = depth;
    smooth.uClip.value = clip;
    const soften = (from: WebGLRenderTarget, to: WebGLRenderTarget, x: number, y: number) => {
      smooth.tSource.value = from.texture;
      smooth.uStep.value.set(x / from.width, y / from.height);
      this.smooth.render(renderer, to);
    };
    soften(this.shade[0]!, this.shade[1]!, 1.5, 0);
    soften(this.shade[1]!, this.shade[0]!, 0, 1.5);

    // Light in the air.
    if (detail.atmosphere) {
      const shafts = this.shafts.uniforms;
      const world = camera.matrixWorld.elements;
      shafts.tDepth.value = depth;
      shafts.uClip.value = clip;
      shafts.uEye.value.copy(camera.position);
      shafts.uRight.value.set(world[0], world[1], world[2]).multiplyScalar(tan * camera.aspect);
      shafts.uUp.value.set(world[4], world[5], world[6]).multiplyScalar(tan);
      shafts.uAhead.value.set(-world[8], -world[9], -world[10]);
      shafts.uTime.value = time;
      shafts.tCookie.value = subject.cookie;
      shafts.uWall.value = subject.wall;
      const describe = (
        light: SpotLight,
        map: IUniform<Texture | null>,
        matrix: IUniform<Matrix4>,
        at: IUniform<Vector3>,
        aim: IUniform<Vector3>,
        colour: IUniform<Vector3>,
        cone: IUniform<Vector2>,
        strength: number,
      ) => {
        map.value = light.shadow.map?.depthTexture ?? null;
        matrix.value = light.shadow.matrix;
        at.value.copy(light.position);
        aim.value.copy(light.target.position).sub(light.position).normalize();
        colour.value
          .set(light.color.r, light.color.g, light.color.b)
          .multiplyScalar(light.intensity * strength);
        cone.value.set(Math.cos(light.angle), Math.cos(light.angle * (1 - light.penumbra)));
      };
      describe(
        subject.moon,
        shafts.tMoon,
        shafts.uMoonMatrix,
        shafts.uMoonAt,
        shafts.uMoonAim,
        shafts.uMoonColour,
        shafts.uMoonCone,
        0.04,
      );
      describe(
        subject.sky,
        shafts.tSky,
        shafts.uSkyMatrix,
        shafts.uSkyAt,
        shafts.uSkyAim,
        shafts.uSkyColour,
        shafts.uSkyCone,
        0.03,
      );
      shafts.uSkyFall.value.set(subject.sky.distance, subject.sky.decay);
      describe(
        subject.lamp,
        shafts.tLamp,
        shafts.uLampMatrix,
        shafts.uLampAt,
        shafts.uLampAim,
        shafts.uLampColour,
        shafts.uLampCone,
        0.005,
      );
      this.shafts.render(renderer, this.air[0]!);
      soften(this.air[0]!, this.air[1]!, 1.5, 0);
      soften(this.air[1]!, this.air[0]!, 0, 1.5);
    }

    const compose = this.compose.uniforms;
    compose.tScene.value = this.drawn.texture;
    compose.tShade.value = this.shade[0]!.texture;
    compose.tShafts.value = this.air[0]!.texture;
    compose.uAir.value = detail.atmosphere ? 1 - this.clear : 0;
    this.compose.render(renderer, this.composed);

    let picture = this.composed;
    if (detail.atmosphere) {
      const lens = this.lens.uniforms;
      lens.tDepth.value = depth;
      lens.uClip.value = clip;
      lens.tColour.value = this.composed.texture;
      lens.uTexel.value.set(1 / this.width, 1 / this.height);
      lens.uFocus.value = this.focus;
      this.lens.render(renderer, this.focused);
      picture = this.focused;
    }

    // The glow: down through the sizes, and back up, each added to the one above.
    const shrink = this.shrink.uniforms;
    const grow = this.grow.uniforms;
    let from = picture;
    this.glow.forEach((target, level) => {
      shrink.tSource.value = from.texture;
      shrink.uTexel.value.set(1 / from.width, 1 / from.height);
      shrink.uOver.value = level ? 0 : 1;
      this.shrink.render(renderer, target);
      from = target;
    });
    for (let level = GLOW_LEVELS - 1; level > 0; level--) {
      const small = this.glow[level]!;
      grow.tSource.value = small.texture;
      grow.uTexel.value.set(1 / small.width, 1 / small.height);
      this.grow.render(renderer, this.glow[level - 1]!);
    }

    if (!present) {
      return;
    }
    const develop = this.develop.uniforms;
    develop.tColour.value = picture.texture;
    develop.tGlow.value = this.glow[0]!.texture;
    develop.uTime.value = time;
    develop.uAspect.value = camera.aspect;
    this.develop.render(renderer, null);
  }
}
