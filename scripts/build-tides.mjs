#!/usr/bin/env node
/**
 * Fetch an observed tide record and cut it into a clip that loops.
 *
 *   npm run tides -- --station saint-malo --from 2025-01-01
 *
 * Source: SHOM, REFMAR network (https://data.shom.fr), validated hourly sea level
 * ("source 4" of services.data.shom.fr/maregraphie). Free to use with attribution:
 *   REFMAR/Shom, doi:10.17183/REFMAR#RONIM
 * Raw monthly responses are cached in scripts/.cache/shom/ and the clip is written to
 * src/data/tides-<station>.json.
 *
 * Why 9216 hours: the clip must return to the same point of every cycle that shapes the curve.
 *   742 lunar semidiurnal tides (M2, 12.4206 h)  = 9216.1 h
 *   768 solar half-days        (S2, 12 h)        = 9216 h      → spring–neap phase matches (26 fortnights)
 *   ≈ 14 anomalistic months (perigee, 27.55 d)   off by ~1.9 d
 *   ≈ 14 tropical months (declination, 27.32 d)  off by ~1.4 d
 *   ≈ 1 year                                     off by ~19 d
 * The clip starts on the highest high water of the first spring tide on or after --from, so it
 * opens (and closes) on a spring peak. Storm surges and the small residual cycle mismatches still
 * leave a step at the seam: the renderer should crossfade over the last tide or two.
 *
 * The file also holds the astronomical tide fitted to the clip, which loops exactly. Each tidal
 * constituent's frequency is rounded to a whole number of cycles in 9216 h (a shift of at most
 * 0.1 cycle a year, thanks to the choice of length above), so the fit is just those bins of the
 * clip's discrete Fourier transform, and observed − tide is the weather. The fit leaves out the
 * annual and semiannual cycles (Sa, Ssa): at these gauges they are mostly seasonal weather and
 * water temperature, not astronomy, so they stay in the residual.
 *
 *   --station NAME   key in STATIONS below
 *   --from DATE      earliest start (UTC), default 2025-01-01
 *   --start TIME     start exactly at this UTC hour instead of searching for a spring peak, e.g.
 *                    --start 2025-01-01T07:00Z to share another station's clock. Use this for
 *                    gauges whose tide is too small or too irregular to find the peak reliably.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..")
const CACHE = join(ROOT, "scripts", ".cache", "shom")
const API = "https://services.data.shom.fr/maregraphie/observation/json"
const SOURCE_VALIDATED_HOURLY = 4

const LOOP_HOURS = 9216 // 742 M2 tides, 768 S2 half-days
const M2_HOURS = 12.4206012

/** Tidal constituents fitted to the clip: periods in hours. */
const CONSTITUENTS = {
  Q1: 26.8683567, O1: 25.8193387, P1: 24.0658877, K1: 23.9344721, // diurnal
  "2N2": 12.9053745, MU2: 12.8717576, N2: 12.6583475, NU2: 12.6260044, // semidiurnal
  M2: M2_HOURS, L2: 12.1916208, S2: 12, K2: 11.9672361,
  MN4: 6.2691739, M4: 6.2103006, MS4: 6.1033392, // shallow-water overtides,
  M6: 4.1402004, "2MS6": 4.0924214, //            strong in the Bay of Saint-Malo
}

/**
 * Fit the constituents with frequencies snapped to whole cycles per clip. Returns the mean, each
 * constituent's amplitude and phase (cm, degrees, relative to the clip start) and the tide curve.
 */
function fitTide(clip) {
  const n = clip.length
  const mean = clip.reduce((s, x) => s + x, 0) / n
  const fitted = Object.entries(CONSTITUENTS).map(([name, period]) => {
    const cycles = Math.round(n / period)
    let c = 0, s = 0
    for (let t = 0; t < n; t++) {
      const w = (2 * Math.PI * cycles * t) / n
      c += clip[t] * Math.cos(w)
      s += clip[t] * Math.sin(w)
    }
    return { name, cycles, a: (2 * c) / n, b: (2 * s) / n }
  })
  const bins = fitted.map((f) => f.cycles)
  if (new Set(bins).size !== bins.length) throw new Error(`Two constituents share a bin: ${bins}`)
  const tide = Array.from({ length: n }, (_, t) =>
    fitted.reduce((y, f) => y + f.a * Math.cos((2 * Math.PI * f.cycles * t) / n) + f.b * Math.sin((2 * Math.PI * f.cycles * t) / n), mean),
  )
  const constituents = fitted.map(({ name, cycles, a, b }) => ({
    name,
    cycles,
    amp: Math.hypot(a, b),
    phase: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360,
  }))
  return { mean, constituents, tide }
}

/** Tide gauges by key. shom_id from services.data.shom.fr/maregraphie/service/tidegauges */
const STATIONS = {
  "saint-malo": { shomId: 410, name: "Saint-Malo", lat: 48.640812, lon: -2.028103 },
  // Marseille (524) would be the classic choice but has an 18-day hole in its validated 2025 data.
  toulon: { shomId: 68, name: "Toulon", lat: 43.11722, lon: 5.91306 },
}

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : fallback
}

const HOUR = 3600_000
const iso = (t) => new Date(t).toISOString().slice(0, 16) + "Z"
const monthStart = (y, m) => Date.UTC(y, m, 1)

/** One calendar month of validated hourly data, as [time ms, metres] pairs. */
async function fetchMonth(station, y, m) {
  const file = join(CACHE, `${station.shomId}-${y}-${String(m + 1).padStart(2, "0")}.json`)
  if (!existsSync(file)) {
    const params = new URLSearchParams({
      sources: String(SOURCE_VALIDATED_HOURLY),
      dtStart: new Date(monthStart(y, m)).toISOString().replace(".000", ""),
      dtEnd: new Date(monthStart(y, m + 1)).toISOString().replace(".000", ""),
    })
    const url = `${API}/${station.shomId}?${params}`
    console.log(`  GET ${url}`)
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Download failed: ${res.status} ${res.statusText}`)
    const body = await res.text()
    JSON.parse(body) // refuse to cache anything that is not JSON
    mkdirSync(CACHE, { recursive: true })
    writeFileSync(file, body)
  }
  return JSON.parse(readFileSync(file, "utf8")).data.map((d) => {
    const [date, time] = d.timestamp.split(" ")
    return [Date.parse(`${date.replaceAll("/", "-")}T${time}Z`), d.value]
  })
}

/** Hourly series on a regular grid from t0, filling gaps of up to 3 h linearly. */
function toGrid(pairs, t0, n) {
  const byTime = new Map(pairs.map(([t, v]) => [t, v]))
  const out = new Array(n).fill(null)
  for (let i = 0; i < n; i++) out[i] = byTime.get(t0 + i * HOUR) ?? null
  const gaps = []
  for (let i = 0; i < n; ) {
    if (out[i] !== null) { i++; continue }
    let j = i
    while (j < n && out[j] === null) j++
    gaps.push([i, j - i])
    if (i === 0 || j === n || j - i > 3) throw new Error(`Gap of ${j - i} h at ${iso(t0 + i * HOUR)}: pick another window`)
    for (let k = i; k < j; k++) out[k] = out[i - 1] + ((out[j] - out[i - 1]) * (k - i + 1)) / (j - i + 1)
    i = j
  }
  return { values: out, gaps }
}

/** High waters: local maxima, refined with a parabola through the three samples around each. */
function highWaters(v) {
  const hw = []
  for (let i = 1; i < v.length - 1; i++) {
    if (v[i] > v[i - 1] && v[i] >= v[i + 1]) {
      const [a, b, c] = [v[i - 1], v[i], v[i + 1]]
      const d = a - 2 * b + c
      const dx = d === 0 ? 0 : (0.5 * (a - c)) / d
      hw.push({ i, t: i + dx, h: b - 0.25 * (a - c) * dx })
    }
  }
  // Keep one maximum per tide: drop a smaller peak within 6 h of a bigger one (wobbles near the top).
  return hw.filter((p) => !hw.some((q) => q !== p && Math.abs(q.t - p.t) < 6 && q.h > p.h))
}

const key = arg("station", "saint-malo")
const station = STATIONS[key]
if (!station) throw new Error(`Unknown station "${key}". Known: ${Object.keys(STATIONS).join(", ")}`)
const fixedStart = arg("start", null) === null ? null : Date.parse(arg("start"))
if (fixedStart !== null && (!Number.isFinite(fixedStart) || fixedStart % HOUR !== 0)) {
  throw new Error("--start must be a whole UTC hour, e.g. --start 2025-01-01T07:00Z")
}
const from = fixedStart ?? Date.parse(arg("from", "2025-01-01") + "T00:00:00Z")
if (!Number.isFinite(from)) throw new Error("--from must be a date, e.g. --from 2025-01-01")

// Fetch from a week before --from to 20 days past the end of the longest possible clip.
const t0 = from - 7 * 24 * HOUR
const t1 = from + (LOOP_HOURS + 20 * 24) * HOUR
console.log(`${station.name} (SHOM ${station.shomId}), ${iso(t0)} → ${iso(t1)}`)
const pairs = []
for (let d = new Date(t0); d.getTime() < t1; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
  pairs.push(...(await fetchMonth(station, d.getUTCFullYear(), d.getUTCMonth())))
}
const span = Math.round((t1 - t0) / HOUR)
const { values: v, gaps } = toGrid(pairs, t0, span)

const lo = Math.min(...v), hi = Math.max(...v)
if (lo < -1 || hi > 16) throw new Error(`Implausible heights ${lo}–${hi} m: check the source`)

// Spring peak: the envelope of high waters (pairs averaged to cancel the diurnal inequality)
// peaks every ~14.77 days. Take the first peak on or after --from.
const hw = highWaters(v)
const env = hw.map((p, k) => (k + 1 < hw.length ? (p.h + hw[k + 1].h) / 2 : p.h))
const fromIdx = (from - t0) / HOUR
let peak = -1
for (let k = 2; fixedStart === null && k < hw.length - 2 && peak < 0; k++) {
  if (hw[k].i < fromIdx) continue
  const window = env.slice(k - 2, k + 3) // ±1 day around this tide (4 tides)
  if (env[k] === Math.max(...window)) {
    // the bigger of the two tides that make up this envelope point
    peak = hw[k + 1] && hw[k + 1].h > hw[k].h ? k + 1 : k
  }
}
if (fixedStart === null && peak < 0) throw new Error("No spring peak found")
const start = fixedStart === null ? hw[peak].i : fromIdx
if (start + LOOP_HOURS + 24 > span) throw new Error("Not enough data after the start")

const clip = v.slice(start, start + LOOP_HOURS)

// How well does it loop? Compare the first day with the day after the clip ends.
const after = v.slice(start + LOOP_HOURS, start + LOOP_HOURS + 25)
const rms = Math.sqrt(after.reduce((s, x, k) => s + (x - v[start + k]) ** 2, 0) / after.length)
const tStart = t0 + start * HOUR
console.log(`  heights ${lo.toFixed(2)}–${hi.toFixed(2)} m, ${hw.length} high waters, gaps filled: ${gaps.length ? gaps.map(([i, n]) => `${n} h at ${iso(t0 + i * HOUR)}`).join(", ") : "none"}`)
if (peak >= 0) {
  const hwEnd = hw.find((p) => Math.abs(p.t - (hw[peak].t + 742 * M2_HOURS)) < 3)
  console.log(`  start: spring high water ${iso(t0 + hw[peak].t * HOUR)}, ${hw[peak].h.toFixed(2)} m`)
  console.log(`  742 tides later:        ${hwEnd ? `${iso(t0 + hwEnd.t * HOUR)}, ${hwEnd.h.toFixed(2)} m` : "?"}`)
} else {
  console.log(`  start: fixed at ${iso(tStart)}, ${v[start].toFixed(2)} m`)
}
console.log(`  seam: RMS difference over the first day vs the day after the clip ${(rms * 100).toFixed(0)} cm`)

const cm = clip.map((x) => x * 100)
const fit = fitTide(cm)
const weather = cm.map((x, t) => x - fit.tide[t])
const sd = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length - (a.reduce((s, x) => s + x, 0) / a.length) ** 2)
const dayMean = (a) => a.reduce((s, x) => s + x, 0) / a.length
console.log(`  tide fit: mean ${fit.mean.toFixed(0)} cm; ${fit.constituents.filter((c) => c.amp >= 1).sort((p, q) => q.amp - p.amp).map((c) => `${c.name} ${c.amp.toFixed(1)}`).join(", ")} cm`)
console.log(`  weather (observed − tide): σ ${sd(weather).toFixed(1)} cm, ${(100 * (1 - sd(weather) ** 2 / sd(cm) ** 2)).toFixed(1)}% of variance is tide; daily mean ${dayMean(weather.slice(0, 24)).toFixed(0)} cm on the first day, ${dayMean(weather.slice(-24)).toFixed(0)} cm on the last`)

const OUT = join(ROOT, "src", "data", `tides-${key}.json`)
mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(
  OUT,
  JSON.stringify({
    station: station.name,
    lat: station.lat,
    lon: station.lon,
    source: "REFMAR/Shom, validated hourly sea level, doi:10.17183/REFMAR#RONIM",
    datum: "chart datum (zéro hydrographique)",
    start: new Date(tStart).toISOString(),
    stepHours: 1,
    unit: "cm",
    loop: "9216 h = 742 M2 tides = 26 spring–neap cycles. tide loops exactly; values (and so values − tide, the weather) need a crossfade at the seam",
    constituents: fit.constituents.map((c) => ({
      name: c.name,
      cycles: c.cycles, // whole cycles in the clip: frequency = cycles / (values.length · stepHours)
      amp: Math.round(c.amp * 10) / 10, // cm
      phase: Math.round(c.phase * 10) / 10, // degrees at the clip start: y = amp · cos(2π · cycles · t / n − phase)
    })),
    mean: Math.round(fit.mean * 10) / 10, // cm, included in tide
    values: cm.map(Math.round), // observed
    tide: fit.tide.map(Math.round), // astronomical tide fitted to values, periodic over the clip
  }) + "\n",
)
console.log(`Wrote ${clip.length} hourly values (${iso(tStart)} → ${iso(tStart + LOOP_HOURS * HOUR)}) to ${OUT}`)
