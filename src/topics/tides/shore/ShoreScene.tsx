import { useId, useMemo } from "react"
import { buildTerrain, terrainFrame, type Terrain, type TerrainVertex } from "../../../engine"
import { colors } from "../theme"

/** A shore traced over a reference photo: see engine/terrain.ts and the editor (#/shore-editor). */
export interface ShoreMeshFile {
  /** The photo it was traced over, under reference/ (gitignored, dev only). */
  image: string
  width: number
  height: number
  /** Screen y of the horizon: sky above, sea below. */
  horizon: number
  /** Polygons always above the water (a distant coast), drawn over the sea. */
  backdrop?: [number, number][][]
  note?: string
  vertices: TerrainVertex[]
}

export function useTerrain(mesh: ShoreMeshFile): Terrain {
  return useMemo(() => buildTerrain(mesh.vertices), [mesh])
}

/**
 * The shore at one water level, drawn in the photo's pixel coordinates (wrap it in a transform
 * to place it). `wetLevel` ≥ `level` darkens the sand the water has just left.
 */
export function ShoreScene({
  mesh,
  terrain,
  level,
  wetLevel = level,
  edgeWidth = 1,
  wireframe = false,
}: {
  mesh: ShoreMeshFile
  terrain: Terrain
  level: number
  wetLevel?: number
  /** Edge and waterline widths in screen px (strokes don't scale with the drawing). */
  edgeWidth?: number
  /** Draw the triangle edges (the editor does; the finished drawing doesn't). */
  wireframe?: boolean
}) {
  const id = useId()
  const { width: W, height: H, horizon } = mesh
  const frame = terrainFrame(terrain, level, wetLevel)
  const thin = { vectorEffect: "non-scaling-stroke" as const, strokeLinecap: "round" as const, strokeLinejoin: "round" as const }

  return (
    <g>
      <defs>
        <clipPath id={id + "clip"}>
          <rect width={W} height={H} rx={10} />
        </clipPath>
        <linearGradient id={id + "sea"} x1={0} y1={horizon} x2={0} y2={H} gradientUnits="userSpaceOnUse">
          <stop offset={0} stopColor={colors.seaFar} />
          <stop offset={1} stopColor={colors.sea} />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${id}clip)`}>
        <rect width={W} height={horizon} fill={colors.sky} />
        <rect y={horizon} width={W} height={H - horizon} fill={`url(#${id}sea)`} />
        {mesh.backdrop?.map((poly, i) => (
          <polygon key={i} points={poly.join(" ")} fill={colors.wall} {...(wireframe && { stroke: colors.edge, strokeWidth: edgeWidth, strokeOpacity: 0.75, ...thin })} />
        ))}
        <path d={frame.wet} fill={colors.wetSand} />
        <path d={frame.dry} fill={colors.sand} />
        {/* walls get a hairline of their own colour, hiding the seam where they meet the sand */}
        <path d={frame.walls} fill={colors.wall} stroke={colors.wall} strokeWidth={0.75} {...thin} />
        {wireframe && <path d={frame.edges} fill="none" stroke={colors.edge} strokeWidth={edgeWidth} strokeOpacity={0.75} {...thin} />}
        <path d={frame.shore} fill="none" stroke={colors.foam} strokeWidth={edgeWidth * 4} strokeOpacity={0.35} {...thin} />
        <path d={frame.shore} fill="none" stroke={colors.foam} strokeWidth={edgeWidth * 1.6} {...thin} />
      </g>
    </g>
  )
}
