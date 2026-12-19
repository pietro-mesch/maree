import { useLayoutEffect, useRef } from "react"
import { useElementSize } from "../useElementSize"
import { HorizonProjection, Site, localFrame, sunLocal, toENU } from "./horizon"
import { skyColour, skyState, starLimit } from "./skyColour"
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
}

const GRID_W = 72 // the sky's colour is computed on this coarse grid, then smoothly stretched
const GRID_H = 40
let grid: HTMLCanvasElement | null = null

/**
 * The sky above a level horizon at a real place and time: a day/twilight/night gradient from
 * the Sun's position (the Sun itself is not drawn), and the stars, turning with sidereal time
 * and fading in brightest first as the Sun sinks. Fills its parent, sky only: whatever is in
 * front (sea, land) is drawn over it by the caller.
 */
export function HorizonSky({ date, site, projection, stars, starSize = 1 }: HorizonSkyProps) {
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

    // Sky colour on a coarse grid, stretched with smoothing: smooth gradients for little work.
    grid ??= Object.assign(document.createElement("canvas"), { width: GRID_W, height: GRID_H })
    const g = grid.getContext("2d")!
    const img = g.createImageData(GRID_W, GRID_H)
    const st = skyState(sun.enu)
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
    if (!stars || limit < -1.4) return
    const f = localFrame(date, site)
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
    ctx.globalAlpha = 1
  })

  return <canvas ref={ref} className="starfield" aria-hidden="true" />
}
