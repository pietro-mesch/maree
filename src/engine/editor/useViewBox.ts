import { PointerEvent, RefObject, useCallback, useEffect, useRef, useState } from "react"
import { useElementSize } from "../useElementSize"

type Range = [number, number]

/**
 * Zoom and pan for an SVG editor canvas, keeping the drawing's proportions:
 *   wheel                      zoom about the cursor
 *   middle drag, space + drag  pan
 *   fit()                      the whole `extent`, centred
 * `svg` fills `box` (absolutely positioned). Spread `viewBox` on the svg, call `onDownCapture`
 * from onPointerDownCapture, and `onMove` / `onUp` from the pointer handlers (`onMove` returns
 * true when it panned). `u` is drawing units per screen px, to keep dots and labels a fixed
 * size on screen. Mouse only (no touch gestures).
 *
 * With `storageKey`, the view is kept in the tab's sessionStorage and restored instead of
 * fitting, so it survives the page reloading (the dev server may reload it on a save).
 */
export function useViewBox(svg: RefObject<SVGSVGElement>, box: RefObject<HTMLElement>, extent: { x: Range; y: Range }, storageKey?: string) {
  const { width: elW, height: elH } = useElementSize(box)
  const extW = extent.x[1] - extent.x[0]
  const extH = extent.y[1] - extent.y[0]
  const [restored] = useState(() => storedView(storageKey))
  const [view, setView] = useState(restored ?? { x: extent.x[0], y: extent.y[0], w: extW })
  useEffect(() => {
    if (storageKey) sessionStorage.setItem(storageKey, JSON.stringify(view))
  }, [storageKey, view])
  const [panning, setPanning] = useState(false)
  const pan = useRef<{ cx: number; cy: number; x: number; y: number } | null>(null)
  const space = useRef(false)

  const fit = useCallback(() => {
    if (elW === 0) return
    const w = Math.max(extW, (extH * elW) / elH)
    const h = (w * elH) / elW
    setView({ x: extent.x[0] - (w - extW) / 2, y: extent.y[0] - (h - extH) / 2, w })
  }, [elW, elH, extW, extH, extent.x, extent.y])
  const fitted = useRef(restored != null)
  useEffect(() => {
    if (!fitted.current && elW > 0) {
      fitted.current = true
      fit()
    }
  }, [elW, fit])

  // Space held: dragging pans. (Not in text fields; and no page scroll or button press.)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key !== " " || (e.target as HTMLElement).tagName === "INPUT") return
      e.preventDefault()
      space.current = true
      setPanning(true)
    }
    const up = (e: KeyboardEvent) => {
      if (e.key !== " ") return
      space.current = false
      if (!pan.current) setPanning(false)
    }
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
    }
  }, [])

  // Wheel: zoom about the point under the cursor. (React's onWheel is passive: it can't stop the page scrolling.)
  useEffect(() => {
    const el = svg.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1)
      setView((v) => {
        const h = (v.w * r.height) / r.width
        const px = v.x + ((e.clientX - r.left) / r.width) * v.w
        const py = v.y + ((e.clientY - r.top) / r.height) * h
        const w = Math.max(30, Math.min(extW * 3, v.w * Math.exp(dy * 0.0015)))
        const k = w / v.w
        return { x: px - (px - v.x) * k, y: py - (py - v.y) * k, w }
      })
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => el.removeEventListener("wheel", onWheel)
  }, [svg, extW])

  // Panning takes the pointer before anything else (points included).
  const onDownCapture = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 1 && !(e.button === 0 && space.current)) return
    e.preventDefault()
    e.stopPropagation()
    pan.current = { cx: e.clientX, cy: e.clientY, x: view.x, y: view.y }
    setPanning(true)
    svg.current!.setPointerCapture(e.pointerId)
  }
  const onMove = (e: PointerEvent) => {
    const p = pan.current
    if (!p) return false
    const k = view.w / svg.current!.getBoundingClientRect().width
    setView((v) => ({ ...v, x: p.x - (e.clientX - p.cx) * k, y: p.y - (e.clientY - p.cy) * k }))
    return true
  }
  const onUp = () => {
    if (!pan.current) return
    pan.current = null
    setPanning(space.current)
  }

  const vh = elW > 0 ? (view.w * elH) / elW : extH
  return {
    viewBox: `${view.x} ${view.y} ${view.w} ${vh}`,
    u: elW > 0 ? view.w / elW : 1,
    fit,
    panning,
    onDownCapture,
    onMove,
    onUp,
  }
}

function storedView(key: string | undefined): { x: number; y: number; w: number } | null {
  if (!key) return null
  try {
    const v = JSON.parse(sessionStorage.getItem(key) ?? "null")
    return v && [v.x, v.y, v.w].every(Number.isFinite) && v.w > 0 ? { x: v.x, y: v.y, w: v.w } : null
  } catch {
    return null
  }
}
