/**
 * The window on a wet evening. The glass is one shader: it works out where the
 * rain is, and shows the sky beyond bent through every drop. The same rain
 * is drawn a second time, small, as the pattern the moonlight carries into the
 * room, so that the shadows of the drops crawl over the floor.
 */
import {
  BufferGeometry,
  Float32BufferAttribute,
  GLSL3,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  OrthographicCamera,
  RawShaderMaterial,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type IUniform,
  type Texture,
  type WebGLRenderer,
} from "three";

/**
 * Rain on glass, at a point `p` measured in metres across and up the pane. Gives the way a drop
 * there would bend what is seen through it (xy), and how much of a drop there is (z).
 */
const RAIN = `
vec2 rand2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float rand1(float n) { return fract(sin(n * 127.1 + 0.37) * 43758.5453); }

// Beads: drops too small to run, sitting where they landed.
vec3 beads(vec2 p, float perMetre, float seed) {
  vec2 g = p * perMetre, cell = floor(g), r = rand2(cell + seed);
  float size = 0.1 + 0.26 * fract(r.x * 7.3 + r.y * 3.1);
  vec2 d = fract(g) - (0.5 + (r - 0.5) * (1.0 - 2.0 * size));
  float there = smoothstep(size, size * 0.55, length(d)) * step(0.62, fract(r.x * 11.7 + r.y));
  return vec3(d / size * there, there);
}

// Runs: drops heavy enough to slide. Each sticks, slips, and leaves a wet track that dries from the top.
vec3 runs(vec2 p, float time, float lane, float seed) {
  const float TRACK = 1.1;
  float column = floor(p.x / lane), across = fract(p.x / lane) - 0.5;
  float a = rand1(column + seed), b = rand1(column * 1.7 + seed + 4.0);
  float y = p.y / TRACK + time * (0.045 + 0.085 * a) + a * 31.0;
  y += 0.012 * sin(y * 37.0 + a * 6.283);
  float along = fract(y);
  float size = 0.0032 + 0.0026 * b;
  // Its path wavers as it finds its way down.
  float x = (across - (b - 0.5) * 0.5) * lane - 0.004 * sin(p.y * 31.0 + a * 20.0);
  vec2 d = vec2(x, (along > 0.5 ? along - 1.0 : along) * TRACK);
  float head = smoothstep(size, size * 0.5, length(d * vec2(1.0, 0.72)));
  float track = smoothstep(size * 0.6, size * 0.2, abs(x)) * exp(-along * TRACK * 6.0) * 0.55;
  return vec3(mix(vec2(x / (size * 0.6) * track, 0.0), d / size, head), max(head, track));
}

vec3 rain(vec2 p, float time) {
  vec3 sum = beads(p, 46.0, 1.0) + beads(p + 0.37, 71.0, 7.0) * 0.6;
  sum += runs(p, time, 0.034, 3.0) + runs(p + 0.013, time * 1.27, 0.051, 11.0) + runs(p + 0.021, time * 0.8, 0.023, 23.0);
  return vec3(sum.xy, min(sum.z, 1.0));
}`;

export interface Pane {
  material: ShaderMaterial;
  time: IUniform<number>;
}

/**
 * The glass. It faces +x, into the room; the sky is a picture standing `far` metres behind it,
 * `extent` metres across and up, centred on `centre` (z, y). Seen through the glass it shifts as
 * the viewer moves, as a view does.
 */
export function pane(
  view: Texture,
  size: [number, number],
  centre: [number, number],
  extent: [number, number],
  far: number,
): Pane {
  const time = { value: 0 };
  const material = new ShaderMaterial({
    uniforms: {
      tView: { value: view },
      uTime: time,
      uSize: { value: new Vector2(...size) },
      uCentre: { value: new Vector2(...centre) },
      uExtent: { value: new Vector2(...extent) },
      uFar: { value: far },
    },
    vertexShader: `
varying vec3 vWorld;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
    fragmentShader: `
uniform sampler2D tView;
uniform float uTime, uFar;
uniform vec2 uSize, uCentre, uExtent;
varying vec3 vWorld;
varying vec2 vUv;
${RAIN}
void main() {
  vec3 drop = rain(vUv * uSize, uTime);
  vec3 ray = normalize(vWorld - cameraPosition);
  // A drop is a lens: it turns the view through it over, and squeezes a wide stretch of the sky into itself.
  vec3 through = normalize(ray + vec3(0.0, -drop.y, drop.x) * 0.3);
  vec3 hit = vWorld + through * (uFar / max(-through.x, 0.08));
  vec2 uv = vec2(0.5 - (hit.z - uCentre.x) / uExtent.x, 0.5 + (hit.y - uCentre.y) / uExtent.y);
  // Between the drops the glass is misted, and the sky is soft through it, and milky with its light.
  vec3 sky = textureLod(tView, uv, 0.8 + 2.4 * (1.0 - drop.z)).rgb;
  // Each drop also holds a small bright image of the room's lamps on its lower edge.
  float glint = pow(clamp(dot(normalize(vec3(drop.xy, 0.6)), normalize(vec3(0.35, -0.55, 0.6))), 0.0, 1.0), 24.0) * drop.z;
  vec3 colour = sky * (0.84 + 0.26 * drop.z) + vec3(1.0, 0.8, 0.55) * glint * 0.14;
  // The room itself shows faintly in the glass, most where it is looked at aslant.
  float aslant = pow(1.0 - abs(ray.x), 4.0);
  colour += vec3(0.05, 0.035, 0.03) * aslant;
  gl_FragColor = vec4(colour, 1.0);
}`,
  });
  return { material, time };
}

const RAINLIGHT = `
precision highp float;
in vec2 vUv;
out vec4 o;
uniform float uTime, uSpan;
${RAIN}
void main() {
  // Each point of the floor is lit through a patch of glass, not a point of it: the moon is not a point either.
  float wet = 0.0;
  for (int i = 0; i < 5; i++) wet += rain(vUv * uSpan + vec2(float(i % 3) - 1.0, float(i / 2) - 1.0) * 0.004, uTime).z;
  o = vec4(vec3(1.0 - 0.36 * wet * 0.2), 1.0);
}`;

/**
 * What the rain does to the moonlight on its way in: a small picture, redrawn every frame, for the
 * light to carry.
 */
export class Rainlight {
  private readonly target = new WebGLRenderTarget(256, 256, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
  });
  private readonly time = { value: 0 };
  private readonly mesh: Mesh;
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  /** `span` is how many metres of the window's wall the light's whole view covers. */
  constructor(span: number) {
    const triangle = new BufferGeometry();
    triangle.setAttribute(
      "position",
      new Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3),
    );
    this.mesh = new Mesh(
      triangle,
      new RawShaderMaterial({
        glslVersion: GLSL3,
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
        uniforms: { uTime: this.time, uSpan: { value: span } },
        vertexShader:
          "in vec3 position;\nout vec2 vUv;\nvoid main() {\n  vUv = position.xy * 0.5 + 0.5;\n  gl_Position = vec4(position.xy, 0.0, 1.0);\n}",
        fragmentShader: RAINLIGHT,
      }),
    );
    this.mesh.frustumCulled = false;
  }

  get texture(): Texture {
    return this.target.texture;
  }
  get program(): Mesh {
    return this.mesh;
  }

  render(renderer: WebGLRenderer, time: number): void {
    this.time.value = time;
    renderer.setRenderTarget(this.target);
    renderer.render(this.mesh, this.camera);
  }
}
