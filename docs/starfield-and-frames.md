# Starfield, real calendar and reference frames

Goal: diagrams of the Sun–Earth–Moon system sit on a real night sky, and the camera can
ride along with a rotating system (Sun–Earth, or Earth–Moon around their barycentre) so the
bodies stay still while the stars wheel around the centre of rotation.

Out of scope: the Earth's axial tilt. Everything rotates about the axis perpendicular to
the plane of the orbits (the ecliptic), which keeps the future Earth spin a plain rotation.

## 1. Starfield data

- Source: Yale Bright Star Catalogue, 5th ed. (Hoffleit & Warren 1991), public domain,
  ~9,100 stars to about magnitude 6.5. Raw files are cached in `scripts/.cache/` (git-ignored).
- `scripts/build-starfield.mjs` (`npm run starfield -- --limit 6.5`):
  - keeps stars with V magnitude ≤ `--limit` (magnitudes run backwards: smaller is brighter);
  - converts J2000 RA/Dec to J2000 ecliptic longitude/latitude;
  - sorts brightest first;
  - writes `src/data/starfield.json`: flat integer array of
    [longitude (0.01°), latitude (0.01°), V (0.01 mag), B−V (0.01 mag, null if unknown)].
  - checks Sirius and Canopus against known values before writing.
- Only pure data is stored. How a star looks (size, opacity, colour) is decided at render
  time, so it can be tuned without rebuilding.

## 2. Starfield renderer (engine)

- `<Starfield stars angle pivot field maxStars />`, a canvas drawn behind a diagram.
- Projection: azimuthal equidistant, centred on the **south** ecliptic pole (the diagrams
  look down on the orbits from the north, so the sky behind them is the southern one).
  Screen angle = ecliptic longitude + `angle`, anticlockwise, so the sky is not mirrored.
  Radius = angle from the pole; `field` sets how many degrees reach the shorter half-side.
- `maxStars` draws the N brightest of the whole sky (the file is sorted), so stars never
  pop in or out as the sky turns.
- Size and opacity from magnitude (flux 10^(−0.4 m)); colour from B−V via an approximate
  blackbody temperature.
- The sky's pole is pinned to `pivot`: the frame's origin on screen. Stars ignore zoom
  (no parallax): only the frame's rotation and the pivot's screen position move them.
- `Diagram` gets a `backdrop` slot, rendered under Mafs, with a function from diagram
  coordinates to pixels so the pivot can be given in diagram units.

## 3. Real calendar

- Simulation time is days since a real epoch date chosen per diagram.
- Engine `ephemeris.ts`: low-precision formulas (Astronomical Almanac) for the Sun's and
  Moon's geocentric ecliptic longitude and distance (~0.01° Sun, ~0.3° Moon), converted to
  the J2000 ecliptic so bodies line up with the catalogue's stars.
- Orbits keep their real eccentricity in longitude and distance; latitudes (Moon's 5°
  inclination) are dropped: everything is projected onto the ecliptic plane.

## 4. Barycentres and reference frames (engine `scene.ts`)

- Bodies get an optional `mass`. A body's `at(t)` is the offset from its parent to the
  barycentre of the body and its satellites (for the Earth: the Earth–Moon barycentre).
  `placeScene` positions each body so its subsystem's barycentre lands there, after
  squashing distances, so the barycentre stays in the right proportion between squashed
  bodies. Without masses, behaviour is unchanged.
- `Placed` gains `system` (that barycentre) and `orbitCentre` (what it orbits).
- A shot can set `frame: { origin?, rotateWith?, direction? }`:
  - `origin`: body id (meaning its system's barycentre) or a point; default: the focus.
  - `rotateWith`: body id; the frame turns with that body's orbit, so it stays put at
    `direction` (degrees, default 0 = to the right of the origin).
- `cam.place(scene, t)` squashes, places and applies the blended frame, returning bodies plus
  the frame's `origin` and `angle`; the starfield turns by that same `angle` about `origin`.
- Frames blend between shots: origin linearly, rotation along the shorter way round.
  Limitation: if you park the scroll mid-transition while time runs, the shorter way can
  switch sides once per cycle and the view flips.

## 5. Later: Earth spin

- Bodies get `spin` (sidereal period, angle at the epoch). Drawn angle = spin − frame angle.
  In the Earth–Moon frame that gives one turn per lunar day (24 h 50 min), the tidal cycle.
