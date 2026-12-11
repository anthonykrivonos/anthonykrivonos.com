# The telescope's sky

Everything in this folder is made from public data by `scripts/sky-catalog.ts`,
and is drawn by the telescope in the room (see `docs/room.md`).

- **David Nash, The Astronomy Nexus (HYG Database 4.4).** The stars: where each is, how bright, what colour, how far, and what it is called. HYG 4.4, which is every star of the Hipparcos, Yale Bright Star and Gliese catalogues. CC BY-SA 4.0. <https://codeberg.org/astronexus/hyg>
- **The Stellarium team (the modern sky culture).** The figures of the 88 constellations, as lines from star to star; the better known groups of stars within them; and the lines that lead from one group to the next. CC BY-SA 4.0. <https://github.com/Stellarium/stellarium/tree/master/skycultures/modern>
- **P. Bretagnon and G. Francou, IMCCE, Observatoire de Paris (VSOP87, Astronomy & Astrophysics 202, 309, 1988).** Where a planet is at any time: the theory VSOP87, in its version D, which gives each planet's place as the sum of some thousands of waves. Published for use, with credit. <https://ftp.imcce.fr/pub/ephem/planets/vsop87/>
- **M. Chapront-Touzé and J. Chapront, IMCCE, Observatoire de Paris (ELP 2000-82B, Astronomy & Astrophysics 124, 50, 1983).** Where the Moon is at any time: the main problem of the lunar theory ELP 2000-82B, as the sum of some hundreds of waves. Published for use, with credit. <https://ftp.imcce.fr/pub/ephem/moon/elp82b/>
- **NASA/Goddard Space Flight Center Scientific Visualization Studio (Deep Star Maps 2020). Gaia DR2: ESA/Gaia/DPAC.** The Milky Way: the light of 1.7 billion stars too faint to be drawn one by one, as a map of the whole sky. Free to use, with credit. <https://svs.gsfc.nasa.gov/4851>
- **NASA's Scientific Visualization Studio (CGI Moon Kit); Lunar Reconnaissance Orbiter Camera.** The face of the Moon, from the Lunar Reconnaissance Orbiter's camera. Free to use, with credit. <https://svs.gsfc.nasa.gov/4720>
- **The IANA Time Zone Database.** Where in the world each time zone's chief town is: which is how the sky is put over a visitor without asking where they are. Public domain. <https://www.iana.org/time-zones>

`stars.bin`, `faint.bin` and `names.json` are made from the HYG Database, and
`figures.json` from Stellarium's modern sky culture. Both are published under
the Creative Commons Attribution-ShareAlike 4.0 licence, and so are these four
files: <https://creativecommons.org/licenses/by-sa/4.0/>.
