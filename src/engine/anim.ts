/** Small, pure helpers for scroll-driven animation. Everything is a function of scroll position. */

export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const lerpVec = (a: readonly number[], b: readonly number[], t: number) =>
  a.map((ai, i) => lerp(ai, b[i], t)) as [number, number]
export const smoothstep = (t: number) => {
  const x = clamp(t)
  return x * x * (3 - 2 * x)
}

/**
 * Progress of the transition from step `i` to step `i + 1`, given the continuous scroll
 * position `p` (p = 2 means "card 2 is centred"). The transition plays in the middle of
 * the scroll between two cards and holds still near each card, so a reader who stops on
 * a card always sees a settled diagram. Returns 0 before, 1 after, eased in between.
 */
export const trans = (p: number, i: number, hold = 0.2) =>
  smoothstep((p - i - hold) / (1 - 2 * hold))

/** 1 while card `i` is the active one, fading out towards neighbours. Handy for highlights. */
export const focus = (p: number, i: number) => clamp(1 - Math.abs(p - i) * 1.5)
