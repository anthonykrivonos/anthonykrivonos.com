/**
 * Draws the sky as the telescope shows it: a round field of it, with the
 * stars where they are and as bright and as coloured as they are, the Milky
 * Way behind them, the roofs of the town under them, and the Sun, the Moon
 * and the planets among them.
 *
 * It is drawn through the room's own WebGL context, straight onto the canvas
 * the room is drawn on, and takes the room's place there while someone has
 * their eye to the telescope. Nothing of three.js is used: this is sent for
 * only when the telescope is, and is the smaller for it.
 *
 * The field is the sky as a lens lays it flat: a circle of the sky is a circle
 * in it, wherever it is, which keeps the Moon round and the constellations
 * their shapes however wide the view. Everything is placed in it the same
 * way: turned from the catalogue's frame to the sky of the place and the
 * moment, lifted by the air if it is near the horizon, turned again to where
 * the telescope points, and laid flat.
 */
import { RAD, direction, glow, temperature, type Mat3, type Vec3 } from "./astro.ts";
import type { Faint, Figures, Stars } from "./catalog.ts";

/** One of the Sun, the Moon and the planets, as it is to be drawn. */
export interface Disc {
  kind: number;
  /** Which way it lies in the sky of the place, as the air shows it. */
  at: Vec3;
  /** How large it looks, from its middle to its edge, in radians; and how bright, in magnitudes. */
  radius: number;
  magnitude: number;
  /**
   * Which way the Sun's light falls on it, and which way its north pole points: both as it is seen,
   * with x to the right, y up and z towards the eye.
   */
  light: Vec3;
  pole: Vec3;
}
/** The kinds of them, as the shader knows them. */
export const KINDS = {
  sun: 0,
  moon: 1,
  mercury: 2,
  venus: 3,
  mars: 4,
  jupiter: 5,
  saturn: 6,
  uranus: 7,
  neptune: 8,
} as const;

/** Everything a frame is drawn from. */
export interface Frame {
  /**
   * The middle of the round field and its radius, in the canvas's own pixels, from its bottom left.
   */
  centre: [number, number];
  radius: number;
  /** How wide the field is, from side to side, in radians. */
  field: number;
  /**
   * The turnings from the catalogue's frame to the sky of the place, and from that to the
   * telescope's view.
   */
  toHorizon: Mat3;
  toView: Mat3;
  /**
   * The faintest star to be shown, in magnitudes; and how far the eye has got used to the dark,
   * from 0 to 1.
   */
  limit: number;
  adapted: number;
  /** Seconds, for whatever flickers. */
  time: number;
  dpr: number;
  /** Where the Sun and the Moon are in the sky of the place, and how much of the Moon is lit. */
  sun: Vec3;
  moon: Vec3;
  moonLit: number;
  /** How open the shutter is, from 0 to 1. */
  iris: number;
  /**
   * How plainly the figures, the better known groups, the leading lines and the grid are drawn,
   * each from 0 to 1.
   */
  figures: number;
  groups: number;
  hops: number;
  grid: number;
  discs: Disc[];
}

/**
 * How the field lays a direction flat: where it falls, in radii of the field, with x to the right
 * and y up. Null behind the telescope.
 */
export function laid(view: Vec3, field: number): [number, number] | null {
  if (view[2] > 0.6) {
    return null;
  }
  const k = 1 / ((1 - view[2]) * Math.tan(field / 4));
  return [view[0] * k, view[1] * k];
}
/** And the direction that falls at a point of the field. */
export function raised(x: number, y: number, field: number): Vec3 {
  const s = Math.tan(field / 4);
  const qx = x * s;
  const qy = y * s;
  const q2 = qx * qx + qy * qy;
  return [(2 * qx) / (1 + q2), (2 * qy) / (1 + q2), -(1 - q2) / (1 + q2)];
}

const HEAD = `#version 300 es
precision highp float;
`;
/** How a direction is placed in the picture, for anything that has corners. */
const PLACING = `
uniform mat3 uToHorizon, uToView;
uniform vec2 uCentre, uRes;
uniform float uRadius, uScale;
/** The air lifts what is near the horizon: by half a degree at it, and by nothing overhead. */
vec3 lifted(vec3 h) {
  float alt = asin(clamp(h.y, -1.0, 1.0)), deg = degrees(alt);
  if (deg < -1.5) return h;
  float seen = alt + radians(1.02 / tan(radians(deg + 10.3 / (deg + 5.11))) / 60.0);
  float c = cos(seen) / max(1e-5, cos(alt));
  return vec3(h.x * c, sin(seen), h.z * c);
}
vec2 placed(vec3 v) { return uCentre + v.xy / ((1.0 - v.z) * uScale) * uRadius; }
vec4 onto(vec2 px) { return vec4(px / uRes * 2.0 - 1.0, 0.0, 1.0); }
`;

const STARS_VERTEX = `${HEAD}${PLACING}
in vec3 aAt;
in float aMag;
in vec3 aColour;
uniform float uLimit, uTime, uDpr, uGain;
out vec4 vColour;
out vec2 vShape;
void main() {
  vec3 h = lifted(uToHorizon * aAt), v = uToView * h;
  float up = max(asin(clamp(h.y, -1.0, 1.0)), 0.0);
  // How much air it is seen through, which dims it and reddens it.
  float air = 1.0 / (sin(up) + 0.50572 * pow(degrees(up) + 6.07995, -1.6364));
  float over = uLimit - (aMag + 0.2 * (air - 1.0));
  float seen = step(0.0, h.y) * step(v.z, 0.6) * smoothstep(-0.7, 0.3, over);
  float seed = fract(sin(float(gl_VertexID) * 12.9898) * 43758.5453);
  // Stars twinkle, the more the lower they are: the air is never still.
  float low = pow(1.0 - clamp(sin(up), 0.0, 1.0), 3.0);
  float twinkle = 1.0 + (0.08 + 0.5 * low) * sin(uTime * (5.0 + 9.0 * seed) + seed * 50.0) * sin(uTime * (3.1 + 7.0 * fract(seed * 7.0)) + seed * 17.0);
  float core = min(8.0, 0.8 + 0.5 * max(over, 0.0)) * uDpr;
  // The brightest have a glow round them, and the cross a telescope's own parts put on a bright point.
  float halo = smoothstep(2.6, 6.5, over);
  float sprite = core * (2.4 + 5.0 * halo);
  gl_PointSize = max(2.0, sprite * 2.0);
  vShape = vec2(core / sprite, halo);
  vec3 reddened = mix(vec3(1.0), vec3(1.0, 0.8, 0.56), clamp((air - 1.0) / 14.0, 0.0, 1.0));
  vColour = vec4(aColour * reddened, clamp(0.3 + 0.34 * over, 0.0, 1.0) * twinkle * seen * uGain);
  gl_Position = seen > 0.0 ? onto(placed(v)) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const STARS_FRAGMENT = `${HEAD}
in vec4 vColour;
in vec2 vShape;
out vec4 o;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = length(q), core = exp(-pow(d / vShape.x, 2.0) * 1.7);
  float glow = vShape.y * (0.2 * exp(-d * 3.4) + 0.14 * (exp(-abs(q.x) * 46.0) + exp(-abs(q.y) * 46.0)) * exp(-d * 2.6));
  float light = (core + glow) * vColour.a * smoothstep(1.0, 0.75, d);
  // The middle of a bright star is white: it is too bright for its colour to be seen there.
  o = vec4(mix(vColour.rgb, vec3(1.0), core * 0.5) * light, light);
}`;

const LINES_VERTEX = `${HEAD}${PLACING}
in vec3 aFrom, aTo;
in float aKind;
uniform float uWidth;
uniform vec3 uShown;
out vec2 vLine;
void main() {
  vec3 ha = lifted(uToHorizon * aFrom), hb = lifted(uToHorizon * aTo), va = uToView * ha, vb = uToView * hb;
  vec2 pa = placed(va), pb = placed(vb), along = pb - pa;
  float span = length(along);
  vec2 across = span > 1e-4 ? vec2(-along.y, along.x) / span : vec2(0.0);
  // Two triangles to a line: its corners are told apart by their numbers.
  int corner = gl_VertexID;
  float end = corner == 1 || corner == 2 || corner == 4 ? 1.0 : 0.0, side = corner == 2 || corner == 4 || corner == 5 ? 1.0 : -1.0;
  float shown = aKind < 0.5 ? uShown.x : aKind < 1.5 ? uShown.y : uShown.z;
  float seen = step(max(va.z, vb.z), 0.3) * step(-0.01, min(ha.y, hb.y)) * step(0.004, shown);
  vLine = vec2(side, shown);
  gl_Position = seen > 0.0 ? onto(mix(pa, pb, end) + across * side * uWidth) : vec4(2.0, 2.0, 2.0, 1.0);
}`;
const LINES_FRAGMENT = `${HEAD}
in vec2 vLine;
uniform vec3 uTint;
out vec4 o;
void main() {
  float light = vLine.y * smoothstep(1.0, 0.15, abs(vLine.x));
  o = vec4(uTint * light, light);
}`;

const WHOLE_VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** What is behind the stars: the dark, the Milky Way, whatever daylight there is, and the town. */
const BACK_FRAGMENT = `${HEAD}
uniform mat3 uFromView, uToSky;
uniform vec2 uCentre;
uniform float uRadius, uScale, uTime, uGrid, uMilkyOn, uAdapted;
uniform vec2 uGridStep;
uniform vec3 uSun;
uniform vec4 uMoon;
uniform sampler2D uMilky;
out vec4 o;
float hash(float n) { return fract(sin(n) * 43758.5453); }
/** How high the town stands against the sky, in degrees, whichever way is looked: houses, their roofs and their chimneys. */
float roofs(float az) {
  float a = degrees(az) + 720.0, top = 0.8 + 0.25 * sin(a * 0.21) + 0.15 * sin(a * 0.57 + 1.3);
  for (int row = 0; row < 2; row++) {
    float wide = row == 0 ? 5.0 : 2.3, id = floor(a / wide) + float(row) * 131.0, f = fract(a / wide);
    float w = 0.34 + 0.5 * hash(id * 1.7), tall = row == 0 ? 1.1 + 2.3 * hash(id * 3.1) : 0.7 + 1.4 * hash(id * 5.3);
    float inside = step(abs(f - 0.5), w * 0.5);
    float pitch = hash(id * 7.7) > 0.45 ? (1.0 - abs(f - 0.5) / (w * 0.5)) * wide * 0.16 : 0.0;
    float stack = 0.5 + (hash(id * 9.1) - 0.5) * w * 0.55;
    top = max(top, inside * (tall + pitch));
    top = max(top, inside * step(abs(f - stack), 0.045) * step(0.55, hash(id * 2.3)) * (tall + pitch * 0.6 + 0.55));
  }
  return top;
}
void main() {
  vec2 q = (gl_FragCoord.xy - uCentre) / uRadius * uScale;
  float q2 = dot(q, q);
  vec3 h = uFromView * (vec3(2.0 * q, -(1.0 - q2)) / (1.0 + q2));
  float alt = asin(clamp(h.y, -1.0, 1.0)), az = atan(h.x, -h.z), up = max(alt, 0.0);
  float air = 1.0 / (sin(up) + 0.50572 * pow(degrees(up) + 6.07995, -1.6364));
  float low = exp(-up * 5.5);

  // The night: a blue that is nearly black overhead, and paler over the town, whose lamps light the air above it.
  vec3 colour = vec3(0.011, 0.016, 0.034) + vec3(0.036, 0.03, 0.026) * low;
  // The Sun, below the horizon or above it: twilight on its side of the sky, and then day.
  float sun = asin(clamp(uSun.y, -1.0, 1.0));
  float dusk = smoothstep(radians(-18.0), radians(-3.0), sun), day = smoothstep(radians(-5.0), radians(3.0), sun);
  float towards = max(0.0, dot(normalize(vec3(h.x, 0.0, h.z) + 1e-5), normalize(vec3(uSun.x, 0.0, uSun.z) + 1e-5)));
  vec3 over = mix(vec3(0.012, 0.022, 0.065), vec3(0.09, 0.2, 0.5), smoothstep(radians(-12.0), radians(-1.0), sun));
  vec3 rim = mix(over * 1.6, vec3(0.95, 0.45, 0.17), pow(towards, 3.0) * 0.85);
  colour = mix(colour, mix(over, rim, low), dusk);
  colour = mix(colour, mix(vec3(0.2, 0.44, 0.9), vec3(0.62, 0.78, 0.96), low), day);
  // The Moon lights the air round it.
  float near = max(0.0, dot(h, uMoon.xyz));
  colour += vec3(0.05, 0.062, 0.085) * uMoon.w * step(0.0, uMoon.y) * (pow(near, 24.0) * 1.2 + pow(near, 3.0) * 0.16 + 0.05) * (1.0 - day);

  // The Milky Way: the light of the stars that are too faint and too many to draw. The air dims it, and daylight drowns it.
  vec3 s = uToSky * h;
  vec2 uv = vec2(0.5 - atan(s.y, s.x) / 6.2831853, 0.5 - asin(clamp(s.z, -1.0, 1.0)) / 3.14159265);
  // The map of it is not dark where the sky is: what it has there is taken from it, and the rest is the Milky Way.
  vec3 milky = max(textureLod(uMilky, uv, 1.0).rgb - 0.13, 0.0) / 0.87;
  float clear = (1.0 - dusk) * exp(-0.3 * (air - 1.0)) * (1.0 - 0.6 * uMoon.w * step(0.0, uMoon.y)) * uMilkyOn * uAdapted;
  colour += pow(milky, vec3(1.4)) * vec3(0.9, 0.96, 1.1) * 0.75 * clear;

  // The lines the sky is measured by: every hour round it, and every ten degrees up it, or closer when the view is.
  if (uGrid > 0.0) {
    float ra = atan(s.y, s.x), dec = asin(clamp(s.z, -1.0, 1.0));
    float about = sin(ra * 3.14159265 / uGridStep.x), upward = dec / uGridStep.y;
    float line = max((1.0 - smoothstep(0.0, 1.3, abs(about) / fwidth(about))) * step(abs(dec), radians(86.0)), 1.0 - smoothstep(0.0, 1.3, abs(fract(upward + 0.5) - 0.5) / fwidth(upward)));
    colour += vec3(0.16, 0.26, 0.4) * line * uGrid * 0.55 * step(0.0, alt);
  }

  // The town: its roofs against the sky, and a window lit here and there.
  float deg = degrees(alt), top = roofs(az), edge = fwidth(deg) * 0.75;
  float ground = 1.0 - smoothstep(top - edge, top + edge, deg);
  vec3 dark = mix(vec3(0.0065, 0.007, 0.0095), vec3(0.05, 0.06, 0.08), day);
  vec2 pane = vec2(degrees(az) * 2.6, deg * 3.1), cell = floor(pane), within = fract(pane);
  float lit = step(0.93, hash(cell.x * 13.7 + cell.y * 71.3)) * step(0.25, within.x) * step(within.x, 0.7) * step(0.3, within.y) * step(within.y, 0.8) * step(0.35, deg) * step(deg, top - 0.35);
  dark += vec3(1.0, 0.72, 0.36) * lit * 0.34 * (1.0 - day);
  colour = mix(colour, dark, ground);
  // So little light has few shades to be drawn in. A grain finer than can be seen stands in for the ones between.
  colour += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  o = vec4(colour, 1.0);
}`;

/**
 * What is in front of them: the edge of the field, the dark of the eyepiece round it, and the
 * shutter's blades.
 */
const FRONT_FRAGMENT = `${HEAD}
uniform vec2 uCentre;
uniform float uRadius, uIris;
out vec4 o;
float hash(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  vec2 d = gl_FragCoord.xy - uCentre;
  float r = length(d) / uRadius, soft = 1.5 / uRadius;
  // A lens is darker towards its edge.
  vec3 colour = vec3(0.0);
  float cover = 0.5 * smoothstep(0.6, 1.0, r) * smoothstep(0.6, 1.0, r);
  // The shutter: eight blades, which turn as they draw back.
  if (uIris < 0.999) {
    float blades = 8.0, part = 6.2831853 / blades, phi = atan(d.y, d.x) + (1.0 - uIris) * 1.1;
    float within = mod(phi, part), reach = uIris * 1.16 * cos(part * 0.5) / cos(within - part * 0.5);
    float past = r - reach, blade = smoothstep(-soft, soft, past);
    float which = floor(phi / part);
    // Blued steel, each blade catching what light there is a little differently, with a bright edge where it is cut.
    vec3 steel = vec3(0.022, 0.024, 0.03) * (0.75 + 0.6 * hash(which + 3.0)) * (0.7 + 0.5 * within / part) + vec3(0.11, 0.12, 0.14) * exp(-max(past, 0.0) * uRadius / 2.2) * uIris;
    colour = mix(colour, steel, blade);
    cover = max(cover, blade);
  }
  // Outside the field there is the inside of the eyepiece, which is black, with a thread of light where the field ends.
  float outside = smoothstep(1.0 - soft, 1.0 + soft, r);
  vec3 barrel = vec3(0.03, 0.033, 0.04) * exp(-max(r - 1.0, 0.0) * 30.0) + vec3(0.004, 0.004, 0.005);
  colour = mix(colour, barrel, outside);
  o = vec4(colour, max(cover, outside));
}`;

const DISC_VERTEX = `${HEAD}
uniform vec2 uAt, uRes;
uniform float uHalf;
out vec2 vAcross;
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  // One triangle, large enough to hold a square.
  vAcross = corner * 2.0 + 1.0;
  gl_Position = vec4((uAt + vAcross * uHalf) / uRes * 2.0 - 1.0, 0.0, 1.0);
}`;
/**
 * The Sun, the Moon or a planet: a point with a glow while it is small, and a lit ball once it can
 * be seen to be one.
 */
const DISC_FRAGMENT = `${HEAD}
in vec2 vAcross;
uniform int uKind;
uniform float uHalf, uSize, uPoint, uBright, uDay;
uniform vec3 uLight, uPole, uColour;
uniform sampler2D uFace;
uniform float uFaceOn;
out vec4 o;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float cloud(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), u.x), u.y);
}
void main() {
  vec2 px = vAcross * uHalf;
  float far = length(px);
  // As a point: the same light a star is, but steady. Planets do not twinkle.
  float core = exp(-pow(far / uPoint, 2.0) * 1.7), halo = 0.2 * exp(-far / (uPoint * 1.9)) + 0.1 * (exp(-abs(px.x) / uPoint * 3.0) + exp(-abs(px.y) / uPoint * 3.0)) * exp(-far / (uPoint * 2.4));
  vec3 point = mix(uColour, vec3(1.0), core * 0.5) * (core + halo * step(2.5, uPoint)) * uBright;
  if (uSize < 1.2) { float light = max(point.r, max(point.g, point.b)); o = vec4(point, light); return; }

  // As a ball: where on it this is, which way that faces, and how the Sun's light falls there.
  vec2 p = px / uSize;
  float r = length(p), edge = 1.0 - smoothstep(1.0 - 1.4 / uSize, 1.0 + 0.2 / uSize, r);
  vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r * r)));
  vec3 east = normalize(cross(uPole, vec3(0.0, 0.0, 1.0)) + 1e-5), front = cross(east, uPole);
  float lat = asin(clamp(dot(n, uPole), -1.0, 1.0)), lon = atan(dot(n, east), dot(n, front));
  float lit = dot(n, uLight);
  vec3 face = uColour;
  float shade = smoothstep(-0.02, 0.2, lit) * (0.35 + 0.65 * pow(max(lit, 0.0), 0.6));
  if (uKind == 0) { face = mix(vec3(1.0, 0.72, 0.36), vec3(1.0, 0.97, 0.9), pow(n.z, 0.45)); shade = 1.0; }
  else if (uKind == 1) {
    // The Moon keeps one face to the Earth: this is a picture of it. Its dark part is lit a little by the Earth.
    vec3 seas = vec3(0.62, 0.61, 0.6) * (0.75 + 0.3 * cloud(vec2(lon, lat) * 3.0));
    face = mix(seas, texture(uFace, vec2(0.5 + lon / 6.2831853, 0.5 - lat / 3.14159265)).rgb * 1.5, uFaceOn);
    shade = smoothstep(-0.03, 0.12, lit) * (0.25 + 0.75 * pow(max(lit, 0.0), 0.45)) + 0.018;
  } else if (uKind == 4) {
    face = mix(face, face * vec3(0.55, 0.42, 0.4), smoothstep(0.45, 0.7, cloud(vec2(lon * 1.6, lat * 3.0) + 4.0)) * 0.7);
    face = mix(face, vec3(0.95, 0.94, 0.92), smoothstep(1.28, 1.36, abs(lat)));
  } else if (uKind == 5) {
    float belt = sin(lat * 13.0 + 0.4 * sin(lon * 3.0 + lat * 9.0)) * 0.5 + 0.5;
    face = mix(vec3(0.72, 0.56, 0.42), vec3(0.94, 0.89, 0.8), smoothstep(0.25, 0.75, belt)) * (1.0 - 0.12 * abs(sin(lat)));
  } else if (uKind == 6) {
    face = mix(vec3(0.8, 0.7, 0.5), vec3(0.93, 0.86, 0.68), smoothstep(0.3, 0.7, sin(lat * 9.0) * 0.5 + 0.5));
  }
  // Round planets are dimmer towards their edges.
  if (uKind >= 2) shade *= 0.55 + 0.45 * pow(n.z, 0.5);
  vec4 ball = vec4(face * shade, 1.0) * edge;
  // By day the air in front of it is as bright as the sky, and whatever of a ball is dark is lost in that: only
  // its lit part is seen, pale against the blue. By night its dark part hides the stars behind it.
  ball.a = mix(ball.a, min(ball.a, smoothstep(0.02, 0.4, max(ball.r, max(ball.g, ball.b)))), uDay);

  // Saturn's rings: where the line of sight meets the plane they lie in, and whether the planet is in the way.
  vec4 rings = vec4(0.0);
  if (uKind == 6 && abs(uPole.z) > 0.004) {
    float depth = -(uPole.x * p.x + uPole.y * p.y) / uPole.z, out_ = length(vec3(p, depth));
    float band = smoothstep(1.22, 1.26, out_) * (1.0 - smoothstep(2.25, 2.29, out_));
    float thick = mix(0.25, 1.0, smoothstep(1.5, 1.55, out_)) * (1.0 - 0.85 * smoothstep(1.93, 1.96, out_) * (1.0 - smoothstep(2.01, 2.04, out_)));
    float hidden = step(r, 1.0) * step(depth, 0.0);
    rings = vec4(vec3(0.86, 0.79, 0.62) * (0.85 + 0.15 * sin(out_ * 60.0)), 1.0) * band * thick * 0.9 * (1.0 - hidden);
  }
  vec4 seen = uKind == 6 ? vec4(mix(ball.rgb, rings.rgb, rings.a * step(r, 1.0)), max(ball.a, rings.a)) : ball;
  if (uKind == 6 && r > 1.0) seen = rings;
  // And the glow a bright thing has round it in a telescope: which is gone by the edge of what is drawn of it, and
  // is not seen at all against a daylit sky.
  float around = uBright * 0.16 * exp(-max(far - uSize, 0.0) / (uSize * 0.55 + 3.0)) * (1.0 - smoothstep(0.55, 1.0, far / uHalf)) * (1.0 - uDay);
  o = vec4(seen.rgb + uColour * around * (1.0 - seen.a), max(seen.a, around));
}`;

/** The colour each of the wanderers is, as a point of light or a small ball. */
const TINTS: Vec3[] = [
  [1, 0.96, 0.86],
  [0.96, 0.95, 0.92],
  [0.82, 0.78, 0.74],
  [1, 0.97, 0.88],
  [1, 0.62, 0.38],
  [0.98, 0.9, 0.76],
  [0.96, 0.87, 0.66],
  [0.66, 0.9, 0.94],
  [0.48, 0.62, 1],
];

type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Program {
  program: WebGLProgram;
  at: Uniforms;
}

/** A turning as a shader takes it: by columns. */
const columns = (m: Mat3) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
const turnedBack = (m: Mat3) => [m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]];

export class View {
  private readonly programs: Record<"stars" | "lines" | "back" | "front" | "disc", Program>;
  private readonly bright: {
    vao: WebGLVertexArrayObject;
    at: WebGLBuffer;
    count: number;
    magnitudes: Float32Array;
  };
  private faint: { vao: WebGLVertexArrayObject; count: number; magnitudes: Float32Array } | null =
    null;
  private readonly lines: { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number };
  private readonly whole: WebGLVertexArrayObject;
  private readonly milky: WebGLTexture;
  private readonly hasMilky: boolean = false;
  private face: WebGLTexture;
  private hasFace = false;
  private year = NaN;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly stars: Stars,
    private readonly figures: Figures,
    milkyway: TexImageSource | null,
  ) {
    this.programs = {
      stars: this.program(STARS_VERTEX, STARS_FRAGMENT, [
        "uToHorizon",
        "uToView",
        "uCentre",
        "uRes",
        "uRadius",
        "uScale",
        "uLimit",
        "uTime",
        "uDpr",
        "uGain",
      ]),
      lines: this.program(LINES_VERTEX, LINES_FRAGMENT, [
        "uToHorizon",
        "uToView",
        "uCentre",
        "uRes",
        "uRadius",
        "uScale",
        "uWidth",
        "uShown",
        "uTint",
      ]),
      back: this.program(WHOLE_VERTEX, BACK_FRAGMENT, [
        "uFromView",
        "uToSky",
        "uCentre",
        "uRadius",
        "uScale",
        "uTime",
        "uGrid",
        "uGridStep",
        "uMilkyOn",
        "uAdapted",
        "uSun",
        "uMoon",
        "uMilky",
      ]),
      front: this.program(WHOLE_VERTEX, FRONT_FRAGMENT, ["uCentre", "uRadius", "uIris"]),
      disc: this.program(DISC_VERTEX, DISC_FRAGMENT, [
        "uAt",
        "uRes",
        "uHalf",
        "uKind",
        "uSize",
        "uPoint",
        "uBright",
        "uLight",
        "uPole",
        "uColour",
        "uFace",
        "uFaceOn",
        "uDay",
      ]),
    };
    this.whole = gl.createVertexArray()!;
    this.milky = this.texture(milkyway, true);
    this.hasMilky = !!milkyway;
    this.face = this.texture(null, false);

    // The stars an eye can see: where each is, how bright, and what colour.
    const colours = new Uint8Array(stars.count * 3);
    for (let i = 0; i < stars.count; i++) {
      colours.set(tint(stars.colour[i]!), i * 3);
    }
    const at = gl.createBuffer();
    this.bright = {
      vao: this.points(at, stars.magnitude, colours),
      at,
      count: stars.count,
      magnitudes: stars.magnitude,
    };
    this.lines = { vao: gl.createVertexArray(), buffer: gl.createBuffer(), count: 0 };
    gl.bindVertexArray(this.lines.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lines.buffer);
    const { program } = this.programs.lines;
    [
      ["aFrom", 3, 0],
      ["aTo", 3, 12],
      ["aKind", 1, 24],
    ].forEach(([name, size, offset]) => {
      const where = gl.getAttribLocation(program, name as string);
      gl.enableVertexAttribArray(where);
      gl.vertexAttribPointer(where, size as number, gl.FLOAT, false, 28, offset as number);
      gl.vertexAttribDivisor(where, 1);
    });
    gl.bindVertexArray(null);
    this.epoch(2000);
  }

  private program(vertex: string, fragment: string, uniforms: string[]): Program {
    const gl = this.gl;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader) ?? "A shader of the sky's would not compile");
      }
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "A program of the sky's would not link");
    }
    return {
      program,
      at: Object.fromEntries(uniforms.map((name) => [name, gl.getUniformLocation(program, name)])),
    };
  }

  private texture(picture: TexImageSource | null, round: boolean): WebGLTexture {
    const gl = this.gl;
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (picture) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    } else {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([0, 0, 0, 255]),
      );
    }
    // Kept at smaller sizes as well, so that it can be drawn softly: it is a glow, and its own
    // grain is not to show.
    if (picture && round) {
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      picture && round ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    // Round the sky it meets itself; up and down it does not.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, round ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return texture;
  }

  /** A set of points: where each is, which is filled in later, and its brightness and colour. */
  private points(
    at: WebGLBuffer,
    magnitudes: Float32Array,
    colours: Uint8Array,
  ): WebGLVertexArrayObject {
    const gl = this.gl;
    const { program } = this.programs.stars;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const given = (
      name: string,
      data: AllowSharedBufferSource | null,
      size: number,
      type: number,
      normalised: boolean,
      buffer = gl.createBuffer(),
    ) => {
      const where = gl.getAttribLocation(program, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      if (data) {
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      }
      gl.enableVertexAttribArray(where);
      gl.vertexAttribPointer(where, size, type, normalised, 0, 0);
    };
    given("aAt", null, 3, gl.FLOAT, false, at);
    given("aMag", magnitudes, 1, gl.FLOAT, false);
    given("aColour", colours, 3, gl.UNSIGNED_BYTE, true);
    gl.bindVertexArray(null);
    return vao;
  }

  /**
   * Puts the stars where they are in a given year. They are not fixed: each drifts its own way, the
   * nearest fastest, and a few have gone the width of the Moon since they were first mapped. The
   * figures go with them.
   */
  epoch(year: number): void {
    if (Math.abs(year - this.year) < 2) {
      return;
    }
    this.year = year;
    const gl = this.gl;
    const { stars } = this;
    const since = year - 2000;
    const at = new Float32Array(stars.count * 3);
    for (let i = 0; i < stars.count; i++) {
      const dec = stars.dec[i]! + stars.north[i]! * since;
      at.set(
        direction(stars.ra[i]! + (stars.east[i]! * since) / Math.max(0.01, Math.cos(dec)), dec),
        i * 3,
      );
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bright.at);
    gl.bufferData(gl.ARRAY_BUFFER, at, gl.STATIC_DRAW);

    // The lines, each cut into pieces short enough to lie along the curve of the sky, and stopping
    // short of the stars they join.
    const pieces: number[] = [];
    const star = (index: number): Vec3 => [at[index * 3]!, at[index * 3 + 1]!, at[index * 3 + 2]!];
    const drawn = (lines: number[][], kind: number) => {
      for (const line of lines) {
        for (let i = 1; i < line.length; i++) {
          const a = star(line[i - 1]!);
          const b = star(line[i]!);
          const angle = Math.acos(
            Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])),
          );
          if (angle < 1e-4) {
            continue;
          }
          const short = Math.min(0.0065, angle * 0.22);
          const parts = Math.max(1, Math.ceil(angle / (3 * RAD)));
          const along = (t: number): Vec3 => {
            const p = short + (angle - 2 * short) * t;
            const ka = Math.sin(angle - p) / Math.sin(angle);
            const kb = Math.sin(p) / Math.sin(angle);
            return [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
          };
          for (let part = 0; part < parts; part++) {
            pieces.push(...along(part / parts), ...along((part + 1) / parts), kind);
          }
        }
      }
    };
    for (const figure of this.figures.constellations) {
      drawn(figure.lines, 0);
    }
    for (const figure of this.figures.asterisms) {
      drawn(figure.lines, 1);
    }
    drawn(this.figures.hops, 2);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lines.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pieces), gl.STATIC_DRAW);
    this.lines.count = pieces.length / 7;
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /** Takes in the stars a telescope adds, when they have arrived. */
  add(faint: Faint): void {
    const gl = this.gl;
    const at = new Float32Array(faint.count * 3);
    const colours = new Uint8Array(faint.count * 3);
    for (let i = 0; i < faint.count; i++) {
      at.set(direction(faint.ra[i]!, faint.dec[i]!), i * 3);
      colours.set(tint(faint.colour[i]!), i * 3);
    }
    const buffer = gl.createBuffer();
    const vao = this.points(buffer, faint.magnitude, colours);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, at, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.faint = { vao, count: faint.count, magnitudes: faint.magnitude };
  }

  /** Takes in the picture of the Moon's face. */
  moon(picture: TexImageSource): void {
    const gl = this.gl;
    gl.deleteTexture(this.face);
    this.face = this.texture(picture, true);
    this.hasFace = true;
  }

  draw(frame: Frame): void {
    const gl = this.gl;
    const { programs } = this;
    const { width, height } = gl.canvas;
    const scale = Math.tan(frame.field / 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    for (const off of [gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.BLEND]) {
      gl.disable(off);
    }
    gl.colorMask(true, true, true, true);
    gl.depthMask(false);

    const placing = ({ at }: Program) => {
      gl.uniformMatrix3fv(at.uToHorizon!, false, columns(frame.toHorizon));
      gl.uniformMatrix3fv(at.uToView!, false, columns(frame.toView));
      gl.uniform2f(at.uCentre!, frame.centre[0], frame.centre[1]);
      gl.uniform2f(at.uRes!, width, height);
      gl.uniform1f(at.uRadius!, frame.radius);
      gl.uniform1f(at.uScale!, scale);
    };

    // Behind everything.
    const back = programs.back;
    gl.useProgram(back.program);
    gl.bindVertexArray(this.whole);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.milky);
    gl.uniform1i(back.at.uMilky!, 0);
    // The ways back: from the view to the sky of the place, and from that to the catalogue's frame.
    gl.uniformMatrix3fv(back.at.uFromView!, false, turnedBack(frame.toView));
    gl.uniformMatrix3fv(back.at.uToSky!, false, turnedBack(frame.toHorizon));
    gl.uniform2f(back.at.uCentre!, frame.centre[0], frame.centre[1]);
    gl.uniform1f(back.at.uRadius!, frame.radius);
    gl.uniform1f(back.at.uScale!, scale);
    gl.uniform1f(back.at.uTime!, frame.time);
    gl.uniform1f(back.at.uGrid!, frame.grid);
    // The grid is closer the narrower the view.
    const fine =
      frame.field < 6 * RAD
        ? [RAD * 1.25, RAD]
        : frame.field < 22 * RAD
          ? [RAD * 5, RAD * 5]
          : [RAD * 15, RAD * 10];
    gl.uniform2f(back.at.uGridStep!, fine[0]!, fine[1]!);
    gl.uniform1f(back.at.uMilkyOn!, this.hasMilky ? 1 : 0);
    gl.uniform1f(back.at.uAdapted!, frame.adapted);
    gl.uniform3f(back.at.uSun!, ...frame.sun);
    gl.uniform4f(back.at.uMoon!, ...frame.moon, frame.moonLit);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // What is light adds to what is behind it.
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);
    if (this.lines.count && frame.figures + frame.groups + frame.hops > 0.004) {
      const lines = programs.lines;
      gl.useProgram(lines.program);
      placing(lines);
      gl.uniform1f(lines.at.uWidth!, 1.1 * frame.dpr);
      gl.uniform3f(lines.at.uShown!, frame.figures * 0.34, frame.groups * 0.5, frame.hops * 0.5);
      gl.uniform3f(lines.at.uTint!, 0.42, 0.6, 0.9);
      gl.bindVertexArray(this.lines.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.lines.count);
    }

    const stars = programs.stars;
    gl.useProgram(stars.program);
    placing(stars);
    gl.uniform1f(stars.at.uLimit!, frame.limit);
    gl.uniform1f(stars.at.uTime!, frame.time);
    gl.uniform1f(stars.at.uDpr!, frame.dpr);
    gl.uniform1f(stars.at.uGain!, 1);
    // They are kept brightest first, so those too faint to show are simply not drawn.
    const upTo = (magnitudes: Float32Array, count: number) => {
      let low = 0;
      let high = count;
      while (low < high) {
        const mid = (low + high) >> 1;
        if (magnitudes[mid]! <= frame.limit + 0.75) {
          low = mid + 1;
        } else {
          high = mid;
        }
      }
      return low;
    };
    gl.bindVertexArray(this.bright.vao);
    gl.drawArrays(gl.POINTS, 0, upTo(this.bright.magnitudes, this.bright.count));
    if (this.faint && frame.limit > this.faint.magnitudes[0]! - 0.75) {
      gl.bindVertexArray(this.faint.vao);
      gl.drawArrays(gl.POINTS, 0, upTo(this.faint.magnitudes, this.faint.count));
    }

    // The Sun, the Moon and the planets, each over what is behind it.
    const disc = programs.disc;
    gl.useProgram(disc.program);
    gl.bindVertexArray(this.whole);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.face);
    gl.uniform1i(disc.at.uFace!, 0);
    gl.uniform1f(disc.at.uFaceOn!, this.hasFace ? 1 : 0);
    gl.uniform2f(disc.at.uRes!, width, height);
    // How light the sky is: dark with the Sun twelve degrees down, and by four degrees down as
    // light, for this, as it gets.
    const risen = Math.min(
      1,
      Math.max(
        0,
        (Math.asin(Math.min(1, Math.max(-1, frame.sun[1]))) + (12 * Math.PI) / 180) /
          ((8 * Math.PI) / 180),
      ),
    );
    gl.uniform1f(disc.at.uDay!, risen * risen * (3 - 2 * risen));
    const perRadian = frame.radius / (2 * scale);
    for (const body of frame.discs) {
      const view: Vec3 = [
        frame.toView[0] * body.at[0] + frame.toView[1] * body.at[1] + frame.toView[2] * body.at[2],
        frame.toView[3] * body.at[0] + frame.toView[4] * body.at[1] + frame.toView[5] * body.at[2],
        frame.toView[6] * body.at[0] + frame.toView[7] * body.at[1] + frame.toView[8] * body.at[2],
      ];
      const flat = laid(view, frame.field);
      if (!flat || body.at[1] < -0.02) {
        continue;
      }
      // How large it is drawn: larger away from the middle of the field, as everything is.
      const size = body.radius * perRadian * (2 / (1 - view[2]));
      const over = frame.limit - body.magnitude;
      const point = Math.min(9, 0.8 + 0.5 * Math.max(over, 0)) * frame.dpr;
      if (over < -1) {
        continue;
      }
      const half = Math.max(
        size * (body.kind === KINDS.saturn ? 2.5 : 1.25) + (size > 1.2 ? 10 * frame.dpr : 0),
        point * 8,
      );
      gl.uniform2f(
        disc.at.uAt!,
        frame.centre[0] + flat[0] * frame.radius,
        frame.centre[1] + flat[1] * frame.radius,
      );
      gl.uniform1f(disc.at.uHalf!, half);
      gl.uniform1i(disc.at.uKind!, body.kind);
      gl.uniform1f(disc.at.uSize!, size);
      gl.uniform1f(disc.at.uPoint!, point);
      gl.uniform1f(disc.at.uBright!, Math.min(1, Math.max(0, 0.3 + 0.34 * over)));
      gl.uniform3f(disc.at.uLight!, ...body.light);
      gl.uniform3f(disc.at.uPole!, ...body.pole);
      gl.uniform3f(disc.at.uColour!, ...TINTS[body.kind]!);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // And in front of everything.
    const front = programs.front;
    gl.useProgram(front.program);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform2f(front.at.uCentre!, frame.centre[0], frame.centre[1]);
    gl.uniform1f(front.at.uRadius!, frame.radius);
    gl.uniform1f(front.at.uIris!, frame.iris);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.useProgram(null);
  }
}

/**
 * The colour of a star, as three bytes, from how much brighter it is in yellow light than in blue:
 * or of an ordinary star, if that is not known.
 */
function tint(colour: number): [number, number, number] {
  const [r, g, b] = glow(
    temperature(Number.isNaN(colour) ? 0.6 : Math.max(-0.4, Math.min(2, colour))),
  );
  // A little more of it than there is: a star's colour is faint to the eye, and fainter on a
  // screen.
  const deepen = (value: number) =>
    Math.round(255 * Math.min(1, Math.max(0, 1 - (1 - value) * 1.35)));
  return [deepen(r), deepen(g), deepen(b)];
}
