import { PointerEvent, useEffect, useMemo, useRef, useState } from "react"
import { buildTerrain, type TerrainVertex } from "../../../engine"
import { useSaveGuard } from "../../../engine/editor/useSaveGuard"
import { useUndoable } from "../../../engine/editor/useUndoable"
import { useViewBox } from "../../../engine/editor/useViewBox"
import { ShoreMeshFile, ShoreScene, dayPalette } from "./ShoreScene"

/**
 * Dev-only page (#/shore-editor/<name>, default saint-malo) for tracing a shore mesh over its
 * reference photo, and drawing on past it: the page shows sky and sea well beyond the photo's
 * right edge. Any src/topics/tides/shore/<name>.json can be opened.
 *
 *   click empty space          add a point (height of the selected one)
 *   drag a point               move it
 *   wheel                      zoom about the cursor
 *   middle drag, space + drag  pan
 *   F                          fit the whole canvas
 *   ↑ / ↓                      height of the selected point ± 0.5 m (ctrl: ± 0.1 m)
 *   shift + ↑ / ↓              water ± 0.1 m (render view), photo opacity ± 10 % (heights view)
 *   W / S                      toggle wall / sky flag
 *   Delete                     remove the point
 *   Ctrl+Z / Ctrl+S            undo / save to the file
 *
 * Saving is refused if the file changed on disk since this tab loaded it (another tab or
 * window saved meanwhile), so a stale tab can't overwrite newer work. A tab with no unsaved
 * changes picks up the new file by itself, and forgets its undo history.
 *
 * The photo is served by the dev server from reference/ (gitignored).
 */

type MeshFile = ShoreMeshFile & { extent?: { x: [number, number]; y: [number, number] } }
type V = TerrainVertex

// Every mesh in this folder (hot-reloaded when one changes on disk). Names the save endpoint accepts only.
const MESHES = Object.fromEntries(
  Object.entries(import.meta.glob<MeshFile>("./*.json", { eager: true, import: "default" }))
    .map(([path, mesh]) => [path.replace(/^\.\/|\.json$/g, ""), mesh] as const)
    .filter(([name]) => /^[a-z0-9-]+$/.test(name)),
)

const heightColour = (z: number) => `hsl(${240 - Math.max(0, Math.min(1, (z + 3) / 20)) * 240} 75% 50%)`
const sameVerts = (a: V[], b: V[]) => JSON.stringify(a) === JSON.stringify(b)
const withZ = (v: V, z: number): V => (v[3] ? [v[0], v[1], z, v[3]] : [v[0], v[1], z])

export default function ShoreEditor({ name = "saint-malo" }: { name?: string }) {
  const file = MESHES[name]
  if (!file) {
    return (
      <main style={{ padding: "1rem" }}>
        No mesh “{name}”. Open one of: {Object.keys(MESHES).map((n) => <a key={n} href={`#/shore-editor/${n}`} style={{ marginRight: "1em" }}>{n}</a>)}
      </main>
    )
  }
  return <Editor key={name} name={name} file={file} />
}

function Editor({ name, file }: { name: string; file: MeshFile }) {
  // The canvas, in photo px: the photo sits at its left; the rest is drawn freehand. On the page
  // the stage reaches about x = 1020 on a 16:9 screen (1.8 photo widths), more on wider ones.
  const extent = useMemo(() => file.extent ?? { x: [0, 1200] as [number, number], y: [-80, file.height] as [number, number] }, [file.extent, file.height])
  const edit = useUndoable<V[]>(file.vertices)
  const verts = edit.value
  const guard = useSaveGuard<V[]>(`/__shore/save/${name}`, file.vertices)
  const [sel, setSel] = useState<number | null>(null)
  const [level, setLevel] = useState(4.5)
  const [mode, setMode] = useState<"heights" | "render">("heights")
  const [photo, setPhoto] = useState(0.6)
  const [labels, setLabels] = useState(true)
  const [status, setStatus] = useState("")
  const svgRef = useRef<SVGSVGElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const vb = useViewBox(svgRef, boxRef, extent)
  const drag = useRef<{ i: number; moved: boolean } | null>(null)

  const dirty = !sameVerts(verts, guard.base)
  const terrain = useMemo(() => buildTerrain(verts), [verts])
  const mesh: MeshFile = { ...file, vertices: verts }
  const { width: W, height: H } = file
  const u = vb.u

  // The JSON module is hot-reloaded when the file changes on disk: follow it unless we have edits.
  useEffect(() => {
    if (sameVerts(file.vertices, guard.base)) return
    if (!dirty) {
      edit.reset(file.vertices) // and forget the history: undoing past the reload would undo the other tab's save
      guard.setBase(file.vertices)
      setStatus("reloaded: the file changed on disk")
    } else setStatus("the file changed on disk: saving will be refused (reload to get it)")
  }, [file.vertices]) // eslint-disable-line react-hooks/exhaustive-deps

  const update = (i: number, f: (v: V) => V, snapshot = true) => edit.set((vs) => vs.map((v, k) => (k === i ? f(v) : v)), snapshot)

  const save = async () => {
    const r = await guard.save({ mesh: { ...file, vertices: verts } }, verts)
    setStatus(r.ok ? `saved ${new Date().toLocaleTimeString()}` : `save refused: ${await r.text()}`)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The arrows, Ctrl+Z and Ctrl+S are the editor's even when a slider, the view select or the
      // height field has focus (their own handling is prevented); other keys typed into a field are its own.
      const t = e.target as HTMLElement
      const typing = t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && !["range", "checkbox"].includes((t as HTMLInputElement).type))
      const ctrl = e.ctrlKey || e.metaKey
      if (e.key === " ") return // space: see useViewBox
      if (ctrl && e.key === "s") {
        e.preventDefault()
        save()
      } else if (ctrl && e.key === "z") {
        e.preventDefault()
        edit.undo()
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault()
        const dir = e.key === "ArrowUp" ? 1 : -1
        const r1 = (x: number) => Math.round(x * 10) / 10
        const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
        if (e.shiftKey) {
          if (mode === "render") setLevel((l) => clamp(r1(l + dir * 0.1), -1, 14))
          else setPhoto((p) => clamp(r1(p + dir * 0.1), 0, 1))
        } else if (sel != null) {
          const d = dir * (ctrl ? 0.1 : 0.5)
          update(sel, (v) => withZ(v, r1(v[2] + d)))
        }
      } else if (typing) {
        return
      } else if (e.key === "f" && !ctrl) {
        vb.fit()
      } else if (sel != null && (e.key === "w" || e.key === "s")) {
        const f = e.key as "w" | "s"
        update(sel, (v) => (v[3] === f ? [v[0], v[1], v[2]] : [v[0], v[1], v[2], f]))
      } else if (sel != null && (e.key === "Delete" || e.key === "Backspace")) {
        edit.set(verts.filter((_, k) => k !== sel))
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
    const clamp = (x: number, [a, b]: [number, number]) => Math.round(Math.max(a, Math.min(b, x)))
    return [clamp(p.x, extent.x), clamp(p.y, extent.y)]
  }

  const onBackgroundDown = (e: PointerEvent<SVGSVGElement>) => {
    e.preventDefault()
    if (e.button !== 0) return
    if (e.target !== e.currentTarget && !(e.target as Element).classList.contains("bg")) return
    const [x, y] = toImage(e)
    const z = sel != null ? verts[sel][2] : 5
    edit.set([...verts, [x, y, z]])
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
    if (vb.onMove(e)) return
    const d = drag.current
    if (!d) return
    const [x, y] = toImage(e)
    update(d.i, (v) => [x, y, ...v.slice(2)] as V, !d.moved)
    d.moved = true
  }
  const onUp = () => {
    drag.current = null
    vb.onUp()
  }

  const s = sel != null ? verts[sel] : null
  const EXT_W = extent.x[1] - extent.x[0]
  const EXT_H = extent.y[1] - extent.y[0]

  return (
    <main style={{ padding: "1rem", display: "grid", gap: "0.75rem", fontSize: "0.85rem", gridTemplateRows: "auto auto 1fr", height: "100vh", boxSizing: "border-box" }}>
      <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", alignItems: "center" }}>
        <b>Shore editor: {name}</b>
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
        <button onClick={vb.fit}>Fit (F)</button>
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
            {verts.length} points, {terrain.tris.length} triangles. Click to add, drag to move, wheel zoom, middle or space drag pan, F fit, ↑↓ height (Ctrl fine), Shift+↑↓ {mode === "render" ? "water" : "photo"}, W wall, S sky, Del remove, Ctrl+Z, Ctrl+S.
          </span>
        )}
      </div>
      <div ref={boxRef} style={{ minHeight: 0, position: "relative" }}>
        <svg ref={svgRef} viewBox={vb.viewBox}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", userSelect: "none", cursor: vb.panning ? "grab" : "crosshair", background: "#111" }}
          onPointerDownCapture={vb.onDownCapture} onPointerDown={onBackgroundDown} onPointerMove={onMove} onPointerUp={onUp} onLostPointerCapture={onUp}
          onMouseDown={(e) => e.button === 1 && e.preventDefault() /* no autoscroll */} onDragStart={(e) => e.preventDefault()}>
          <rect className="bg" x={extent.x[0]} y={extent.y[0]} width={EXT_W} height={EXT_H} fill="#000" />
          {mode === "render" ? (
            <g style={{ pointerEvents: "none" }}>
              <rect x={extent.x[0]} y={extent.y[0]} width={EXT_W} height={file.horizon - extent.y[0]} fill={dayPalette.sky} />
              <ShoreScene mesh={mesh} terrain={terrain} level={level} wireframe edgeWidth={0.75} area={extent} />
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
            <g key={i} onPointerDown={(e) => onPointDown(e, i)} style={{ cursor: vb.panning ? "grab" : "move" }}>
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
