import { PointerEvent, useId, useRef } from "react"

export interface TimeStripProps {
  /** Now, in the same units as `span`: the strip is centred on it. */
  t: number
  /** How much time the strip shows. */
  span: number
  /** The series to draw, and its range (bottom, top). */
  value: (t: number) => number
  range: [number, number]
  /** Sampling step of the series, in time units. */
  step?: number
  /** Optional band behind the curve, 0–1 (e.g. daylight), sampled every `shadeStep`. */
  shade?: (t: number) => number
  shadeStep?: number
  colours: { fill: string; line: string; shade?: string; now?: string }
  width?: number
  height?: number
  /** Accessible description. */
  title?: string
  /** Called with the time to move by while the strip is dragged. */
  onScrub?: (dt: number) => void
}

/**
 * A small time series around now, filled below the curve, with a marker at now: drag it to
 * move through time. Samples sit on a grid fixed in time, so the curve slides instead of
 * shimmering. The optional `shade` is one horizontal gradient, so there are no seams.
 */
export function TimeStrip({
  t, span, value, range, step = span / 72, shade, shadeStep = step / 2, colours,
  width = 220, height = 44, title, onScrub,
}: TimeStripProps) {
  const id = useId()
  const drag = useRef<number | null>(null)
  const x = (h: number) => ((h - t) / span + 0.5) * width
  const y = (v: number) => height - ((v - range[0]) / (range[1] - range[0])) * height
  const h0 = Math.floor((t - span / 2) / step) * step
  const path: string[] = []
  for (let h = h0; h <= h0 + span + step; h += step) path.push(`${x(h).toFixed(1)},${y(value(h)).toFixed(1)}`)
  const bands: { x: number; a: number }[] = []
  if (shade) {
    const s0 = Math.floor((t - span / 2) / shadeStep) * shadeStep
    for (let h = s0; h <= s0 + span + shadeStep; h += shadeStep) bands.push({ x: x(h), a: shade(h) })
  }

  const down = (e: PointerEvent<SVGSVGElement>) => {
    drag.current = e.clientX
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (drag.current == null || !onScrub) return
    onScrub((-(e.clientX - drag.current) / width) * span)
    drag.current = e.clientX
  }
  const up = () => (drag.current = null)
  const now = colours.now ?? "var(--fg)"

  return (
    <svg width={width} height={height} style={{ cursor: onScrub ? "ew-resize" : undefined, touchAction: "none", overflow: "hidden" }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {title && <title>{title}</title>}
      {shade && (
        <>
          <defs>
            <linearGradient id={id + "shade"} gradientUnits="userSpaceOnUse" x1={0} x2={width} y1={0} y2={0}>
              {bands.map((b, i) => (
                <stop key={i} offset={b.x / width} stopColor={colours.shade ?? colours.line} stopOpacity={b.a} />
              ))}
            </linearGradient>
          </defs>
          <rect width={width} height={height} fill={`url(#${id}shade)`} />
        </>
      )}
      <polygon points={`0,${height} ${path.join(" ")} ${width},${height}`} fill={colours.fill} fillOpacity={0.6} />
      <polyline points={path.join(" ")} fill="none" stroke={colours.line} strokeWidth={1.5} />
      <line x1={width / 2} x2={width / 2} y1={0} y2={height} stroke={now} strokeWidth={1} />
      <circle cx={width / 2} cy={y(value(t))} r={3} fill={now} />
    </svg>
  )
}
