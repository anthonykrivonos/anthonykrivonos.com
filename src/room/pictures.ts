/**
 * The pictures in the room that are files: the photograph on the desk, which
 * is the one on the home page, the two posters, the print on the blanket, and
 * the photograph on the bookshelf. Nothing else in the room is fetched.
 *
 * They are named here, apart from the room, so that they can be sent for
 * before the room's own code has arrived.
 */
export const PICTURES = {
  photograph: "/img/me.webp",
  finals: "/img/poster-finals.jpg",
  interstellar: "/img/poster-interstellar.jpg",
  blanket: "/img/blanket-hot-wheels.webp",
  bridge: "/img/photo-bridge.webp",
} as const;

/** Pictures already sent for, by address. */
export type Sent = Partial<Record<string, Promise<Response | null>>>;
