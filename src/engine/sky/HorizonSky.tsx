import { useLayoutEffect, useRef } from "react"
import { useElementSize } from "../useElementSize"
import { daysSinceJ2000, moonGeocentric, sunGeocentric } from "./ephemeris"
import { ENU, HorizonProjection, LocalFrame, Site, eclipticToEquatorial, fromAltAz, localFrame, sunLocal, toENU } from "./horizon"
import { RGB, ramp, rgbCss } from "../colour"
import { daylight, skyColour, skyState, starLimit } from "./skyColour"
import { drawStar } from "./starSprites"
import { Stars, starLook } from "./stars"

interface HorizonSkyProps {
  date: Date
  site: Site
  /** Screen position ↔ direction, in the canvas's CSS px. */
  projection: HorizonProjection
  /** The shared catalogue (loadStars); omit for no stars. */
  stars?: Stars
  /** Star dot size multiplier. */
  starSize?: number
  /**
   * Draw the Sun and the Moon (with its phase) as discs of this radius in px, while they rise:
   * from the horizon until they pass due south (only the eastern sky is drawn).
   */
  discs?: {
    radius: number
    /**
     * Poetic licence for risings off screen to the right: the rising point slides with the
     * body's declination (the seasons, for the Sun; the month, for the Moon) from its true
     * place at the summer solstice (and further north) to this screen x at the winter
     * solstice, and the body climbs along its true path from there.
     */
    risingAt?: number
  }
}

const GRID_W = 72 // the sky's colour is computed on this coarse grid, then smoothly stretched
const GRID_H = 40
let grid: HTMLCanvasElement | null = null

/**
 * The sky above a level horizon at a real place and time: a day/twilight/night gradient from
 * the Sun's position, the stars, turning with sidereal time
 * and fading in brightest first as the Sun sinks, and optionally the rising Sun and Moon (see
 * `discs`). Fills its parent, sky only: whatever is in
 * front (sea, land) is drawn over it by the caller.
 */
export function HorizonSky({ date, site, projection, stars, starSize = 1, discs }: HorizonSkyProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { width, height } = useElementSize(ref)

  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas || width === 0 || height === 0) return
    const dpr = window.devicePixelRatio || 1
    if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr)
    if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr)
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)

    const sun = sunLocal(date, site)
    const sunDeg = (sun.alt * 180) / Math.PI
    const H = Math.min(height, Math.max(0, projection.horizon))
    if (H < 1) return
    const f = localFrame(date, site)

    // The discs, placed first: a displaced Sun takes its glow in the sky along with it.
    const n = daysSinceJ2000(date)
    const sunEq = eclipticToEquatorial(sunGeocentric(n).lon, 0)
    const moon = moonGeocentric(n)
    const moonEq = eclipticToEquatorial(moon.lon, moon.lat ?? 0)
    const sunAt = discs && place(sunEq, f, site, projection, discs.risingAt)
    const moonAt = discs && place(moonEq, f, site, projection, discs.risingAt)
    const skySun = sunAt && sunAt.dx !== 0 ? projection.fromScreen(sunAt.x, sunAt.y) : sun.enu

    // Sky colour on a coarse grid, stretched with smoothing: smooth gradients for little work.
    grid ??= Object.assign(document.createElement("canvas"), { width: GRID_W, height: GRID_H })
    const g = grid.getContext("2d")!
    const img = g.createImageData(GRID_W, GRID_H)
    const st = skyState(skySun)
    for (let j = 0; j < GRID_H; j++) {
      const y = ((j + 0.5) / GRID_H) * H
      for (let i = 0; i < GRID_W; i++) {
        const c = skyColour(projection.fromScreen(((i + 0.5) / GRID_W) * width, y), st)
        const k = 4 * (j * GRID_W + i)
        img.data[k] = c[0]
        img.data[k + 1] = c[1]
        img.data[k + 2] = c[2]
        img.data[k + 3] = 255
      }
    }
    g.putImageData(img, 0, 0)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(grid, 0, 0, GRID_W, GRID_H, 0, 0, width, H + 1)

    const limit = starLimit(sunDeg)
    if (stars && limit > -1.4) {
      for (let i = 0; i < stars.count; i++) {
        const m = stars.mag[i]
        if (m > limit) break // brightest first
        const d = toENU(stars.x[i], stars.y[i], stars.z[i], f)
        if (d[2] <= 0) continue
        const [x, y] = projection.toScreen(d)
        if (x < -4 || x > width + 4 || y < -4 || y > H) continue
        const { r, alpha } = starLook(m, limit + 1.5, starSize, 1.4)
        const fadeIn = Math.min(1, (limit - m) / 0.8) // no popping as the limit passes a star
        const haze = Math.min(1, d[2] / 0.2) // dimmer through the thick air near the horizon
        drawStar(ctx, x, y, r, stars.bv[i], alpha * fadeIn * haze, dpr)
      }
    }
    ctx.globalAlpha = 1

    if (discs && sunAt && moonAt) {
      const R = discs.radius
      if (sunAt.shown) {
        ctx.fillStyle = rgbCss(ramp(SUN_RAMP, sunAt.alt))
        ctx.beginPath()
        ctx.arc(sunAt.x, sunAt.y, R, 0, 2 * Math.PI)
        ctx.fill()
      }
      if (moonAt.shown) drawMoon(ctx, moonAt, moonEq, sunEq, f, projection, R, 1 - daylight(sunDeg), dpr)
    }
  })

  return <canvas ref={ref} className="starfield" aria-hidden="true" />
}

const SOLSTICE = Math.sin((23.44 * Math.PI) / 180) // sin of the Sun's greatest declination

/**
 * Where a body (equatorial unit vector) is drawn. `shown` while it rises: from the horizon (but
 * for a sliver) until it passes due south. With `risingAt`, the path is slid sideways by `dx` so
 * that it leaves the horizon at the seasonal rising point (see HorizonSkyProps); the slide
 * fades out over the last 30° before due south, so the Sun's glow, which follows it, never jumps.
 */
function place(eq: [number, number, number], f: LocalFrame, site: Site, projection: HorizonProjection, risingAt?: number) {
  const enu = toENU(eq[0], eq[1], eq[2], f)
  const [x, y] = projection.toScreen(enu)
  const az = Math.atan2(enu[0], enu[1]) // from north, through east
  let dx = 0
  const t = (SOLSTICE - eq[2]) / (2 * SOLSTICE) // 0 at the summer solstice, 1 at the winter one
  if (risingAt != null && t > 0 && az > 0) {
    const cosLat = Math.cos((site.lat * Math.PI) / 180)
    const risingX = (sinDec: number) => projection.toScreen(fromAltAz(0, Math.acos(Math.max(-1, Math.min(1, sinDec / cosLat)))))[0]
    const target = risingX(SOLSTICE) + (risingAt - risingX(SOLSTICE)) * Math.min(1, t)
    dx = (target - risingX(eq[2])) * Math.max(0, Math.min(1, (Math.PI - az) / (Math.PI / 6)))
  }
  const shown = enu[2] > -0.02 && enu[0] > 0
  return { x: x + dx, y, dx, enu, shown, alt: (Math.asin(enu[2]) * 180) / Math.PI }
}

/** The Sun's colour by altitude (degrees): red at the horizon, through gold to white. */
const SUN_RAMP: readonly (readonly [number, RGB])[] = [
  [-1, [255, 96, 48]], [2, [255, 128, 60]], [6, [255, 176, 82]], [12, [255, 222, 150]], [25, [255, 246, 222]],
]

/**
 * The Moon's disc with its phase. The lit fraction comes from the angle between the Sun and the
 * Moon as seen from the Earth (the elongation ψ): k = (1 − cos ψ) / 2, and the lit limb faces
 * the Sun along the sky. The terminator is half an ellipse of half-width R·cos ψ.
 */
function drawMoon(
  ctx: CanvasRenderingContext2D, p: { x: number; y: number; enu: ENU }, moonEq: [number, number, number],
  sunEq: [number, number, number], f: LocalFrame, projection: HorizonProjection, R: number,
  /** 0 by day, 1 at night: how much the lit part glows. */
  glow: number, dpr: number,
) {
  const cosPsi = moonEq[0] * sunEq[0] + moonEq[1] * sunEq[1] + moonEq[2] * sunEq[2]
  // Which way the Sun is from the Moon on screen: step a little along the sky towards it.
  const t = [sunEq[0] - cosPsi * moonEq[0], sunEq[1] - cosPsi * moonEq[1], sunEq[2] - cosPsi * moonEq[2]]
  const tl = Math.hypot(t[0], t[1], t[2]) || 1
  const e = 0.01 / tl
  const step = toENU(moonEq[0] + e * t[0], moonEq[1] + e * t[1], moonEq[2] + e * t[2], f)
  const a = projection.toScreen(p.enu)
  const b = projection.toScreen(step)
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0])

  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.rotate(angle) // the Sun is towards +x
  ctx.fillStyle = "rgb(0 0 0 / 0.12)" // the dark part: the sky behind it, a shade darker
  ctx.beginPath()
  ctx.arc(0, 0, R, 0, 2 * Math.PI)
  ctx.fill()
  const ex = R * cosPsi // terminator half-width: +R new, 0 quarter, −R full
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
