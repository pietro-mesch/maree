import { useState } from "react"
import { Circle, Text, Theme } from "mafs"
import { Diagram, Scene, Shot, cameraAt, makeView, placeScene, useSimTime } from "../../engine"
import { polar } from "./model"

/**
 * Sun, Earth and Moon at true scale, shown through a camera that can squash distances.
 * World units: Earth radii. Time: days.
 */

const AU = 23_481 // Earth–Sun distance in Earth radii
const LUNAR = 60.27 // Earth–Moon distance in Earth radii
const YEAR = 365.256 // days
const MONTH = 27.32 // sidereal month, days

const SUN_COLOUR = "#ffdd40";
const EARTH_COLOUR = "#3f8fd8";
const MOON_COLOUR = "#c9ccd6";

const scene: Scene = {
  sun: { radius: 109.2 },
  earth: { parent: "sun", radius: 1, at: (t) => polar(AU, (2 * Math.PI * t) / YEAR) },
  moon: { parent: "earth", radius: 0.2727, at: (t) => polar(LUNAR, (2 * Math.PI * t) / MONTH + 1) },
}

/**
 * minRadius: default smallest drawn radius in screen units (1 = half the shorter side of the
 * free space beside the cards).
 * A shot can override it per body (see SHOTS).
 */
const style: Record<string, { label: string; enlarged: string; color: string; minRadius: number }> = {
  sun: { label: "Sole", enlarged: "*", color: SUN_COLOUR, minRadius: 0.02 },
  earth: { label: "Terra", enlarged: "*", color: EARTH_COLOUR, minRadius: 0.012 },
  moon: { label: "Luna", enlarged: "*", color: MOON_COLOUR, minRadius: 0.007 },
}

/**
 * The camera script: shot i is what you see while card i of the section is centred; the
 * camera glides to the next shot as the next card scrolls in. Edit freely, and keep one shot
 * per card. Extra shots are never reached; missing ones hold the last shot.
 *
 *   focus     body to centre on ("sun" | "earth" | "moon") or a fixed [x, y]
 *   span      zoom: distance from centre to the top edge, in (squashed) Earth radii
 *   compress  1 = true scale; lower squashes big distances in log space (0.35 ≈ schematic)
 *   inflate   optional per-body size multipliers, e.g. { earth: 3, moon: 3 }; missing = 1.
 *             Blends between shots like the zoom. Inflated bodies get the "(ingrandita)" label.
 *   minRadius optional per-body smallest drawn radius in screen units, e.g. { moon: 0.02 };
 *             missing = the body's default in `style`. Blends between shots like inflate.
 */
export const SHOTS: Shot[] = [
  { focus: "sun", span: 16, compress: 0.22, inflate: { sun: 1, earth: 1.2, moon: 0.6 } }, // cartoon
  { focus: "sun", span: 42, compress: 0.35 }, //   whole system, schematic
  { focus: "earth", span: 6.5, compress: 0.35 }, // Earth and Moon, schematic
  { focus: "earth", span: 80, compress: 1 }, //     Earth and Moon, true scale
  { focus: "sun", span: 27_000, compress: 1 }, //   whole system, true scale
  { focus: "sun", span: 27_000, compress: 1, inflate: { sun: 20, earth: 1000 } }, // same, bodies enlarged
]

export function ScaleOfTheSystem({ p }: { p: number }) {
  const [playing, setPlaying] = useState(true)
  const [rate, setRate] = useState(5) // days per second
  const [t] = useSimTime({ rate, playing })

  const cam = cameraAt(SHOTS, p)
  const placed = placeScene(scene, t, cam.compress)
  const view = makeView(cam.centre(placed), cam.span)
  const ids = Object.keys(scene)
  const minR = (id: string) => cam.minRadius(id, style[id].minRadius)
  const radius = (id: string) => view.radius(placed[id].r, cam.inflate(id), minR(id))
  const enlarged = (id: string) => view.enlarged(placed[id].r, cam.inflate(id), minR(id))

  return (
    <Diagram
      viewBox={{ x: [-1, 1], y: [-1, 1], padding: 0 }}
      overlay={
        <>
          <button onClick={() => setPlaying(!playing)}>{playing ? "❚❚ Pausa" : "▶ Avvia"}</button>
          <label>
            velocità
            <input type="range" min={Math.log(0.5)} max={Math.log(100)} step={0.01} value={Math.log(rate)}
              onChange={(e) => setRate(Math.exp(+e.target.value))} />
            {rate < 10 ? rate.toFixed(1) : rate.toFixed(0)} giorni/s
          </label>
          <span>giorno {Math.floor(t)}</span>
          <span>{cam.compress > 0.98 ? "scala reale" : "distanze compresse"}</span>
        </>
      }
    >
      {/* orbits, skipped when far too big or too small to see */}
      {ids.map((id) => {
        const parent = scene[id].parent
        const r = view.len(placed[id].orbit)
        if (!parent || r < 0.004 || r > 50) return null
        return (
          <Circle key={"o" + id} center={view.pt(placed[parent].pos)} radius={r} color={Theme.foreground}
            fillOpacity={0} weight={1} strokeOpacity={0.25} strokeStyle="dashed" />
        )
      })}

      {ids.map((id) => (
        <Circle key={id} center={view.pt(placed[id].pos)} radius={radius(id)}
          color={style[id].color} fillOpacity={1} weight={0} />
      ))}

      {ids.map((id) => {
        const [x, y] = view.pt(placed[id].pos)
        if (Math.abs(x) > 3 || Math.abs(y) > 2) return null
        // Too close to its parent on screen: the parent's label speaks for both.
        const parent = scene[id].parent
        if (parent && view.len(placed[id].orbit) < 0.15) return null
        const s = style[id]
        return (
          <Text key={"l" + id} x={x} y={y - radius(id) - 0.06} size={14} color={s.color}>
            {enlarged(id) ?`${s.label} ${s.enlarged}` : s.label}
          </Text>
        )
      })}
    </Diagram>
  )
}
