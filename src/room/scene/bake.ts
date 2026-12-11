/**
 * Surfaces are worked out on the graphics card when the room is built. Each is
 * a short program that says, for any point of a square, what colour the surface
 * is there, how high it stands and how rough it is. From those come the
 * pictures a material is made of: its colour, the lie of its surface, and its
 * finish. Nothing is downloaded, and the page is not held up while it happens.
 *
 * Every surface repeats, so the noise it is built from repeats too: each
 * function below takes the number of cells after which it comes round again.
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
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from "three";

export interface Recipe {
  /** Pixels along each side. */
  size: number;
  /** How much of the world one repeat covers, in metres. */
  tile: number;
  /** How far its highest point stands above its lowest, in millimetres. */
  relief: number;
  /** True if its colour varies. Otherwise the material's own colour is all there is. */
  colour?: boolean;
  /**
   * GLSL defining `void surface(vec2 uv, out vec3 colour, out float height, out float rough, out
   * float shade)`.
   */
  code: string;
}

export interface Surface {
  /** Colour, where the recipe has any. */
  map: Texture | null;
  normalMap: Texture;
  /** Red: how much light reaches into its hollows. Green: roughness. */
  finish: Texture;
  /** Metres to one repeat. */
  tile: number;
}

const NOISE = `
// A number from 0 to 1 for each point of a lattice that repeats every \`per\` cells.
float hash(vec2 cell, vec2 per, float seed) {
  ivec2 c = ivec2(mod(cell, per));
  uint h = uint(c.x) * 0x9E3779B1u ^ uint(c.y) * 0x85EBCA77u ^ uint(seed * 7919.0 + 0.5) * 0xC2B2AE3Du;
  h ^= h >> 15; h *= 0x2C1B3C6Du; h ^= h >> 12; h *= 0x297A2D39u; h ^= h >> 15;
  return float(h >> 8) * (1.0 / 16777216.0);
}
vec2 fade(vec2 t) { return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }
// Smooth noise from 0 to 1.
float vnoise(vec2 p, vec2 per, float seed) {
  vec2 i = floor(p), u = fade(fract(p));
  return mix(mix(hash(i, per, seed), hash(i + vec2(1, 0), per, seed), u.x), mix(hash(i + vec2(0, 1), per, seed), hash(i + vec2(1, 1), per, seed), u.x), u.y);
}
vec2 lean(vec2 cell, vec2 per, float seed) {
  float a = hash(cell, per, seed) * 6.2831853;
  return vec2(cos(a), sin(a));
}
// Smooth noise from about -1 to 1, with no grain to its lattice.
float gnoise(vec2 p, vec2 per, float seed) {
  vec2 i = floor(p), f = fract(p), u = fade(f);
  float a = dot(lean(i, per, seed), f), b = dot(lean(i + vec2(1, 0), per, seed), f - vec2(1, 0));
  float c = dot(lean(i + vec2(0, 1), per, seed), f - vec2(0, 1)), d = dot(lean(i + vec2(1, 1), per, seed), f - vec2(1, 1));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 1.6;
}
// The same at several scales at once, each half the size of the last.
float fbm(vec2 p, vec2 per, float seed, int octaves) {
  float sum = 0.0, amp = 0.5, total = 0.0;
  for (int k = 0; k < octaves; k++) {
    sum += amp * gnoise(p, per, seed + float(k));
    total += amp;
    p *= 2.0; per *= 2.0; amp *= 0.5;
  }
  return sum / total;
}
// Scattered points: how far the nearest is, how far the next, and a number that belongs to the nearest.
vec3 cells(vec2 p, vec2 per, float seed) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 9.0, d2 = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 r = g + vec2(hash(i + g, per, seed), hash(i + g, per, seed + 1.0)) - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = hash(i + g, per, seed + 2.0); } else if (d < d2) d2 = d;
    }
  }
  return vec3(sqrt(d1), sqrt(d2), id);
}
// Colours are written the way they look, and worked with as amounts of light.
vec3 srgb(vec3 c) { return pow(c, vec3(2.2)); }
vec3 srgb(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }
`;

const VERTEX = `
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** Four samples to the pixel, each with the slope of the surface measured around it. */
const fragment = (recipe: Recipe) => `
precision highp float;
in vec2 vUv;
${recipe.colour ? "layout(location = 0) out vec4 oColour;\nlayout(location = 1) out vec4 oFinish;\nlayout(location = 2) out vec4 oNormal;" : "layout(location = 0) out vec4 oFinish;\nlayout(location = 1) out vec4 oNormal;"}
uniform float uSize, uSlope;
${NOISE}
${recipe.code}
void main() {
  vec3 colour = vec3(0.0), normal = vec3(0.0);
  float rough = 0.0, shade = 0.0;
  float span = 0.5 / uSize;
  for (int i = 0; i < 4; i++) {
    vec2 uv = vUv + (vec2(float(i & 1), float(i >> 1)) - 0.5) * span;
    vec3 c, unused;
    float h, r, s, hx, hy, r2, s2;
    surface(uv, c, h, r, s);
    surface(uv + vec2(span, 0.0), unused, hx, r2, s2);
    surface(uv + vec2(0.0, span), unused, hy, r2, s2);
    colour += c; rough += r; shade += s;
    normal += normalize(vec3((h - hx) * uSlope, (h - hy) * uSlope, 1.0));
  }
  ${recipe.colour ? "oColour = vec4(colour * 0.25, 1.0);" : ""}
  oFinish = vec4(clamp(shade * 0.25, 0.0, 1.0), clamp(rough * 0.25, 0.04, 1.0), 0.0, 1.0);
  oNormal = vec4(normalize(normal) * 0.5 + 0.5, 1.0);
}`;

/** Turns a drawn picture of heights (white high, black low) into the lie of a surface. */
const EMBOSS = `
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D tHeight;
uniform vec2 uTexel;
uniform float uSlope;
void main() {
  float l = texture(tHeight, vUv - vec2(uTexel.x, 0.0)).r, r = texture(tHeight, vUv + vec2(uTexel.x, 0.0)).r;
  float d = texture(tHeight, vUv - vec2(0.0, uTexel.y)).r, u = texture(tHeight, vUv + vec2(0.0, uTexel.y)).r;
  o = vec4(normalize(vec3((l - r) * uSlope, (d - u) * uSlope, 1.0)) * 0.5 + 0.5, 1.0);
}`;

const triangle = new BufferGeometry();
triangle.setAttribute("position", new Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

const program = (fragmentShader: string, uniforms: Record<string, { value: unknown }>) => {
  const mesh = new Mesh(
    triangle,
    new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERTEX,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
};

function finished(texture: Texture, tile: number, anisotropy: number) {
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = anisotropy;
  texture.repeat.set(1 / tile, 1 / tile);
  return texture;
}

export class Baker {
  private readonly embosser = program(EMBOSS, {
    tHeight: { value: null },
    uTexel: { value: null },
    uSlope: { value: 1 },
  });
  private readonly anisotropy: number;

  constructor(private readonly renderer: WebGLRenderer) {
    this.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }

  /**
   * Works out every surface in `recipes`. Their programs are compiled together first, without
   * holding the page up, and `pause` is waited for between one surface and the next.
   */
  async bake<Name extends string>(
    recipes: Record<Name, Recipe>,
    pause: () => Promise<void> = () => Promise.resolve(),
  ): Promise<Record<Name, Surface>> {
    const { renderer } = this;
    const names = Object.keys(recipes) as Name[];
    const meshes = names.map((name) => {
      const recipe = recipes[name];
      // Height is a share of the relief; one pixel is this many millimetres. Their ratio is the
      // slope a step makes.
      const texel = (recipe.tile * 1000) / recipe.size;
      return program(fragment(recipe), {
        uSize: { value: recipe.size },
        uSlope: { value: recipe.relief / (texel * 0.5) },
      });
    });
    const all = new Scene();
    all.add(...meshes, this.embosser);
    renderer.resetState();
    // Compiled with a picture in place, since pictures are what these draw into: a shader is
    // compiled for where it draws.
    const scratch = new WebGLRenderTarget(4, 4, { depthBuffer: false });
    renderer.setRenderTarget(scratch);
    await renderer.compileAsync(all, flat);
    scratch.dispose();
    renderer.resetState();

    const surfaces = {} as Record<Name, Surface>;
    for (const [i, name] of names.entries()) {
      const recipe = recipes[name];
      renderer.resetState();
      const target = new WebGLRenderTarget(recipe.size, recipe.size, {
        count: recipe.colour ? 3 : 2,
        depthBuffer: false,
      });
      const textures = target.textures.map((texture) =>
        finished(texture, recipe.tile, this.anisotropy),
      );
      if (recipe.colour) {
        textures[0]!.colorSpace = SRGBColorSpace;
      }
      renderer.setRenderTarget(target);
      renderer.render(meshes[i]!, flat);
      meshes[i]!.material.dispose();
      const [map, finish, normalMap] = recipe.colour ? textures : [null, ...textures];
      surfaces[name] = {
        map: map ?? null,
        finish: finish!,
        normalMap: normalMap!,
        tile: recipe.tile,
      };
      renderer.setRenderTarget(null);
      renderer.resetState();
      await pause();
    }
    return surfaces;
  }

  /**
   * The lie of a surface from a drawn picture of its heights. `slope` is how steep the step from
   * black to white is, when it happens between one pixel and the next.
   */
  emboss(height: Texture, width: number, heightPx: number, slope: number): Texture {
    const { renderer } = this;
    const target = new WebGLRenderTarget(width, heightPx, {
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      anisotropy: this.anisotropy,
    });
    const material = this.embosser.material;
    material.uniforms.tHeight!.value = height;
    material.uniforms.uTexel!.value = [1 / width, 1 / heightPx];
    material.uniforms.uSlope!.value = slope;
    renderer.resetState();
    renderer.setRenderTarget(target);
    renderer.render(this.embosser, flat);
    renderer.setRenderTarget(null);
    renderer.resetState();
    return target.texture;
  }
}
