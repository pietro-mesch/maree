import { ReactNode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

/**
 * Citations: numbered markers in the text ("[1]") that show the full reference in a floating
 * card on hover (tap on touch screens, focus with the keyboard), plus the numbered list for
 * the end of the page.
 *
 *   // topics/<slug>/references.ts
 *   export const refs = defineReferences({
 *     galileo: { author: "Galileo Galilei", title: "Dialogo…", year: 1632 },
 *   })
 *
 *   <p>Prende una cantonata <Cite r={refs.galileo} />.</p>
 *   …
 *   <References refs={refs} title="Fonti" />
 *
 * Numbers follow the order the references are listed in, so the list at the end and the
 * markers always agree.
 */

export interface Reference {
  author?: ReactNode
  title: ReactNode
  year?: ReactNode
  /** Where it appeared: book, journal, edition, chapter, pages… */
  source?: ReactNode
  url?: string
  /** A comment shown under the reference. */
  note?: ReactNode
}

export interface NumberedReference extends Reference {
  key: string
  /** 1-based number shown in the text and in the list. */
  n: number
}

/** Number references in the order listed. Use non-numeric keys (JavaScript sorts those first). */
export function defineReferences<K extends string>(list: Record<K, Reference>): Record<K, NumberedReference> {
  const out = {} as Record<K, NumberedReference>
  Object.entries<Reference>(list).forEach(([key, r], i) => {
    out[key as K] = { ...r, key, n: i + 1 }
  })
  return out
}

/** The reference as text: Author (year). Title. Source. link */
function ReferenceBody({ r }: { r: Reference }) {
  return (
    <>
      {r.author && (
        <>
          {r.author}
          {r.year != null && <> ({r.year})</>}.{" "}
        </>
      )}
      <cite>{r.title}</cite>
      {!r.author && r.year != null && <> ({r.year})</>}
      {r.source && <>. {r.source}</>}.
      {r.url && (
        <>
          {" "}
          <a href={r.url} target="_blank" rel="noreferrer">
            {r.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
          </a>
        </>
      )}
      {r.note && <div className="ref__note">{r.note}</div>}
    </>
  )
}

type Open = false | "hover" | "pinned"
const GAP = 8 // between marker and card, and from the window edges

/** A citation marker. Hover (or tap) for the full reference. */
export function Cite({ r }: { r: NumberedReference }) {
  const anchorRef = useRef<HTMLButtonElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const hideTimer = useRef<number | undefined>(undefined)
  const [open, setOpen] = useState<Open>(false)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const id = useId()

  const cancelHide = () => window.clearTimeout(hideTimer.current)
  // A short delay lets the mouse cross the gap from the marker to the card (to click a link).
  const scheduleHide = () => {
    cancelHide()
    hideTimer.current = window.setTimeout(() => setOpen((o) => (o === "hover" ? false : o)), 150)
  }
  useEffect(() => cancelHide, [])

  const place = useCallback(() => {
    const a = anchorRef.current?.getBoundingClientRect()
    const card = cardRef.current
    if (!a || !card) return
    const w = card.offsetWidth
    const h = card.offsetHeight
    const vw = document.documentElement.clientWidth
    const vh = window.innerHeight
    const left = Math.min(Math.max(a.left + a.width / 2 - w / 2, GAP), vw - w - GAP)
    const above = a.top - GAP - h
    const top = above >= GAP || a.bottom + GAP + h > vh ? Math.max(above, GAP) : a.bottom + GAP
    setPos((p) => (p && p.left === left && p.top === top ? p : { left, top }))
  }, [])

  // Follow the marker while open: the page (or a scrolling card) can move under the card.
  useLayoutEffect(() => {
    if (!open) {
      setPos(null)
      return
    }
    place()
    window.addEventListener("scroll", place, { capture: true, passive: true })
    window.addEventListener("resize", place)
    return () => {
      window.removeEventListener("scroll", place, { capture: true })
      window.removeEventListener("resize", place)
    }
  }, [open, place])

  // A pinned card closes on Escape or a tap anywhere else.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false)
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (!anchorRef.current?.contains(t) && !cardRef.current?.contains(t)) setOpen(false)
    }
    document.addEventListener("keydown", onKey)
    document.addEventListener("pointerdown", onDown)
    return () => {
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("pointerdown", onDown)
    }
  }, [open])

  const hover = (e: React.PointerEvent) => e.pointerType !== "touch"

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        className={"cite" + (open ? " is-open" : "")}
        aria-expanded={!!open}
        aria-describedby={open ? id : undefined}
        onPointerEnter={(e) => {
          if (!hover(e)) return
          cancelHide()
          setOpen((o) => o || "hover")
        }}
        onPointerLeave={(e) => hover(e) && scheduleHide()}
        onFocus={() => setOpen((o) => o || "hover")}
        onBlur={(e) => {
          if (!cardRef.current?.contains(e.relatedTarget as Node)) setOpen((o) => (o === "hover" ? false : o))
        }}
        onClick={() => setOpen((o) => (o === "pinned" ? false : "pinned"))}
      >
        [{r.n}]
      </button>
      {open &&
        createPortal(
          <div
            ref={cardRef}
            id={id}
            role="tooltip"
            className="cite-card"
            style={pos ? { left: pos.left, top: pos.top } : { visibility: "hidden", left: 0, top: 0 }}
            onPointerEnter={(e) => hover(e) && cancelHide()}
            onPointerLeave={(e) => hover(e) && scheduleHide()}
          >
            <span className="cite-card__n">[{r.n}]</span>
            <ReferenceBody r={r} />
          </div>,
          document.body,
        )}
    </>
  )
}

/** The numbered list of all references, for the end of the page. */
export function References({ refs, title = "References" }: { refs: Record<string, NumberedReference>; title?: ReactNode }) {
  const list = Object.values(refs).sort((a, b) => a.n - b.n)
  return (
    <section className="prose references">
      <h2>{title}</h2>
      <ol>
        {list.map((r) => (
          <li key={r.key} value={r.n}>
            <span className="references__n">[{r.n}]</span>
            <ReferenceBody r={r} />
          </li>
        ))}
      </ol>
    </section>
  )
}
