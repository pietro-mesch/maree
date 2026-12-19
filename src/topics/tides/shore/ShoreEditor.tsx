import { PointerEvent, useEffect, useMemo, useRef, useState } from "react"
import { buildTerrain, dayNightPalette, type TerrainVertex } from "../../../engine"
import { useSaveGuard } from "../../../engine/editor/useSaveGuard"
import { useSessionState } from "../../../engine/editor/useSessionState"
import { useUndoable } from "../../../engine/editor/useUndoable"
import { useViewBox } from "../../../engine/editor/useViewBox"
import { shoreNight } from "../theme"
import { SUNSET_LIGHT, ShoreLayer, ShoreMeshFile, ShoreScene, dayPalette, layerColours } from "./ShoreScene"

/**
 * Dev-only page (#/shore-editor/<name>, default saint-malo) for tracing a shore over its
 * reference photo, and drawing on past it: the page shows sky and sea well beyond the photo's
 * right edge. Any src/topics/tides/shore/<name>.json can be opened.
 *
 * "edit" picks what the mouse works on: the tide terrain (points with heights) or one of the
 * layers (flat outlines in one colour, see ShoreLayer), whose colours, order and name are set
 * in the row below it.
 *
 *   wheel                      zoom about the cursor
 *   middle drag, space + drag  pan
 *   F                          fit the whole canvas
 *   drag a point               move it
 *   Delete                     remove the selected point
 *   Esc                        deselect
 *   shift + ↑ / ↓              water ± 0.1 m (render view), photo opacity ± 10 % (heights view)
 *   Ctrl+Z / Ctrl+S            undo / save to the file
 * terrain:
 *   click empty space          add a point (height of the selected one)
 *   ↑ / ↓                      height of the selected point ± 0.5 m (ctrl: ± 0.1 m)
 *   S                          toggle the sky flag
 * a layer:
 *   click on an outline        insert a point there
 *   click elsewhere            add a point after the selected one (none selected: start an outline)
 *   N                          start a new outline with the next click
 *
 * Saving is refused if the file changed on disk since this tab loaded it (another tab or
 * window saved meanwhile), so a stale tab can't overwrite newer work. A tab with no unsaved
 * changes picks up the new file by itself, and forgets its undo history.
 *
 * The photo is served by the dev server from reference/ (gitignored).
 */

type MeshFile = ShoreMeshFile & { extent?: { x: [number, number]; y: [number, number] } }
type V = TerrainVertex
type Pt = [number, number]
/** What the editor changes. The save endpoint versions the same two, in this order. */
type Doc = { layers: ShoreLayer[]; vertices: V[] }
const docOf = (f: MeshFile): Doc => ({ layers: f.layers ?? [], vertices: f.vertices })
const same = (a: Doc, b: Doc) => JSON.stringify(a) === JSON.stringify(b)

// Every mesh in this folder (hot-reloaded when one changes on disk). Names the save endpoint accepts only.
const MESHES = Object.fromEntries(
  Object.entries(import.meta.glob<MeshFile>("./*.json", { eager: true, import: "default" }))
    .map(([path, mesh]) => [path.replace(/^\.\/|\.json$/g, ""), mesh] as const)
    .filter(([name]) => /^[a-z0-9-]+$/.test(name)),
)

const heightColour = (z: number) => `hsl(${240 - Math.max(0, Math.min(1, (z + 3) / 20)) * 240} 75% 50%)`
const withZ = (v: V, z: number): V => (v[3] ? [v[0], v[1], z, v[3]] : [v[0], v[1], z])
const outlinePath = (polygons: Pt[][]) => polygons.filter((p) => p.length >= 3).map((p) => "M" + p.join("L") + "Z").join("")
const NIGHT_SKY = "#141d38" // the render view's sky at night (the page draws the real one)
const NEW_LAYER = { day: "#6f8a58", night: "#363f55" }

/** The edge of an outline nearest `q`, if within `r`: insert after point k of outline p. */
function edgeNear(polygons: Pt[][], q: Pt, r: number): { p: number; k: number } | null {
  let best: { p: number; k: number } | null = null
  let bestD = r
  polygons.forEach((poly, p) => {
    const n = poly.length
    for (let k = 0; k < (n > 2 ? n : n - 1); k++) {
      const a = poly[k]
      const b = poly[(k + 1) % n]
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
      const d = Math.hypot(a[0] + t * dx - q[0], a[1] + t * dy - q[1])
      if (d < bestD) {
        bestD = d
        best = { p, k }
      }
    }
  })
  return best
}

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
  const edit = useUndoable<Doc>(docOf(file))
  const { layers, vertices: verts } = edit.value
  const guard = useSaveGuard<Doc>(`/__shore/save/${name}`, docOf(file))
  // The controls and the view are kept across page reloads (a save may reload the page).
  const key = (k: string) => `shore-editor/${name}/${k}`
  /** What the mouse edits: -1 the terrain, else a layer's index. */
  const [target, setTarget] = useSessionState(key("edit"), -1, (v) => Number.isInteger(v) && (v as number) >= -1)
  const [sel, setSel] = useState<number | null>(null) // a terrain point
  const [lsel, setLsel] = useState<{ p: number; k: number } | null>(null) // a layer point: outline p, point k
  const [hiddenNames, setHiddenNames] = useSessionState<string[]>(key("hidden"), [], (v) => Array.isArray(v) && v.every((n) => typeof n === "string"))
  const hidden = useMemo(() => new Set(hiddenNames), [hiddenNames]) // layer names, hidden in the editor only
  const [level, setLevel] = useSessionState(key("water"), 4.5)
  const [sunAlt, setSunAlt] = useSessionState(key("sun"), 40)
  const [mode, setMode] = useSessionState<"heights" | "render">(key("mode"), "heights", (v) => v === "heights" || v === "render")
  const [photo, setPhoto] = useSessionState(key("photo"), 0.6)
  const [labels, setLabels] = useSessionState(key("labels"), true)
  const [status, setStatus] = useState("")
  const svgRef = useRef<SVGSVGElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const vb = useViewBox(svgRef, boxRef, extent, key("view"))
  const drag = useRef<{ t: number } | { p: number; k: number } | null>(null)
  const dragMoved = useRef(false)
  const freshField = useRef(true) // the next change of a colour or name field starts an undo step

  const dirty = useMemo(() => !same(edit.value, guard.base), [edit.value, guard.base])
  const terrain = useMemo(() => buildTerrain(verts), [verts])
  const layer = target >= 0 ? layers[target] : undefined
  const shown = layers.filter((l) => !hidden.has(l.name))
  const { width: W, height: H } = file
  const u = vb.u

  // The JSON module is hot-reloaded when the file changes on disk: follow it unless we have edits.
  useEffect(() => {
    const loaded = docOf(file)
    if (same(loaded, guard.base)) return
    if (!dirty) {
      edit.reset(loaded) // and forget the history: undoing past the reload would undo the other tab's save
      guard.setBase(loaded)
      setStatus("reloaded: the file changed on disk")
    } else setStatus("the file changed on disk: saving will be refused (reload to get it)")
  }, [file]) // eslint-disable-line react-hooks/exhaustive-deps

  // Undo or a reload can take away what is selected.
  useEffect(() => {
    if (target >= layers.length) setTarget(-1)
    if (sel != null && sel >= verts.length) setSel(null)
    if (lsel && !layer?.polygons[lsel.p]?.[lsel.k]) setLsel(null)
  }, [layers, verts, target, sel, lsel, layer])

  const setVerts = (f: (vs: V[]) => V[], snapshot = true) => edit.set((d) => ({ ...d, vertices: f(d.vertices) }), snapshot)
  const updateVert = (i: number, f: (v: V) => V, snapshot = true) => setVerts((vs) => vs.map((v, k) => (k === i ? f(v) : v)), snapshot)
  const setLayer = (i: number, f: (l: ShoreLayer) => ShoreLayer, snapshot = true) =>
    edit.set((d) => ({ ...d, layers: d.layers.map((l, k) => (k === i ? f(l) : l)) }), snapshot)
  const setPolys = (f: (ps: Pt[][]) => Pt[][], snapshot = true) => setLayer(target, (l) => ({ ...l, polygons: f(l.polygons) }), snapshot)
  /** A colour or name field: one undo step from focus to blur, however many changes. */
  const fieldEdit = (f: (l: ShoreLayer) => ShoreLayer) => {
    setLayer(target, f, freshField.current)
    freshField.current = false
  }
  const fresh = () => (freshField.current = true)

  const pick = (t: number) => {
    setTarget(t)
    setSel(null)
    setLsel(null)
  }
  const addLayer = () => {
    const names = new Set(layers.map((l) => l.name))
    let n = 1
    while (names.has(`layer ${n}`)) n++
    edit.set((d) => ({ ...d, layers: [...d.layers, { name: `layer ${n}`, ...NEW_LAYER, polygons: [] }] }))
    pick(layers.length)
  }
  const moveLayer = (dir: -1 | 1) => {
    const j = target + dir
    if (j < 0 || j >= layers.length) return
    edit.set((d) => {
      const ls = [...d.layers]
      ;[ls[target], ls[j]] = [ls[j], ls[target]]
      return { ...d, layers: ls }
    })
    setTarget(j)
  }
  const deleteLayer = () => {
    edit.set((d) => ({ ...d, layers: d.layers.filter((_, k) => k !== target) }))
    pick(-1)
  }

  const save = async () => {
    const doc = edit.value
    const r = await guard.save({ mesh: { ...file, ...doc } }, doc)
    setStatus(r.ok ? `saved ${new Date().toLocaleTimeString()}` : `save refused: ${await r.text()}`)
  }

  const deleteSelected = () => {
    if (target < 0 && sel != null) {
      setVerts((vs) => vs.filter((_, k) => k !== sel))
      setSel(null)
    } else if (layer && lsel) {
      const n = layer.polygons[lsel.p].length
      setPolys((ps) => {
        const poly = ps[lsel.p].filter((_, k) => k !== lsel.k)
        return poly.length ? ps.map((q, j) => (j === lsel.p ? poly : q)) : ps.filter((_, j) => j !== lsel.p)
      })
      // select the point before it, so Delete can be pressed again along an outline
      setLsel(n > 1 ? { p: lsel.p, k: (lsel.k - 1 + n - 1) % (n - 1) } : null)
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Ctrl+Z and Ctrl+S are the editor's wherever the focus is; so are the arrows on a slider,
      // a select or the height field (their own handling is prevented). Other keys typed into a
      // field are its own.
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
      } else if (typing && (t as HTMLInputElement).type !== "number") {
        return
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault()
        const dir = e.key === "ArrowUp" ? 1 : -1
        const r1 = (x: number) => Math.round(x * 10) / 10
        const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
        if (e.shiftKey) {
          if (mode === "render") setLevel((l) => clamp(r1(l + dir * 0.1), -1, 14))
          else setPhoto((p) => clamp(r1(p + dir * 0.1), 0, 1))
        } else if (target < 0 && sel != null) {
          const d = dir * (ctrl ? 0.1 : 0.5)
          updateVert(sel, (v) => withZ(v, r1(v[2] + d)))
        }
      } else if (typing) {
        return
      } else if (e.key === "f" && !ctrl) {
        vb.fit()
      } else if (e.key === "Escape") {
        setSel(null)
        setLsel(null)
      } else if (target < 0 && sel != null && e.key === "s") {
        updateVert(sel, (v) => (v[3] === "s" ? [v[0], v[1], v[2]] : [v[0], v[1], v[2], "s"]))
      } else if (target >= 0 && e.key === "n" && !ctrl) {
        setLsel(null)
      } else if (e.key === "Delete" || e.key === "Backspace") {
        deleteSelected()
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

  const toImage = (e: { clientX: number; clientY: number }): Pt => {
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
    const q = toImage(e)
    if (target < 0) {
      const z = sel != null ? verts[sel][2] : 5
      setVerts((vs) => [...vs, [q[0], q[1], z]])
      setSel(verts.length)
      return
    }
    if (!layer) return
    const at = edgeNear(layer.polygons, q, 6 * u) ?? (lsel && layer.polygons[lsel.p] ? lsel : null)
    if (at) {
      setPolys((ps) => ps.map((p, j) => (j === at.p ? [...p.slice(0, at.k + 1), q, ...p.slice(at.k + 1)] : p)))
      setLsel({ p: at.p, k: at.k + 1 })
    } else {
      setPolys((ps) => [...ps, [q]])
      setLsel({ p: layer.polygons.length, k: 0 })
    }
  }
  const startDrag = (e: PointerEvent, d: { t: number } | { p: number; k: number }) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault() // no native image drag or text selection
    if ("t" in d) setSel(d.t)
    else setLsel(d)
    drag.current = d
    dragMoved.current = false
    svgRef.current!.setPointerCapture(e.pointerId)
  }
  const onMove = (e: PointerEvent) => {
    if (vb.onMove(e)) return
    const d = drag.current
    if (!d) return
    const [x, y] = toImage(e)
    if ("t" in d) updateVert(d.t, (v) => [x, y, ...v.slice(2)] as V, !dragMoved.current)
    else setPolys((ps) => ps.map((p, j) => (j === d.p ? p.map((q, k) => (k === d.k ? [x, y] : q)) : p)), !dragMoved.current)
    dragMoved.current = true
  }
  const onUp = () => {
    drag.current = null
    vb.onUp()
  }

  // The render view's light: the Sun `sunAlt` degrees up (below 0: twilight, then night).
  const lit = {
    sky: dayNightPalette({ sky: dayPalette.sky }, { sky: NIGHT_SKY }, sunAlt).sky,
    terrain: dayNightPalette(dayPalette, shoreNight, sunAlt, { warm: { ...SUNSET_LIGHT, keys: ["sand", "wetSand"] } }),
    layers: layerColours(shown, sunAlt),
  }

  const s = sel != null ? verts[sel] : null
  const EXT_W = extent.x[1] - extent.x[0]
  const EXT_H = extent.y[1] - extent.y[0]
  const handle = (selected: boolean) => ({ r: (selected ? 5 : 3.4) * u, stroke: selected ? "#ff0" : "#000", strokeWidth: (selected ? 1.7 : 0.7) * u })
  const muted = { color: "var(--muted)" }

  return (
    <main style={{ padding: "1rem", display: "grid", gap: "0.75rem", fontSize: "0.85rem", gridTemplateRows: "auto auto 1fr", height: "100vh", boxSizing: "border-box" }}>
      <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", alignItems: "center" }}>
        <b>Shore editor: {name}</b>
        <label>
          edit{" "}
          <select value={target} onChange={(e) => pick(+e.target.value)}>
            <option value={-1}>terrain</option>
            {layers.map((l, i) => <option key={i} value={i}>layer: {l.name}</option>)}
          </select>
        </label>
        <button onClick={addLayer}>+ layer</button>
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
        {mode === "render" && (
          <label title="The Sun's altitude: below 0 is twilight, then night">
            sun {sunAlt}°{" "}
            <input type="range" min={-18} max={60} step={1} value={sunAlt} onChange={(e) => setSunAlt(+e.target.value)} />
          </label>
        )}
        <label>
          photo <input type="range" min={0} max={1} step={0.05} value={photo} onChange={(e) => setPhoto(+e.target.value)} />
        </label>
        <label>
          <input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> labels
        </label>
        <button onClick={vb.fit}>Fit (F)</button>
        <button onClick={save}>Save{dirty ? " *" : ""}</button>
        <span style={muted}>{status}</span>
      </div>
      <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", alignItems: "center", minHeight: "1.8rem" }}>
        {layer ? (
          <>
            <input value={layer.name} style={{ width: "10em" }} aria-label="layer name"
              onFocus={fresh} onChange={(e) => fieldEdit((l) => ({ ...l, name: e.target.value }))} />
            {(["day", "night"] as const).map((k) => (
              <label key={k} title={`The layer's colour by ${k}`}>
                {k}{" "}
                <input type="color" value={layer[k]} style={{ verticalAlign: "middle" }}
                  onFocus={fresh} onChange={(e) => fieldEdit((l) => ({ ...l, [k]: e.target.value }))} />
              </label>
            ))}
            <label title="Draw behind the tide terrain, just over the sea (a distant coast)">
              <input type="checkbox" checked={!!layer.behind}
                onChange={(e) => setLayer(target, ({ behind: _, ...l }) => (e.target.checked ? { ...l, behind: true } : l))} /> behind terrain
            </label>
            <label title="Show this layer here (in the editor only: the page always draws it)">
              <input type="checkbox" checked={!hidden.has(layer.name)}
                onChange={(e) => {
                  const show = e.target.checked
                  setHiddenNames((h) => (show ? h.filter((n) => n !== layer.name) : [...h, layer.name]))
                }} /> show
            </label>
            <span>
              order{" "}
              <button onClick={() => moveLayer(-1)} disabled={target === 0} title="Draw earlier: further back">↑</button>{" "}
              <button onClick={() => moveLayer(1)} disabled={target === layers.length - 1} title="Draw later: further forward">↓</button>
            </span>
            <button onClick={deleteLayer}>Delete layer</button>
            <span style={muted}>
              {lsel ? `outline ${lsel.p}, point ${lsel.k}: (${layer.polygons[lsel.p]?.[lsel.k]?.join(", ")}). ` : `${layer.polygons.length} outlines. `}
              Click an outline to insert a point, elsewhere to add one after the selected point; N new outline, Del remove, Esc deselect.
            </span>
          </>
        ) : s ? (
          <>
            <span>point {sel}: ({s[0]}, {s[1]})</span>
            <label>
              height{" "}
              <input type="number" step={0.1} value={s[2]} style={{ width: "6em" }}
                onChange={(e) => updateVert(sel!, (v) => withZ(v, +e.target.value))} />
            </label>
            <span>{s[3] === "s" ? "sky" : "ground"} (S to toggle)</span>
          </>
        ) : (
          <span style={muted}>
            {verts.length} points, {terrain.tris.length} triangles. Click to add, drag to move, wheel zoom, middle or space drag pan, F fit, ↑↓ height (Ctrl fine), Shift+↑↓ {mode === "render" ? "water" : "photo"}, S sky, Del remove, Ctrl+Z, Ctrl+S.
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
              <rect x={extent.x[0]} y={extent.y[0]} width={EXT_W} height={file.horizon - extent.y[0]} fill={lit.sky} />
              <ShoreScene mesh={{ ...file, layers: shown, vertices: verts }} terrain={terrain} level={level} wireframe edgeWidth={0.75} area={extent}
                palette={lit.terrain} layerColours={lit.layers} />
            </g>
          ) : (
            <g style={{ pointerEvents: "none" }}>
              {terrain.tris.map((t, k) => {
                const p = [terrain.pts[t.a], terrain.pts[t.b], terrain.pts[t.c]]
                const z = (p[0][2] + p[1][2] + p[2][2]) / 3
                return <polygon key={k} points={p.map((q) => q[0] + "," + q[1]).join(" ")}
                  fill={heightColour(z)} fillOpacity={0.35} stroke="#fff" strokeOpacity={0.5} strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
              })}
              {shown.map((l, i) => (
                <path key={i} d={outlinePath(l.polygons)} fillRule="evenodd" fill={l.day} fillOpacity={0.55}
                  stroke={l.day} strokeWidth={1} vectorEffect="non-scaling-stroke" />
              ))}
              <line x1={extent.x[0]} x2={extent.x[1]} y1={file.horizon} y2={file.horizon} stroke="#fff" strokeOpacity={0.25} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            </g>
          )}
          <image href={`/__shore/reference/${file.image.replace(/^reference\//, "")}`} width={W} height={H}
            opacity={photo} style={{ pointerEvents: "none", mixBlendMode: mode === "render" ? "normal" : "screen" }} />
          <rect width={W} height={H} fill="none" stroke="#fff" strokeOpacity={0.4} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" style={{ pointerEvents: "none" }} />
          {layer
            ? layer.polygons.map((poly, p) => (
                <g key={p}>
                  <polyline points={[...poly, ...(poly.length > 2 ? [poly[0]] : [])].join(" ")} fill="none"
                    stroke={lsel?.p === p ? "#ff0" : "#fff"} strokeOpacity={0.8} strokeWidth={1.2} vectorEffect="non-scaling-stroke" style={{ pointerEvents: "none" }} />
                  {poly.map((q, k) => (
                    <circle key={k} cx={q[0]} cy={q[1]} fill={layer.day} {...handle(lsel?.p === p && lsel.k === k)}
                      onPointerDown={(e) => startDrag(e, { p, k })} style={{ cursor: vb.panning ? "grab" : "move" }} />
                  ))}
                </g>
              ))
            : verts.map((v, i) => (
                <g key={i} onPointerDown={(e) => startDrag(e, { t: i })} style={{ cursor: vb.panning ? "grab" : "move" }}>
                  <circle cx={v[0]} cy={v[1]} fill={v[3] === "s" ? "#fff" : heightColour(v[2])} {...handle(i === sel)} />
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
