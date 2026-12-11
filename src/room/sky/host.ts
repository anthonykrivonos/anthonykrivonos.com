/**
 * What the room gives the telescope's sky to work with, and what it asks of it. Only the shapes of
 * things: nothing here is run.
 */

export interface SkyHost {
  /** Where the room is drawn, and through what. The sky is drawn there too, in its place. */
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  /**
   * How large the view is, in CSS pixels, and how many of the screen's own pixels there are to
   * each.
   */
  view: () => { width: number; height: number; dpr: number };
  /** The visitor has asked to take their eye from the telescope. */
  leave: () => void;
  /** Something that makes a sound has happened: the shutter has begun to open, or to close. */
  heard: (what: "open" | "close") => void;
}

export interface Sky {
  /** Opens the shutter on the sky, and shows what goes with it. */
  open: () => void;
  /** Closes it again, and says when it is shut. */
  close: () => Promise<void>;
  /** Draws the sky as it is at this moment of the page's clock, over the whole of the canvas. */
  render: (now: number) => void;
  /** The view has changed size. */
  resize: () => void;
  /**
   * Magnifies the view, or with less than nothing draws back from it: by so many times e. Asked to
   * draw back from as far back as it goes, it asks to leave.
   */
  magnify: (by: number) => void;
  /** Puts away whatever it has on the page. The room has been left. */
  rest: () => void;
}
