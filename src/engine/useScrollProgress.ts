import { RefObject, useEffect, useState } from "react"

/**
 * Continuous scroll position inside a section whose cards are each one viewport tall.
 * p = 0 when the section top reaches the viewport top (card 0 centred), p = n - 1 when the
 * last card is centred. Values are clamped to [0, n - 1].
 */
export function useScrollProgress(ref: RefObject<HTMLElement | null>, steps: number) {
  const [p, setP] = useState(0)

  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const el = ref.current
      if (!el) return
      const vh = window.innerHeight
      const raw = -el.getBoundingClientRect().top / vh
      const next = Math.min(steps - 1, Math.max(0, raw))
      setP((prev) => (Math.abs(prev - next) < 1e-4 ? prev : next))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("resize", schedule)
    return () => {
      window.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
      cancelAnimationFrame(frame)
    }
  }, [ref, steps])

  return p
}
