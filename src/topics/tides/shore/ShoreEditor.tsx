import { PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { buildTerrain, useElementSize, type TerrainVertex } from "../../../engine"
import initial from "./saint-malo.json"
import { ShoreMeshFile, ShoreScene, dayPalette } from "./ShoreScene"

/**
 * Dev-only page (#/shore-editor) for tracing a shore mesh over its reference photo, and
 * drawing on past it: the page shows sky and sea well beyond the photo's right edge.
 *
 *   click empty space          add a point (height of the selected one)
 *   drag a point               move it
 *   wheel                      zoom about the cursor
 *   middle drag, space + drag  pan
 *   F                          fit the whole canvas
 *   ↑ / ↓                      height ± 0.5 m (shift: ± 0.1 m)
 *   W / S                      toggle wall / sky flag
 *   Delete                     remove the point
 *   Ctrl+Z / Ctrl+S            undo / save to src/topics/tides/shore/saint-malo.json
 *
 * Saving is refused if the file changed on disk since this tab loaded it (another tab or
 * window saved meanwhile), so a stale tab can't overwrite newer work. A tab with no unsaved
 * changes picks up the new file by itself.
 *
 * The photo is served by the dev server from reference/ (gitignored).
 */
const NAME = "saint-malo"
const file = initial as ShoreMeshFile & { extent?: { x: [number, number]; y: [number, number] } }

type V = TerrainVertex

/** The canvas, in photo px: the photo sits at its left; the rest is drawn freehand. On the page the stage reaches about x = 1020 on a 16:9 screen (1.8 photo widths), more on wider ones. */
const extent = file.extent ?? { x: [0, 1200] as [number, number], y: [-80, file.height] as [number, number] }
const EXT_W = extent.x[1] - extent.x[0]
const EXT_H = extent.y[1] - extent.y[0]

const heightColour = (z: number) => `hsl(${240 - Math.max(0, Math.min(1, (z + 3) / 20)) * 240} 75% 50%)`
const sameVerts = (a: V[], b: V[]) => JSON.stringify(a) === JSON.stringify(b)

export default function ShoreEditor() {
  const [verts, setVerts] = useState<V[]>(file.vertices)
  const [base, setBase] = useState<V[]>(file.vertices) // the file as this tab last loaded or saved it
  const [, setHistory] = useState<V[][]>([])
  const [sel, setSel] = useState<number | null>(null)
  const [level, setLevel] = useState(4.5)
  const [mode, setMode] = useState<"heights" | "render">("heights")
  const [photo, setPhoto] = useState(0.6)
  const [labels, setLabels] = useState(true)
  const [status, setStatus] = useState("")
  const [view, setView] = useState({ x: extent.x[0], y: extent.y[0], w: EXT_W })
  const [panning, setPanning] = useState(false)
  const svgRef = useRef<SVGSVGElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const { width: elW, height: elH } = useElementSize(boxRef)
  const drag = useRef<{ i: number; moved: boolean } | null>(null)
  const pan = useRef<{ cx: number; cy: number; x: number; y: number } | null>(null)
  const space = useRef(false)

  const dirty = !sameVerts(verts, base)
  const terrain = useMemo(() => buildTerrain(verts), [verts])
  const mesh: ShoreMeshFile = { ...file, vertices: verts }
  const { width: W, height: H } = file
  const vh = elW > 0 ? (view.w * elH) / elW : EXT_H
  const u = elW > 0 ? view.w / elW : 1 // photo px per screen px: keeps dots and labels a fixed size on screen

  // The JSON module is hot-reloaded when the file changes on disk: follow it unless we have edits.
  useEffect(() => {
    if (sameVerts(file.vertices, base)) return
    if (!dirty) {
      setVerts(file.vertices)
      setBase(file.vertices)
      setStatus("reloaded: the file changed on disk")
    } else setStatus("the file changed on disk: saving will be refused (reload to get it)")
  }, [file.vertices]) // eslint-disable-line react-hooks/exhaustive-deps

  const fit = useCallback(() => {
    if (elW === 0) return
    const w = Math.max(EXT_W, (EXT_H * elW) / elH)
    const h = (w * elH) / elW
    setView({ x: extent.x[0] - (w - EXT_W) / 2, y: extent.y[0] - (h - EXT_H) / 2, w })
  }, [elW, elH])
  const fitted = useRef(false)
  useEffect(() => {
    if (!fitted.current && elW > 0) {
      fitted.current = true
      fit()
    }
  }, [elW, fit])

  const commit = useCallback((next: V[], snapshot = true) => {
    if (snapshot) setHistory((h) => [...h.slice(-100), verts])
    setVerts(next)
  }, [verts])

  const update = (i: number, f: (v: V) => V, snapshot = true) => commit(verts.map((v, k) => (k === i ? f(v) : v)), snapshot)

  const save = useCallback(async () => {
    const r = await fetch(`/__shore/save/${NAME}`, { method: "POST", body: JSON.stringify({ mesh: { ...file, vertices: verts }, base }) })
    if (r.ok) {
      setBase(verts)
      setStatus(`saved ${new Date().toLocaleTimeString()}`)
    } else setStatus(`save refused: ${await r.text()}`)
  }, [verts, base])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT") return
      if (e.key === " ") {
        e.preventDefault()
        space.current = true
        setPanning(true)
      } else if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault()
        save()
      } else if ((e.ctrlKey || e.metaKey) && e.key === "z") {
        e.preventDefault()
        setHistory((h) => {
          if (!h.length) return h
          setVerts(h[h.length - 1])
          return h.slice(0, -1)
        })
      } else if (e.key === "f" && !e.ctrlKey && !e.metaKey) {
        fit()
      } else if (sel != null && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        e.preventDefault()
        const d = (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 0.1 : 0.5)
        update(sel, (v) => withZ(v, Math.round((v[2] + d) * 10) / 10))
      } else if (sel != null && (e.key === "w" || e.key === "s")) {
        const f = e.key as "w" | "s"
        update(sel, (v) => (v[3] === f ? [v[0], v[1], v[2]] : [v[0], v[1], v[2], f]))
      } else if (sel != null && (e.key === "Delete" || e.key === "Backspace")) {
        commit(verts.filter((_, k) => k !== sel))
        setSel(null)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === " ") {
        space.current = false
        setPanning(false)
      }
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("keyup", onKeyUp)
    return () => {
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("keyup", onKeyUp)
    }
  })

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => dirty && e.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  // Wheel: zoom about the point under the cursor. (React's onWheel is passive: it can't stop the page scrolling.)
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = svg.getBoundingClientRect()
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1)
      setView((v) => {
        const h = (v.w * r.height) / r.width
        const px = v.x + ((e.clientX - r.left) / r.width) * v.w
        const py = v.y + ((e.clientY - r.top) / r.height) * h
        const w = Math.max(30, Math.min(EXT_W * 3, v.w * Math.exp(dy * 0.0015)))
        const k = w / v.w
        return { x: px - (px - v.x) * k, y: py - (py - v.y) * k, w }
      })
    }
    svg.addEventListener("wheel", onWheel, { passive: false })
    return () => svg.removeEventListener("wheel", onWheel)
  }, [])

  const toImage = (e: { clientX: number; clientY: number }): [number, number] => {
    const pt = svgRef.current!.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const p = pt.matrixTransform(svgRef.current!.getScreenCTM()!.inverse())
    const clamp = (x: number, [a, b]: [number, number]) => Math.round(Math.max(a, Math.min(b, x)))
    return [clamp(p.x, extent.x), clamp(p.y, extent.y)]
  }

  // Panning takes the pointer before anything else (points included).
  const onDownCapture = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button !== 1 && !(e.button === 0 && space.current)) return
    e.preventDefault()
    e.stopPropagation()
    pan.current = { cx: e.clientX, cy: e.clientY, x: view.x, y: view.y }
    setPanning(true)
    svgRef.current!.setPointerCapture(e.pointerId)
  }
  const onBackgroundDown = (e: PointerEvent<SVGSVGElement>) => {
    e.preventDefault()
    if (e.button !== 0) return
    if (e.target !== e.currentTarget && !(e.target as Element).classList.contains("bg")) return
    const [x, y] = toImage(e)
    const z = sel != null ? verts[sel][2] : 5
    commit([...verts, [x, y, z]])
    setSel(verts.length)
  }
  const onPointDown = (e: PointerEvent, i: number) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault() // no native image drag or text selection
    setSel(i)
    drag.current = { i, moved: false }
    svgRef.current!.setPointerCapture(e.pointerId)
  }
  const onMove = (e: PointerEvent) => {
    const p = pan.current
    if (p) {
      const k = view.w / svgRef.current!.getBoundingClientRect().width
      setView((v) => ({ ...v, x: p.x - (e.clientX - p.cx) * k, y: p.y - (e.clientY - p.cy) * k }))
      return
    }
    const d = drag.current
    if (!d) return
    const [x, y] = toImage(e)
    update(d.i, (v) => [x, y, ...v.slice(2)] as V, !d.moved)
    d.moved = true
  }
  const onUp = () => {
    drag.current = null
    if (pan.current) {
      pan.current = null
      setPanning(space.current)
    }
  }

  const s = sel != null ? verts[sel] : null

  return (
    <main style={{ padding: "1rem", display: "grid", gap: "0.75rem", fontSize: "0.85rem", gridTemplateRows: "auto auto 1fr", height: "100vh", boxSizing: "border-box" }}>
      <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", alignItems: "center" }}>
        <b>Shore editor: {NAME}</b>
        <label>
          view{" "}
          <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            <option value="heights">heights</option>
            <option value="render">render</option>
          </select>
        </label>
        <label>
          water {level.toFixed(1)} m{" "}
          <input type="range" min={-1} max={14} step={0.1} value={level} onChange={(e) => setLevel(+e.target.value)} />
        </label>
        <label>
          photo <input type="range" min={0} max={1} step={0.05} value={photo} onChange={(e) => setPhoto(+e.target.value)} />
        </label>
        <label>
          <input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> labels
        </label>
        <button onClick={fit}>Fit (F)</button>
        <button onClick={save}>Save{dirty ? " *" : ""}</button>
        <span style={{ color: "var(--muted)" }}>{status}</span>
      </div>
      <div style={{ display: "flex", gap: "1rem", alignItems: "center", minHeight: "1.8rem" }}>
        {s ? (
          <>
            <span>point {sel}: ({s[0]}, {s[1]})</span>
            <label>
              height{" "}
              <input type="number" step={0.1} value={s[2]} style={{ width: "6em" }}
                onChange={(e) => update(sel!, (v) => withZ(v, +e.target.value))} />
            </label>
            <span>{s[3] === "w" ? "wall" : s[3] === "s" ? "sky" : "ground"} (W / S to toggle)</span>
          </>
        ) : (
          <span style={{ color: "var(--muted)" }}>
            {verts.length} points, {terrain.tris.length} triangles. Click to add, drag to move, wheel zoom, middle or space drag pan, F fit, ↑↓ height, W wall, S sky, Del remove, Ctrl+Z, Ctrl+S.
          </span>
        )}
      </div>
      <div ref={boxRef} style={{ minHeight: 0, position: "relative" }}>
        <svg ref={svgRef} viewBox={`${view.x} ${view.y} ${view.w} ${vh}`}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", userSelect: "none", cursor: panning ? "grab" : "crosshair", background: "#111" }}
          onPointerDownCapture={onDownCapture} onPointerDown={onBackgroundDown} onPointerMove={onMove} onPointerUp={onUp} onLostPointerCapture={onUp}
          onMouseDown={(e) => e.button === 1 && e.preventDefault() /* no autoscroll */} onDragStart={(e) => e.preventDefault()}>
          <rect className="bg" x={extent.x[0]} y={extent.y[0]} width={EXT_W} height={EXT_H} fill="#000" />
          {mode === "render" ? (
            <g style={{ pointerEvents: "none" }}>
              <rect x={extent.x[0]} y={extent.y[0]} width={EXT_W} height={file.horizon - extent.y[0]} fill={dayPalette.sky} />
              <ShoreScene mesh={mesh} terrain={terrain} level={level} wireframe edgeWidth={0.75} open={extent} />
            </g>
          ) : (
            <g style={{ pointerEvents: "none" }}>
              {terrain.tris.map((t, k) => {
                const p = [terrain.pts[t.a], terrain.pts[t.b], terrain.pts[t.c]]
                const z = (p[0][2] + p[1][2] + p[2][2]) / 3
                return <polygon key={k} points={p.map((q) => q[0] + "," + q[1]).join(" ")}
                  fill={t.wall ? "#ccc" : heightColour(z)} fillOpacity={0.35} stroke="#fff" strokeOpacity={0.5} strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
              })}
              <line x1={extent.x[0]} x2={extent.x[1]} y1={file.horizon} y2={file.horizon} stroke="#fff" strokeOpacity={0.25} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            </g>
          )}
          <image href={`/__shore/reference/${file.image.replace(/^reference\//, "")}`} width={W} height={H}
            opacity={photo} style={{ pointerEvents: "none", mixBlendMode: mode === "render" ? "normal" : "screen" }} />
          <rect width={W} height={H} fill="none" stroke="#fff" strokeOpacity={0.4} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" style={{ pointerEvents: "none" }} />
          {verts.map((v, i) => (
            <g key={i} onPointerDown={(e) => onPointDown(e, i)} style={{ cursor: panning ? "grab" : "move" }}>
              <circle cx={v[0]} cy={v[1]} r={(i === sel ? 5 : 3.4) * u}
                fill={v[3] === "s" ? "#fff" : v[3] === "w" ? "#888" : heightColour(v[2])}
                stroke={i === sel ? "#ff0" : "#000"} strokeWidth={(i === sel ? 1.7 : 0.7) * u} />
              {labels && v[3] !== "s" && (
                <text x={v[0] + 5 * u} y={v[1] - 5 * u} fontSize={18 * u} fill="#fff" stroke="#000" strokeWidth={3 * u} paintOrder="stroke"
                  style={{ pointerEvents: "none" }}>{v[2]}</text>
              )}
            </g>
          ))}
        </svg>
      </div>
    </main>
  )
}

const withZ = (v: V, z: number): V => (v[3] ? [v[0], v[1], z, v[3]] : [v[0], v[1], z])
