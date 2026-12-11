/**
 * What things in the room are made of. Each surface is a recipe worked out on
 * the graphics card when the room is built (see `bake.ts`); the functions
 * below turn them into materials of a given colour.
 */
import {
  Color,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Vector2,
  type MeshPhysicalMaterialParameters,
  type Texture,
  type WebGLRenderer,
} from "three";
import { Baker, type Recipe, type Surface } from "./bake.ts";

const SURFACE =
  "void surface(vec2 uv, out vec3 colour, out float height, out float rough, out float shade)";

export const RECIPES = {
  /**
   * Parquet: square blocks of five oak strips, every block turned a quarter from its neighbours,
   * which makes the checkerboard. Sixteen blocks, so that no board is seen twice within arm's
   * reach.
   */
  parquet: {
    size: 1024,
    tile: 1.22,
    relief: 0.5,
    colour: true,
    code: `
const float BLOCKS = 4.0, STRIPS = 5.0, BLOCK = 0.305;
const vec2 FAR = vec2(4096.0);
// A strip of oak. \`q\` is in metres, x along the grain. Gives how light the wood is there, and how high it stands.
void oak(vec2 q, float seed, out float tone, out float height) {
  float wander = fbm(q * vec2(3.0, 34.0), FAR, seed, 3) * 0.007 + fbm(q * vec2(0.8, 7.0), FAR, seed + 5.0, 2) * 0.014;
  float ring = fract((q.y + wander) * (115.0 + 60.0 * hash(vec2(seed, 3.0), FAR, 1.0)));
  // Each year's growth ends in a band of dark, dense wood.
  float late = smoothstep(0.45, 0.9, ring) - smoothstep(0.9, 1.0, ring);
  float fibre = gnoise(q * vec2(11.0, 190.0), FAR, seed + 9.0) * 0.6 + gnoise(q * vec2(27.0, 105.0), FAR, seed + 10.0) * 0.4;
  tone = 1.0 - 0.3 * late + 0.09 * fibre;
  height = 0.5 + 0.5 * fibre - 0.4 * late;
}
${SURFACE} {
  vec2 b = uv * BLOCKS, bi = floor(b), bf = fract(b);
  bool across = mod(bi.x + bi.y, 2.0) < 0.5;
  vec2 s = across ? bf : bf.yx;
  float n = floor(s.y * STRIPS), sf = fract(s.y * STRIPS);
  float id = bi.x + bi.y * BLOCKS + n * 16.0 + 1.0;
  float h1 = hash(vec2(id, 1.0), FAR, 2.0), h2 = hash(vec2(id, 2.0), FAR, 2.0), h3 = hash(vec2(id, 3.0), FAR, 2.0), h4 = hash(vec2(id, 4.0), FAR, 2.0);
  float tone, grain;
  oak(vec2(s.x * BLOCK, sf * BLOCK / STRIPS) + vec2(h1, h2) * 2.0, id, tone, grain);
  // No two strips were cut from the same board.
  vec3 wood = mix(srgb(0.43, 0.24, 0.115), srgb(0.64, 0.40, 0.20), h3) * (0.8 + 0.32 * h4);
  // How near the edge of its strip this point is, in metres. Strips are eased there, and dirt gathers between them.
  float edge = min(min(sf, 1.0 - sf) * BLOCK / STRIPS, min(s.x, 1.0 - s.x) * BLOCK);
  float seam = smoothstep(0.0, 0.0011, edge), bevel = smoothstep(0.0, 0.0032, edge);
  colour = wood * tone * mix(0.28, 1.0, seam);
  height = bevel * (0.7 + (h1 - 0.5) * 0.16 + (grain - 0.5) * 0.12 + (sf - 0.5) * (h2 - 0.5) * 0.12);
  // Varnish, dulled where it is walked on and scuffed in streaks.
  float wear = fbm(uv * 3.0, vec2(3.0), 3.0, 3);
  float scuff = smoothstep(0.62, 0.95, vnoise(uv * vec2(7.0, 240.0), vec2(7.0, 240.0), 4.0)) * smoothstep(-0.2, 0.5, wear);
  rough = mix(1.0, 0.55 + 0.16 * wear + 0.2 * scuff + 0.05 * (grain - 0.5), seam);
  shade = mix(0.45, 1.0, bevel);
}`,
  },

  /**
   * Furniture wood, sawn along the grain. Lightness only: the material's colour makes it walnut or
   * pine.
   */
  wood: {
    size: 512,
    tile: 0.8,
    relief: 0.14,
    colour: true,
    code: `
${SURFACE} {
  // The rings of the tree, cut through at a slant: bands that crowd together, spread, and swing round in arches.
  float bend = fbm(uv * vec2(1.0, 1.0), vec2(1.0, 1.0), 11.0, 2) * 13.0 + fbm(uv * vec2(2.0, 5.0), vec2(2.0, 5.0), 12.0, 3) * 2.2;
  float rings = uv.y * 46.0 + bend;
  float ring = fract(rings), year = floor(rings);
  // Each year the wood darkens slowly and then starts again, pale. Some years are darker than others.
  float late = smoothstep(0.05, 0.86, ring) * (1.0 - smoothstep(0.86, 1.0, ring)) * (0.55 + 0.45 * hash(vec2(year, 0.0), vec2(4096.0), 13.0));
  float fibre = gnoise(uv * vec2(9.0, 125.0), vec2(9.0, 125.0), 14.0) * 0.5 + gnoise(uv * vec2(22.0, 90.0), vec2(22.0, 90.0), 15.0) * 0.3 + gnoise(uv * vec2(4.0, 60.0), vec2(4.0, 60.0), 16.0) * 0.2;
  // Pores: hair-fine dark dashes along the grain, thickest in the pale wood.
  float pore = smoothstep(0.7, 0.9, vnoise(uv * vec2(22.0, 128.0), vec2(22.0, 128.0), 17.0)) * (1.0 - 0.7 * late);
  float board = fbm(uv * vec2(1.0, 2.0), vec2(1.0, 2.0), 18.0, 3);
  float tone = clamp(0.9 - 0.42 * late + 0.11 * fibre - 0.2 * pore + 0.12 * board, 0.0, 1.0);
  colour = vec3(tone, tone * (0.96 - 0.05 * late), tone * (0.9 - 0.12 * late));
  height = 0.6 + 0.25 * fibre - 0.5 * pore - 0.1 * late;
  rough = 0.5 + 0.22 * pore + 0.08 * fibre - 0.06 * late;
  shade = 1.0 - 0.35 * pore;
}`,
  },

  /** Paint put on with a roller: an orange-peel stipple over a wall that is not quite flat. */
  plaster: {
    size: 512,
    tile: 0.4,
    relief: 0.2,
    code: `
${SURFACE} {
  float stipple = fbm(uv * 90.0, vec2(90.0), 31.0, 3), sweep = fbm(uv * 5.0, vec2(5.0), 32.0, 2);
  height = 0.5 + 0.34 * stipple + 0.16 * sweep;
  rough = 0.92 + 0.08 * stipple;
  shade = 1.0 - 0.12 * max(-stipple, 0.0);
  colour = vec3(1.0);
}`,
  },

  /**
   * Moulded plastic, as the cases of computers were: a fine, even tooth that takes the shine off.
   */
  plastic: {
    size: 512,
    tile: 0.05,
    relief: 0.022,
    code: `
${SURFACE} {
  float tooth = fbm(uv * 120.0, vec2(120.0), 41.0, 2);
  height = 0.5 + 0.5 * tooth;
  rough = 0.9 + 0.1 * tooth;
  shade = 1.0;
  colour = vec3(1.0);
}`,
  },

  /**
   * Cloth in a plain weave, a thread to the millimetre: each thread rounded, rising over one and
   * under the next.
   */
  fabric: {
    size: 512,
    tile: 0.032,
    relief: 0.2,
    colour: true,
    code: `
${SURFACE} {
  const float N = 32.0;
  vec2 g = uv * N, c = floor(g), f = fract(g) - 0.5;
  bool warp = mod(c.x + c.y, 2.0) < 0.5;
  vec2 t = warp ? f : f.yx;
  float thread = sqrt(max(0.0, 1.0 - 4.4 * t.x * t.x)) * (0.55 + 0.45 * cos(t.y * 3.14159));
  // Threads are spun from fibres, and no two take the dye alike.
  float tone = 0.84 + 0.16 * (warp ? hash(vec2(c.x, 0.0), vec2(N), 42.0) : hash(vec2(0.0, c.y), vec2(N), 43.0));
  float fibre = warp ? gnoise(uv * vec2(220.0, 32.0), vec2(220.0, 32.0), 44.0) : gnoise(uv * vec2(32.0, 220.0), vec2(32.0, 220.0), 45.0);
  height = thread * (0.85 + 0.15 * fibre);
  colour = vec3(tone * (0.7 + 0.3 * thread) * (1.0 + 0.07 * fibre));
  rough = 1.0;
  shade = 0.55 + 0.45 * thread;
}`,
  },

  /**
   * Laminate: flat and hard, with the smears of hands and cloths on it and a few hairline
   * scratches.
   */
  laminate: {
    size: 512,
    tile: 0.6,
    relief: 0.03,
    code: `
${SURFACE} {
  float smear = fbm(uv * 3.0, vec2(3.0), 51.0, 4), fine = gnoise(uv * 120.0, vec2(120.0), 52.0);
  float scratch = smoothstep(0.74, 0.92, vnoise(uv * vec2(5.0, 200.0), vec2(5.0, 200.0), 53.0)) * smoothstep(0.35, 0.7, vnoise(uv * vec2(3.0, 5.0), vec2(3.0, 5.0), 54.0));
  height = 0.5 + 0.2 * fine - 0.45 * scratch;
  rough = 0.72 + 0.2 * smear + 0.28 * scratch + 0.04 * fine;
  shade = 1.0;
  colour = vec3(1.0);
}`,
  },

  /** Gloss paint, brushed on: the brush's tracks and the slight sag of each coat. */
  enamel: {
    size: 512,
    tile: 0.3,
    relief: 0.07,
    code: `
${SURFACE} {
  float brush = gnoise(uv * vec2(7.0, 150.0), vec2(7.0, 150.0), 61.0) * 0.6 + gnoise(uv * vec2(18.0, 80.0), vec2(18.0, 80.0), 62.0) * 0.4;
  float sag = fbm(uv * 5.0, vec2(5.0), 63.0, 2);
  height = 0.5 + 0.3 * brush + 0.2 * sag;
  rough = 0.9 + 0.1 * brush;
  shade = 1.0;
  colour = vec3(1.0);
}`,
  },

  /** The pebbled rubber of a ball. */
  rubber: {
    size: 256,
    tile: 0.024,
    relief: 0.3,
    code: `
${SURFACE} {
  // Pebbles packed shoulder to shoulder, with a groove round each.
  vec3 pebble = cells(uv * 13.0, vec2(13.0), 71.0);
  float dome = sqrt(clamp((pebble.y - pebble.x) / 0.6, 0.0, 1.0)) * (0.8 + 0.2 * pebble.z);
  height = dome;
  rough = 0.94 - 0.1 * dome;
  shade = 0.55 + 0.45 * dome;
  colour = vec3(1.0);
}`,
  },

  /** A sheet of printed paper that does not lie quite flat. */
  paper: {
    size: 512,
    tile: 0.3,
    relief: 1.0,
    code: `
${SURFACE} {
  float wave = fbm(uv * 3.0, vec2(3.0), 91.0, 2), fibre = gnoise(uv * 180.0, vec2(180.0), 92.0);
  height = 0.5 + 0.45 * wave + 0.006 * fibre;
  rough = 0.93 + 0.07 * fibre;
  shade = 1.0;
  colour = vec3(1.0);
}`,
  },
} satisfies Record<string, Recipe>;

type Name = keyof typeof RECIPES;
type Options = MeshPhysicalMaterialParameters;

let baked: Record<Name, Surface>;
let baker: Baker;

/**
 * Works the surfaces out, waiting for `pause` between each. Nothing below can be used until this
 * has finished.
 */
export async function prepareSurfaces(
  renderer: WebGLRenderer,
  pause: () => Promise<void>,
): Promise<void> {
  baker = new Baker(renderer);
  baked = await baker.bake(RECIPES, pause);
}

/**
 * The lie of a surface from a drawn picture of its heights, white high and black low. The picture
 * is then done with.
 */
export const emboss = (heights: Texture, slope: number): Texture => {
  const image = heights.image as { width: number; height: number };
  const lie = baker.emboss(heights, image.width, image.height, slope);
  heights.dispose();
  return lie;
};

/** What a material with the surface called `name` is made with: the surface, and what is asked. */
function surfaced(name: Name, options: Options): Options {
  const surface = baked[name];
  return {
    metalness: 0,
    normalMap: surface.normalMap,
    roughnessMap: surface.finish,
    aoMap: surface.finish,
    ...(surface.map ? { map: surface.map } : {}),
    ...options,
  };
}

/**
 * A material with the surface called `name`. It is the costlier kind only if it asks for a lacquer
 * or a nap.
 */
function over(name: Name, options: Options): MeshStandardMaterial {
  const all = surfaced(name, options);
  return "clearcoat" in all || "sheen" in all
    ? new MeshPhysicalMaterial(all)
    : new MeshStandardMaterial(all);
}

/** One flat colour. For things too small or too hidden for a surface to show. */
export const plain = (
  colour: number,
  roughness = 0.85,
  extra: Options = {},
): MeshStandardMaterial =>
  new MeshStandardMaterial({ color: colour, roughness, metalness: 0, ...extra });

/** A surface that gives off light. `strength` above about 1 is what glows on film. */
export const glow = (colour: number, strength: number): MeshStandardMaterial =>
  new MeshStandardMaterial({
    color: 0x000000,
    emissive: colour,
    emissiveIntensity: strength,
    roughness: 1,
  });

export const metal = (colour: number, roughness = 0.3, extra: Options = {}): MeshStandardMaterial =>
  new MeshStandardMaterial({ color: colour, roughness, metalness: 1, ...extra });

export const plastic = (
  colour: number,
  roughness = 0.6,
  extra: Options = {},
): MeshStandardMaterial => over("plastic", { color: colour, roughness, ...extra });

/** Wood of the colour given, under a satin lacquer. */
export const wood = (colour: number, extra: Options = {}): MeshStandardMaterial =>
  over("wood", { color: colour, roughness: 1, ...extra });

export const plaster = (colour: number, extra: Options = {}): MeshStandardMaterial =>
  over("plaster", { color: colour, roughness: 0.96, ...extra });

export const enamel = (
  colour: number,
  roughness = 0.42,
  extra: Options = {},
): MeshStandardMaterial => over("enamel", { color: colour, roughness, ...extra });

export const laminate = (
  colour: number,
  roughness = 0.5,
  extra: Options = {},
): MeshStandardMaterial => over("laminate", { color: colour, roughness, ...extra });

/**
 * Cloth. Its nap catches light at a glancing angle, which is most of what makes cloth look like
 * cloth.
 */
export function fabric(colour: number, extra: Options = {}): MeshStandardMaterial {
  const nap = new Color(colour).lerp(new Color(0xffffff), 0.35);
  return over("fabric", {
    color: colour,
    roughness: 1,
    sheen: 0.7,
    sheenRoughness: 0.55,
    sheenColor: nap,
    ...extra,
  });
}

/** Rubber with a pebbled grip, printed with `picture`. */
export const rubber = (picture: Texture, extra: Options = {}): MeshStandardMaterial =>
  over("rubber", { map: picture, roughness: 0.9, normalScale: new Vector2(1.4, 1.4), ...extra });

/**
 * A printed sheet: a poster, a photograph, a label. `gloss` is 0 for newsprint and 1 for a magazine
 * cover.
 */
export const printed = (
  picture: Texture | null,
  gloss = 0.5,
  extra: Options = {},
): MeshStandardMaterial =>
  over("paper", {
    ...(picture ? { map: picture } : {}),
    roughness: 0.75 - 0.4 * gloss,
    aoMap: null,
    ...extra,
  });

/** A varnished floor of parquet. Varnish is a second, glassier surface over the wood. */
export const parquet = (): MeshPhysicalMaterial =>
  new MeshPhysicalMaterial(
    surfaced("parquet", {
      roughness: 1,
      clearcoat: 0.8,
      clearcoatRoughness: 0.2,
      clearcoatRoughnessMap: baked.parquet.finish,
      clearcoatNormalMap: baked.parquet.normalMap,
      clearcoatNormalScale: new Vector2(0.5, 0.5),
    }),
  );
