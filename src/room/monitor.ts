/**
 * The monitor, in metres. The same numbers shape the 3D housing, frame the
 * camera, and tell the picture shader where the glass ends, so the three agree.
 *
 * Its own frame has the centre of the picture at the origin, x to the right,
 * y up the screen, and z out of the glass towards the viewer.
 */
export const MONITOR = {
  /** Width of the picture. Its height follows the desktop's 4:3 shape. */
  pictureW: 0.32,
  /** Dark glass left showing around the picture. */
  margin: 0.007,
  glassRadius: 0.016,
  /** The bezel's opening sits this far in front of the glass, and is this much larger all round. */
  lip: 0.013,
  flare: 0.005,
  openRadius: 0.021,
  /** Bezel face beyond the opening: sides and top, and the taller strip below. */
  rim: 0.032,
  chin: 0.058,
  /** How far the screen leans back. */
  tilt: (6 * Math.PI) / 180,
  /** Where the centre of the picture is in the room. */
  centre: [0, 1.085, 0] as [number, number, number],
} as const;

/** Distance from the picture's edge to the bezel's outer edge: at the sides and top, and below. */
export const BEZEL = {
  edge: MONITOR.margin + MONITOR.flare + MONITOR.rim,
  chin: MONITOR.margin + MONITOR.flare + MONITOR.chin,
} as const;
