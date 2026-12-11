import { invert, type Mat3, type Pose } from "./camera.ts";
import type { DeskLayout } from "./layout.ts";
import { MONITOR } from "./monitor.ts";
import type { Raster } from "./raster.ts";
import type { Tube } from "./tube.ts";
import type { ElementGL } from "./types.ts";

const VERTEX = `#version 300 es
void main() {
  // One triangle that covers the viewport.
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * Draws the desktop texture onto the monitor's picture tube, over the room,
 * which has been drawn underneath. On the page itself (u_exact) texels are
 * copied one to one. Further out the CRT treatment fades in: bowed edges,
 * scanlines, vignette and a little glare.
 *
 * It covers only the glass. It works out which pixels see the glass through
 * the bezel's opening, so the picture is hidden behind the bezel when seen at
 * an angle, and it darkens the room towards the corners of the view.
 *
 * With the display off it covers nothing: the glass is then the room's own,
 * and is seen as the room has drawn it (see `monitor` in scene/desk.ts).
 */
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform mat3 u_inv;        // device px (top-left origin) -> desktop px on the glass
uniform mat3 u_invLip;     // the same, on the plane of the bezel's opening
uniform vec2 u_res;        // canvas size, device px
uniform vec2 u_desk;       // desktop size
uniform vec4 u_rect;       // desktop rectangle held in the texture
uniform ivec2 u_origin;    // device px of texel (0, 0) when exact
uniform int u_exact;
uniform float u_fx;        // CRT strength, 0..1
uniform vec2 u_glass;      // glass beyond the picture, and its corner radius
uniform vec2 u_open;       // bezel opening beyond the picture, and its corner radius
uniform vec3 u_glow;       // the page's colour, spilling onto the bezel
uniform int u_gone;        // the glass is nowhere in the view: only the room is darkened
uniform vec4 u_tube;       // the picture as the tube has it: how wide and tall, how bright, and how far run to white
out vec4 o;

float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
  vec2 frag = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y);
  vec2 v = (frag / u_res - 0.5) * vec2(1.0, 0.92);
  float vignette = 1.0 - 0.42 * u_fx * smoothstep(0.35, 0.95, length(v) * 1.35);
  if (u_gone == 1) {
    o = vec4(0.0, 0.0, 0.0, vignette);
    return;
  }
  if (u_exact == 1) {
    ivec2 t = ivec2(floor(frag)) - u_origin;
    ivec2 size = textureSize(u_tex, 0);
    if (t.x >= 0 && t.y >= 0 && t.x < size.x && t.y < size.y) {
      o = vec4(texelFetch(u_tex, t, 0).rgb, 1.0);
      return;
    }
  }

  vec3 q = u_inv * vec3(frag, 1.0);
  vec2 p = q.xy / q.z;
  vec2 half_ = u_desk * 0.5;
  // How much of the glass a pixel takes in. Seen edge on, or from beside it, there is a line across the view
  // where the glass's own plane runs off to nowhere, and a pixel there takes in more than all of it: which is
  // not let pass for the edge of the glass being near.
  float wide = 0.25 * max(u_desk.x, u_desk.y);
  float aa = min(wide, 0.5 * max(fwidth(p.x), fwidth(p.y)));
  vec2 c = (p - half_) / half_;

  // Bow the picture's edges without moving its middle, so links stay where
  // the browser's hit-testing expects them.
  vec2 cw = c * (1.0 + 0.022 * u_fx * c.yx * c.yx);
  vec2 pw = cw * half_ + half_;
  float corner = u_desk.x * 0.02 * u_fx;
  float tube = box(pw - half_, half_, corner);

  // A tube that is going out, or coming on, draws its picture smaller than the glass, or larger, about its middle.
  vec2 pt = (pw - half_) / u_tube.xy + half_;
  vec2 inside = min(pt, u_desk - pt) * u_tube.xy;
  float drawn = clamp(min(inside.x, inside.y) / max(2.0 * aa, 1e-3) + 0.5, 0.0, 1.0);
  vec3 picture = texture(u_tex, (pt - u_rect.xy) / u_rect.zw).rgb;
  picture = mix(picture, vec3(1.0), u_tube.w) * u_tube.z * drawn;
  // Where the tube draws no picture, the glass is seen for what it is: dark, with the room's light on it, as the
  // room has drawn it underneath. How far this covers that: wholly where there is picture, and round it only as
  // far as the picture is still all there, which it is less and less as it falls in, and more and more as it comes up.
  float lit = min(1.0, u_tube.z);
  float shown = lit * max(drawn, clamp(min(u_tube.x, u_tube.y), 0.0, 1.0));
  float pitch = u_desk.y / 262.0;
  float line = 0.5 + 0.5 * cos(6.2831853 * pw.y / pitch);
  picture *= 1.0 - 0.13 * u_fx * smoothstep(2.0, 3.5, pitch / max(fwidth(p.y), 1e-6)) * (1.0 - line);
  picture *= 1.0 - 0.24 * u_fx * pow(clamp(dot(c, c) * 0.5, 0.0, 1.0), 1.6);
  picture += 0.06 * u_fx * shown * pow(max(0.0, 1.0 - length((c - vec2(-0.55, -0.62)) * vec2(0.85, 1.35))), 2.0);

  vec3 ql = u_invLip * vec3(frag, 1.0);
  vec2 pl = ql.xy / ql.z;
  float glass = box(p - half_, half_ + u_glass.x, u_glass.y);
  float opening = box(pl - half_, half_ + u_open.x, u_open.y);
  float aaLip = min(wide, 0.5 * max(fwidth(pl.x), fwidth(pl.y)));
  float seen = (1.0 - smoothstep(-aa, aa, glass)) * (1.0 - smoothstep(-aaLip, aaLip, opening));
  // What is behind the camera is not in front of it, whatever the arithmetic says of where it would be: nor is
  // what is within a pixel or two of being beside it, where the arithmetic says nothing that can be relied on.
  float ahead = q.z <= 2.0 * fwidth(q.z) || ql.z <= 2.0 * fwidth(ql.z) ? 0.0 : 1.0;
  seen *= ahead;
  vec3 colour = mix(vec3(0.010, 0.011, 0.014) * shown, picture, 1.0 - smoothstep(-aa, aa, tube));
  // The lip shades the edge of the glass. Like the rest of the tube, that fades in as the camera pulls back.
  colour *= mix(1.0, mix(0.45, 1.0, smoothstep(0.0, u_glass.x * 2.0, -glass)), u_fx);
  // A little of the picture's light catches the rim of the opening.
  vec3 halo = u_glow * 0.1 * u_fx * exp(-max(opening, 0.0) / (u_desk.x * 0.012)) * (1.0 - seen) * ahead * min(1.0, u_tube.z) * min(1.0, u_tube.x) * min(1.0, u_tube.y);
  // Blended as: colour + room * alpha. Where the glass is not in front of the camera nothing that was worked out
  // above means anything, and none of it is used: there is the room, and the dark at its corners.
  o = ahead == 0.0 ? vec4(0.0, 0.0, 0.0, vignette) : vec4(colour * seen + halo, (1.0 - seen * shown) * vignette);
}`;

export interface Frame {
  layout: DeskLayout;
  pose: Pose;
  raster: Raster;
  dpr: number;
  /** CRT strength, 0 on the page. */
  fx: number;
  /** Copy texels one to one: the view is at rest on the page. */
  exact: boolean;
  /** The page's background colour. */
  glow: [number, number, number];
  /**
   * The picture as the tube has it: which is not all of the glass while the display is going out or
   * coming on, and none of it once it is out.
   */
  tube: Tube;
}

/** Device px to desktop px, as the column-major mat3 the shader takes. */
function inverse(toCanvas: Mat3, dpr: number): number[] {
  const m = invert(toCanvas);
  return [m[0] / dpr, m[3] / dpr, m[6] / dpr, m[1] / dpr, m[4] / dpr, m[7] / dpr, m[2], m[5], m[8]];
}

export class ScreenRenderer {
  readonly gl: ElementGL;
  readonly maxTextureSize: number;
  lost = false;
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly texture: WebGLTexture;
  private readonly uniforms: Record<string, WebGLUniformLocation | null> = {};
  private width = 0;
  private height = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
    }) as ElementGL | null;
    if (!gl) {
      throw new Error("WebGL 2 is unavailable");
    }
    this.gl = gl;
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      this.lost = true;
    });

    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader) ?? "Shader failed to compile");
      }
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "Program failed to link");
    }
    this.program = program;
    for (const name of [
      "u_tex",
      "u_inv",
      "u_invLip",
      "u_res",
      "u_desk",
      "u_rect",
      "u_origin",
      "u_exact",
      "u_fx",
      "u_glass",
      "u_open",
      "u_glow",
      "u_gone",
      "u_tube",
    ]) {
      this.uniforms[name] = gl.getUniformLocation(program, name);
    }
    this.vao = gl.createVertexArray()!;
    this.texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /**
   * Rasterises the planned part of `element` into the texture. The room shares
   * this context, so nothing about its state is assumed here or in `draw`.
   */
  upload(element: Element, raster: Raster): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (raster.width !== this.width || raster.height !== this.height) {
      this.width = raster.width;
      this.height = raster.height;
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        raster.width,
        raster.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
    }
    gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, element, {
      sx: raster.x,
      sy: raster.y,
      swidth: raster.w,
      sheight: raster.h,
      width: raster.width,
      height: raster.height,
    });
  }

  /**
   * Gets ready to draw over the room, which has been drawn: or in place of it, if `over` is false.
   */
  private begin(over: boolean) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.colorMask(true, true, true, true);
    if (over) {
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.SRC_ALPHA);
    } else {
      gl.disable(gl.BLEND);
    }
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(this.uniforms.u_tex!, 0);
    gl.uniform2f(this.uniforms.u_res!, this.canvas.width, this.canvas.height);
  }

  /**
   * Does to the room what drawing the glass over it does besides, when the glass is nowhere in the
   * view to be drawn: darkens it towards the corners of the view. A room that was darker there only
   * while the monitor was in sight would be seen to change as the monitor left it.
   */
  dusk(fx: number): void {
    const gl = this.gl;
    const u = this.uniforms;
    this.begin(true);
    gl.uniform1i(u.u_gone!, 1);
    gl.uniform1f(u.u_fx!, fx);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }

  draw({ layout, pose, raster, dpr, fx, exact, glow, tube }: Frame): void {
    const gl = this.gl;
    const u = this.uniforms;
    // Texels are copied one for one only while the picture is all there, as it is.
    const copy = exact && raster.exact && tube.bright === 1 && tube.wide === 1 && tube.tall === 1;
    const perMetre = layout.desk.w / MONITOR.pictureW;
    // Over the room, unless the page is all there is to see.
    this.begin(!copy);
    gl.uniform1i(u.u_gone!, 0);
    gl.uniformMatrix3fv(u.u_inv!, false, inverse(pose.toCanvas, dpr));
    gl.uniformMatrix3fv(u.u_invLip!, false, inverse(pose.lipToCanvas, dpr));
    gl.uniform2f(u.u_desk!, layout.desk.w, layout.desk.h);
    gl.uniform4f(u.u_rect!, raster.x, raster.y, raster.w, raster.h);
    gl.uniform2i(u.u_origin!, raster.ox, raster.oy);
    gl.uniform1i(u.u_exact!, copy ? 1 : 0);
    gl.uniform1f(u.u_fx!, fx);
    gl.uniform2f(u.u_glass!, MONITOR.margin * perMetre, MONITOR.glassRadius * perMetre);
    gl.uniform2f(
      u.u_open!,
      (MONITOR.margin + MONITOR.flare) * perMetre,
      MONITOR.openRadius * perMetre,
    );
    gl.uniform3f(u.u_glow!, glow[0], glow[1], glow[2]);
    gl.uniform4f(u.u_tube!, tube.wide, tube.tall, tube.bright, tube.hot);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }
}
