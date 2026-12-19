import { useCallback, useState } from "react"

/** SHA-1 of a value's JSON, hex: the version tag for `useSaveGuard` (the server hashes the same way). */
export async function hashJson(value: unknown) {
  const bytes = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(JSON.stringify(value)))
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

/**
 * Saving to a dev-server endpoint without overwriting newer work. `base` is the content as
 * this tab last loaded or saved it; each save sends its hash as `If-Match`, and the server
 * refuses with 412 if the file on disk no longer matches (another tab or window saved
 * meanwhile). After a successful save, `base` becomes what was saved.
 */
export function useSaveGuard<T>(endpoint: string, loaded: T) {
  const [base, setBase] = useState(loaded)
  const save = useCallback(async (body: unknown, saved: T) => {
    const r = await fetch(endpoint, { method: "POST", headers: { "If-Match": `"${await hashJson(base)}"` }, body: JSON.stringify(body) })
    if (r.ok) setBase(saved)
    return r
  }, [endpoint, base])
  return { base, setBase, save }
}
