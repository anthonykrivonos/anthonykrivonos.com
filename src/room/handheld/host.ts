/**
 * What the room gives the game on the handheld to work with, and what it asks of it. Only the
 * shapes of things: nothing here is run.
 */

/**
 * The handheld's buttons: the four arms of its cross, the two round ones, and the two small ones
 * under them.
 */
export type Button = "up" | "down" | "left" | "right" | "a" | "b" | "start" | "select";

export interface HandheldHost {
  /** The picture on the screen has changed. */
  shown: () => void;
  /**
   * A key has been pressed that does what one of the buttons does: the button is to be seen to go
   * down.
   */
  pressed: (button: Button) => void;
  /** The game has been quit, and there is nothing more on the screen. */
  quit: () => void;
}

export interface Handheld {
  /**
   * The picture on its screen, drawn a pixel of it to a pixel of the display: to be laid over the
   * room where the screen is seen from close to, as the page is on the monitor. What it says is in
   * it as words as well, for whoever cannot see it.
   */
  readonly face: HTMLCanvasElement;
  /** The same picture made smaller: what the screen shows in the room itself, from further off. */
  readonly picture: HTMLCanvasElement;
  /** Whether the game is running. It is from when it is started until it is quit. */
  readonly running: boolean;
  /** Starts the game: at its menu, with whatever run was being played kept to be gone on with. */
  start: () => void;
  /**
   * Says how wide the screen will be seen from close to, at the most, in CSS pixels, on a display
   * with `dpr` of its own pixels to each. The game is given as many columns and rows as can be read
   * at that size, and says how wide and how tall it would have its screen be seen, which is never
   * more than it was offered.
   */
  fit: (wide: number, dpr: number) => { wide: number; tall: number };
  /** Takes a key that has been pressed. False if it is not one the game has any use for. */
  key: (event: KeyboardEvent) => boolean;
  /** Presses one of the handheld's own buttons. */
  press: (button: Button) => void;
}
