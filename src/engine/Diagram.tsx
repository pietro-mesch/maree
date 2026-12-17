import { ComponentProps, ReactNode, useRef } from "react"
import { Mafs } from "mafs"
import { useStageInsets } from "./stage"
import { useElementSize } from "./useElementSize"

type MafsProps = ComponentProps<typeof Mafs>
type ViewBox = NonNullable<MafsProps["viewBox"]>

/**
 * A Mafs canvas that fills its parent (Mafs needs an explicit pixel height).
 * Panning is off by default so dragging and scrolling don't fight.
 * `overlay` is plain HTML drawn on top: sliders, buttons, readouts.
 *
 * Inside a Scrolly the canvas covers the whole stage, cards included, but the `viewBox`
 * is fitted to the free space beside the cards: its centre lands in the middle of that
 * space, and the rest of the canvas shows what lies around it.
 */
export function Diagram({
  overlay,
  backdrop,
  viewBox,
  ...props
}: Omit<MafsProps, "height"> & {
  overlay?: ReactNode
  /**
   * Drawn under the diagram, filling it (e.g. a Starfield). Receives `toPx`, which maps
   * diagram coordinates to pixels in the backdrop, so it can line up with what Mafs draws.
   */
  backdrop?: (toPx: (p: [number, number]) => [number, number]) => ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const { width, height } = useElementSize(ref)
  const insets = useStageInsets()
  const sized = width > 0 && height > 0
  const vb = sized ? fitToFreeSpace(viewBox, width, height, insets.left, insets.right) : viewBox

  const toPx = ([x, y]: [number, number]): [number, number] => {
    const [x0, x1] = vb?.x ?? [-3, 3]
    const [y0, y1] = vb?.y ?? [-3, 3]
    return [((x - x0) / (x1 - x0)) * width, ((y1 - y) / (y1 - y0)) * height]
  }

  return (
    <div ref={ref} className="diagram">
      {backdrop && sized && <div className="diagram__backdrop">{backdrop(toPx)}</div>}
      {height > 0 && <Mafs pan={false} {...props} viewBox={vb} height={height} />}
      {overlay && <div className="diagram__overlay">{overlay}</div>}
    </div>
  )
}

/**
 * Turn "fit this box in the free strip [left, width - right]" into a viewBox for the whole
 * canvas: same scale as fitting the box (padding included) inside the strip, centred on
 * the strip, and with the canvas's own aspect ratio so Mafs doesn't refit it.
 */
function fitToFreeSpace(viewBox: ViewBox | undefined, width: number, height: number, left: number, right: number): ViewBox {
  const pad = viewBox?.padding ?? 0.5 // Mafs defaults
  const [x0, x1] = viewBox?.x ?? [-3, 3]
  const [y0, y1] = viewBox?.y ?? [-3, 3]
  const free = Math.max(width - left - right, 1)
  const s = Math.min(free / (x1 - x0 + 2 * pad), height / (y1 - y0 + 2 * pad)) // px per unit
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const sx = left + free / 2 // where cx lands, in px from the canvas's left edge
  return {
    x: [cx - sx / s, cx + (width - sx) / s],
    y: [cy - height / (2 * s), cy + height / (2 * s)],
    padding: 0,
  }
}
