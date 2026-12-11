# Project entry sources

Researched December 3, 2026. These notes support the local homepage entries and
are not copied into the generated site.

## Dates and ordering

The user's Post-AGI and Pre-AGI classifications are preserved, including VAD in
Pre-AGI. Each group is newest first at the precision supported by the sources.
These dates are not all launch dates:

- SayHi has a verified Product Hunt launch date.
- Recent projects use their first recorded commit date. A first commit establishes
  that work existed on that day, not the exact inception or public launch.
- Project dates display month and year. Older projects use the month of the
  earliest verified repository record when a launch month is not established.
  AlgoRaven remains year-only until its month is confirmed.
- AlgoRaven and Samaritan both have 2020 dates in the supplied résumé. Their
  exact relative order within that year is unverified; the user's listed order
  is retained for this tie.
- Commit days below use their recorded author timezone, not filesystem copy dates.
- A secondary scraped profile's role-tenure dates were not used as launch dates.

## Pre-AGI

### VAD: 2026-06-05

Description: Detects when someone is speaking and when they have finished their turn.

- Link: https://github.com/toma/vad (public URL returned HTTP 200).
- `/Users/anthony/dev/vad/README.md`, opening description and detector list,
  explains voice activity and end-of-turn detection. Its Credits section says
  the original implementation was handwritten before later AI-assisted refinement.
- Local root commit `e9439eb63b578003ce8080cc902ad303c83936e5` is dated
  2026-06-05 10:58:09 -07:00, "Init VAD".
- `/Volumes/Anthony/GitHub/vad/README.md` and the archived dev repository
  corroborate the product and June 2026 history.
- The GitHub integration could not read Toma organization content because its
  sign-in lacks organization SSO access. Local records supplied the content.
- A search-indexed LinkedIn date differed from repository history and was not
  independently verified, so it was not used.

### SayHi: 2023-01-06

Description: A Chrome extension that uses ChatGPT to write personalized LinkedIn messages.

- Link: https://sayhi.pro (live site verified).
- [Product Hunt, January 6, 2023](https://www.producthunt.com/leaderboard/daily/2023/1/6)
  lists SayHi with "Write better LinkedIn messages in seconds with AI".
  This is the displayed launch date, not the first development date.
- `/Volumes/Anthony/[Private] Mac/dev/sayhi/ext/manifest.json:2-3` names
  "SayHi: ChatGPT for LinkedIn" and describes personalized intro messages.
- Archived initial commit `3e48b83ddb0ebdfae667075683e1d72cef1f9237` is dated
  December 28, 2022. The January 6 commit `34cadb7` adds the Product Hunt link.
- No acquisition date or buyer claim was added to the homepage.

### AlgoRaven: 2020

Description: A tool for building and testing crypto trading strategies without writing code.

- Link: https://www.algoraven.com/ (HTTP 200, explicitly marked as shut down).
- The original page preserves the visual strategy/recipe walkthrough. Live
  trading was labeled "Coming Soon"; the entry does not claim it launched.
- The supplied December 2023 résumé, transcribed in `content/cv.md`, dates
  AlgoRaven to 2020-2022 and describes no-code strategies and backtesting.
  That first year is used without inventing a month or day.
- `/Volumes/Anthony/[Private] Anthony/Google Takeout/Drive/Personal/AlgoRaven-Code.zip`
  contains `AlgoRaven-Code/web/src/pages/recipe/index.tsx` dated March 28, 2021.
  This corroborates development by 2021, not an exact inception date.
- A secondary profile gives a later role start; it does not supersede the user's résumé.

### Samaritan: 2020-03

Description: An app that connected people in COVID-19 quarantine with volunteers who could help.

- `content/cv.md`, from the supplied résumé, explicitly dates Samaritan to 2020
  and describes helping strangers during COVID-19.
- GitHub repository `anthonykrivonos/samaritan` is private; it was created
  March 17, 2020 UTC. It is not used as a public homepage link.
- `src/pages/OnboardingPage/PositionScreen.tsx` in that repository offers
  "Help those in quarantine" and "Receive help from Samaritans".
- The display uses the repository creation month, March 2020, not a claimed launch.
- No working public project page was verified. The title is intentionally unlinked.

### Crave Street: 2019-03

Description: A guide to New York City's food carts and trucks.

- `/Volumes/Anthony/[Private] Mac/dev/crave/crave-web/src/pages/Info/data/copy.tsx:7-8`
  describes NYC food cart/truck information and the mission of making street-food
  discovery fast and simple.
- Archived `crave/crave-bot` begins with commit
  `732bf594f60dd3e6c6bba6377ded8e8062ae02a5`, March 31, 2019.
  The main website's initial commit `ab060c81` is April 3, 2019.
- The display uses March 2019, the earliest verified development month.
  A launch date is not established.
- The historical `crave.st` domain did not resolve, and `anthonykrivonos/crave-web`
  is private. The title is intentionally unlinked; similarly named businesses
  found by web search are unrelated.

### Twine: 2017-02

Description: A social app for meeting people through mutual friends.

- Public link: https://github.com/anthonykrivonos/Twine.
- [Public first commit](https://github.com/anthonykrivonos/Twine/commit/e3dd84241f805a5d88c33ffd29d9f6b727f4577e)
  is dated February 13, 2017; archived local history begins March 9, 2017.
- `/Volumes/Anthony/[Private] Mac/dev/twine-app/src/pages/onboarding/onboarding.ts:36-43`
  describes introducing two friends, adding a caption, accepting invitations,
  and messaging new connections. `config.xml:3-5` says "Friends Through Friends".
- [College club page](https://tech-at-lc.firebaseapp.com/about.html) corroborates
  Anthony's association with Twine Me, LLC, without supplying a date.
- The display uses February 2017, the earliest public commit month.
  No exact launch date is established.

## Post-AGI

### SloppyMon: 2026-12-01

Description: A silly 3D monster-catching game you can play in your browser.

- Public link: https://sloppymon.com (HTTP 200).
- [README](https://github.com/anthonykrivonos/sloppymon/blob/main/README.md)
  describes the 3D parody, catching creatures, and browser play.
- `/Users/anthony/dev/pokemon` root commit
  `c29025c05b2155c8614af07a1979ccb73a2454e8` is dated December 1, 2026.
  The GitHub repository was created December 2, so repo creation is not used
  as the start of local work.

### Arnold Chopper: 2026-11-11

Description: A GarageBand and Logic plug-in that chops songs into samples you can play on a keyboard.

- Public link: https://github.com/anthonykrivonos/arnold-chopper.
- [README](https://github.com/anthonykrivonos/arnold-chopper/blob/main/README.md#L3-L7)
  describes automatic chopping, keyboard playback, and synchronization to a song's tempo.
- [Initial commit](https://github.com/anthonykrivonos/arnold-chopper/commit/04b75fdd5d1f42c9f429fb9fb79e06588fddcce8)
  is dated November 11, 2026. A separate launch date was not verified.

### BotRepel: 2026-10-30

Description: Checks for a real person on web forms to limit automated signups.

- Public link: https://botrepel.com/ (HTTP 200; canonical and description checked).
- Live page and `/Users/anthony/dev/botrepel/README.md:3-4` describe human
  verification for web forms.
- First commit `9374ed2847062d62d711bd2548e733467aec51e7` is October 30, 2026
  at 18:37:47 -07:00 (October 31 UTC). The archived dev copy has the same root.
- This is the earliest verified code date, not a confirmed launch. Policy
  document dates were not treated as launch evidence.

### Abliterato: 2026-10

Description: Harness for serving local abliterated models and using them as long-running agents.

- Public link: https://www.abliterato.com (HTTP 200 on December 10, 2026; it
  redirects to https://abliterato.com/).
- Added December 10, 2026. The date, "10/26", and the description are the
  user's own. No repository or launch record was checked, so the date is kept
  at month precision.
- It is listed after BotRepel (October 30): a date known only to its month is
  ordered as the start of that month.

### Lap Tennis: 2026-09-02

Description: Play table tennis on your laptop by swinging your phone like a racket.

- `/Users/anthony/dev/tennis/README.md` describes phone-controlled table tennis.
  The current GitHub README adds optional solo play and preserves motion controls.
- First commit `c7d7f6e975f21d9381f89a8a61b3719d47f919d4` is September 2, 2026.
- Repository `anthonykrivonos/lap-tennis` is private and is not a public title link.
- Public link: https://lap.tennis/ (HTTPS 200 and its `og:url` verified).
- `src/physics/predict.ts` has an August 30, 2026 modification timestamp,
  suggesting earlier development. The displayed September 2 date is explicitly
  the first commit, not a claim that development began or the game launched then.

### Slay the CLI: 2026-08-21

Description: Play Slay the Spire in your terminal. Reddit post.

- Public link: https://github.com/anthonykrivonos/slay-the-cli.
- README describes the unofficial command-line recreation.
- `/Users/anthony/dev/slay` root commit
  `2040d853c8964f77f695ddac35d065f6fcdcae6e` is August 21, 2026.
- [Reddit post](https://www.reddit.com/r/slaythespire/comments/1vwjddr/i_ported_slay_the_spire_to_the_cli/)
  was opened directly and verified: "I ported Slay the Spire to the CLI",
  posted by `abkrivo` on August 23, 2026 at 21:20:30 UTC. The author's comment
  links to the matching GitHub repository. It is linked in the description.
- The displayed date is the first code record, not the Reddit post date.

### Sellie: 2026-07-20

Description: Test marketing ideas with AI using the customer data you already have.

- Public link: https://www.sellie.co/ (live product copy verified).
- `/Users/anthony/dev/sellie/README.md` and `apps/web/public/index.md` describe
  using customer records to simulate responses to campaign ideas. The live page
  says the same. This is not a claim that Sellie surveys real people.
- Root commit `4c44e3136d82d43f32fe824b93b3ac8f284c676f` is July 20, 2026
  at 19:16:33 -07:00. The product has evolved since that initial ads-platform
  version; the entry describes the current product, not the discarded ad tools.

## Access limits

The own-profile LinkedIn page required sign-in, and a public-post attempt
reached a security checkpoint. No security check was bypassed and no LinkedIn
account/profile was changed. Unverified secondary role-tenure dates were not
presented as project starts. Filesystem-protected system folders on the external
drive were skipped; only project-related records were needed.
