/**
 * What is heard in the room: the rain, the music the speakers on the desk
 * play, the click of their switch, the tape in the radio-cassette player on
 * the shelf, and the monitor's picture tube as its display is switched on
 * and off.
 *
 * All of them are recordings, files the site serves if it has them: the build
 * looks for them, and writes their addresses in here (see `src/build.tsx`).
 * Only a short tune of the room's own is made here, which plays when there is
 * no music, or when it cannot be had. Without a recording of rain there is no
 * rain to hear, without one of a switch the speakers' switch is silent,
 * without a tape the player on the shelf is one that does not play, and
 * without those of a picture tube the monitor's button only clicks.
 *
 * All of it is kept low, and comes up as the camera draws back from the page. A
 * browser lets a page make no sound until its visitor has pressed a key or a
 * button on it, or tapped it, and scrolling is none of those: until then the
 * room is silent, and it starts at that press.
 */

/**
 * A piece of music: where it is, and how it goes round, if that is not simply from its first sound
 * to its last. See `whole`.
 */
export interface Piece {
  url: string;
  lead?: number;
  round?: number;
}

declare const ROOM_TRACK: Piece | null | undefined;
declare const ROOM_RAIN: string | null | undefined;
declare const ROOM_SWITCH: string | null | undefined;
declare const ROOM_TAPE: string | null | undefined;
declare const ROOM_TUBE: { on?: string | null; off?: string | null } | null | undefined;
declare const ROOM_PAPER:
  { page?: string | null; pencil?: string | null; eraser?: string | null } | null | undefined;
/**
 * The music, and where the rain is, the click of the switch and the tape: each null if the site has
 * none.
 */
const TRACK = typeof ROOM_TRACK === "object" ? ROOM_TRACK : null;
const RAINFALL = typeof ROOM_RAIN === "string" ? ROOM_RAIN : null;
const SWITCH = typeof ROOM_SWITCH === "string" ? ROOM_SWITCH : null;
const TAPED = typeof ROOM_TAPE === "string" ? ROOM_TAPE : null;
/**
 * Where the recordings of a picture tube being switched on, and off, are: each null if the site has
 * none.
 */
const TUBES = typeof ROOM_TUBE === "object" && ROOM_TUBE ? ROOM_TUBE : {};
/**
 * Where the recordings are of a leaf of the visitors' book going over, of a pencil going over
 * paper, and of an eraser: each null if the site has none.
 */
const PAPER = typeof ROOM_PAPER === "object" && ROOM_PAPER ? ROOM_PAPER : {};

/** Where it is kept, from one visit to the next, whether the speakers were left on or off. */
const KEPT = "room.speakers";
/**
 * How loud the music is played, the rain and the click of the switch, out of 1: how much of each
 * recording's own loudness. The music and the rain are meant to be in the background, and the
 * switch to be heard over them.
 */
const MUSIC = 0.12;
const RAIN = 0.25;
const CLICK = 0.4;
/**
 * How loud the tape is played, out of 1, which is as loud as the music; and how fast the click of
 * the switch is played for the key of its player, which is a heavier thing than a switch, and
 * sounds it.
 */
const TAPE = 0.12;
const KEY = 0.6;
/**
 * How loud the telescope's shutter is, out of 1; and how much of the room is still heard with an
 * eye to the telescope, and how dull it is: the pitch above which little of it is.
 */
const SHUTTER = 0.1;
const ABSORBED = 0.5;
const DULL = 1100;
/** How loud the ball is on the floor, at its hardest, out of 1. */
const THUMP = 0.25;
/**
 * How loud a picture tube is as it is switched off or on, out of 1: how much of its recordings' own
 * loudness, which puts the click of its button about level with that of the speakers' switch. And
 * how fast the click of that switch is played for the button, which is a smaller thing, when there
 * is no recording of a tube to play.
 */
const TUBE = 0.3;
const BUTTON = 1.18;
/** How fast the click is played, beside how it was recorded. Slower is deeper. */
const DEEP = 0.84;
/**
 * How loud a leaf of the visitors' book is as it goes over, out of 1; how loud a pencil is going
 * over its paper as fast as a pencil goes, and an eraser; and how fast that is, in metres a second.
 * Slower, each is quieter, and a little lower: it is the same paper, gone over less hard.
 */
const LEAF = 0.42;
const SCRATCH = { pencil: 0.34, eraser: 0.6 } as const;
const FLEET = 0.3;
/**
 * The speakers' manners, in seconds. Switched on, they wait for the click of the switch to have
 * died away and for `LULL` more, and then the music comes up, covering all but about a third of
 * what is left in each `RISE`. Switched off, they are silent within `CUT`: at once, to the ear, and
 * with no bump.
 */
const LULL = 0.5;
const RISE = 0.15;
const CUT = 0.012;

const smooth = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Whether the speakers were left switched on. Nobody who has not switched them on has. */
function recall(): boolean {
  try {
    return localStorage.getItem(KEPT) === "on";
  } catch {
    return false;
  }
}

/**
 * What a browser may take as its visitor's leave for a page to be heard: a key or a button going
 * down, or a finger coming up from a tap. Which of them a browser does take is its own affair, so
 * all are listened for.
 */
const PRESSES = ["pointerdown", "pointerup", "touchend", "click", "keydown"] as const;
/**
 * Whether the visitor has pressed a key or a button on the page yet. Until they have, a browser
 * lets the page make no sound, and complains of one that asks to. A browser that will not say is
 * taken to have no objection.
 */
const pressed = () =>
  (navigator as { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive ??
  true;

/**
 * Has the browser get ready to make a sound. One that has made none since it was opened takes a
 * while over it, and keeps the page waiting for all of that while, several frames of it, the first
 * time the page asks for the means to make one: which the room does as the camera is drawing back.
 * Asking what there is to listen with gets the browser ready ahead of time, and keeps nobody
 * waiting. The answer is not wanted.
 */
export function rouse(): void {
  void (navigator.mediaDevices as MediaDevices | undefined)?.enumerateDevices().catch(() => {
    // Nor is a refusal to answer minded.
  });
}

export class Sound {
  private context: AudioContext | null = null;
  /** Everything that is heard goes through this: it is how far into the room the listener is. */
  private master!: GainNode;
  private dull!: BiquadFilterNode;
  private rapt = 0;
  private volume!: GainNode;
  private meter!: AnalyserNode;
  private wave!: Uint8Array<ArrayBuffer>;
  private music: Loop | null = null;
  private rain: Loop | null = null;
  private tune: Tune | null = null;
  /** The click of the switch, once it has been sent for and has arrived. */
  private snap: Struck | null = null;
  private learnt = false;
  /**
   * A picture tube being switched on, and off, once those have; and whichever of them is being
   * heard at the moment.
   */
  private tubes: { on: Struck | null; off: Struck | null } = { on: null, off: null };
  private tubing: { source: AudioBufferSourceNode; level: GainNode } | null = null;
  /**
   * A little hiss, which the slap of the ball on the floor is cut from, and the slide of the
   * telescope's shutter.
   */
  private hiss: AudioBuffer | null = null;
  /**
   * What the visitors' book is heard by, once it has been sent for and has arrived: a leaf going
   * over; and a pencil going over paper, and an eraser, each of which goes round for as long as it
   * is wanted. And whichever of those two is being heard at the moment.
   */
  private papered = false;
  private leafing: Struck | null = null;
  private rubs: { pencil: Round | null; eraser: Round | null } = { pencil: null, eraser: null };
  private rubbing: {
    what: "pencil" | "eraser";
    source: AudioBufferSourceNode;
    level: GainNode;
  } | null = null;
  /**
   * Whether the speakers are switched on, once anyone has asked; the room is being listened to; and
   * the browser is still waiting for a press.
   */
  private on: boolean | null = null;
  private open = false;
  private waiting = false;
  /**
   * The tape in the player on the shelf, and whether the player's key is down. Nobody who has not
   * pressed it has it down: it is up at every visit.
   */
  private tape: Tape | null = null;
  private rolling = false;
  /**
   * When a press last let the room be heard that could not be until then, and when the switch was
   * last pressed, by the page's clock.
   */
  private freed = -Infinity;
  private switched = -Infinity;
  private heard = 0;
  private hush = 0;
  private near = 0;

  constructor() {
    // A tab that cannot be seen should not be heard either.
    document.addEventListener("visibilitychange", () => {
      if (!this.context || !this.open) {
        return;
      }
      // A tape goes on turning whether it is heard or not, unless it is stopped.
      if (document.hidden) {
        this.tape?.stop();
        void this.context.suspend();
      } else {
        this.resume();
        if (this.rolling) {
          this.tape?.start();
        }
      }
    });
  }

  /**
   * Whether the speakers are switched on. They are off until someone switches them on, and which
   * way they were left is remembered.
   */
  get speakers(): boolean {
    return (this.on ??= recall());
  }

  /** True while the speakers can be heard to play, or are about to, or are dying away. */
  get sounding(): boolean {
    return this.heard > 0 || (this.open && this.speakers && this.context?.state === "running");
  }

  /**
   * Says how far into the room the listener is: 0 on the page, 1 once the computer's screen fills
   * the view, or further back than that. The room comes up to be heard between the two, and is not
   * there to be heard on the page.
   */
  attend(near: number): void {
    const level = smooth(0.2, 1, near);
    if (level <= 0) {
      if (this.open) {
        this.close();
      }
      return;
    }
    if (this.open && Math.abs(level - this.near) < 0.004) {
      return;
    }
    this.near = level;
    if (this.open) {
      this.follow();
    } else {
      this.begin();
    }
  }

  /**
   * Switches the speakers on if they are off and off if they are on, with the click of the switch
   * either way, and remembers it.
   */
  toggle(): void {
    // A press that has only just let the room be heard, or that finds it not to be heard yet, found
    // the speakers silent though they were switched on. It is taken for what it looked like:
    // switching them on.
    const now = performance.now();
    const silent =
      this.speakers &&
      (now - this.freed < 1000 || (this.open && this.context?.state !== "running"));
    this.freed = -Infinity;
    this.switched = now;
    if (!silent) {
      this.on = !this.speakers;
      try {
        localStorage.setItem(KEPT, this.on ? "on" : "off");
      } catch {
        /* Then it is remembered until the page is left. */
      }
    }
    if (!this.open) {
      return;
    }
    // Whatever that press set going is put back, to come in after the click as it does whenever
    // they are switched on.
    if (silent && this.context) {
      this.stop();
    }
    // A press on the switch is a press: the browser is waiting for nothing now. Going on, the music
    // waits for the click to have died away, and a moment more. Going off, it waits for nothing.
    this.raise(true, this.on && this.snap ? this.snap.lasts / DEEP + LULL : 0);
    this.click();
    if (!this.on) {
      this.stop();
    }
  }

  /** Whether the player on the shelf has a tape in it to play. */
  get taped(): boolean {
    return TAPED !== null;
  }

  /** True while the player's key is down: its tape is playing, or is about to. */
  get taping(): boolean {
    return this.rolling;
  }

  /**
   * Presses the key of the player on the shelf: down if it is up, which plays its tape from where
   * it was stopped, and up if it is down, which stops it there. The key is heard either way. It
   * does nothing to the speakers on the desk, which go on with whatever they were doing.
   */
  cassette(): void {
    if (TAPED === null) {
      return;
    }
    this.rolling = !this.rolling;
    this.switched = performance.now();
    if (!this.open) {
      return;
    }
    // A press on the key is a press: the browser is waiting for nothing now.
    this.raise(true);
    this.click(KEY);
    if (this.rolling) {
      this.tape?.start();
    } else {
      this.tape?.stop();
    }
  }

  /**
   * The button on the monitor being pressed, and what a picture tube says for itself: both as they
   * were recorded, of a monitor of the kind. Switched on, the coils round the tube thump as they
   * take the current, and hum while it dies away in them; and a few seconds later the relay that
   * lets them go is heard to. Switched off, the charge on the glass lets go, with a crackle that
   * thins out. Where there is no such recording, the button clicks.
   */
  power(on: boolean): void {
    if (!this.open) {
      return;
    }
    // A press on the button is a press: the browser is waiting for nothing now.
    this.raise(true);
    // Whatever the tube was still saying of the last press it stops saying: it has been told
    // otherwise.
    this.still();
    const tube = this.tubes[on ? "on" : "off"];
    if (!tube) {
      this.click(BUTTON);
      return;
    }
    const context = this.context!;
    const source = context.createBufferSource();
    const level = context.createGain();
    source.buffer = tube.buffer;
    level.gain.value = TUBE;
    source.connect(level).connect(this.master);
    source.start(0, tube.from);
    this.tubing = { source, level };
    source.addEventListener("ended", () => {
      level.disconnect();
      if (this.tubing?.source === source) {
        this.tubing = null;
      }
    });
  }

  /**
   * The visitors' book has been opened. What it is heard by is sent for, so that it is there by the
   * time a leaf is turned or a line drawn: which is a moment later at the soonest.
   */
  paper(): void {
    if (this.papered) {
      return;
    }
    this.papered = true;
    const unpacked = (url: string) => recording(new OfflineAudioContext(2, 1, 48000), url);
    if (PAPER.page) {
      void unpacked(PAPER.page).then((buffer) => {
        this.leafing = buffer && struck(buffer);
      });
    }
    for (const which of ["pencil", "eraser"] as const) {
      const url = PAPER[which];
      if (url) {
        void unpacked(url).then((buffer) => {
          this.rubs[which] = buffer && round(buffer);
        });
      }
    }
  }

  /**
   * A leaf of the book going over: as it was recorded, of a book. `far` is how far it has to fall,
   * from 0 to 1, and one that is let go near where it lands is heard less. No two are quite alike.
   */
  leaf(far = 1): void {
    const context = this.context;
    const leaf = this.leafing;
    if (!context || !leaf || !this.open || context.state !== "running") {
      return;
    }
    const source = context.createBufferSource();
    const level = context.createGain();
    source.buffer = leaf.buffer;
    source.playbackRate.value = 0.93 + Math.random() * 0.14;
    level.gain.value =
      LEAF * (0.35 + 0.65 * Math.min(1, Math.max(0, far))) * (0.85 + Math.random() * 0.3);
    source.connect(level).connect(this.master);
    source.start(0, leaf.from);
    source.addEventListener("ended", () => level.disconnect());
  }

  /**
   * A pencil going over the book's paper, or an eraser: so fast, in metres a second. It is heard
   * for as long as this goes on being said, louder the faster, and stops being heard when it is
   * said with neither.
   */
  scrawl(what: "pencil" | "eraser" | null, fast = 0): void {
    const context = this.context;
    if (!context || !this.open || context.state !== "running") {
      return;
    }
    const now = context.currentTime;
    if (this.rubbing && this.rubbing.what !== what) {
      const { source, level } = this.rubbing;
      this.rubbing = null;
      level.gain.cancelScheduledValues(now);
      level.gain.setTargetAtTime(0, now, 0.025);
      source.stop(now + 0.2);
      source.addEventListener("ended", () => level.disconnect());
    }
    const loop = what && this.rubs[what];
    if (!what || !loop) {
      return;
    }
    if (!this.rubbing) {
      // It is come in on at any point of itself, so that no two lines begin with the same scratch.
      const source = context.createBufferSource();
      const level = context.createGain();
      source.buffer = loop.buffer;
      source.loop = true;
      source.loopStart = loop.from;
      source.loopEnd = loop.to;
      level.gain.value = 0;
      source.connect(level).connect(this.master);
      source.start(now, loop.from + Math.random() * (loop.to - loop.from));
      this.rubbing = { what, source, level };
    }
    const part = Math.min(1, Math.max(0, fast) / FLEET);
    this.rubbing.level.gain.setTargetAtTime(SCRATCH[what] * part ** 0.6, now, 0.03);
    this.rubbing.source.playbackRate.setTargetAtTime(0.84 + 0.32 * part, now, 0.08);
  }

  /**
   * Cuts short what the picture tube is saying, if it is saying anything: at once, to the ear, and
   * with no bump.
   */
  private still() {
    const tubing = this.tubing;
    if (!tubing || !this.context) {
      return;
    }
    this.tubing = null;
    const now = this.context.currentTime;
    tubing.level.gain.setValueAtTime(tubing.level.gain.value, now);
    tubing.level.gain.linearRampToValueAtTime(0, now + 0.03);
    tubing.source.stop(now + 0.04);
  }

  /** How loud the tape is at this moment, from 0 to 1: what the cones of its player move to. */
  spool(): number {
    return this.tape && this.context?.state === "running"
      ? this.tape.loud(this.rolling && this.open)
      : 0;
  }

  /**
   * The ball landing: a thump, as deep as a ball of its size makes on a floor of boards, with the
   * slap of its skin on the wood over it. `speed` is how fast it landed, in metres a second. The
   * harder it lands the louder it is, and by a little the lower, the longer and the sharper; and no
   * two landings are quite alike. Off the ceiling, which is plaster, it is a duller knock.
   */
  thump(speed: number, ceiling = false): void {
    const context = this.context;
    if (!context || !this.open || context.state !== "running" || speed < 0.12) {
      return;
    }
    const now = context.currentTime;
    const hard = Math.min(1, speed / 7);
    const wobble = 1 + (Math.random() - 0.5) * 0.06;
    const level = context.createGain();
    level.gain.value = THUMP * (0.04 + 0.96 * hard ** 1.3);
    level.connect(this.master);
    // The body of it: a low note and the one above it, both falling as they die, as a floor sounds
    // when it is struck.
    const pitch = (ceiling ? 132 : 104 - 22 * hard) * wobble;
    const lasts = (ceiling ? 0.022 : 0.03) + 0.035 * hard;
    for (const [above, loud, rings] of [
      [1, 1, 1],
      [2.02, 0.32, 0.5],
    ] as const) {
      const body = context.createOscillator();
      const swell = context.createGain();
      body.frequency.setValueAtTime(pitch * above * 1.7, now);
      body.frequency.exponentialRampToValueAtTime(pitch * above, now + 0.03);
      body.frequency.exponentialRampToValueAtTime(pitch * above * 0.82, now + 0.03 + lasts * 6);
      swell.gain.setValueAtTime(0, now);
      swell.gain.linearRampToValueAtTime(loud, now + 0.003);
      swell.gain.setTargetAtTime(0, now + 0.008, lasts * rings);
      body.connect(swell).connect(level);
      body.start(now);
      body.stop(now + 0.05 + lasts * rings * 8);
    }
    // And the slap of the skin: a breath of noise, the brighter the harder it lands.
    this.hiss ??= hissOf(context);
    const slap = context.createBufferSource();
    const dull = context.createBiquadFilter();
    const brief = context.createGain();
    slap.buffer = this.hiss;
    dull.type = "lowpass";
    dull.frequency.value = (ceiling ? 500 : 700) + 1900 * hard;
    dull.Q.value = 0.7;
    brief.gain.setValueAtTime((ceiling ? 0.5 : 1) * (0.3 + 0.7 * hard), now);
    brief.gain.setTargetAtTime(0, now, 0.008 + 0.01 * hard);
    slap.connect(dull).connect(brief).connect(level);
    slap.start(now, Math.random() * 0.02);
    slap.stop(now + 0.12);
  }

  /**
   * Says how far the listener's mind has gone from the room to the telescope, from 0 to 1. The room
   * is heard the less for it, and the duller, as it is through a wall.
   */
  absorb(amount: number): void {
    if (Math.abs(amount - this.rapt) < 0.01 && amount > 0 === this.rapt > 0) {
      return;
    }
    this.rapt = amount;
    if (!this.context) {
      return;
    }
    this.dull.frequency.setTargetAtTime(
      20000 * (DULL / 20000) ** amount,
      this.context.currentTime,
      0.08,
    );
    this.follow();
  }

  /**
   * The telescope's shutter: its blades sliding over one another, and stopping. It is at the
   * listener's eye, and is heard as plainly as that, however little of the room is.
   */
  shutter(opening: boolean): void {
    const context = this.context;
    if (!context || !this.open || context.state !== "running") {
      return;
    }
    const now = context.currentTime;
    const level = context.createGain();
    level.gain.value = SHUTTER;
    level.connect(context.destination);
    this.hiss ??= hissOf(context);
    // The slide: a breath of noise through a narrow pitch that rises as they open, and falls as
    // they close.
    const slide = context.createBufferSource();
    const band = context.createBiquadFilter();
    const swell = context.createGain();
    const long = 0.2;
    slide.buffer = this.hiss;
    slide.loop = true;
    band.type = "bandpass";
    band.Q.value = 2.2;
    band.frequency.setValueAtTime(opening ? 900 : 2600, now);
    band.frequency.exponentialRampToValueAtTime(opening ? 2600 : 900, now + long);
    swell.gain.setValueAtTime(0, now);
    swell.gain.linearRampToValueAtTime(0.5, now + 0.03);
    swell.gain.setTargetAtTime(0, now + long * 0.6, 0.04);
    slide.connect(band).connect(swell).connect(level);
    slide.start(now);
    slide.stop(now + long + 0.25);
    // The stop: a small hard knock, and the ring of thin metal after it.
    for (const [pitch, loud, rings] of [
      [310, 0.9, 0.012],
      [1900, 0.35, 0.02],
      [3300, 0.16, 0.03],
    ] as const) {
      const knock = context.createOscillator();
      const dies = context.createGain();
      const at = now + long * 0.92;
      knock.frequency.value = pitch * (opening ? 1 : 0.93);
      dies.gain.setValueAtTime(0, at);
      dies.gain.linearRampToValueAtTime(loud, at + 0.002);
      dies.gain.setTargetAtTime(0, at + 0.004, rings);
      knock.connect(dies).connect(level);
      knock.start(at);
      knock.stop(at + 0.3);
    }
  }

  /**
   * How loud the music is at this moment, from 0 to 1: what the speakers' cones and the air in
   * front of them move to.
   */
  level(): number {
    const playing = this.open && this.speakers && this.context?.state === "running";
    if (!this.context || (!playing && this.heard < 0.004)) {
      return (this.heard = 0);
    }
    this.meter.getByteTimeDomainData(this.wave);
    let sum = 0;
    for (const sample of this.wave) {
      sum += (sample - 128) ** 2;
    }
    // Measured before it is turned down, and then turned down as the switch has it.
    const loud =
      Math.min(1, (Math.sqrt(sum / this.wave.length) / 128) * 4.5) *
      Math.min(1, this.volume.gain.value / MUSIC);
    // Up at once and down slowly, as a needle falls back.
    this.heard = loud > this.heard ? loud : this.heard + (loud - this.heard) * 0.12;
    return this.heard;
  }

  private wire() {
    const context = new AudioContext();
    this.master = context.createGain();
    this.master.gain.value = 0;
    // Everything of the room's goes through this as well: it is what dulls it for a listener at the
    // telescope.
    this.dull = context.createBiquadFilter();
    this.dull.type = "lowpass";
    this.dull.frequency.value = 20000 * (DULL / 20000) ** this.rapt;
    this.dull.Q.value = 0.5;
    this.master.connect(this.dull).connect(context.destination);
    this.meter = context.createAnalyser();
    this.meter.fftSize = 512;
    this.wave = new Uint8Array(this.meter.fftSize);
    this.volume = context.createGain();
    this.volume.gain.value = 0;
    this.meter.connect(this.volume).connect(this.master);
    const piece = TRACK;
    if (piece) {
      this.music = new Loop(
        context,
        this.meter,
        piece.url,
        (buffer) => whole(buffer, piece.lead, piece.round),
        { lost: () => this.makeDo() },
      );
    }
    // The rain is walked in on at any point of it, so that it is not the same rain every time, and
    // it comes up gently.
    if (RAINFALL !== null) {
      this.rain = new Loop(context, this.master, RAINFALL, round, {
        level: RAIN,
        swell: 0.35,
        anywhere: true,
      });
    }
    // The tape runs out, or cannot be had: either way its key comes up, and is heard to if anyone
    // is there to hear it.
    if (TAPED !== null) {
      this.tape = new Tape(context, this.master, TAPED, () => {
        if (!this.rolling) {
          return;
        }
        this.rolling = false;
        if (this.open) {
          this.click(KEY);
        }
      });
    }
    return context;
  }

  /** The room has come within hearing. */
  private begin() {
    this.open = true;
    clearTimeout(this.hush);
    this.learn();
    this.raise(pressed());
  }

  /**
   * Sends for the click of the switch, so that it is there by the time the switch is pressed: which
   * may be the first thing anyone presses. Unpacking it takes nothing that a browser holds back
   * until then. And for what the monitor's picture tube says, which is a few seconds of sound, for
   * the same reason.
   */
  private learn() {
    if (this.learnt) {
      return;
    }
    this.learnt = true;
    const unpacked = (url: string) =>
      recording(new OfflineAudioContext(2, 1, 48000), url).then(
        (buffer) => buffer && struck(buffer),
      );
    if (SWITCH !== null) {
      void unpacked(SWITCH).then((snap) => {
        this.snap = snap;
      });
    }
    for (const which of ["on", "off"] as const) {
      const url = TUBES[which];
      if (url) {
        void unpacked(url).then((tube) => {
          this.tubes[which] = tube;
        });
      }
    }
  }

  /**
   * Makes the room heard, if the browser will have it. `allowed` says whether the visitor has
   * pressed anything yet: if they have not, nothing is asked of the browser, and their next press
   * is waited for. The speakers, if they are on, play `after` so many seconds.
   */
  private raise(allowed: boolean, after = 0) {
    if (!this.context && !allowed) {
      this.wait();
      return;
    }
    this.context ??= this.wire();
    this.rain?.start();
    if (this.speakers) {
      this.play(after);
    }
    if (this.rolling) {
      this.tape?.start();
    }
    this.resume();
    this.follow();
  }

  /** Has the room as loud as it is near. */
  private follow() {
    if (this.context) {
      this.master.gain.setTargetAtTime(
        this.near * (1 - (1 - ABSORBED) * this.rapt),
        this.context.currentTime,
        0.05,
      );
    }
  }

  /**
   * And has been left. Everything dies away, and then stops being made at all, and what was
   * unpacked to be played is let go of.
   */
  private close() {
    this.open = false;
    this.heard = this.near = 0;
    // Unless nothing had been heard yet.
    const context = this.context;
    if (!context) {
      return;
    }
    const now = context.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(0, now, 0.06);
    // What the monitor's tube had left to say is not kept for the next time the room is come to.
    // Nor is a pencil left scratching.
    this.still();
    if (this.rubbing) {
      this.rubbing.source.stop(now + 0.1);
      this.rubbing = null;
    }
    this.hush = window.setTimeout(() => {
      this.music?.forget();
      this.rain?.forget();
      this.tune?.stop();
      // The tape stays where it is, with its key down: it goes on from there when the room is come
      // back to.
      this.tape?.stop();
      void context.suspend();
    }, 400);
  }

  /**
   * Has the browser carry on with what it has been given to play. If it will not yet, whatever it
   * has said, the next press is waited for.
   */
  private resume() {
    const context = this.context!;
    if (document.hidden) {
      return;
    }
    void context.resume();
    if (context.state !== "running") {
      this.wait();
    }
  }

  /**
   * Waits for the next press of a key or a button, and has the room heard then, if it is still
   * there to be.
   */
  private wait() {
    if (this.waiting) {
      return;
    }
    this.waiting = true;
    const press = () => {
      // A finger going down is not yet a press: the browser would refuse, and say so where it can
      // be read.
      if (!pressed()) {
        return;
      }
      this.waiting = false;
      for (const kind of PRESSES) {
        removeEventListener(kind, press, true);
      }
      // By now it may be heard after all: a browser takes a moment over starting.
      if (!this.open || this.context?.state === "running") {
        return;
      }
      // This is the press that lets it be, unless it is the tail of one that has just been taken
      // for the switch.
      const now = performance.now();
      if (now - this.switched > 300) {
        this.freed = now;
      }
      // What it has been given to play it still has, and need only be asked again to play it.
      if (this.context) {
        this.resume();
      } else {
        this.raise(true);
      }
    };
    for (const kind of PRESSES) {
      addEventListener(kind, press, true);
    }
  }

  /**
   * Has the speakers play, `after` so many seconds: the music, if there is any to be had, and the
   * room's own tune if not.
   */
  private play(after = 0) {
    const context = this.context!;
    const now = context.currentTime;
    this.volume.gain.cancelScheduledValues(now);
    this.volume.gain.setValueAtTime(this.volume.gain.value, now);
    this.volume.gain.setTargetAtTime(MUSIC, now + after, RISE);
    if (this.music) {
      this.music.start(after);
    } else {
      (this.tune ??= new Tune(context, this.meter)).start(after);
    }
  }

  /**
   * Has them fall silent, at once. The music stays where it is until they are switched on again.
   */
  private stop() {
    const context = this.context!;
    const now = context.currentTime;
    this.volume.gain.cancelScheduledValues(now);
    this.volume.gain.setValueAtTime(this.volume.gain.value, now);
    this.volume.gain.linearRampToValueAtTime(0, now + CUT);
    this.music?.stop(CUT);
    this.tune?.stop();
  }

  /** There is no music to be had, so the room's own tune is played from now on. */
  private makeDo() {
    this.music = null;
    if (this.open && this.speakers) {
      (this.tune ??= new Tune(this.context!, this.meter)).start();
    }
  }

  /**
   * The switch, which sounds the same going on as coming off: played as fast as it is, beside how
   * it was recorded.
   */
  private click(fast = DEEP) {
    if (!this.snap) {
      return;
    }
    const context = this.context!;
    const source = context.createBufferSource();
    const level = context.createGain();
    source.buffer = this.snap.buffer;
    source.playbackRate.value = fast;
    level.gain.value = CLICK;
    source.connect(level).connect(this.master);
    source.start(0, this.snap.from);
  }
}

/**
 * A tape: a whole song, in the player on the shelf. It is too long to be unpacked and held, as the
 * music that goes round is, and it does not go round: so it is played as it arrives, by the means a
 * browser has for that, and at its end it stops, and says so. Stopped before that, it stays where
 * it is. It is heard through the player's own two small speakers, which have little bass to give,
 * and not the last of the treble.
 */
class Tape {
  private player: HTMLAudioElement | null = null;
  private readonly into: AudioNode;
  private readonly level: GainNode;
  private readonly meter: AnalyserNode;
  private readonly wave: Uint8Array<ArrayBuffer>;
  private heard = 0;
  private halt = 0;

  constructor(
    private readonly context: AudioContext,
    out: AudioNode,
    private readonly url: string,
    private readonly over: () => void,
  ) {
    const thin = context.createBiquadFilter();
    const soft = context.createBiquadFilter();
    thin.type = "highpass";
    thin.frequency.value = 105;
    thin.Q.value = 0.7;
    soft.type = "lowpass";
    soft.frequency.value = 9500;
    soft.Q.value = 0.5;
    this.meter = context.createAnalyser();
    this.meter.fftSize = 512;
    this.wave = new Uint8Array(this.meter.fftSize);
    this.level = context.createGain();
    this.level.gain.value = 0;
    thin.connect(soft).connect(this.meter).connect(this.level).connect(out);
    this.into = thin;
  }

  /** Plays it from where it was stopped: or from its beginning, if it had run out. */
  start() {
    clearTimeout(this.halt);
    if (!this.player) {
      // It is sent for now, and not before: few who come to the room will play it.
      const player = new Audio(this.url);
      this.player = player;
      player.preload = "auto";
      this.context.createMediaElementSource(player).connect(this.into);
      player.addEventListener("ended", () => this.over());
      player.addEventListener("error", () => this.over());
    }
    const now = this.context.currentTime;
    this.level.gain.cancelScheduledValues(now);
    this.level.gain.setValueAtTime(this.level.gain.value, now);
    this.level.gain.setTargetAtTime(TAPE, now, RISE);
    // A browser that will not play it says so; one that is stopped again before it has begun says
    // that too, and is not minded.
    this.player.play().catch((refused: unknown) => {
      if ((refused as { name?: string } | null | undefined)?.name !== "AbortError") {
        this.over();
      }
    });
  }

  /** Stops it where it is: silent at once, and with no bump. */
  stop() {
    const player = this.player;
    if (!player || player.paused) {
      return;
    }
    const now = this.context.currentTime;
    this.level.gain.cancelScheduledValues(now);
    this.level.gain.setValueAtTime(this.level.gain.value, now);
    this.level.gain.linearRampToValueAtTime(0, now + CUT);
    clearTimeout(this.halt);
    this.halt = window.setTimeout(() => player.pause(), CUT * 1000 + 30);
  }

  /**
   * How loud it is at this moment, from 0 to 1. `playing` says whether it is meant to be heard: if
   * not, what was last heard dies away.
   */
  loud(playing: boolean): number {
    if (!playing && this.heard < 0.004) {
      return (this.heard = 0);
    }
    this.meter.getByteTimeDomainData(this.wave);
    let sum = 0;
    for (const sample of this.wave) {
      sum += (sample - 128) ** 2;
    }
    const loud =
      Math.min(1, (Math.sqrt(sum / this.wave.length) / 128) * 4.5) *
      Math.min(1, this.level.gain.value / TAPE);
    // Up at once and down slowly, as a needle falls back.
    this.heard = loud > this.heard ? loud : this.heard + (loud - this.heard) * 0.12;
    return this.heard;
  }
}

/**
 * A seventh of a second of hiss: what the slap of the ball is cut from, and the slide of the
 * telescope's shutter.
 */
function hissOf(context: BaseAudioContext): AudioBuffer {
  const hiss = context.createBuffer(1, Math.floor(context.sampleRate * 0.14), context.sampleRate);
  const grains = hiss.getChannelData(0);
  for (let i = 0; i < grains.length; i++) {
    grains[i] = Math.random() * 2 - 1;
  }
  return hiss;
}

/**
 * Sends for a recording and unpacks it. Null if it cannot be had: what would have played it then
 * plays nothing.
 */
async function recording(context: BaseAudioContext, url: string): Promise<AudioBuffer | null> {
  try {
    const response = await fetch(url);
    return response.ok ? await context.decodeAudioData(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** Each side of a recording, to be read a sample at a time. */
const sidesOf = (buffer: AudioBuffer) =>
  Array.from({ length: buffer.numberOfChannels }, (_, side) => buffer.getChannelData(side));

/**
 * Where in a recording the sound begins and where it ends, in samples. What lies outside them is
 * the silence it was packed with.
 */
export function sounds(buffer: AudioBuffer): [first: number, last: number] {
  const sides = sidesOf(buffer);
  const heard = (i: number) => sides.some((data) => Math.abs(data[i]!) > 0.001);
  let first = 0;
  let last = buffer.length - 1;
  while (first < last && !heard(first)) {
    first++;
  }
  while (last > first && !heard(last)) {
    last--;
  }
  return [first, last];
}

/**
 * A click as it is to be played: from where in its recording, in seconds, and how long it is heard
 * for from there.
 */
export interface Struck {
  buffer: AudioBuffer;
  from: number;
  lasts: number;
}

/**
 * Finds the click in a recording of one. What comes before it would make it late: the silence the
 * recording was packed with, and the finger finding the switch. So it is played from a thousandth
 * of a second before the first sound in it that is a tenth as loud as its loudest, and is heard
 * until its last sound.
 */
export function struck(buffer: AudioBuffer): Struck {
  const rate = buffer.sampleRate;
  const sides = sidesOf(buffer);
  const loud = (i: number) => sides.reduce((most, data) => Math.max(most, Math.abs(data[i]!)), 0);
  let most = 0;
  let first = 0;
  for (let i = 0; i < buffer.length; i++) {
    most = Math.max(most, loud(i));
  }
  while (first < buffer.length - 1 && loud(first) < most * 0.1) {
    first++;
  }
  const from = Math.max(0, first / rate - 0.001);
  return { buffer, from, lasts: (sounds(buffer)[1] + 1) / rate - from };
}

/**
 * How a recording goes round: where in it it is begun the first time it is played, and the part of
 * it that is then played round and round, all in seconds from its start.
 */
export interface Round {
  buffer: AudioBuffer;
  begin: number;
  from: number;
  to: number;
}

/**
 * How a piece of music goes round. It is begun at its first sound. A piece that is one round and no
 * more goes back to its first sound from its last. One with more to it is told how: its round
 * begins `lead` seconds after its first sound, whatever it has played until then being its way in,
 * and is `length` seconds long. That need not be where the sound stops, since a round may end on a
 * rest, and the recording may go on past it.
 */
export function whole(buffer: AudioBuffer, lead = 0, length?: number): Round {
  const [first, last] = sounds(buffer);
  const begin = first / buffer.sampleRate;
  const from = begin + lead;
  return {
    buffer,
    begin,
    from,
    to: length ? Math.min(buffer.duration, from + length) : (last + 1) / buffer.sampleRate,
  };
}

/**
 * How much of the end of the rain is laid over its beginning, in seconds, for it to go round
 * without a join.
 */
const FOLD = 2;

/**
 * Makes a recording of something that has no beginning, such as rain, one that can go round. It
 * does not end as it began, and one kept as an mp3 has a silence at either end of it besides, so it
 * cannot just be started again when it finishes. The silences are left out. Its last two seconds
 * are laid over its first, the one going as the other comes, and it goes round from where those two
 * seconds began to the beginning: there is then no join to hear.
 */
export function round(buffer: AudioBuffer): Round {
  const rate = buffer.sampleRate;
  const sides = sidesOf(buffer);
  const [first, last] = sounds(buffer);
  const all = last + 1 - first;
  const lap = Math.min(Math.floor(rate * FOLD), all >> 2);
  const kept = all - lap;
  // The one comes as the other goes, by a quarter turn in all, so that together they are as loud
  // all the way through.
  const step = Math.PI / 2 / Math.max(1, lap);
  const turn = Math.cos(step);
  const lean = Math.sin(step);
  let coming = 0;
  let going = 1;
  for (let i = 0; i < lap; i++) {
    for (const data of sides) {
      data[first + i] = data[first + i]! * coming + data[first + kept + i]! * going;
    }
    const next = coming * turn + going * lean;
    going = going * turn - coming * lean;
    coming = next;
  }
  return { buffer, begin: first / rate, from: first / rate, to: (first + kept) / rate };
}

/**
 * How a recording that goes round is played: how loud, how gently it comes up, where it is begun,
 * and who is told if it cannot be had.
 */
interface Manner {
  level?: number;
  swell?: number;
  anywhere?: boolean;
  lost?: () => void;
}

/**
 * A recording played round and round, with no gap where its end meets its beginning: which is more
 * than a player of the ordinary kind can do with an mp3, and why it is unpacked whole and played
 * from there.
 *
 * It is sent for when it is first wanted. Unpacked, a minute of sound is a fair weight to hold, so
 * it is let go of when the room is left, and unpacked afresh the next time. Where it had got to is
 * remembered all the while.
 */
class Loop {
  private readonly level: GainNode;
  private coming: Promise<Round | null> | null = null;
  private playing: AudioBufferSourceNode | null = null;
  private wanted = false;
  private due = 0;
  /**
   * Where in the recording it is, in seconds, as of `since` by the context's clock; and the part of
   * it that goes round.
   */
  private at: number | null = null;
  private since = 0;
  private span: [from: number, to: number] = [0, 0];

  constructor(
    private readonly context: AudioContext,
    out: AudioNode,
    private readonly url: string,
    private readonly shape: (buffer: AudioBuffer) => Round,
    private readonly manner: Manner = {},
  ) {
    this.level = context.createGain();
    this.level.gain.value = manner.level ?? 1;
    this.level.connect(out);
  }

  /**
   * Starts it `after` so many seconds, or as soon after that as it has arrived: from where it left
   * off, if it has played before.
   */
  start(after = 0) {
    if (this.wanted) {
      return;
    }
    this.wanted = true;
    this.due = this.context.currentTime + after;
    this.coming ??= recording(this.context, this.url).then(
      (buffer) => buffer && this.shape(buffer),
    );
    const coming = this.coming;
    void coming.then((loop) => {
      // Unless it has been let go of in the meantime, or stopped, or is playing already.
      if (this.coming !== coming) {
        return;
      }
      if (!loop) {
        this.manner.lost?.();
      } else if (this.wanted && !this.playing) {
        this.begin(loop);
      }
    });
  }

  /** Stops it `after` so many seconds, and remembers where it had got to. */
  stop(after = 0) {
    this.wanted = false;
    const source = this.playing;
    if (!source) {
      return;
    }
    this.playing = null;
    // Where it will have got to by then: on through the recording, and round and round the part of
    // it that goes round.
    const when = this.context.currentTime + after;
    const [from, to] = this.span;
    const reached = this.at! + Math.max(0, when - this.since);
    this.at = reached < to ? reached : from + ((reached - from) % (to - from));
    source.stop(when);
    source.addEventListener("ended", () => source.disconnect());
  }

  /**
   * Lets go of the recording itself, which is the weight of it. It is sent for again the next time
   * it is wanted.
   */
  forget() {
    this.stop();
    this.coming = null;
  }

  private begin(loop: Round) {
    const { context, manner } = this;
    const source = context.createBufferSource();
    const when = Math.max(this.due, context.currentTime);
    source.buffer = loop.buffer;
    source.loop = true;
    source.loopStart = loop.from;
    source.loopEnd = loop.to;
    source.connect(this.level);
    this.at ??= manner.anywhere ? loop.from + Math.random() * (loop.to - loop.from) : loop.begin;
    source.start(when, this.at);
    if (manner.swell) {
      this.level.gain.cancelScheduledValues(0);
      this.level.gain.setValueAtTime(0, when);
      this.level.gain.setTargetAtTime(manner.level ?? 1, when, manner.swell);
    }
    this.since = when;
    this.span = [loop.from, loop.to];
    this.playing = source;
  }
}

/** Half a beat, in seconds. */
const STEP = 60 / 126 / 2;
const HOLD = 99;
/**
 * The tune, a half-beat at a time, in semitones above the A that orchestras tune to. Eight bars.
 */
const LEAD = [
  -2,
  HOLD,
  3,
  HOLD,
  7,
  HOLD,
  5,
  3,
  5,
  HOLD,
  2,
  HOLD,
  -2,
  HOLD,
  HOLD,
  HOLD,
  0,
  HOLD,
  3,
  HOLD,
  7,
  HOLD,
  5,
  3,
  0,
  HOLD,
  -4,
  HOLD,
  0,
  HOLD,
  3,
  HOLD,
  -2,
  HOLD,
  3,
  HOLD,
  7,
  HOLD,
  10,
  7,
  5,
  HOLD,
  10,
  HOLD,
  8,
  7,
  5,
  HOLD,
  3,
  HOLD,
  0,
  HOLD,
  -4,
  HOLD,
  0,
  HOLD,
  2,
  HOLD,
  5,
  HOLD,
  3,
  HOLD,
  HOLD,
  HOLD,
];
/** What is played under it, two notes to the bar. */
const BASS = [-21, -14, -26, -19, -24, -17, -28, -21, -21, -14, -26, -19, -28, -21, -26, -19];

/**
 * A tune of the room's own, for when there is no other: two voices of the plainest kind, as a
 * computer of the time would have made them, played round and round.
 */
class Tune {
  private timer = 0;
  private next = 0;
  private step = 0;

  constructor(
    private readonly context: AudioContext,
    private readonly out: AudioNode,
  ) {}

  /** Starts it, `after` so many seconds. */
  start(after = 0) {
    if (this.timer) {
      return;
    }
    this.next = this.context.currentTime + 0.06 + after;
    // Notes are asked for a little ahead of when they sound, since a timer cannot be trusted to the
    // moment.
    this.timer = window.setInterval(() => this.ahead(), 80);
    this.ahead();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = 0;
  }

  private ahead() {
    // A clock that has been stopped, as it is until the browser lets the room be heard, has nothing
    // to be ahead of.
    if (this.context.state !== "running") {
      this.next = Math.max(this.next, this.context.currentTime + 0.06);
      return;
    }
    while (this.next < this.context.currentTime + 0.3) {
      const at = this.step % LEAD.length;
      const pitch = LEAD[at]!;
      if (pitch !== HOLD) {
        let length = 1;
        while (length < 8 && LEAD[(at + length) % LEAD.length] === HOLD) {
          length++;
        }
        this.note("square", pitch, length * STEP, 0.4);
      }
      if (this.step % 4 === 0) {
        this.note("triangle", BASS[(this.step / 4) % BASS.length]!, STEP * 3.6, 0.9);
      }
      this.next += STEP;
      this.step++;
    }
  }

  private note(shape: OscillatorType, pitch: number, length: number, loud: number) {
    const voice = this.context.createOscillator();
    const level = this.context.createGain();
    voice.type = shape;
    voice.frequency.value = 440 * 2 ** (pitch / 12);
    level.gain.setValueAtTime(0, this.next);
    level.gain.linearRampToValueAtTime(loud, this.next + 0.012);
    level.gain.setTargetAtTime(0, this.next + length * 0.7, length * 0.16);
    voice.connect(level).connect(this.out);
    voice.start(this.next);
    voice.stop(this.next + length + 0.5);
  }
}
