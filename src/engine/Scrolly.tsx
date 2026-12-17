import { CSSProperties, ReactNode, useLayoutEffect, useRef, useState } from "react"
import { focus } from "./anim"
import { StageInsets, StageInsetsContext } from "./stage"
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
  /** Cards on the right instead of the left (desktop layout). The stage always fills the viewport. */
  stageLeft?: boolean
  id?: string
}

/**
 * A scrollytelling section: the stage is pinned and fills the viewport, and text cards
 * scroll past in front of it. The stage content is centred in the free space beside the
 * cards (see `useCardInsets`).
 * The stage receives `p` and should draw itself purely from it (see `trans` in anim.ts),
 * so scrolling backwards, jumping into the middle, and scrubbing all just work.
 */
export function Scrolly({ steps, children, stageLeft, id }: ScrollyProps) {
  const ref = useRef<HTMLElement>(null)
  const cardsRef = useRef<HTMLDivElement>(null)
  const p = useScrollProgress(ref, steps.length)
  const step = Math.round(p)
  const insets = useCardInsets(cardsRef, steps.length)

  // On the section, so both the stage and the card column can use them.
  const insetVars = {
    "--inset-left": `${insets.left}px`,
    "--inset-right": `${insets.right}px`,
  } as CSSProperties

  return (
    <section ref={ref} id={id} className={"scrolly" + (stageLeft ? " scrolly--left" : "")} style={insetVars}>
      <div className="scrolly__stage">
        <StageInsetsContext.Provider value={insets}>{children({ p, step })}</StageInsetsContext.Provider>
      </div>
      <div ref={cardsRef} className="scrolly__cards">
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

/**
 * Measure the column the cards occupy (the widest extent over all cards, so the centre
 * doesn't move from card to card) and return how much of each side of the stage it covers.
 * When the cards leave no clear side column (e.g. they float along the bottom on a narrow
 * upright screen), nothing is inset.
 */
function useCardInsets(cardsRef: React.RefObject<HTMLDivElement | null>, count: number): StageInsets {
  const [insets, setInsets] = useState<StageInsets>({ left: 0, right: 0 })

  useLayoutEffect(() => {
    const box = cardsRef.current
    if (!box) return
    const cards = [...box.querySelectorAll<HTMLElement>(".scrolly__card")]

    const measure = () => {
      const b = box.getBoundingClientRect()
      const W = b.width
      let lo = W
      let hi = 0
      for (const c of cards) {
        const r = c.getBoundingClientRect()
        lo = Math.min(lo, r.left - b.left)
        hi = Math.max(hi, r.right - b.left)
      }
      const freeLeft = lo
      const freeRight = W - hi
      let next: StageInsets = { left: 0, right: 0 }
      if (cards.length && Math.max(freeLeft, freeRight) >= 0.4 * W) {
        next = freeRight >= freeLeft ? { left: Math.round(hi), right: 0 } : { left: 0, right: Math.round(W - lo) }
      }
      setInsets((s) => (s.left === next.left && s.right === next.right ? s : next))
    }

    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    cards.forEach((c) => ro.observe(c))
    document.fonts?.ready.then(measure)
    return () => ro.disconnect()
  }, [cardsRef, count])

  return insets
}
