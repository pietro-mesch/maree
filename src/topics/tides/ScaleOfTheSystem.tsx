import { useState } from "react"
import { Circle, Polyline, Text } from "mafs"
import {
  Diagram, EARTH_RADIUS_KM, Scene, Shot, StarfieldFile, Starfield, cameraAt, dateAfter, daysSinceJ2000,
  earthHeliocentric, loadStars, makeView, moonGeocentric, useSimTime,
} from "../../engine"
import starfield from "../../data/starfield.json"
import { polar } from "./model"
import { colors } from "./theme"

/**
 * Sun, Earth and Moon at true scale and in their real positions, over the real sky, shown
 * through a camera that can squash distances and ride along with a rotating system.
 * World units: Earth radii. Time: days since EPOCH.
 */

/** Day 0 of the simulation. The bodies start where they really were at this moment. */
const EPOCH = "2027-01-01T00:00:00Z"
const N0 = daysSinceJ2000(EPOCH)

const STARS = loadStars(starfield as StarfieldFile)

// Masses in Earth masses: with them, the Earth and Moon orbit their shared barycentre.
// Periods (sidereal, in days) let the orbits be traced from the ephemeris itself, ellipses and all.
const scene: Scene = {
  sun: { radius: 695_700 / EARTH_RADIUS_KM, mass: 332_946 },
  earth: {
    parent: "sun", radius: 1, mass: 1, period: 365.256,
    at: (t) => { const e = earthHeliocentric(N0 + t); return polar(e.dist / EARTH_RADIUS_KM, e.lon) },
  },
  moon: {
    parent: "earth", radius: 1737.4 / EARTH_RADIUS_KM, mass: 0.0123, period: 27.322,
    at: (t) => { const m = moonGeocentric(N0 + t); return polar(m.dist / EARTH_RADIUS_KM, m.lon) },
  },
}

/**
 * minRadius: default smallest drawn radius in screen units (1 = half the shorter side of the
 * free space beside the cards).
 * A shot can override it per body (see SHOTS).
 * orbitColor: colour of the body's orbit trace (the Sun has none, but keeps one for symmetry).
 */
const style: Record<string, { label: string; enlarged: string; color: string; orbitColor: string; minRadius: number }> = {
  sun: { label: "Sole", enlarged: "*", color: colors.sun, orbitColor: colors.sun, minRadius: 0.02 },
  earth: { label: "Terra", enlarged: "*", color: colors.earth, orbitColor: colors.earth, minRadius: 0.012 },
  moon: { label: "Luna", enlarged: "*", color: colors.moon, orbitColor: colors.moon, minRadius: 0.007 },
}

/**
 * The camera script: shot i is what you see while card i of the section is centred; the
 * camera glides to the next shot as the next card scrolls in. Edit freely, and keep one shot
 * per card. Extra shots are never reached; missing ones hold the last shot.
 *
 *   focus     body to centre on ("sun" | "earth" | "moon") or a fixed [x, y]
 *   span      zoom: distance from centre to the top edge, in (squashed) Earth radii
 *   compress  1 = true scale; lower squashes big distances in log space (0.35 ≈ schematic)
 *   sizes     optional squash exponent for body radii only (default = compress);
 *             1 keeps the real proportions between bodies while distances stay squashed
 *   opacity   optional per-body opacity of body and label, e.g. { moon: 0 } hides the Moon
 *   orbitOpacity  optional per-body opacity of its orbit, e.g. { earth: 0 }
 *   inflate   optional per-body size multipliers, e.g. { earth: 3, moon: 3 }; missing = 1.
 *             Blends between shots like the zoom. Inflated bodies get the "(ingrandita)" label.
 *   minRadius optional per-body smallest drawn radius in screen units, e.g. { moon: 0.02 };
 *             missing = the body's default in `style`. Blends between shots like inflate.
 *   frame     optional reference frame; omit to keep the stars still. Examples:
 *               { origin: "sun", rotateWith: "earth" }   Sun and Earth still, sky turns yearly
 *               { origin: "earth", rotateWith: "moon" }  Earth and Moon still around their
 *                                                       barycentre, sky turns monthly
 *             `direction` (degrees, default 0 = right) sets where the rotating body sits.
 *             The sky always turns around the frame's origin.
 */
/** About 1 mm on a laptop screen, in screen units. Only approximate: it depends on the display. */
const MM = 0.01

/** The children's drawing: everything close together and fitting on screen as it turns. */
const CARTOON: Shot = { focus: "sun", span: 16, compress: 0.22, inflate: { sun: 1, earth: 1.2, moon: 0.6 } }

export const SHOTS: Shot[] = [
  // 1. "immaginiamo il sistema così"
  CARTOON,
  // 2. Real proportions between the bodies, distances still squashed; everything fits.
  //    Earth and Moon are tiny at their true size: minimums low enough not to enlarge them.
  { focus: "sun", span: 165, compress: 0.5, sizes: 1, minRadius: { earth: 0.002, moon: 0.001 } },
  // 3. Earth and Moon close up: big Earth, Moon to scale, distance squashed, no Earth orbit.
  { focus: "earth", span: 10, compress: 0.5, sizes: 1, orbitOpacity: { earth: 0 } },
  // 4. The Earth–Moon system at true scale: sizes and distance.
  { focus: "earth", span: 75, compress: 1, minRadius: { moon: 0.002 }, orbitOpacity: { earth: 0 } },
  // 5. Zoom out, still true scale: Earth ~3 mm and Moon ~1 mm across (drawn at their minimum),
  //    and the curve of the Earth's orbit hints at how far away the Sun is.
  { focus: "earth", span: 1500, compress: 1, minRadius: { earth: 1.5 * MM, moon: 0.5 * MM } },
  // 6. The Sun–Earth system: Sun ~2 mm across, Earth a point on its orbit, Moon hidden.
  {
    focus: "sun", span: 27_000, compress: 1, minRadius: { sun: 1 * MM, earth: 0.005 },
    opacity: { moon: 0 }, orbitOpacity: { moon: 0 },
  },
  // 7. Back to the drawing: "ma per i disegni ci va bene così".
  CARTOON,
]

export function ScaleOfTheSystem({ p }: { p: number }) {
  const [playing, setPlaying] = useState(true)
  const [rate, setRate] = useState(5) // days per second
  const [t] = useSimTime({ rate, playing })

  const cam = cameraAt(SHOTS, p)
  const world = cam.place(scene, t)
  const placed = world.bodies
  const view = makeView(cam.centre(placed), cam.span)
  const ids = Object.keys(scene)
  const minR = (id: string) => cam.minRadius(id, style[id].minRadius)
  const radius = (id: string) => view.radius(placed[id].r, cam.inflate(id), minR(id))
  const enlarged = (id: string) => view.enlarged(placed[id].r, cam.inflate(id), minR(id))

  return (
    <Diagram
      viewBox={{ x: [-1, 1], y: [-1, 1], padding: 0 }}
      backdrop={(toPx) => <Starfield stars={STARS} pivot={toPx(view.pt(world.origin))} angle={world.angle} />}
      overlay={
        <>
          <button onClick={() => setPlaying(!playing)}>{playing ? "❚❚ Pausa" : "▶ Avvia"}</button>
          <label>
            velocità
            <input type="range" min={Math.log(0.5)} max={Math.log(100)} step={0.01} value={Math.log(rate)}
              onChange={(e) => setRate(Math.exp(+e.target.value))} />
            {rate < 10 ? rate.toFixed(1) : rate.toFixed(0)} giorni/s
          </label>
          <span>{dateAfter(EPOCH, t).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" })}</span>
          <span>{cam.compress > 0.98 ? "scala reale" : "distanze compresse"}</span>
        </>
      }
    >
      {/* orbits, skipped when far too big or too small to see */}
      {ids.map((id) => {
        const parent = scene[id].parent
        const r = view.len(placed[id].orbit)
        const op = cam.orbitOpacity(id)
        if (!parent || r < 0.004 || r > 50 || op < 0.01) return null
        const path = cam.orbitPath(scene, id, t, world)
        const stroke = { color: style[id].orbitColor, weight: 1, strokeOpacity: 0.25 * op, strokeStyle: "solid" } as const
        return path
          ? <Polyline key={"o" + id} points={path.map(view.pt)} fillOpacity={0} {...stroke} />
          : <Circle key={"o" + id} center={view.pt(placed[id].orbitCentre)} radius={r} fillOpacity={0} {...stroke} />
      })}

      {ids.map((id) => {
        const op = cam.opacity(id)
        if (op < 0.01) return null
        return (
          <Circle key={id} center={view.pt(placed[id].pos)} radius={radius(id)}
            color={style[id].color} fillOpacity={op} weight={0} />
        )
      })}

      {ids.map((id) => {
        const [x, y] = view.pt(placed[id].pos)
        const op = cam.opacity(id)
        if (Math.abs(x) > 3 || Math.abs(y) > 2 || op < 0.01) return null
        // Too close to its parent on screen: the parent's label speaks for both.
        const parent = scene[id].parent
        if (parent && view.len(placed[id].orbit) < 0.15) return null
        const s = style[id]
        return (
          <Text key={"l" + id} x={x} y={y - radius(id) - 0.06} size={14} color={s.color} svgTextProps={{ opacity: op }}>
            {enlarged(id) ?`${s.label} ${s.enlarged}` : s.label}
          </Text>
        )
      })}
    </Diagram>
  )
}
