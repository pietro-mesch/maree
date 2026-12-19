import { clamp, lerp, trans } from "./anim"
import { DEG } from "./math"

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
 * A shot can also ride along with a rotating system (see `Frame`): the bodies stay still and
 * the starfield turns instead.
 */

export type Vec2 = [number, number]

export interface SceneBody {
  /** Id of the body this one moves around; omit for the root. */
  parent?: string
  /** True radius in world units. */
  radius: number
  /**
   * Optional mass, any unit as long as the scene is consistent. With masses, a body and its
   * satellites orbit their shared barycentre (the Earth wobbles around the Earth–Moon
   * barycentre); without, satellites orbit the body's centre.
   */
  mass?: number
  /**
   * True offset at time t, in world units, from the parent body to the barycentre of this
   * body and its satellites (for the Earth: to the Earth–Moon barycentre; for a body with
   * no massive satellites, simply to the body).
   */
  at?: (t: number) => Vec2
  /**
   * Time for one orbit, in the same unit as t. With it, `camera.orbitPath` can trace the real
   * path (an ellipse, or whatever `at` does); without, draw a circle of radius `orbit`.
   */
  period?: number
}

export type Scene = Record<string, SceneBody>

export interface Placed {
  /** Position after squashing, in squashed world units. */
  pos: Vec2
  /** Radius after squashing. */
  r: number
  /** Barycentre of this body and its satellites (= pos when it has none with mass). */
  system: Vec2
  /** What `system` orbits: the parent's system barycentre (for the root, itself). */
  orbitCentre: Vec2
  /** Radius of that orbit, squashed (0 for the root). Handy for drawing orbits. */
  orbit: number
}

/** Log-space squash: r → r^c. Keeps 1 fixed, pulls everything else towards it. */
export const squash = (r: number, c: number) => (r <= 0 ? 0 : Math.pow(r, c))

const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]]
const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]]

/**
 * Place every body at time t with squash exponent c. Parents must be listed before children.
 * Offsets are squashed first and barycentres found afterwards, so a barycentre always sits
 * on the line between the squashed bodies in the true mass ratio.
 */
export function placeScene(scene: Scene, t: number, c: number, cs = c): Record<string, Placed> {
  const ids = Object.keys(scene)
  const kids: Record<string, string[]> = {}
  for (const id of ids) {
    const p = scene[id].parent
    if (p) (kids[p] ??= []).push(id)
  }
  // Mass of each body together with everything orbiting it.
  const total: Record<string, number> = {}
  for (const id of [...ids].reverse()) {
    total[id] = (scene[id].mass ?? 0) + (kids[id] ?? []).reduce((s, k) => s + total[k], 0)
  }
  // Squashed offsets, parent body → child's system barycentre.
  const off: Record<string, Vec2> = {}
  for (const id of ids) {
    const v = scene[id].at?.(t) ?? [0, 0]
    const d = Math.hypot(v[0], v[1])
    const k = d > 0 ? squash(d, c) / d : 0
    off[id] = [v[0] * k, v[1] * k]
  }

  const out: Record<string, Placed> = {}
  for (const id of ids) {
    const parent = scene[id].parent
    const system: Vec2 = parent ? add(out[parent].pos, off[id]) : [0, 0]
    // Put the body where its satellites balance it around `system`.
    let shift: Vec2 = [0, 0]
    if (total[id] > 0) {
      for (const k of kids[id] ?? []) {
        shift = add(shift, [(off[k][0] * total[k]) / total[id], (off[k][1] * total[k]) / total[id]])
      }
    }
    const orbitCentre = parent ? out[parent].system : system
    const rel = sub(system, orbitCentre)
    out[id] = {
      pos: sub(system, shift),
      r: squash(scene[id].radius, cs),
      system,
      orbitCentre,
      orbit: Math.hypot(rel[0], rel[1]),
    }
  }
  return out
}

/**
 * A reference frame for a shot.
 *   origin      body id, meaning the barycentre of that body and its satellites ("earth" →
 *               the Earth–Moon barycentre, "sun" → the whole system's), or a point.
 *               Defaults to the shot's focus. The starfield turns around it.
 *   rotateWith  body id: the frame turns with that body's orbit, so the body stays put at
 *               `direction` from what it orbits. Omit for a frame fixed to the stars.
 *   direction   degrees, anticlockwise from the right; default 0.
 */
export interface Frame {
  origin?: string | Vec2
  rotateWith?: string
  direction?: number
}

/** A placed scene seen in the camera's frame. */
export interface World {
  bodies: Record<string, Placed>
  /** The frame's origin (in the frame's own coordinates, so it doesn't move with the rotation). */
  origin: Vec2
  /** How far the frame has turned the scene, radians anticlockwise. Turn the starfield by this. */
  angle: number
}

/** Wrap an angle to (−π, π]. */
const wrap = (a: number) => a - 2 * Math.PI * Math.ceil((a - Math.PI) / (2 * Math.PI))

function rotateAbout(p: Vec2, o: Vec2, cos: number, sin: number): Vec2 {
  const x = p[0] - o[0]
  const y = p[1] - o[1]
  return [o[0] + x * cos - y * sin, o[1] + x * sin + y * cos]
}

/** Origin and rotation of a shot's frame for an already placed scene. */
function frameOf(shot: Shot, placed: Record<string, Placed>): { origin: Vec2; angle: number } {
  const f = shot.frame ?? {}
  const o = f.origin ?? shot.focus
  const origin = typeof o !== "string" ? o : f.origin ? placed[o].system : placed[o].pos
  let angle = 0
  if (f.rotateWith) {
    const b = placed[f.rotateWith]
    const theta = Math.atan2(b.system[1] - b.orbitCentre[1], b.system[0] - b.orbitCentre[0])
    angle = (f.direction ?? 0) * DEG - theta
  }
  return { origin, angle }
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
  /** Reference frame; omit for one fixed to the stars and centred on the focus. */
  frame?: Frame
  /**
   * Squash exponent for body radii only; default: the same as `compress`. 1 keeps the true
   * proportions between bodies while distances stay squashed.
   */
  sizes?: number
  /** Per-body opacity (body and label), 0–1, e.g. { moon: 0 } to hide it. Missing = 1. */
  opacity?: Partial<Record<string, number>>
  /** Per-body opacity of its orbit path, 0–1. Missing = 1. */
  orbitOpacity?: Partial<Record<string, number>>
}

export interface Camera {
  compress: number
  span: number
  /** Size multiplier for a body at this point of the scroll (1 if no shot inflates it). */
  inflate: (id: string) => number
  /** Squash exponent for radii at this point of the scroll. */
  sizes: number
  /** Opacity of a body and of its orbit at this point of the scroll (blended linearly). */
  opacity: (id: string) => number
  orbitOpacity: (id: string) => number
  /** Minimum drawn radius for a body at this point of the scroll; `fallback` where a shot omits it. */
  minRadius: (id: string, fallback: number) => number
  /**
   * Place the scene at time t (squashed with `compress`) and view it in the blended frame:
   * positions are turned about the frame's origin by its angle.
   */
  place: (scene: Scene, t: number) => World
  /** Resolve the camera centre from placed bodies (use `world.bodies`). */
  centre: (placed: Record<string, Placed>) => Vec2
  /**
   * The path of a body's system around what it orbits over one `period` centred on t, as seen
   * in `world` (the result of `place` at the same t): it passes through the body, and is
   * squashed and turned exactly like the bodies. Null for the root or a body with no period.
   */
  orbitPath: (scene: Scene, id: string, t: number, world: World, samples?: number) => Vec2[] | null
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

  const compress = lerp(A.compress, B.compress, k)
  const sizes = lerp(A.sizes ?? A.compress, B.sizes ?? B.compress, k)

  const place = (scene: Scene, t: number): World => {
    const raw = placeScene(scene, t, compress, sizes)
    const fa = frameOf(A, raw)
    const fb = frameOf(B, raw)
    // Origins blend in a straight line; rotations along the shorter way round.
    const origin: Vec2 = [lerp(fa.origin[0], fb.origin[0], k), lerp(fa.origin[1], fb.origin[1], k)]
    const angle = fa.angle + k * wrap(fb.angle - fa.angle)
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const bodies: Record<string, Placed> = {}
    for (const [id, b] of Object.entries(raw)) {
      bodies[id] = {
        ...b,
        pos: rotateAbout(b.pos, origin, cos, sin),
        system: rotateAbout(b.system, origin, cos, sin),
        orbitCentre: rotateAbout(b.orbitCentre, origin, cos, sin),
      }
    }
    return { bodies, origin, angle }
  }

  const orbitPath = (scene: Scene, id: string, t: number, world: World, samples = 128): Vec2[] | null => {
    const period = scene[id].period
    if (!period || !scene[id].parent) return null
    const cos = Math.cos(world.angle)
    const sin = Math.sin(world.angle)
    const [cx, cy] = world.bodies[id].orbitCentre
    const us: number[] = []
    const rel: Vec2[] = []
    for (let s = 0; s <= samples; s++) {
      // Samples bunch up around t (4x denser than even spacing; 2.5x sparser on the far
      // side), so the stretch near the body stays smooth even when the orbit is far bigger
      // than the screen.
      const u = (2 * s) / samples - 1
      const b = placeScene(scene, t + (period / 2) * (0.25 * u + 0.75 * u * u * u), compress, sizes)[id]
      us.push(u)
      rel.push(sub(b.system, b.orbitCentre))
    }
    // A real orbit doesn't quite close (the Moon's drifts by ~2% of its radius in a month).
    // Spread the gap over the far side so the drawn orbit closes; near the body (u ≈ 0)
    // nothing moves.
    const [gx, gy] = sub(rel[samples], rel[0])
    return rel.map(([x, y], i) => {
      const w = (us[i] * us[i] * us[i]) / 2
      x -= gx * w
      y -= gy * w
      return [cx + x * cos - y * sin, cy + x * sin + y * cos]
    })
  }

  return {
    compress,
    sizes,
    orbitPath,
    opacity: (id) => lerp(A.opacity?.[id] ?? 1, B.opacity?.[id] ?? 1, k),
    orbitOpacity: (id) => lerp(A.orbitOpacity?.[id] ?? 1, B.orbitOpacity?.[id] ?? 1, k),
    span,
    place,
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
