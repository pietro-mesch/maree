import { PointerEvent, useRef, useState } from "react"
import { Diagram, useAnimationFrame, useInView } from "../../engine"
import record from "../../data/tides-saint-malo.json"
import mesh from "./shore/saint-malo.json"
import { ShoreMeshFile, ShoreScene, useTerrain } from "./shore/ShoreScene"
import { makeTideClock, TideRecordFile } from "./tideRecord"
import { colors } from "./theme"

const shore = mesh as ShoreMeshFile
const clock = makeTideClock(record as TideRecordFile)
const SPEEDS = [0.5, 1, 3, 12] // hours of tide per second
const WET_HOURS = 2 // sand stays dark this long after the water leaves it
const START = 6 // hours into the record: the first low water

const dateFmt = new Intl.DateTimeFormat("it-IT", {
  weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris",
})

/** Fort National at Saint-Malo, flooded and drained by the gauge's real record, one hour a second. */
export function ShoreTide() {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref)
  const terrain = useTerrain(shore)
  const [t, setT] = useState(START)
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  useAnimationFrame((dt) => setT((x) => x + dt * speed), playing && inView)

  const level = clock.level(t)
  const wetLevel = clock.recentMax(t, WET_HOURS)
  const W = shore.width
  const H = shore.height

  return (
    <div ref={ref} style={{ position: "absolute", inset: 0 }}>
      <Diagram
        viewBox={{ x: [0, W], y: [-H, 0], padding: 12 }}
        backdrop={(toPx) => {
          const [ox, oy] = toPx([0, 0])
          const sx = toPx([1, 0])[0] - ox
          const sy = toPx([0, -1])[1] - oy
          return (
            <svg width="100%" height="100%" style={{ display: "block" }}>
              <g transform={`translate(${ox} ${oy}) scale(${sx} ${sy})`}>
                <ShoreScene mesh={shore} terrain={terrain} level={level} wetLevel={wetLevel} />
              </g>
            </svg>
          )
        }}
        overlay={
          <>
            <button onClick={() => setPlaying(!playing)}>{playing ? "❚❚ Pausa" : "▶ Avvia"}</button>
            <label>
              velocità
              <select value={speed} onChange={(e) => setSpeed(+e.target.value)}>
                {SPEEDS.map((s) => (
                  <option key={s} value={s}>{s} h/s</option>
                ))}
              </select>
            </label>
            <TideStrip t={t} onScrub={(dt) => setT((x) => x + dt)} />
            <span style={{ fontVariantNumeric: "tabular-nums", minWidth: "15ch" }}>
              <b style={{ color: "var(--fg)" }}>{level.toFixed(1)} m</b>
              <br />
              {dateFmt.format(clock.date(t))}
            </span>
          </>
        }
      />
    </div>
  )
}

const STRIP_W = 220
const STRIP_H = 44
const STRIP_HOURS = 36 // shown around now
const STRIP_MAX = 14 // m

/** The level over the day and a half around now. Drag it to move through time. */
function TideStrip({ t, onScrub }: { t: number; onScrub: (dt: number) => void }) {
  const drag = useRef<number | null>(null)
  const x = (h: number) => ((h - t) / STRIP_HOURS + 0.5) * STRIP_W
  const y = (m: number) => STRIP_H - (m / STRIP_MAX) * STRIP_H
  // Sample on a grid fixed in time, so the curve slides instead of shimmering.
  const step = 0.5
  const h0 = Math.floor((t - STRIP_HOURS / 2) / step) * step
  const path: string[] = []
  for (let h = h0; h <= h0 + STRIP_HOURS + step; h += step) path.push(`${x(h).toFixed(1)},${y(clock.level(h)).toFixed(1)}`)

  const down = (e: PointerEvent<SVGSVGElement>) => {
    drag.current = e.clientX
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (drag.current == null) return
    onScrub((-(e.clientX - drag.current) / STRIP_W) * STRIP_HOURS)
    drag.current = e.clientX
  }
  const up = () => (drag.current = null)

  return (
    <svg width={STRIP_W} height={STRIP_H} style={{ cursor: "ew-resize", touchAction: "none", overflow: "hidden" }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <title>Livello dell'acqua, un giorno e mezzo. Trascina per spostarti nel tempo.</title>
      <polygon points={`0,${STRIP_H} ${path.join(" ")} ${STRIP_W},${STRIP_H}`} fill={colors.sea} fillOpacity={0.6} />
      <polyline points={path.join(" ")} fill="none" stroke={colors.seaFar} strokeWidth={1.5} />
      <line x1={STRIP_W / 2} x2={STRIP_W / 2} y1={0} y2={STRIP_H} stroke="var(--fg)" strokeWidth={1} />
      <circle cx={STRIP_W / 2} cy={y(clock.level(t))} r={3} fill="var(--fg)" />
    </svg>
  )
}
