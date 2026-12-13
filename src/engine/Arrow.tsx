import { ComponentProps } from "react"
import { Vector } from "mafs"

/**
 * A Mafs Vector whose `opacity` also fades the arrowhead (Mafs only fades the line),
 * and which isn't rendered at all when invisible.
 */
export function Arrow({ opacity = 1, ...props }: ComponentProps<typeof Vector>) {
  if (opacity < 0.005) return null
  return <Vector {...props} svgLineProps={{ ...props.svgLineProps, style: { opacity, ...props.svgLineProps?.style } }} />
}
