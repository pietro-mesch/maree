/**
 * Shore mesh files (src/topics/tides/shore/*.json): formatting, and the dev-server hooks the
 * shore editor (#/shore-editor) uses to load its reference photo and save the mesh.
 */
import { createHash } from "node:crypto"
import { createReadStream, existsSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, extname, join, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const MESH_DIR = join(ROOT, "src", "topics", "tides", "shore")
const REFERENCE_DIR = join(ROOT, "reference") // gitignored: photos are not ours to publish

/** JSON with one vertex per line, so diffs stay readable. */
export function formatMesh(mesh) {
  const { vertices, ...rest } = mesh
  const head = JSON.stringify(rest, null, 2)
    .replace(/\[\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\]/g, "[$1,$2]") // points on one line
    .replace(/\[\s*((?:\[-?[\d.]+,-?[\d.]+\],?\s*)+)\]/g, (_, pts) => "[" + pts.replace(/\s+/g, "") + "]") // polygons too
    .replace(/\n}$/, "")
  const rows = vertices.map((v) => "    " + JSON.stringify(v.map((x) => (typeof x === "number" ? Math.round(x * 10) / 10 : x))))
  return `${head},\n  "vertices": [\n${rows.join(",\n")}\n  ]\n}\n`
}

const colour = (c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)
const point = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)

function validMesh(m) {
  return (
    m && typeof m === "object" && Array.isArray(m.vertices) &&
    m.vertices.every((v) => Array.isArray(v) && v.length >= 3 && v.length <= 4 && v.slice(0, 3).every(Number.isFinite) && (v.length === 3 || v[3] === "s")) &&
    (m.layers === undefined || (Array.isArray(m.layers) && m.layers.every((l) =>
      l && typeof l.name === "string" && colour(l.day) && colour(l.night) && (l.behind === undefined || typeof l.behind === "boolean") &&
      Array.isArray(l.polygons) && l.polygons.every((p) => Array.isArray(p) && p.every(point)))))
  )
}

/**
 * The version tag the editor sends as If-Match: SHA-1 of the JSON of what it edits, the layers
 * and the vertices, in that order (see useSaveGuard and the editor's `Doc`).
 */
const versionOf = (m) => createHash("sha1").update(JSON.stringify({ layers: m.layers ?? [], vertices: m.vertices })).digest("hex")

/** Vite plugin, dev server only. */
export function shoreEditor() {
  return {
    name: "shore-editor",
    apply: "serve",
    configureServer(server) {
      // GET /__shore/reference/<file>: a photo from reference/
      server.middlewares.use("/__shore/reference/", (req, res) => {
        const file = resolve(REFERENCE_DIR, decodeURIComponent((req.url ?? "").replace(/^\//, "").split("?")[0]))
        if (!file.startsWith(REFERENCE_DIR + sep) || !existsSync(file)) {
          res.statusCode = 404
          return res.end("not found")
        }
        const type = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" }[extname(file).toLowerCase()]
        if (type) res.setHeader("Content-Type", type)
        createReadStream(file).pipe(res)
      })
      // POST /__shore/save/<name> with { mesh }: write src/topics/tides/shore/<name>.json.
      // If-Match carries the version of the layers and vertices the editor loaded; if the file no longer
      // has it, someone saved since (another tab or window) and the save is refused with 412,
      // not silently overwritten. A new file needs no If-Match.
      server.middlewares.use("/__shore/save/", (req, res) => {
        const name = (req.url ?? "").replace(/^\//, "").split("?")[0]
        if (req.method !== "POST" || !/^[a-z0-9-]+$/.test(name)) {
          res.statusCode = 400
          return res.end("bad request")
        }
        let body = ""
        req.on("data", (c) => (body += c))
        req.on("end", () => {
          try {
            const { mesh } = JSON.parse(body)
            if (!validMesh(mesh)) throw new Error("not a shore mesh")
            const path = join(MESH_DIR, name + ".json")
            if (existsSync(path)) {
              const expected = (req.headers["if-match"] ?? "").replace(/^W\/|"/g, "")
              if (expected !== versionOf(JSON.parse(readFileSync(path, "utf8")))) {
                res.statusCode = 412
                return res.end("the file changed on disk since this tab loaded it")
              }
            }
            writeFileSync(path, formatMesh(mesh))
            res.end("saved")
          } catch (e) {
            res.statusCode = 400
            res.end(String(e))
          }
        })
      })
    },
  }
}
