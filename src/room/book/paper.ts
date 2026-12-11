/**
 * The paper the visitors' book is made of, as it comes: blank. It is drawn,
 * not fetched, and to whatever fineness it is wanted at: once coarsely, for
 * the leaves nobody has written on, and once as finely as writing is drawn,
 * for the ones somebody has.
 */
import { NOTEBOOK } from "../scene/plan.ts";

/** A stream of numbers that is the same every time, each from 0 up to 1. */
export function steady(seed: number) {
  let state = seed >>> 0;
  return (): number => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/**
 * A page of it: a warm white, with a faint grey dot every five millimetres, and the little
 * unevenness of something made of pulp. `scale` is how many pixels there are to a metre of it.
 */
export function paper(scale: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const random = steady(71);
  canvas.width = Math.round(NOTEBOOK.wide * scale);
  canvas.height = Math.round(NOTEBOOK.long * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f4f0e4";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < canvas.width * canvas.height * 0.012; i++) {
    ctx.fillStyle = random() < 0.5 ? "rgba(255, 252, 240, 0.25)" : "rgba(120, 108, 84, 0.05)";
    ctx.fillRect(random() * canvas.width, random() * canvas.height, 1 + random() * 2, 1);
  }
  // The dots: the first of them four millimetres in from the top and from the left.
  const pitch = 0.005 * scale;
  const dot = Math.max(0.85, 0.00024 * scale);
  ctx.fillStyle = "rgba(128, 126, 120, 0.78)";
  for (let y = 0.004 * scale; y < canvas.height - 2; y += pitch) {
    for (let x = 0.004 * scale; x < canvas.width - 2; x += pitch) {
      ctx.beginPath();
      ctx.arc(x, y, dot, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return canvas;
}
