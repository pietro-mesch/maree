import { useLayoutEffect, useRef } from "react"
import { useElementSize } from "../useElementSize"
import { type ENU, type HorizonProjection, toENUInto } from "./horizon"
import { daylight, skyColour, skyState, starLimit } from "./skyColour"
import { drawMoonDisc, drawSunDisc, type PlacedBodies } from "./bodies"
import type { SkyAt } from "./skyAt"
import { drawStar } from "./starSprites"
import { Stars, starLook } from "./stars"

interface HorizonSkyProps {
  /** The sky at this moment (`skyAt`). */
  sky: SkyAt
  /** Screen position ↔ direction, in the canvas's CSS px. */
  projection: HorizonProjection
  /** The shared catalogue (loadStars); omit for no stars. */
  stars?: Stars
  /** Star dot size multiplier. */
  starSize?: number
  /** The faintest stars drawn, even on the darkest night (fainter ones barely show and cost the most). */
  maxMag?: number
  /**
   * Draw the Sun and the Moon (with its phase) as discs of this radius in px, where
   * `placeBodies` put them; the sky's glow follows the drawn Sun.
   */
  discs?: { radius: number; at: PlacedBodies }
}

const GRID_W = 48 // the sky's colour is computed on this coarse grid, then smoothly stretched
const GRID_H = 28
let grid: HTMLCanvasElement | null = null

/**
 * The sky above a level horizon at a real place and time: a day/twilight/night gradient from
 * the Sun's position, the stars, turning with sidereal time
 * and fading in brightest first as the Sun sinks, and optionally the Sun and the Moon (see
 * `discs`). Fills its parent, sky only: whatever is in
 * front (sea, land) is drawn over it by the caller.
 */
export function HorizonSky({ sky, projection, stars, starSize = 1, maxMag = Infinity, discs }: HorizonSkyProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { width, height } = useElementSize(ref)
  // The direction under each grid cell: depends only on the projection and the size.
  const dirs = useRef<{ key: string; v: ENU[] }>({ key: "", v: [] })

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

    const sunAlt = sky.sun.alt
    const H = Math.min(height, Math.max(0, projection.horizon))
    if (H < 1) return
    const f = sky.frame

    // Sky colour on a coarse grid, stretched with smoothing: smooth gradients for little work.
    const key = `${projection.key} ${width} ${H}`
    if (dirs.current.key !== key) {
      const v: ENU[] = []
      for (let j = 0; j < GRID_H; j++) {
        for (let i = 0; i < GRID_W; i++) v.push(projection.fromScreen(((i + 0.5) / GRID_W) * width, ((j + 0.5) / GRID_H) * H))
      }
      dirs.current = { key, v }
    }
    grid ??= Object.assign(document.createElement("canvas"), { width: GRID_W, height: GRID_H })
    const g = grid.getContext("2d")!
    const img = g.createImageData(GRID_W, GRID_H)
    const st = skyState(discs?.at.skySun ?? sky.sun.enu) // a moved Sun takes its glow along
    const v = dirs.current.v
    for (let k = 0; k < v.length; k++) {
      const c = skyColour(v[k], st)
      img.data[4 * k] = c[0]
      img.data[4 * k + 1] = c[1]
      img.data[4 * k + 2] = c[2]
      img.data[4 * k + 3] = 255
    }
    g.putImageData(img, 0, 0)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = "low" // bilinear: plenty for a smooth gradient
    ctx.drawImage(grid, 0, 0, GRID_W, GRID_H, 0, 0, width, H + 1)

    const limit = starLimit(sunAlt)
    const last = Math.min(limit, maxMag)
    if (stars && limit > -1.4) {
      const d: ENU = [0, 0, 0]
      const p: [number, number] = [0, 0]
      for (let i = 0; i < stars.count; i++) {
        const m = stars.mag[i]
        if (m > last) break // brightest first
        toENUInto(stars.x[i], stars.y[i], stars.z[i], f, d)
        if (d[2] <= 0) continue
        projection.toScreenInto(d[0], d[1], d[2], p)
        const x = p[0]
        const y = p[1]
        if (x < -4 || x > width + 4 || y < -4 || y > H) continue
        const { r, alpha } = starLook(m, limit + 1.5, starSize, 1.4)
        const fadeIn = Math.min(1, (limit - m) / 0.8) // no popping as the limit passes a star
        const haze = Math.min(1, d[2] / 0.2) // dimmer through the thick air near the horizon
        drawStar(ctx, x, y, r, stars.bvBucket[i], alpha * fadeIn * haze, dpr)
      }
    }
    ctx.globalAlpha = 1

    if (discs) {
      const { sun, moon } = discs.at
      const R = discs.radius
      if (sun.shown) drawSunDisc(ctx, sun.x, sun.y, R, sun.alt)
      if (moon.shown) drawMoonDisc(ctx, moon.x, moon.y, R, moon.cosElongation, moon.limbAngle, 1 - daylight(sunAlt), dpr)
    }
  })

  return <canvas ref={ref} className="starfield" aria-hidden="true" />
}
