import { ComponentProps, ReactNode, useRef } from "react"
import { Mafs } from "mafs"
import { useElementSize } from "./useElementSize"

type MafsProps = ComponentProps<typeof Mafs>

/**
 * A Mafs canvas that fills its parent (Mafs needs an explicit pixel height).
 * Panning is off by default so dragging and scrolling don't fight.
 * `overlay` is plain HTML drawn on top: sliders, buttons, readouts.
 */
export function Diagram({ overlay, ...props }: Omit<MafsProps, "height"> & { overlay?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const { height } = useElementSize(ref)
  return (
    <div ref={ref} className="diagram">
      {height > 0 && <Mafs pan={false} {...props} height={height} />}
      {overlay && <div className="diagram__overlay">{overlay}</div>}
    </div>
  )
}
