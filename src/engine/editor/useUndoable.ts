import { useCallback, useState } from "react"

/**
 * A value with undo. `set(next)` records the old value first; `set(next, false)` doesn't (for
 * the steps of one gesture after its first). `reset(v)` replaces the value and forgets the
 * history: use it when the value is reloaded from elsewhere, so undo can't bring back a state
 * that no longer belongs to this file.
 */
export function useUndoable<T>(initial: T, limit = 100) {
  const [s, setS] = useState({ value: initial, past: [] as T[] })
  const set = useCallback((next: T | ((v: T) => T), snapshot = true) => {
    setS((s) => {
      const value = typeof next === "function" ? (next as (v: T) => T)(s.value) : next
      return { value, past: snapshot ? [...s.past.slice(-limit), s.value] : s.past }
    })
  }, [limit])
  const undo = useCallback(() => setS((s) => (s.past.length ? { value: s.past[s.past.length - 1], past: s.past.slice(0, -1) } : s)), [])
  const reset = useCallback((value: T) => setS({ value, past: [] }), [])
  return { value: s.value, set, undo, reset, canUndo: s.past.length > 0 }
}
