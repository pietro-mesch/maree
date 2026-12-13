/** The (deliberately simple) physics behind the tide diagrams. Units: Earth radius = 1. */

export type V = [number, number]

/** Newtonian pull at P from a body at M, scaled so that |a| = K / r². */
export function gravity(P: V, M: V, K: number): V {
  const dx = M[0] - P[0]
  const dy = M[1] - P[1]
  const r = Math.hypot(dx, dy)
  const f = K / (r * r * r)
  return [dx * f, dy * f]
}

export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1]]
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1]]
export const scale = (a: V, s: number): V => [a[0] * s, a[1] * s]
export const angle = (a: V) => Math.atan2(a[1], a[0])
export const polar = (r: number, th: number): V => [r * Math.cos(th), r * Math.sin(th)]
export const rotate = (a: V, th: number): V => polar(Math.hypot(a[0], a[1]), angle(a) + th)

/** Keep a dragged point within a ring rMin ≤ |p| ≤ rMax. */
export const clampRadius = (p: V, rMin: number, rMax: number): V => {
  const r = Math.hypot(p[0], p[1]) || 1e-9
  return scale(p, Math.min(rMax, Math.max(rMin, r)) / r)
}

/** Legendre P2: the angular shape of the tidal potential. */
export const P2 = (c: number) => (3 * c * c - 1) / 2

/**
 * The tide is (up to a constant) a "degree-2" shape: h(θ) = a·cos(2(θ − ψ)).
 * We store it as the vector (a·cos 2ψ, a·sin 2ψ), so tides from Moon and Sun just add,
 * and a spring acting on this vector makes the whole bulge slosh with inertia.
 */
export const mode = (amp: number, dir: number): V => [amp * Math.cos(2 * dir), amp * Math.sin(2 * dir)]
export const modeHeight = (c: readonly number[], th: number) => c[0] * Math.cos(2 * th) + c[1] * Math.sin(2 * th)

/** Sample a closed curve r(θ) around the origin as polygon points. */
export const ring = (r: (th: number) => number, n = 180): V[] =>
  Array.from({ length: n }, (_, i) => {
    const th = (2 * Math.PI * i) / n
    return polar(r(th), th)
  })
