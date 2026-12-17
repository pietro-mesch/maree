import { useLayoutEffect, useRef } from "react"
import { useElementSize } from "../useElementSize"
import { Stars, starLook } from "./stars"

interface StarfieldProps {
  stars: Stars
  /** Pixel position (in the backdrop) where the sky's pole sits: the centre of rotation. */
  pivot: [number, number]
  /** Rotation of the sky, radians, anticlockwise. Use the frame angle from `cam.place`. */
  angle?: number
  /** Degrees of sky from the pivot to the edge of the shorter half-side of the backdrop. */
  field?: number
  /** Draw only the N brightest stars of the whole sky (the data is sorted brightest first). */
  maxStars?: number
  /** Multipliers for dot size and opacity. */
  size?: number
  brightness?: number
}

/**
 * The real sky behind a top-down view of the ecliptic plane. Projection: azimuthal
 * equidistant centred on the SOUTH ecliptic pole (looking down on the orbits from the north,
 * the stars behind them are the southern ones). Screen angle = ecliptic longitude + angle,
 * anticlockwise, so the sky is not mirrored relative to the orbits. Fills its parent; use it
 * as a Diagram `backdrop`.
 */
export function Starfield({ stars, pivot, angle = 0, field = 35, maxStars = 3000, size = 1, brightness = 1 }: StarfieldProps) {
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

    const pxPerRad = Math.min(width, height) / 2 / (field * (Math.PI / 180))
    const [px, py] = pivot
    const n = Math.min(maxStars, stars.count)
    for (let i = 0; i < n; i++) {
      const rho = (stars.lat[i] + Math.PI / 2) * pxPerRad // angular distance from the south pole
      const th = stars.lon[i] + angle
      const x = px + rho * Math.cos(th)
      const y = py - rho * Math.sin(th) // screen y points down
      if (x < -4 || y < -4 || x > width + 4 || y > height + 4) continue
      const { r, alpha } = starLook(stars.mag[i], stars.limit, size, brightness)
      ctx.globalAlpha = alpha
      ctx.fillStyle = stars.colour[i]
      ctx.beginPath()
      ctx.arc(x, y, r, 0, 2 * Math.PI)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }, [stars, pivot[0], pivot[1], angle, field, maxStars, size, brightness, width, height]) // pivot by value: callers pass a fresh array each render

  return <canvas ref={ref} className="starfield" aria-hidden="true" />
}
