import { useMemo, useRef } from "react"
import {
  DEG, HorizonSky, PlayButton, RAD, RateSelect, StarfieldFile, TimeStrip, calibrate, dayNightPalette, daylight, fromAltAz,
  layoutUnderSky, loadStars, placeBodies, skyAt, skyColour, skyState, sunLocal, useElementSize, useInView, useSimClock,
  useStageInsets, type ENU,
} from "../../engine"
import record from "../../data/tides-saint-malo.json"
import starfield from "../../data/starfield.json"
import mesh from "./shore/saint-malo.json"
import { SUNSET_LIGHT, ShoreMeshFile, ShorePalette, ShoreScene, dayPalette, layerColours, useTerrain } from "./shore/ShoreScene"
import { makeTideClock, TideRecordFile } from "./tideRecord"
import { colors, shoreNight } from "./theme"

const shore = mesh as ShoreMeshFile
const clock = makeTideClock(record as TideRecordFile)
const STARS = loadStars(starfield as StarfieldFile) // shared with the other sky scenes
const MAX_MAG = 5.5 // fainter stars barely show on this sky, and cost the most to draw
const SPEEDS = [0.5, 1, 3, 12] // hours of tide per second
const WET_HOURS = 2 // sand stays dark this long after the water leaves it
const START = 6 // hours into the record: the first low water

/** Where the reference photo was taken. */
const SITE = { lat: 48.6513817, lon: -2.0248073 }

/**
 * Which way the photo looks, from two landmarks in it. Their spacing gives the scale, which
 * says the photo is very wide-angle (~120° across).
 */
const CAMERA = calibrate(
  SITE,
  { lat: 48.655, lon: -2.0232, x: 312 }, // Fort National
  { lat: 48.6827, lon: -1.9892, x: 428 }, // the Pointe de la Varde, the left end of the far coast
)
/** Out to sea beyond the fort: the sky's colour there tints the far sea. */
const LOOK = CAMERA.azimuth0 + 340 / CAMERA.pxPerRad

// Layout: the horizon sits at a fixed height on the stage, and one scale serves land and sky,
// chosen so Polaris (altitude = latitude, due north) lands near the top. The photo hangs from
// the horizon at the left edge, at that scale: it runs under the cards and its foreground
// may go off the bottom. Its left part always holds Polaris (it is due north, left of centre).
const HORIZON = 0.65 // of the stage height, from the top
const POLE_TOP = 0.1 // Polaris this far below the top (of the stage height)
// Where the drawing ends: the traced land runs on past the photo's right edge. A stage wider
// than that (a phone on its side) zooms in, the horizon coming down, rather than run out of land.
const DRAWING_RIGHT = Math.max(...shore.vertices.map((v) => v[0]), ...(shore.layers ?? []).flatMap((l) => l.polygons.flat().map((p) => p[0])))

// Sun and Moon: plain discs (not to scale) drawn while above the horizon. They rise at their
// true point if it is on screen, which on a wide one is all year; otherwise no further right
// than 0.95 of the width, eased in over the last 0.25 radians (14°), with the day's whole
// path moved left to match.
const DISC_SIZE = 0.025 // radius, in radians of sky (the real discs are 0.0045)
const RISING = { max: 0.95, ease: 0.25 }
// The Moon's lit side: 0 faces the Sun the real way (along the great circle, which points above
// the Sun when they are far apart), 1 straight at the Sun disc. Mostly the latter: it reads better.
const MOON_TILT_COMPENSATION = 0.8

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
  const sim = useSimClock({ start: START, active: inView })
  const t = sim.t
  const level = clock.level(t)
  const wetLevel = clock.recentMax(t, WET_HOURS)
  const date = clock.date(t)

  // Place the photo, then hang the sky on it.
  const layout = useMemo(
    () => layoutUnderSky({
      width: W, height: H, left: insets.left, camera: CAMERA, photoHorizon: shore.horizon,
      horizon: HORIZON, poleTop: POLE_TOP, photoRight: DRAWING_RIGHT, rising: RISING,
    }),
    [W, H, insets.left],
  )
  const { S, ox, oy } = layout
  const sky = skyAt(clock.skyDate(t), SITE) // no jump when the record loops
  const bodies = placeBodies(sky, layout.projection, { rising: layout.rising, moonTiltCompensation: MOON_TILT_COMPENSATION })
  const palette = shorePalette(sky.sun.alt, bodies.skySun)
  const layers = layerColours(shore.layers ?? [], sky.sun.alt)

  return (
    <div ref={ref} className="diagram shore">
      <HorizonSky sky={sky} projection={layout.projection} stars={STARS} starSize={1.2} maxMag={MAX_MAG}
        discs={{ radius: DISC_SIZE * layout.pxPerRad, at: bodies }} />
      <svg className="shore__land" width="100%" height="100%">
        {W > 0 && (
          <g transform={`translate(${ox} ${oy}) scale(${S})`}>
            <ShoreScene mesh={shore} terrain={terrain} level={level} wetLevel={wetLevel} palette={palette} layerColours={layers}
              area={{ x: [-ox / S, (W - ox) / S], y: [0, Math.max(shore.height, (H - oy) / S)] }} />
          </g>
        )}
      </svg>
      <div className="diagram__overlay shore__overlay">
        <PlayButton playing={sim.playing} onToggle={sim.toggle} play="▶ Avvia" pause="❚❚ Pausa" />
        <RateSelect label="velocità" value={sim.rate} options={SPEEDS} unit="h/s" onChange={sim.setRate} />
        <TimeStrip t={t} span={36} step={0.5} value={clock.level} range={[0, 14]} shade={daylightAt} shadeStep={0.25}
          colours={{ fill: colors.sea, line: colors.seaFar, shade: colors.sky }}
          title="Livello dell'acqua, un giorno e mezzo. Trascina per spostarti nel tempo."
          onScrub={(dt) => sim.setT((x) => x + dt)} />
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
 * Terrain and water colours for the time of day (`sunAlt` in degrees): day colours fading to
 * bluer, darker night ones, warmed at sunrise and sunset; the far sea also takes on the colour
 * of the sky above it (lit by the Sun as drawn, `skySun`).
 */
function shorePalette(sunAlt: number, skySun: ENU): ShorePalette {
  return dayNightPalette(dayPalette, shoreNight, sunAlt, {
    warm: { ...SUNSET_LIGHT, keys: ["sand", "wetSand"] },
    tint: { colour: skyColour(fromAltAz(3 * DEG, LOOK), skyState(skySun)), amount: 0.4, keys: ["seaFar"] },
  })
}

/**
 * The tide strip's day and night band: how lit it is at `h` hours into the record, faded to
 * the panel. Its samples sit on a quarter-hour grid fixed in time, so they are cached: while
 * playing, only the newest one is computed.
 */
const lightCache = new Map<number, number>()
function daylightAt(h: number) {
  const k = Math.round(h * 4)
  let a = lightCache.get(k)
  if (a === undefined) {
    if (lightCache.size > 5000) lightCache.clear()
    a = 0.3 * daylight(sunLocal(clock.skyDate(k / 4), SITE).alt * RAD) // the sky's date, like the sky
    lightCache.set(k, a)
  }
  return a
}
