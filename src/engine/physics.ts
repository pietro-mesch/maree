import { useEffect, useRef, useState } from "react"

/** Run `cb(dt)` every animation frame while `active` is true. dt is in seconds, capped at 100 ms (so a hidden tab coming back doesn't jump). */
export function useAnimationFrame(cb: (dt: number) => void, active = true) {
  const cbRef = useRef(cb)
  cbRef.current = cb
  useEffect(() => {
    if (!active) return
    let last = performance.now()
    let id = requestAnimationFrame(function tick(now) {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      cbRef.current(dt)
      id = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(id)
  }, [active])
}

export interface SpringOptions {
  /** Restoring strength k: higher = faster response (natural frequency √k rad/s). */
  stiffness?: number
  /** Friction c: below 2√k it overshoots and oscillates, above it creeps. */
  damping?: number
}

/**
 * A vector that chases `target` like a damped mass on a spring:
 *   x'' = k (target − x) − c x'
 * Integrated with fixed small substeps (stable for any frame rate). The loop sleeps once
 * the value has settled and wakes when the target moves, so idle pages cost nothing.
 */
export function useSpring<T extends number[]>(target: T, { stiffness = 30, damping = 4 }: SpringOptions = {}): T {
  const [value, setValue] = useState<T>(() => [...target] as T)
  const s = useRef({ x: [...target], v: target.map(() => 0), target, stiffness, damping })
  s.current.target = target
  s.current.stiffness = stiffness
  s.current.damping = damping

  const [awake, setAwake] = useState(false)
  const targetKey = target.join(",")
  useEffect(() => setAwake(true), [targetKey, stiffness, damping])

  useAnimationFrame((dt) => {
    const st = s.current
    const h = 1 / 240
    let steps = Math.max(1, Math.round(dt / h))
    while (steps--) {
      for (let i = 0; i < st.x.length; i++) {
        const a = st.stiffness * (st.target[i] - st.x[i]) - st.damping * st.v[i]
        st.v[i] += a * h // semi-implicit Euler: update v first, then x
        st.x[i] += st.v[i] * h
      }
    }
    const settled = st.x.every((xi, i) => Math.abs(xi - st.target[i]) < 1e-5 && Math.abs(st.v[i]) < 1e-5)
    if (settled) {
      st.x = [...st.target]
      st.v = st.v.map(() => 0)
      setAwake(false)
    }
    setValue([...st.x] as T)
  }, awake)

  return value
}

export interface SimClock {
  /** Sim time, in sim units. */
  t: number
  setT: (t: number | ((t: number) => number)) => void
  playing: boolean
  setPlaying: (on: boolean) => void
  toggle: () => void
  /** Sim units per real second. */
  rate: number
  setRate: (rate: number) => void
}

/**
 * A simulation clock: advances by `rate` sim units per real second while playing and `active`
 * (pass `useInView(ref)` to pause it off screen). Starts at `start`, playing if `playing`.
 * Pair it with `PlayButton` and a rate control.
 */
export function useSimClock({ start = 0, rate = 1, playing = true, active = true } = {}): SimClock {
  const [t, setT] = useState(start)
  const [on, setOn] = useState(playing)
  const [r, setR] = useState(rate)
  useAnimationFrame((dt) => setT((x) => x + dt * r), on && active)
  return { t, setT, playing: on, setPlaying: setOn, toggle: () => setOn((p) => !p), rate: r, setRate: setR }
}
