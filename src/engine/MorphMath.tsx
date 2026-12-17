import katex from "katex"
import { CSSProperties, useLayoutEffect, useMemo, useRef, useState } from "react"
import { clamp, trans } from "./anim"

/**
 * Formula morphing.
 *
 * Tag the parts of a formula that should travel with `\tm{id}{...}`:
 *
 *   from: "\tm{f}{\frac{GM}{d^2}} = \tm{a}{a}"
 *   to:   "\tm{a}{a} = \tm{f}{\frac{GM}{d^2}}"
 *
 * Terms with the same id slide (and scale) from their old place to their new one.
 * Everything untagged cross-fades. Ids must be unique within one formula.
 * Like every stage element, the morph is a pure function of `t`, so it scrubs with scroll.
 */

const MACROS = { "\\tm": "\\htmlClass{m-#1}{#2}" }

function renderTex(tex: string) {
  return katex.renderToString(tex, {
    displayMode: true,
    throwOnError: false,
    strict: false,
    trust: (ctx) => ctx.command === "\\htmlClass",
    macros: { ...MACROS }, // KaTeX mutates this object, so pass a fresh copy
  })
}

function taggedElements(root: HTMLElement) {
  const map = new Map<string, HTMLElement>()
  root.querySelectorAll<HTMLElement>(".enclosing").forEach((el) => {
    for (const cls of el.classList) {
      if (!cls.startsWith("m-")) continue
      const id = cls.slice(2)
      if (map.has(id)) console.warn(`MorphMath: duplicate term id "${id}"`)
      else map.set(id, el)
    }
  })
  return map
}

/** The formula colour (theme variable --math-fg) at opacity a, as a CSS colour. */
const fade = (a: number) => `color-mix(in srgb, var(--math-fg) ${(a * 100).toFixed(1)}%, transparent)`

interface Pair {
  a: HTMLElement
  b: HTMLElement
  dx: number
  dy: number
  s: number
}

export function MorphMath({ from, to, t }: { from: string; to: string; t: number }) {
  const fromHtml = useMemo(() => renderTex(from), [from])
  const toHtml = useMemo(() => renderTex(to), [to])
  const boxRef = useRef<HTMLDivElement>(null)
  const aRef = useRef<HTMLDivElement>(null)
  const bRef = useRef<HTMLDivElement>(null)
  const pairs = useRef<Pair[]>([])
  const tRef = useRef(t)
  tRef.current = t

  const apply = (t: number) => {
    const A = aRef.current
    const B = bRef.current
    if (!A || !B) return
    // Untagged content (and tags present on one side only) fades out in the first half and in
    // during the second half, via the text colour so that fraction bars and radicals fade too.
    A.style.color = fade(clamp(1 - 2 * t))
    B.style.color = fade(clamp(2 * t - 1))
    // Matched terms travel; in the last 15% the moving copy hands over to the destination copy.
    const handover = clamp((t - 0.85) / 0.15)
    for (const { a, b, dx, dy, s } of pairs.current) {
      a.style.transform = `translate(${dx * t}px, ${dy * t}px) scale(${1 + (s - 1) * t})`
      a.style.color = "var(--math-fg)"
      a.style.opacity = String(1 - handover)
      b.style.color = "var(--math-fg)"
      b.style.opacity = String(handover)
    }
  }

  useLayoutEffect(() => {
    const A = aRef.current
    const B = bRef.current
    const box = boxRef.current
    if (!A || !B || !box) return

    const measure = () => {
      const ta = taggedElements(A)
      const tb = taggedElements(B)
      for (const el of [...ta.values(), ...tb.values()]) {
        el.style.transform = ""
        el.style.opacity = ""
        el.style.color = ""
      }
      pairs.current = []
      for (const [id, a] of ta) {
        const b = tb.get(id)
        if (!b) continue
        const ra = a.getBoundingClientRect()
        const rb = b.getBoundingClientRect()
        pairs.current.push({
          a,
          b,
          dx: rb.left - ra.left,
          dy: rb.top - ra.top,
          s: ra.height > 0 ? rb.height / ra.height : 1,
        })
      }
      apply(tRef.current)
    }

    measure()
    document.fonts?.ready.then(measure)
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    return () => ro.disconnect()
  }, [fromHtml, toHtml])

  useLayoutEffect(() => apply(t), [t])

  return (
    <div className="morph" ref={boxRef}>
      <div className="morph__layer" ref={aRef} dangerouslySetInnerHTML={{ __html: fromHtml }} />
      <div className="morph__layer" ref={bRef} dangerouslySetInnerHTML={{ __html: toHtml }} />
    </div>
  )
}

/**
 * A sequence of formulas driven by scroll: formula i is shown while card `start + i` is
 * centred, and morphs into formula i + 1 as the next card scrolls in.
 *
 * All the formulas share one size, shrunk if needed so the widest of them fits the space
 * available (in a Scrolly, the free space beside the cards). One size for all means nothing
 * jumps when one morph hands over to the next.
 */
export function MathSteps({ steps, p, start = 0 }: { steps: string[]; p: number; start?: number }) {
  const key = steps.join("\u0000")
  const htmls = useMemo(() => steps.map(renderTex), [key]) // keyed on content: callers often pass a fresh array
  const boxRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)

  useLayoutEffect(() => {
    const box = boxRef.current
    const ruler = measureRef.current
    if (!box || !ruler) return
    const measure = () => {
      const widest = Math.max(1, ...[...ruler.querySelectorAll(".katex")].map((el) => el.getBoundingClientRect().width))
      const room = box.clientWidth - 32 // .morph's side padding
      const next = Math.min(1, room / widest)
      setScale((s) => (Math.abs(s - next) < 0.005 ? s : next))
    }
    measure()
    document.fonts?.ready.then(measure)
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    return () => ro.disconnect()
  }, [htmls])

  const q = clamp(p - start, 0, steps.length - 1)
  const i = Math.min(Math.floor(q), Math.max(0, steps.length - 2))
  const j = Math.min(i + 1, steps.length - 1)
  return (
    <div className="math-steps" ref={boxRef} style={{ "--math-scale": scale } as CSSProperties}>
      <MorphMath from={steps[i]} to={steps[j]} t={i === j ? 0 : trans(q, i)} />
      <div className="morph math-steps__ruler" ref={measureRef} aria-hidden="true">
        {htmls.map((h, k) => (
          <div key={k} dangerouslySetInnerHTML={{ __html: h }} />
        ))}
      </div>
    </div>
  )
}
