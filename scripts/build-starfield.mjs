#!/usr/bin/env node
/**
 * Compile the starfield used behind sky diagrams.
 *
 *   npm run starfield -- --limit 6.5
 *
 * Reads the Yale Bright Star Catalogue, 5th ed. (Hoffleit & Warren 1991; public domain) from
 * scripts/.cache/bsc5.dat (fixed-width text, layout in bsc5.readme), downloading it from the
 * Harvard–Smithsonian Telescope Data Center if missing, and writes src/data/starfield.json.
 *
 *   --limit M   faintest V magnitude to keep (magnitudes run backwards: smaller is brighter).
 *               6.5 keeps roughly everything visible to the naked eye under a dark sky.
 *
 * Output: J2000 ecliptic coordinates, brightest first, as one flat integer array
 *   [longitude (0.01°), latitude (0.01°), V (0.01 mag), B−V (0.01 mag, or null), ...]
 * Only data, no styling: the renderer decides sizes and colours.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { gunzipSync } from "node:zlib"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const CACHE = join(ROOT, "scripts", ".cache")
const RAW = join(CACHE, "bsc5.dat")
const SOURCE_URL = "http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz"
const OUT = join(ROOT, "src", "data", "starfield.json")

const OBLIQUITY_J2000 = 23.4392911 // degrees, mean obliquity of the ecliptic at J2000

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : fallback
}

async function loadCatalogue() {
  if (!existsSync(RAW)) {
    console.log(`Downloading ${SOURCE_URL} …`)
    const res = await fetch(SOURCE_URL)
    if (!res.ok) throw new Error(`Download failed: ${res.status} ${res.statusText}`)
    mkdirSync(CACHE, { recursive: true })
    writeFileSync(RAW, gunzipSync(Buffer.from(await res.arrayBuffer())))
  }
  return readFileSync(RAW, "latin1")
}

/** Fixed-width field, 1-based inclusive columns as in the ReadMe. */
const col = (line, from, to) => line.slice(from - 1, to).trim()
const num = (s) => (s === "" ? null : Number(s))

function parse(line) {
  const hr = num(col(line, 1, 4))
  const raH = num(col(line, 76, 77))
  const vmag = num(col(line, 103, 107))
  if (raH === null || vmag === null) return null // a few entries (novae, galaxies) lack data
  const ra = (raH + num(col(line, 78, 79)) / 60 + num(col(line, 80, 83)) / 3600) * 15
  const sign = col(line, 84, 84) === "-" ? -1 : 1
  const dec = sign * (num(col(line, 85, 86)) + num(col(line, 87, 88)) / 60 + num(col(line, 89, 90)) / 3600)
  return { hr, name: col(line, 5, 14), ra, dec, vmag, bv: num(col(line, 110, 114)) }
}

/** J2000 equatorial (RA, Dec) → J2000 ecliptic (longitude, latitude), all in degrees. */
function toEcliptic(raDeg, decDeg) {
  const r = Math.PI / 180
  const [a, d, e] = [raDeg * r, decDeg * r, OBLIQUITY_J2000 * r]
  const x = Math.cos(d) * Math.cos(a)
  const y = Math.cos(d) * Math.sin(a)
  const z = Math.sin(d)
  const ye = y * Math.cos(e) + z * Math.sin(e)
  const ze = -y * Math.sin(e) + z * Math.cos(e)
  const lon = ((Math.atan2(ye, x) / r) % 360 + 360) % 360
  return { lon, lat: Math.asin(Math.max(-1, Math.min(1, ze))) / r }
}

function check(stars, hr, label, expect) {
  const s = stars.find((x) => x.hr === hr)
  const bad = !s || Math.abs(s.vmag - expect.vmag) > 0.02 || Math.abs(s.lon - expect.lon) > 0.1 || Math.abs(s.lat - expect.lat) > 0.1
  if (bad) throw new Error(`Sanity check failed for ${label}: ${JSON.stringify(s)} vs ${JSON.stringify(expect)}`)
  console.log(`  ✓ ${label}: V ${s.vmag}, ecliptic λ ${s.lon.toFixed(2)}°, β ${s.lat.toFixed(2)}°`)
}

const limit = Number(arg("limit", "6.5"))
if (!Number.isFinite(limit)) throw new Error("--limit must be a number, e.g. --limit 6.5")

const stars = (await loadCatalogue())
  .split(/\r?\n/)
  .filter((l) => l.length >= 107)
  .map(parse)
  .filter(Boolean)
  .map((s) => ({ ...s, ...toEcliptic(s.ra, s.dec) }))

console.log(`Parsed ${stars.length} stars. Checking known stars:`)
// Reference ecliptic coordinates (J2000) of two bright southern stars.
check(stars, 2491, "Sirius", { vmag: -1.46, lon: 104.08, lat: -39.61 })
check(stars, 2326, "Canopus", { vmag: -0.72, lon: 104.96, lat: -75.82 })

const kept = stars.filter((s) => s.vmag <= limit).sort((a, b) => a.vmag - b.vmag)
const flat = kept.flatMap((s) => [
  Math.round(s.lon * 100) % 36000,
  Math.round(s.lat * 100),
  Math.round(s.vmag * 100),
  s.bv === null ? null : Math.round(s.bv * 100),
])

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(
  OUT,
  JSON.stringify({
    source: "Yale Bright Star Catalogue, 5th ed. (Hoffleit & Warren 1991)",
    frame: "J2000 ecliptic",
    limit,
    count: kept.length,
    fields: ["lon_cdeg", "lat_cdeg", "vmag_cmag", "bv_cmag"],
    stars: flat,
  }) + "\n",
)
console.log(`Wrote ${kept.length} stars with V ≤ ${limit} to ${OUT}`)
