import { memo, useId, useMemo } from "react"
import { buildTerrain, dayNightPalette, terrainFrame, type Terrain, type TerrainVertex } from "../../../engine"
import { colors } from "../theme"

/** A shore traced over a reference photo: see engine/terrain.ts and the editor (#/shore-editor). */
export interface ShoreMeshFile {
  /** The photo it was traced over, under reference/ (gitignored, dev only). */
  image: string
  width: number
  height: number
  /** Screen y of the horizon: sky above, sea below. */
  horizon: number
  /** Flat shapes the water never reaches, each in its own colour, in drawing order. */
  layers?: ShoreLayer[]
  note?: string
  /** The tide terrain: the ground the water comes and goes over. */
  vertices: TerrainVertex[]
}

/**
 * A flat shape the water never reaches (the far coast, a fort, trees), drawn over the photo's
 * pixels in one colour. Being always above the water, it needs no heights: it is drawn over
 * the tide terrain like a paper cut-out (or behind it, for a distant coast).
 */
export interface ShoreLayer {
  name: string
  /** Colours by day and by night: the scene fades between them with the light. */
  day: string
  night: string
  /** Drawn behind the tide terrain, just over the sea; otherwise over it. */
  behind?: boolean
  /** Outlines in photo px. Where they overlap, the overlap is a hole. */
  polygons: [number, number][][]
}

/** The colours a shore is drawn in (they change with the time of day). */
export interface ShorePalette {
  sky: string
  sea: string
  seaFar: string
  sand: string
  wetSand: string
  edge: string
  foam: string
}

export const dayPalette: ShorePalette = {
  sky: colors.sky, sea: colors.sea, seaFar: colors.seaFar, sand: colors.sand,
  wetSand: colors.wetSand, edge: colors.edge, foam: colors.foam,
}

/** Sunrise and sunset light on the land: its colour, and how much it warms (see dayNightPalette). */
export const SUNSET_LIGHT = { colour: colors.sunset, amount: 0.22 }

/** The layers' colours for a Sun `sunAlt` degrees up: day fading to night, warmed at sunrise and sunset. */
export function layerColours(layers: readonly ShoreLayer[], sunAlt: number): string[] {
  const day: Record<string, string> = {}
  const night: Record<string, string> = {}
  layers.forEach((l, i) => {
    day[i] = l.day
    night[i] = l.night
  })
  const lit = dayNightPalette(day, night, sunAlt, { warm: { ...SUNSET_LIGHT, keys: Object.keys(day) } })
  return layers.map((_, i) => lit[i])
}

export function useTerrain(mesh: ShoreMeshFile): Terrain {
  return useMemo(() => buildTerrain(mesh.vertices), [mesh])
}

/**
 * The shore at one water level, drawn in the photo's pixel coordinates (wrap it in a transform
 * to place it). `wetLevel` ≥ `level` darkens the sand the water has just left. No sky: draw
 * your own behind it. The sea fills `area`, a rectangle in photo px that may reach far beyond
 * the photo; the land stays where it was traced.
 */
export function ShoreScene({
  mesh,
  terrain,
  level,
  wetLevel = level,
  edgeWidth = 1,
  wireframe = false,
  palette = dayPalette,
  layerColours: lit,
  area,
}: {
  mesh: ShoreMeshFile
  terrain: Terrain
  level: number
  wetLevel?: number
  /** Edge and waterline widths in screen px (strokes don't scale with the drawing). */
  edgeWidth?: number
  /** Draw the triangle edges (the editor does; the finished drawing doesn't). */
  wireframe?: boolean
  palette?: ShorePalette
  /** The layers' colours, in order (by default their day colours). */
  layerColours?: readonly string[]
  area: { x: [number, number]; y: [number, number] }
}) {
  const id = useId()
  const { height: H, horizon } = mesh
  const frame = terrainFrame(terrain, level, wetLevel)
  const colors = palette
  const sea = { x: area.x[0], w: area.x[1] - area.x[0], h: area.y[1] - horizon }
  const layers = mesh.layers ?? []
  const outline = wireframe ? { stroke: colors.edge, strokeWidth: edgeWidth, strokeOpacity: 0.75 } : undefined
  const drawLayers = (behind: boolean) =>
    layers.map((l, i) => !l.behind === !behind && <Layer key={i} polygons={l.polygons} fill={lit?.[i] ?? l.day} outline={outline} />)

  return (
    <g>
      <defs>
        <linearGradient id={id + "sea"} x1={0} y1={horizon} x2={0} y2={horizon + Math.min(sea.h, H - horizon)} gradientUnits="userSpaceOnUse">
          <stop offset={0} stopColor={colors.seaFar} />
          <stop offset={1} stopColor={colors.sea} />
        </linearGradient>
      </defs>
      <rect x={sea.x} y={horizon} width={sea.w} height={sea.h} fill={`url(#${id}sea)`} />
      {drawLayers(true)}
      <path d={frame.wet} fill={colors.wetSand} />
      <path d={frame.dry} fill={colors.sand} />
      {wireframe && <path d={frame.edges} fill="none" stroke={colors.edge} strokeWidth={edgeWidth} strokeOpacity={0.75} {...thin} />}
      <path d={frame.shore} fill="none" stroke={colors.foam} strokeWidth={edgeWidth * 4} strokeOpacity={0.35} {...thin} />
      <path d={frame.shore} fill="none" stroke={colors.foam} strokeWidth={edgeWidth * 1.6} {...thin} />
      {drawLayers(false)}
    </g>
  )
}

const thin = { vectorEffect: "non-scaling-stroke" as const, strokeLinecap: "round" as const, strokeLinejoin: "round" as const }

/** One layer. Its shape never changes, so its path is built once; only its colour follows the light. */
const Layer = memo(function Layer({ polygons, fill, outline }: {
  polygons: [number, number][][]
  fill: string
  outline?: { stroke: string; strokeWidth: number; strokeOpacity: number }
}) {
  const d = useMemo(() => polygons.filter((p) => p.length >= 3).map((p) => "M" + p.join("L") + "Z").join(""), [polygons])
  return <path d={d} fill={fill} fillRule="evenodd" {...(outline && { ...outline, ...thin })} />
})
