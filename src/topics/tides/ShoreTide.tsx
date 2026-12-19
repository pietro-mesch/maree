import { PointerEvent, useRef, useState } from "react"
import {
  HorizonSky, StarfieldFile, daylight, fromAltAz, goldenHour, hexToRgb, horizonMercator, loadStars, mercatorY, mixRgb, rgbCss,
  skyColour, skyState, sunLocal, useAnimationFrame, useElementSize, useInView, useStageInsets,
} from "../../engine"
import record from "../../data/tides-saint-malo.json"
import starfield from "../../data/starfield.json"
import mesh from "./shore/saint-malo.json"
import { ShoreMeshFile, ShorePalette, ShoreScene, dayPalette, useTerrain } from "./shore/ShoreScene"
import { makeTideClock, TideRecordFile } from "./tideRecord"
import { colors } from "./theme"

const shore = mesh as ShoreMeshFile
const clock = makeTideClock(record as TideRecordFile)
const STARS = loadStars(starfield as StarfieldFile) // shared with the other sky scenes
const SPEEDS = [0.5, 1, 3, 12] // hours of tide per second
const WET_HOURS = 2 // sand stays dark this long after the water leaves it
const START = 6 // hours into the record: the first low water
const DEG = Math.PI / 180

/**
 * Where the reference photo was taken and which way it looks. Calibrated on two landmarks:
 * Fort National (48.6550, −2.0232: bearing 16.4°, at photo x ≈ 312) and the Pointe de la
 * Varde (48.6827, −1.9892: bearing 36.9°, x ≈ 428, the left end of the far coast). Their
 * spacing gives the scale, which says the photo is very wide-angle (~120° across).
 */
const CAMERA = {
  site: { lat: 48.6513817, lon: -2.0248073 },
  azimuth: 21 * DEG, // the direction photo x = cx looks in
  cx: 340,
  pxPerDeg: 5.66, // photo px per degree of azimuth
}

// Layout: the horizon sits at a fixed height on the stage, and one scale serves land and sky,
// chosen so Polaris (altitude = latitude, due north) lands near the top. The photo hangs from
// the horizon at the left edge, at that scale: it runs under the cards and its foreground
// may go off the bottom. Its left part always holds Polaris (it is due north, left of centre).
const HORIZON = 0.65 // of the stage height, from the top
const POLE_TOP = 0.1 // Polaris this far below the top (of the stage height)

// Sun and Moon: plain discs (not to scale) drawn while above the horizon. They rise at their
// true point if it is on screen, which on a wide one is all year; otherwise no further right
// than RISE_MAX, eased in over the last RISE_EASE, with the day's whole path moved left to match.
const DISC_SIZE = 0.025 // radius, in radians of sky (the real discs are 0.0045)
const RISE_MAX = 0.95 // of the stage width: the rightmost rising point
const RISE_EASE = 0.25 // radians of sky (14°)

const dateFmt = new Intl.DateTimeFormat("it-IT", {
  weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris",
})

/**
 * Fort National at Saint-Malo, flooded and drained by the gauge's real record, one hour a
 * second, under the real sky: day, twilight and night follow the Sun, and the stars turn
 * around Polaris. Fills the stage; the cards go on the right.
 */
export function ShoreTide() {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref)
  const { width: W, height: H } = useElementSize(ref)
  const insets = useStageInsets()
  const terrain = useTerrain(shore)
  const [t, setT] = useState(START)
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  useAnimationFrame((dt) => setT((x) => x + dt * speed), playing && inView)
  const level = clock.level(t)
  const wetLevel = clock.recentMax(t, WET_HOURS)
  const date = clock.date(t)

  // Place the photo, then hang the sky on it.
  const horizon = HORIZON * H
  const pxPerRad = Math.max(1, (horizon - POLE_TOP * H) / mercatorY(CAMERA.site.lat * DEG)) // sky and land alike
  const S = pxPerRad / (CAMERA.pxPerDeg / DEG) // screen px per photo px
  const ox = insets.left
  const oy = horizon - shore.horizon * S
  const x0 = ox + CAMERA.cx * S // looking along CAMERA.azimuth
  const projection = horizonMercator({ azimuth: CAMERA.azimuth, pxPerRad, x0, horizon, centreX: W / 2 })

  const palette = shorePalette(date)

  return (
    <div ref={ref} className="diagram shore">
      <HorizonSky date={date} site={CAMERA.site} projection={projection} stars={STARS} starSize={1.2}
        discs={{ radius: DISC_SIZE * pxPerRad, rising: { maxX: RISE_MAX * W, ease: RISE_EASE * pxPerRad } }} />
      <svg className="shore__land" width="100%" height="100%">
        {W > 0 && (
          <g transform={`translate(${ox} ${oy}) scale(${S})`}>
            <ShoreScene mesh={shore} terrain={terrain} level={level} wetLevel={wetLevel} palette={palette}
              open={{ x: [-ox / S, (W - ox) / S], y: [0, Math.max(shore.height, (H - oy) / S)] }} />
          </g>
        )}
      </svg>
      <div className="diagram__overlay shore__overlay">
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
          {dateFmt.format(date)}
        </span>
      </div>
    </div>
  )
}

/**
 * Land and water colours for the time of day: day colours fading to bluer, darker night ones,
 * warmed at sunrise and sunset; the far sea also takes on the colour of the sky above it.
 */
function shorePalette(date: Date): ShorePalette {
  const sun = sunLocal(date, CAMERA.site)
  const h = sun.alt / DEG
  const L = daylight(h)
  const warm = goldenHour(h) * 0.22
  const byDay = (night: string, day: string) => mixRgb(hexToRgb(night), hexToRgb(day), L)
  const land = (night: string, day: string) => rgbCss(mixRgb(byDay(night, day), hexToRgb(colors.sunset), warm))
  const skyAtHorizon = skyColour(fromAltAz(3 * DEG, CAMERA.azimuth), skyState(sun.enu))
  return {
    ...dayPalette,
    sea: rgbCss(byDay(colors.nightSea, colors.sea)),
    seaFar: rgbCss(mixRgb(byDay(colors.nightSeaFar, colors.seaFar), skyAtHorizon, 0.4)),
    sand: land(colors.nightSand, colors.sand),
    wetSand: land(colors.nightWetSand, colors.wetSand),
    wall: land(colors.nightWall, colors.wall),
    foam: rgbCss(byDay(colors.nightFoam, colors.foam)),
  }
}

const STRIP_W = 220
const STRIP_H = 44
const STRIP_HOURS = 36 // shown around now
const STRIP_MAX = 14 // m
const LIGHT_STEP = 0.25 // h, day/night shading resolution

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
  // Day and night behind the curve: the panel is dark, so it is the daylight that is drawn, a
  // pale band fading through twilight with the same curve as the sky. Also on a fixed grid.
  // One horizontal gradient, so there are no seams between the samples.
  const light: { x: number; a: number }[] = []
  for (let h = h0; h <= h0 + STRIP_HOURS + step; h += LIGHT_STEP) {
    light.push({ x: x(h), a: daylight((sunLocal(clock.date(h), CAMERA.site).alt * 180) / Math.PI) })
  }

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
      <defs>
        <linearGradient id="tide-strip-light" gradientUnits="userSpaceOnUse" x1={0} x2={STRIP_W} y1={0} y2={0}>
          {light.map((b, i) => (
            <stop key={i} offset={b.x / STRIP_W} stopColor={colors.sky} stopOpacity={0.3 * b.a} />
          ))}
        </linearGradient>
      </defs>
      <rect width={STRIP_W} height={STRIP_H} fill="url(#tide-strip-light)" />
      <polygon points={`0,${STRIP_H} ${path.join(" ")} ${STRIP_W},${STRIP_H}`} fill={colors.sea} fillOpacity={0.6} />
      <polyline points={path.join(" ")} fill="none" stroke={colors.seaFar} strokeWidth={1.5} />
      <line x1={STRIP_W / 2} x2={STRIP_W / 2} y1={0} y2={STRIP_H} stroke="var(--fg)" strokeWidth={1} />
      <circle cx={STRIP_W / 2} cy={y(clock.level(t))} r={3} fill="var(--fg)" />
    </svg>
  )
}
