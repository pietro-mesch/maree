import Delaunator from "delaunator"

/**
 * Terrain seen from a fixed camera, with a flat sheet of opaque water rising and falling over it.
 *
 * The trick that makes this 2D: the camera is above the water, so a bit of ground above the
 * water can never be hidden by it, and a bit below always is. What a pixel shows is then
 * decided by one number, the height of the surface the camera sees there. So the terrain is
 * described in SCREEN space: points traced over a picture, each with the height of the ground
 * it lands on. Their triangulation tiles the picture with no overlaps, so nothing needs depth
 * sorting: draw the water, then the part of every triangle above it.
 *
 * Heights are interpolated linearly across each triangle in screen space. Under perspective
 * that is slightly off, which a low-poly drawing never shows.
 */

/** A point on screen (x, y, y pointing down as in a picture) and the height z of the ground there. */
export type Pt3 = [number, number, number]

/** A traced point: x, y, height, and an optional flag: "w" wall (another material), "s" sky (not ground). */
export type TerrainVertex = [number, number, number] | [number, number, number, "w" | "s"]

export interface TerrainTriangle {
  a: number
  b: number
  c: number
  /** All three corners are walls: draw in the wall colour. */
  wall: boolean
}

export interface Terrain {
  pts: Pt3[]
  tris: TerrainTriangle[]
  /** Each edge of the kept triangles once, as a pair of point indices. */
  edges: [number, number][]
}

/**
 * Delaunay-triangulate traced points. Triangles touching a sky point are dropped: put sky points
 * above the outline of anything that pokes up past the horizon, so no triangle bridges the gap.
 */
export function buildTerrain(vertices: readonly TerrainVertex[]): Terrain {
  const pts = vertices.map((v) => [v[0], v[1], v[2]] as Pt3)
  const flag = vertices.map((v) => v[3])
  const tris: TerrainTriangle[] = []
  const edgeKeys = new Set<number>()
  const edges: [number, number][] = []
  if (vertices.length < 3) return { pts, tris, edges }

  const { triangles } = Delaunator.from(pts, (p) => p[0], (p) => p[1])
  const n = pts.length
  for (let i = 0; i < triangles.length; i += 3) {
    const corners = [triangles[i], triangles[i + 1], triangles[i + 2]]
    if (corners.some((k) => flag[k] === "s")) continue
    const [a, b, c] = corners
    tris.push({ a, b, c, wall: corners.every((k) => flag[k] === "w") })
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const key = Math.min(p, q) * n + Math.max(p, q)
      if (!edgeKeys.has(key)) {
        edgeKeys.add(key)
        edges.push([p, q])
      }
    }
  }
  return { pts, tris, edges }
}

const cross = (a: Pt3, b: Pt3, level: number): Pt3 => {
  const t = (level - a[2]) / (b[2] - a[2])
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), level]
}

/** The part of a convex polygon where z ≥ level (one pass of Sutherland–Hodgman, clipping in z). */
export function clipAbove(poly: readonly Pt3[], level: number): Pt3[] {
  const out: Pt3[] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const inA = a[2] >= level
    if (inA) out.push(a)
    if (inA !== b[2] >= level) out.push(cross(a, b, level))
  }
  return out
}

/** The part of segment a–b where z ≥ level, or null if it is all below. */
export function clipSegmentAbove(a: Pt3, b: Pt3, level: number): [Pt3, Pt3] | null {
  const inA = a[2] >= level
  const inB = b[2] >= level
  if (inA && inB) return [a, b]
  if (!inA && !inB) return null
  const m = cross(a, b, level)
  return inA ? [a, m] : [m, b]
}

/** Where the contour z = level crosses a triangle: a segment, or null. */
export function contourSegment(a: Pt3, b: Pt3, c: Pt3, level: number): [Pt3, Pt3] | null {
  const hits: Pt3[] = []
  for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
    if (p[2] >= level !== q[2] >= level) hits.push(cross(p, q, level))
  }
  return hits.length === 2 ? [hits[0], hits[1]] : null
}

const f = (x: number) => Math.round(x * 10) / 10

/** SVG path data: one closed subpath per polygon. */
export function polygonsPath(polys: readonly (readonly Pt3[])[]): string {
  let d = ""
  for (const p of polys) {
    if (p.length < 3) continue
    d += "M" + p.map((q) => f(q[0]) + " " + f(q[1])).join("L") + "Z"
  }
  return d
}

/** SVG path data: one subpath per segment. */
export function segmentsPath(segs: readonly (readonly [Pt3, Pt3])[]): string {
  let d = ""
  for (const [a, b] of segs) d += `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`
  return d
}

export interface TerrainFrame {
  /** Ground above the water but below `wetLevel`: sand the water left recently. */
  wet: string
  /** Ground above `wetLevel`. */
  dry: string
  /** Wall triangles above the water. */
  walls: string
  /** Triangle edges above the water. */
  edges: string
  /** The waterline. */
  shore: string
}

/**
 * Everything to draw for one water level, as SVG path data. `wetLevel` (≥ level, e.g. the highest
 * the water has been in the last couple of hours) splits the ground into wet and dry.
 */
export function terrainFrame({ pts, tris, edges }: Terrain, level: number, wetLevel = level): TerrainFrame {
  const wet: Pt3[][] = []
  const dry: Pt3[][] = []
  const walls: Pt3[][] = []
  const shore: [Pt3, Pt3][] = []
  for (const t of tris) {
    const tri = [pts[t.a], pts[t.b], pts[t.c]]
    if (tri.every((p) => p[2] < level)) continue
    const above = clipAbove(tri, level)
    if (t.wall) walls.push(above)
    else {
      wet.push(above) // the dry part is drawn over it
      if (wetLevel > level) dry.push(clipAbove(above, wetLevel))
    }
    const s = contourSegment(tri[0], tri[1], tri[2], level)
    if (s) shore.push(s)
  }
  if (wetLevel <= level) dry.push(...wet.splice(0))

  const edgeSegs: [Pt3, Pt3][] = []
  for (const [p, q] of edges) {
    const s = clipSegmentAbove(pts[p], pts[q], level)
    if (s) edgeSegs.push(s)
  }
  return {
    wet: polygonsPath(wet),
    dry: polygonsPath(dry),
    walls: polygonsPath(walls),
    edges: segmentsPath(edgeSegs),
    shore: segmentsPath(shore),
  }
}
