/**
 * The ways the camera goes about the room when it is sent to look at something
 * in it: to the telescope's eyepiece, and into it; and up to a poster on the
 * wall. Each is the camera as it is at a moment of going there.
 *
 * To the telescope it goes in two movements. In the first it crosses the room
 * on a curve, down to where someone would sit to look through the telescope:
 * a hand's length behind the eyepiece, and in line with it. It turns to look
 * at the eyepiece sooner than it gets there, as a head does, banks a little
 * into the turn, and its lens leaves the screen and finds the eyepiece. In the
 * second it leans in along the telescope's own line until the glass is all it
 * can see, and its view closes round that as an eye's does when it is put to
 * a cup.
 *
 * To a poster it goes straight, and stands square in front of it.
 *
 * Coming back is the same way, the other way round.
 */
import type { Shot, Vec3 } from "./camera.ts";
import { MONITOR } from "./monitor.ts";
import { HANDHELD, NOTEBOOK, POSTERS, ROOM, TELESCOPE } from "./scene/plan.ts";

/** How long each movement to the telescope takes, in seconds. */
export const FLIGHT = { across: 1.6, lean: 0.9 } as const;
export const FLIGHT_SECONDS = FLIGHT.across + FLIGHT.lean;

/**
 * How far behind the glass the camera sits before it leans in, and how near the glass it ends, in
 * metres.
 */
const SEAT = 0.2;
const EYE = 0.014;
/**
 * Where the curve across the room comes in to the seat from: above it, and from the room's side,
 * clear of the desk and of the chair.
 */
const FROM: Vec3 = [0.12, 0.26, 0.5];
/**
 * How wide the camera sees at the seat, and with its eye to the glass; and how far it banks on the
 * way, in radians.
 */
const SEATED = (34 * Math.PI) / 180;
const PEERING = (30 * Math.PI) / 180;
const BANK = 0.05;

const UPRIGHT: Vec3 = [0, 1, 0];
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const long = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const between = (a: Vec3, b: Vec3, t: number): Vec3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
const clamp = (t: number) => Math.min(1, Math.max(0, t));
/** Slow away, slow to arrive, and no jolt at either end. */
const coast = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const smooth = (from: number, to: number, t: number) => {
  const c = clamp((t - from) / (to - from));
  return c * c * (3 - 2 * c);
};

/**
 * How much of the height of the picture a poster takes up when the camera stands in front of it,
 * and how much of its width at the most; how wide the camera sees there; how far it leans into the
 * turn on the way, in radians, if it turns a quarter of the way round; and how near a wall it will
 * stand with its back to it, in metres.
 */
const FILLS = 0.8;
const ACROSS = 0.9;
const LOOKING = (36 * Math.PI) / 180;
const LEAN = 0.035;
const CLEAR = 0.25;

/**
 * The camera stood square in front of a poster, level, at the height of its middle, and as far back
 * as shows it at the size it should be: in a window `aspect` times as wide as it is tall. A narrow
 * window cannot hold a poster that tall, and holds it as wide as it can; and no window puts the
 * camera through the wall behind it.
 */
export function before(poster: number, aspect: number): Shot {
  const { at, size, faces } = POSTERS[poster]!;
  const half = Math.tan(LOOKING / 2);
  // How far there is to stand back in: to the wall the poster faces.
  const room = faces[0] ? ROOM.right - ROOM.left : ROOM.front - ROOM.back;
  const back = Math.min(
    room - CLEAR,
    Math.max(size[1] / (2 * FILLS * half), size[0] / (2 * ACROSS * half * aspect)),
  );
  return {
    position: add(at, faces, back),
    target: at,
    fov: LOOKING,
    roll: 0,
    focus: back,
    dark: 0,
    lift: 1,
  };
}

/**
 * How much of the height of the picture the handheld takes up when the camera is over the whole of
 * it, and how much of its width at the most; and how wide the camera sees from there, and with the
 * handheld's screen filling the picture, which it sees through a longer lens, from further off than
 * it would otherwise have to come.
 */
const HELD = 0.72;
const HELD_ACROSS = 0.8;
const ABOVE = (36 * Math.PI) / 180;
const CLOSE_UP = (22 * Math.PI) / 180;
/**
 * How far surfaces shade one another, in metres, seen from over the handheld: a thumb's width; and
 * in the room at large, which is here to be come from and gone back to.
 */
const SHADE = { held: 0.03, read: 0.013, room: 0.26 } as const;

/**
 * The camera over the handheld on the desk, looking straight down at it, with the handheld's top
 * end towards the top of the picture. `near` is how near it has come: at 1 the whole of the
 * handheld is in the picture, and at 0 its screen is, seen `wide` CSS pixels across in a window
 * `viewW` by `viewH` of them. Between the two it comes down as a lens is zoomed: what it sees grows
 * by the same share for every step of the way.
 */
export function over(viewW: number, viewH: number, near: number, wide: number): Shot {
  const aspect = viewW / viewH;
  const { screen } = HANDHELD;
  const t = clamp(near);
  // How many metres of the desk there are from the top of the picture to the bottom of it, at each
  // end of the way.
  const whole = Math.max(HANDHELD.long / HELD, HANDHELD.wide / (HELD_ACROSS * aspect));
  const close = (viewH * screen.size[0]) / Math.max(1, wide);
  const span = close * (whole / close) ** t;
  const fov = mix(CLOSE_UP, ABOVE, t);
  const high = span / (2 * Math.tan(fov / 2));
  // What it is over: the middle of the screen, close to, and the middle of the handheld from
  // further off. Its height is its height over the picture on the screen, which is what has to come
  // out the right size.
  const target = HANDHELD.onFace(mix(screen.at[0], 0, t), mix(screen.at[1], 0, t), screen.lift);
  return {
    position: [target[0], target[1] + high, target[2]],
    target,
    fov,
    up: HANDHELD.top,
    roll: 0,
    focus: high,
    dark: 0,
    lift: 0.55,
    shade: SHADE.held,
  };
}

/**
 * How much of the picture the visitors' book and what lies beside it take up, open under the
 * camera, of whichever of its width and height they come up against first; and how much one page of
 * it does, from nearer.
 */
const READ = 0.95;
const PAGE = 0.96;
/**
 * What is seen beside a page from nearer, in metres: a little of the desk on its outer side; and on
 * the other, some of the page it faces, which is how that page is known to be there, and is what is
 * pressed to go to it.
 */
const BESIDE = { outer: 0.006, inner: 0.022 } as const;
/**
 * How wide a page has to be in the picture, in CSS pixels, seen from over the whole of the book,
 * for it to be written on from there.
 */
const LEGIBLE = 290;
/**
 * How wide the camera sees from over the visitors' book: through a long lens, from well above it,
 * so that a pencil that stands on the page, and a leaf that is half way over, are not seen to lean
 * out of the picture as things do that come close under a camera. And how high above the desk it
 * stands at the most: in a window so narrow that it would have to go higher than that to take the
 * book in, it sees more widely instead.
 */
const READING = (24 * Math.PI) / 180;
const ALOFT = 1.25;

/**
 * How many metres of the desk the camera takes in from the top of its picture to the bottom, over
 * the visitors' book: from where it sees the whole of it open, and from where it sees one page. In
 * a window wider than it is tall the second is no nearer than the first, and there is then nothing
 * nearer to go to: see `nearer`.
 */
function spans(aspect: number): { whole: number; page: number } {
  const { frame, wide, long: length } = NOTEBOOK;
  return {
    whole: Math.max((frame.up - frame.down) / READ, (frame.right - frame.left) / (READ * aspect)),
    page: Math.max((length + 0.01) / PAGE, (wide + BESIDE.outer + BESIDE.inner) / (PAGE * aspect)),
  };
}

/**
 * Whether a page of the visitors' book is large enough in the picture to be written on, seen from
 * over the whole of the book: in a narrow window it is not, and has to be gone nearer.
 */
export const legible = (viewW: number, viewH: number): boolean =>
  (NOTEBOOK.wide * viewH) / spans(viewW / viewH).whole >= LEGIBLE;

/**
 * Whether there is anything to be gained by going nearer one page of the visitors' book than to the
 * whole of it open: in a narrow window there is.
 */
export const nearer = (viewW: number, viewH: number): boolean => {
  const { whole, page } = spans(viewW / viewH);
  return page < whole * 0.8;
};

/**
 * The camera over the visitors' book, looking straight down at it, with the top of its pages
 * towards the top of the picture. `near` is how near it has come: at 1 the whole of the book is in
 * the picture, open, with the pencil and the eraser beside it; and at 0 one page of it is, the left
 * if `side` is -1 and the right if it is 1, or something between the two on the way from one to the
 * other.
 */
export function reading(viewW: number, viewH: number, near = 1, side = 1): Shot {
  const { frame, wide, thick } = NOTEBOOK;
  const { whole, page } = spans(viewW / viewH);
  const t = clamp(near);
  const span = Math.min(page, whole) * (whole / Math.min(page, whole)) ** t;
  const high = Math.min(span / (2 * Math.tan(READING / 2)), ALOFT);
  const target = NOTEBOOK.onDesk(
    mix((side * (wide + BESIDE.outer - BESIDE.inner)) / 2, (frame.left + frame.right) / 2, t),
    mix(0, (frame.up + frame.down) / 2, t),
    thick,
  );
  return {
    position: [target[0], target[1] + high, target[2]],
    target,
    fov: 2 * Math.atan(span / (2 * high)),
    up: NOTEBOOK.top,
    roll: 0,
    focus: high,
    dark: 0,
    lift: 0.6,
    cool: 0.3,
    shade: SHADE.read,
  };
}

/**
 * How long the way to a poster takes from where the camera is, in seconds: longer from further off,
 * and never long.
 */
export const walk = (from: Shot, to: Shot): number =>
  Math.min(1.4, Math.max(0.85, 0.6 + 0.24 * long(sub(to.position, from.position))));

/**
 * The camera part of the way from the room to where it stands to look at something, `part` being
 * from 0 to 1. It goes straight, slowly away and slowly to arrive; it turns to what it is going to
 * look at sooner than it gets there; it leans a little into the turn; its lens leaves the screen
 * for what it will be looking at; and it lets in the light it will see that by. The way back is
 * this with `part` running down, and ends where it began.
 */
export function glide(from: Shot, to: Shot, part: number): Shot {
  const raw = clamp(part);
  const u = smooth(0, 1, raw);
  const position = between(from.position, to.position, u);
  const target = between(from.target, to.target, smooth(0, 1, raw * 1.35));
  // Which way it turns, seen from above, and how far: nothing for a turn of nothing, and the most
  // for a quarter turn.
  const was = sub(from.target, from.position);
  const will = sub(to.target, to.position);
  const turn =
    (was[2] * will[0] - was[0] * will[2]) /
    ((Math.hypot(was[0], was[2]) || 1) * (Math.hypot(will[0], will[2]) || 1));
  // What the lens is on to begin with: the screen, as far off as it is along the camera's own line.
  const reach = long(was) || 1;
  const screen = Math.max(0.2, dot(sub(MONITOR.centre, from.position), was) / reach);
  return {
    position,
    target,
    fov: mix(from.fov, to.fov, u),
    roll: mix(from.roll ?? 0, to.roll ?? 0, u) + LEAN * turn * Math.sin(Math.PI * u),
    near: from.near,
    focus: mix(from.focus ?? screen, to.focus ?? long(sub(to.target, to.position)), u),
    dark: 0,
    lift: mix(from.lift ?? 0, to.lift ?? 0, u),
    ...(from.cool || to.cool ? { cool: mix(from.cool ?? 0, to.cool ?? 0, u) } : {}),
    // Which way is up in its picture comes round as it goes, if where it is going has an up of its
    // own: and how far surfaces shade one another closes in, if they do so from less far there.
    ...(from.up || to.up ? { up: between(from.up ?? UPRIGHT, to.up ?? UPRIGHT, u) } : {}),
    ...(from.shade || to.shade
      ? {
          shade:
            (from.shade ?? SHADE.room) *
            ((to.shade ?? SHADE.room) / (from.shade ?? SHADE.room)) ** u,
        }
      : {}),
  };
}

/**
 * The line the camera comes in along, to something it ends by looking straight down at: two places
 * on it, each so far back from over the thing, and so far above where the camera ends, in metres.
 * The further is what it makes for from the room, and the nearer is what it comes in through.
 */
const LINE = { far: [1.0, 0.42], near: [0.45, 0.2] } as const;

/**
 * The camera part of the way from the room to over something that lies flat, which it ends by
 * looking straight down at: `to` is where it ends, and says which way is up in its picture there.
 * It does not go straight. It comes round to the end of the thing that will be at the bottom of its
 * picture, and in over it from there, coming down as it comes: so that the thing is the right way
 * up in the picture all the way in, and the room stays level in it for as long as there is any room
 * to see. Nothing turns over. The way back is the same way.
 */
export function descend(from: Shot, to: Shot, part: number): Shot {
  const u = smooth(0, 1, clamp(part));
  const v = 1 - u;
  const top = to.up ?? UPRIGHT;
  const [far, near] = [LINE.far, LINE.near].map(([back, above]) =>
    add(add(to.position, top, -back), UPRIGHT, above),
  ) as [Vec3, Vec3];
  const position = [0, 1, 2].map(
    (i) =>
      v * v * v * from.position[i]! +
      3 * v * v * u * far[i]! +
      3 * v * u * u * near[i]! +
      u * u * u * to.position[i]!,
  ) as Vec3;
  const shot = glide(from, to, part);
  const ahead = sub(shot.target, position);
  const steep = -ahead[1] / (long(ahead) || 1);
  // Looking nearly straight down, the room's up is no longer a way across the picture, and the
  // thing's own is taken instead, by degrees, as the camera comes to look that steeply: by then
  // they come to the same.
  return { ...shot, position, up: between(UPRIGHT, top, smooth(0.8, 0.985, steep)) };
}

/**
 * The glass an eye is put to; where the camera sits behind it; and where it ends, with its eye to
 * it.
 */
export const GLASS: Vec3 = TELESCOPE.along(TELESCOPE.lens);
const seat: Vec3 = TELESCOPE.along(TELESCOPE.lens - SEAT);
const eye: Vec3 = TELESCOPE.along(TELESCOPE.lens - EYE);
const beyond: Vec3 = TELESCOPE.along(0.3);

/**
 * The camera `seconds` after it left `from` for the eyepiece. Before it left it is `from`, and
 * after `FLIGHT_SECONDS` it is at the glass, seeing nothing.
 */
export function flight(from: Shot, seconds: number): Shot {
  const ahead = sub(from.target, from.position);
  const reach = long(ahead) || 1;
  const forward: Vec3 = [ahead[0] / reach, ahead[1] / reach, ahead[2] / reach];
  if (seconds <= FLIGHT.across) {
    const raw = clamp(seconds / FLIGHT.across);
    const u = coast(raw);
    const v = 1 - u;
    // A curve that leaves the way the camera was looking, and comes in to the seat from above and
    // from the room.
    const out = add(from.position, forward, 0.7);
    const into = add(seat, FROM);
    const position: Vec3 = [0, 1, 2].map(
      (i) =>
        v * v * v * from.position[i]! +
        3 * v * v * u * out[i]! +
        3 * v * u * u * into[i]! +
        u * u * u * seat[i]!,
    ) as Vec3;
    // It looks at the eyepiece well before it gets there.
    const target = between(from.target, GLASS, ease(clamp(raw * 1.4)));
    const looking = sub(target, position);
    const far = long(looking) || 1;
    const screen = Math.max(
      0.2,
      dot(sub(MONITOR.centre, position), [looking[0] / far, looking[1] / far, looking[2] / far]),
    );
    return {
      position,
      target,
      fov: mix(from.fov, SEATED, u),
      roll: mix(from.roll ?? 0, 0, u) + BANK * Math.sin(Math.PI * u),
      near: from.near,
      focus: mix(from.focus ?? screen, long(sub(GLASS, position)), ease(clamp(raw * 1.25))),
      dark: 0,
    };
  }
  const e = ease(clamp((seconds - FLIGHT.across) / FLIGHT.lean));
  const position = between(seat, eye, e);
  return {
    position,
    target: beyond,
    fov: mix(SEATED, PEERING, e),
    roll: 0,
    near: mix(0.03, 0.003, e),
    focus: Math.max(0.012, long(sub(GLASS, position))),
    dark: smooth(0.3, 1, e),
  };
}
