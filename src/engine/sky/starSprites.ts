import { BV_BUCKETS, bvToColour } from "./stars"

/**
 * Star dots drawn once into an atlas (a size × colour grid of soft discs) and stamped with
 * drawImage: much cheaper than building and filling an arc per star, every frame.
 */

const SIZES = 16
const R_MIN = 0.35 // CSS px
const R_MAX = 3.6
const BV = BV_BUCKETS
const SIZE_STEP = (SIZES - 1) / Math.log(R_MAX / R_MIN)

interface Atlas {
  canvas: HTMLCanvasElement
  dpr: number
  cell: number // device px
}

let atlas: Atlas | null = null

const radiusOf = (i: number) => R_MIN * Math.pow(R_MAX / R_MIN, i / (SIZES - 1))

function getAtlas(dpr: number): Atlas {
  if (atlas && atlas.dpr === dpr) return atlas
  const cell = Math.ceil((2 * R_MAX + 3) * dpr)
  const canvas = document.createElement("canvas")
  canvas.width = SIZES * cell
  canvas.height = BV.length * cell
  const ctx = canvas.getContext("2d")!
  BV.forEach((bv, j) => {
    const colour = bvToColour(bv)
    for (let i = 0; i < SIZES; i++) {
      const r = radiusOf(i) * dpr
      const cx = i * cell + cell / 2
      const cy = j * cell + cell / 2
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r + dpr)
      g.addColorStop(0, colour)
      g.addColorStop(r / (r + dpr), colour)
      g.addColorStop(1, "rgb(0 0 0 / 0)")
      ctx.fillStyle = g
      ctx.fillRect(i * cell, j * cell, cell, cell)
    }
  })
  atlas = { canvas, dpr, cell }
  return atlas
}

/**
 * Stamp a star at (x, y) in CSS px, radius `r`, colour `bucket` (an index into BV_BUCKETS:
 * `Stars.bvBucket`, or `bvBucket(bv)`). The context must be scaled by `dpr`
 * (setTransform(dpr, …)). Radii below the smallest sprite fade out instead of shrinking further.
 */
export function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, bucket: number, alpha: number, dpr: number) {
  const a = getAtlas(dpr)
  let o = alpha
  if (r < R_MIN) {
    o *= (r / R_MIN) ** 2
    r = R_MIN
  }
  if (o < 0.01) return
  const i = Math.min(SIZES - 1, Math.round(Math.log(r / R_MIN) * SIZE_STEP))
  const j = bucket
  const s = a.cell / dpr
  ctx.globalAlpha = Math.min(1, o)
  ctx.drawImage(a.canvas, i * a.cell, j * a.cell, a.cell, a.cell, x - s / 2, y - s / 2, s, s)
}
