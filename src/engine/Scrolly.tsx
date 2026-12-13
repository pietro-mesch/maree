import { ReactNode, useRef } from "react"
import { focus } from "./anim"
import { useScrollProgress } from "./useScrollProgress"

export interface ScrollState {
  /** Continuous position: 0 = first card centred, n-1 = last card centred. */
  p: number
  /** Index of the card nearest the centre of the screen. */
  step: number
}

interface ScrollyProps {
  /** One entry per card. Each card is one screen of scrolling. */
  steps: ReactNode[]
  /** The pinned stage. Re-rendered on every scroll frame with the current position. */
  children: (s: ScrollState) => ReactNode
  /** Put the stage on the left instead of the right (desktop layout). */
  stageLeft?: boolean
  id?: string
}

/**
 * A scrollytelling section: text cards scroll past while the stage stays pinned.
 * The stage receives `p` and should draw itself purely from it (see `trans` in anim.ts),
 * so scrolling backwards, jumping into the middle, and scrubbing all just work.
 */
export function Scrolly({ steps, children, stageLeft, id }: ScrollyProps) {
  const ref = useRef<HTMLElement>(null)
  const p = useScrollProgress(ref, steps.length)
  const step = Math.round(p)

  return (
    <section ref={ref} id={id} className={"scrolly" + (stageLeft ? " scrolly--left" : "")}>
      <div className="scrolly__stage">{children({ p, step })}</div>
      <div className="scrolly__cards">
        {steps.map((content, i) => (
          <div className="scrolly__slot" key={i}>
            <div
              className={"scrolly__card" + (i === step ? " is-active" : "")}
              style={{ opacity: 0.25 + 0.75 * focus(p, i) }}
            >
              {content}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
