/**
 * The monitor's picture as its display is switched off, and on again.
 *
 * A picture tube does neither at once. Switched off, the beam stops sweeping
 * down the glass before it stops sweeping across it: the picture falls into a
 * bright line across the middle, the line draws in to a spot, and the spot
 * lingers and fades. Switched on, the tube has first to warm: for a moment
 * there is nothing, and then the picture comes up out of the dark, a little
 * too large, and settles to its size as it brightens.
 */

/** How long the picture takes to go out, and to come on, in seconds. */
export const GOES_OUT = 0.55;
export const COMES_ON = 1.15;

/**
 * The picture at a moment of that: how wide and how tall it is, as shares of its full size, about
 * its middle; how bright, 1 being as it is when it is on; and how far its light has run together
 * into white, from 0 to 1.
 */
export interface Tube {
  wide: number;
  tall: number;
  bright: number;
  hot: number;
}

/** The picture as it is when the display is on, and when it is off. */
export const LIT: Tube = { wide: 1, tall: 1, bright: 1, hot: 0 };
export const OUT: Tube = { wide: 1, tall: 1, bright: 0, hot: 0 };

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => {
  const c = clamp(t);
  return c * c * (3 - 2 * c);
};
/**
 * The thinnest the line is, and the smallest the spot, as shares of the picture: enough to be seen.
 */
const LINE = 0.006;
const SPOT = 0.012;

/**
 * The picture `power` of the way from off, which is 0, to on, which is 1: on its way out, or, if it
 * is `waking`, on its way back.
 */
export function tube(power: number, waking: boolean): Tube {
  const on = clamp(power);
  if (on >= 1) {
    return LIT;
  }
  if (on <= 0) {
    return OUT;
  }
  if (waking) {
    // Nothing while it warms; then the picture, dim and a twentieth too large, coming to its size
    // and its brightness.
    const up = ease((on - 0.12) / 0.88);
    const large = 1 + 0.045 * (1 - ease((on - 0.12) / 0.6));
    return { wide: large, tall: large, bright: up ** 1.7, hot: 0 };
  }
  // Going out: down to a line in the first third of it, in to a spot in the next, and the spot
  // dying after that.
  const gone = 1 - on;
  const flat = ease(gone / 0.3);
  const drawn = ease((gone - 0.3) / 0.35);
  const dying = ease((gone - 0.62) / 0.38);
  return {
    wide: 1 + (SPOT - 1) * drawn,
    tall: 1 + (LINE - 1) * flat,
    // All of its light is in less and less of the glass, which is brighter for it, until it fails.
    bright: (1 + 0.9 * flat) * (1 - dying),
    hot: 0.85 * flat,
  };
}

/**
 * How much light a picture so drawn throws into the room, 1 being what it throws when it is on:
 * less as there is less of it.
 */
export const thrown = ({ wide, tall, bright }: Tube): number =>
  Math.min(1, bright) * Math.min(1, wide) * Math.min(1, tall);
