# The zoom-out room

Zooming out of any page, or scrolling down past the end of it, reveals that it
is showing in a browser window on a 1990s computer, in a bedroom on a wet
evening. The page stays real throughout: links, scrolling and text selection
keep working on the monitor, and the computer around it works too. So does a
good deal of the room: there is a telescope to look through, a game to pick up
and play, a tape to put on. Zooming or scrolling back returns to the page.

The one sign of it on a page is at the page's foot, after the links there. On
desktop it is a **Scroll Down ↓** button. On mobile, **Keep scrolling** and a
down arrow sit below the links, with space above the phone's bottom edge. Swipe
up again from the end of the page to enter. Both appear only once the room is ready.
Nothing else about a page is changed to make any of this possible.

## Where it runs

In any browser that can draw with a graphics card: Chrome, Edge, Brave, Safari
and Firefox, at a desk or on a phone. Anything else gets the plain site and
downloads nothing.

Each page carries one small inline script, the gate (`src/room/gate.ts`). It
loads the room at idle only when all of these hold:

- the browser has WebGL 2;
- the visitor has not asked for reduced motion or reduced data, and is not on
  the slowest kind of connection (one the browser calls `2g`);
- the machine has at least two cores and 2 GB of memory, where the browser
  says what it has.

There are two ways of showing the page in the room (`src/room/surface.ts`),
and which is used is the browser's doing:

- **Painted.** Where the browser has
  [HTML-in-Canvas](https://developer.chrome.com/docs/web-platform/html-in-canvas),
  which is Chrome and Edge 157 or later and Brave on the same engine, the
  page's elements are drawn into the canvas, as a picture on the glass, by the
  same hand that draws the room. It is the truer of the two: the picture bows
  with the glass, and nothing of it can be told from the rest of the room.
- **Tilted.** Everywhere else, which is Safari and Firefox, and so every
  iPhone, the elements stay what they are and are tilted into place with CSS,
  over a canvas that holds only the room. The glass is flat. Everything else
  is the same.

And the room is shown only once it has been built, on a machine that can build
it (see [Keeping it out of the way](#keeping-it-out-of-the-way)). There is
nothing in between: until the room is there, and wherever it cannot be, the page
is a page, and zooming and scrolling are the browser's own.

To build the site without it, set `"room": false` in `data/site.json`.

## Getting around

Zooming out goes through four stops: the page, the screen (the glass fills the
window, which is where the computer is comfortable to use), the whole monitor,
and the room.

| Input | Effect |
|---|---|
| Scrolling down, with nothing further down to scroll to | Draws back from the page, following the fingers; let go, it comes to rest on a stop |
| Scrolling up, with the page on the monitor at its end | Comes back the same way |
| Trackpad pinch | Zooms out and back in, tracking the fingers one to one |
| Ctrl + scroll (Cmd + scroll on a Mac) | The same |
| Cmd/Ctrl + minus | One stop further out |
| Scroll Down ↓, at the foot of the desktop page | The same. The page has it on the monitor too, so it can be pressed again there |
| Cmd/Ctrl + plus | One stop back in |
| Cmd/Ctrl + 0 | Back to the page |
| Escape | Closes whatever is open on the computer; with nothing open, back to the page |
| The browser window's maximise button, or a double-click on its title bar | Back to the page |
| In the room: drag | Looks around |
| In the room: scroll | Walks towards the monitor and away from it, a stop at a time |
| In the room: click the monitor | Walks up to it |
| In the room: click a speaker | Switches the music on, or off again |
| In the room: click the basketball | Bounces it. Click it again as it bounces and it goes higher |
| In the room: click the telescope | Puts an eye to it: see [The telescope](#the-telescope) |
| In the room: click a poster | Walks up to it. A click anywhere, Escape, or zooming out steps back |
| In the room: click the radio-cassette player | Plays its tape, or stops it |
| In the room: click the handheld on the desk | Picks it up: see [The handheld](#the-handheld) |
| With the monitor in view: click the button under its screen | Switches its display off, or on again |

Whatever in the room does something when it is clicked shows the pointer that
a link does, and all of it but the monitor wears a small ring where it is to
be pressed.

A slight zoom-out springs back, so an accidental pinch or scroll does nothing.
A pinch can be let go anywhere, and one that ends near a stop settles on it.
Scrolling always comes to rest on a stop.

Only zooming *out* is taken over, and only from the browser's default zoom:

- Zooming in is never intercepted on the page.
- A pinch is taken only when the page is not magnified. Pinching out past 100%
  does nothing natively, so nothing is lost.
- The keyboard and Ctrl + scroll shortcuts change the browser's own zoom, so
  they are taken only when the page looks unzoomed. Browser zoom cannot be read
  directly; `atDefaultZoom` in `src/room/guard.ts` infers it and answers "no"
  when unsure. The cost is that those shortcuts cannot shrink this site below
  100%. The browser's menu still can.
- Scrolling is the page's own for as long as the page has anywhere to scroll
  to. See the next section.
- Safari enlarges a page without saying so anywhere a page can read, and
  neither it nor Firefox counts a side panel in the window's width. So there
  the shortcuts are taken only while the page is as wide as the window
  (`strict` in `atDefaultZoom`).

### On a touch screen

A phone has no wheel and no keys, and the room is walked through with fingers:

| Input | Effect |
|---|---|
| Two fingers drawn together | Draws back from the page and on into the room, following them. Spread, they come back |
| One finger pushing the page up from its end | Draws back as scrolling on from the end does, and comes to rest on a stop |
| In the room: one finger | Looks around |
| In the room: a tap | Presses what is under it. On the monitor, from across the room, it walks up to it |

Everything else a finger does is left as it was: scrolling the page, and
enlarging it. Whose a touch is has to be settled at its first movement and
cannot be gone back on, so the browser is refused nothing until a touch has
shown itself to be the camera's: one finger by going some way up from the end
of the page, two by coming together at all. A page that is shown enlarged is
never taken.

### Scrolling in

Scrolling down moves the camera once there is nothing further down to scroll
to: at the end of a page, and anywhere on a page that fits in the window. The
page goes into the canvas at the first touch and draws back as it is scrolled, a
thousandth of a zoom level to the pixel, following the fingers. Scrolling up
brings it back the same way, and what is left of a scroll that has brought the
page home scrolls the page.

The page itself is not scrolled by any of this, and nothing is added to it to
make room for scrolling. The monitor shows it as it was left: from its top, if
that is where it was.

What a scroll does is decided by its first event, as the browser decides it:
the browser lets a run of scrolling be taken from it at the first event or not
at all, and marks the later events of a run it has kept as ones that cannot be
cancelled. So a flick that carries a long page to its end is spent there,
however much of it is left, and it takes another to go on. Nobody is thrown
into the room by scrolling to the bottom of a post.

How the camera takes a scroll depends on what is sending it (`pull` in
`zoom.ts`):

- **Fingers on a trackpad** are followed one to one. Let go, the camera lands
  on the nearer stop, leaning the way it was going, and at least one stop on
  from where it began if the scroll went anywhere (`landing`).
- **A scroll that is thrown** goes on arriving for a second or two after the
  fingers have left the trackpad, slower all the time. The camera does not wait
  that out. Once a thrown scroll is seen to be dying away it makes for the stop
  the scroll would carry it to, in one movement, and the rest of the scroll runs
  on without it. A new push takes it up again.
- **A wheel that turns in notches** gives nothing to follow, so the camera sets
  off for the next stop at the first notch. A few notches together go as far as
  that many pixels would.

On the monitor the wheel scrolls the page while the page has somewhere to go
that way. At either end of it, or over the desktop or the room, where there is
nothing to scroll, it moves the camera; and at the end of the page it moves the
camera both ways, back towards the page as well as on from it.

## The computer

The desktop is a pastiche of its time, with no real product's name or logo on
it: the system is Panes 97, the machine an AK 486, the browser Internet Voyager.
Everything on it works (`src/room/os/`):

- **Windows** can be dragged by their title bars, minimised to the taskbar and
  closed. The Start menu, its submenus, the desktop shortcuts (double-click) and
  the desktop's right-click menu all do what they say.
- **Internet Voyager** is the window the page is in. Back, Forward, Stop,
  Refresh and Home work; so do the address bar, Favorites, History, Find, View
  Source and the menus. The status bar says where a link leads.
- **Explorer** opens My Computer. Drive C holds My Documents, which is filled
  from the site itself: each post is a file in Writing, and there are folders of
  projects, news and links, the CV, and a picture.
- **Notepad** opens text files. **Command Prompt** answers `DIR`, `CD`, `TYPE`,
  `TREE`, `START`, `VER`, `HELP` and a few more, over the same disk. **Mines**
  is a game of mines. **Run** takes a program, a path or an address.
- **Shut Down** turns the computer off, or restarts it through its start-up
  screens. The room is lit partly by the screen, so it dims and comes back too.

The page is never out of reach. Zooming in past the screen always turns the
computer on, restores the browser and brings it to the front first.

**Browsing stays in the computer.** While zoomed out, following a link to
another page of the site fetches that page and swaps it in where the old one
was, with the Navigation API, rather than loading a new document and with it a
plain page. Each page is a real history entry at its real address, so the
browser's own Back and Forward work afterwards, in the room or out of it.
Downloads and other sites open in a new tab. A page that cannot be fetched is
loaded the ordinary way.

The site's posts, links and CV are written into the bundle when the site is
built (`ROOM_SITE`, assembled in `src/build.tsx`), so the files change name
whenever the content does.

## The room

It is laid out after the room in the photograph on the home page: white walls, a
window in the left one with a radiator under it and an air conditioner let into
the wall between the two, a parquet floor, a black desk with a white top and a
shelf that pulls out for the keyboard, and a black desk chair without arms,
deep in its cushions. The same photograph stands framed on the desk.

On a shelf over the desk, not far under the ceiling, are a trophy, a table
tennis paddle resting red side up on its ball, and between the two a
whiteboard with a chart on it. On top of the bookshelf are a Leica M3, three
lenses for it, and a photograph in a frame. A telescope stands by the window,
a radio-cassette player on the bookshelf, a handheld game lies on the desk
beside a mug, and at the far end of the desk a visitors' book, with a pencil
and an eraser.

**The basketball** on the floor bounces when it is clicked, straight up and
down, turning a little as it goes (`src/room/scene/bounce.ts`). It is worked
out as it would happen, 2,400 steps to the second. In the air it has its
weight, the air's resistance, which goes as the square of its speed, and the
little the air bears it up. Against the floor it is a bag of air at the
pressure the game asks for: it flattens, the floor pushes back with that
pressure over the patch that is flat, and some of what it came down with is
lost in the flattening, more of it the harder it lands. Let fall from 1.8 m it
comes back to about 1.3, which is how a basketball is tested; it is against the
floor for about a hundredth of a second, a centimetre or two out of round; and
it rattles to a stop after a few seconds, as one does. A click is a push from
under it, with whatever it takes to send it higher than it was bouncing: by a
quarter of that height, and by a hop that grows with each push since it last
lay still. Pushed often enough it reaches the ceiling, and comes back off that
too. Its shadows are the only ones in the room that are worked out more than
once.

**The posters** can be walked up to. A click on one brings the camera to stand
square in front of it, with the poster four fifths the height of the window,
and lights it a little better than the room does. A click anywhere, Escape,
zooming out, or two fingers drawn together steps back to where the camera left
the room from. The whiteboard on the shelf is gone up to in the same way (see
[The whiteboard](#the-whiteboard)).

**The radio-cassette player** on the bookshelf plays its tape when it is
clicked, and stops when it is clicked again. It is seen to play. The tape is
nothing to do with the speakers: it plays whether they are on or off, as loud
as their music does, and stops at its end. It does not go round, and whether
it was playing is not remembered.

### The monitor's switch

The button under the screen, at its right, switches the display off and on
again. The picture does what a picture tube's does (`src/room/tube.ts`).
Switched off, it falls into a bright line, the line draws in to a spot, and the
spot fades. Switched on, there is nothing for a moment while the tube warms,
and then the picture comes up out of the dark a little too large and settles.
The room is lit partly by the screen, so it dims and comes back with it; and
what is heard is a recording of a tube doing each (see
[What is heard](#what-is-heard)).

While the display is off there is nothing on the glass to go to. The camera
draws back until the whole monitor is in view, if it was nearer, and comes no
nearer than that until the display is on again (`least` in `zoom.ts`). The
glass is then glass: dark, bowed, and showing the room's lamps. Nothing on the
computer can be pointed at, tabbed to or read out meanwhile.

### The note

A note is stuck to the monitor under its screen, written by hand: the day's
date, how many commits the site's author has made in the past week, and how
many people have come to the site.

The date is the visitor's own. The two numbers cannot be known when the site is
built, so the room asks for them, from `/api/note`, which is one of the two
things the site asks of a server (`api/note.ts`; all of what it does is in
`src/tally.ts`). On Vercel it is an edge function and needs nothing installed.
The other is the keeping of [the visitors' book](#the-visitors-book).
What it needs to be told is in the project's environment, and it does without
whatever it is not told:

| Variable | What for |
|---|---|
| `GITHUB_TOKEN` | With a token that can read its owner's contributions, work in private is counted too. Without one, only what GitHub shows anybody. |
| `KV_REST_API_URL` and `KV_REST_API_TOKEN`, or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` | Where the count of visitors is kept: a Redis store spoken to over HTTP, as Vercel's and Upstash's are. Without one nobody is counted, and the note says nothing of visitors. |

Whose commits they are is whoever the site's GitHub link leads to (`links` in
`data/site.json`). A line that cannot be had is left off the note, so with
nothing set up it carries the date, and the commits if GitHub answers.

On Vercel the store is an Upstash for Redis one, from the marketplace, which
sets the first pair of variables itself. It is connected to production alone,
so that a preview counts nobody:

```sh
vercel integration add upstash/upstash-kv --name <name> --billing-plan free --meta autoUpgrade=false -e production
```

The first time, Vercel wants Upstash's terms accepted in the browser. The
marketplace's other Redis will not do in its place: it is spoken to over a
socket, which a function at the edge has not got. The variables reach the
function at the next deployment.

A visitor is a browser that has not been to the site before. The gate marks it
(`localStorage`, under `site.seen`) and says so, once; the server believes one
such a day from any one address, and nothing from a crawler. What it keeps is
one number, and for a day a scrambled mark that an address has been counted.
Nothing else about anyone is kept.

The hand is Caveat, by the Caveat Project Authors, under the SIL Open Font
License (`public/fonts/note.woff2`, with the licence beside it). Without the
file the note is written in whatever hand the visitor's machine has.

### The telescope

A click on the telescope puts an eye to it, and what is seen is the sky as it
is (`src/room/sky/`): tonight's, over the chief town of the visitor's time
zone, which is as near as it can be put without asking anyone where they are.
The stars are every star an eye can see, and with them the ones a small
telescope adds. The Sun, the Moon and the planets are where they are at that
hour, worked out from theories of their motion (`astro.ts`). The Milky Way is
behind them.

- Dragging turns the telescope, and scrolling or pinching magnifies. Pressing a
  star, a planet or a constellation says what it is.
- Where it is still light, the sky shown is tonight's, once it is dark, and it
  can be asked for as it is now. The date and the hour can be changed, and the
  night let go by.
- It says what is worth looking at tonight, and will show the way round.
- It can be seen from the chief town of any other time zone.
- The figures of the constellations, names, a grid, the lines that lead from
  one group of stars to the next, and a red light for eyes that are used to the
  dark are switched in the box at the foot.
- Escape, the button in the corner, or Cmd/Ctrl + 0 comes back to the room.

None of it is fetched until someone goes to the telescope: the code that draws
it, and the sky itself, which is in `public/sky/` and is about 600 KB to begin
with. The fainter stars and the face of the Moon are sent for when they are
wanted.

The sky is made from public data by two scripts, run by hand when the data is
taken in afresh, and not when the site is built:

```sh
bun run sky:fetch     # sends for the data, into .cache/sky/, and checks each file against its hash
bun run sky:catalog   # makes public/sky/ from it
```

What they write is committed. It does not go stale: a star is where it was, and
where the planets and the Moon are is worked out when someone looks. Whose data
it is, and on what terms, is in [`public/sky/CREDITS.md`](../public/sky/CREDITS.md).
The stars and the figures are under CC BY-SA 4.0, and so are the four files
made from them.

A visitor whose time zone cannot be told is shown the sky over New York, or
over whatever `"sky": { "home": "Europe/Paris" }` in `data/site.json` names.

### The handheld

The handheld on the desk plays
[Slay the CLI](https://github.com/anthonykrivonos/slay-the-cli), which is the
site's author's own game, and is played in a terminal. It is the game itself
that runs, unchanged, and not a likeness of it. The game asks two things of
whatever runs it, a terminal to print on and be typed at and somewhere to keep
a run; here it is given a canvas for the one and the browser's storage for the
other (`src/room/handheld/`).

| Input | Effect |
|---|---|
| Click the handheld | The camera comes down over it, and it is switched on |
| Any key the game has a use for | Goes to the game. The first also brings the camera down to the screen |
| Click its screen; scroll or pinch in; Cmd/Ctrl + plus | Nearer: the screen fills the window |
| Scroll or pinch out; Cmd/Ctrl + minus | Back to the whole of it, and from there, puts it down |
| Cmd/Ctrl + 0; a click on the desk | Puts it down |
| Its own buttons, with a pointer or a finger | The cross is the arrow keys, A is Enter, B is Escape, START ends the turn and SELECT reads whatever the cursor is on |

Escape is the game's, which has a use for it, and does not put the handheld
down. Put down, the game stays as it was and is found so when the handheld is
picked up again. It saves after every move (`localStorage`, under
`room.slay.save` and `room.slay.prefs`), so a run is found again on another
day too. Quitting it from its own menu switches the handheld off and puts it
down. It makes no sound.

Its screen is ten wide to nine tall. Seen from over the whole handheld it is
part of the room and is drawn by the room. Nearer, the same picture is laid
over the room at the display's own sharpness, a pixel of it to a pixel of the
screen, as the page is on the monitor (`lay` in `stage/stage.ts`). How much the game
is given to print in depends on how large that is (`gridFor` in
`handheld/terminal.ts`): 132 columns by 59 rows in a large window, down to the
80 by 36 that is the least it will print in. From 120 columns it draws its
creatures and gives its cards their shape. On a phone it runs, in 80 columns,
and its letters are smaller than is comfortable.

The game is a good deal of code, and is fetched when a pointer first comes to
the handheld, by nobody else.

It is a dependency, pinned to a commit in `package.json`:

```json
"slay-the-cli": "github:anthonykrivonos/slay-the-cli#7194ebde972c91aee882c915f14c27b411cb4a9d"
```

To take in a newer one, change the commit, run `bun install`, and then
`bun test` and `bun run room:check`, which play it. What the room uses of it is
`runApp`, and the shapes of the terminal and the saves it is handed
(`TerminalPort`, `SaveIo`); a version that changes those wants
`src/room/handheld/` changed with it.

Slay the CLI is an unofficial, non-commercial fan reimplementation of Slay the
Spire, not affiliated with or endorsed by Mega Crit Games LLC. It contains no
game code, no game assets and no copied prose. Its full notice is
[docs/LEGAL.md](https://github.com/anthonykrivonos/slay-the-cli/blob/7194ebde972c91aee882c915f14c27b411cb4a9d/docs/LEGAL.md)
in its repository. The handheld itself is a pastiche of its kind, with no real
maker's name or mark on it.

### The visitors' book

The notebook at the far end of the desk is a visitors' book. It has eleven
pages that anyone may write on, and what is written in it is kept, for whoever
opens it next (`src/room/book/`, and `src/guestbook.ts` for the keeping of it).

| Input | Effect |
|---|---|
| Click the book | The camera comes to stand over it. The closed cover stays in view for two extra seconds before it opens. |
| Bring the pointer over a page | The pencil comes to hand. Press and draw to write: with a mouse, a finger, or a pen, which is felt for how hard it is pressed |
| Click the eraser, or E | Takes up the eraser. Click the pencil, or P, for the pencil again |
| Right click, or Control-click on a Mac | Puts down whatever is in the hand. Nothing is written until one of the two is taken up again, or the book is next opened, when the pencil is ready as before |
| Cmd/Ctrl + Z | Takes back the last thing done to the page |
| Drag the corner of a leaf, or click it; ← and →, Page Up and Page Down; two fingers drawn across a trackpad | Turns a leaf |
| In a narrow window, a tap on a page, or on the inside of the cover | Goes nearer, to that page. A tap on the edge of the other one goes across to it |
| Escape; a click on the desk; scroll or pinch out | Steps back: from one page to the whole book, and from there shuts it |

Everybody's writing is in pencil, and grey. A visitor's own is shown to them
in blue, which is the colour of the lead of the pencil they are given, so that
they can tell what is theirs: it is theirs on another day too, in the same
browser. Nobody else sees it blue.

The eraser rubs out what its own hand wrote and nothing else, and takes nearly
all of it the first time it goes over. Drawn across somebody else's writing it
does nothing, and nothing is kept of that. A pen that is turned over to its
eraser is the eraser for as long as it is.

It has five leaves that turn, which is ten of its pages, on a block of more
that do not: and the uppermost page of that block, which is come to after the
last leaf, is the eleventh, and the last. A leaf is paper: it bends as it is turned, the end of it that is held
leads the other, it throws a shadow on the page it has left, and it is heard to
land. A pencil's top lags its point a little as it goes, as it does in a hand.
Inside the cover is a word of welcome, and what a visitor should know before
they write: that the address they write from is kept with what they write. In
a window too narrow to read that from over the whole book, the inside of the
cover is gone nearer as a page is.

What makes it a book that can be written in is fetched when a pointer first
comes to it, by nobody else, and is about 10 KB.

**What is kept, and where.** The site's second function, `/api/book`
(`api/book.ts`), which runs on Node, keeps the book in a private [Vercel Blob](https://vercel.com/docs/vercel-blob)
store, a page to a blob (`book/v1/page-0.json` to `page-10.json`). A page is who
has written on it, each by a mark that their browser made up and that says
nothing else of them, and what each put there: lines and rubbings, as the
points the pencil went through and how hard it was pressed
(`src/room/book/strokes.ts`). With each visitor's writing is kept when they
began, when they were last there, and the last eight addresses (IP addresses)
they wrote from. Anyone may ask for a page, and is given the writing and the
marks. Nobody is given the addresses but the book's owner.

A browser keeps its mark, and the key that proves the mark is its own, in
`localStorage` (`room.book.me`), with whatever it has written that has not yet
been heard to arrive (`room.book.mine`). It says what it has done to a page and
not what the page now is, so two visitors writing at once lose nothing of each
other's, and the same thing said twice is done once. What cannot be sent is
kept and sent later. Where there is no store at all, the book is one that each
visitor has to themselves.

There is only so much room. A line is 2,000 points at the most; a visitor has
600 lines and rubbings to a page, and 40,000 points among them; a page takes
300 visitors, and is full at 200,000 points, which is a good many hundred
lines. From one address
a page takes twelve visitors, and four visitors' worth of writing between
them; and an address may write forty times a minute.

**Setting it up.** The book works with nothing set up, but keeps nothing. To
keep it:

1. Make a private Blob store and connect it to the project: in Vercel, under
   Storage; or with `vercel blob create-store <name> --access private --yes
   --environment production`. That gives the function `BLOB_READ_WRITE_TOKEN`,
   which is all it needs.
2. Give the project a `BOOK_ADMIN_KEY`: a long secret of the owner's own
   making, such as `openssl rand -hex 24` prints.
3. Deploy again.

For this site that has been done. The store is `anthonykrivonos-visitor-book`,
in `iad1`, joined to the project `anthonykrivonos` for production; and
`BOOK_ADMIN_KEY` is kept there as a secret, which Vercel will not show again.
The owner's copy of it is in `.env.book.local`, which is not committed and is
not sent to Vercel. To change the key, make another, put it in both places
(`vercel env add BOOK_ADMIN_KEY --environment production --force`), and
deploy.

The function runs on Node, in the region the store is in, and not at the edge
as the note's does. What speaks to the store (`@vercel/blob`) is made for
Node, and brings with it a good deal that there is none of at the edge. And
what Vercel makes of a function here is each of its files turned from
TypeScript to JavaScript, one for one, with what each asks for by name left
as it was written: so `tsconfig.json` has `rewriteRelativeImportExtensions`,
which has `./guestbook.ts` asked for as `./guestbook.js`, which is what there
then is. Without it neither of the site's functions finds the rest of itself.

A store is not free of limits. On a plan that is paid for, each thing done to
it past what the plan includes is charged for, at very little. On the Hobby
plan a store allows 2,000 writes and 10,000 reads a month, and answers nothing
for thirty days once either is passed. What a visitor writes is sent a few
seconds' worth at a time, and each sending is a read and a write; each page
somebody opens is a read, unless somebody else opened it in the last twenty
seconds. While a store is not answering, the book is as it is with no store:
each visitor's writing stays in their browser, and is sent when it can be.

**Looking after it.** Nothing is looked over before it is shown: what a visitor
writes is there for the next one at once. What there is instead is the owner's
key.

- In a browser, opening the site once as `/?book-key=<the key>` makes that
  browser the owner's (`localStorage`, `room.book.key`; the key is taken out of
  the address). Its eraser then rubs out anybody's writing. `/?book-key=`, with
  nothing after it, makes it a visitor's again.
- At a terminal, `scripts/book.ts` shows who has written what, when and from
  where, and takes a hand's writing off a page:

  ```sh
  BOOK_ADMIN_KEY=<the key> bun scripts/book.ts                  # every page
  BOOK_ADMIN_KEY=<the key> bun scripts/book.ts 3                # one page, counted from 0
  BOOK_ADMIN_KEY=<the key> bun scripts/book.ts wipe 3 <mark>    # all that one hand wrote on it
  ```

  It asks the live site, or whichever `BOOK_URL` names. With the key in
  `.env.book.local`, `bun --env-file=.env.book.local scripts/book.ts` does the
  same without its being typed.

Run at home (`bun run dev`), the book is kept in `.cache/book/`, a page to a
file, and the owner's key is `dev`.

### The whiteboard

The whiteboard on the shelf over the desk keeps count of a rating, and shows
how it has gone: a chart, drawn on it in marker, by hand
(`src/room/scene/whiteboard.ts`). What it draws is a log that is kept by hand,
in `content/elo.md` (`src/elo.ts`). At the head of the log is what the chart is
called, what the number is, and what it is making for; and under that, a line
for each reading:

```md
---
title: Road to 2000
subtitle: Table Tennis Elo
goal: 2000
---

- 2026-08: 200
- 2026-09: 400
- 2026-12: 800
```

To add a reading, add a line, with the day where it is known
(`- 2026-12-11: 812`): the chart is drawn afresh when the site is next built,
and at once under `bun run dev`. All three fields at the head are optional,
and so is the head. Without the log, or with no reading in it, there is no
whiteboard.

**What a line may be.** A reading is a list item or a row of a table, and
begins with its date:

```md
- 2026-12-11: 812
- 2026-12-11 812
- 2026-12-11 - 812 (beat the club champion)
- 2026-12: 800
| 2026-12-11 | 812 | a note |
```

The date is a day, or a month alone, which stands for the first day of it.
After it comes the rating, with a colon, a comma, a dash or only a space
between; and anything after the rating is a note, and is not drawn. The lines
may be in any order. Of two for one day, the one lower down is kept. Whatever
is not a list item or a table row that begins with a figure is the log's own
prose, and says nothing to the chart: nor does anything in a code fence or a
comment. A line that begins as a reading and is not one, such as a date there
is no such day as, stops the build, which says which line it was.

**How the chart is made of them** (`charted.ts`). Nothing about it is set by
hand:

- Along the bottom go the months, from the one the first reading was taken in
  to the end of the one the last was. A reading stands as far through its
  month as its day is. Where there are too many months to name, every second
  is named, or every third, and so on; and each year is said under the first
  of its months that is.
- The side goes from nothing up to what is being made for, for as long as that
  is ahead: so the road there is the height of the chart. Once it has been
  passed, or with nothing to make for, the side goes to a round number above
  the highest reading. It is marked at about five round numbers on the way.
- What is being made for is a line of dashes across the chart, with a flag at
  the end of it.
- Each reading has a spot, and the line runs from each to the next. Where they
  come thick the spots are smaller, and one that would sit on top of another
  is left out.
- What a reading was is written beside it where there is room: over it and to
  the left for choice, and otherwise wherever round it is clear. Nothing is
  written over the line, a spot, the line of what is made for, or another
  number, so where readings crowd together only some are said. The last is
  always said, larger, with a ring round it.
- What the chart is called is written across the top, and what the number is
  across from that, or the years if that is not said. A long name is written
  smaller, to fit.

It is gone up to as a poster is, and stepped back from in the same ways. What
is written on it is in the hand the note is written in.

### What is heard

The room is heard as well as seen (`src/room/scene/sound.ts`). It comes up as
the camera draws back from the page, is in full hearing by the time the screen
fills the window, and is silent on the page. All of it is kept low.

- **Rain**, very low, and whatever the speakers are doing.
- **Music** from the speakers either side of the monitor, quietly, with rings
  of sound leaving their cones while it plays. The speakers are a switch.
  Clicking one clicks; going off, the music stops at once, and going on it
  waits for the click to have died away and for half a second more. It carries
  on from where it stopped. Which way the speakers were left is kept in the
  browser (`localStorage`, under `room.speakers`) and found again on the next
  visit. They are off for anyone who has not switched them on: the room plays
  no music until it is asked to.
- While they are silent, a small ring on each cone shows that they can be
  pressed.
- **The tape** in the radio-cassette player, when it is played: as loud as the
  music, and from where the player is. Its key clicks as the speakers' switch
  does, played slower, since it is a heavier thing.
- **The monitor**, as its display is switched off and on: a recording of a
  picture tube. Going on, it is the button, the thump and hum of the coil that
  clears the glass, and a few seconds later the tick of its relay. Going off,
  the button, and the crackle of the glass losing its charge. Either is cut
  short if the button is pressed again, or the room is left.
- **The visitors' book**: a leaf of it going over, the pencil on its paper, and
  the eraser. The pencil and the eraser are heard while they are moving, louder
  the faster they go, and not while they rest on the page.
- **The ball** on the floor and **the telescope's shutter** are made up as
  they are wanted, and are no recordings. With an eye to the telescope the room
  is heard half as loud, and duller.

A browser lets a page make no sound until its visitor has pressed a key or a
button on it, and scrolling and pinching are neither. Someone who comes into the
room that way hears nothing until they press something: a click on a speaker, a
drag to look around, any key. The rain starts at that press, and the music with
it if the speakers were left on. Until then the browser is asked for nothing,
so it has nothing to complain of in the console. A tab that is hidden is silent.

The rest are recordings, kept as files:

```
public/audio/music.mp3         the music
public/audio/rain.mp3          the rain
public/audio/switch.mp3        the click of the speakers' switch
public/audio/tape.mp3          the tape in the radio-cassette player
public/audio/monitor-on.mp3    the monitor's picture tube, switched on
public/audio/monitor-off.mp3   and off
public/audio/page.mp3          a leaf of the visitors' book going over
public/audio/pencil.mp3        its pencil
public/audio/eraser.mp3        and its eraser
```

Each may be an `.mp3`, `.m4a`, `.ogg`, `.opus`, `.wav`, `.flac` or `.webm`. The
build looks for them by name (`ROOM_AUDIO` in `src/build.tsx`) and tells the
room where they are. Without the music the build says so, and the speakers
play a short tune of their own; without the rain there is none; without the
click the switch is silent; without the tape the player does not play;
without the tube's the monitor's button only clicks; and without the book's it
is a quiet book. Whoever adds a recording answers for the right to publish it.

The two of the tube are cut from one recording of a cathode-ray monitor being
switched on and off, by kyles, published on Freesound
([454090](https://freesound.org/s/454090/)) under CC0. The three of the book
are cut from recordings published there under CC0 too: a page being turned, by
stumpbutt ([431871](https://freesound.org/s/431871/)); a pencil writing, by
B.Harkins ([683677](https://freesound.org/s/683677/)); and an eraser, by Vrymaa
([753279](https://freesound.org/s/753279/)).

They are fetched when they are first played. The rain, the click and the
tube's are sent for when the room first comes within hearing of someone who
has pressed something; the music, by someone who has the speakers on; the
tape, which is the longest, when it is played; and the book's, when the book is
opened. They are served to be kept for a
month (`vercel.json`), and asked for under an address that changes when the
file does, so a file can be replaced under its old name.

How loud each is played is at the top of `sound.ts`, as a share of the
recording's own loudness: `MUSIC`, `RAIN`, `CLICK`, `TAPE`, `TUBE`, and `LEAF`
and `SCRATCH` for the book. `DEEP` is
how much slower than recorded the click is played, which is what makes it
deeper, and `LULL` how long the music waits after it.

**Going round.** The rain and the music play round and round with no gap,
which a player of the ordinary kind cannot do with an mp3: so each is unpacked
whole when the room is first heard, played from there, and let go of when the
room is left. How each goes round is its own affair:

- *The rain* has no beginning. Its silences are left out, and its last two
  seconds are laid over its first, the one going as the other comes (`round`).
  Any recording of rain will do.
- *The music* is begun at its first sound, and goes round as it is told to in
  `ROOM_MUSIC` in `src/build.tsx` (`whole`). Its first `lead` seconds are its way
  in, played once. From the end of them it is `round` seconds to where it goes
  back to the end of them. A piece that is simply one round, from its first
  sound to its last, needs neither.
- *The click* is played from the click itself, not from whatever silence the
  recording begins with (`struck`).

The music here was cut from a recording a quarter of an hour long, which plays
the same 53.83 seconds over and over after a few seconds of its own. What is
kept is its way in, one round, and a little of the next: 60 seconds, and 0.9 MB
where the whole was 15.8 MB. To do the same with another:

1. Find how long its round is: the lag at which the recording is most like
   itself. It has to be exact, to the sample. Then find where the first round
   stops differing from the ones after it, which is where the way in ends.
2. Cut from just before the first sound to about half a second past the end of
   the first round after the way in. The half second is to spare: what it holds
   is what the round goes back to, so nothing depends on where exactly the
   browser takes the recording to begin.
3. Put the two numbers in `ROOM_MUSIC`.

### The pictures

Two posters hang on the back wall, the blanket on the bed has a print, and
there is a photograph on the bookshelf. With the photograph on the desk, which
is the one on the home page, they are the room's pictures (`src/room/pictures.ts`),
and they are ordinary image files:

```
public/img/poster-finals.jpg         left of the desk
public/img/poster-interstellar.jpg   right of it
public/img/blanket-hot-wheels.webp   the blanket: a picture of the whole of one, laid flat
public/img/photo-bridge.webp         in the frame on the bookshelf
```

To change one, add the new picture under a new name and change its path in
`src/room/pictures.ts`. The new name matters: everything under `/img/` is
served to be cached for a year (`vercel.json`), so a file replaced under its
old name would not reach anyone who had seen the old one. If a new picture has a
different shape, change the size given for it, which is in metres: for a poster
in `decor()` in `src/room/scene/furniture.ts`, and for the photograph in
`rangefinder()` in the same file. The blanket's picture is laid once over the
whole blanket, by `bed()`. All of them are fetched with the room and by
nothing else.

## How it works

### Where the code is

`src/room/stage.ts` is what the gate loads. It listens for whatever moves the
camera, and makes the stage the first time one of them asks for it. The rest of
what it does is in `src/room/stage/`, a file to each part of the work:

| File | What is in it |
| --- | --- |
| `stage.ts` | The `Stage` itself: the page on the glass, the camera, and everything the camera can be sent to |
| `summon.ts` | The one stage a page has, made on first use, and whether a zoom-out may be taken over |
| `wheel.ts`, `touch.ts`, `keys.ts`, `button.ts` | What moves the camera, by what it is moved with: each listens for its own |
| `gesture.ts` | What the wheel and fingers on a screen have in common |
| `pace.ts` | Building the room without the page being kept waiting |
| `page.ts` | The page as a page: moving what is on it, and how far it is scrolled |
| `platform.ts` | The machine and the browser, and how much of a room they are asked for |
| `send.ts` | Sending for the room's code and pictures ahead of time |

Beside it are the modules the stage is made with, each loaded with it
(`camera.ts`, `flight.ts`, `layout.ts`, `surface.ts`, `zoom.ts` and the like),
and a folder for each thing that is fetched only when it is wanted: `scene/`
(the room), `os/` (the computer's software), `sky/` (the telescope),
`handheld/` (its game) and `book/` (the visitors' book).

### The page

**At rest the page is ordinary DOM.** The served HTML has no `<canvas>`, and
nothing is added to the document until a zoom-out starts. What it has for the
room's sake is the button at its foot (`Layout.tsx`), served with `hidden` on
it: the room takes that off when it is built (`offer` in `stage/page.ts`), and off
each page it swaps in after that. Where the room is not sent for, or cannot be
built, the button stays as it came. On mobile, CSS uses that same `hidden`
attribute to show the scrolling cue instead of the button.

**Handover.** When one starts, the page's elements move into a full-viewport
`<canvas content="drawable">` with `moveBefore`, which keeps their state. A
scrolling wrapper stands in for the viewport and takes over the scroll position;
an inner wrapper stands in for `<body>` and takes its classes and margin. The
canvas then draws the page through WebGL at exactly 1:1.

The elements leave the normal page immediately, but what the canvas draws
reaches the screen a frame or two later. A view transition covers that gap: the
last frame of the real page stays on top until the canvas is showing the same
picture. Leaving is the reverse, without the wait.

**Staying interactive.** Each frame, `updateElementGeometry` tells the browser
where the desktop is drawn. The browser's own hit-testing does the rest, at an
angle as well as square on.

**The desktop** (`desktop.ts`, `desktop.css`, `icons.ts`) is real HTML around
the page. The page keeps the visitor's viewport size, so it never reflows; the
browser window takes that shape. `layout.ts` places every edge on a whole device
pixel, which is what lets the page rasterise identically inside the canvas.
What makes the desktop work is a separate file (`os/shell.ts`), fetched with
the room and run the first time anyone zooms out.

**Sharpness.** `raster.ts` draws only the visible part of the desktop, at the
resolution it is displayed at. At rest the texture lines up with device pixels,
so text is as sharp as the browser would draw it at that zoom.

**The picture tube** (`renderer.ts`) is one shader, drawn over the room. On the
page it copies texels one to one. Further out it fades in bowed edges, scanlines, a vignette and
glare, and works out which pixels see the glass through the bezel's opening.
The bowing leaves the middle of the picture alone so links stay under the
cursor.

**Where the browser cannot draw a page into a canvas** all of that is done
another way (`Tilted` in `surface.ts`). The page's elements are moved as
before, but into a stack of three boxes laid over a canvas that holds only the
room: the opening in the monitor's bezel, which is what hides the edge of the
picture when the monitor is seen from one side; the glass behind it; and the
desktop on the glass. Each is put where the camera sees it by a CSS
`matrix3d`, every frame, and the browser's own hit-testing does the rest, as
it does for anything it has transformed. What makes glass of the picture is
laid over it as far as CSS can lay it: the dark at its corners, the shine, and
the lines it is drawn in. It cannot be bowed. Nothing has to cover the
handover, since the elements never leave the screen.

Firefox needs one thing more. Where it puts its windows together without a
graphics card it hands a canvas to the screen by a way of its own, and
whatever is laid over a canvas then goes missing for as long as it is being
moved, which the page is whenever the camera is. A corner on the canvas too
slight to be seen has it drawn the ordinary way (`desktop.css`).

### The room

The room is three.js (`src/room/scene/`), drawn into the same canvas and WebGL
context as the picture, underneath it. Nothing in it is a downloaded model or
texture.

**Shapes** (`parts.ts`) are boxes, cylinders, lathes, tubes and cushions. They
are measured in metres, and so are their texture coordinates: a metre of any
surface shows a metre of its material, whatever the size of the thing.

**Surfaces** (`bake.ts`, `materials.ts`) are worked out on the graphics card
when the room is built. Each is a short program, a recipe, that says for any
point of a square what colour the surface is there, how high it stands and how
rough it is. There are nine: parquet, furniture wood, roller-painted plaster,
moulded plastic, woven cloth, laminate, gloss paint, pebbled rubber and
paper. Each is drawn once, four samples to the pixel, into the three pictures a
material is made of: its colour, the lie of its surface, and its finish. A recipe states how many metres it covers and how many millimetres of
relief it has, so the lie of the surface is true to scale. Every recipe repeats
without a seam.

**Pictures** (`textures.ts`) are whatever is printed, lettered or lit: the sky
outside, the key legends, the computer's front panel, labels and notes. They are
drawn on 2D canvases. The posters, the blanket's print and the two photographs
are the only ones fetched.

**Light.** There are six lamps: the moon through the window, the sky's glow
with it, the desk lamp, what the lamp spills on the wall behind it, the monitor
and the lava lamp. The moon, the sky, the desk lamp and the monitor cast
shadows. The monitor's light takes the colour of the page's background.

Light that has bounced is gathered rather than computed (`surroundings.ts`). The
room is photographed from a point in front of the desk, in six directions, and
the photographs are filtered into one picture that says how much light arrives
from any direction. Every material is lit by it and reflects it. It is gathered
again whenever the screen's light changes, as when the computer is shut down.

**A frame** (`pipeline.ts`) is made in this order:

1. The floor's reflection: the room, drawn from as far under the floor as the
   camera is above it. The varnish shows it, sharper where the boards are
   smoother.
2. The room itself, with four samples to the pixel and brightness left
   unbounded.
3. Shade where surfaces meet, from the depth of the picture.
4. Light in the air. Each pixel's line of sight is walked through the room, and
   the moon, the sky and the desk lamp are asked at every step whether they can
   see that point. Their shadow maps cut the light into shafts, and the sky's
   blue hangs in the air between the window and the desk.
5. The lens: focused on the monitor, so that what is much nearer or further is
   a little soft.
6. The glow round whatever is bright.
7. The film: tone, a grade, grain, and some sharpening where the picture is
   being enlarged.

Then the picture pass draws the glass over it.

**The window** (`window.ts`) is one shader. It works out where the rain is on
the glass and shows the sky bent through each drop. The same rain is drawn a
second time, small, as a pattern the moonlight carries into the room.

### Keeping it out of the way

The room is five files, fetched only where it can run, and two of them only by
whoever goes to what they are for:

| File | Size, gzipped | Fetched |
|---|---|---|
| `stage` | about 25 KB | with the page, in a moment it has to spare |
| `shell` (the computer's software) | about 21 KB | with `stage` |
| `scene` (the room) | about 190 KB | with `stage` |
| `sky` (what the telescope shows) | about 35 KB | at the telescope, with about 600 KB of sky |
| `handheld` (the game) | about 190 KB | at the handheld |

Its pictures are about 280 KB together. What is heard on coming into the room,
which is the rain and three short recordings, is about 650 KB, and is not
fetched until the room is first within hearing. The music is another megabyte,
for whoever switches the speakers on, and the tape is fetched when it is
played. `bun test` holds each of these to a size (`tests/room.test.ts`).

**Sooner, not slower.** The room has to be there by the time anyone asks for
it, and with scrolling as a way in that can be within a second of the page
opening. So:

- The gate fetches `stage` as soon as the page has a moment to spare. `stage`
  sends for the rest of what everybody is sent at once: `shell` and `scene`,
  which the gate names for it (`data-ahead`) and which are fetched and compiled
  but not run (`modulepreload`), and the pictures. Fetching disturbs nobody,
  and none of it waits for anything else.
- All of it is served to be kept (`vercel.json`): the room's files and its
  pictures for a year, under names that change when they do, and what is heard
  for a month. On a second visit none of it is fetched again.
- The room is then built at once, a piece at a time (`unhurried` in
  `stage/pace.ts`). A piece waits for two things and no longer. For the visitor: not
  to have scrolled, pressed or typed for a moment, since those are what a hitch
  would be felt in. And for the graphics card: to have finished the piece
  before, since it draws the page too, and would keep the page waiting if it
  were handed the whole room at once.
- The browser keeps the shaders it has compiled, so a second visit skips the
  slowest part of the first.
- A browser that has made no sound since it was opened takes a moment to get
  ready to make one, and holds the page still for four frames or so the first
  time it is asked for the means. The room asks as the camera first draws back,
  which is the worst time there is. So the browser is told to get ready as soon
  as the room starts to be built (`rouse` in `scene/sound.ts`), and has done
  it by the time anything is to be heard.

On a fast laptop that is about four tenths of a second from the page opening to
the room being ready, where the code and pictures are at hand. It was between
a second and a half and two seconds when each piece waited its turn in the
browser's queue of idle work. A first visit ever adds the time it takes to
compile the shaders.

**Asked for before it is there.** Someone who zooms or scrolls out before the
room is ready has asked for it. From then on it is built without waiting on
them, and it answers them when it arrives: a pinch or a scroll is taken up from
wherever it has got to, and a key is answered if the room is there within a
second and a half. Until it arrives nothing is shown in its place.

**How much of it.** A machine with four cores and 4 GB of memory, or one whose
browser will not say what it has, is asked for the whole room. One with fewer
of either is asked for the same room drawn less finely (`means` in `stage/platform.ts`):
two samples to the pixel for four, shadows at half the size, and to begin with
three steps down from the finest (see below): about two thirds the resolution,
and neither the light in the air nor the lens. If it keeps up with ease it is
given the steps back. A graphics card that will give no more than two samples
to a picture that keeps bright values is asked for two, and one that will give
none is asked for none (`sampling` in `pipeline.ts`).

**Not at all.** With a single core or under 2 GB, the room is not sent for.
Nor is it built without a graphics card that can draw brighter than white, as
any of the last decade can, by either of the two means a card may offer.
Without a card the browser draws in software, which would take seconds over
each frame of a room (`drawnInSoftware` in `guard.ts`). On such a machine the
page is a page. So it is if any shader of the room fails to compile: the room
is given up whole rather than shown with a hole in it, says why with
`console.warn`, and hands back the memory it had taken.

Two things about graphics cards shape the pieces the room is built in:

- A shader is compiled for the kind of picture it will draw into. Compiling for
  the wrong kind means compiling twice, the second time with the page waiting.
  So everything is compiled, off the main thread, with a picture of the right
  kind in place, and every picture the room is drawn into is of one kind
  (`canvasFor` in `pipeline.ts`).
- A graphics card finishes preparing a shader only when something is first drawn
  with it, and holds the page while it does. So the room is first drawn small, a
  material at a time (`createRoom` in `scene.ts`), and is not said to be ready
  until the card has finished all of it: the first frame of a zoom-out then has
  nothing left to wait for.

While the room is in view it goes on being drawn, because the rain falls and
the screen flickers: every frame while the camera or anything else is moving,
and every other frame at rest, when nothing in it moves fast enough for the
difference to be seen and the machine has half the work. Nearer than that the
canvas is drawn only when something changes, except that with the whole
monitor in view and the music playing, the speakers either side of it are
moving. Over the handheld, with the game waiting for its player, nothing is
drawn at all.

A machine that cannot keep up gets a softer room rather than a slower one
(`keeping.ts`). It gives things up a step at a time (`STEPS` in `scene.ts`):
first resolution, then the light in the air and the lens, then resolution
again, then the floor's reflection, and then resolution a third time, down to
half. It is judged forty frames at a time, and gives up a step when three in
ten of them were late, or two steps at once if it is failing badly. One that then keeps up with ease for a good while is
given a step back, on trial: what made it slow may have been something else it
was doing. If it cannot hold the step it loses it again, and is not offered it
for five minutes, and for four times as long each time that happens. A screen
that shows thirty frames a second, as a phone saving its battery does, is
judged by its own pace and is not taken to be slow. Each step is marked
(`performance.mark("room:detail")`), for whoever wants to watch. The room is
never drawn at more than 2.6 million pixels; the page on the monitor is always
at full resolution.

Memory: the surfaces, pictures and shadows take about 150 MB on the graphics
card, and are kept for as long as the page is open. The pictures a frame is
drawn into take up to about 250 MB more on a large high-density window, and are
given back on returning to the page.

## Limits

**From the API.** For privacy, HTML-in-Canvas draws visited links as unvisited
and without sub-pixel text smoothing. Visited links therefore turn blue while
zoomed out, and on Windows text softens slightly as the page starts to move.

**Of the other way.** Where the page is tilted into place with CSS, the glass
is flat, and the page on it is as sharp as the browser makes a thing it has
transformed, which is a little less than it makes one it has not.

**Of the room.**

- The picture is drawn over the room, and only the monitor's own bezel can hide
  it. Nothing else may stand between any camera position and the glass.
- The gathered light knows nothing of what is in the way, nor of how far a
  surface is from the place it was gathered at, in front of the desk. Things
  that stand in deep shadow, such as the underside of the desk, are told to take
  less of it (`envMapIntensity`), and so are the white walls, which would
  otherwise be as light at the far end of the room as behind the lamp. Lamps
  that cast no shadow must not point at anything that ought to be in one.
- The floor reflects the screen as a plain lit rectangle, not the page on it.
- The game on the handheld wants 80 columns at the least. A phone gives it
  them, in letters smaller than is comfortable.

**Of the visitors' book.**

- What is written in it is shown as soon as it is written, to everybody, and
  nobody has looked at it first. Its owner can rub out what should not be
  there, and has to come and look to know that it is.
- How often an address may write is counted by each server that answers, and
  there may be several. It slows a nuisance down and does not stop one.
- An address is not a person. Several people behind one share what one may
  write on a page, and one person with several has that many shares.
- The addresses are kept for as long as the writing is. Whoever keeps them
  answers for keeping them.
- Whoever empties their browser's storage loses their mark, and with it the
  means of rubbing out what they wrote.

**Of scrolling.**

- Only a wheel or a trackpad scrolls into the room. The keyboard and the
  scrollbar scroll the page and nothing else.
- A page that fits in the window gives no sign that scrolling it does anything,
  but for the button at its foot.
- The browser does not say when fingers leave a trackpad, so a thrown scroll is
  told from a led one by how its speed falls away. Fingers that slow down
  smoothly without lifting are taken for a throw until they are seen to be
  holding their speed, a few frames later.

## Checking it

`bun test` covers the layout, the zoom spring and how it takes each kind of
scroll, the raster plan, the build and its size budgets, the computer's disk,
command prompt and game, the room's shapes and recipes, how the camera gets to
each thing it goes to look at, the sky, the note and its count, how the room
decides what a machine is up to, and the handheld: the game itself is played
there, as it is given a terminal and its saves. It covers the visitors' book
too: how a leaf bends, where the camera stands over it, how its writing is
kept, and its keeper, which is asked everything a visitor or its owner could
ask of it, and a good deal that neither should. And the whiteboard's chart:
how the log it is drawn from is read, and that whatever is in the log, nothing
on the chart is written over anything else.

`bun run room:check` builds the site and drives a copy of it in an installed
Chromium-based browser, headless, with a throwaway profile. It uses real input events and
compares real frames: that no frame of entering or leaving differs from the
page, whether it is a zoom or a scroll that asks; that links, clicks and
scrolling work on the screen, on the monitor and at an angle; that the
computer's programs, windows and menus work; that browsing stays in the computer
and leaves the real page behind it; that the room is lit and its pictures
arrive; that the room is heard, the speakers switch off and on, and which way
they were left is remembered; that a browser nobody has pressed anything in is
asked for no sound until somebody does; that scrolling draws back from a page
that fits in the window and from the end of one that does not, stop by stop and
back, without scrolling the page or waiting out a scroll that was thrown; that
the room is sent for at once but built only while the visitor is not scrolling,
or once they have asked for it, and then answers them; that without the room
the page is left entirely alone; that every page comes back pixel-identical
with its scroll position; that the opt-outs hold; and that the button at the
page's foot is served hidden, is shown once there is a room and not otherwise,
and draws back a stop each time it is pressed.

It goes to each thing in the room that can be gone to. The monitor's button
puts its display out and brings it back, and off, keeps the camera from the
glass. The note asks for its numbers once, has a new browser counted once, and
is written with what it is told. A poster is walked up to and stepped back
from, and so is the whiteboard, which has its chart on it. The tape plays and
stops, apart from the speakers. The telescope's sky
is sent for when it is gone to, and is there. And the handheld is picked up
and its game played: with the keys, with its own buttons, from its screen at
a pixel to a pixel; put down and found as it was left; and quit, which
switches it off. The visitors' book is opened, written in, and what was
written is found where it is kept, with the address it came from, and given
out without it; a leaf is turned by its corner and turned back with a key; the
eraser rubs the line out and Cmd/Ctrl + Z brings it back; the other button of
the mouse puts the pencil down; and the last page, which does not turn, is
written on and kept as the rest are.

Then it does a little of that as a phone would: with fingers, in a window the
shape of one, and in a browser that has had its HTML-in-Canvas taken away, so
that the page is shown the other way. Two fingers draw back into the room and
spread come back from it, one turns the view, a tap walks up to the monitor,
the handheld is picked up and played under a finger, and the visitors' book is
opened, gone nearer and written in with one, and the inside of its cover gone
nearer to be read.

Add `--shots=<dir>` to keep screenshots. Set `BROWSER_BIN` to choose the
browser.

Nothing here drives Safari or Firefox. They were tried by hand while the room
was made, through the builds of their engines that Playwright publishes, and
what was found there is written into the code where it mattered: a film of
the window is the thing to look at, since a picture asked of the page in
WebKit is painted without its compositor and leaves the perspective out of
anything tilted in three dimensions. The visitors' book was gone through in
both in the same way, at a desk: opened, written in, rubbed out, its pencil
put down and taken up, and its leaves turned by their corners and with the
keys. And in WebKit in a window the shape of a phone, as far as that goes
without fingers: opened, gone nearer, and written in.

## Whose work it borrows

Nothing in the room is a downloaded model or texture, and the code is the
site's own but for [three.js](https://threejs.org) (MIT), which draws it. What
is not the site's own:

| What | Whose, and on what terms |
|---|---|
| The game on the handheld | [Slay the CLI](https://github.com/anthonykrivonos/slay-the-cli), the site's author's own: an unofficial fan reimplementation of Slay the Spire, unaffiliated with Mega Crit Games LLC (see [The handheld](#the-handheld)) |
| The monitor's sounds | A recording by kyles, [Freesound 454090](https://freesound.org/s/454090/), CC0 |
| The visitors' book's sounds | Recordings by stumpbutt, B.Harkins and Vrymaa, Freesound [431871](https://freesound.org/s/431871/), [683677](https://freesound.org/s/683677/) and [753279](https://freesound.org/s/753279/), all CC0 |
| Where the visitors' book is kept | [@vercel/blob](https://github.com/vercel/storage), Apache-2.0, in the site's function and nowhere in the room |
| The note's handwriting | Caveat, by the Caveat Project Authors, SIL Open Font License 1.1 (`public/fonts/OFL.txt`) |
| The stars, and the figures of the constellations | The HYG Database 4.4 and Stellarium's modern sky culture, both CC BY-SA 4.0, as are the files made from them |
| The planets and the Moon | The theories VSOP87 and ELP 2000-82B, of the IMCCE at the Observatoire de Paris |
| The Milky Way, and the face of the Moon | NASA's Scientific Visualization Studio, with Gaia DR2 (ESA/Gaia/DPAC) and the Lunar Reconnaissance Orbiter Camera |
| Where each time zone's chief town is | The IANA Time Zone Database, public domain |

The sky's sources are set out in full in
[`public/sky/CREDITS.md`](../public/sky/CREDITS.md), which is served with them.

The music, the rain, the click, the tape, the two posters, the blanket's print
and the photographs are whatever the site's owner has put in `public/audio/`
and `public/img/`. The room plays and hangs what it finds there, and whoever
puts a file there answers for the right to publish it.
