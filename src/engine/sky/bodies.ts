import { clamp } from "../anim"
import { DEG, type Vec3 } from "../math"
import { type RGB, ramp, rgbCss } from "../colour"
import { type ENU, type HorizonProjection, fromAltAz } from "./horizon"
import type { SkyAt, SkyBody } from "./skyAt"

/**
 * The Sun and the Moon as discs on a horizon drawing: where they go (`placeBodies`) and how
 * they look (`drawSunDisc`, `drawMoonDisc`). Drawing takes plain numbers, so other views can
 * reuse the phase drawing.
 */

/**
 * Poetic licence for risings off screen to the right: a body whose true rising point is beyond
 * `maxX` rises at `maxX` instead, and its whole path for the day is moved left with it. Rising
 * points are eased towards the cap over the last `ease` px, so they still drift with the
 * seasons; those short of `maxX − ease` stay true.
 */
export interface Rising {
  maxX: number
  ease: number
}

export interface PlacedBody {
  /** Where to draw it, screen px. */
  x: number
  y: number
  /** How far it was moved sideways (0 when true). */
  dx: number
  /** Above the horizon (but for a sliver). */
  shown: boolean
  /** Altitude in degrees. */
  alt: number
}

export interface PlacedBodies {
  sun: PlacedBody
  /** Also the phase (cos of the Sun–Moon angle, true) and the screen angle its lit limb faces (see `moonTiltCompensation`). */
  moon: PlacedBody & { cosElongation: number; limbAngle: number }
  /** The Sun's direction as drawn: give it to the sky, so its glow goes where the disc is. */
  skySun: ENU
}

export interface PlaceOptions {
  /** The rising licence (see `Rising`). */
  rising?: Rising
  /**
   * Which way the Moon's lit side faces, 0–1. 0: the real way, along the great circle to the
   * Sun, which points above the Sun when they are far apart (the "Moon tilt illusion": true,
   * but it looks wrong in a picture with both discs). 1: straight at the drawn Sun, along the
   * line on the map, the short way round in azimuth. In between: part way. Needs a projection
   * with `pxPerRad`; otherwise the real way.
   */
  moonTiltCompensation?: number
}

/** Where the Sun and the Moon are drawn on `projection`. */
export function placeBodies(sky: SkyAt, projection: HorizonProjection, o: PlaceOptions = {}): PlacedBodies {
  const cosLat = Math.cos(sky.site.lat * DEG)
  const sun = place(sky.sun, projection, cosLat, o.rising)
  const moon = place(sky.moon, projection, cosLat, o.rising)
  // Directions as drawn: a moved body is somewhere else in the sky of the picture.
  const skySun = sun.dx !== 0 ? projection.fromScreen(sun.x, sun.y) : sky.sun.enu
  const skyMoon = moon.dx !== 0 ? projection.fromScreen(moon.x, moon.y) : sky.moon.enu
  let limb = limbAngle(skyMoon, skySun, projection)
  const k = o.moonTiltCompensation ?? 0
  if (k > 0 && projection.pxPerRad) {
    // The straight line on the map to the drawn Sun, going the short way round in azimuth, so
    // it never aims at a Sun drawn across the projection's seam.
    const dAz = wrap(Math.atan2(skySun[0], skySun[1]) - Math.atan2(skyMoon[0], skyMoon[1]))
    const straight = Math.atan2(sun.y - moon.y, dAz * projection.pxPerRad)
    // With the two nearly opposite in azimuth, "the short way round" flips sides: hand back to
    // the real direction (up through the zenith) between 150° and 175° apart.
    const opposite = smoothstep(150 * DEG, 175 * DEG, Math.abs(dAz))
    limb += k * (1 - opposite) * wrap(straight - limb)
  }
  return {
    sun,
    moon: { ...moon, cosElongation: sky.moon.cosElongation, limbAngle: limb },
    skySun,
  }
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/**
 * The sideways move depends only on the declination, which changes slowly, so it is the same
 * all day: the body keeps its true path's shape and speed and never doubles back. The lie is
 * out of sight: wherever a body needs moving, its true path from the rising point on (and due
 * south) is off screen to the right.
 */
function place(b: SkyBody, projection: HorizonProjection, cosLat: number, rising?: Rising): PlacedBody {
  const [x, y] = projection.toScreen(b.enu)
  let dx = 0
  if (rising) {
    // Rising azimuth for this declination: cos az = sin δ / cos φ (from north, through east).
    const rx = projection.toScreen(fromAltAz(0, Math.acos(clamp(b.eq[2] / cosLat, -1, 1))))[0]
    const knee = rising.maxX - rising.ease
    if (rx > knee) dx = knee + rising.ease * Math.tanh((rx - knee) / rising.ease) - rx // smooth cap at maxX
  }
  return { x: x + dx, y, dx, shown: b.enu[2] > -0.02, alt: b.alt }
}

/**
 * The screen angle from the Moon towards the Sun along the sky (the great circle between them),
 * both as drawn: step a little from the Moon towards the Sun and see which way that goes on
 * screen. Like the real Moon's, the lit side points above the straight line to the Sun when they
 * are far apart (the "Moon tilt illusion"): the great circle arches up towards the zenith.
 */
function limbAngle(m: ENU, s: ENU, projection: HorizonProjection) {
  const c = m[0] * s[0] + m[1] * s[1] + m[2] * s[2]
  const t: Vec3 = [s[0] - c * m[0], s[1] - c * m[1], s[2] - c * m[2]] // towards the Sun, along the sky
  const e = 0.01 / (Math.hypot(t[0], t[1], t[2]) || 1)
  const a = projection.toScreen(m)
  const b = projection.toScreen([m[0] + e * t[0], m[1] + e * t[1], m[2] + e * t[2]])
  return Math.atan2(b[1] - a[1], b[0] - a[0])
}

/** The Sun's colour by altitude (degrees): red at the horizon, through gold to white. */
const SUN_RAMP: readonly (readonly [number, RGB])[] = [
  [-1, [255, 96, 48]], [2, [255, 128, 60]], [6, [255, 176, 82]], [12, [255, 222, 150]], [25, [255, 246, 222]],
]

/** The Sun as a plain disc, coloured by its altitude in degrees. */
export function drawSunDisc(ctx: CanvasRenderingContext2D, x: number, y: number, R: number, altDeg: number) {
  ctx.fillStyle = rgbCss(ramp(SUN_RAMP, altDeg))
  ctx.beginPath()
  ctx.arc(x, y, R, 0, 2 * Math.PI)
  ctx.fill()
}

/**
 * The Moon's disc with its phase. The lit fraction comes from the angle between the Sun and the
 * Moon as seen from the Earth (the elongation ψ): k = (1 − cos ψ) / 2, and the lit limb faces
 * the Sun, at `limbAngle` on screen. The terminator is half an ellipse of half-width R·cos ψ.
 * `glow`: 0 by day, 1 at night, how much the lit part glows. The context must be scaled by `dpr`.
 */
export function drawMoonDisc(
  ctx: CanvasRenderingContext2D, x: number, y: number, R: number,
  cosElongation: number, limbAngle: number, glow: number, dpr: number,
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(limbAngle) // the Sun is towards +x
  ctx.fillStyle = "rgb(0 0 0 / 0.12)" // the dark part: the sky behind it, a shade darker
  ctx.beginPath()
  ctx.arc(0, 0, R, 0, 2 * Math.PI)
  ctx.fill()
  const ex = R * cosElongation // terminator half-width: +R new, 0 quarter, −R full
  ctx.fillStyle = "#f1eee2"
  ctx.shadowColor = `rgb(241 238 226 / ${0.85 * glow})`
  ctx.shadowBlur = R * 0.9 * glow * dpr // shadows ignore the transform
  ctx.beginPath()
  ctx.moveTo(0, -R)
  ctx.arc(0, 0, R, -Math.PI / 2, Math.PI / 2) // the sunward half
  ctx.ellipse(0, 0, Math.max(0.01, Math.abs(ex)), R, 0, Math.PI / 2, -Math.PI / 2, ex > 0)
  ctx.fill()
  ctx.restore()
}
