import { useEffect, useState } from "react"

/**
 * useState kept in the tab's sessionStorage under `key`, so it survives the page reloading
 * (the dev server may reload it when an editor saves). A stored value that fails `valid`
 * (by default: not the same type as `initial`) is ignored.
 */
export function useSessionState<T>(key: string, initial: T, valid: (v: unknown) => boolean = (v) => typeof v === typeof initial) {
  const [value, setValue] = useState<T>(() => {
    try {
      const v: unknown = JSON.parse(sessionStorage.getItem(key) ?? "null")
      return v !== null && valid(v) ? (v as T) : initial
    } catch {
      return initial
    }
  })
  useEffect(() => sessionStorage.setItem(key, JSON.stringify(value)), [key, value])
  return [value, setValue] as const
}
