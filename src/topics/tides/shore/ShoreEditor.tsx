import { PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { buildTerrain, type TerrainVertex } from "../../../engine"
import initial from "./saint-malo.json"
import { ShoreMeshFile, ShoreScene } from "./ShoreScene"

/**
 * Dev-only page (#/shore-editor) for tracing a shore mesh over its reference photo.
 *
 *   click empty space   add a point (height of the selected one)
 *   drag a point        move it
 *   ↑ / ↓               height ± 0.5 m (shift: ± 0.1 m)
 *   W / S               toggle wall / sky flag
 *   Delete              remove the point
 *   Ctrl+Z / Ctrl+S     undo / save to src/topics/tides/shore/saint-malo.json
 *
 * The photo is served by the dev server from reference/ (gitignored).
 */
const NAME = "saint-malo"
const file = initial as ShoreMeshFile

type V = TerrainVertex

const heightColour = (z: number) => `hsl(${240 - Math.max(0, Math.min(1, (z + 3) / 20)) * 240} 75% 50%)`

export default function ShoreEditor() {
  const [verts, setVerts] = useState<V[]>(file.vertices)
  const [, setHistory] = useState<V[][]>([])
  const [sel, setSel] = useState<number | null>(null)
  const [level, setLevel] = useState(4.5)
  const [mode, setMode] = useState<"heights" | "render">("heights")
  const [photo, setPhoto] = useState(0.6)
  const [labels, setLabels] = useState(true)
  const [status, setStatus] = useState("")
  const [dirty, setDirty] = useState(false)
  const svgRef = useRef<SVGSVGElement>(null)
  const drag = useRef<{ i: number; moved: boolean } | null>(null)

  const terrain = useMemo(() => buildTerrain(verts), [verts])
  const mesh: ShoreMeshFile = { ...file, vertices: verts }
  const { width: W, height: H } = file

  const commit = useCallback((next: V[], snapshot = true) => {
    if (snapshot) setHistory((h) => [...h.slice(-100), verts])
    setVerts(next)
    setDirty(true)
  }, [verts])

  const update = (i: number, f: (v: V) => V, snapshot = true) => commit(verts.map((v, k) => (k === i ? f(v) : v)), snapshot)

  const save = useCallback(async () => {
    const r = await fetch(`/__shore/save/${NAME}`, { method: "POST", body: JSON.stringify({ ...file, vertices: verts }) })
    setStatus(r.ok ? `saved ${new Date().toLocaleTimeString()}` : `save failed: ${await r.text()}`)
    if (r.ok) setDirty(false)
  }, [verts])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === "INPUT") return
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault()
        save()
      } else if ((e.ctrlKey || e.metaKey) && e.key === "z") {
        e.preventDefault()
        setHistory((h) => {
          if (!h.length) return h
          setVerts(h[h.length - 1])
          return h.slice(0, -1)
        })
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
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => dirty && e.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  const toImage = (e: { clientX: number; clientY: number }): [number, number] => {
    const pt = svgRef.current!.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const p = pt.matrixTransform(svgRef.current!.getScreenCTM()!.inverse())
    return [Math.round(Math.max(0, Math.min(W, p.x))), Math.round(Math.max(0, Math.min(H, p.y)))]
  }

  const onBackgroundDown = (e: PointerEvent<SVGSVGElement>) => {
    e.preventDefault()
    if (e.target !== e.currentTarget && !(e.target as Element).classList.contains("bg")) return
    const [x, y] = toImage(e)
    const z = sel != null ? verts[sel][2] : 5
    commit([...verts, [x, y, z]])
    setSel(verts.length)
  }
  const onPointDown = (e: PointerEvent, i: number) => {
    e.stopPropagation()
    e.preventDefault() // no native image drag or text selection
    setSel(i)
    drag.current = { i, moved: false }
    svgRef.current!.setPointerCapture(e.pointerId)
  }
  const onMove = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const [x, y] = toImage(e)
    update(d.i, (v) => [x, y, ...v.slice(2)] as V, !d.moved)
    d.moved = true
  }
  const onUp = () => (drag.current = null)

  const s = sel != null ? verts[sel] : null

  return (
    <main style={{ padding: "1rem", display: "grid", gap: "0.75rem", fontSize: "0.85rem" }}>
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
            {verts.length} points, {terrain.tris.length} triangles. Click to add, drag to move, ↑↓ height, W wall, S sky, Del remove, Ctrl+Z, Ctrl+S.
          </span>
        )}
      </div>
      <svg ref={svgRef} viewBox={`-10 -10 ${W + 20} ${H + 20}`} style={{ width: "100%", maxHeight: "calc(100vh - 8rem)", userSelect: "none", touchAction: "none", cursor: "crosshair" }}
        onPointerDown={onBackgroundDown} onPointerMove={onMove} onPointerUp={onUp} onLostPointerCapture={onUp}
        onDragStart={(e) => e.preventDefault()}>
        <rect className="bg" x={-10} y={-10} width={W + 20} height={H + 20} fill="#000" />
        {mode === "render" ? (
          <g style={{ pointerEvents: "none" }}>
            <ShoreScene mesh={mesh} terrain={terrain} level={level} wireframe />
          </g>
        ) : (
          <g style={{ pointerEvents: "none" }}>
            {terrain.tris.map((t, k) => {
              const p = [terrain.pts[t.a], terrain.pts[t.b], terrain.pts[t.c]]
              const z = (p[0][2] + p[1][2] + p[2][2]) / 3
              return <polygon key={k} points={p.map((q) => q[0] + "," + q[1]).join(" ")}
                fill={t.wall ? "#ccc" : heightColour(z)} fillOpacity={0.35} stroke="#fff" strokeOpacity={0.5} strokeWidth={0.4} />
            })}
          </g>
        )}
        <image href={`/__shore/reference/${file.image.replace(/^reference\//, "")}`} width={W} height={H}
          opacity={photo} style={{ pointerEvents: "none", mixBlendMode: mode === "render" ? "normal" : "screen" }} />
        {verts.map((v, i) => (
          <g key={i} onPointerDown={(e) => onPointDown(e, i)} style={{ cursor: "move" }}>
            <circle cx={v[0]} cy={v[1]} r={i === sel ? 3.5 : 2.4}
              fill={v[3] === "s" ? "#fff" : v[3] === "w" ? "#888" : heightColour(v[2])}
              stroke={i === sel ? "#ff0" : "#000"} strokeWidth={i === sel ? 1.2 : 0.5} />
            {labels && v[3] !== "s" && (
              <text x={v[0] + 3} y={v[1] - 3} fontSize={6} fill="#fff" stroke="#000" strokeWidth={1.5} paintOrder="stroke"
                style={{ pointerEvents: "none" }}>{v[2]}</text>
            )}
          </g>
        ))}
      </svg>
    </main>
  )
}

const withZ = (v: V, z: number): V => (v[3] ? [v[0], v[1], z, v[3]] : [v[0], v[1], z])
