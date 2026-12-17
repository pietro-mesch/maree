import { clamp, lerp, trans } from "./anim"

/**
 * Scenes whose sizes span many orders of magnitude (planets and orbits, atoms and molecules…).
 *
 * The world is described at TRUE scale as a tree of bodies: each body has a radius and an
 * offset from its parent. To show it on screen we
 *   1. "squash" every radius and parent→child distance in log space by an exponent
 *      `compress` (1 = true scale, 0.3 = very schematic). The unit length is unchanged by
 *      squashing, so pick your units so that the thing you care about is ~1.
 *   2. point a camera at it (`centre`, `span`), and clamp bodies to a minimum on-screen size.
 *
 * A list of camera "shots", one per card, is blended by scroll position with `cameraAt`.
 */

export type Vec2 = [number, number]

export interface SceneBody {
  /** Id of the body this one moves around; omit for the root. */
  parent?: string
  /** True radius in world units. */
  radius: number
  /** True offset from the parent at time t, in world units. */
  at?: (t: number) => Vec2
}

export type Scene = Record<string, SceneBody>

export interface Placed {
  /** Position after squashing, in squashed world units. */
  pos: Vec2
  /** Radius after squashing. */
  r: number
  /** Distance to the parent after squashing (0 for the root). Handy for drawing orbits. */
  orbit: number
}

/** Log-space squash: r → r^c. Keeps 1 fixed, pulls everything else towards it. */
export const squash = (r: number, c: number) => (r <= 0 ? 0 : Math.pow(r, c))

/** Place every body at time t with squash exponent c. Parents must be listed before children. */
export function placeScene(scene: Scene, t: number, c: number): Record<string, Placed> {
  const out: Record<string, Placed> = {}
  for (const [id, body] of Object.entries(scene)) {
    const base: Vec2 = body.parent ? out[body.parent].pos : [0, 0]
    const off = body.at?.(t) ?? [0, 0]
    const d = Math.hypot(off[0], off[1])
    const sd = squash(d, c)
    const k = d > 0 ? sd / d : 0
    out[id] = { pos: [base[0] + off[0] * k, base[1] + off[1] * k], r: squash(body.radius, c), orbit: sd }
  }
  return out
}

export interface Shot {
  /** Body id (or a fixed squashed-space point) to centre the camera on. */
  focus: string | Vec2
  /** Squashed world units from the centre to the top edge of the stage: the zoom. */
  span: number
  /** Squash exponent: 1 = true scale. */
  compress: number
  /**
   * Per-body size multipliers, e.g. { earth: 3, moon: 3 }. Bodies not listed use 1.
   * Only the drawn radius changes: positions and orbits stay where the model puts them.
   */
  inflate?: Partial<Record<string, number>>
  /**
   * Per-body minimum drawn radius in screen units, e.g. { moon: 0.02 }. Bodies not listed
   * use the default passed to `camera.minRadius`.
   */
  minRadius?: Partial<Record<string, number>>
}

export interface Camera {
  compress: number
  span: number
  /** Size multiplier for a body at this point of the scroll (1 if no shot inflates it). */
  inflate: (id: string) => number
  /** Minimum drawn radius for a body at this point of the scroll; `fallback` where a shot omits it. */
  minRadius: (id: string, fallback: number) => number
  /** Resolve the camera centre once the scene has been placed with `compress`. */
  centre: (placed: Record<string, Placed>) => Vec2
}

const lerpLog = (a: number, b: number, t: number) => Math.exp(lerp(Math.log(a), Math.log(b), t))

/**
 * Blend camera shots by scroll position: shot i is held while card i is centred, and the
 * camera travels to shot i+1 as the next card scrolls in (see `trans`). Zoom moves in log
 * space, and the centre moves in step with the zoom so the subject never leaves the frame.
 */
export function cameraAt(shots: Shot[], p: number): Camera {
  const n = shots.length
  const i = clamp(Math.floor(p), 0, Math.max(0, n - 2))
  const A = shots[i]
  const B = shots[Math.min(i + 1, n - 1)]
  const k = n > 1 ? trans(p, i) : 0

  const span = lerpLog(A.span, B.span, k)
  // Pan in proportion to how far the zoom has got, so we zoom out before panning
  // (or pan before zooming in) instead of losing the subject mid-way.
  const ratio = Math.abs(Math.log(B.span / A.span))
  const kc = ratio > 0.5 ? clamp((span - A.span) / (B.span - A.span)) : k

  return {
    compress: lerp(A.compress, B.compress, k),
    span,
    inflate: (id) => lerpLog(A.inflate?.[id] ?? 1, B.inflate?.[id] ?? 1, k),
    minRadius: (id, fallback) => lerpLog(A.minRadius?.[id] ?? fallback, B.minRadius?.[id] ?? fallback, k),
    centre: (placed) => {
      const a = typeof A.focus === "string" ? placed[A.focus].pos : A.focus
      const b = typeof B.focus === "string" ? placed[B.focus].pos : B.focus
      return [lerp(a[0], b[0], kc), lerp(a[1], b[1], kc)]
    },
  }
}

/**
 * World → screen for a camera. Screen units: use a Mafs viewBox of x, y ∈ [-1, 1] with
 * padding 0, so 1 is half the shorter side of the free space beside the cards. `minRadius` keeps tiny bodies visible; it is
 * the default for every body, and `radius`/`enlarged` take a per-body `min` to override it.
 */
export function makeView(centre: Vec2, span: number, minRadius = 0.012) {
  return {
    pt: (p: Vec2): Vec2 => [(p[0] - centre[0]) / span, (p[1] - centre[1]) / span],
    len: (d: number) => d / span,
    /** Drawn radius: scale size × inflate, but never below `min` (screen units). */
    radius: (r: number, inflate = 1, min = minRadius) => Math.max((r * inflate) / span, min),
    /** True when a body is drawn bigger than its scale size (inflated or at the minimum). */
    enlarged: (r: number, inflate = 1, min = minRadius) => inflate > 1.01 || (r * inflate) / span < min,
  }
}
